'use server';

import { getAuthenticatedContext } from '@/lib/auth-helpers';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ACTIVE_SEASON_ID } from '@/lib/performance/team-tracking-config';
import {
  RGPD_PURPOSES_CATALOG,
  type RgpdDecisionType,
  type RgpdPurposeId,
} from '@/lib/rgpd/flexible-consent-service';

const ALLOWED_DECISIONS = new Set<RgpdDecisionType>(['OTORGADO', 'DENEGADO', 'REVOCADO']);

export interface FlexibleRgpdUiState {
  success: boolean;
  eligible: boolean;
  playerId: string | null;
  policyVersion: string;
  policyReadAt: string | null;
  policySha256?: string | null;
  purposes: Array<{
    purpose: RgpdPurposeId;
    label: string;
    status: 'OTORGADO' | 'DENEGADO' | 'REVOCADO' | 'PENDIENTE';
    documentVersion: string | null;
    documentSha256?: string | null;
    decidedAt: string | null;
    blockedByClubPolicy: boolean;
    requiresMinorAccreditation: boolean;
    minorAccredited: boolean;
  }>;
  error?: string;
}

async function resolveOwnOrAccreditedPlayer(userId: string, clubId: string) {
  const admin = createAdminClient();

  // 1. Propio jugador adulto/titular vinculado por user_auth_id
  const { data: ownPlayer } = await admin
    .from('players')
    .select('id, club_id, birth_date, first_name, last_name, user_auth_id')
    .eq('club_id', clubId)
    .eq('user_auth_id', userId)
    .maybeSingle();

  if (ownPlayer) {
    return { player: ownPlayer, accreditation: null, isMinor: isMinorFromBirthDate(ownPlayer.birth_date) };
  }

  // 2. Representante legal con acreditación plena vigente (ACREDITADA_PLENA)
  const { data: acc } = await admin
    .from('rgpd_representation_accreditations')
    .select('id, player_id, accreditation_status, verified_at, relationship_type')
    .eq('club_id', clubId)
    .eq('representative_profile_id', userId)
    .eq('accreditation_status', 'ACREDITADA_PLENA')
    .not('verified_at', 'is', null)
    .order('verified_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!acc) {
    // 3. Fallback solo para vincular ficha familiar por tutor_id (accreditation=null -> seguirá exigiendo ACREDITADA_PLENA en menores)
    const { data: tutoredPlayer } = await admin
      .from('players')
      .select('id, club_id, birth_date, first_name, last_name, user_auth_id')
      .eq('club_id', clubId)
      .eq('tutor_id', userId)
      .limit(1)
      .maybeSingle();

    if (!tutoredPlayer) return null;
    return { player: tutoredPlayer, accreditation: null, isMinor: isMinorFromBirthDate(tutoredPlayer.birth_date) };
  }

  const { data: minorPlayer } = await admin
    .from('players')
    .select('id, club_id, birth_date, first_name, last_name, user_auth_id')
    .eq('club_id', clubId)
    .eq('id', acc.player_id)
    .maybeSingle();

  if (!minorPlayer) return null;
  return { player: minorPlayer, accreditation: acc, isMinor: isMinorFromBirthDate(minorPlayer.birth_date) };
}

function isMinorFromBirthDate(birthDate?: string | null): boolean {
  if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return true;
  const [y, m, d] = birthDate.split('-').map(Number);
  const dob = new Date(Date.UTC(y, m - 1, d));
  const now = new Date();
  const cutoff18 = new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));
  return dob.getTime() > cutoff18.getTime();
}

export async function getOwnFlexibleRgpdStateAction(): Promise<FlexibleRgpdUiState> {
  const { context, error: authErr } = await getAuthenticatedContext();
  if (authErr || !context?.user?.id || !context.profile?.club_id) {
    return {
      success: false,
      eligible: false,
      playerId: null,
      policyVersion: '2026.1',
      policyReadAt: null,
      purposes: [],
      error: 'No autenticado',
    };
  }

  const resolved = await resolveOwnOrAccreditedPlayer(context.user.id, context.profile.club_id);
  if (!resolved) {
    return {
      success: true,
      eligible: false,
      playerId: null,
      policyVersion: '2026.1',
      policyReadAt: null,
      purposes: [],
    };
  }

  const admin = createAdminClient();
  const { data: policyEvent } = await admin
    .from('rgpd_administrative_dossier_events')
    .select('created_at, metadata')
    .eq('club_id', context.profile.club_id)
    .eq('player_id', resolved.player.id)
    .eq('season_id', ACTIVE_SEASON_ID)
    .eq('event_type', 'POLICY_READ_ACKNOWLEDGED')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: decisions } = await admin
    .from('rgpd_consent_decisions')
    .select('purpose, decision_type, decided_at, rgpd_legal_documents(version_code)')
    .eq('club_id', context.profile.club_id)
    .eq('player_id', resolved.player.id)
    .eq('season_id', ACTIVE_SEASON_ID)
    .order('decided_at', { ascending: false });

  const latestByPurpose = new Map<
    string,
    { status: RgpdDecisionType; version: string | null; sha256: string | null; decidedAt: string | null }
  >();
  for (const row of decisions || []) {
    if (!latestByPurpose.has(row.purpose)) {
      const doc = Array.isArray(row.rgpd_legal_documents) ? row.rgpd_legal_documents[0] : row.rgpd_legal_documents;
      latestByPurpose.set(row.purpose, {
        status: row.decision_type as RgpdDecisionType,
        version: doc?.version_code ?? null,
        sha256: null,
        decidedAt: row.decided_at ?? null,
      });
    }
  }

  // Recuperar también decisiones individuales persistidas en rgpd_administrative_dossier_events
  const { data: dossierConsentEvents } = await admin
    .from('rgpd_administrative_dossier_events')
    .select('event_type, created_at, metadata')
    .eq('club_id', context.profile.club_id)
    .eq('player_id', resolved.player.id)
    .eq('season_id', ACTIVE_SEASON_ID)
    .in('event_type', ['CONSENT_OTORGADO', 'CONSENT_DENEGADO', 'CONSENT_REVOCADO'])
    .order('created_at', { ascending: false });

  for (const ev of dossierConsentEvents || []) {
    const meta = (ev.metadata ?? {}) as {
      purpose?: string;
      decision?: RgpdDecisionType;
      document_version?: string;
      document_sha256?: string | null;
    };
    if (!meta.purpose || !meta.decision) continue;
    const prev = latestByPurpose.get(meta.purpose);
    const evTs = ev.created_at ? new Date(ev.created_at).getTime() : 0;
    const prevTs = prev?.decidedAt ? new Date(prev.decidedAt).getTime() : -1;
    if (!prev || evTs >= prevTs) {
      latestByPurpose.set(meta.purpose, {
        status: meta.decision,
        version: meta.document_version ?? '2026.1',
        sha256: meta.document_sha256 ?? null,
        decidedAt: ev.created_at ?? null,
      });
    }
  }

  const purposes = (Object.keys(RGPD_PURPOSES_CATALOG) as RgpdPurposeId[]).map((purpose) => {
    const def = RGPD_PURPOSES_CATALOG[purpose];
    const latest = latestByPurpose.get(purpose);
    return {
      purpose,
      label: def.label,
      status: latest?.status ?? ('PENDIENTE' as const),
      documentVersion: latest?.version ?? null,
      documentSha256: latest?.sha256 ?? null,
      decidedAt: latest?.decidedAt ?? null,
      blockedByClubPolicy: def.currentlyBlockedByPolicy,
      requiresMinorAccreditation: resolved.isMinor,
      minorAccredited: Boolean(resolved.accreditation?.accreditation_status === 'ACREDITADA_PLENA'),
    };
  });

  return {
    success: true,
    eligible: true,
    playerId: resolved.player.id,
    policyVersion: '2026.1',
    policyReadAt: policyEvent?.created_at ?? null,
    policySha256: (policyEvent?.metadata as { document_sha256?: string } | null)?.document_sha256 ?? null,
    purposes,
  };
}

export async function acknowledgePrivacyPolicyReadAction(evidence?: {
  policyVersion?: string;
  documentSha256?: string;
}): Promise<{
  success: boolean;
  recordedAt?: string;
  policyVersion?: string;
  documentSha256?: string | null;
  playerId?: string;
  error?: string;
}> {
  const { context, error: authErr } = await getAuthenticatedContext();
  if (authErr || !context?.user?.id || !context.profile?.club_id) {
    return { success: false, error: 'No autenticado' };
  }

  const resolved = await resolveOwnOrAccreditedPlayer(context.user.id, context.profile.club_id);
  if (!resolved) {
    return { success: false, error: 'Sin ficha de jugador vinculada' };
  }

  const version = evidence?.policyVersion?.trim() || '2026.1';
  const sha256 =
    evidence?.documentSha256 && /^[0-9a-f]{64}$/i.test(evidence.documentSha256)
      ? evidence.documentSha256.toLowerCase()
      : null;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('rgpd_administrative_dossier_events')
    .insert({
      player_id: resolved.player.id,
      club_id: context.profile.club_id,
      season_id: ACTIVE_SEASON_ID,
      event_type: 'POLICY_READ_ACKNOWLEDGED',
      description: `Lectura y aceptación informativa de Política de Privacidad v${version} (no constituye consentimiento de tratamientos opcionales).`,
      operator_user_id: context.user.id,
      operator_role: resolved.accreditation ? 'FAMILIA' : 'JUGADOR',
      metadata: {
        policy_version: version,
        document_sha256: sha256,
        channel: 'web_privacidad',
      },
    })
    .select('created_at')
    .single();

  if (error) {
    return { success: false, error: 'No se pudo registrar la lectura de la política' };
  }
  return {
    success: true,
    recordedAt: data?.created_at ?? new Date().toISOString(),
    policyVersion: version,
    documentSha256: sha256,
    playerId: resolved.player.id,
  };
}

export async function recordFlexibleRgpdDecisionAction(params: {
  purpose: RgpdPurposeId;
  decision: RgpdDecisionType;
  documentVersion?: string;
  documentSha256?: string;
}): Promise<{ success: boolean; decisionId?: string; decidedAt?: string; documentSha256?: string | null; error?: string }> {
  const { context, error: authErr } = await getAuthenticatedContext();
  if (authErr || !context?.user?.id || !context.profile?.club_id) {
    return { success: false, error: 'No autenticado' };
  }

  const def = RGPD_PURPOSES_CATALOG[params.purpose];
  if (!def || !ALLOWED_DECISIONS.has(params.decision)) {
    return { success: false, error: 'Finalidad o decisión inválida' };
  }

  // Solo bloquear la finalidad legada combinada; las 4 finalidades independientes
  // permiten registrar la autorización auditable manteniendo el módulo bloqueado hasta activación.
  if (params.purpose === 'seguimiento_rendimiento_hooper_rpe') {
    return { success: false, error: 'Finalidad legada sustituida por seguimiento_hooper_15_plus' };
  }

  // Identidad resuelta exclusivamente en servidor (inmune a manipulación del navegador)
  const resolved = await resolveOwnOrAccreditedPlayer(context.user.id, context.profile.club_id);
  if (!resolved) {
    return { success: false, error: 'No autorizado para registrar decisiones sobre este jugador' };
  }

  if (resolved.isMinor && !resolved.accreditation) {
    return { success: false, error: 'Se requiere acreditación plena verificada (ACREDITADA_PLENA) del representante legal' };
  }

  const sha256 =
    params.documentSha256 && /^[0-9a-f]{64}$/i.test(params.documentSha256)
      ? params.documentSha256.toLowerCase()
      : null;
  const version = params.documentVersion?.trim() || '2026.1';

  const admin = createAdminClient();
  const { data: ev, error: evErr } = await admin
    .from('rgpd_administrative_dossier_events')
    .insert({
      player_id: resolved.player.id,
      club_id: context.profile.club_id,
      season_id: ACTIVE_SEASON_ID,
      event_type: `CONSENT_${params.decision}`,
      description: `Decisión individual ${params.decision} para ${params.purpose} (v${version}). Módulo habilitado: ${!def.currentlyBlockedByPolicy}.`,
      operator_user_id: context.user.id,
      operator_role: resolved.accreditation ? 'FAMILIA' : 'JUGADOR',
      metadata: {
        purpose: params.purpose,
        decision: params.decision,
        document_version: version,
        document_sha256: sha256,
        module_enabled: !def.currentlyBlockedByPolicy,
        accreditation_id: resolved.accreditation?.id ?? null,
        channel: 'web_privacidad_individual',
      },
    })
    .select('id, created_at')
    .single();

  if (evErr) {
    return { success: false, error: 'No se pudo registrar la decisión en auditoría' };
  }

  return {
    success: true,
    decisionId: ev?.id,
    decidedAt: ev?.created_at ?? new Date().toISOString(),
    documentSha256: sha256,
  };
}
