import 'server-only';
import type { AuthenticatedContext } from '@/lib/auth-helpers';
import { getUserAllRoles } from '@/lib/auth-helpers';
import { ACTIVE_SEASON_ID, CLOSED_SEASON_ID } from './team-tracking-config';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertPerformanceServerOnly(caller: string): void {
    if (typeof window !== 'undefined') {
        throw new Error(`[Security] ${caller} solo puede ejecutarse en el servidor.`);
    }
}

export function isValidUuid(value: unknown): value is string {
    return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

/**
 * Roles con acceso completo de gestión/lectura deportiva en todo el club (temporada 26/27).
 * Excluye roles administrativos no deportivos (tesorero, secretaria) y perfiles de jugador/familia
 * en operaciones de centro de rendimiento global.
 */
export const PERFORMANCE_ADMIN_STAFF_ROLES = new Set<string>([
    'admin',
    'superadmin',
    'administrador',
    'admin_club',
    'coordinador',
    'coordinador_general',
    'director_deportivo',
    'director',
    'metodologo',
    'metodologia',
    'preparador_fisico',
    'fisio',
]);

/**
 * Roles autorizados para modificar parámetros de configuración global auditada
 * (ACWR, Carga UA, Recogida Hooper/RPE por equipo).
 * Alineado estrictamente con las 3 RPC SECURITY DEFINER de PostgreSQL.
 */
export const PERFORMANCE_CONFIG_ROLES = new Set<string>([
    'admin',
    'director_deportivo',
    'coordinador',
]);

/**
 * Roles de cuerpo técnico de equipo (acceso restringido a sus equipos asignados).
 */
export const PERFORMANCE_COACH_ROLES = new Set<string>([
    'coach',
    'entrenador',
    'delegado',
]);

/**
 * Roles autorizados a leer datos en el Load Control Hub.
 */
export const PERFORMANCE_READ_ROLES = new Set<string>([
    ...PERFORMANCE_ADMIN_STAFF_ROLES,
    ...PERFORMANCE_COACH_ROLES,
]);

/**
 * Roles autorizados a registrar acciones operativas de sesión/pruebas físicas
 * (coaches solo en sus equipos asignados; admin/staff en todo el club).
 */
export const PERFORMANCE_OPERATIONAL_WRITE_ROLES = new Set<string>([
    ...PERFORMANCE_ADMIN_STAFF_ROLES,
    ...PERFORMANCE_COACH_ROLES,
]);

export interface PerformanceActor {
    userId: string;
    clubId: string;
    fullName: string;
    primaryRole: string;
    allRoles: string[];
    isAdminOrStaff: boolean;
    isCoach: boolean;
    canManageConfig: boolean;
    canOperatePerformance: boolean;
}

export type AuthorizeResult =
    | { ok: true; actor: PerformanceActor }
    | { ok: false; error: string; status: 401 | 403 };

export function authorizePerformanceActor(
    context: AuthenticatedContext | null,
    authErr: string | { error?: string; status?: number; statusCode?: number } | null | undefined,
    allowedRoles: Set<string> = PERFORMANCE_READ_ROLES
): AuthorizeResult {
    assertPerformanceServerOnly('authorizePerformanceActor');

    const authErrMsg = typeof authErr === 'string' ? authErr : authErr?.error;
    if (authErrMsg || !context || !context.user) {
        return {
            ok: false,
            error: authErrMsg || 'Sesión no autenticada',
            status: 401,
        };
    }

    const userId = context.user.id;
    const clubId = context.profile?.club_id;

    if (!isValidUuid(userId)) {
        return { ok: false, error: 'Identificador de usuario inválido', status: 401 };
    }

    if (!isValidUuid(clubId)) {
        return { ok: false, error: 'Usuario sin club válido asignado', status: 403 };
    }

    const rawRoles = getUserAllRoles(context);
    const normalizedRoles = Array.from(
        new Set(
            rawRoles
                .map((r) => (typeof r === 'string' ? r.trim().toLowerCase() : ''))
                .filter(Boolean)
        )
    );

    const hasAllowedRole = normalizedRoles.some((r) => allowedRoles.has(r));
    if (!hasAllowedRole) {
        return {
            ok: false,
            error: 'No tienes permisos para realizar esta acción en el Centro de Rendimiento.',
            status: 403,
        };
    }

    const isAdminOrStaff = normalizedRoles.some((r) => PERFORMANCE_ADMIN_STAFF_ROLES.has(r));
    const isCoach = normalizedRoles.some((r) => PERFORMANCE_COACH_ROLES.has(r));
    const canManageConfig = normalizedRoles.some((r) => PERFORMANCE_CONFIG_ROLES.has(r));
    const canOperatePerformance = normalizedRoles.some((r) => PERFORMANCE_OPERATIONAL_WRITE_ROLES.has(r));
    const primaryRole = (context.profile?.role || normalizedRoles[0] || 'unknown').toLowerCase();
    const composedName = `${context.profile?.first_name || ''} ${context.profile?.last_name || ''}`.trim();
    const fullName = composedName || (context.profile as any)?.full_name || context.user.email || 'Usuario';

    return {
        ok: true,
        actor: {
            userId,
            clubId,
            fullName,
            primaryRole,
            allRoles: normalizedRoles,
            isAdminOrStaff,
            isCoach,
            canManageConfig,
            canOperatePerformance,
        },
    };
}

export async function getCoachAssignedTeamIds(
    supabase: any,
    userId: string,
    clubId: string
): Promise<Set<string>> {
    assertPerformanceServerOnly('getCoachAssignedTeamIds');
    const assigned = new Set<string>();
    if (!isValidUuid(userId) || !isValidUuid(clubId)) return assigned;

    const [{ data: clubTeams }, { data: tcRows }] = await Promise.all([
        supabase
            .from('teams')
            .select('id, coach_id')
            .eq('club_id', clubId)
            .eq('season_id', ACTIVE_SEASON_ID)
            .neq('season_id', CLOSED_SEASON_ID),
        supabase
            .from('team_coaches')
            .select('team_id')
            .eq('profile_id', userId),
    ]);

    const activeClubTeamIds = new Set<string>();
    for (const t of clubTeams || []) {
        if (t?.id) {
            activeClubTeamIds.add(t.id);
            if (t.coach_id === userId) {
                assigned.add(t.id);
            }
        }
    }

    for (const row of tcRows || []) {
        if (row?.team_id && activeClubTeamIds.has(row.team_id)) {
            assigned.add(row.team_id);
        }
    }

    return assigned;
}

export interface VerifiedTeam {
    id: string;
    club_id: string;
    season_id: string;
    name?: string | null;
    coach_id?: string | null;
}

export async function verifyTeamOwnership(
    supabase: any,
    params: {
        teamId: string;
        clubId: string;
        actor: PerformanceActor;
        coachTeamIds?: Set<string>;
    }
): Promise<{ ok: true; team: VerifiedTeam } | { ok: false; error: string }> {
    assertPerformanceServerOnly('verifyTeamOwnership');
    const { teamId, clubId, actor } = params;

    if (!isValidUuid(teamId) || !isValidUuid(clubId)) {
        return { ok: false, error: 'Identificador de equipo o club inválido.' };
    }

    const { data: team, error } = await supabase
        .from('teams')
        .select('id, club_id, season_id, name, coach_id')
        .eq('id', teamId)
        .eq('club_id', clubId)
        .eq('season_id', ACTIVE_SEASON_ID)
        .neq('season_id', CLOSED_SEASON_ID)
        .maybeSingle();

    if (error || !team) {
        return {
            ok: false,
            error: 'El equipo indicado no pertenece a tu club o no corresponde a la temporada activa 26/27.',
        };
    }

    if (team.club_id !== clubId || team.season_id !== ACTIVE_SEASON_ID || team.season_id === CLOSED_SEASON_ID) {
        return {
            ok: false,
            error: 'Acceso denegado: equipo fuera del ámbito del club o temporada activa.',
        };
    }

    if (!actor.isAdminOrStaff) {
        const coachTeamIds =
            params.coachTeamIds ?? (await getCoachAssignedTeamIds(supabase, actor.userId, clubId));
        if (team.coach_id !== actor.userId && !coachTeamIds.has(team.id)) {
            return {
                ok: false,
                error: 'No tienes permiso para operar sobre un equipo que no tienes asignado.',
            };
        }
    }

    return { ok: true, team };
}

export interface VerifiedEvent {
    id: string;
    team_id: string;
    season_id: string;
    event_type?: string | null;
    start_time?: string | null;
    title?: string | null;
}

export async function verifyEventOwnership(
    supabase: any,
    params: {
        eventId: string;
        clubId: string;
        actor: PerformanceActor;
        coachTeamIds?: Set<string>;
    }
): Promise<{ ok: true; event: VerifiedEvent; team: VerifiedTeam } | { ok: false; error: string }> {
    assertPerformanceServerOnly('verifyEventOwnership');
    const { eventId, clubId, actor } = params;

    if (!isValidUuid(eventId) || !isValidUuid(clubId)) {
        return { ok: false, error: 'Identificador de sesión o evento inválido.' };
    }

    const { data: event, error } = await supabase
        .from('team_events')
        .select('id, team_id, season_id, event_type, start_time, title')
        .eq('id', eventId)
        .maybeSingle();

    if (error || !event) {
        return { ok: false, error: 'Sesión o evento no encontrado.' };
    }

    if (event.season_id !== ACTIVE_SEASON_ID || event.season_id === CLOSED_SEASON_ID) {
        return {
            ok: false,
            error: 'Acceso denegado: la sesión no pertenece a la temporada activa 26/27.',
        };
    }

    const teamCheck = await verifyTeamOwnership(supabase, {
        teamId: event.team_id,
        clubId,
        actor,
        coachTeamIds: params.coachTeamIds,
    });

    if (!teamCheck.ok) {
        return { ok: false, error: teamCheck.error };
    }

    return { ok: true, event, team: teamCheck.team };
}

export interface VerifiedPlayer {
    id: string;
    club_id: string;
    team_id: string | null;
    first_name?: string | null;
    last_name?: string | null;
    user_auth_id?: string | null;
    tutor_id?: string | null;
}

export async function verifyPlayerOwnership(
    supabase: any,
    params: {
        playerId: string;
        clubId: string;
        actor: PerformanceActor;
        coachTeamIds?: Set<string>;
        requiredTeamId?: string;
    }
): Promise<{ ok: true; player: VerifiedPlayer } | { ok: false; error: string }> {
    assertPerformanceServerOnly('verifyPlayerOwnership');
    const { playerId, clubId, actor, requiredTeamId } = params;

    if (!isValidUuid(playerId) || !isValidUuid(clubId)) {
        return { ok: false, error: 'Identificador de jugador inválido.' };
    }

    const { data: player, error } = await supabase
        .from('players')
        .select('id, club_id, team_id, first_name, last_name, user_auth_id, tutor_id')
        .eq('id', playerId)
        .eq('club_id', clubId)
        .maybeSingle();

    if (error || !player || player.club_id !== clubId) {
        return {
            ok: false,
            error: 'Jugador no encontrado o perteneciente a otro club.',
        };
    }

    if (requiredTeamId && player.team_id && player.team_id !== requiredTeamId) {
        // Verificar si pertenece por historial de temporada 26/27
        const { data: psh } = await supabase
            .from('player_season_history')
            .select('team_id')
            .eq('player_id', player.id)
            .eq('club_id', clubId)
            .eq('season_id', ACTIVE_SEASON_ID)
            .neq('season_id', CLOSED_SEASON_ID)
            .eq('team_id', requiredTeamId)
            .maybeSingle();

        if (!psh) {
            return {
                ok: false,
                error: 'El jugador no está asignado al equipo de esta sesión en la temporada 26/27.',
            };
        }
    }

    if (!actor.isAdminOrStaff) {
        const coachTeamIds =
            params.coachTeamIds ?? (await getCoachAssignedTeamIds(supabase, actor.userId, clubId));

        let coachHasAccess = Boolean(player.team_id && coachTeamIds.has(player.team_id));
        if (!coachHasAccess && coachTeamIds.size > 0) {
            const { data: pshRows } = await supabase
                .from('player_season_history')
                .select('team_id')
                .eq('player_id', player.id)
                .eq('club_id', clubId)
                .eq('season_id', ACTIVE_SEASON_ID)
                .neq('season_id', CLOSED_SEASON_ID);

            coachHasAccess = (pshRows || []).some((r: any) => r?.team_id && coachTeamIds.has(r.team_id));
        }

        if (!coachHasAccess) {
            return {
                ok: false,
                error: 'No tienes permisos para modificar datos de jugadores de otro equipo.',
            };
        }
    }

    return { ok: true, player };
}
