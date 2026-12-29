import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  getAuthenticatedContext,
  getUserAllRoles,
  type AuthenticatedContext,
} from '@/lib/auth-helpers';
import {
  authorizePlayerClinicalAccessCore,
  CLINICAL_STAFF_ROLES_CORE as CLINICAL_STAFF_ROLES,
  COACH_ONLY_ROLES_CORE as COACH_ROLES,
} from '@/lib/performance/clinical-access-core';

export type ClinicalAccessLevel = 'full_clinical' | 'operational_only' | 'none' | 'denied';
import {
  checkHealthDataCollectionAllowed,
  evaluateServerHealthAgeEligibility,
  isAdultsOnlyHealthModeActive,
  isLocalSyntheticClinicalSandboxActive,
} from '@/lib/health-guard';
import {
  verifyPlayerHealthCollectionConsent,
  CLINICAL_HEALTH_CONSENT_PURPOSE,
} from '@/lib/performance/health-consent-guard';
import { ACTIVE_SEASON_ID, CLOSED_SEASON_ID } from '@/lib/performance/team-tracking-config';
import { getCoachAssignedTeamIds, isValidUuid } from '@/lib/performance/performance-auth';
import { isConfirmedAttendanceStatus, resolveOfficialMatchMinutes } from '@/lib/performance/minutes-service';
import {
  recordClinicalAccessEvent,
  getRecentClinicalAccessLogs,
  type ClinicalAccessLogEntry,
} from '@/lib/clinical/clinical-access-log';

export type AvailabilitySemaphore = 'apto' | 'seguimiento' | 'precaucion' | 'no_disponible';

export interface ClinicalActionDeps {
  getAuthenticatedContext?: () => Promise<{
    context: AuthenticatedContext | null;
    error?: string;
    statusCode?: number;
  }>;
  createAdminClient?: () => any;
}

export interface ClubHealthPlayerRow {
  playerId: string;
  fullName: string;
  dorsal: number | null;
  teamId: string;
  teamName: string;
  category: string;
  position: string | null;
  isMinor: boolean;
  availabilityStatus: AvailabilitySemaphore;
  availabilityLabel: string;
  operationalGuidance: string;
  // Integración deportiva (Rendimiento 26/27)
  trainingAttendancePct: number;
  trainingMinutes: number;
  matchMinutes: number;
  matchesPlayed: number;
  // Datos clínicos: SOLO presentes si el actor tiene nivel 'full_clinical' para este jugador
  accessLevel: ClinicalAccessLevel;
  activeInjurySummary: {
    id: string;
    injuryType: string;
    bodyRegion: string | null;
    severity: string | null;
    rtsPhase: string | null;
    expectedReturnDate: string | null;
    injuryDate: string;
  } | null;
  activeDiscomfortCount: number;
  latestDiscomfortSummary: {
    bodyZone: string | null;
    intensity: number | null;
    timing: string | null;
    createdAt: string;
  } | null;
  lastReviewDate: string | null;
}

export interface ClubHealthOverviewResult {
  success: boolean;
  error?: string;
  statusCode?: number;
  viewerRoleLabel: string;
  viewerAccessLevel: ClinicalAccessLevel;
  canWriteClinical: boolean;
  healthCollectionLocked: boolean;
  healthLockReason: string | null;
  clubId: string;
  seasonId: string;
  teams: { id: string; name: string; category: string; playerCount: number }[];
  kpis: {
    totalPlayers: number;
    aptoCount: number;
    seguimientoCount: number;
    precaucionCount: number;
    noDisponibleCount: number;
    activeInjuriesCount: number;
    inRtsRecoveryCount: number;
    recentDiscomfortsCount: number;
    minorsCount: number;
  };
  players: ClubHealthPlayerRow[];
  recentAccessLogs: ClinicalAccessLogEntry[];
  permissionAuditTrail: {
    id: string;
    playerId: string;
    coachProfileId: string;
    actionType: string;
    actorName: string;
    scopePurpose: string;
    createdAt: string;
  }[];
}

export interface PlayerClinicalFileResult {
  success: boolean;
  error?: string;
  statusCode?: number;
  accessLevel: ClinicalAccessLevel;
  canWriteClinical: boolean;
  healthCollectionLocked: boolean;
  healthLockReason: string | null;
  player?: {
    id: string;
    fullName: string;
    dorsal: number | null;
    teamId: string;
    teamName: string;
    category: string;
    position: string | null;
    birthDate: string | null;
    isMinor: boolean;
    legalProtectionNotice: string;
    hasLinkedTutorAccount: boolean;
    tutorAutoClinicalAccessBlocked: true;
  };
  availability?: {
    status: AvailabilitySemaphore;
    label: string;
    operationalGuidance: string;
    currentRtsPhase: string | null;
  };
  performanceSummary?: {
    trainingSessionsCount: number;
    trainingAttendancePct: number;
    trainingMinutes: number;
    matchesPlayed: number;
    matchMinutes: number;
    goals: number;
    assists: number;
  };
  // Arrays clínicos: estrictamente vacíos si accessLevel !== 'full_clinical'
  injuries: {
    id: string;
    injuryDate: string;
    injuryType: string;
    bodyRegion: string | null;
    bodyStructure: string | null;
    laterality: string | null;
    severity: string | null;
    status: string;
    rtsPhase: string | null;
    expectedReturnDate: string | null;
    actualReturnDate: string | null;
    notes: string | null;
  }[];
  statusHistory: {
    id: string;
    injuryId: string;
    previousStatus: string | null;
    newStatus: string | null;
    notes: string | null;
    createdAt: string;
  }[];
  discomfortIncidents: {
    id: string;
    bodyZone: string | null;
    intensity: number | null;
    timing: string | null;
    description: string | null;
    createdAt: string;
  }[];
  valuations: {
    id: string;
    source: 'functional_assessment' | 'examination' | 'medical_test' | 'measurement';
    date: string;
    title: string;
    summary: string;
    professionalName: string | null;
  }[];
  rtsTracking: {
    milestones: {
      id: string;
      injuryId: string;
      phase: string;
      title: string;
      completed: boolean;
      completedAt: string | null;
      notes: string | null;
    }[];
    rehabSessions: {
      id: string;
      injuryId: string;
      sessionDate: string;
      focus: string | null;
      painLevel: number | null;
      notes: string | null;
    }[];
  };
  professionalReviews: {
    id: string;
    injuryId: string | null;
    date: string;
    category: 'treatment' | 'examination';
    summary: string;
    notes: string | null;
  }[];
  accessLogs: ClinicalAccessLogEntry[];
}

const GENERAL_ADMIN_VIEW_ROLES = new Set([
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
]);

function isMinorFromBirthDate(birthDate?: string | null): boolean {
  if (!birthDate) return false;
  const parsed = new Date(birthDate);
  if (Number.isNaN(parsed.getTime())) return false;
  const now = new Date();
  let age = now.getFullYear() - parsed.getFullYear();
  const m = now.getMonth() - parsed.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < parsed.getDate())) {
    age--;
  }
  return age < 18;
}

function resolveAvailabilityFromClinicalState(params: {
  hasActiveInjury: boolean;
  activeInjurySeverity?: string | null;
  activeRtsPhase?: string | null;
  recentDiscomfortIntensity?: number | null;
}): {
  status: AvailabilitySemaphore;
  label: string;
  guidance: string;
} {
  if (params.hasActiveInjury) {
    const phase = String(params.activeRtsPhase || '').toLowerCase();
    if (
      phase.includes('return_to_play') ||
      phase.includes('return to play') ||
      phase.includes('rtp') ||
      phase.includes('reincorpor')
    ) {
      return {
        status: 'precaucion',
        label: 'Reincorporación progresiva',
        guidance: 'Semáforo ámbar: participación parcial progresiva bajo pauta de readaptación.',
      };
    }
    return {
      status: 'no_disponible',
      label: 'No disponible (baja deportiva)',
      guidance: 'Semáforo rojo: no disponible para competición ni entrenamiento grupal.',
    };
  }
  if (typeof params.recentDiscomfortIntensity === 'number' && params.recentDiscomfortIntensity >= 6) {
    return {
      status: 'precaucion',
      label: 'Precaución operativa',
      guidance: 'Semáforo ámbar: dosificar volumen de carga según indicación del área de salud.',
    };
  }
  if (typeof params.recentDiscomfortIntensity === 'number' && params.recentDiscomfortIntensity >= 3) {
    return {
      status: 'seguimiento',
      label: 'En seguimiento',
      guidance: 'Semáforo ámbar leve: seguimiento normal durante la sesión.',
    };
  }
  return {
    status: 'apto',
    label: 'Apto',
    guidance: 'Semáforo verde: disponible para entrenamiento y competición.',
  };
}

function getActorDisplayName(context: AuthenticatedContext): string {
  const prof = context.profile as any;
  return (
    prof.full_name ||
    `${prof.first_name || ''} ${prof.last_name || ''}`.trim() ||
    context.user.email ||
    'Usuario'
  );
}

/**
 * Panel integral de salud del club y por equipo (temporada activa 26/27).
 * Aplica permisos diferenciados en servidor:
 * - Personal clínico (fisio, médico, preparador físico): vista clínica completa del club.
 * - Entrenador/delegado: solo equipos asignados; semáforo operativo por defecto y datos clínicos SOLO en jugadores con permiso individual expreso.
 * - Admin/coordinador sin rol clínico: vista operativa/semafórica y gobernanza de permisos (SIN diagnósticos individuales).
 * - Tutores/familias y no autenticados: DENEGADO.
 */
export async function getClubHealthOverviewCore(
  params?: { teamId?: string },
  deps?: ClinicalActionDeps
): Promise<ClubHealthOverviewResult> {
  const healthGuard = checkHealthDataCollectionAllowed();
  const baseError = (error: string, statusCode: number): ClubHealthOverviewResult => ({
    success: false,
    error,
    statusCode,
    viewerRoleLabel: 'Sin acceso',
    viewerAccessLevel: 'none',
    canWriteClinical: false,
    healthCollectionLocked: !healthGuard.allowed,
    healthLockReason: healthGuard.allowed ? null : (healthGuard.reason ?? null),
    clubId: '',
    seasonId: ACTIVE_SEASON_ID,
    teams: [],
    kpis: {
      totalPlayers: 0,
      aptoCount: 0,
      seguimientoCount: 0,
      precaucionCount: 0,
      noDisponibleCount: 0,
      activeInjuriesCount: 0,
      inRtsRecoveryCount: 0,
      recentDiscomfortsCount: 0,
      minorsCount: 0,
    },
    players: [],
    recentAccessLogs: [],
    permissionAuditTrail: [],
  });

  try {
    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authErr } = await resolveAuth();
    if (!context || authErr || !context.profile?.club_id) {
      return baseError(authErr || 'No autenticado o sin club asignado.', 401);
    }

    const clubId = context.profile.club_id;
    const allRoles = getUserAllRoles(context);
    const isClinicalStaff = allRoles.some((r) => CLINICAL_STAFF_ROLES.has(r));
    const isCoach = !isClinicalStaff && allRoles.some((r) => COACH_ROLES.has(r));
    const isGeneralAdmin = !isClinicalStaff && allRoles.some((r) => GENERAL_ADMIN_VIEW_ROLES.has(r));

    const actorName = getActorDisplayName(context);
    const primaryRole = isClinicalStaff
      ? 'Personal Clínico'
      : isGeneralAdmin
      ? 'Dirección / Administración (Solo Operativo)'
      : isCoach
      ? 'Cuerpo Técnico (Semáforo Operativo)'
      : 'No autorizado';

    const adminClient = (deps?.createAdminClient ?? createAdminClient)();

    // Familias, tutores, jugadores o roles ajenos NO pueden acceder al panel de salud del club
    if (!isClinicalStaff && !isCoach && !isGeneralAdmin) {
      await recordClinicalAccessEvent(
        {
          clubId,
          actorId: context.user.id,
          actorName,
          actorRole: allRoles.join(',') || 'unknown',
          playerId: null,
          action: 'READ_CLUB_HEALTH_PANEL',
          accessLevel: 'none',
          allowed: false,
          reason: 'Perfil sin autorización para el panel de salud del club.',
        },
        adminClient
      );
      return baseError('No tienes permisos para acceder al panel de salud del club.', 403);
    }

    // 1. Equipos activos del club en temporada 26/27 (excluyendo 25/26)
    const { data: rawTeams } = await adminClient
      .from('teams')
      .select('id, name, category, season_id, coach_id, club_id')
      .eq('club_id', clubId)
      .eq('season_id', ACTIVE_SEASON_ID)
      .neq('season_id', CLOSED_SEASON_ID)
      .order('name');

    const clubTeams = (rawTeams || []).filter(
      (t: any) => t.club_id === clubId && t.season_id === ACTIVE_SEASON_ID && t.season_id !== CLOSED_SEASON_ID
    );

    let accessibleTeams = clubTeams;
    if (isCoach && !isGeneralAdmin) {
      const assignedIds = await getCoachAssignedTeamIds(adminClient, context.user.id, clubId);
      accessibleTeams = clubTeams.filter(
        (t: any) => assignedIds.has(t.id) || t.coach_id === context.user.id
      );
    }

    const accessibleTeamIdsSet = new Set<string>(accessibleTeams.map((t: any) => t.id));
    if (params?.teamId && params.teamId !== 'all') {
      if (!isValidUuid(params.teamId) || !accessibleTeamIdsSet.has(params.teamId)) {
        await recordClinicalAccessEvent(
          {
            clubId,
            actorId: context.user.id,
            actorName,
            actorRole: primaryRole,
            playerId: null,
            action: 'READ_CLUB_HEALTH_PANEL',
            accessLevel: 'none',
            allowed: false,
            reason: 'Intento de acceso a equipo no autorizado o fuera de temporada 26/27.',
          },
          adminClient
        );
        return baseError('No tienes acceso al equipo solicitado o no pertenece a la temporada activa 26/27.', 403);
      }
    }

    const targetTeamIds =
      params?.teamId && params.teamId !== 'all'
        ? [params.teamId]
        : accessibleTeams.map((t: any) => t.id);

    const viewerAccessLevel: ClinicalAccessLevel = isClinicalStaff ? 'full_clinical' : 'operational_only';

    await recordClinicalAccessEvent(
      {
        clubId,
        actorId: context.user.id,
        actorName,
        actorRole: primaryRole,
        playerId: null,
        action: isClinicalStaff ? 'READ_CLUB_HEALTH_PANEL' : 'READ_OPERATIONAL_AVAILABILITY',
        accessLevel: viewerAccessLevel,
        allowed: true,
        resourceSummary: `Equipos consultados: ${targetTeamIds.length}`,
      },
      adminClient
    );

    if (targetTeamIds.length === 0) {
      return {
        success: true,
        viewerRoleLabel: primaryRole,
        viewerAccessLevel,
        canWriteClinical: isClinicalStaff && healthGuard.allowed,
        healthCollectionLocked: !healthGuard.allowed,
        healthLockReason: healthGuard.allowed ? null : (healthGuard.reason ?? null),
        clubId,
        seasonId: ACTIVE_SEASON_ID,
        teams: [],
        kpis: {
          totalPlayers: 0,
          aptoCount: 0,
          seguimientoCount: 0,
          precaucionCount: 0,
          noDisponibleCount: 0,
          activeInjuriesCount: 0,
          inRtsRecoveryCount: 0,
          recentDiscomfortsCount: 0,
          minorsCount: 0,
        },
        players: [],
        recentAccessLogs:
          isClinicalStaff || isGeneralAdmin
            ? await getRecentClinicalAccessLogs({ clubId, limit: 30, adminClient })
            : [],
        permissionAuditTrail: [],
      };
    }

    // 2. Plantilla activa 26/27 + eventos deportivos para integración con Rendimiento
    const [{ data: historyRows }, { data: directPlayers }, { data: teamEvents }] = await Promise.all([
      adminClient
        .from('player_season_history')
        .select(
          'player_id, team_id, club_id, status, players(id, club_id, first_name, last_name, dorsal, posicion_principal, posicion, birth_date, team_id)'
        )
        .eq('club_id', clubId)
        .in('team_id', targetTeamIds)
        .eq('season_id', ACTIVE_SEASON_ID)
        .neq('season_id', CLOSED_SEASON_ID)
        .neq('status', 'inactive')
        .neq('status', 'baja'),
      adminClient
        .from('players')
        .select('id, club_id, first_name, last_name, dorsal, posicion_principal, posicion, birth_date, team_id, status')
        .eq('club_id', clubId)
        .in('team_id', targetTeamIds)
        .neq('status', 'inactive'),
      adminClient
        .from('team_events')
        .select('id, team_id, season_id, event_type')
        .in('team_id', targetTeamIds)
        .eq('season_id', ACTIVE_SEASON_ID)
        .neq('season_id', CLOSED_SEASON_ID),
    ]);

    const adultsOnlyMode = isAdultsOnlyHealthModeActive();
    const playerMap = new Map<string, { player: any; teamId: string }>();
    for (const h of historyRows || []) {
      const pl = (h as any).players;
      if (!pl || !pl.id || pl.club_id !== clubId || !accessibleTeamIdsSet.has(h.team_id)) continue;
      if (adultsOnlyMode && !evaluateServerHealthAgeEligibility(pl.birth_date).allowed) continue;
      playerMap.set(pl.id, { player: pl, teamId: h.team_id });
    }
    for (const p of directPlayers || []) {
      if (!p || !p.id || p.club_id !== clubId || playerMap.has(p.id) || !accessibleTeamIdsSet.has(p.team_id)) continue;
      if (adultsOnlyMode && !evaluateServerHealthAgeEligibility(p.birth_date).allowed) continue;
      playerMap.set(p.id, { player: p, teamId: p.team_id });
    }

    const playerIds = Array.from(playerMap.keys());
    const eventIds = (teamEvents || []).map((e: any) => e.id);
    const empty = () => Promise.resolve({ data: [] as any[] });

    // 3. Consultas clínicas + rendimiento integradas (filtradas estrictamente por clubId y playerIds)
    const [
      { data: injuriesRows },
      { data: discomfortRows },
      { data: examRows },
      { data: coachPermsRows },
      { data: permAuditRows },
      { data: attendanceRows },
      { data: minutesMetricRows },
      { data: convRows },
    ] = await Promise.all([
      playerIds.length > 0
        ? adminClient
            .from('player_injuries')
            .select('id, player_id, injury_date, injury_type, status, rts_phase, expected_return_date, notes, diagnosis_notes')
            .eq('club_id', clubId)
            .in('player_id', playerIds)
            .order('injury_date', { ascending: false })
        : empty(),
      playerIds.length > 0
        ? adminClient
            .from('player_session_discomfort_incidents')
            .select('id, player_id, body_zone, intensity, timing, created_at')
            .eq('club_id', clubId)
            .in('player_id', playerIds)
            .order('created_at', { ascending: false })
            .limit(300)
        : empty(),
      playerIds.length > 0
        ? adminClient
            .from('injury_examinations')
            .select('id, player_id, created_at')
            .in('player_id', playerIds)
            .order('created_at', { ascending: false })
            .limit(200)
        : empty(),
      isCoach && playerIds.length > 0
        ? adminClient
            .from('club_coach_clinical_access_permissions')
            .select('player_id, status, revoked_at, season_id')
            .eq('club_id', clubId)
            .eq('coach_profile_id', context.user.id)
            .eq('status', 'active')
            .is('revoked_at', null)
            .in('player_id', playerIds)
        : empty(),
      isClinicalStaff || isGeneralAdmin
        ? adminClient
            .from('club_coach_clinical_access_audit')
            .select('id, player_id, coach_profile_id, action_type, actor_name, scope_purpose, created_at')
            .eq('club_id', clubId)
            .order('created_at', { ascending: false })
            .limit(30)
        : empty(),
      playerIds.length > 0 && eventIds.length > 0
        ? adminClient
            .from('attendance')
            .select('event_id, player_id, status')
            .in('event_id', eventIds)
            .in('player_id', playerIds)
        : empty(),
      playerIds.length > 0 && eventIds.length > 0
        ? adminClient
            .from('player_training_metrics')
            .select('player_id, value_number, club_metrics(name)')
            .in('event_id', eventIds)
            .in('player_id', playerIds)
        : empty(),
      playerIds.length > 0
        ? adminClient
            .from('convocatorias')
            .select('player_id, minutos_jugados, minutes_played, titular, estado_asistencia, partido:partidos!inner(id, club_id, equipo_id, estado)')
            .in('player_id', playerIds)
            .eq('partido.club_id', clubId)
            .in('partido.equipo_id', targetTeamIds)
        : empty(),
    ]);

    const explicitCoachPermittedIds = new Set<string>(
      (coachPermsRows || [])
        .filter((r: any) => r.season_id !== CLOSED_SEASON_ID && r.status === 'active' && r.revoked_at === null)
        .map((r: any) => r.player_id)
    );

    const teamInfoMap = new Map<string, { name: string; category: string }>(
      accessibleTeams.map((t: any) => [t.id, { name: t.name, category: t.category || 'Competición' }])
    );

    const activeInjuryByPlayer = new Map<string, any>();
    for (const inj of injuriesRows || []) {
      if (inj.status === 'activa' && !activeInjuryByPlayer.has(inj.player_id)) {
        activeInjuryByPlayer.set(inj.player_id, inj);
      }
    }

    const discomfortsByPlayer = new Map<string, any[]>();
    for (const d of discomfortRows || []) {
      const arr = discomfortsByPlayer.get(d.player_id) || [];
      arr.push(d);
      discomfortsByPlayer.set(d.player_id, arr);
    }

    const lastExamByPlayer = new Map<string, string>();
    for (const ex of examRows || []) {
      if (!lastExamByPlayer.has(ex.player_id) && ex.created_at) {
        lastExamByPlayer.set(ex.player_id, String(ex.created_at).split('T')[0]);
      }
    }

    // Métricas deportivas agregadas por jugador (integración con Rendimiento)
    const attendanceStats = new Map<string, { total: number; present: number }>();
    for (const att of attendanceRows || []) {
      const cur = attendanceStats.get(att.player_id) || { total: 0, present: 0 };
      cur.total++;
      if (isConfirmedAttendanceStatus(att.status)) cur.present++;
      attendanceStats.set(att.player_id, cur);
    }

    const trainingMinutesByPlayer = new Map<string, number>();
    for (const m of minutesMetricRows || []) {
      if ((m.club_metrics as any)?.name === 'Minutos de Sesión' && typeof m.value_number === 'number') {
        trainingMinutesByPlayer.set(
          m.player_id,
          (trainingMinutesByPlayer.get(m.player_id) || 0) + Number(m.value_number)
        );
      }
    }

    const matchStatsByPlayer = new Map<string, { minutes: number; matches: number }>();
    for (const c of convRows || []) {
      const cur = matchStatsByPlayer.get(c.player_id) || { minutes: 0, matches: 0 };
      const mins = resolveOfficialMatchMinutes({
        matchEstado: (c.partido as any)?.estado,
        minutosJugados: c.minutos_jugados,
        minutesPlayed: c.minutes_played,
        titular: c.titular,
        convocatoriaStatus: c.estado_asistencia,
      });
      if (mins !== null) cur.minutes += mins;
      cur.matches++;
      matchStatsByPlayer.set(c.player_id, cur);
    }

    let aptoCount = 0;
    let seguimientoCount = 0;
    let precaucionCount = 0;
    let noDisponibleCount = 0;
    let activeInjuriesCount = 0;
    let inRtsRecoveryCount = 0;
    let recentDiscomfortsCount = 0;
    let minorsCount = 0;

    const players: ClubHealthPlayerRow[] = [];
    for (const [playerId, { player, teamId }] of playerMap.entries()) {
      const teamMeta = teamInfoMap.get(teamId) || { name: 'Equipo', category: 'Competición' };
      const activeInj = activeInjuryByPlayer.get(playerId) || null;
      const pDiscomforts = discomfortsByPlayer.get(playerId) || [];
      const latestDiscomfort = pDiscomforts[0] || null;
      const isMinor = isMinorFromBirthDate(player.birth_date);
      if (isMinor) minorsCount++;

      const availability = resolveAvailabilityFromClinicalState({
        hasActiveInjury: Boolean(activeInj),
        activeInjurySeverity: activeInj?.severity,
        activeRtsPhase: activeInj?.rts_phase,
        recentDiscomfortIntensity: latestDiscomfort?.intensity ?? null,
      });

      if (availability.status === 'apto') aptoCount++;
      else if (availability.status === 'seguimiento') seguimientoCount++;
      else if (availability.status === 'precaucion') precaucionCount++;
      else noDisponibleCount++;

      if (activeInj) {
        activeInjuriesCount++;
        if (activeInj.rts_phase) inRtsRecoveryCount++;
      }
      if (pDiscomforts.length > 0) recentDiscomfortsCount += pDiscomforts.length;

      const canSeePlayerClinical = isClinicalStaff || explicitCoachPermittedIds.has(playerId);
      const att = attendanceStats.get(playerId);
      const attPct = att && att.total > 0 ? Math.round((att.present / att.total) * 100) : 0;
      const mStats = matchStatsByPlayer.get(playerId) || { minutes: 0, matches: 0 };

      players.push({
        playerId,
        fullName: `${player.first_name || ''} ${player.last_name || ''}`.trim() || 'Jugador',
        dorsal: player.dorsal ?? null,
        teamId,
        teamName: teamMeta.name,
        category: teamMeta.category,
        position: player.posicion_principal || player.posicion || null,
        isMinor,
        availabilityStatus: availability.status,
        availabilityLabel: availability.label,
        operationalGuidance: availability.guidance,
        trainingAttendancePct: attPct,
        trainingMinutes: trainingMinutesByPlayer.get(playerId) || 0,
        matchMinutes: mStats.minutes,
        matchesPlayed: mStats.matches,
        accessLevel: canSeePlayerClinical ? 'full_clinical' : 'operational_only',
        // Redacción estricta en servidor: nunca enviar datos clínicos si !canSeePlayerClinical
        activeInjurySummary:
          canSeePlayerClinical && activeInj
            ? {
                id: activeInj.id,
                injuryType: activeInj.injury_type || 'Lesión',
                bodyRegion: activeInj.body_region || null,
                severity: activeInj.severity || null,
                rtsPhase: activeInj.rts_phase || null,
                expectedReturnDate: activeInj.expected_return_date || null,
                injuryDate: activeInj.injury_date,
              }
            : null,
        activeDiscomfortCount: canSeePlayerClinical ? pDiscomforts.length : 0,
        latestDiscomfortSummary:
          canSeePlayerClinical && latestDiscomfort
            ? {
                bodyZone: latestDiscomfort.body_zone || null,
                intensity: latestDiscomfort.intensity ?? null,
                timing: latestDiscomfort.timing || null,
                createdAt: latestDiscomfort.created_at,
              }
            : null,
        lastReviewDate: canSeePlayerClinical ? lastExamByPlayer.get(playerId) || null : null,
      });
    }

    const teamsSummary = accessibleTeams.map((t: any) => ({
      id: t.id,
      name: t.name,
      category: t.category || 'Competición',
      playerCount: Array.from(playerMap.values()).filter((x) => x.teamId === t.id).length,
    }));

    return {
      success: true,
      viewerRoleLabel: primaryRole,
      viewerAccessLevel,
      canWriteClinical: isClinicalStaff && healthGuard.allowed,
      healthCollectionLocked: !healthGuard.allowed,
      healthLockReason: healthGuard.allowed ? null : (healthGuard.reason ?? null),
      clubId,
      seasonId: ACTIVE_SEASON_ID,
      teams: teamsSummary,
      kpis: {
        totalPlayers: players.length,
        aptoCount,
        seguimientoCount,
        precaucionCount,
        noDisponibleCount,
        activeInjuriesCount: isClinicalStaff ? activeInjuriesCount : 0,
        inRtsRecoveryCount: isClinicalStaff ? inRtsRecoveryCount : 0,
        recentDiscomfortsCount: isClinicalStaff ? recentDiscomfortsCount : 0,
        minorsCount,
      },
      players: players.sort((a, b) => {
        const rank: Record<AvailabilitySemaphore, number> = {
          no_disponible: 0,
          precaucion: 1,
          seguimiento: 2,
          apto: 3,
        };
        return rank[a.availabilityStatus] - rank[b.availabilityStatus] || a.fullName.localeCompare(b.fullName);
      }),
      recentAccessLogs:
        isClinicalStaff || isGeneralAdmin
          ? await getRecentClinicalAccessLogs({ clubId, limit: 40, adminClient })
          : [],
      permissionAuditTrail: (permAuditRows || []).map((a: any) => ({
        id: a.id,
        playerId: a.player_id,
        coachProfileId: a.coach_profile_id,
        actionType: a.action_type,
        actorName: a.actor_name || 'Administrador',
        scopePurpose: a.scope_purpose || '',
        createdAt: a.created_at,
      })),
    };
  } catch (err: any) {
    console.error('[getClubHealthOverviewCore Error]:', err);
    return baseError(err?.message || 'Error interno al cargar el panel de salud.', 500);
  }
}

/**
 * Ficha individual de salud del jugador.
 * Usa authorizePlayerClinicalAccessCore (fail-closed):
 * - Personal clínico o entrenador con permiso expreso activo -> 'full_clinical'
 * - Entrenador asignado sin permiso expreso -> 'operational_only' (semáforo + datos deportivos, CERO datos clínicos)
 * - Admin general sin rol clínico, tutor solo vía players.tutor_id, cross-club o no autenticado -> DENEGADO.
 */
export async function getPlayerClinicalFileCore(
  playerId: string,
  deps?: ClinicalActionDeps
): Promise<PlayerClinicalFileResult> {
  const healthGuard = checkHealthDataCollectionAllowed();
  const emptyError = (error: string, statusCode: number): PlayerClinicalFileResult => ({
    success: false,
    error,
    statusCode,
    accessLevel: 'none',
    canWriteClinical: false,
    healthCollectionLocked: !healthGuard.allowed,
    healthLockReason: healthGuard.allowed ? null : (healthGuard.reason ?? null),
    injuries: [],
    statusHistory: [],
    discomfortIncidents: [],
    valuations: [],
    rtsTracking: { milestones: [], rehabSessions: [] },
    professionalReviews: [],
    accessLogs: [],
  });

  try {
    if (!isValidUuid(playerId)) {
      return emptyError('Identificador de jugador inválido.', 400);
    }

    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authErr } = await resolveAuth();
    if (!context || authErr || !context.profile?.club_id) {
      return emptyError(authErr || 'No autenticado.', 401);
    }

    const adminClient = (deps?.createAdminClient ?? createAdminClient)();
    const auth = await authorizePlayerClinicalAccessCore({
      adminClient,
      context,
      playerId,
      mode: 'read',
      checkCoachAssigned: async ({ adminClient: ac, clubId: cid, coachUserId, playerTeamId }) => {
        if (!playerTeamId) return false;
        const assigned = await getCoachAssignedTeamIds(ac, coachUserId, cid);
        if (assigned.has(playerTeamId)) return true;
        const { data: teamRow } = await ac
          .from('teams')
          .select('id, coach_id, club_id, season_id')
          .eq('id', playerTeamId)
          .eq('club_id', cid)
          .neq('season_id', CLOSED_SEASON_ID)
          .maybeSingle();
        return Boolean(teamRow && teamRow.coach_id === coachUserId);
      },
    });

    const actorName = getActorDisplayName(context);
    const actorRoles = getUserAllRoles(context).join(',') || 'unknown';

    if (!auth.allowed || auth.accessLevel === 'denied') {
      await recordClinicalAccessEvent(
        {
          clubId: context.profile.club_id,
          actorId: context.user.id,
          actorName,
          actorRole: actorRoles,
          playerId,
          action: 'READ_PLAYER_CLINICAL_FILE',
          accessLevel: 'none',
          allowed: false,
          reason: auth.reason || 'Acceso clínico denegado.',
        },
        adminClient
      );
      return emptyError(auth.reason || 'Acceso clínico denegado.', 403);
    }

    const clubId = context.profile.club_id;
    const isFullClinical = auth.accessLevel === 'full_clinical';
    const isClinicalStaff = getUserAllRoles(context).some((r) => CLINICAL_STAFF_ROLES.has(r));

    await recordClinicalAccessEvent(
      {
        clubId,
        actorId: context.user.id,
        actorName,
        actorRole: actorRoles,
        playerId,
        action: isFullClinical ? 'READ_PLAYER_CLINICAL_FILE' : 'READ_OPERATIONAL_AVAILABILITY',
        accessLevel: auth.accessLevel,
        allowed: true,
        resourceSummary: isFullClinical ? 'Ficha clínica completa' : 'Semáforo operativo + rendimiento',
      },
      adminClient
    );

    const { data: player } = await adminClient
      .from('players')
      .select('id, club_id, team_id, first_name, last_name, dorsal, posicion_principal, posicion, birth_date, tutor_id')
      .eq('id', playerId)
      .eq('club_id', clubId)
      .maybeSingle();

    if (!player) {
      return emptyError('Jugador no encontrado en este club.', 404);
    }

    // Control de edad en servidor para lectura de ficha clínica (nunca basado en datos del cliente)
    if (isAdultsOnlyHealthModeActive()) {
      const ageEligibility = evaluateServerHealthAgeEligibility(player.birth_date);
      if (!ageEligibility.allowed) {
        await recordClinicalAccessEvent(
          {
            clubId,
            actorId: context.user.id,
            actorName,
            actorRole: actorRoles,
            playerId,
            action: 'READ_PLAYER_CLINICAL_FILE',
            accessLevel: 'none',
            allowed: false,
            reason: ageEligibility.reason || `Acceso clínico bloqueado (${ageEligibility.code}).`,
          },
          adminClient
        );
        return emptyError(
          ageEligibility.reason || 'Ficha clínica bloqueada por política de edad (solo mayores de 18 años).',
          403
        );
      }
    }

    const { data: team } = player.team_id
      ? await adminClient
          .from('teams')
          .select('id, name, category, season_id')
          .eq('id', player.team_id)
          .eq('club_id', clubId)
          .maybeSingle()
      : { data: null };

    if (team && team.season_id === CLOSED_SEASON_ID) {
      return emptyError('El jugador pertenece a la temporada archivada 25/26.', 403);
    }

    // Consultas deportivas (siempre permitidas en el ámbito autorizado)
    const { data: teamEvents } = player.team_id
      ? await adminClient
          .from('team_events')
          .select('id, event_type')
          .eq('team_id', player.team_id)
          .eq('season_id', ACTIVE_SEASON_ID)
          .neq('season_id', CLOSED_SEASON_ID)
      : { data: [] };

    const eventIds = (teamEvents || []).map((e: any) => e.id);
    const empty = () => Promise.resolve({ data: [] as any[] });

    const [
      { data: attendanceRows },
      { data: minutesRows },
      { data: convRows },
      { data: injuriesRows },
      { data: discomfortRows },
    ] = await Promise.all([
      eventIds.length > 0
        ? adminClient.from('attendance').select('event_id, status').eq('player_id', playerId).in('event_id', eventIds)
        : empty(),
      eventIds.length > 0
        ? adminClient
            .from('player_training_metrics')
            .select('value_number, club_metrics(name)')
            .eq('player_id', playerId)
            .in('event_id', eventIds)
        : empty(),
      player.team_id
        ? adminClient
            .from('convocatorias')
            .select('minutos_jugados, minutes_played, titular, estado_asistencia, goles, goals, asistencias, assists, partido:partidos!inner(id, club_id, equipo_id, estado)')
            .eq('player_id', playerId)
            .eq('partido.club_id', clubId)
            .eq('partido.equipo_id', player.team_id)
        : empty(),
      adminClient
        .from('player_injuries')
        .select('id, injury_date, injury_type, status, rts_phase, expected_return_date, notes, diagnosis_notes')
        .eq('club_id', clubId)
        .eq('player_id', playerId)
        .order('injury_date', { ascending: false }),
      adminClient
        .from('player_session_discomfort_incidents')
        .select('id, body_zone, intensity, timing, description, created_at')
        .eq('club_id', clubId)
        .eq('player_id', playerId)
        .order('created_at', { ascending: false })
        .limit(50),
    ]);

    const activeInj = (injuriesRows || []).find((i: any) => i.status === 'activa') || null;
    const latestDiscomfort = (discomfortRows || [])[0] || null;
    const availability = resolveAvailabilityFromClinicalState({
      hasActiveInjury: Boolean(activeInj),
      activeInjurySeverity: activeInj?.severity,
      activeRtsPhase: activeInj?.rts_phase,
      recentDiscomfortIntensity: latestDiscomfort?.intensity ?? null,
    });

    const attTotal = (attendanceRows || []).length;
    const attPresent = (attendanceRows || []).filter((a: any) => isConfirmedAttendanceStatus(a.status)).length;
    const trainingMinutes = (minutesRows || [])
      .filter((m: any) => (m.club_metrics as any)?.name === 'Minutos de Sesión' && typeof m.value_number === 'number')
      .reduce((sum: number, m: any) => sum + Number(m.value_number), 0);

    let matchMinutes = 0;
    let goals = 0;
    let assists = 0;
    for (const c of convRows || []) {
      const mins = resolveOfficialMatchMinutes({
        matchEstado: (c.partido as any)?.estado,
        minutosJugados: c.minutos_jugados,
        minutesPlayed: c.minutes_played,
        titular: c.titular,
        convocatoriaStatus: c.estado_asistencia,
      });
      if (mins !== null) matchMinutes += mins;
      goals += Math.max(Number(c.goles || 0), Number(c.goals || 0));
      assists += Math.max(Number(c.asistencias || 0), Number(c.assists || 0));
    }

    const isMinor = isMinorFromBirthDate(player.birth_date);
    const basePlayerInfo = {
      id: player.id,
      fullName: `${player.first_name || ''} ${player.last_name || ''}`.trim() || 'Jugador',
      dorsal: player.dorsal ?? null,
      teamId: player.team_id || '',
      teamName: team?.name || 'Equipo',
      category: team?.category || 'Competición',
      position: player.posicion_principal || player.posicion || null,
      birthDate: isFullClinical ? player.birth_date || null : null,
      isMinor,
      legalProtectionNotice: isMinor
        ? 'Menor de edad: acceso clínico sujeto a protección reforzada (Art. 9 RGPD y LOPIVI). La vinculación familiar no concede acceso clínico automático.'
        : 'Datos de salud protegidos (Art. 9 RGPD). Acceso restringido a personal clínico autorizado.',
      hasLinkedTutorAccount: Boolean(player.tutor_id),
      tutorAutoClinicalAccessBlocked: true as const,
    };

    const perfSummary = {
      trainingSessionsCount: attTotal,
      trainingAttendancePct: attTotal > 0 ? Math.round((attPresent / attTotal) * 100) : 0,
      trainingMinutes,
      matchesPlayed: (convRows || []).length,
      matchMinutes,
      goals,
      assists,
    };

    // Si es 'operational_only' (entrenador sin permiso clínico expreso), cortar aquí sin devolver ningún dato clínico
    if (!isFullClinical) {
      return {
        success: true,
        accessLevel: 'operational_only',
        canWriteClinical: false,
        healthCollectionLocked: !healthGuard.allowed,
        healthLockReason: healthGuard.allowed ? null : (healthGuard.reason ?? null),
        player: basePlayerInfo,
        availability: {
          status: availability.status,
          label: availability.label,
          operationalGuidance: availability.guidance,
          currentRtsPhase: null,
        },
        performanceSummary: perfSummary,
        injuries: [],
        statusHistory: [],
        discomfortIncidents: [],
        valuations: [],
        rtsTracking: { milestones: [], rehabSessions: [] },
        professionalReviews: [],
        accessLogs: [],
      };
    }

    // Consultas detalladas solo para nivel 'full_clinical' (alineadas con esquema real de BD)
    const injuryIds = (injuriesRows || []).map((i: any) => i.id);
    const [
      { data: statusHistoryRows },
      { data: examRows },
      { data: functionalRows },
      { data: medicalTestRows },
      { data: measurementRows },
      { data: rtsMilestoneRows },
      { data: rehabSessionRows },
      { data: treatmentRows },
    ] = await Promise.all([
      injuryIds.length > 0
        ? adminClient
            .from('injury_status_history')
            .select('id, injury_id, from_status, to_status, transition_date, reason')
            .in('injury_id', injuryIds)
            .order('transition_date', { ascending: false })
        : empty(),
      adminClient
        .from('injury_examinations')
        .select('id, injury_id, examination_date, examiner_name, clinical_findings, notes, created_at')
        .eq('player_id', playerId)
        .order('created_at', { ascending: false })
        .limit(30),
      injuryIds.length > 0
        ? adminClient
            .from('injury_functional_assessments')
            .select('id, injury_id, assessment_date, assessment_type, test_name, metric_value, metric_unit, symmetry_percentage, result_interpretation, notes, created_at')
            .in('injury_id', injuryIds)
            .order('created_at', { ascending: false })
            .limit(30)
        : empty(),
      injuryIds.length > 0
        ? adminClient
            .from('injury_medical_tests')
            .select('id, injury_id, test_date, test_type, report_summary, key_findings, created_at')
            .in('injury_id', injuryIds)
            .order('created_at', { ascending: false })
            .limit(30)
        : empty(),
      adminClient
        .from('player_measurements')
        .select('id, date, height, weight, bmi, created_at')
        .eq('player_id', playerId)
        .order('date', { ascending: false })
        .limit(20),
      injuryIds.length > 0
        ? adminClient
            .from('injury_rts_milestones')
            .select('id, injury_id, stage, target_date, achieved_date, status, notes, created_at')
            .in('injury_id', injuryIds)
            .order('created_at', { ascending: false })
        : empty(),
      injuryIds.length > 0
        ? adminClient
            .from('injury_rehabilitation_sessions')
            .select('id, injury_id, session_date, rts_phase, session_type, pain_experienced, exercises_summary, notes')
            .in('injury_id', injuryIds)
            .order('session_date', { ascending: false })
            .limit(30)
        : empty(),
      injuryIds.length > 0
        ? adminClient
            .from('injury_treatments')
            .select('id, injury_id, start_date, treatment_name, treatment_category, professional_name, notes, created_at')
            .in('injury_id', injuryIds)
            .order('created_at', { ascending: false })
            .limit(30)
        : empty(),
    ]);

    const valuations: PlayerClinicalFileResult['valuations'] = [
      ...(functionalRows || []).map((f: any) => {
        const val = f.metric_value ?? f.score ?? f.symmetry_percentage;
        const unit = f.metric_unit ? ` ${f.metric_unit}` : '';
        return {
          id: f.id,
          source: 'functional_assessment' as const,
          date: f.assessment_date || String(f.created_at || '').split('T')[0],
          title: f.test_name || 'Valoración funcional',
          summary:
            [
              val != null ? `Resultado: ${val}${unit}` : null,
              f.result_interpretation,
              f.notes,
            ]
              .filter(Boolean)
              .join(' · ') || 'Sin notas',
          professionalName: null,
        };
      }),
      ...(medicalTestRows || []).map((t: any) => ({
        id: t.id,
        source: 'medical_test' as const,
        date: t.test_date || String(t.created_at || '').split('T')[0],
        title: t.test_type || 'Prueba médica',
        summary: t.report_summary || t.result_summary || t.key_findings || 'Registrada',
        professionalName: null,
      })),
      ...(measurementRows || []).map((m: any) => ({
        id: m.id,
        source: 'measurement' as const,
        date: m.date || String(m.created_at || '').split('T')[0],
        title: 'Valoración antropométrica',
        summary: [
          m.height ? `Talla: ${m.height} cm` : null,
          m.weight ? `Peso: ${m.weight} kg` : null,
          m.bmi ? `IMC: ${m.bmi}` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        professionalName: null,
      })),
    ].sort((a, b) => b.date.localeCompare(a.date));

    const professionalReviews: PlayerClinicalFileResult['professionalReviews'] = [
      ...(examRows || []).map((e: any) => ({
        id: e.id,
        injuryId: e.injury_id || null,
        date: e.examination_date || String(e.created_at || '').split('T')[0],
        category: 'examination' as const,
        summary: e.clinical_findings || e.findings || 'Revisión clínica',
        notes: e.notes || e.clinical_notes || null,
      })),
      ...(treatmentRows || []).map((tr: any) => ({
        id: tr.id,
        injuryId: tr.injury_id || null,
        date: tr.start_date || tr.treatment_date || String(tr.created_at || '').split('T')[0],
        category: 'treatment' as const,
        summary: tr.treatment_name || tr.treatment_type || 'Tratamiento / sesión clínica',
        notes: tr.notes || null,
      })),
    ].sort((a, b) => b.date.localeCompare(a.date));

    return {
      success: true,
      accessLevel: 'full_clinical',
      canWriteClinical: isClinicalStaff && healthGuard.allowed,
      healthCollectionLocked: !healthGuard.allowed,
      healthLockReason: healthGuard.allowed ? null : (healthGuard.reason ?? null),
      player: basePlayerInfo,
      availability: {
        status: availability.status,
        label: availability.label,
        operationalGuidance: availability.guidance,
        currentRtsPhase: activeInj?.rts_phase || null,
      },
      performanceSummary: perfSummary,
      injuries: (injuriesRows || []).map((i: any) => ({
        id: i.id,
        injuryDate: i.injury_date,
        injuryType: i.injury_type || 'Lesión',
        bodyRegion: i.body_region || null,
        bodyStructure: i.body_structure || null,
        laterality: i.laterality || null,
        severity: i.severity || null,
        status: i.status || 'activa',
        rtsPhase: i.rts_phase || null,
        expectedReturnDate: i.expected_return_date || null,
        actualReturnDate: i.actual_return_date || null,
        notes: i.notes || i.diagnosis_notes || null,
      })),
      statusHistory: (statusHistoryRows || []).map((h: any) => ({
        id: h.id,
        injuryId: h.injury_id,
        previousStatus: h.from_status || h.previous_status || null,
        newStatus: h.to_status || h.new_status || null,
        notes: h.reason || h.notes || null,
        createdAt: h.transition_date || h.created_at,
      })),
      discomfortIncidents: (discomfortRows || []).map((d: any) => ({
        id: d.id,
        bodyZone: d.body_zone || d.zone || null,
        intensity: d.intensity ?? null,
        timing: d.timing || null,
        description: d.description || d.notes || null,
        createdAt: d.created_at,
      })),
      valuations,
      rtsTracking: {
        milestones: (rtsMilestoneRows || []).map((ms: any) => ({
          id: ms.id,
          injuryId: ms.injury_id,
          phase: ms.stage || ms.phase || 'Fase RTS',
          title: ms.notes || ms.title || ms.stage || 'Hito de recuperación',
          completed: Boolean(ms.is_completed || ms.status === 'achieved' || ms.status === 'completed' || ms.achieved_date),
          completedAt: ms.achieved_date || ms.completed_at || null,
          notes: ms.notes || null,
        })),
        rehabSessions: (rehabSessionRows || []).map((rs: any) => ({
          id: rs.id,
          injuryId: rs.injury_id,
          sessionDate: rs.session_date,
          focus: rs.exercises_summary || rs.focus || rs.session_type || rs.rts_phase || null,
          painLevel: rs.pain_experienced ?? rs.pain_level ?? null,
          notes: rs.notes || null,
        })),
      },
      professionalReviews,
      accessLogs: await getRecentClinicalAccessLogs({ clubId, playerId, limit: 30, adminClient }),
    };
  } catch (err: any) {
    console.error('[getPlayerClinicalFileCore Error]:', err);
    return emptyError(err?.message || 'Error interno al consultar la ficha clínica.', 500);
  }
}

/**
 * Escrituras clínicas protegidas en servidor:
 * TODAS comprueban en orden estricto:
 * 1) checkHealthDataCollectionAllowed() (bloqueo de emergencia / recogida desactivada -> FAIL CLOSED)
 * 2) Autenticación y authorizePlayerClinicalAccessCore(..., mode: 'write')
 * 3) Registro obligatorio de trazabilidad (permitido o denegado)
 */
async function authorizeClinicalWrite(params: {
  playerId: string;
  action: 'WRITE_DISCOMFORT_INCIDENT' | 'WRITE_CLINICAL_REVIEW' | 'WRITE_RTS_MILESTONE' | 'WRITE_PLAYER_VALUATION';
  deps?: ClinicalActionDeps;
}) {
  const guard = checkHealthDataCollectionAllowed();
  if (!guard.allowed) {
    return { ok: false as const, error: guard.reason };
  }

  if (!isValidUuid(params.playerId)) {
    return { ok: false as const, error: 'Identificador de jugador inválido.' };
  }

  const resolveAuth = params.deps?.getAuthenticatedContext ?? getAuthenticatedContext;
  const { context, error: authErr } = await resolveAuth();
  if (!context || authErr || !context.profile?.club_id) {
    return { ok: false as const, error: authErr || 'No autenticado.' };
  }

  const adminClient = (params.deps?.createAdminClient ?? createAdminClient)();
  const auth = await authorizePlayerClinicalAccessCore({
    adminClient,
    context,
    playerId: params.playerId,
    mode: 'write',
  });

  const actorName = getActorDisplayName(context);
  const actorRole = getUserAllRoles(context).join(',') || 'unknown';

  if (!auth.allowed || auth.accessLevel !== 'full_clinical') {
    await recordClinicalAccessEvent(
      {
        clubId: context.profile.club_id,
        actorId: context.user.id,
        actorName,
        actorRole,
        playerId: params.playerId,
        action: params.action,
        accessLevel: auth.accessLevel,
        allowed: false,
        reason: auth.reason || 'Escritura clínica denegada.',
      },
      adminClient
    );
    return { ok: false as const, error: auth.reason || 'Sin permisos de escritura clínica.' };
  }

  // Verificación de edad en servidor (players.birth_date en BD, nunca dato del cliente):
  // Si HEALTH_ADULTS_ONLY_MODE=true, bloquea menores incluso con representante acreditado y fechas ausentes/inválidas.
  if (isAdultsOnlyHealthModeActive()) {
    const { data: playerAgeRow } = await adminClient
      .from('players')
      .select('id, birth_date')
      .eq('id', params.playerId)
      .eq('club_id', context.profile.club_id)
      .maybeSingle();

    const ageEligibility = evaluateServerHealthAgeEligibility(playerAgeRow?.birth_date);
    if (!ageEligibility.allowed) {
      await recordClinicalAccessEvent(
        {
          clubId: context.profile.club_id,
          actorId: context.user.id,
          actorName,
          actorRole,
          playerId: params.playerId,
          action: params.action,
          accessLevel: 'none',
          allowed: false,
          reason: ageEligibility.reason || `Bloqueado por política de edad (${ageEligibility.code}).`,
        },
        adminClient
      );
      return {
        ok: false as const,
        error: ageEligibility.reason || `Escritura clínica bloqueada (${ageEligibility.code}).`,
      };
    }
  }

  // Verificación individual RGPD v2 (fail-closed):
  // Bypass EXCLUSIVO cuando el sandbox sintético local (127.0.0.1/localhost + NODE_ENV !== 'production') está activo.
  if (!isLocalSyntheticClinicalSandboxActive()) {
    const consentCheck = await verifyPlayerHealthCollectionConsent({
      clubId: context.profile.club_id,
      playerId: params.playerId,
      channel: 'clinical',
      purpose: CLINICAL_HEALTH_CONSENT_PURPOSE,
      seasonId: ACTIVE_SEASON_ID,
      adminClient,
    });

    if (!consentCheck.allowed) {
      await recordClinicalAccessEvent(
        {
          clubId: context.profile.club_id,
          actorId: context.user.id,
          actorName,
          actorRole,
          playerId: params.playerId,
          action: params.action,
          accessLevel: 'none',
          allowed: false,
          reason: consentCheck.reason || `Bloqueado por RGPD v2 (${consentCheck.code}).`,
        },
        adminClient
      );
      return {
        ok: false as const,
        error: consentCheck.reason || `Escritura clínica bloqueada por RGPD v2 (${consentCheck.code}).`,
      };
    }
  }

  await recordClinicalAccessEvent(
    {
      clubId: context.profile.club_id,
      actorId: context.user.id,
      actorName,
      actorRole,
      playerId: params.playerId,
      action: params.action,
      accessLevel: 'full_clinical',
      allowed: true,
    },
    adminClient
  );

  return { ok: true as const, context, adminClient };
}

function normalizeDiscomfortTiming(raw?: string): 'pre_session' | 'in_session' | 'post_session' {
  const s = String(raw || '').toLowerCase();
  if (s.includes('pre')) return 'pre_session';
  if (s.includes('durante') || s.includes('during') || s === 'in_session') return 'in_session';
  return 'post_session';
}

export async function recordClinicalInjuryCore(
  params: {
    playerId: string;
    injuryDate: string;
    injuryType: string;
    rtsPhase?: string;
    expectedReturnDate?: string | null;
    notes?: string;
  },
  deps?: ClinicalActionDeps
): Promise<{ success: boolean; message: string; id?: string }> {
  const auth = await authorizeClinicalWrite({
    playerId: params.playerId,
    action: 'WRITE_CLINICAL_REVIEW',
    deps,
  });
  if (!auth.ok) return { success: false, message: auth.error || 'Escritura clínica no autorizada.' };

  if (!params.injuryType?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(params.injuryDate)) {
    return { success: false, message: 'Tipo de lesión y fecha (YYYY-MM-DD) son obligatorios.' };
  }

  const clubId = auth.context.profile.club_id;
  const { data, error } = await auth.adminClient
    .from('player_injuries')
    .insert({
      club_id: clubId,
      player_id: params.playerId,
      injury_date: params.injuryDate,
      injury_type: params.injuryType.trim(),
      status: 'activa',
      rts_phase: params.rtsPhase?.trim() || 'Fase 1 - Aguda / Control',
      expected_return_date: params.expectedReturnDate || null,
      notes: params.notes?.trim() || null,
      diagnosis_notes: params.notes?.trim() || null,
    })
    .select('id')
    .single();

  if (error || !data) {
    return { success: false, message: error?.message || 'No se pudo registrar la lesión.' };
  }

  await auth.adminClient.from('injury_status_history').insert({
    club_id: clubId,
    injury_id: data.id,
    from_status: null,
    to_status: 'activa',
    transition_date: new Date().toISOString(),
    changed_by: auth.context.user.id,
    reason: `Alta de episodio clínico: ${params.injuryType.trim()}`,
  });

  return { success: true, message: 'Lesión registrada correctamente.', id: data.id };
}

export async function updateInjuryStatusCore(
  params: {
    playerId: string;
    injuryId: string;
    newStatus: 'activa' | 'recuperado';
    rtsPhase?: string;
    reason?: string;
  },
  deps?: ClinicalActionDeps
): Promise<{ success: boolean; message: string }> {
  const auth = await authorizeClinicalWrite({
    playerId: params.playerId,
    action: 'WRITE_RTS_MILESTONE',
    deps,
  });
  if (!auth.ok) return { success: false, message: auth.error || 'Escritura clínica no autorizada.' };

  if (!isValidUuid(params.injuryId)) {
    return { success: false, message: 'Identificador de lesión inválido.' };
  }

  const clubId = auth.context.profile.club_id;
  const { data: existing } = await auth.adminClient
    .from('player_injuries')
    .select('id, status')
    .eq('id', params.injuryId)
    .eq('club_id', clubId)
    .eq('player_id', params.playerId)
    .maybeSingle();

  if (!existing) {
    return { success: false, message: 'Lesión no encontrada para este jugador y club.' };
  }

  const updatePayload: Record<string, any> = {
    status: params.newStatus,
    updated_at: new Date().toISOString(),
  };
  if (params.rtsPhase?.trim()) updatePayload.rts_phase = params.rtsPhase.trim();

  const { error } = await auth.adminClient
    .from('player_injuries')
    .update(updatePayload)
    .eq('id', params.injuryId)
    .eq('club_id', clubId)
    .eq('player_id', params.playerId);

  if (error) {
    return { success: false, message: error.message || 'No se pudo actualizar el estado de la lesión.' };
  }

  await auth.adminClient.from('injury_status_history').insert({
    club_id: clubId,
    injury_id: params.injuryId,
    from_status: existing.status,
    to_status: params.newStatus,
    transition_date: new Date().toISOString(),
    changed_by: auth.context.user.id,
    reason: params.reason?.trim() || `Cambio de estado a ${params.newStatus}`,
  });

  return { success: true, message: `Estado de lesión actualizado a ${params.newStatus}.` };
}

export async function recordRehabSessionCore(
  params: {
    playerId: string;
    injuryId: string;
    sessionDate: string;
    rtsPhase: string;
    exercisesSummary: string;
    painExperienced?: number | null;
    notes?: string;
  },
  deps?: ClinicalActionDeps
): Promise<{ success: boolean; message: string; id?: string }> {
  const auth = await authorizeClinicalWrite({
    playerId: params.playerId,
    action: 'WRITE_RTS_MILESTONE',
    deps,
  });
  if (!auth.ok) return { success: false, message: auth.error || 'Escritura clínica no autorizada.' };

  if (!isValidUuid(params.injuryId) || !params.exercisesSummary?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(params.sessionDate)) {
    return { success: false, message: 'Lesión, fecha y contenido de readaptación son obligatorios.' };
  }

  const { data, error } = await auth.adminClient
    .from('injury_rehabilitation_sessions')
    .insert({
      club_id: auth.context.profile.club_id,
      injury_id: params.injuryId,
      session_date: params.sessionDate,
      rts_phase: params.rtsPhase?.trim() || 'Readaptación en campo',
      specialist_name: getActorDisplayName(auth.context),
      session_type: 'readaptacion',
      pain_experienced: typeof params.painExperienced === 'number' ? Math.round(params.painExperienced) : 0,
      exercises_summary: params.exercisesSummary.trim(),
      notes: params.notes?.trim() || null,
    })
    .select('id')
    .single();

  if (error || !data) {
    return { success: false, message: error?.message || 'No se pudo registrar la sesión de readaptación.' };
  }
  return { success: true, message: 'Sesión de readaptación registrada correctamente.', id: data.id };
}

export async function recordDiscomfortIncidentCore(
  params: {
    playerId: string;
    bodyZone: string;
    intensity: number;
    timing: string;
    description?: string;
    eventId?: string;
  },
  deps?: ClinicalActionDeps
): Promise<{ success: boolean; message: string; id?: string }> {
  const auth = await authorizeClinicalWrite({
    playerId: params.playerId,
    action: 'WRITE_DISCOMFORT_INCIDENT',
    deps,
  });
  if (!auth.ok) return { success: false, message: auth.error || 'Escritura clínica no autorizada.' };

  if (!params.bodyZone?.trim() || params.intensity < 1 || params.intensity > 10) {
    return { success: false, message: 'Zona corporal e intensidad (1-10) son obligatorias.' };
  }

  let resolvedEventId = params.eventId && isValidUuid(params.eventId) ? params.eventId : null;
  if (!resolvedEventId) {
    const { data: latestEv } = await auth.adminClient
      .from('team_events')
      .select('id')
      .eq('season_id', ACTIVE_SEASON_ID)
      .order('date', { ascending: false })
      .limit(1)
      .maybeSingle();
    resolvedEventId = latestEv?.id || null;
  }

  const cleanZone = params.bodyZone.trim();
  const cleanNotes = params.description?.trim() || null;
  const payload: Record<string, any> = {
    club_id: auth.context.profile.club_id,
    player_id: params.playerId,
    zone: cleanZone,
    body_zone: cleanZone,
    intensity: Math.round(params.intensity),
    timing: normalizeDiscomfortTiming(params.timing),
    notes: cleanNotes,
    description: cleanNotes,
    source: 'coach_entry',
    created_by: auth.context.user.id,
  };
  if (resolvedEventId) payload.event_id = resolvedEventId;

  const { data, error } = await auth.adminClient
    .from('player_session_discomfort_incidents')
    .insert(payload)
    .select('id')
    .single();

  if (error || !data) {
    return { success: false, message: error?.message || 'No se pudo registrar la incidencia.' };
  }
  return { success: true, message: 'Incidencia/molestia registrada correctamente.', id: data.id };
}

export async function recordClinicalReviewCore(
  params: {
    playerId: string;
    injuryId?: string | null;
    examinationDate: string;
    findings: string;
    clinicalNotes?: string;
  },
  deps?: ClinicalActionDeps
): Promise<{ success: boolean; message: string; id?: string }> {
  const auth = await authorizeClinicalWrite({
    playerId: params.playerId,
    action: 'WRITE_CLINICAL_REVIEW',
    deps,
  });
  if (!auth.ok) return { success: false, message: auth.error || 'Escritura clínica no autorizada.' };

  if (!params.findings?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(params.examinationDate)) {
    return { success: false, message: 'Fecha (YYYY-MM-DD) y observaciones profesionales son obligatorias.' };
  }

  if (!params.injuryId || !isValidUuid(params.injuryId)) {
    return { success: false, message: 'Selecciona una lesión asociada para registrar la revisión.' };
  }

  const { data, error } = await auth.adminClient
    .from('injury_examinations')
    .insert({
      club_id: auth.context.profile.club_id,
      player_id: params.playerId,
      injury_id: params.injuryId,
      examination_date: params.examinationDate,
      examiner_id: auth.context.user.id,
      examiner_name: getActorDisplayName(auth.context),
      clinical_findings: params.findings.trim(),
      notes: params.clinicalNotes?.trim() || null,
    })
    .select('id')
    .single();

  if (error || !data) {
    return { success: false, message: error?.message || 'No se pudo registrar la revisión profesional.' };
  }
  return { success: true, message: 'Revisión y observación profesional guardadas.', id: data.id };
}

export async function recordRtsMilestoneCore(
  params: {
    playerId: string;
    injuryId: string;
    phase: string;
    title: string;
    completed: boolean;
    notes?: string;
  },
  deps?: ClinicalActionDeps
): Promise<{ success: boolean; message: string; id?: string }> {
  const auth = await authorizeClinicalWrite({
    playerId: params.playerId,
    action: 'WRITE_RTS_MILESTONE',
    deps,
  });
  if (!auth.ok) return { success: false, message: auth.error || 'Escritura clínica no autorizada.' };

  if (!isValidUuid(params.injuryId) || !params.phase?.trim() || !params.title?.trim()) {
    return { success: false, message: 'Lesión, fase RTS y título del hito son obligatorios.' };
  }

  const todayStr = new Date().toISOString().split('T')[0];
  const { data, error } = await auth.adminClient
    .from('injury_rts_milestones')
    .insert({
      club_id: auth.context.profile.club_id,
      injury_id: params.injuryId,
      stage: params.phase.trim(),
      target_date: todayStr,
      achieved_date: params.completed ? todayStr : null,
      status: params.completed ? 'achieved' : 'in_progress',
      cleared_by: params.completed ? getActorDisplayName(auth.context) : null,
      notes: params.notes?.trim() ? `${params.title.trim()} — ${params.notes.trim()}` : params.title.trim(),
    })
    .select('id')
    .single();

  if (error || !data) {
    return { success: false, message: error?.message || 'No se pudo registrar el hito RTS.' };
  }

  await auth.adminClient
    .from('player_injuries')
    .update({ rts_phase: params.phase.trim() })
    .eq('id', params.injuryId)
    .eq('club_id', auth.context.profile.club_id)
    .eq('player_id', params.playerId);

  return { success: true, message: 'Seguimiento de recuperación RTS actualizado.', id: data.id };
}

export async function recordPlayerValuationCore(
  params: {
    playerId: string;
    injuryId?: string | null;
    assessmentDate: string;
    testName: string;
    score?: number | null;
    notes?: string;
  },
  deps?: ClinicalActionDeps
): Promise<{ success: boolean; message: string; id?: string }> {
  const auth = await authorizeClinicalWrite({
    playerId: params.playerId,
    action: 'WRITE_PLAYER_VALUATION',
    deps,
  });
  if (!auth.ok) return { success: false, message: auth.error || 'Escritura clínica no autorizada.' };

  if (!params.testName?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(params.assessmentDate)) {
    return { success: false, message: 'Fecha (YYYY-MM-DD) y nombre de valoración son obligatorios.' };
  }

  if (!params.injuryId || !isValidUuid(params.injuryId)) {
    return { success: false, message: 'Selecciona una lesión asociada para registrar la valoración.' };
  }

  const { data, error } = await auth.adminClient
    .from('injury_functional_assessments')
    .insert({
      club_id: auth.context.profile.club_id,
      injury_id: params.injuryId,
      assessment_date: params.assessmentDate,
      assessment_type: 'functional_return',
      structure_or_joint: 'general',
      test_name: params.testName.trim(),
      metric_value: typeof params.score === 'number' && Number.isFinite(params.score) ? params.score : null,
      metric_unit: '%',
      notes: params.notes?.trim() || null,
    })
    .select('id')
    .single();

  if (error || !data) {
    return { success: false, message: error?.message || 'No se pudo registrar la valoración.' };
  }
  return { success: true, message: 'Valoración clínica registrada correctamente.', id: data.id };
}

export async function updateClinicalInjuryCore(
  params: {
    playerId: string;
    injuryId: string;
    injuryType: string;
    rtsPhase?: string;
    expectedReturnDate?: string | null;
    notes?: string;
  },
  deps?: ClinicalActionDeps
): Promise<{ success: boolean; message: string }> {
  const auth = await authorizeClinicalWrite({
    playerId: params.playerId,
    action: 'WRITE_CLINICAL_REVIEW',
    deps,
  });
  if (!auth.ok) return { success: false, message: auth.error || 'Escritura clínica no autorizada.' };

  if (!isValidUuid(params.injuryId) || !params.injuryType?.trim()) {
    return { success: false, message: 'Identificador de lesión y tipo de lesión son obligatorios.' };
  }

  const cleanNotes = params.notes?.trim() || null;
  const { error } = await auth.adminClient
    .from('player_injuries')
    .update({
      injury_type: params.injuryType.trim(),
      rts_phase: params.rtsPhase?.trim() || null,
      expected_return_date: params.expectedReturnDate || null,
      notes: cleanNotes,
      diagnosis_notes: cleanNotes,
    })
    .eq('id', params.injuryId)
    .eq('club_id', auth.context.profile.club_id)
    .eq('player_id', params.playerId);

  if (error) {
    return { success: false, message: error.message || 'No se pudo actualizar la lesión.' };
  }
  return { success: true, message: 'Lesión actualizada correctamente.' };
}

export async function toggleRtsMilestoneCore(
  params: {
    playerId: string;
    milestoneId: string;
    completed: boolean;
  },
  deps?: ClinicalActionDeps
): Promise<{ success: boolean; message: string }> {
  const auth = await authorizeClinicalWrite({
    playerId: params.playerId,
    action: 'WRITE_RTS_MILESTONE',
    deps,
  });
  if (!auth.ok) return { success: false, message: auth.error || 'Escritura clínica no autorizada.' };

  if (!isValidUuid(params.milestoneId)) {
    return { success: false, message: 'Identificador de hito RTS inválido.' };
  }

  const todayStr = new Date().toISOString().split('T')[0];
  const { error } = await auth.adminClient
    .from('injury_rts_milestones')
    .update({
      status: params.completed ? 'achieved' : 'in_progress',
      achieved_date: params.completed ? todayStr : null,
      cleared_by: params.completed ? getActorDisplayName(auth.context) : null,
    })
    .eq('id', params.milestoneId)
    .eq('club_id', auth.context.profile.club_id);

  if (error) {
    return { success: false, message: error.message || 'No se pudo actualizar el hito RTS.' };
  }
  return {
    success: true,
    message: params.completed ? 'Hito RTS marcado como completado.' : 'Hito RTS reabierto como pendiente.',
  };
}

export async function recordInjuryTreatmentCore(
  params: {
    playerId: string;
    injuryId: string;
    startDate: string;
    treatmentName: string;
    treatmentCategory?: string;
    notes?: string;
  },
  deps?: ClinicalActionDeps
): Promise<{ success: boolean; message: string; id?: string }> {
  const auth = await authorizeClinicalWrite({
    playerId: params.playerId,
    action: 'WRITE_CLINICAL_REVIEW',
    deps,
  });
  if (!auth.ok) return { success: false, message: auth.error || 'Escritura clínica no autorizada.' };

  if (!isValidUuid(params.injuryId) || !params.treatmentName?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(params.startDate)) {
    return { success: false, message: 'Lesión, fecha (YYYY-MM-DD) y nombre del tratamiento son obligatorios.' };
  }

  const { data, error } = await auth.adminClient
    .from('injury_treatments')
    .insert({
      club_id: auth.context.profile.club_id,
      injury_id: params.injuryId,
      start_date: params.startDate,
      treatment_name: params.treatmentName.trim(),
      treatment_category: params.treatmentCategory?.trim() || 'fisioterapia',
      professional_name: getActorDisplayName(auth.context),
      notes: params.notes?.trim() || null,
      status: 'activo',
    })
    .select('id')
    .single();

  if (error || !data) {
    return { success: false, message: error?.message || 'No se pudo registrar el tratamiento.' };
  }
  return { success: true, message: 'Tratamiento registrado correctamente.', id: data.id };
}

export async function updateInjuryTreatmentCore(
  params: {
    playerId: string;
    treatmentId: string;
    treatmentName: string;
    notes?: string;
    status?: 'activo' | 'completado';
  },
  deps?: ClinicalActionDeps
): Promise<{ success: boolean; message: string }> {
  const auth = await authorizeClinicalWrite({
    playerId: params.playerId,
    action: 'WRITE_CLINICAL_REVIEW',
    deps,
  });
  if (!auth.ok) return { success: false, message: auth.error || 'Escritura clínica no autorizada.' };

  if (!isValidUuid(params.treatmentId) || !params.treatmentName?.trim()) {
    return { success: false, message: 'Identificador y nombre del tratamiento son obligatorios.' };
  }

  const { error } = await auth.adminClient
    .from('injury_treatments')
    .update({
      treatment_name: params.treatmentName.trim(),
      notes: params.notes?.trim() || null,
      status: params.status || 'activo',
    })
    .eq('id', params.treatmentId)
    .eq('club_id', auth.context.profile.club_id);

  if (error) {
    return { success: false, message: error.message || 'No se pudo actualizar el tratamiento.' };
  }
  return { success: true, message: 'Tratamiento actualizado correctamente.' };
}
