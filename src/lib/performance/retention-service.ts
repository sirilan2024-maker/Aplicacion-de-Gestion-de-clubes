/**
 * Sporting Saladar — Servicio Aislado de Conservación, Bloqueo Legal y Supresión (Rendimiento)
 * Archivo: src/lib/performance/retention-service.ts
 *
 * Implementa el diseño técnico definitivo RET-01 a RET-08:
 * - Purgas automáticas desactivadas por defecto (plazos NULL, post_offboarding_action = 'manual_only').
 * - Separación estricta entre datos deportivos de Rendimiento y evidencias legales inmutables (RGPD/tesorería).
 * - Diferenciación entre baja temporal, baja definitiva y solicitud de supresión Art. 17 RGPD.
 * - Bloqueo legal (legal_hold_erased — Art. 32 LOPDGDD) cuando existan evidencias RESTRICT.
 * - Prevención de reidentificación (k-anonimato) para agregados estadísticos opcionales.
 */

import 'server-only';
import { getAuthenticatedContext } from '@/lib/auth-helpers';
import { createAdminClient } from '@/lib/supabase/admin';
import { computeServerCompletedAgeYears } from '@/lib/health-guard';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RETENTION_ADMIN_ROLES = new Set(['admin', 'superadmin', 'secretaria', 'secretario']);

export type PostOffboardingAction = 'manual_only' | 'delete' | 'anonymize';
export type ErasureRequestStatus =
  | 'pending_verification'
  | 'approved_full'
  | 'approved_partial_legal_hold'
  | 'denied_motivated'
  | 'executed';

export type LegalHoldReasonCode = 'RGPD_PROOF' | 'TREASURY_LEGAL' | 'ACTIVE_CLAIM';

export interface ClubRetentionPolicy {
  clubId: string;
  performanceMetricsRetentionMonths: number | null;
  attendanceRetentionMonths: number | null;
  convocatoriasRetentionMonths: number | null;
  postOffboardingAction: PostOffboardingAction;
  anonymizationMinK: number;
  legalValidationRef: string | null;
  autoPurgeAllowed: boolean;
}

export interface RetentionServiceDeps {
  getAuthenticatedContext?: typeof getAuthenticatedContext;
  createAdminClient?: typeof createAdminClient;
}

export interface ErasureEvaluationResult {
  success: boolean;
  status: ErasureRequestStatus;
  playerId: string;
  isMinor: boolean;
  accreditationVerified: boolean;
  exceptionsArt17_3: LegalHoldReasonCode[];
  recommendedOutcome: 'blocked_verification' | 'full_delete' | 'sports_purged_legal_hold';
  message: string;
}

export interface PurgePerformanceResult {
  success: boolean;
  dryRun: boolean;
  erasureMode?: 'full_delete' | 'sports_purged_legal_hold';
  hasLegalEvidence?: boolean;
  rowsAffected?: {
    player_training_metrics: number;
    attendance: number;
    convocatorias: number;
    match_events_unlinked: number;
  };
  error?: string;
}

export interface RawMetricSampleForAnonymization {
  playerId: string;
  seasonId: string;
  category: string;
  metricId: string;
  value: number;
}

export interface IrreversibleMetricAggregate {
  eligible: boolean;
  action: 'aggregated_anonymously' | 'delete_individual_rows_below_k';
  seasonId: string;
  category: string;
  metricId: string;
  distinctPlayersCount: number;
  minKRequired: number;
  meanRounded: number | null;
  reason?: string;
}

function assertServerOnly() {
  if (typeof window !== 'undefined') {
    throw new Error('[retention-service] Acceso denegado: módulo exclusivo de servidor.');
  }
}

function isValidLegalRef(ref: string | null | undefined): boolean {
  if (!ref) return false;
  const trimmed = ref.trim();
  if (trimmed.length < 5) return false;
  const upper = trimmed.toUpperCase();
  return !['PENDIENTE', 'PENDIENTE_DE_DOCUMENTAR', 'TODO', 'TBD', 'N/A', 'NULL', 'NONE'].includes(upper);
}

async function authorizeRetentionAdmin(deps?: RetentionServiceDeps): Promise<
  | { ok: true; actorId: string; clubId: string; role: string }
  | { ok: false; error: string }
> {
  const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
  const { context, error } = await resolveAuth();
  if (!context || error || !context.profile?.club_id) {
    return { ok: false, error: error || 'Usuario no autenticado.' };
  }

  const allRoles = [
    String(context.profile.role || '').toLowerCase(),
    ...(Array.isArray((context.profile as any).roles)
      ? (context.profile as any).roles.map((r: any) => String(r).toLowerCase())
      : []),
  ].filter(Boolean);

  const isAuthorized = allRoles.some((r) => RETENTION_ADMIN_ROLES.has(r));
  if (!isAuthorized) {
    return {
      ok: false,
      error: 'Acceso denegado: solo administración o secretaría del club pueden gestionar conservación y supresión.',
    };
  }

  return {
    ok: true,
    actorId: context.user.id,
    clubId: context.profile.club_id,
    role: allRoles.find((r) => RETENTION_ADMIN_ROLES.has(r)) || 'admin',
  };
}

/**
 * Obtiene la política de retención del club. Fail-closed: plazos NULL y manual_only por defecto.
 */
export async function getClubRetentionPolicyCore(
  deps?: RetentionServiceDeps
): Promise<{ success: boolean; policy?: ClubRetentionPolicy; error?: string }> {
  assertServerOnly();
  const auth = await authorizeRetentionAdmin(deps);
  if (!auth.ok) return { success: false, error: auth.error };

  const admin = (deps?.createAdminClient ?? createAdminClient)();
  const { data: row } = await admin
    .from('club_retention_policies')
    .select(
      'club_id, performance_metrics_retention_months, attendance_retention_months, convocatorias_retention_months, post_offboarding_action, anonymization_min_k, legal_validation_ref'
    )
    .eq('club_id', auth.clubId)
    .maybeSingle();

  const perfMonths = typeof row?.performance_metrics_retention_months === 'number' ? row.performance_metrics_retention_months : null;
  const attMonths = typeof row?.attendance_retention_months === 'number' ? row.attendance_retention_months : null;
  const convMonths = typeof row?.convocatorias_retention_months === 'number' ? row.convocatorias_retention_months : null;
  const action: PostOffboardingAction =
    row?.post_offboarding_action === 'delete' || row?.post_offboarding_action === 'anonymize'
      ? row.post_offboarding_action
      : 'manual_only';
  const legalRef = row?.legal_validation_ref ?? null;

  const autoPurgeAllowed =
    action !== 'manual_only' &&
    isValidLegalRef(legalRef) &&
    (perfMonths !== null || attMonths !== null || convMonths !== null);

  return {
    success: true,
    policy: {
      clubId: auth.clubId,
      performanceMetricsRetentionMonths: perfMonths,
      attendanceRetentionMonths: attMonths,
      convocatoriasRetentionMonths: convMonths,
      postOffboardingAction: action,
      anonymizationMinK: typeof row?.anonymization_min_k === 'number' && row.anonymization_min_k >= 5 ? row.anonymization_min_k : 10,
      legalValidationRef: legalRef,
      autoPurgeAllowed,
    },
  };
}

/**
 * Marca una baja definitiva (sin ejecutar borrados). Diferenciada de baja temporal y de supresión Art. 17.
 */
export async function markPlayerDefinitiveOffboardingCore(
  playerId: string,
  deps?: RetentionServiceDeps
): Promise<{ success: boolean; offboardedAt?: string; error?: string }> {
  assertServerOnly();
  if (!UUID_REGEX.test(playerId)) {
    return { success: false, error: 'Identificador de jugador inválido.' };
  }

  const auth = await authorizeRetentionAdmin(deps);
  if (!auth.ok) return { success: false, error: auth.error };

  const admin = (deps?.createAdminClient ?? createAdminClient)();
  const { data: player } = await admin
    .from('players')
    .select('id, club_id, status')
    .eq('id', playerId)
    .eq('club_id', auth.clubId)
    .maybeSingle();

  if (!player) {
    return { success: false, error: 'Jugador no encontrado en este club.' };
  }

  const offboardedAt = new Date().toISOString();
  const { error: updErr } = await admin
    .from('players')
    .update({ status: 'baja_definitiva', offboarded_at: offboardedAt })
    .eq('id', playerId)
    .eq('club_id', auth.clubId);

  if (updErr) {
    return { success: false, error: updErr.message || 'No se pudo registrar la baja definitiva.' };
  }

  await admin.from('club_retention_execution_log').insert({
    club_id: auth.clubId,
    executed_by: auth.actorId,
    execution_mode: 'offboarding_marked',
    erasure_outcome: null,
    rows_affected_json: { players_marked_offboarded: 1 },
    legal_ref: null,
  });

  return { success: true, offboardedAt };
}

/**
 * Evalúa una solicitud de supresión Art. 17 RGPD antes de ejecutar cualquier borrado:
 * 1) Verifica acreditación legal vigente si el deportista es menor (nunca basta tutor_id).
 * 2) Detecta excepciones Art. 17.3 (RGPD_PROOF, TREASURY_LEGAL).
 */
export async function evaluateArt17ErasureRequestCore(
  params: {
    playerId: string;
    hasActiveClaim?: boolean;
  },
  deps?: RetentionServiceDeps
): Promise<ErasureEvaluationResult> {
  assertServerOnly();
  const auth = await authorizeRetentionAdmin(deps);
  if (!auth.ok) {
    return {
      success: false,
      status: 'denied_motivated',
      playerId: params.playerId,
      isMinor: false,
      accreditationVerified: false,
      exceptionsArt17_3: [],
      recommendedOutcome: 'blocked_verification',
      message: auth.error,
    };
  }

  const admin = (deps?.createAdminClient ?? createAdminClient)();
  const { data: player } = await admin
    .from('players')
    .select('id, club_id, birth_date, status')
    .eq('id', params.playerId)
    .eq('club_id', auth.clubId)
    .maybeSingle();

  if (!player) {
    return {
      success: false,
      status: 'denied_motivated',
      playerId: params.playerId,
      isMinor: false,
      accreditationVerified: false,
      exceptionsArt17_3: [],
      recommendedOutcome: 'blocked_verification',
      message: 'Jugador no encontrado en este club.',
    };
  }

  const ageYears = computeServerCompletedAgeYears(player.birth_date);
  const isMinor = ageYears === null || ageYears < 18;

  let accreditationVerified = !isMinor;
  if (isMinor) {
    const { data: accRows } = await admin
      .from('rgpd_representation_accreditations')
      .select('id, accreditation_status, verified_at, revoked_at')
      .eq('club_id', auth.clubId)
      .eq('player_id', params.playerId);

    accreditationVerified = (accRows || []).some(
      (a: any) =>
        (a.accreditation_status === 'ACREDITADA_PLENA' || a.accreditation_status === 'REPRESENTACION_ACREDITADA') &&
        Boolean(a.verified_at) &&
        !a.revoked_at
    );

    if (!accreditationVerified) {
      return {
        success: true,
        status: 'pending_verification',
        playerId: params.playerId,
        isMinor: true,
        accreditationVerified: false,
        exceptionsArt17_3: [],
        recommendedOutcome: 'blocked_verification',
        message:
          'Solicitud en espera de verificación: para deportistas menores se requiere acreditación fehaciente vigente en rgpd_representation_accreditations (no basta players.tutor_id).',
      };
    }
  }

  const [rgpdDecs, rgpdAccs, clinAudit, feesRows] = await Promise.all([
    admin.from('rgpd_consent_decisions').select('id').eq('player_id', params.playerId).limit(1),
    admin.from('rgpd_representation_accreditations').select('id').eq('player_id', params.playerId).limit(1),
    admin.from('clinical_access_audit_log').select('id').eq('player_id', params.playerId).limit(1),
    admin.from('fees').select('id').eq('player_id', params.playerId).limit(1),
  ]);

  const exceptions: LegalHoldReasonCode[] = [];
  if ((rgpdDecs.data?.length || 0) > 0 || (rgpdAccs.data?.length || 0) > 0 || (clinAudit.data?.length || 0) > 0) {
    exceptions.push('RGPD_PROOF');
  }
  if ((feesRows.data?.length || 0) > 0) {
    exceptions.push('TREASURY_LEGAL');
  }
  if (params.hasActiveClaim) {
    exceptions.push('ACTIVE_CLAIM');
  }

  if (exceptions.length > 0) {
    return {
      success: true,
      status: 'approved_partial_legal_hold',
      playerId: params.playerId,
      isMinor,
      accreditationVerified,
      exceptionsArt17_3: exceptions,
      recommendedOutcome: 'sports_purged_legal_hold',
      message:
        'Aprobación parcial con bloqueo legal (Art. 17.3 RGPD / Art. 32 LOPDGDD): procede suprimir los datos deportivos de Rendimiento y mantener bloqueadas las evidencias legales.',
    };
  }

  return {
    success: true,
    status: 'approved_full',
    playerId: params.playerId,
    isMinor,
    accreditationVerified,
    exceptionsArt17_3: [],
    recommendedOutcome: 'full_delete',
    message: 'Aprobación íntegra: no constan excepciones Art. 17.3; procede supresión deportiva y borrado físico completo.',
  };
}

/**
 * Ejecuta (o simula en dry_run) la purga transaccional de datos deportivos de Rendimiento
 * invocando la RPC `public.purge_player_performance_data`.
 */
export async function executePlayerPerformancePurgeCore(
  params: {
    playerId: string;
    mode: 'manual_erasure' | 'scheduled_purge' | 'erasure_art17';
    erasureRequestId?: string | null;
    reasonCode?: LegalHoldReasonCode;
    legalRef?: string | null;
    dryRun?: boolean;
  },
  deps?: RetentionServiceDeps
): Promise<PurgePerformanceResult> {
  assertServerOnly();
  const dryRun = params.dryRun !== false;

  if (!UUID_REGEX.test(params.playerId)) {
    return { success: false, dryRun, error: 'Identificador de jugador inválido.' };
  }

  const auth = await authorizeRetentionAdmin(deps);
  if (!auth.ok) {
    return { success: false, dryRun, error: auth.error };
  }

  // Bloqueo fail-closed en servidor para purgas automáticas sin plazos validados
  if (params.mode === 'scheduled_purge') {
    const policyRes = await getClubRetentionPolicyCore(deps);
    if (!policyRes.success || !policyRes.policy?.autoPurgeAllowed) {
      return {
        success: false,
        dryRun,
        error:
          'Purga automática bloqueada (RETENTION_POLICY_NOT_VALIDATED): los plazos legales de retención permanecen sin validar en club_retention_policies.',
      };
    }
  }

  // En Art. 17, validar previamente legitimación (acreditación en menores)
  if (params.mode === 'erasure_art17') {
    const evalRes = await evaluateArt17ErasureRequestCore({ playerId: params.playerId }, deps);
    if (!evalRes.success || evalRes.status === 'pending_verification' || evalRes.status === 'denied_motivated') {
      return {
        success: false,
        dryRun,
        error: evalRes.message,
      };
    }
  }

  const admin = (deps?.createAdminClient ?? createAdminClient)();
  const { data: rpcData, error: rpcErr } = await admin.rpc('purge_player_performance_data', {
    p_club_id: auth.clubId,
    p_player_id: params.playerId,
    p_mode: params.mode,
    p_erasure_request_id: params.erasureRequestId ?? null,
    p_reason_code: params.reasonCode ?? 'RGPD_PROOF',
    p_legal_ref: params.legalRef ?? null,
    p_dry_run: dryRun,
  });

  if (rpcErr || !rpcData) {
    return {
      success: false,
      dryRun,
      error: rpcErr?.message || 'Error al ejecutar la RPC transaccional purge_player_performance_data.',
    };
  }

  return {
    success: true,
    dryRun: Boolean(rpcData.dry_run),
    erasureMode: rpcData.erasure_mode,
    hasLegalEvidence: Boolean(rpcData.has_legal_evidence),
    rowsAffected: rpcData.rows_affected,
  };
}

/**
 * Criterios de anonimización irreversible y prevención de reidentificación (RET-07):
 * - Exige un mínimo de `minK` deportistas distintos (k-anonimato, por defecto >= 10).
 * - Si el grupo es inferior a `minK`, rechaza generar agregado e indica supresión directa.
 * - Elimina `player_id`, no expone min/max individuales ni genera tabla de equivalencia.
 */
export function buildIrreversibleMetricAggregates(
  samples: RawMetricSampleForAnonymization[],
  minK: number = 10
): IrreversibleMetricAggregate[] {
  const effectiveMinK = Math.max(5, Math.floor(minK));
  const groups = new Map<string, RawMetricSampleForAnonymization[]>();

  for (const s of samples) {
    if (!Number.isFinite(s.value)) continue;
    const key = `${s.seasonId}::${s.category}::${s.metricId}`;
    const arr = groups.get(key) || [];
    arr.push(s);
    groups.set(key, arr);
  }

  const results: IrreversibleMetricAggregate[] = [];
  for (const [, rows] of groups.entries()) {
    const distinctPlayers = new Set(rows.map((r) => r.playerId));
    const sample0 = rows[0];

    if (distinctPlayers.size < effectiveMinK) {
      results.push({
        eligible: false,
        action: 'delete_individual_rows_below_k',
        seasonId: sample0.seasonId,
        category: sample0.category,
        metricId: sample0.metricId,
        distinctPlayersCount: distinctPlayers.size,
        minKRequired: effectiveMinK,
        meanRounded: null,
        reason: `Grupo por debajo del umbral de k-anonimato (${distinctPlayers.size} < ${effectiveMinK}): se suprimen filas individuales sin generar agregado.`,
      });
      continue;
    }

    const avg = rows.reduce((acc, r) => acc + r.value, 0) / rows.length;
    results.push({
      eligible: true,
      action: 'aggregated_anonymously',
      seasonId: sample0.seasonId,
      category: sample0.category,
      metricId: sample0.metricId,
      distinctPlayersCount: distinctPlayers.size,
      minKRequired: effectiveMinK,
      meanRounded: Math.round(avg * 10) / 10,
    });
  }

  return results;
}
