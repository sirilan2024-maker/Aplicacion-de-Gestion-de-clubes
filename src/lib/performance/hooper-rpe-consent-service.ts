/**
 * Sporting Saladar — Servicio Servidor de Consentimiento RGPD v2 para Hooper/RPE (18+)
 * Archivo: src/lib/performance/hooper-rpe-consent-service.ts
 *
 * Reutiliza estrictamente la infraestructura RGPD v2 existente (0 tablas/RPCs duplicadas):
 * - public.rgpd_legal_documents (solo APROBADO_VIGENTE + is_active = true)
 * - public.rgpd_consent_decisions (append-only, fecha UTC)
 * - public.record_rgpd_consent_decision(...) (RPC autoridad final)
 * - public.get_pending_hooper_rpe_revocation_purges(...) (cola de purgas <= 15 días)
 * - public.hooper_rpe_access_audit_log (auditoría sin valores sensibles)
 */

import 'server-only';
import crypto from 'crypto';
import { headers } from 'next/headers';
import { getAuthenticatedContext } from '@/lib/auth-helpers';
import { createClient as createSessionSupabaseClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { computeServerCompletedAgeYears } from '@/lib/health-guard';
import { HOOPER_RPE_CONSENT_PURPOSE } from '@/lib/performance/health-consent-guard';
import { ACTIVE_SEASON_ID } from '@/lib/performance/team-tracking-config';
import {
  recordHooperRpeAccessAudit,
  sanitizeHooperRpeErrorLog,
} from '@/lib/performance/hooper-rpe-governance';

const INSTITUTIONAL_ROLES = new Set(['admin', 'superadmin', 'secretaria', 'secretario']);
const IN_FLIGHT_PLAYER_LOCKS = new Set<string>();

export type ConsentUiState = 'pending' | 'granted' | 'denied' | 'revoked';

export interface ActiveHooperRpeDocument {
  id: string;
  versionCode: string;
  purpose: typeof HOOPER_RPE_CONSENT_PURPOSE;
  title: string;
  fullText: string;
  textSha256: string;
  effectiveFrom: string;
  approvedBy: string | null;
  approvedAt: string | null;
}

export interface OwnHooperRpeConsentStatus {
  success: boolean;
  eligibleForUi: boolean;
  eligibilityBlockCode?:
    | 'UNAUTHENTICATED'
    | 'NOT_A_PLAYER_ACCOUNT'
    | 'BIRTH_DATE_UNVERIFIED'
    | 'MINOR_BLOCKED'
    | 'NO_APPROVED_DOCUMENT';
  eligibilityMessage?: string;
  playerId?: string;
  playerFullName?: string;
  state?: ConsentUiState;
  decidedAtUtc?: string | null;
  acceptedVersionCode?: string | null;
  acceptedDocumentSha256?: string | null;
  acceptedDocumentText?: string | null;
  activeDocument?: ActiveHooperRpeDocument | null;
  purgePending?: boolean;
  purgePendingMessage?: string | null;
  error?: string;
}

export interface ConsentDecisionActionResult {
  success: boolean;
  decisionId?: string;
  state?: ConsentUiState;
  decidedAtUtc?: string;
  versionCode?: string;
  textSha256?: string;
  purgePending?: boolean;
  message?: string;
  code?: string;
  error?: string;
}

export interface AdminConsentPlayerRow {
  playerId: string;
  playerName: string;
  teamName: string;
  seasonId: string;
  state: ConsentUiState;
  decidedAtUtc: string | null;
  versionCode: string | null;
  documentSha256: string | null;
  acceptanceMethod: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  purgeStatus: 'not_applicable' | 'pending_purge' | 'overdue_15d' | 'purged_or_empty';
  historyCount: number;
}

export interface AdminPurgeQueueRow {
  playerId: string;
  triggerReason: string;
  triggeredAtUtc: string;
  maxPurgeDays: number;
  daysElapsed: number;
  daysRemaining: number;
  overdue: boolean;
  wellnessRows: number;
  feedbackRows: number;
}

export interface AdminHooperRpeConsentPanelResult {
  success: boolean;
  activeDocument: {
    versionCode: string;
    textSha256: string;
    effectiveFrom: string;
    approvedBy: string | null;
    approvedAt: string | null;
  } | null;
  rows: AdminConsentPlayerRow[];
  purgeQueue: AdminPurgeQueueRow[];
  error?: string;
}

export interface HooperRpeConsentServiceDeps {
  getAuthenticatedContext?: typeof getAuthenticatedContext;
  createAdminClient?: typeof createAdminClient;
  createSessionClient?: typeof createSessionSupabaseClient;
  getRequestMetadata?: () => Promise<{ ipAddress: string | null; userAgent: string | null }>;
}

function assertServerOnly() {
  if (typeof window !== 'undefined') {
    throw new Error('[hooper-rpe-consent-service] Acceso denegado: módulo exclusivo de servidor.');
  }
}

export function computeCanonicalDocumentSha256(fullText: string): string {
  return crypto.createHash('sha256').update(fullText, 'utf8').digest('hex');
}

async function resolveServerRequestMetadata(deps?: HooperRpeConsentServiceDeps): Promise<{
  ipAddress: string | null;
  userAgent: string | null;
}> {
  if (deps?.getRequestMetadata) {
    return deps.getRequestMetadata();
  }
  try {
    const h = await headers();
    const rawForwarded = h.get('x-forwarded-for') || h.get('x-real-ip') || '';
    const firstIp = rawForwarded.split(',')[0]?.trim() || null;
    const validIp =
      firstIp && (/^[0-9a-fA-F:.]{3,45}$/.test(firstIp) ? firstIp : null);
    const rawUa = h.get('user-agent')?.trim() || null;
    // Minimización de metadatos de sesión (longitud acotada, sin cookies ni tokens)
    const cleanUa = rawUa ? rawUa.slice(0, 180) : null;
    return { ipAddress: validIp, userAgent: cleanUa };
  } catch {
    return { ipAddress: null, userAgent: null };
  }
}

function mapDecisionTypeToUiState(decisionType: string | null | undefined): ConsentUiState {
  if (decisionType === 'OTORGADO') return 'granted';
  if (decisionType === 'REVOCADO') return 'revoked';
  if (decisionType === 'DENEGADO') return 'denied';
  return 'pending';
}

/**
 * A. Consulta exclusivamente el documento APROBADO_VIGENTE + is_active=true
 *    para `seguimiento_rendimiento_hooper_rpe`. Nunca devuelve borradores ni texto inventado.
 */
export async function getActiveHooperRpeLegalDocumentCore(
  deps?: HooperRpeConsentServiceDeps
): Promise<{ success: boolean; document: ActiveHooperRpeDocument | null; error?: string }> {
  assertServerOnly();
  const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
  const { context, error } = await resolveAuth();
  if (!context || error || !context.profile?.club_id) {
    return { success: false, document: null, error: 'Usuario no autenticado.' };
  }

  const admin = (deps?.createAdminClient ?? createAdminClient)();
  const { data: doc, error: docErr } = await admin
    .from('rgpd_legal_documents')
    .select('id, club_id, season_id, version_code, purpose, title, full_text, text_sha256, legal_validation_status, is_active, effective_from, approved_by, approved_at')
    .eq('club_id', context.profile.club_id)
    .eq('season_id', ACTIVE_SEASON_ID)
    .eq('purpose', HOOPER_RPE_CONSENT_PURPOSE)
    .eq('legal_validation_status', 'APROBADO_VIGENTE')
    .eq('is_active', true)
    .order('effective_from', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (docErr) {
    sanitizeHooperRpeErrorLog('GET_ACTIVE_HOOPER_RPE_DOC', docErr);
    return { success: false, document: null, error: 'No se pudo consultar el documento legal vigente.' };
  }

  if (!doc || doc.legal_validation_status !== 'APROBADO_VIGENTE' || doc.is_active !== true) {
    return { success: true, document: null };
  }

  return {
    success: true,
    document: {
      id: doc.id,
      versionCode: doc.version_code,
      purpose: HOOPER_RPE_CONSENT_PURPOSE,
      title: doc.title,
      fullText: doc.full_text,
      textSha256: doc.text_sha256,
      effectiveFrom: doc.effective_from,
      approvedBy: doc.approved_by ?? null,
      approvedAt: doc.approved_at ?? null,
    },
  };
}

/**
 * Resuelve el jugador estrictamente desde auth.uid() (NUNCA desde un player_id enviado por el cliente).
 */
async function resolveAuthenticatedAdultPlayer(
  deps?: HooperRpeConsentServiceDeps
): Promise<
  | {
      ok: true;
      userId: string;
      clubId: string;
      player: { id: string; club_id: string; team_id: string | null; first_name: string; last_name: string; birth_date: string | null; user_auth_id: string };
      ageYears: number;
    }
  | {
      ok: false;
      code: 'UNAUTHENTICATED' | 'NOT_A_PLAYER_ACCOUNT' | 'BIRTH_DATE_UNVERIFIED' | 'MINOR_BLOCKED';
      message: string;
    }
> {
  const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
  const { context, error } = await resolveAuth();
  if (!context || error || !context.profile?.club_id) {
    return { ok: false, code: 'UNAUTHENTICATED', message: 'Debes iniciar sesión para gestionar tu consentimiento.' };
  }

  const admin = (deps?.createAdminClient ?? createAdminClient)();
  const { data: player } = await admin
    .from('players')
    .select('id, club_id, team_id, first_name, last_name, birth_date, user_auth_id, status')
    .eq('club_id', context.profile.club_id)
    .eq('user_auth_id', context.user.id)
    .neq('status', 'inactive')
    .neq('status', 'legal_hold_erased')
    .maybeSingle();

  if (!player || player.user_auth_id !== context.user.id) {
    return {
      ok: false,
      code: 'NOT_A_PLAYER_ACCOUNT',
      message: 'Solo el propio deportista titular de la cuenta puede consultar o gestionar su consentimiento Hooper/RPE.',
    };
  }

  const ageYears = computeServerCompletedAgeYears(player.birth_date);
  if (ageYears === null) {
    return {
      ok: false,
      code: 'BIRTH_DATE_UNVERIFIED',
      message: 'Tu fecha de nacimiento no consta o no es válida en el censo del club. Contacta con Secretaría antes de continuar.',
    };
  }

  if (ageYears < 18) {
    return {
      ok: false,
      code: 'MINOR_BLOCKED',
      message: 'El seguimiento Hooper/RPE está restringido exclusivamente a deportistas mayores de 18 años.',
    };
  }

  return {
    ok: true,
    userId: context.user.id,
    clubId: context.profile.club_id,
    player,
    ageYears,
  };
}

/**
 * B. Consulta el estado vigente de consentimiento Hooper/RPE del propio deportista adulto.
 */
export async function getOwnHooperRpeConsentStatusCore(
  deps?: HooperRpeConsentServiceDeps
): Promise<OwnHooperRpeConsentStatus> {
  assertServerOnly();
  const resolved = await resolveAuthenticatedAdultPlayer(deps);
  if (!resolved.ok) {
    return {
      success: resolved.code !== 'UNAUTHENTICATED',
      eligibleForUi: false,
      eligibilityBlockCode: resolved.code,
      eligibilityMessage: resolved.message,
      error: resolved.code === 'UNAUTHENTICATED' ? resolved.message : undefined,
    };
  }

  const admin = (deps?.createAdminClient ?? createAdminClient)();
  const docRes = await getActiveHooperRpeLegalDocumentCore(deps);
  const activeDoc = docRes.document;

  const { data: decisions } = await admin
    .from('rgpd_consent_decisions')
    .select('id, legal_document_id, decision_type, decided_at, created_at')
    .eq('club_id', resolved.clubId)
    .eq('player_id', resolved.player.id)
    .eq('season_id', ACTIVE_SEASON_ID)
    .eq('purpose', HOOPER_RPE_CONSENT_PURPOSE)
    .order('decided_at', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1);

  const latest = decisions?.[0] ?? null;
  const state = mapDecisionTypeToUiState(latest?.decision_type);

  let acceptedVersionCode: string | null = null;
  let acceptedDocumentSha256: string | null = null;
  let acceptedDocumentText: string | null = null;

  if (latest?.legal_document_id) {
    const { data: acceptedDoc } = await admin
      .from('rgpd_legal_documents')
      .select('id, version_code, text_sha256, full_text')
      .eq('id', latest.legal_document_id)
      .eq('club_id', resolved.clubId)
      .maybeSingle();

    acceptedVersionCode = acceptedDoc?.version_code ?? null;
    acceptedDocumentSha256 = acceptedDoc?.text_sha256 ?? null;
    acceptedDocumentText = acceptedDoc?.full_text ?? null;
  }

  // Si está revocado o denegado, comprobar si quedan filas pendientes en cola de purga <= 15 días
  let purgePending = false;
  let purgePendingMessage: string | null = null;
  if (state === 'revoked' || state === 'denied') {
    const [wRes, fRes] = await Promise.all([
      admin.from('player_daily_wellness').select('id').eq('club_id', resolved.clubId).eq('player_id', resolved.player.id).limit(1),
      admin.from('player_session_feedback').select('id').eq('club_id', resolved.clubId).eq('player_id', resolved.player.id).limit(1),
    ]);
    purgePending = (wRes.data?.length || 0) > 0 || (fRes.data?.length || 0) > 0;
    purgePendingMessage = purgePending
      ? 'Revocación registrada: el acceso y nuevas recogidas están bloqueados de inmediato. La eliminación de registros anteriores está en cola y se completará en un máximo de 15 días.'
      : 'No constan respuestas Hooper/RPE pendientes de purga.';
  }

  if (!activeDoc && state === 'pending') {
    return {
      success: true,
      eligibleForUi: true,
      eligibilityBlockCode: 'NO_APPROVED_DOCUMENT',
      eligibilityMessage: 'El consentimiento Hooper/RPE todavía no está disponible porque no existe un documento legal aprobado y vigente.',
      playerId: resolved.player.id,
      playerFullName: `${resolved.player.first_name} ${resolved.player.last_name}`.trim(),
      state: 'pending',
      activeDocument: null,
    };
  }

  return {
    success: true,
    eligibleForUi: true,
    playerId: resolved.player.id,
    playerFullName: `${resolved.player.first_name} ${resolved.player.last_name}`.trim(),
    state,
    decidedAtUtc: latest?.decided_at ?? latest?.created_at ?? null,
    acceptedVersionCode,
    acceptedDocumentSha256,
    acceptedDocumentText,
    activeDocument: activeDoc,
    purgePending,
    purgePendingMessage,
  };
}

/**
 * C. Registra consentimiento explícito del propio deportista adulto vía `record_rgpd_consent_decision`.
 *    No acepta player_id, versión ni hash del cliente; protege contra doble clic / concurrencia.
 */
export async function acceptOwnHooperRpeConsentCore(
  params: {
    hasReadInformation: boolean;
    grantsExplicitConsent: boolean;
  },
  deps?: HooperRpeConsentServiceDeps
): Promise<ConsentDecisionActionResult> {
  assertServerOnly();

  if (params.hasReadInformation !== true || params.grantsExplicitConsent !== true) {
    return {
      success: false,
      code: 'CONFIRMATIONS_REQUIRED',
      error: 'Debes marcar ambas casillas independientes de lectura y consentimiento explícito antes de aceptar.',
    };
  }

  const resolved = await resolveAuthenticatedAdultPlayer(deps);
  if (!resolved.ok) {
    return { success: false, code: resolved.code, error: resolved.message };
  }

  const lockKey = `${resolved.clubId}:${resolved.player.id}`;
  if (IN_FLIGHT_PLAYER_LOCKS.has(lockKey)) {
    return {
      success: false,
      code: 'CONCURRENT_REQUEST_IN_PROGRESS',
      error: 'Ya hay una solicitud de registro de consentimiento en curso. Espera unos segundos.',
    };
  }

  IN_FLIGHT_PLAYER_LOCKS.add(lockKey);
  try {
    const docRes = await getActiveHooperRpeLegalDocumentCore(deps);
    if (!docRes.success || !docRes.document) {
      return {
        success: false,
        code: 'NO_APPROVED_DOCUMENT',
        error: 'El consentimiento Hooper/RPE no está disponible: no consta un documento legal aprobado y vigente.',
      };
    }

    const activeDoc = docRes.document;
    const computedSha = computeCanonicalDocumentSha256(activeDoc.fullText);
    if (activeDoc.textSha256 && activeDoc.textSha256.toLowerCase() !== computedSha.toLowerCase()) {
      return {
        success: false,
        code: 'DOCUMENT_HASH_MISMATCH',
        error: 'Integridad documental no verificada: el hash del documento activo no coincide con su contenido.',
      };
    }

    const admin = (deps?.createAdminClient ?? createAdminClient)();

    // Protección contra duplicidad consecutiva (doble clic sobre la misma versión ya otorgada)
    const { data: latestRows } = await admin
      .from('rgpd_consent_decisions')
      .select('id, decision_type, legal_document_id, decided_at')
      .eq('club_id', resolved.clubId)
      .eq('player_id', resolved.player.id)
      .eq('season_id', ACTIVE_SEASON_ID)
      .eq('purpose', HOOPER_RPE_CONSENT_PURPOSE)
      .order('decided_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(1);

    const latest = latestRows?.[0];
    if (latest && latest.decision_type === 'OTORGADO' && latest.legal_document_id === activeDoc.id) {
      return {
        success: true,
        decisionId: latest.id,
        state: 'granted',
        decidedAtUtc: latest.decided_at,
        versionCode: activeDoc.versionCode,
        textSha256: activeDoc.textSha256,
        code: 'ALREADY_GRANTED_IDEMPOTENT',
        message: 'Tu consentimiento para esta versión ya consta registrado y vigente.',
      };
    }

    const meta = await resolveServerRequestMetadata(deps);
    const sessionClient = await (deps?.createSessionClient ?? createSessionSupabaseClient)();
    const signerFullName = `${resolved.player.first_name} ${resolved.player.last_name}`.trim();

    const { data: newDecisionId, error: rpcErr } = await sessionClient.rpc('record_rgpd_consent_decision', {
      p_player_id: resolved.player.id,
      p_legal_document_id: activeDoc.id,
      p_decision_type: 'OTORGADO',
      p_signer_role: 'TITULAR_ADULTO',
      p_signer_name: signerFullName,
      p_acceptance_method: 'PORTAL_DEPORTISTA_DIGITAL',
      p_accreditation_id: null,
      p_administrative_justification: null,
      p_ip_address: meta.ipAddress,
      p_user_agent: meta.userAgent,
    });

    if (rpcErr || !newDecisionId) {
      sanitizeHooperRpeErrorLog('ACCEPT_HOOPER_RPE_CONSENT_RPC', rpcErr);
      return {
        success: false,
        code: 'RPC_CONSENT_REJECTED',
        error: 'No se pudo registrar el consentimiento en el registro RGPD v2.',
      };
    }

    await recordHooperRpeAccessAudit(
      {
        clubId: resolved.clubId,
        actorId: resolved.userId,
        actorRole: 'player',
        playerId: resolved.player.id,
        channel: 'hooper_rpe_config',
        action: 'GRANT_HOOPER_RPE_CONSENT',
        allowed: true,
        reasonCode: 'OTORGADO',
      },
      admin
    );

    return {
      success: true,
      decisionId: String(newDecisionId),
      state: 'granted',
      decidedAtUtc: new Date().toISOString(),
      versionCode: activeDoc.versionCode,
      textSha256: activeDoc.textSha256,
      message: 'Consentimiento explícito registrado correctamente.',
    };
  } finally {
    IN_FLIGHT_PLAYER_LOCKS.delete(lockKey);
  }
}

/**
 * D. Registra revocación del propio deportista adulto vía `record_rgpd_consent_decision`.
 *    Bloquea de inmediato nuevos accesos/escrituras y comprueba si hay filas pendientes de purga <= 15d.
 */
export async function revokeOwnHooperRpeConsentCore(
  deps?: HooperRpeConsentServiceDeps
): Promise<ConsentDecisionActionResult> {
  assertServerOnly();
  const resolved = await resolveAuthenticatedAdultPlayer(deps);
  if (!resolved.ok) {
    return { success: false, code: resolved.code, error: resolved.message };
  }

  const lockKey = `${resolved.clubId}:${resolved.player.id}:revoke`;
  if (IN_FLIGHT_PLAYER_LOCKS.has(lockKey)) {
    return {
      success: false,
      code: 'CONCURRENT_REQUEST_IN_PROGRESS',
      error: 'Ya hay una solicitud de revocación en curso.',
    };
  }

  IN_FLIGHT_PLAYER_LOCKS.add(lockKey);
  try {
    const admin = (deps?.createAdminClient ?? createAdminClient)();
    const docRes = await getActiveHooperRpeLegalDocumentCore(deps);

    const { data: latestRows } = await admin
      .from('rgpd_consent_decisions')
      .select('id, decision_type, legal_document_id, decided_at')
      .eq('club_id', resolved.clubId)
      .eq('player_id', resolved.player.id)
      .eq('season_id', ACTIVE_SEASON_ID)
      .eq('purpose', HOOPER_RPE_CONSENT_PURPOSE)
      .order('decided_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(1);

    const latest = latestRows?.[0];
    const targetDocId = docRes.document?.id ?? latest?.legal_document_id ?? null;

    if (!targetDocId) {
      return {
        success: false,
        code: 'NO_DOCUMENT_TO_REVOKE',
        error: 'No existe un documento o consentimiento Hooper/RPE vigente para revocar.',
      };
    }

    if (latest && latest.decision_type === 'REVOCADO') {
      const [wRes, fRes] = await Promise.all([
        admin.from('player_daily_wellness').select('id').eq('club_id', resolved.clubId).eq('player_id', resolved.player.id).limit(1),
        admin.from('player_session_feedback').select('id').eq('club_id', resolved.clubId).eq('player_id', resolved.player.id).limit(1),
      ]);
      const purgePending = (wRes.data?.length || 0) > 0 || (fRes.data?.length || 0) > 0;
      return {
        success: true,
        decisionId: latest.id,
        state: 'revoked',
        decidedAtUtc: latest.decided_at,
        purgePending,
        code: 'ALREADY_REVOKED_IDEMPOTENT',
        message: purgePending
          ? 'Tu consentimiento ya estaba revocado. La purga de registros anteriores sigue en cola (plazo máximo 15 días).'
          : 'Tu consentimiento ya estaba revocado y no constan respuestas pendientes de purga.',
      };
    }

    const meta = await resolveServerRequestMetadata(deps);
    const sessionClient = await (deps?.createSessionClient ?? createSessionSupabaseClient)();
    const signerFullName = `${resolved.player.first_name} ${resolved.player.last_name}`.trim();

    const { data: newDecisionId, error: rpcErr } = await sessionClient.rpc('record_rgpd_consent_decision', {
      p_player_id: resolved.player.id,
      p_legal_document_id: targetDocId,
      p_decision_type: 'REVOCADO',
      p_signer_role: 'TITULAR_ADULTO',
      p_signer_name: signerFullName,
      p_acceptance_method: 'PORTAL_DEPORTISTA_DIGITAL',
      p_accreditation_id: null,
      p_administrative_justification: null,
      p_ip_address: meta.ipAddress,
      p_user_agent: meta.userAgent,
    });

    if (rpcErr || !newDecisionId) {
      sanitizeHooperRpeErrorLog('REVOKE_HOOPER_RPE_CONSENT_RPC', rpcErr);
      return {
        success: false,
        code: 'RPC_REVOCATION_REJECTED',
        error: 'No se pudo registrar la revocación en el registro RGPD v2.',
      };
    }

    const [wRes, fRes] = await Promise.all([
      admin.from('player_daily_wellness').select('id').eq('club_id', resolved.clubId).eq('player_id', resolved.player.id).limit(1),
      admin.from('player_session_feedback').select('id').eq('club_id', resolved.clubId).eq('player_id', resolved.player.id).limit(1),
    ]);
    const purgePending = (wRes.data?.length || 0) > 0 || (fRes.data?.length || 0) > 0;

    await recordHooperRpeAccessAudit(
      {
        clubId: resolved.clubId,
        actorId: resolved.userId,
        actorRole: 'player',
        playerId: resolved.player.id,
        channel: 'hooper_rpe_config',
        action: 'REVOKE_HOOPER_RPE_CONSENT',
        allowed: true,
        reasonCode: purgePending ? 'REVOCADO_PURGE_QUEUED' : 'REVOCADO_NO_DATA',
      },
      admin
    );

    return {
      success: true,
      decisionId: String(newDecisionId),
      state: 'revoked',
      decidedAtUtc: new Date().toISOString(),
      purgePending,
      message: purgePending
        ? 'Revocación registrada con efecto inmediato. No se recogerán nuevas respuestas y tus registros anteriores quedan en cola de purga (plazo máximo 15 días).'
        : 'Revocación registrada con efecto inmediato. No se recogerán nuevas respuestas Hooper/RPE.',
    };
  } finally {
    IN_FLIGHT_PLAYER_LOCKS.delete(lockKey);
  }
}

/**
 * Panel administrativo de solo lectura para Secretaría / Administración del club.
 * NUNCA consulta ni devuelve respuestas Hooper/RPE ni datos clínicos.
 */
export async function getAdminHooperRpeConsentAuditPanelCore(
  params?: { includeTechnicalEvidence?: boolean },
  deps?: HooperRpeConsentServiceDeps
): Promise<AdminHooperRpeConsentPanelResult> {
  assertServerOnly();
  const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
  const { context, error } = await resolveAuth();
  if (!context || error || !context.profile?.club_id) {
    return { success: false, activeDocument: null, rows: [], purgeQueue: [], error: 'Usuario no autenticado.' };
  }

  const allRoles = [
    String(context.profile.role || '').toLowerCase(),
    ...(Array.isArray((context.profile as any).roles)
      ? (context.profile as any).roles.map((r: any) => String(r).toLowerCase())
      : []),
  ].filter(Boolean);

  const institutionalRole = allRoles.find((r) => INSTITUTIONAL_ROLES.has(r));
  if (!institutionalRole) {
    return {
      success: false,
      activeDocument: null,
      rows: [],
      purgeQueue: [],
      error: 'Acceso denegado: solo Secretaría o Administración del club pueden consultar evidencias RGPD.',
    };
  }

  const clubId = context.profile.club_id;
  const admin = (deps?.createAdminClient ?? createAdminClient)();
  const includeTech = params?.includeTechnicalEvidence === true;

  await recordHooperRpeAccessAudit(
    {
      clubId,
      actorId: context.user.id,
      actorRole: institutionalRole,
      playerId: null,
      channel: 'hooper_rpe_config',
      action: includeTech ? 'ADMIN_READ_CONSENTS_WITH_TECH_EVIDENCE' : 'ADMIN_READ_CONSENTS_PANEL',
      allowed: true,
      reasonCode: 'AUTHORIZED',
    },
    admin
  );

  const [docRes, teamsRes, playersRes, docsAllRes, decisionsRes, queueRpc] = await Promise.all([
    getActiveHooperRpeLegalDocumentCore(deps),
    admin.from('teams').select('id, name').eq('club_id', clubId).eq('season_id', ACTIVE_SEASON_ID),
    admin.from('players').select('id, first_name, last_name, team_id, status').eq('club_id', clubId).neq('status', 'legal_hold_erased'),
    admin.from('rgpd_legal_documents').select('id, version_code, text_sha256').eq('club_id', clubId).eq('purpose', HOOPER_RPE_CONSENT_PURPOSE),
    admin
      .from('rgpd_consent_decisions')
      .select('id, player_id, legal_document_id, decision_type, acceptance_method, ip_address, user_agent, decided_at, created_at')
      .eq('club_id', clubId)
      .eq('season_id', ACTIVE_SEASON_ID)
      .eq('purpose', HOOPER_RPE_CONSENT_PURPOSE)
      .order('decided_at', { ascending: false })
      .order('created_at', { ascending: false }),
    admin.rpc('get_pending_hooper_rpe_revocation_purges', { p_club_id: clubId }),
  ]);

  const teamMap = new Map<string, string>();
  for (const t of teamsRes.data || []) teamMap.set(t.id, t.name);

  const docMap = new Map<string, { versionCode: string; sha256: string }>();
  for (const d of docsAllRes.data || []) docMap.set(d.id, { versionCode: d.version_code, sha256: d.text_sha256 });

  const purgeMap = new Map<string, AdminPurgeQueueRow>();
  const purgeQueue: AdminPurgeQueueRow[] = (Array.isArray(queueRpc.data) ? queueRpc.data : []).map((q: any) => {
    const item: AdminPurgeQueueRow = {
      playerId: q.player_id,
      triggerReason: q.trigger_reason,
      triggeredAtUtc: q.triggered_at,
      maxPurgeDays: Number(q.max_purge_days ?? 15),
      daysElapsed: Number(q.days_elapsed ?? 0),
      daysRemaining: Number(q.days_remaining ?? 15),
      overdue: Boolean(q.overdue),
      wellnessRows: Number(q.wellness_rows ?? 0),
      feedbackRows: Number(q.feedback_rows ?? 0),
    };
    purgeMap.set(item.playerId, item);
    return item;
  });

  const decisionsByPlayer = new Map<string, any[]>();
  for (const d of decisionsRes.data || []) {
    const arr = decisionsByPlayer.get(d.player_id) || [];
    arr.push(d);
    decisionsByPlayer.set(d.player_id, arr);
  }

  const rows: AdminConsentPlayerRow[] = (playersRes.data || []).map((pl: any) => {
    const history = decisionsByPlayer.get(pl.id) || [];
    const latest = history[0] ?? null;
    const state = mapDecisionTypeToUiState(latest?.decision_type);
    const docMeta = latest?.legal_document_id ? docMap.get(latest.legal_document_id) : null;
    const qRow = purgeMap.get(pl.id);

    const purgeStatus: AdminConsentPlayerRow['purgeStatus'] =
      state !== 'revoked' && state !== 'denied'
        ? 'not_applicable'
        : qRow
        ? qRow.overdue
          ? 'overdue_15d'
          : 'pending_purge'
        : 'purged_or_empty';

    const row: AdminConsentPlayerRow = {
      playerId: pl.id,
      playerName: `${pl.first_name || ''} ${pl.last_name || ''}`.trim(),
      teamName: (pl.team_id && teamMap.get(pl.team_id)) || 'Sin equipo',
      seasonId: ACTIVE_SEASON_ID,
      state,
      decidedAtUtc: latest?.decided_at ?? latest?.created_at ?? null,
      versionCode: docMeta?.versionCode ?? null,
      documentSha256: docMeta?.sha256 ?? null,
      acceptanceMethod: latest?.acceptance_method ?? null,
      purgeStatus,
      historyCount: history.length,
    };

    if (includeTech) {
      row.ipAddress = latest?.ip_address ?? null;
      row.userAgent = latest?.user_agent ?? null;
    }

    return row;
  });

  return {
    success: true,
    activeDocument: docRes.document
      ? {
          versionCode: docRes.document.versionCode,
          textSha256: docRes.document.textSha256,
          effectiveFrom: docRes.document.effectiveFrom,
          approvedBy: docRes.document.approvedBy,
          approvedAt: docRes.document.approvedAt,
        }
      : null,
    rows,
    purgeQueue,
  };
}

/**
 * Publicación controlada de un documento YA APROBADO institucionalmente (Presidencia / Junta).
 * NO aprueba borradores automáticamente: exige confirmación expresa de aprobación jurídica,
 * calcula text_sha256 en servidor, desactiva versiones previas e inserta la nueva versión inmutable.
 */
export async function publishApprovedHooperRpeLegalDocumentCore(
  params: {
    versionCode: string;
    title: string;
    fullText: string;
    legalBasisArticle6: string;
    specialConditionArticle9: string;
    approvedBy: string;
    approvedAtUtc: string;
    legalValidationStatus: 'APROBADO_VIGENTE';
  },
  deps?: HooperRpeConsentServiceDeps
): Promise<{ success: boolean; documentId?: string; textSha256?: string; error?: string }> {
  assertServerOnly();
  const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
  const { context, error } = await resolveAuth();
  if (!context || error || !context.profile?.club_id) {
    return { success: false, error: 'Usuario no autenticado.' };
  }

  const allRoles = [
    String(context.profile.role || '').toLowerCase(),
    ...(Array.isArray((context.profile as any).roles)
      ? (context.profile as any).roles.map((r: any) => String(r).toLowerCase())
      : []),
  ];
  if (!allRoles.some((r) => INSTITUTIONAL_ROLES.has(r))) {
    return { success: false, error: 'Solo los roles institucionales autorizados pueden publicar un documento aprobado.' };
  }

  if (params.legalValidationStatus !== 'APROBADO_VIGENTE') {
    return { success: false, error: 'No se permite publicar documentos que no estén en estado APROBADO_VIGENTE.' };
  }

  if (!params.versionCode.trim() || !params.title.trim() || params.fullText.trim().length < 50 || !params.approvedBy.trim()) {
    return { success: false, error: 'Faltan metadatos obligatorios de versión, texto íntegro o responsable de aprobación.' };
  }

  const textSha256 = computeCanonicalDocumentSha256(params.fullText);
  const clubId = context.profile.club_id;
  const admin = (deps?.createAdminClient ?? createAdminClient)();

  // Desactivar versión previa activa de la misma finalidad (conservando historial inmutable)
  await admin
    .from('rgpd_legal_documents')
    .update({ is_active: false, legal_validation_status: 'OBSOLETO_HISTORICO', effective_until: new Date().toISOString() })
    .eq('club_id', clubId)
    .eq('season_id', ACTIVE_SEASON_ID)
    .eq('purpose', HOOPER_RPE_CONSENT_PURPOSE)
    .eq('is_active', true);

  const { data: inserted, error: insErr } = await admin
    .from('rgpd_legal_documents')
    .insert({
      club_id: clubId,
      season_id: ACTIVE_SEASON_ID,
      version_code: params.versionCode.trim(),
      purpose: HOOPER_RPE_CONSENT_PURPOSE,
      title: params.title.trim(),
      full_text: params.fullText,
      text_sha256: textSha256,
      legal_basis_article_6: params.legalBasisArticle6.trim(),
      special_condition_article_9: params.specialConditionArticle9.trim(),
      legal_validation_status: 'APROBADO_VIGENTE',
      is_active: true,
      approved_by: params.approvedBy.trim(),
      approved_at: params.approvedAtUtc,
      effective_from: new Date().toISOString(),
    })
    .select('id')
    .single();

  if (insErr || !inserted?.id) {
    sanitizeHooperRpeErrorLog('PUBLISH_APPROVED_HOOPER_RPE_DOC', insErr);
    return { success: false, error: 'No se pudo publicar la versión aprobada del documento.' };
  }

  return { success: true, documentId: inserted.id, textSha256 };
}
