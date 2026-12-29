/**
 * Sporting Saladar — Gestión de Autorizaciones Clínicas Expresas, Individuales y Revocables
 * para Entrenadores sobre Jugadores Concretos (Art. 9 RGPD — Hallazgos C-14-04 y A-14-03)
 * Archivo: src/lib/performance/clinical-coach-permissions.ts
 *
 * Reglas obligatorias:
 * 1. Exclusivamente ejecutable en servidor (server-only).
 * 2. Por defecto (fail-closed), los entrenadores ('coach', 'entrenador', 'delegado') NO tienen
 *    acceso a diagnósticos, informes clínicos, notas médicas, evolución de lesiones ni antropometría.
 * 3. Únicamente el administrador del club ('admin', 'superadmin', 'administrador', 'admin_club')
 *    puede conceder y revocar permisos expresos a un entrenador concreto para un jugador concreto.
 * 4. Cada permiso identifica obligatoriamente:
 *    - club_id
 *    - player_id
 *    - coach_profile_id
 *    - granted_by (administrador que lo concede)
 *    - granted_at (fecha de concesión)
 *    - status ('active' | 'revoked')
 *    - revoked_at / revoked_by (cuando se revoca)
 *    - scope_purpose (alcance o finalidad del permiso)
 * 5. Toda concesión o revocación queda registrada en la tabla inmutable
 *    public.club_coach_clinical_access_audit.
 * 6. La revocación tiene efecto inmediato en cada consulta del servidor.
 * 7. Nunca se infieren permisos por pertenecer al mismo club, equipo o cuerpo técnico.
 */

import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient as createServerSupabaseClient } from '@/lib/supabase/server';
import { getUserAllRoles, type AuthenticatedContext } from '@/lib/auth-helpers';
import { ACTIVE_SEASON_ID, CLOSED_SEASON_ID } from './team-tracking-config';
import { executeManageCoachClinicalPermission } from './clinical-access-core';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CLINICAL_PERMISSION_ADMIN_GRANTOR_ROLES = new Set<string>([
  'admin',
  'superadmin',
  'administrador',
  'admin_club',
]);

/**
 * Roles estrictamente clínicos/sanitarios autorizados por función específica.
 * IMPORTANTE (Art. 9 RGPD): Los roles administrativos generales (admin, superadmin,
 * coordinador, director_deportivo) NO reciben acceso clínico automático por su rol general;
 * requieren permiso clínico expreso e individual para consultar un jugador concreto.
 */
export const CLINICAL_STAFF_AUTHORIZED_ROLES = new Set<string>([
  'fisio',
  'medico',
  'preparador_fisico',
]);

export const COACH_ONLY_ROLES = new Set<string>(['coach', 'entrenador', 'delegado']);

export interface CoachClinicalAccessPermissionRecord {
  id: string;
  clubId: string;
  seasonId: string;
  playerId: string;
  coachProfileId: string;
  grantedBy: string;
  grantedAt: string;
  status: 'active' | 'revoked';
  revokedBy: string | null;
  revokedAt: string | null;
  scopePurpose: string;
  revocationReason: string | null;
}

export interface CoachClinicalAccessAuditRecord {
  id: string;
  permissionId: string;
  clubId: string;
  seasonId: string;
  playerId: string;
  coachProfileId: string;
  actionType: 'GRANTED' | 'REVOKED';
  actorProfileId: string;
  actorName: string;
  actorRole: string;
  scopePurpose: string;
  reason: string | null;
  createdAt: string;
}

function assertServerOnly() {
  if (typeof window !== 'undefined') {
    throw new Error('[clinical-coach-permissions] Acceso denegado: módulo exclusivo de servidor.');
  }
}

export function isValidUuid(val: unknown): val is string {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

/**
 * Comprueba en servidor (fail-closed) si un entrenador concreto dispone de un permiso clínico
 * expreso y vigente ('active' y revoked_at IS NULL) concedido por un administrador del club
 * para consultar datos clínicos/antropométricos de un jugador concreto.
 */
export async function verifyCoachExplicitClinicalPermission(params: {
  clubId: string;
  playerId: string;
  coachProfileId: string;
  adminClient?: any;
}): Promise<{
  allowed: boolean;
  permission?: CoachClinicalAccessPermissionRecord;
  reason?: string;
}> {
  assertServerOnly();
  const { clubId, playerId, coachProfileId, adminClient: customClient } = params;

  if (!isValidUuid(clubId) || !isValidUuid(playerId) || !isValidUuid(coachProfileId)) {
    return {
      allowed: false,
      reason: 'Identificadores inválidos al comprobar autorización clínica expresa.',
    };
  }

  const supabase = customClient || createAdminClient();

  try {
    const { data: row, error } = await supabase
      .from('club_coach_clinical_access_permissions')
      .select(
        'id, club_id, season_id, player_id, coach_profile_id, granted_by, granted_at, status, revoked_by, revoked_at, scope_purpose, revocation_reason'
      )
      .eq('club_id', clubId)
      .eq('player_id', playerId)
      .eq('coach_profile_id', coachProfileId)
      .maybeSingle();

    if (error || !row) {
      return {
        allowed: false,
        reason: 'Sin autorización clínica expresa concedida por el administrador para este jugador.',
      };
    }

    if (
      row.club_id !== clubId ||
      row.player_id !== playerId ||
      row.coach_profile_id !== coachProfileId ||
      row.season_id === CLOSED_SEASON_ID
    ) {
      return {
        allowed: false,
        reason: 'El permiso clínico no coincide con el ámbito del club o temporada activa.',
      };
    }

    if (
      row.status !== 'active' ||
      row.revoked_at !== null ||
      !isValidUuid(row.granted_by) ||
      !row.granted_at ||
      !row.scope_purpose ||
      String(row.scope_purpose).trim().length < 5
    ) {
      return {
        allowed: false,
        reason:
          row.status === 'revoked' || row.revoked_at !== null
            ? 'La autorización clínica expresa para este jugador ha sido revocada.'
            : 'La autorización clínica expresa está incompleta o no vigente.',
      };
    }

    return {
      allowed: true,
      permission: {
        id: row.id,
        clubId: row.club_id,
        seasonId: row.season_id,
        playerId: row.player_id,
        coachProfileId: row.coach_profile_id,
        grantedBy: row.granted_by,
        grantedAt: row.granted_at,
        status: 'active',
        revokedBy: row.revoked_by || null,
        revokedAt: row.revoked_at || null,
        scopePurpose: row.scope_purpose,
        revocationReason: row.revocation_reason || null,
      },
    };
  } catch (err: any) {
    console.warn('[verifyCoachExplicitClinicalPermission] Fail-closed por error:', err?.message || err);
    return {
      allowed: false,
      reason: 'No se pudo verificar la autorización clínica expresa en el servidor.',
    };
  }
}

/**
 * Devuelve el conjunto de `player_id` para los cuales un entrenador concreto tiene
 * permiso clínico expreso vigente dentro de una lista de jugadores del club.
 */
export async function getCoachPermittedClinicalPlayerIds(params: {
  clubId: string;
  coachProfileId: string;
  playerIds: string[];
  adminClient?: any;
}): Promise<Set<string>> {
  assertServerOnly();
  const permitted = new Set<string>();
  const { clubId, coachProfileId, playerIds, adminClient: customClient } = params;

  if (!isValidUuid(clubId) || !isValidUuid(coachProfileId)) {
    return permitted;
  }

  const validIds = Array.from(new Set((playerIds || []).filter((id) => isValidUuid(id))));
  if (validIds.length === 0) return permitted;

  const supabase = customClient || createAdminClient();
  try {
    const { data: rows, error } = await supabase
      .from('club_coach_clinical_access_permissions')
      .select(
        'player_id, club_id, season_id, coach_profile_id, granted_by, granted_at, status, revoked_at, scope_purpose'
      )
      .eq('club_id', clubId)
      .eq('coach_profile_id', coachProfileId)
      .eq('status', 'active')
      .in('player_id', validIds);

    if (error || !rows) return permitted;

    for (const r of rows) {
      if (
        r &&
        r.club_id === clubId &&
        r.coach_profile_id === coachProfileId &&
        r.season_id !== CLOSED_SEASON_ID &&
        r.status === 'active' &&
        r.revoked_at === null &&
        isValidUuid(r.granted_by) &&
        Boolean(r.granted_at) &&
        typeof r.scope_purpose === 'string' &&
        r.scope_purpose.trim().length >= 5
      ) {
        permitted.add(r.player_id);
      }
    }
    return permitted;
  } catch {
    return permitted;
  }
}

/**
 * Evalúa de forma unificada si el contexto autenticado actual puede leer o escribir
 * información clínica detallada (diagnósticos, informes, notas médicas, evoluciones,
 * antropometría) de un jugador específico.
 *
 * -Lectura (`mode: 'read'`):
 *   1. Staff médico/sanitario autorizado (`CLINICAL_STAFF_AUTHORIZED_ROLES`) del mismo club -> `full_clinical`.
 *   2. Propio jugador (`user_auth_id === user.id`) -> `full_clinical`. (NOTA: `players.tutor_id` y `player_tutors` no verificados NO conceden acceso clínico automático).
 *   3. Entrenador con permiso clínico expreso, individual y vigente (`verifyCoachExplicitClinicalPermission`) -> `full_clinical`.
 *   4. Entrenador asignado al equipo del jugador en temporada activa 26/27 PERO sin permiso clínico expreso -> `operational_only` (solo disponibilidad operativa sin diagnóstico ni notas médicas).
 *   5. Cualquier otro usuario (entrenador de otro equipo, otro familiar del club, otro club) -> `denied`.
 *
 * -Escritura clínica (`mode: 'write'`):
 *   Exclusivamente `CLINICAL_STAFF_AUTHORIZED_ROLES` del mismo club.
 */
export async function authorizePlayerClinicalAccess(params: {
  adminClient: any;
  context: AuthenticatedContext | null;
  playerId: string;
  mode: 'read' | 'write';
}): Promise<{
  allowed: boolean;
  accessLevel: 'full_clinical' | 'operational_only' | 'denied';
  player?: { id: string; club_id: string; team_id: string | null };
  permission?: CoachClinicalAccessPermissionRecord;
  reason?: string;
}> {
  assertServerOnly();
  const { adminClient, context, playerId, mode } = params;

  if (!context || !context.user || !isValidUuid(context.user.id)) {
    return { allowed: false, accessLevel: 'denied', reason: 'No autenticado' };
  }

  const clubId = context.profile?.club_id;
  if (!isValidUuid(clubId)) {
    return { allowed: false, accessLevel: 'denied', reason: 'Usuario sin club válido asignado' };
  }

  if (!isValidUuid(playerId)) {
    return { allowed: false, accessLevel: 'denied', reason: 'Identificador de jugador inválido' };
  }

  const { data: player, error: pErr } = await adminClient
    .from('players')
    .select('id, club_id, team_id, user_auth_id, tutor_id')
    .eq('id', playerId)
    .maybeSingle();

  if (pErr || !player) {
    return { allowed: false, accessLevel: 'denied', reason: 'Jugador no encontrado' };
  }

  if (player.club_id !== clubId) {
    return {
      allowed: false,
      accessLevel: 'denied',
      reason: 'Acceso no autorizado: el jugador pertenece a otro club',
    };
  }

  const allRoles = getUserAllRoles(context);
  const isClinicalOrAdminStaff = allRoles.some((r) => CLINICAL_STAFF_AUTHORIZED_ROLES.has(r));

  if (isClinicalOrAdminStaff) {
    return {
      allowed: true,
      accessLevel: 'full_clinical',
      player: { id: player.id, club_id: player.club_id, team_id: player.team_id },
    };
  }

  if (mode === 'write') {
    return {
      allowed: false,
      accessLevel: 'denied',
      reason: 'Permisos insuficientes: solo el personal médico, preparador físico o dirección autorizada puede registrar o modificar información clínica.',
    };
  }

  // Modo lectura: comprobar si es el propio jugador.
  // IMPORTANTE (Art. 9 RGPD): players.tutor_id por sí solo NO acredita tutela legal ni concede
  // acceso a datos médicos/clínicos; tampoco se consulta player_tutors.verified_at (inexistente en prod).
  const isSelfOrSimulated =
    player.user_auth_id === context.user.id ||
    (context.isImpersonating && context.impersonatedPlayerId === playerId);
  if (isSelfOrSimulated) {
    return {
      allowed: true,
      accessLevel: 'full_clinical',
      player: { id: player.id, club_id: player.club_id, team_id: player.team_id },
    };
  }

  // Comprobar permiso clínico expreso, individual y vigente en club_coach_clinical_access_permissions
  // (aplica tanto a entrenadores como a usuarios con rol administrativo sin rol sanitario)
  const explicitPerm = await verifyCoachExplicitClinicalPermission({
    clubId,
    playerId,
    coachProfileId: context.user.id,
    adminClient,
  });

  if (explicitPerm.allowed && explicitPerm.permission) {
    return {
      allowed: true,
      accessLevel: 'full_clinical',
      player: { id: player.id, club_id: player.club_id, team_id: player.team_id },
      permission: explicitPerm.permission,
    };
  }

  // Entrenadores asignados al equipo del jugador en 26/27 sin permiso clínico expreso:
  // solo disponibilidad operativa mínima (sin diagnósticos ni notas clínicas).
  const isCoachRole = allRoles.some((r) => COACH_ONLY_ROLES.has(r));
  if (isCoachRole) {
    const isAssignedToPlayerTeam = await isCoachAssignedToPlayerInActiveSeason({
      adminClient,
      clubId,
      coachUserId: context.user.id,
      playerId,
      playerTeamId: player.team_id,
    });

    if (isAssignedToPlayerTeam) {
      return {
        allowed: true,
        accessLevel: 'operational_only',
        player: { id: player.id, club_id: player.club_id, team_id: player.team_id },
        reason: explicitPerm.reason,
      };
    }

    return {
      allowed: false,
      accessLevel: 'denied',
      reason: 'No tienes permiso para acceder a jugadores de otros equipos.',
    };
  }

  return {
    allowed: false,
    accessLevel: 'denied',
    reason: 'No tienes autorización para consultar la información clínica de este jugador.',
  };
}

/**
 * Verifica si un entrenador está estrictamente asignado al equipo del jugador en la temporada activa 26/27.
 * Nunca concede acceso transversal por pertenecer a otro equipo del mismo club.
 */
export async function isCoachAssignedToPlayerInActiveSeason(params: {
  adminClient: any;
  clubId: string;
  coachUserId: string;
  playerId: string;
  playerTeamId?: string | null;
}): Promise<boolean> {
  assertServerOnly();
  const { adminClient, clubId, coachUserId, playerId, playerTeamId } = params;
  if (!isValidUuid(clubId) || !isValidUuid(coachUserId) || !isValidUuid(playerId)) return false;

  const [{ data: activeTeams }, { data: coachLinks }] = await Promise.all([
    adminClient
      .from('teams')
      .select('id, coach_id, season_id, club_id')
      .eq('club_id', clubId)
      .eq('season_id', ACTIVE_SEASON_ID)
      .neq('season_id', CLOSED_SEASON_ID),
    adminClient
      .from('team_coaches')
      .select('team_id')
      .eq('profile_id', coachUserId),
  ]);

  const activeTeamMap = new Map<string, any>();
  for (const t of activeTeams || []) {
    if (t && t.club_id === clubId && t.season_id === ACTIVE_SEASON_ID) {
      activeTeamMap.set(t.id, t);
    }
  }

  const assignedTeamIds = new Set<string>();
  for (const [tid, t] of activeTeamMap.entries()) {
    if (t.coach_id === coachUserId) assignedTeamIds.add(tid);
  }
  for (const cl of coachLinks || []) {
    if (cl?.team_id && activeTeamMap.has(cl.team_id)) {
      assignedTeamIds.add(cl.team_id);
    }
  }

  if (assignedTeamIds.size === 0) return false;
  if (playerTeamId && assignedTeamIds.has(playerTeamId)) return true;

  const { data: pshRows } = await adminClient
    .from('player_season_history')
    .select('team_id, status, season_id')
    .eq('player_id', playerId)
    .eq('club_id', clubId)
    .eq('season_id', ACTIVE_SEASON_ID)
    .neq('season_id', CLOSED_SEASON_ID);

  return (pshRows || []).some((r: any) => {
    const st = String(r?.status || '').toLowerCase();
    return r?.team_id && st !== 'inactive' && st !== 'baja' && assignedTeamIds.has(r.team_id);
  });
}

export interface ManageCoachClinicalPermissionParams {
  playerId: string;
  coachProfileId: string;
  action: 'GRANT' | 'REVOKE';
  scopePurpose: string;
  reason?: string;
  seasonId?: string;
}

/**
 * Concede o revoca un permiso clínico expreso para que un entrenador concreto
 * pueda consultar información clínica de un jugador concreto, registrando la operación
 * en la auditoría inmutable `club_coach_clinical_access_audit` en una ÚNICA transacción
 * de base de datos mediante la RPC `manage_coach_clinical_permission_with_audit`.
 * Solo ejecutable por el administrador del club con su contexto JWT autenticado.
 */
export async function manageCoachClinicalPermissionCore(
  params: ManageCoachClinicalPermissionParams,
  deps?: {
    getAuthenticatedContext?: () => Promise<{ context: AuthenticatedContext | null; error?: string }>;
    createAdminClient?: () => any;
    createServerClient?: () => Promise<any>;
  }
): Promise<{
  success: boolean;
  permission?: CoachClinicalAccessPermissionRecord;
  auditEntry?: CoachClinicalAccessAuditRecord;
  error?: string;
}> {
  assertServerOnly();

  const resolveAuth =
    deps?.getAuthenticatedContext ?? (await import('@/lib/auth-helpers')).getAuthenticatedContext;

  return executeManageCoachClinicalPermission(params, {
    getAuthenticatedContext: resolveAuth,
    createAdminClient: deps?.createAdminClient ?? createAdminClient,
    createServerClient: deps?.createServerClient ?? createServerSupabaseClient,
  });
}
