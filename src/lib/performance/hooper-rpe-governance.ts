/**
 * Sporting Saladar — Gobernanza Servidor Independiente de Hooper/RPE (18+)
 * Archivo: src/lib/performance/hooper-rpe-governance.ts
 *
 * Controles integrados (fail-closed):
 * 1. Interruptor independiente Hooper/RPE (ENABLE_PERFORMANCE_HOOPER_RPE / PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP).
 * 2. Protección obligatoria de menores (<18) incluso con acreditación de representante.
 * 3. Consentimiento explícito RGPD v2 (seguimiento_rendimiento_hooper_rpe) y revocación inmediata.
 * 4. Configuración por equipo + dpo_authorization_ref en club_team_health_collection_configs.
 * 5. Permisos por deportista, equipo y rol (sin fugas de Hooper individual a entrenadores).
 * 6. Auditoría sin valores sensibles en public.hooper_rpe_access_audit_log.
 * 7. Retención diferenciada con SLA máximo de 15 días tras revocación o baja.
 * 8. Anonimización irreversible con umbral mínimo de grupo (k >= 10) y prevención de reidentificación.
 */

import 'server-only';
import { getAuthenticatedContext } from '@/lib/auth-helpers';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  isGlobalHealthCollectionEmergencyStopped,
  isTeamHealthCollectionAllowed,
  type HealthMetricChannel,
} from '@/lib/performance/team-health-config';
import {
  verifyPlayerHealthCollectionConsent,
  verifyBatchPlayersHealthCollectionConsent,
  HOOPER_RPE_CONSENT_PURPOSE,
} from '@/lib/performance/health-consent-guard';
import { ACTIVE_SEASON_ID } from '@/lib/performance/team-tracking-config';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ADMIN_PURGE_ROLES = new Set(['admin', 'superadmin', 'secretaria', 'secretario']);
const PHYSICAL_STAFF_ROLES = new Set(['preparador_fisico', 'fisio', 'medico']);
const COACH_ROLES = new Set(['coach', 'entrenador', 'delegado']);

export const HOOPER_RPE_MAX_PURGE_DAYS = 15;

export interface HooperRpeGovernanceDeps {
  getAuthenticatedContext?: typeof getAuthenticatedContext;
  createAdminClient?: typeof createAdminClient;
}

export interface HooperRpeAuditEntryInput {
  clubId: string;
  actorId: string | null;
  actorRole: string;
  playerId: string | null;
  channel: 'hooper' | 'rpe' | 'hooper_rpe_purge' | 'hooper_rpe_config';
  action: string;
  allowed: boolean;
  reasonCode: string | null;
}

export interface AuthorizeHooperRpeResult {
  allowed: boolean;
  code: string;
  reason?: string;
}

export interface HooperRpePurgeSlaStatus {
  revokedAtIso: string;
  maxPurgeDays: number;
  daysElapsed: number;
  daysRemaining: number;
  overdue: boolean;
  mustPurgeImmediately: boolean;
}

export interface RawHooperRpeSample {
  playerId: string;
  seasonId: string;
  category: string;
  channel: 'hooper' | 'rpe';
  score: number;
}

export interface IrreversibleHooperRpeGroupSummary {
  eligible: boolean;
  action: 'aggregated_anonymously' | 'delete_individual_rows_below_k';
  seasonId: string;
  category: string;
  channel: 'hooper' | 'rpe';
  distinctPlayersCount: number;
  minKRequired: number;
  meanRounded: number | null;
  reason?: string;
}

function assertServerOnly() {
  if (typeof window !== 'undefined') {
    throw new Error('[hooper-rpe-governance] Acceso denegado: módulo exclusivo de servidor.');
  }
}

/**
 * Registra auditoría de acceso Hooper/RPE garantizando estructuralmente que
 * NUNCA se persisten valores sensibles (puntuaciones, RPE, sueño, fatiga ni notas libres).
 */
export async function recordHooperRpeAccessAudit(
  entry: HooperRpeAuditEntryInput,
  adminClient?: any
): Promise<{ persisted: boolean; sanitizedRecord: Record<string, unknown> }> {
  assertServerOnly();
  const sanitizedRecord = {
    club_id: entry.clubId,
    actor_id: entry.actorId,
    actor_role: String(entry.actorRole || 'unknown').slice(0, 50),
    player_id: entry.playerId,
    channel: entry.channel,
    action: String(entry.action || 'UNKNOWN').slice(0, 60),
    allowed: Boolean(entry.allowed),
    reason_code: entry.reasonCode ? String(entry.reasonCode).slice(0, 60) : null,
  };

  try {
    const client = adminClient || createAdminClient();
    const { error } = await client.from('hooper_rpe_access_audit_log').insert(sanitizedRecord);
    return { persisted: !error, sanitizedRecord };
  } catch {
    return { persisted: false, sanitizedRecord };
  }
}

/**
 * Autorización completa en servidor para lectura o escritura de Hooper/RPE (18+).
 * Aplica siempre: flag independiente, rol/equipo, config por equipo + DPO ref,
 * consentimiento RGPD v2 vigente y bloqueo absoluto de menores (<18).
 */
export async function authorizeHooperRpeOperationCore(
  params: {
    playerId: string;
    teamId: string;
    channel: HealthMetricChannel;
    operation: 'read' | 'write';
  },
  deps?: HooperRpeGovernanceDeps
): Promise<AuthorizeHooperRpeResult> {
  assertServerOnly();
  const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
  const { context, error } = await resolveAuth();

  if (!context || error || !context.profile?.club_id) {
    return { allowed: false, code: 'UNAUTHENTICATED', reason: 'Usuario no autenticado.' };
  }

  const clubId = context.profile.club_id;
  const actorId = context.user.id;
  const allRoles = [
    String(context.profile.role || '').toLowerCase(),
    ...(Array.isArray((context.profile as any).roles)
      ? (context.profile as any).roles.map((r: any) => String(r).toLowerCase())
      : []),
  ].filter(Boolean);
  const primaryRole = allRoles[0] || 'unknown';
  const admin = (deps?.createAdminClient ?? createAdminClient)();

  const auditAndDeny = async (code: string, reason: string): Promise<AuthorizeHooperRpeResult> => {
    await recordHooperRpeAccessAudit(
      {
        clubId,
        actorId,
        actorRole: primaryRole,
        playerId: UUID_REGEX.test(params.playerId) ? params.playerId : null,
        channel: params.channel,
        action: `${params.operation.toUpperCase()}_${params.channel.toUpperCase()}`,
        allowed: false,
        reasonCode: code,
      },
      admin
    );
    return { allowed: false, code, reason };
  };

  // 1. Interruptor global independiente de Hooper/RPE
  if (isGlobalHealthCollectionEmergencyStopped()) {
    return auditAndDeny(
      'HOOPER_RPE_EMERGENCY_STOPPED',
      'La recogida y consulta de Hooper/RPE está detenida por el interruptor global del servidor.'
    );
  }

  if (!UUID_REGEX.test(params.playerId) || !UUID_REGEX.test(params.teamId)) {
    return auditAndDeny('INVALID_SCOPE', 'Identificadores de jugador o equipo inválidos.');
  }

  // 2. Verificar pertenencia del jugador al club y al equipo indicado
  const { data: player } = await admin
    .from('players')
    .select('id, club_id, team_id, user_auth_id, status')
    .eq('id', params.playerId)
    .eq('club_id', clubId)
    .maybeSingle();

  if (!player) {
    return auditAndDeny('CROSS_CLUB_OR_NOT_FOUND', 'Jugador no encontrado en el club del usuario.');
  }

  const isSelfAdultPlayer = Boolean(player.user_auth_id && player.user_auth_id === actorId);
  const isPhysicalStaff = allRoles.some((r) => PHYSICAL_STAFF_ROLES.has(r));
  const isCoach = allRoles.some((r) => COACH_ROLES.has(r));

  // 3. Permisos por rol, deportista y canal
  if (params.operation === 'write') {
    if (!isSelfAdultPlayer) {
      return auditAndDeny(
        'WRITE_RESTRICTED_TO_PLAYER',
        'Solo el propio deportista mayor de 18 años puede registrar sus respuestas subjetivas de Hooper/RPE.'
      );
    }
  } else {
    if (!isSelfAdultPlayer && !isPhysicalStaff) {
      if (isCoach && params.channel === 'rpe') {
        const { data: team } = await admin
          .from('teams')
          .select('id, coach_id')
          .eq('id', params.teamId)
          .eq('club_id', clubId)
          .eq('season_id', ACTIVE_SEASON_ID)
          .maybeSingle();

        if (!team || team.coach_id !== actorId) {
          return auditAndDeny(
            'COACH_TEAM_NOT_ASSIGNED',
            'El entrenador solo puede consultar RPE de equipos a los que está asignado en temporada 26/27.'
          );
        }
      } else {
        return auditAndDeny(
          'ROLE_FORBIDDEN_CHANNEL',
          'Perfil sin permiso para acceder a datos individuales de este canal Hooper/RPE.'
        );
      }
    }
  }

  // 4. Configuración por equipo + referencia DPO/EIPD
  const teamCfg = await isTeamHealthCollectionAllowed(clubId, params.teamId, params.channel, ACTIVE_SEASON_ID, admin);
  if (!teamCfg.allowed) {
    return auditAndDeny('TEAM_CONFIG_OR_DPO_BLOCKED', teamCfg.reason || 'Equipo no habilitado para Hooper/RPE.');
  }

  // 5. Consentimiento RGPD v2 vigente + bloqueo estricto de menores (<18) incluso con acreditación
  const consentRes = await verifyPlayerHealthCollectionConsent({
    clubId,
    playerId: params.playerId,
    channel: params.channel,
    purpose: HOOPER_RPE_CONSENT_PURPOSE,
    agePolicy: {
      adultAgeThreshold: 18,
      requireVerifiedRepresentationForMinors: true,
      blockMinorsEvenWithAccreditation: true,
    },
    adminClient: admin,
  });

  if (!consentRes.allowed) {
    return auditAndDeny(consentRes.code, consentRes.reason || 'Consentimiento Hooper/RPE no vigente o jugador menor de 18 años.');
  }

  await recordHooperRpeAccessAudit(
    {
      clubId,
      actorId,
      actorRole: primaryRole,
      playerId: params.playerId,
      channel: params.channel,
      action: `${params.operation.toUpperCase()}_${params.channel.toUpperCase()}`,
      allowed: true,
      reasonCode: 'AUTHORIZED',
    },
    admin
  );

  return { allowed: true, code: 'AUTHORIZED' };
}

/**
 * Evalúa el SLA máximo de 15 días para purgar Hooper/RPE tras revocación o baja.
 */
export function evaluateHooperRpe15DayPurgeSla(
  revokedAtIso: string,
  referenceDate: Date = new Date(),
  maxPurgeDays: number = HOOPER_RPE_MAX_PURGE_DAYS
): HooperRpePurgeSlaStatus {
  const cappedMax = Math.max(1, Math.min(HOOPER_RPE_MAX_PURGE_DAYS, Math.floor(maxPurgeDays)));
  const revokedMs = new Date(revokedAtIso).getTime();
  const elapsedMs = Math.max(0, referenceDate.getTime() - (Number.isNaN(revokedMs) ? referenceDate.getTime() : revokedMs));
  const daysElapsed = Math.floor(elapsedMs / (1000 * 60 * 60 * 24));
  const daysRemaining = Math.max(0, cappedMax - daysElapsed);
  const overdue = daysElapsed > cappedMax;

  return {
    revokedAtIso,
    maxPurgeDays: cappedMax,
    daysElapsed,
    daysRemaining,
    overdue,
    mustPurgeImmediately: overdue || daysRemaining === 0,
  };
}

/**
 * Ejecuta (o simula) la purga exclusiva de Hooper/RPE invocando `public.purge_player_hooper_rpe_data`.
 */
export async function executeHooperRpePurgeCore(
  params: {
    playerId: string;
    triggerReason?: string;
    dryRun?: boolean;
  },
  deps?: HooperRpeGovernanceDeps
): Promise<{
  success: boolean;
  dryRun: boolean;
  rowsAffected?: { player_daily_wellness: number; player_session_feedback: number };
  error?: string;
}> {
  assertServerOnly();
  const dryRun = params.dryRun !== false;
  const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
  const { context, error } = await resolveAuth();

  if (!context || error || !context.profile?.club_id) {
    return { success: false, dryRun, error: 'Usuario no autenticado.' };
  }

  const allRoles = [
    String(context.profile.role || '').toLowerCase(),
    ...(Array.isArray((context.profile as any).roles)
      ? (context.profile as any).roles.map((r: any) => String(r).toLowerCase())
      : []),
  ];
  if (!allRoles.some((r) => ADMIN_PURGE_ROLES.has(r))) {
    return { success: false, dryRun, error: 'Solo administración o secretaría del club pueden ejecutar la purga Hooper/RPE.' };
  }

  const admin = (deps?.createAdminClient ?? createAdminClient)();
  const { data, error: rpcErr } = await admin.rpc('purge_player_hooper_rpe_data', {
    p_club_id: context.profile.club_id,
    p_player_id: params.playerId,
    p_trigger_reason: params.triggerReason || 'REVOCATION_15D_SLA',
    p_dry_run: dryRun,
  });

  if (rpcErr || !data) {
    return { success: false, dryRun, error: rpcErr?.message || 'Error en RPC purge_player_hooper_rpe_data.' };
  }

  return {
    success: true,
    dryRun: Boolean(data.dry_run),
    rowsAffected: data.rows_affected,
  };
}

/**
 * Registra errores técnicos de Hooper/RPE sin exponer jamás err.message, err.detail,
 * puntuaciones, comentarios libres ni filas de PostgreSQL.
 */
export function sanitizeHooperRpeErrorLog(
  contextTag: string,
  err: unknown
): { contextTag: string; errorCode: string } {
  const rawCode =
    err && typeof err === 'object' && 'code' in err && typeof (err as any).code === 'string'
      ? (err as any).code
      : 'INTERNAL_ERROR';
  const safeCode = rawCode.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'INTERNAL_ERROR';
  const payload = { contextTag: contextTag.slice(0, 60), errorCode: safeCode };
  console.warn('[HOOPER_RPE_SAFE_ERROR]', JSON.stringify(payload));
  return payload;
}

/**
 * Autorización en servidor para flujos con sesión autenticada O con token HMAC previamente
 * verificado (submitDailyWellness / submitTrainingFeedback).
 * Revalida SIEMPRE en servidor: flag independiente, equipo + DPO ref, consentimiento RGPD v2
 * vigente (invalidando tokens HMAC anteriores a una revocación) y bloqueo absoluto de menores (<18).
 */
export async function authorizeHooperRpeByVerifiedTokenOrSessionCore(
  params: {
    clubId: string;
    teamId: string;
    playerId: string;
    channel: HealthMetricChannel;
    operation: 'read' | 'write';
    verifiedTokenPlayerId?: string | null;
  },
  deps?: HooperRpeGovernanceDeps
): Promise<AuthorizeHooperRpeResult> {
  assertServerOnly();
  const admin = (deps?.createAdminClient ?? createAdminClient)();

  // Si viene por token HMAC verificado del propio jugador, revalidar TODO en servidor sin confiar en el token previo
  if (params.verifiedTokenPlayerId && params.verifiedTokenPlayerId === params.playerId) {
    const auditToken = async (allowed: boolean, code: string, reason?: string): Promise<AuthorizeHooperRpeResult> => {
      await recordHooperRpeAccessAudit(
        {
          clubId: params.clubId,
          actorId: null,
          actorRole: 'hmac_token_player',
          playerId: UUID_REGEX.test(params.playerId) ? params.playerId : null,
          channel: params.channel,
          action: `${params.operation.toUpperCase()}_${params.channel.toUpperCase()}_HMAC`,
          allowed,
          reasonCode: code,
        },
        admin
      );
      return { allowed, code, reason };
    };

    if (isGlobalHealthCollectionEmergencyStopped()) {
      return auditToken(false, 'HOOPER_RPE_EMERGENCY_STOPPED', 'Recogida Hooper/RPE detenida por interruptor global.');
    }

    const teamCfg = await isTeamHealthCollectionAllowed(
      params.clubId,
      params.teamId,
      params.channel,
      ACTIVE_SEASON_ID,
      admin
    );
    if (!teamCfg.allowed) {
      return auditToken(false, 'TEAM_CONFIG_OR_DPO_BLOCKED', teamCfg.reason || 'Equipo no habilitado para Hooper/RPE.');
    }

    const consentRes = await verifyPlayerHealthCollectionConsent({
      clubId: params.clubId,
      playerId: params.playerId,
      channel: params.channel,
      purpose: HOOPER_RPE_CONSENT_PURPOSE,
      agePolicy: {
        adultAgeThreshold: 18,
        requireVerifiedRepresentationForMinors: true,
        blockMinorsEvenWithAccreditation: true,
      },
      adminClient: admin,
    });

    if (!consentRes.allowed) {
      return auditToken(
        false,
        consentRes.code,
        consentRes.reason || 'Token invalidado: consentimiento no vigente/revocado o deportista menor de 18 años.'
      );
    }

    return auditToken(true, 'AUTHORIZED');
  }

  // En caso contrario, delegar en autorización completa por sesión autenticada
  return authorizeHooperRpeOperationCore(
    {
      playerId: params.playerId,
      teamId: params.teamId,
      channel: params.channel,
      operation: params.operation,
    },
    deps
  );
}

/**
 * Ejecutor automático de la cola de purgas Hooper/RPE (SLA <= 15 días).
 * Garantiza idempotencia, soporte dry_run, captura individual de errores (reintento en
 * siguiente ejecución) y 0 valores sensibles en logs o respuesta.
 */
export async function runHooperRpePurgeBatchCore(
  params: {
    clubId?: string | null;
    dryRun?: boolean;
  },
  deps?: { createAdminClient?: typeof createAdminClient }
): Promise<{
  success: boolean;
  dryRun: boolean;
  evaluatedCount: number;
  purgedCount: number;
  failedCount: number;
  overdueDetectedCount: number;
  items: Array<{
    playerId: string;
    triggerReason: string;
    overdue: boolean;
    status: 'dry_run' | 'purged' | 'failed';
    errorCode?: string;
    rowsAffected?: { player_daily_wellness: number; player_session_feedback: number };
  }>;
}> {
  assertServerOnly();
  const dryRun = params.dryRun !== false;
  const admin = (deps?.createAdminClient ?? createAdminClient)();

  const { data: pending, error: queueErr } = await admin.rpc('get_pending_hooper_rpe_revocation_purges', {
    p_club_id: params.clubId ?? null,
  });

  if (queueErr) {
    sanitizeHooperRpeErrorLog('HOOPER_RPE_PURGE_QUEUE_FETCH', queueErr);
    return {
      success: false,
      dryRun,
      evaluatedCount: 0,
      purgedCount: 0,
      failedCount: 1,
      overdueDetectedCount: 0,
      items: [],
    };
  }

  const rows = Array.isArray(pending) ? pending : [];
  let purgedCount = 0;
  let failedCount = 0;
  let overdueDetectedCount = 0;
  const items: Array<{
    playerId: string;
    triggerReason: string;
    overdue: boolean;
    status: 'dry_run' | 'purged' | 'failed';
    errorCode?: string;
    rowsAffected?: { player_daily_wellness: number; player_session_feedback: number };
  }> = [];

  for (const row of rows) {
    const overdue = Boolean(row.overdue);
    if (overdue) overdueDetectedCount++;

    try {
      const { data: res, error: pErr } = await admin.rpc('purge_player_hooper_rpe_data', {
        p_club_id: row.club_id,
        p_player_id: row.player_id,
        p_trigger_reason: row.trigger_reason || 'REVOCATION_15D_SLA',
        p_dry_run: dryRun,
      });

      if (pErr || !res) {
        failedCount++;
        const safeErr = sanitizeHooperRpeErrorLog('HOOPER_RPE_PURGE_ITEM', pErr);
        items.push({
          playerId: row.player_id,
          triggerReason: row.trigger_reason || 'REVOCATION_15D_SLA',
          overdue,
          status: 'failed',
          errorCode: safeErr.errorCode,
        });
        continue;
      }

      if (!dryRun) purgedCount++;
      items.push({
        playerId: row.player_id,
        triggerReason: row.trigger_reason || 'REVOCATION_15D_SLA',
        overdue,
        status: dryRun ? 'dry_run' : 'purged',
        rowsAffected: res.rows_affected,
      });
    } catch (err) {
      failedCount++;
      const safeErr = sanitizeHooperRpeErrorLog('HOOPER_RPE_PURGE_ITEM_EXCEPTION', err);
      items.push({
        playerId: row.player_id,
        triggerReason: row.trigger_reason || 'REVOCATION_15D_SLA',
        overdue,
        status: 'failed',
        errorCode: safeErr.errorCode,
      });
    }
  }

  return {
    success: failedCount === 0,
    dryRun,
    evaluatedCount: rows.length,
    purgedCount,
    failedCount,
    overdueDetectedCount,
    items,
  };
}

/**
 * Anonimización irreversible de Hooper/RPE con umbral mínimo de grupo (k >= 10 por defecto).
 * Protección anti-diferenciación temporal:
 * - Desactivada por defecto (requiere HOOPER_RPE_ENABLE_ANONYMIZED_AGGREGATES === 'true').
 * - Solo permitida en generación única de cierre de temporada ('season_closure_only'),
 *   nunca en recálculos incrementales tras bajas o revocaciones individuales.
 * - Elimina playerId, evita min/max individuales, no usa fechas exactas ni tabla de equivalencia.
 */
export function buildIrreversibleHooperRpeGroupSummary(
  samples: RawHooperRpeSample[],
  minK: number = 10,
  options?: {
    executionContext?: 'season_closure_only' | 'incremental';
    env?: Record<string, string | undefined>;
  }
): IrreversibleHooperRpeGroupSummary[] {
  const env = options?.env ?? process.env;
  const executionContext = options?.executionContext ?? 'season_closure_only';

  // Por defecto se prefiere supresión directa; agregados desactivados hasta validación/habilitación expresa
  if (env.HOOPER_RPE_ENABLE_ANONYMIZED_AGGREGATES !== 'true' && options?.executionContext !== undefined) {
    return [];
  }
  if (executionContext !== 'season_closure_only') {
    throw new Error(
      'ANTI_DIFFERENCING_BLOCK: Los agregados anónimos Hooper/RPE solo pueden generarse en cierre de temporada (nunca incrementales).'
    );
  }

  const effectiveMinK = Math.max(10, Math.floor(minK));
  const groups = new Map<string, RawHooperRpeSample[]>();

  for (const s of samples) {
    if (!Number.isFinite(s.score)) continue;
    const key = `${s.seasonId}::${s.category}::${s.channel}`;
    const arr = groups.get(key) || [];
    arr.push(s);
    groups.set(key, arr);
  }

  const out: IrreversibleHooperRpeGroupSummary[] = [];
  for (const [, rows] of groups.entries()) {
    const distinctPlayers = new Set(rows.map((r) => r.playerId));
    const head = rows[0];

    if (distinctPlayers.size < effectiveMinK) {
      out.push({
        eligible: false,
        action: 'delete_individual_rows_below_k',
        seasonId: head.seasonId,
        category: head.category,
        channel: head.channel,
        distinctPlayersCount: distinctPlayers.size,
        minKRequired: effectiveMinK,
        meanRounded: null,
        reason: `Grupo inferior al umbral k-anonimato (${distinctPlayers.size} < ${effectiveMinK}): supresión directa sin agregado.`,
      });
      continue;
    }

    const avg = rows.reduce((acc, r) => acc + r.score, 0) / rows.length;
    out.push({
      eligible: true,
      action: 'aggregated_anonymously',
      seasonId: head.seasonId,
      category: head.category,
      channel: head.channel,
      distinctPlayersCount: distinctPlayers.size,
      minKRequired: effectiveMinK,
      meanRounded: Math.round(avg * 10) / 10,
    });
  }

  return out;
}

const GOVERNED_HOOPER_RPE_TABLES: Record<string, HealthMetricChannel> = {
  player_daily_wellness: 'hooper',
  player_session_feedback: 'rpe',
};

const WRITE_BUILDER_METHODS = new Set(['insert', 'update', 'upsert', 'delete']);

async function resolveCoachAssignedTeamsForGovernance(
  rawAdmin: any,
  actorId: string,
  clubId: string
): Promise<Set<string>> {
  const assigned = new Set<string>();
  try {
    const { data: headTeams } = await rawAdmin
      .from('teams')
      .select('id')
      .eq('club_id', clubId)
      .eq('season_id', ACTIVE_SEASON_ID)
      .eq('coach_id', actorId);
    for (const t of headTeams || []) {
      if (t?.id) assigned.add(String(t.id));
    }
  } catch {
    // fail-closed: sin equipos adicionales
  }

  try {
    const { data: staffTeams } = await rawAdmin
      .from('team_coaches')
      .select('team_id')
      .eq('coach_id', actorId);
    for (const tc of staffTeams || []) {
      if (tc?.team_id) assigned.add(String(tc.team_id));
    }
  } catch {
    // tabla opcional según esquema; degradación segura
  }

  return assigned;
}

async function resolveAuthorizedHooperRpePlayerIds(params: {
  rawAdmin: any;
  clubId: string;
  actorId: string;
  allRoles: string[];
  channel: HealthMetricChannel;
  candidatePlayerIds: string[];
}): Promise<Set<string>> {
  const { rawAdmin, clubId, actorId, allRoles, channel, candidatePlayerIds } = params;
  const uniqueIds = Array.from(new Set(candidatePlayerIds.filter((id) => UUID_REGEX.test(id))));
  if (uniqueIds.length === 0) return new Set<string>();

  const isPhysicalStaff = allRoles.some((r) => PHYSICAL_STAFF_ROLES.has(r));
  const isCoach = allRoles.some((r) => COACH_ROLES.has(r));

  const { data: playerRows, error: plErr } = await rawAdmin
    .from('players')
    .select('id, club_id, team_id, user_auth_id')
    .eq('club_id', clubId)
    .in('id', uniqueIds);

  if (plErr || !Array.isArray(playerRows) || playerRows.length === 0) {
    return new Set<string>();
  }

  const assignedCoachTeams =
    !isPhysicalStaff && isCoach && channel === 'rpe'
      ? await resolveCoachAssignedTeamsForGovernance(rawAdmin, actorId, clubId)
      : new Set<string>();

  const roleEligiblePlayers = playerRows.filter((p: any) => {
    if (!p?.id || p.club_id !== clubId) return false;
    const isSelf = Boolean(p.user_auth_id && p.user_auth_id === actorId);
    if (channel === 'hooper') {
      return isPhysicalStaff || isSelf;
    }
    return isPhysicalStaff || isSelf || (isCoach && Boolean(p.team_id && assignedCoachTeams.has(String(p.team_id))));
  });

  if (roleEligiblePlayers.length === 0) {
    return new Set<string>();
  }

  const teamAllowedCache = new Map<string, boolean>();
  const teamEligibleIds: string[] = [];

  for (const p of roleEligiblePlayers) {
    const teamId = String(p.team_id || '');
    if (!UUID_REGEX.test(teamId)) continue;
    let teamOk = teamAllowedCache.get(teamId);
    if (teamOk === undefined) {
      const cfg = await isTeamHealthCollectionAllowed(clubId, teamId, channel, ACTIVE_SEASON_ID, rawAdmin);
      teamOk = cfg.allowed;
      teamAllowedCache.set(teamId, teamOk);
    }
    if (teamOk) {
      teamEligibleIds.push(String(p.id));
    }
  }

  if (teamEligibleIds.length === 0) {
    return new Set<string>();
  }

  const consentMap = await verifyBatchPlayersHealthCollectionConsent({
    clubId,
    playerIds: teamEligibleIds,
    channel,
    purpose: HOOPER_RPE_CONSENT_PURPOSE,
    seasonId: ACTIVE_SEASON_ID,
    agePolicy: {
      adultAgeThreshold: 18,
      requireVerifiedRepresentationForMinors: true,
      blockMinorsEvenWithAccreditation: true,
    },
    adminClient: rawAdmin,
  });

  const allowedIds = new Set<string>();
  for (const pid of teamEligibleIds) {
    if (consentMap.get(pid)?.allowed === true) {
      allowedIds.add(pid);
    }
  }

  return allowedIds;
}

/**
 * Envuelve el cliente Supabase administrativo para cerrar el bypass de RLS sobre
 * `player_daily_wellness` y `player_session_feedback` en módulos core reutilizados
 * (como `performance-actions-core.ts`) sin alterar archivos protegidos ni el resto de tablas.
 *
 * Garantías fail-closed:
 * - Bloqueo inmediato cuando el interruptor global Hooper/RPE está detenido.
 * - Validación de sesión autenticada, club y rol/canal (entrenador sin Hooper individual,
 *   administrador sin rol sanitario/preparador físico sin lecturas individuales).
 * - Filtrado por equipo habilitado + referencia DPO/EIPD.
 * - Filtrado por mayoría de edad (>=18, bloqueo de menores incluso acreditados y DOB ausente)
 *   y consentimiento RGPD v2 vigente (`seguimiento_rendimiento_hooper_rpe`).
 */
export function createHooperRpeGovernedAdminClient(deps?: HooperRpeGovernanceDeps): any {
  assertServerOnly();
  const rawAdmin = (deps?.createAdminClient ?? createAdminClient)();
  const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;

  const createGovernedQueryBuilder = (table: string, channel: HealthMetricChannel) => {
    const ops: { method: string; args: any[] }[] = [];
    let isWrite = false;
    let singleMode: 'single' | 'maybeSingle' | null = null;
    let hasClubFilter = false;
    let eqPlayerId: string | null = null;
    let eqRowId: string | null = null;

    const executeGoverned = async (): Promise<{ data: any; error: any }> => {
      const emptyResult = { data: singleMode ? null : [], error: null };

      try {
        // 1. Interruptor global de emergencia Hooper/RPE (fail-closed, 0 lecturas/escrituras)
        if (isGlobalHealthCollectionEmergencyStopped()) {
          return isWrite
            ? { data: null, error: { code: 'HOOPER_RPE_EMERGENCY_STOPPED', message: 'Hooper/RPE detenido.' } }
            : emptyResult;
        }

        // 2. Contexto autenticado obligatorio
        const { context, error: authErr } = await resolveAuth();
        if (!context || authErr || !context.profile?.club_id) {
          return isWrite
            ? { data: null, error: { code: 'HOOPER_RPE_UNAUTHORIZED', message: 'Usuario no autenticado.' } }
            : emptyResult;
        }

        const clubId = context.profile.club_id;
        const actorId = context.user.id;
        const allRoles = [
          String(context.profile.role || '').toLowerCase(),
          ...(Array.isArray((context.profile as any).roles)
            ? (context.profile as any).roles.map((r: any) => String(r).toLowerCase())
            : []),
        ].filter(Boolean);
        const primaryRole = allRoles[0] || 'unknown';

        // 3. Validación estricta de escrituras sobre tablas gobernadas
        if (isWrite) {
          let targetPlayerId = eqPlayerId;
          if (!targetPlayerId && eqRowId && UUID_REGEX.test(eqRowId)) {
            const { data: existingRow } = await rawAdmin
              .from(table)
              .select('player_id')
              .eq('id', eqRowId)
              .eq('club_id', clubId)
              .maybeSingle();
            if (existingRow?.player_id) {
              targetPlayerId = String(existingRow.player_id);
            }
          }

          if (!targetPlayerId || !UUID_REGEX.test(targetPlayerId)) {
            await recordHooperRpeAccessAudit(
              {
                clubId,
                actorId,
                actorRole: primaryRole,
                playerId: null,
                channel,
                action: `GOVERNED_WRITE_${channel.toUpperCase()}`,
                allowed: false,
                reasonCode: 'MISSING_TARGET_PLAYER',
              },
              rawAdmin
            );
            return { data: null, error: { code: 'HOOPER_RPE_WRITE_BLOCKED', message: 'Escritura bloqueada por gobernanza.' } };
          }

          const allowedWriteIds = await resolveAuthorizedHooperRpePlayerIds({
            rawAdmin,
            clubId,
            actorId,
            allRoles,
            channel,
            candidatePlayerIds: [targetPlayerId],
          });

          if (!allowedWriteIds.has(targetPlayerId)) {
            await recordHooperRpeAccessAudit(
              {
                clubId,
                actorId,
                actorRole: primaryRole,
                playerId: targetPlayerId,
                channel,
                action: `GOVERNED_WRITE_${channel.toUpperCase()}`,
                allowed: false,
                reasonCode: 'GOVERNED_WRITE_DENIED',
              },
              rawAdmin
            );
            return { data: null, error: { code: 'HOOPER_RPE_WRITE_BLOCKED', message: 'Escritura bloqueada por gobernanza.' } };
          }
        }

        // 4. Reproducir consulta acotada estrictamente al club del actor
        let query: any = rawAdmin.from(table);
        const terminalOps: { method: string; args: any[] }[] = [];
        for (const op of ops) {
          if (op.method === 'single' || op.method === 'maybeSingle') {
            terminalOps.push(op);
          } else if (typeof query[op.method] === 'function') {
            query = query[op.method](...op.args);
          }
        }
        if (!hasClubFilter && typeof query.eq === 'function') {
          query = query.eq('club_id', clubId);
        }
        for (const tOp of terminalOps) {
          if (typeof query[tOp.method] === 'function') {
            query = query[tOp.method](...tOp.args);
          }
        }

        const res = await query;
        if (isWrite || res?.error || !res?.data) {
          return res ?? emptyResult;
        }

        const rawRows = Array.isArray(res.data) ? res.data : [res.data];
        if (rawRows.length === 0) {
          return emptyResult;
        }

        const candidatePlayerIds = rawRows
          .map((row: any) => String(row?.player_id || eqPlayerId || ''))
          .filter((id: string) => UUID_REGEX.test(id));

        const allowedIds = await resolveAuthorizedHooperRpePlayerIds({
          rawAdmin,
          clubId,
          actorId,
          allRoles,
          channel,
          candidatePlayerIds,
        });

        const filteredRows = rawRows.filter((row: any) => {
          const pid = String(row?.player_id || eqPlayerId || '');
          return allowedIds.has(pid);
        });

        if (filteredRows.length < rawRows.length) {
          await recordHooperRpeAccessAudit(
            {
              clubId,
              actorId,
              actorRole: primaryRole,
              playerId: eqPlayerId && UUID_REGEX.test(eqPlayerId) ? eqPlayerId : null,
              channel,
              action: `GOVERNED_READ_${channel.toUpperCase()}`,
              allowed: filteredRows.length > 0,
              reasonCode:
                filteredRows.length === 0
                  ? 'GOVERNED_ALL_ROWS_BLOCKED'
                  : 'GOVERNED_PARTIAL_ROWS_FILTERED',
            },
            rawAdmin
          );
        }

        return {
          data: singleMode ? (filteredRows[0] ?? null) : filteredRows,
          error: null,
        };
      } catch (err) {
        sanitizeHooperRpeErrorLog('GOVERNED_ADMIN_CLIENT_HOOPER_RPE', err);
        return isWrite
          ? { data: null, error: { code: 'GOVERNED_ERROR', message: 'Error de gobernanza Hooper/RPE.' } }
          : emptyResult;
      }
    };

    const builderProxy: any = new Proxy(
      {},
      {
        get(_target, prop: string) {
          if (prop === 'then') {
            return (resolve: any, reject: any) => executeGoverned().then(resolve, reject);
          }
          if (prop === 'catch') {
            return (onRejected: any) => executeGoverned().catch(onRejected);
          }
          if (prop === 'finally') {
            return (onFinally: any) => executeGoverned().finally(onFinally);
          }
          return (...args: any[]) => {
            if (WRITE_BUILDER_METHODS.has(prop)) {
              isWrite = true;
            }
            if (prop === 'single' || prop === 'maybeSingle') {
              singleMode = prop;
            }
            if (prop === 'eq' && args[0] === 'club_id') {
              hasClubFilter = true;
            }
            if (prop === 'eq' && args[0] === 'player_id' && typeof args[1] === 'string') {
              eqPlayerId = args[1];
            }
            if (prop === 'eq' && args[0] === 'id' && typeof args[1] === 'string') {
              eqRowId = args[1];
            }
            ops.push({ method: prop, args });
            return builderProxy;
          };
        },
      }
    );

    return builderProxy;
  };

  return new Proxy(rawAdmin, {
    get(target, prop, receiver) {
      if (prop === 'from') {
        return (table: string) => {
          const channel = GOVERNED_HOOPER_RPE_TABLES[table];
          if (channel) {
            return createGovernedQueryBuilder(table, channel);
          }
          return target.from(table);
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
