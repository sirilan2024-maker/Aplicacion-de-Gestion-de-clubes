/**
 * Sporting Saladar — Persistencia Servidor de Umbrales ACWR
 * Archivo: src/lib/performance/acwr-config.ts
 *
 * Persistencia formal en tablas normalizadas Fase 3:
 * - public.club_acwr_threshold_configs
 * - public.club_acwr_threshold_audit
 *
 * Utiliza la RPC transaccional securizada:
 * - public.save_club_acwr_thresholds_with_audit(p_season_id, p_lower, p_upper, p_warning, p_priority, p_reason)
 */

import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { ACTIVE_SEASON_ID } from './team-tracking-config';
import {
  type AcwrThresholdConfig,
  type AcwrAuditEntry,
  DEFAULT_ACWR_THRESHOLDS,
  validateAcwrThresholds,
} from './acwr-shared';

export * from './acwr-shared';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertServerAcwrAccess() {
  if (typeof window !== 'undefined') {
    throw new Error('[acwr-config] Acceso denegado: este módulo solo puede ejecutarse en el servidor.');
  }
}

function normalizeAcwrAuditSnapshot(raw: any): AcwrThresholdConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_ACWR_THRESHOLDS };
  }
  return {
    lowerThreshold: Number(raw.lowerThreshold ?? raw.lower_threshold ?? DEFAULT_ACWR_THRESHOLDS.lowerThreshold),
    upperThreshold: Number(raw.upperThreshold ?? raw.upper_threshold ?? DEFAULT_ACWR_THRESHOLDS.upperThreshold),
    warningThreshold: Number(raw.warningThreshold ?? raw.warning_threshold ?? DEFAULT_ACWR_THRESHOLDS.warningThreshold),
    priorityThreshold: Number(raw.priorityThreshold ?? raw.priority_threshold ?? DEFAULT_ACWR_THRESHOLDS.priorityThreshold),
    updatedAt: raw.updatedAt ?? raw.updated_at,
    updatedBy: raw.updatedBy ?? raw.updated_by,
    updatedByName: raw.updatedByName ?? raw.updated_by_name,
  };
}

/**
 * Consulta la configuración de umbrales ACWR para un club y temporada desde club_acwr_threshold_configs.
 * Si no existe registro para la temporada, devuelve los valores fisiológicos por defecto.
 */
export async function getClubAcwrConfig(
  clubId: string,
  seasonIdOrClient?: string | any,
  customClient?: any
): Promise<{ config: AcwrThresholdConfig; auditHistory: AcwrAuditEntry[] }> {
  assertServerAcwrAccess();

  const targetSeasonId = typeof seasonIdOrClient === 'string' ? seasonIdOrClient : ACTIVE_SEASON_ID;
  const supabase = (typeof seasonIdOrClient === 'object' && seasonIdOrClient !== null) ? seasonIdOrClient : (customClient || createAdminClient());

  if (!clubId || !UUID_REGEX.test(clubId) || !UUID_REGEX.test(targetSeasonId)) {
    return {
      config: DEFAULT_ACWR_THRESHOLDS,
      auditHistory: [],
    };
  }

  try {
    // 1. Consultar configuración efectiva en club_acwr_threshold_configs
    const { data: row, error: configErr } = await supabase
      .from('club_acwr_threshold_configs')
      .select('id, club_id, season_id, lower_threshold, upper_threshold, warning_threshold, priority_threshold, updated_at, updated_by')
      .eq('club_id', clubId)
      .eq('season_id', targetSeasonId)
      .maybeSingle();

    if (configErr) {
      console.warn('[getClubAcwrConfig] Error al consultar club_acwr_threshold_configs:', configErr.message);
    }

    let config: AcwrThresholdConfig = DEFAULT_ACWR_THRESHOLDS;
    if (row) {
      config = {
        lowerThreshold: Number(row.lower_threshold),
        upperThreshold: Number(row.upper_threshold),
        warningThreshold: Number(row.warning_threshold),
        priorityThreshold: Number(row.priority_threshold),
        updatedAt: row.updated_at,
        updatedBy: row.updated_by,
      };
    }

    // 2. Consultar historial de auditoría inmutable desde club_acwr_threshold_audit
    const { data: auditRows, error: auditErr } = await supabase
      .from('club_acwr_threshold_audit')
      .select('id, created_at, modified_by, modified_by_name, modified_by_role, previous_values, new_values, reason')
      .eq('club_id', clubId)
      .eq('season_id', targetSeasonId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (auditErr) {
      console.warn('[getClubAcwrConfig] Error al consultar club_acwr_threshold_audit:', auditErr.message);
    }

    const auditHistory: AcwrAuditEntry[] = (auditRows || []).map((entry: any) => ({
      id: entry.id,
      timestamp: entry.created_at,
      modifiedBy: entry.modified_by,
      modifiedByName: entry.modified_by_name || 'Personal Técnico',
      modifiedByRole: entry.modified_by_role || 'Preparador Físico',
      previousValues: normalizeAcwrAuditSnapshot(entry.previous_values),
      newValues: normalizeAcwrAuditSnapshot(entry.new_values),
      reason: entry.reason,
    }));

    return { config, auditHistory };
  } catch (err: any) {
    console.warn('[getClubAcwrConfig] Fallback a valores por defecto:', err?.message || err);
    return {
      config: DEFAULT_ACWR_THRESHOLDS,
      auditHistory: [],
    };
  }
}

/**
 * Guarda y audita una nueva configuración de umbrales ACWR invocando la RPC transaccional
 * `save_club_acwr_thresholds_with_audit` de Fase 3.
 */
export async function saveClubAcwrConfig(
  clubId: string,
  newConfig: AcwrThresholdConfig,
  author: { id: string; name: string; role?: string },
  reason?: string,
  seasonIdOrClient?: string | any,
  customClient?: any
): Promise<{ success: boolean; error?: string; config?: AcwrThresholdConfig; auditHistory?: AcwrAuditEntry[] }> {
  assertServerAcwrAccess();

  const targetSeasonId = typeof seasonIdOrClient === 'string' ? seasonIdOrClient : ACTIVE_SEASON_ID;
  const supabase = (typeof seasonIdOrClient === 'object' && seasonIdOrClient !== null) ? seasonIdOrClient : (customClient || createAdminClient());

  if (!clubId || !UUID_REGEX.test(clubId)) {
    return { success: false, error: 'Identificador de club inválido o ausente.' };
  }
  if (!UUID_REGEX.test(targetSeasonId)) {
    return { success: false, error: 'Identificador de temporada inválido.' };
  }

  const validation = validateAcwrThresholds(newConfig);
  if (!validation.valid) {
    return { success: false, error: validation.error };
  }

  try {

    // Invocación a la RPC transaccional de Fase 3
    const { data: rpcResult, error: rpcErr } = await supabase.rpc('save_club_acwr_thresholds_with_audit', {
      p_season_id: targetSeasonId,
      p_lower: Number(newConfig.lowerThreshold.toFixed(2)),
      p_upper: Number(newConfig.upperThreshold.toFixed(2)),
      p_warning: Number(newConfig.warningThreshold.toFixed(2)),
      p_priority: Number(newConfig.priorityThreshold.toFixed(2)),
      p_reason: reason || 'Ajuste de parámetros de seguimiento de carga en Sporting Saladar.',
    });

    if (rpcErr) {
      console.error('[saveClubAcwrConfig RPC Error]:', rpcErr);
      return { success: false, error: rpcErr.message || 'Error en la RPC de actualización ACWR.' };
    }

    // Refrescar y retornar configuración efectiva e historial auditado
    const refreshed = await getClubAcwrConfig(clubId, targetSeasonId, supabase);

    return {
      success: true,
      config: refreshed.config,
      auditHistory: refreshed.auditHistory,
    };
  } catch (err: any) {
    console.error('[saveClubAcwrConfig Error]:', err);
    return { success: false, error: err?.message || 'Error al persistir la configuración de umbrales ACWR.' };
  }
}
