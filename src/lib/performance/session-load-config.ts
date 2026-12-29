/**
 * Sporting Saladar — Persistencia Servidor de Referencias de Carga por Sesión (UA)
 * Archivo: src/lib/performance/session-load-config.ts
 *
 * Persistencia formal en tablas normalizadas Fase 3:
 * - public.club_session_load_configs
 * - public.club_session_load_audit
 *
 * Utiliza la RPC transaccional securizada:
 * - public.save_club_session_load_with_audit(p_season_id, p_team_id, p_target_load, p_reference_load, p_warning_load_threshold, p_priority_load_threshold, p_training_reference_load, p_match_reference_load, p_reason)
 */

import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { ACTIVE_SEASON_ID } from './team-tracking-config';
import {
  type SessionLoadConfig,
  type SessionLoadAuditEntry,
  DEFAULT_SESSION_LOAD_CONFIG,
  validateSessionLoadConfig,
} from './session-load-shared';

export * from './session-load-shared';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertServerSessionLoadAccess() {
  if (typeof window !== 'undefined') {
    throw new Error('[session-load-config] Acceso denegado: este módulo solo puede ejecutarse en el servidor.');
  }
}

function normalizeSessionLoadAuditSnapshot(raw: any, teamId?: string): SessionLoadConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SESSION_LOAD_CONFIG, ...(teamId ? { teamId } : {}) };
  }
  return {
    targetLoad: Number(raw.targetLoad ?? raw.target_load ?? DEFAULT_SESSION_LOAD_CONFIG.targetLoad),
    referenceLoad: Number(raw.referenceLoad ?? raw.reference_load ?? DEFAULT_SESSION_LOAD_CONFIG.referenceLoad),
    warningLoadThreshold: Number(raw.warningLoadThreshold ?? raw.warning_load_threshold ?? DEFAULT_SESSION_LOAD_CONFIG.warningLoadThreshold),
    priorityLoadThreshold: Number(raw.priorityLoadThreshold ?? raw.priority_load_threshold ?? DEFAULT_SESSION_LOAD_CONFIG.priorityLoadThreshold),
    trainingReferenceLoad: Number(raw.trainingReferenceLoad ?? raw.training_reference_load ?? DEFAULT_SESSION_LOAD_CONFIG.trainingReferenceLoad),
    matchReferenceLoad: Number(raw.matchReferenceLoad ?? raw.match_reference_load ?? DEFAULT_SESSION_LOAD_CONFIG.matchReferenceLoad),
    teamId: raw.teamId ?? raw.team_id ?? teamId,
    updatedAt: raw.updatedAt ?? raw.updated_at,
    updatedBy: raw.updatedBy ?? raw.updated_by,
    updatedByName: raw.updatedByName ?? raw.updated_by_name,
  };
}

/**
 * Consulta la configuración de referencias de carga por sesión para un club y temporada desde club_session_load_configs.
 * Si se especifica teamId, busca configuración específica de equipo; si no existe, recurre al valor por defecto del club.
 */
export async function getClubSessionLoadConfig(
  clubId: string,
  teamId?: string,
  seasonIdOrClient?: string | any,
  customClient?: any
): Promise<{ config: SessionLoadConfig; auditHistory: SessionLoadAuditEntry[] }> {
  assertServerSessionLoadAccess();

  const targetSeasonId = typeof seasonIdOrClient === 'string' ? seasonIdOrClient : ACTIVE_SEASON_ID;
  const supabase = (typeof seasonIdOrClient === 'object' && seasonIdOrClient !== null) ? seasonIdOrClient : (customClient || createAdminClient());

  if (!clubId || !UUID_REGEX.test(clubId) || !UUID_REGEX.test(targetSeasonId)) {
    return {
      config: DEFAULT_SESSION_LOAD_CONFIG,
      auditHistory: [],
    };
  }

  const validTeamId = teamId && UUID_REGEX.test(teamId) ? teamId : undefined;

  try {

    let row: any = null;

    // 1. Si hay teamId, intentar consultar configuración específica del equipo
    if (validTeamId) {
      const { data: teamRow, error: teamErr } = await supabase
        .from('club_session_load_configs')
        .select('*')
        .eq('club_id', clubId)
        .eq('season_id', targetSeasonId)
        .eq('team_id', validTeamId)
        .maybeSingle();

      if (!teamErr && teamRow) {
        row = teamRow;
      }
    }

    // 2. Si no hay configuración de equipo o no se especificó teamId, consultar la configuración global del club (team_id IS NULL)
    if (!row) {
      const { data: globalRow, error: globalErr } = await supabase
        .from('club_session_load_configs')
        .select('*')
        .eq('club_id', clubId)
        .eq('season_id', targetSeasonId)
        .is('team_id', null)
        .maybeSingle();

      if (globalErr) {
        console.warn('[getClubSessionLoadConfig] Error al consultar club_session_load_configs global:', globalErr.message);
      }
      row = globalRow;
    }

    let config: SessionLoadConfig = DEFAULT_SESSION_LOAD_CONFIG;
    if (row) {
      config = {
        targetLoad: Number(row.target_load),
        referenceLoad: Number(row.reference_load),
        warningLoadThreshold: Number(row.warning_load_threshold),
        priorityLoadThreshold: Number(row.priority_load_threshold),
        trainingReferenceLoad: Number(row.training_reference_load),
        matchReferenceLoad: Number(row.match_reference_load),
        teamId: row.team_id || undefined,
        updatedAt: row.updated_at,
        updatedBy: row.updated_by,
      };
    }

    // 3. Consultar historial de auditoría inmutable desde club_session_load_audit
    let auditQuery = supabase
      .from('club_session_load_audit')
      .select('id, created_at, modified_by, modified_by_name, modified_by_role, previous_values, new_values, reason, team_id')
      .eq('club_id', clubId)
      .eq('season_id', targetSeasonId);

    if (validTeamId) {
      auditQuery = auditQuery.or(`team_id.eq.${validTeamId},team_id.is.null`);
    }

    const { data: auditRows, error: auditErr } = await auditQuery
      .order('created_at', { ascending: false })
      .limit(50);

    if (auditErr) {
      console.warn('[getClubSessionLoadConfig] Error al consultar club_session_load_audit:', auditErr.message);
    }

    const auditHistory: SessionLoadAuditEntry[] = (auditRows || []).map((entry: any) => ({
      id: entry.id,
      timestamp: entry.created_at,
      modifiedBy: entry.modified_by,
      modifiedByName: entry.modified_by_name || 'Personal Técnico',
      modifiedByRole: entry.modified_by_role || 'Preparador Físico',
      previousValues: normalizeSessionLoadAuditSnapshot(entry.previous_values, entry.team_id || undefined),
      newValues: normalizeSessionLoadAuditSnapshot(entry.new_values, entry.team_id || undefined),
      reason: entry.reason,
      teamId: entry.team_id || undefined,
    }));

    return { config, auditHistory };
  } catch (err: any) {
    console.warn('[getClubSessionLoadConfig] Fallback a valores por defecto:', err?.message || err);
    return {
      config: DEFAULT_SESSION_LOAD_CONFIG,
      auditHistory: [],
    };
  }
}

/**
 * Guarda y audita una nueva configuración de referencias de carga por sesión (UA) invocando la RPC
 * `save_club_session_load_with_audit` de Fase 3.
 */
export async function saveClubSessionLoadConfig(
  clubId: string,
  newConfig: SessionLoadConfig,
  author: { id: string; name: string; role?: string },
  reason?: string,
  teamId?: string,
  seasonIdOrClient?: string | any,
  customClient?: any
): Promise<{ success: boolean; error?: string; config?: SessionLoadConfig; auditHistory?: SessionLoadAuditEntry[] }> {
  assertServerSessionLoadAccess();

  const targetSeasonId = typeof seasonIdOrClient === 'string' ? seasonIdOrClient : ACTIVE_SEASON_ID;
  const supabase = (typeof seasonIdOrClient === 'object' && seasonIdOrClient !== null) ? seasonIdOrClient : (customClient || createAdminClient());

  if (!clubId || !UUID_REGEX.test(clubId)) {
    return { success: false, error: 'Identificador de club inválido o ausente.' };
  }
  if (!UUID_REGEX.test(targetSeasonId)) {
    return { success: false, error: 'Identificador de temporada inválido.' };
  }
  if (teamId && !UUID_REGEX.test(teamId)) {
    return { success: false, error: 'Identificador de equipo inválido (debe ser UUID válido).' };
  }

  const validation = validateSessionLoadConfig(newConfig);
  if (!validation.valid) {
    return { success: false, error: validation.error };
  }

  try {

    // Invocación a la RPC transaccional de Fase 3
    const { data: rpcResult, error: rpcErr } = await supabase.rpc('save_club_session_load_with_audit', {
      p_season_id: targetSeasonId,
      p_team_id: teamId || null,
      p_target_load: Math.round(newConfig.targetLoad),
      p_reference_load: Math.round(newConfig.referenceLoad),
      p_warning_load_threshold: Math.round(newConfig.warningLoadThreshold),
      p_priority_load_threshold: Math.round(newConfig.priorityLoadThreshold),
      p_training_reference_load: Math.round(newConfig.trainingReferenceLoad ?? newConfig.referenceLoad),
      p_match_reference_load: Math.round(newConfig.matchReferenceLoad ?? 700),
      p_reason: reason || 'Ajuste de referencias de carga por sesión (UA) en Sporting Saladar.',
    });

    if (rpcErr) {
      console.error('[saveClubSessionLoadConfig RPC Error]:', rpcErr);
      return { success: false, error: rpcErr.message || 'Error en la RPC de actualización de carga de sesión.' };
    }

    // Refrescar y retornar configuración efectiva e historial auditado
    const refreshed = await getClubSessionLoadConfig(clubId, teamId, targetSeasonId, supabase);

    return {
      success: true,
      config: refreshed.config,
      auditHistory: refreshed.auditHistory,
    };
  } catch (err: any) {
    console.error('[saveClubSessionLoadConfig Error]:', err);
    return { success: false, error: err?.message || 'Error al persistir las referencias de carga por sesión.' };
  }
}
