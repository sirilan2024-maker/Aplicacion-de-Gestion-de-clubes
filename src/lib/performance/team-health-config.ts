/**
 * Sporting Saladar — Persistencia Servidor de Control Independiente Hooper/RPE por Equipo
 * Archivo: src/lib/performance/team-health-config.ts
 *
 * Doble capa de protección Art. 9 RGPD (fail-closed):
 * 1. Kill switch global de emergencia: HEALTH_DATA_EMERGENCY_STOP === 'true'
 *    o ENABLE_HEALTH_DATA_COLLECTION === 'false'.
 * 2. Configuración persistente por equipo en public.club_team_health_collection_configs
 *    con auditoría inmutable en public.club_team_health_collection_audit y RPC SECURITY DEFINER.
 */

import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { ACTIVE_SEASON_ID, CLOSED_SEASON_ID } from './team-tracking-config';
import {
  SENIOR_PILOT_TEAM_ID,
  isValidDpoAuthorizationRef,
  type HealthMetricChannel,
  type TeamHealthCollectionConfigItem,
  type TeamHealthCollectionAuditEntry,
} from './team-health-shared';

export * from './team-health-shared';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertServerOnly() {
  if (typeof window !== 'undefined') {
    throw new Error('[team-health-config] Acceso denegado: módulo exclusivo de servidor.');
  }
}

/**
 * Interruptor global de emergencia para Hooper/RPE en el módulo Rendimiento (Kill Switch).
 *
 * Permite desacoplar Hooper/RPE del módulo Salud clínica sin relajar los controles de Salud:
 * 1. Si PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP === 'true', bloquea inmediatamente Hooper/RPE.
 * 2. Si ENABLE_PERFORMANCE_HOOPER_RPE === 'true' (y no existe parada específica),
 *    desbloquea el nivel global de Hooper/RPE aunque Salud clínica siga cerrada
 *    (manteniendo obligatorios: config por equipo, DPO/EIPD ref, consentimiento RGPD v2 y edad 18+).
 * 3. Por defecto (sin bandera específica), hereda el bloqueo fail-closed global
 *    (HEALTH_DATA_EMERGENCY_STOP === 'true' || ENABLE_HEALTH_DATA_COLLECTION !== 'true').
 */
export function isGlobalHealthCollectionEmergencyStopped(
  env: Record<string, string | undefined> = process.env
): boolean {
  assertServerOnly();

  if (env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP === 'true') {
    return true;
  }

  if (env.ENABLE_PERFORMANCE_HOOPER_RPE === 'true') {
    return false;
  }

  return (
    env.HEALTH_DATA_EMERGENCY_STOP === 'true' ||
    env.ENABLE_HEALTH_DATA_COLLECTION !== 'true'
  );
}

function normalizeAuditValues(raw: any): {
  hooperEnabled: boolean;
  rpeEnabled: boolean;
  dpoAuthorizationRef?: string | null;
} {
  if (!raw || typeof raw !== 'object') {
    return { hooperEnabled: false, rpeEnabled: false, dpoAuthorizationRef: null };
  }
  return {
    hooperEnabled: Boolean(raw.hooperEnabled ?? raw.hooper_enabled ?? false),
    rpeEnabled: Boolean(raw.rpeEnabled ?? raw.rpe_enabled ?? false),
    dpoAuthorizationRef: raw.dpoAuthorizationRef ?? raw.dpo_authorization_ref ?? null,
  };
}

/**
 * Comprueba en servidor (fail-closed) si un equipo concreto tiene habilitada
 * la recogida de Hooper o RPE para la temporada activa.
 */
export async function isTeamHealthCollectionAllowed(
  clubId: string,
  teamId: string,
  channel: HealthMetricChannel,
  seasonId: string = ACTIVE_SEASON_ID,
  customClient?: any
): Promise<{ allowed: boolean; emergencyStopped: boolean; reason?: string }> {
  assertServerOnly();

  const channelLabel = channel === 'hooper' ? 'bienestar diario (Hooper)' : 'percepción de esfuerzo (RPE)';

  if (isGlobalHealthCollectionEmergencyStopped()) {
    return {
      allowed: false,
      emergencyStopped: true,
      reason: `La recogida de ${channelLabel} está detenida por el interruptor global de emergencia del club (Art. 9 RGPD).`,
    };
  }

  if (
    !clubId ||
    !teamId ||
    !seasonId ||
    !UUID_REGEX.test(clubId) ||
    !UUID_REGEX.test(teamId) ||
    !UUID_REGEX.test(seasonId) ||
    seasonId === CLOSED_SEASON_ID
  ) {
    return {
      allowed: false,
      emergencyStopped: false,
      reason: `Ámbito deportivo inválido para la recogida de ${channelLabel}.`,
    };
  }

  const supabase = customClient || createAdminClient();

  try {
    const { data: row, error } = await supabase
      .from('club_team_health_collection_configs')
      .select('hooper_enabled, rpe_enabled, dpo_authorization_ref')
      .eq('club_id', clubId)
      .eq('season_id', seasonId)
      .eq('team_id', teamId)
      .maybeSingle();

    if (error || !row) {
      return {
        allowed: false,
        emergencyStopped: false,
        reason: `La recogida de ${channelLabel} no está habilitada para este equipo en la temporada 26/27 (Art. 9 RGPD).`,
      };
    }

    const enabled = channel === 'hooper' ? row.hooper_enabled === true : row.rpe_enabled === true;
    if (!enabled) {
      return {
        allowed: false,
        emergencyStopped: false,
        reason: `La recogida de ${channelLabel} está desactivada para este equipo en la configuración del club.`,
      };
    }

    if (!isValidDpoAuthorizationRef(row.dpo_authorization_ref)) {
      return {
        allowed: false,
        emergencyStopped: false,
        reason: `La recogida de ${channelLabel} requiere una referencia formal de aprobación institucional / validación jurídica EIPD válida documentada en la configuración del equipo (Art. 9 y 35 RGPD).`,
      };
    }

    return { allowed: true, emergencyStopped: false };
  } catch (err: any) {
    console.warn('[isTeamHealthCollectionAllowed] Fail-closed por error:', err?.message || err);
    return {
      allowed: false,
      emergencyStopped: false,
      reason: `No se pudo verificar la autorización de recogida de ${channelLabel} para este equipo.`,
    };
  }
}

/**
 * Obtiene la configuración de Hooper y RPE para todos los equipos oficiales de la temporada activa
 * junto con el historial inmutable de auditoría.
 */
export async function getClubTeamHealthCollectionConfigs(
  clubId: string,
  seasonId: string = ACTIVE_SEASON_ID,
  customClient?: any
): Promise<{
  emergencyStopped: boolean;
  teams: TeamHealthCollectionConfigItem[];
  auditHistory: TeamHealthCollectionAuditEntry[];
}> {
  assertServerOnly();

  const emergencyStopped = isGlobalHealthCollectionEmergencyStopped();
  if (!clubId || !UUID_REGEX.test(clubId) || !UUID_REGEX.test(seasonId) || seasonId === CLOSED_SEASON_ID) {
    return { emergencyStopped, teams: [], auditHistory: [] };
  }

  const supabase = customClient || createAdminClient();

  try {
    const [{ data: teamRows }, { data: configRows }, { data: auditRows }] = await Promise.all([
      supabase
        .from('teams')
        .select('id, name, category')
        .eq('club_id', clubId)
        .eq('season_id', seasonId)
        .neq('season_id', CLOSED_SEASON_ID)
        .order('name'),
      supabase
        .from('club_team_health_collection_configs')
        .select('team_id, hooper_enabled, rpe_enabled, dpo_authorized_at, dpo_authorization_ref, updated_at, updated_by')
        .eq('club_id', clubId)
        .eq('season_id', seasonId),
      supabase
        .from('club_team_health_collection_audit')
        .select('id, created_at, team_id, modified_by, modified_by_name, modified_by_role, previous_values, new_values, reason, dpo_authorization_ref')
        .eq('club_id', clubId)
        .eq('season_id', seasonId)
        .order('created_at', { ascending: false })
        .limit(50),
    ]);

    const configByTeam = new Map<string, any>();
    for (const row of configRows || []) {
      configByTeam.set(row.team_id, row);
    }

    const teamNameMap = new Map<string, string>();
    const teams: TeamHealthCollectionConfigItem[] = (teamRows || []).map((t: any) => {
      teamNameMap.set(t.id, t.name);
      const cfg = configByTeam.get(t.id);
      return {
        teamId: t.id,
        teamName: t.name,
        category: t.category || 'Competición',
        hooperEnabled: Boolean(cfg?.hooper_enabled === true),
        rpeEnabled: Boolean(cfg?.rpe_enabled === true),
        isInitiallyEnableable: t.id === SENIOR_PILOT_TEAM_ID,
        dpoAuthorizedAt: cfg?.dpo_authorized_at || null,
        dpoAuthorizationRef: cfg?.dpo_authorization_ref || null,
        updatedAt: cfg?.updated_at || null,
        updatedBy: cfg?.updated_by || null,
      };
    });

    const auditHistory: TeamHealthCollectionAuditEntry[] = (auditRows || []).map((a: any) => ({
      id: a.id,
      timestamp: a.created_at,
      teamId: a.team_id,
      teamName: teamNameMap.get(a.team_id) || a.team_id,
      modifiedBy: a.modified_by,
      modifiedByName: a.modified_by_name || 'Personal Técnico',
      modifiedByRole: a.modified_by_role || 'admin',
      previousValues: normalizeAuditValues(a.previous_values),
      newValues: normalizeAuditValues(a.new_values),
      reason: a.reason,
      dpoAuthorizationRef: a.dpo_authorization_ref || null,
    }));

    return { emergencyStopped, teams, auditHistory };
  } catch (err: any) {
    console.warn('[getClubTeamHealthCollectionConfigs Error]:', err?.message || err);
    return { emergencyStopped, teams: [], auditHistory: [] };
  }
}

/**
 * Actualiza y audita la configuración independiente de Hooper y RPE para un equipo
 * invocando la RPC transaccional `save_club_team_health_collection_with_audit`.
 */
export async function saveClubTeamHealthCollectionConfig(
  clubId: string,
  teamId: string,
  hooperEnabled: boolean,
  rpeEnabled: boolean,
  reason: string,
  dpoAuthorizationRef?: string | null,
  seasonId: string = ACTIVE_SEASON_ID,
  customClient?: any
): Promise<{
  success: boolean;
  error?: string;
  emergencyStopped?: boolean;
  teams?: TeamHealthCollectionConfigItem[];
  auditHistory?: TeamHealthCollectionAuditEntry[];
}> {
  assertServerOnly();

  if (isGlobalHealthCollectionEmergencyStopped()) {
    return {
      success: false,
      emergencyStopped: true,
      error:
        'La activación o modificación de recogida de bienestar (Hooper) y esfuerzo percibido (RPE) está bloqueada por el interruptor global de emergencia del servidor (Art. 9 RGPD).',
    };
  }

  if (!clubId || !UUID_REGEX.test(clubId) || !teamId || !UUID_REGEX.test(teamId) || !UUID_REGEX.test(seasonId)) {
    return { success: false, error: 'Identificadores de club, temporada o equipo inválidos.' };
  }

  if (seasonId === CLOSED_SEASON_ID) {
    return { success: false, error: 'La temporada archivada 25/26 no puede modificarse.' };
  }

  const cleanReason = (reason || '').trim();
  if (!cleanReason) {
    return { success: false, error: 'Debe indicar un motivo para registrar el cambio en la auditoría.' };
  }

  const supabase = customClient || createAdminClient();
  const providedDpoRef = dpoAuthorizationRef?.trim() || null;

  if (hooperEnabled || rpeEnabled) {
    if (providedDpoRef !== null) {
      if (!isValidDpoAuthorizationRef(providedDpoRef)) {
        return {
          success: false,
          error:
            'No se puede activar la recogida de datos de salud (Art. 9 RGPD) sin una referencia formal de aprobación institucional / validación jurídica EIPD válida [DPO_AUTHORIZATION_REQUIRED].',
        };
      }
    } else {
      const { data: existingCfg } = await supabase
        .from('club_team_health_collection_configs')
        .select('dpo_authorization_ref')
        .eq('club_id', clubId)
        .eq('season_id', seasonId)
        .eq('team_id', teamId)
        .maybeSingle();

      if (!isValidDpoAuthorizationRef(existingCfg?.dpo_authorization_ref)) {
        return {
          success: false,
          error:
            'No se puede activar la recogida de datos de salud (Art. 9 RGPD) sin una referencia formal de aprobación institucional / validación jurídica EIPD válida [DPO_AUTHORIZATION_REQUIRED].',
        };
      }
    }
  }

  try {
    const { error: rpcErr } = await supabase.rpc('save_club_team_health_collection_with_audit', {
      p_season_id: seasonId,
      p_team_id: teamId,
      p_hooper_enabled: Boolean(hooperEnabled),
      p_rpe_enabled: Boolean(rpeEnabled),
      p_reason: cleanReason,
      p_dpo_authorization_ref: dpoAuthorizationRef?.trim() || null,
    });

    if (rpcErr) {
      console.error('[saveClubTeamHealthCollectionConfig RPC Error]:', rpcErr);
      return { success: false, error: rpcErr.message || 'Error en la RPC de configuración Hooper/RPE.' };
    }

    const refreshed = await getClubTeamHealthCollectionConfigs(clubId, seasonId, supabase);
    return {
      success: true,
      emergencyStopped: refreshed.emergencyStopped,
      teams: refreshed.teams,
      auditHistory: refreshed.auditHistory,
    };
  } catch (err: any) {
    console.error('[saveClubTeamHealthCollectionConfig Error]:', err);
    return { success: false, error: err?.message || 'Error al persistir la configuración Hooper/RPE.' };
  }
}
