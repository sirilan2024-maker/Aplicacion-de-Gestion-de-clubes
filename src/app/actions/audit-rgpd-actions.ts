'use server';

import { getAuthenticatedContext } from '@/lib/auth-helpers';
import { createAdminClient } from '@/lib/supabase/admin';
import { ACTIVE_SEASON_ID } from '@/lib/performance/team-tracking-config';
import {
  isAuthorizedForRgpdAudit,
  computeAuditRgpdKpis,
  type AuditRgpdEventRow,
  type AuditRgpdKpis,
} from '@/lib/rgpd/audit-rgpd-service';

export interface AuditRgpdDashboardPayload {
  success: boolean;
  authorized: boolean;
  error?: string;
  clubId?: string;
  kpis?: AuditRgpdKpis;
  events?: AuditRgpdEventRow[];
  teams?: Array<{ id: string; name: string; category: string }>;
  players?: Array<{
    id: string;
    name: string;
    birthDate: string | null;
    teamId: string | null;
    teamName: string;
    category: string;
    seasonId: string;
  }>;
}

export async function getRgpdAuditDashboardAction(): Promise<AuditRgpdDashboardPayload> {
  const { context, error: authErr } = await getAuthenticatedContext();
  if (authErr || !context?.user?.id || !context.profile?.club_id) {
    return { success: false, authorized: false, error: 'No autenticado' };
  }

  const allowed = isAuthorizedForRgpdAudit({
    role: context.profile.role,
    rol: (context.profile as { rol?: string | null }).rol,
    isActive: (context.profile as { is_active?: boolean | null }).is_active,
  });

  if (!allowed) {
    return {
      success: false,
      authorized: false,
      error: 'Acceso denegado: exclusivo para Presidencia y perfiles administrativos autorizados.',
    };
  }

  const clubId = context.profile.club_id;
  const admin = createAdminClient();

  // 1. Equipos activos de la temporada 26/27 (aislamiento estricto de temporada y club)
  const [{ data: teamsData }, { data: accData }] = await Promise.all([
    admin
      .from('teams')
      .select('id, name, category')
      .eq('club_id', clubId)
      .eq('season_id', ACTIVE_SEASON_ID)
      .order('name'),
    admin
      .from('rgpd_representation_accreditations')
      .select('id, player_id, representative_name, accreditation_status')
      .eq('club_id', clubId),
  ]);

  const teamIds = (teamsData || []).map((t) => t.id);
  const { data: playersData } = teamIds.length
    ? await admin
        .from('players')
        .select('id, first_name, last_name, birth_date, team_id')
        .eq('club_id', clubId)
        .in('team_id', teamIds)
        .order('first_name')
    : { data: [] };

  const teamMap = new Map<string, { id: string; name: string; category: string }>();
  for (const t of teamsData || []) {
    teamMap.set(t.id, { id: t.id, name: t.name || 'Sin equipo', category: t.category || 'Sin categoría' });
  }

  const playerMap = new Map<
    string,
    { id: string; name: string; birthDate: string | null; teamId: string | null; teamName: string; category: string; seasonId: string }
  >();
  for (const p of playersData || []) {
    const t = p.team_id ? teamMap.get(p.team_id) : null;
    playerMap.set(p.id, {
      id: p.id,
      name: `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Jugador',
      birthDate: p.birth_date ?? null,
      teamId: p.team_id ?? null,
      teamName: t?.name ?? 'Sin equipo',
      category: t?.category ?? 'Sin categoría',
      seasonId: ACTIVE_SEASON_ID,
    });
  }

  const accByPlayer = new Map<string, { id: string; name: string; status: string }>();
  let accreditedMinorCount = 0;
  for (const a of accData || []) {
    if (a.accreditation_status === 'ACREDITADA_PLENA') accreditedMinorCount += 1;
    accByPlayer.set(a.player_id, {
      id: a.id,
      name: a.representative_name || 'Representante legal',
      status: a.accreditation_status || 'PENDIENTE',
    });
  }

  // 2. Eventos de auditoría RGPD (solo lectura, sin datos clínicos ni respuestas Hooper/RPE)
  const [{ data: dossierEvents }, { data: consentDecisions }] = await Promise.all([
    admin
      .from('rgpd_administrative_dossier_events')
      .select('id, player_id, season_id, event_type, operator_user_id, operator_role, metadata, created_at')
      .eq('club_id', clubId)
      .in('event_type', ['POLICY_READ_ACKNOWLEDGED', 'CONSENT_OTORGADO', 'CONSENT_DENEGADO', 'CONSENT_REVOCADO'])
      .order('created_at', { ascending: false })
      .limit(1000),
    admin
      .from('rgpd_consent_decisions')
      .select('id, player_id, season_id, purpose, decision_type, decided_at, signer_role, signer_name, accreditation_id, rgpd_legal_documents(version_code)')
      .eq('club_id', clubId)
      .order('decided_at', { ascending: false })
      .limit(1000),
  ]);

  const unified: AuditRgpdEventRow[] = [];

  for (const ev of dossierEvents || []) {
    const pl = playerMap.get(ev.player_id);
    const acc = accByPlayer.get(ev.player_id);
    const meta = (ev.metadata ?? {}) as {
      purpose?: string;
      decision?: 'OTORGADO' | 'DENEGADO' | 'REVOCADO';
      policy_version?: string;
      document_version?: string;
      document_sha256?: string | null;
      module_enabled?: boolean;
      accreditation_id?: string | null;
    };
    const isPolicy = ev.event_type === 'POLICY_READ_ACKNOWLEDGED';
    unified.push({
      id: ev.id,
      clubId,
      playerId: ev.player_id,
      playerName: pl?.name ?? 'Jugador',
      teamId: pl?.teamId ?? null,
      teamName: pl?.teamName ?? 'Sin equipo',
      category: pl?.category ?? 'Sin categoría',
      seasonId: ev.season_id || ACTIVE_SEASON_ID,
      sourceTable: 'rgpd_administrative_dossier_events',
      eventKind: isPolicy ? 'POLICY_READ' : 'CONSENT_DECISION',
      purpose: isPolicy ? null : meta.purpose ?? null,
      decision: isPolicy ? 'LEIDO' : meta.decision ?? 'OTORGADO',
      decidedAt: ev.created_at,
      operatorUserId: ev.operator_user_id ?? null,
      operatorRole: ev.operator_role || 'USUARIO',
      documentVersion: meta.document_version ?? meta.policy_version ?? '2026.1',
      documentSha256: meta.document_sha256 ?? null,
      accreditationId: meta.accreditation_id ?? acc?.id ?? null,
      representativeName: ev.operator_role === 'FAMILIA' ? acc?.name ?? 'Representante legal' : null,
      accreditationStatus: ev.operator_role === 'FAMILIA' ? acc?.status ?? null : null,
      moduleEnabled: typeof meta.module_enabled === 'boolean' ? meta.module_enabled : null,
    });
  }

  for (const row of consentDecisions || []) {
    const pl = playerMap.get(row.player_id);
    const acc = accByPlayer.get(row.player_id);
    const doc = Array.isArray(row.rgpd_legal_documents) ? row.rgpd_legal_documents[0] : row.rgpd_legal_documents;
    unified.push({
      id: row.id,
      clubId,
      playerId: row.player_id,
      playerName: pl?.name ?? 'Jugador',
      teamId: pl?.teamId ?? null,
      teamName: pl?.teamName ?? 'Sin equipo',
      category: pl?.category ?? 'Sin categoría',
      seasonId: row.season_id || ACTIVE_SEASON_ID,
      sourceTable: 'rgpd_consent_decisions',
      eventKind: 'CONSENT_DECISION',
      purpose: row.purpose,
      decision: row.decision_type as 'OTORGADO' | 'DENEGADO' | 'REVOCADO',
      decidedAt: row.decided_at,
      operatorUserId: null,
      operatorRole: row.signer_role || 'TITULAR',
      documentVersion: doc?.version_code ?? null,
      documentSha256: null,
      accreditationId: row.accreditation_id ?? acc?.id ?? null,
      representativeName: row.signer_name ?? acc?.name ?? null,
      accreditationStatus: acc?.status ?? null,
      moduleEnabled: null,
    });
  }

  unified.sort((a, b) => new Date(b.decidedAt).getTime() - new Date(a.decidedAt).getTime());

  const kpis = computeAuditRgpdKpis(Array.from(playerMap.keys()), unified, accreditedMinorCount);

  return {
    success: true,
    authorized: true,
    clubId,
    kpis,
    events: unified,
    teams: Array.from(teamMap.values()),
    players: Array.from(playerMap.values()),
  };
}

export async function logRgpdAuditExportAction(params: {
  exportType: 'CSV' | 'PDF_INDIVIDUAL' | 'PDF_GENERAL';
  targetPlayerId?: string | null;
  recordCount: number;
}): Promise<{ success: boolean }> {
  const { context, error: authErr } = await getAuthenticatedContext();
  if (authErr || !context?.user?.id || !context.profile?.club_id) {
    return { success: false };
  }
  const allowed = isAuthorizedForRgpdAudit({
    role: context.profile.role,
    rol: (context.profile as { rol?: string | null }).rol,
    isActive: (context.profile as { is_active?: boolean | null }).is_active,
  });
  if (!allowed) return { success: false };

  const admin = createAdminClient();
  // Si hay un playerId objetivo lo registramos en rgpd_administrative_dossier_events
  if (params.targetPlayerId) {
    await admin.from('rgpd_administrative_dossier_events').insert({
      player_id: params.targetPlayerId,
      club_id: context.profile.club_id,
      season_id: ACTIVE_SEASON_ID,
      event_type: `AUDIT_RGPD_EXPORT_${params.exportType}`,
      description: `Exportación administrativa ${params.exportType} (${params.recordCount} registros).`,
      operator_user_id: context.user.id,
      operator_role: (context.profile.role || 'ADMIN').toUpperCase(),
      metadata: { export_type: params.exportType, record_count: params.recordCount },
    });
  }
  return { success: true };
}
