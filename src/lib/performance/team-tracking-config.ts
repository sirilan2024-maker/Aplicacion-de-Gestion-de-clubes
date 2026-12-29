import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';

export const CONFIG_METRIC_NAME = 'Configuración Rendimiento Equipos';
export const ACTIVE_SEASON_ID = '663ed6ef-1dab-4350-9489-ed50f9e9ac15';
export const CLOSED_SEASON_ID = '584f508a-fc1a-4339-b5b2-4296ffde2f4c';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertServerTeamTrackingAccess() {
  if (typeof window !== 'undefined') {
    throw new Error('[team-tracking-config] Acceso denegado: este módulo solo puede ejecutarse en el servidor.');
  }
}

/**
 * Consulta la lista de identificadores de equipos que participan activamente
 * en el Centro de Rendimiento Deportivo de Sporting Saladar.
 *
 * Reglas:
 * 1. Si el preparador físico ha guardado una selección, se respeta estrictamente.
 * 2. Si es la primera vez (no hay configuración previa), por defecto se incluyen
 *    todos los equipos activos de la temporada activa 26/27.
 * 3. En ningún caso se incluyen equipos de la temporada cerrada 25/26.
 */
export async function getPerformanceTrackingTeamIds(
  clubId: string,
  customClient?: any
): Promise<string[]> {
  assertServerTeamTrackingAccess();

  if (!clubId || !UUID_REGEX.test(clubId)) {
    return [];
  }

  const supabase = customClient || createAdminClient();

  try {
    const { data: configRow } = await supabase
      .from('club_metrics')
      .select('description, is_active')
      .eq('club_id', clubId)
      .eq('name', CONFIG_METRIC_NAME)
      .maybeSingle();

    if (configRow?.description) {
      try {
        const parsed = JSON.parse(configRow.description);
        if (Array.isArray(parsed?.enabledTeamIds)) {
          return (parsed.enabledTeamIds as string[]).filter((id) => UUID_REGEX.test(id));
        }
      } catch {
        // description no es JSON; usar fallback de equipos activos
      }
    }

    const { data: activeTeams } = await supabase
      .from('teams')
      .select('id')
      .eq('club_id', clubId)
      .eq('season_id', ACTIVE_SEASON_ID)
      .neq('season_id', CLOSED_SEASON_ID);

    return (activeTeams || []).map((t: any) => t.id).filter(Boolean);
  } catch (err: any) {
    console.warn('[getPerformanceTrackingTeamIds Error]:', err?.message || err);
    return [];
  }
}

/**
 * Guarda o actualiza los equipos seleccionados por el preparador físico
 * para el seguimiento de rendimiento, sin modificar el esquema de base de datos.
 */
export async function setPerformanceTrackingTeamIds(
  clubId: string,
  enabledTeamIds: string[],
  customClient?: any
): Promise<{ success: boolean; error?: string }> {
  assertServerTeamTrackingAccess();

  if (!clubId || !UUID_REGEX.test(clubId)) {
    return { success: false, error: 'Identificador de club inválido o ausente.' };
  }

  const supabase = customClient || createAdminClient();

  try {
    const cleanTeamIds = Array.from(new Set(enabledTeamIds)).filter((id) => UUID_REGEX.test(id));

    const { data: existing } = await supabase
      .from('club_metrics')
      .select('id')
      .eq('club_id', clubId)
      .eq('name', CONFIG_METRIC_NAME)
      .maybeSingle();

    const payload = {
      club_id: clubId,
      name: CONFIG_METRIC_NAME,
      category: 'Rendimiento',
      unit: 'equipos_activos',
      type: 'text',
      is_active: false,
      description: JSON.stringify({
        enabledTeamIds: cleanTeamIds,
        updatedAt: new Date().toISOString(),
        label: 'Equipos activos en el Centro de Rendimiento Deportivo gestionados por el preparador físico.',
      }),
    };

    if (existing?.id) {
      const { error: updErr } = await supabase
        .from('club_metrics')
        .update(payload)
        .eq('id', existing.id)
        .eq('club_id', clubId);
      if (updErr) throw updErr;
    } else {
      const { error: insErr } = await supabase
        .from('club_metrics')
        .insert(payload);
      if (insErr) throw insErr;
    }

    return { success: true };
  } catch (err: any) {
    console.error('[setPerformanceTrackingTeamIds Error]:', err);
    return { success: false, error: err?.message || 'Error al guardar la configuración de equipos.' };
  }
}

/**
 * Comprueba de forma rápida si un equipo específico participa en el Centro de Rendimiento.
 */
export async function isTeamEnabledForPerformance(
  teamId: string,
  clubId: string,
  customClient?: any
): Promise<boolean> {
  const enabledIds = await getPerformanceTrackingTeamIds(clubId, customClient);
  return enabledIds.includes(teamId);
}
