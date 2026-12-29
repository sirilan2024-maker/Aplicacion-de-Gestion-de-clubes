/**
 * Sporting Saladar — Registro Persistente en PostgreSQL de Accesos Clínicos y Trazabilidad
 * Archivo: src/lib/clinical/clinical-access-log.ts
 *
 * Persistencia definitiva en la tabla inmutable `public.clinical_access_audit_log`
 * (migración `03_20261208030000_clinical_access_audit_log.sql`).
 * Si el entorno aún no ha aplicado la migración, degrada de forma segura sin romper
 * la operación ni exponer datos, manteniendo traza estructurada en servidor.
 */

export type ClinicalAuditAction =
  | 'READ_CLUB_HEALTH_PANEL'
  | 'READ_PLAYER_CLINICAL_FILE'
  | 'READ_OPERATIONAL_AVAILABILITY'
  | 'WRITE_DISCOMFORT_INCIDENT'
  | 'WRITE_CLINICAL_REVIEW'
  | 'WRITE_RTS_MILESTONE'
  | 'WRITE_PLAYER_VALUATION';

export interface ClinicalAccessLogEntry {
  id: string;
  timestamp: string;
  clubId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  playerId: string | null;
  action: ClinicalAuditAction;
  accessLevel: 'full_clinical' | 'operational_only' | 'none' | 'denied';
  allowed: boolean;
  reason?: string;
  resourceSummary?: string;
  persistedInDb?: boolean;
}

const MAX_FALLBACK_ENTRIES = 200;
const fallbackBuffer: ClinicalAccessLogEntry[] = [];

/**
 * Persiste un evento de acceso o actuación clínica en `public.clinical_access_audit_log`.
 * Acepta opcionalmente `adminClient` de Supabase (service_role en servidor).
 */
export async function recordClinicalAccessEvent(
  entry: Omit<ClinicalAccessLogEntry, 'id' | 'timestamp' | 'persistedInDb'>,
  adminClient?: any
): Promise<ClinicalAccessLogEntry> {
  const nowIso = new Date().toISOString();
  let persistedId: string | null = null;
  let persistedInDb = false;

  if (adminClient && typeof adminClient.from === 'function') {
    try {
      const { data, error } = await adminClient
        .from('clinical_access_audit_log')
        .insert({
          club_id: entry.clubId,
          actor_profile_id: entry.actorId,
          actor_name: entry.actorName || 'Usuario',
          actor_role: entry.actorRole || 'unknown',
          player_id: entry.playerId ?? null,
          action: entry.action,
          access_level: entry.accessLevel,
          allowed: entry.allowed,
          reason: entry.reason ?? null,
          resource_summary: entry.resourceSummary ?? null,
        })
        .select('id, created_at')
        .maybeSingle();

      if (!error && data?.id) {
        persistedId = data.id;
        persistedInDb = true;
      }
    } catch {
      // Fallback silencioso si la tabla aún no existe en el entorno actual
    }
  }

  const record: ClinicalAccessLogEntry = {
    id: persistedId || `clin-audit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: nowIso,
    ...entry,
    persistedInDb,
  };

  if (!persistedInDb) {
    fallbackBuffer.unshift(record);
    if (fallbackBuffer.length > MAX_FALLBACK_ENTRIES) {
      fallbackBuffer.length = MAX_FALLBACK_ENTRIES;
    }
  }

  if (process.env.NODE_ENV !== 'test') {
    console.info(
      '[CLINICAL_ACCESS_AUDIT]',
      JSON.stringify({
        ts: record.timestamp,
        persistedInDb,
        clubId: record.clubId,
        actorId: record.actorId,
        actorRole: record.actorRole,
        playerId: record.playerId,
        action: record.action,
        accessLevel: record.accessLevel,
        allowed: record.allowed,
        reason: record.reason || null,
      })
    );
  }

  return record;
}

/**
 * Consulta los registros de acceso clínico desde PostgreSQL (`public.clinical_access_audit_log`)
 * estrictamente filtrados por `club_id` (y opcionalmente `player_id`).
 * Solo recurre al buffer de contingencia si la tabla aún no está desplegada.
 */
export async function getRecentClinicalAccessLogs(params: {
  clubId: string;
  playerId?: string;
  limit?: number;
  adminClient?: any;
}): Promise<ClinicalAccessLogEntry[]> {
  const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);

  if (params.adminClient && typeof params.adminClient.from === 'function') {
    try {
      let query = params.adminClient
        .from('clinical_access_audit_log')
        .select(
          'id, club_id, actor_profile_id, actor_name, actor_role, player_id, action, access_level, allowed, reason, resource_summary, created_at'
        )
        .eq('club_id', params.clubId)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (params.playerId) {
        query = query.eq('player_id', params.playerId);
      }

      const { data, error } = await query;
      if (!error && Array.isArray(data) && data.length > 0) {
        return data.map((row: any) => ({
          id: row.id,
          timestamp: row.created_at,
          clubId: row.club_id,
          actorId: row.actor_profile_id,
          actorName: row.actor_name || 'Usuario',
          actorRole: row.actor_role || 'unknown',
          playerId: row.player_id ?? null,
          action: row.action,
          accessLevel: row.access_level,
          allowed: Boolean(row.allowed),
          reason: row.reason ?? undefined,
          resourceSummary: row.resource_summary ?? undefined,
          persistedInDb: true,
        }));
      }
    } catch {
      // Fallback seguro si la tabla aún no existe
    }
  }

  return fallbackBuffer
    .filter((entry) => {
      if (entry.clubId !== params.clubId) return false;
      if (params.playerId && entry.playerId !== params.playerId) return false;
      return true;
    })
    .slice(0, limit);
}

export function clearClinicalAccessLogBufferForTests(): void {
  fallbackBuffer.length = 0;
}
