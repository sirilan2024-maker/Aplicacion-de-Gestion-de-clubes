import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient as createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthenticatedContext, type AuthenticatedContext } from '@/lib/auth-helpers';
import {
  getPerformanceTrackingTeamIds,
  setPerformanceTrackingTeamIds,
  ACTIVE_SEASON_ID,
  CLOSED_SEASON_ID,
} from '@/lib/performance/team-tracking-config';
import {
  computeAuthorizedTeamSquadWorkloads,
  isConfirmedAttendanceStatus,
  resolveOfficialMatchMinutes,
  type RawTrainingEventSource,
  type RawTrainingAttendanceSource,
} from '@/lib/performance/minutes-service';
import { getSpainDateString } from '@/lib/performance/wellness-service';
import { normalizeCanonicalPosition } from '@/lib/performance/canonical-positions';
import {
  PHYSICAL_TEST_BATTERIES,
  type PhysicalTestCategory,
  type PlayerPhysicalTestRecord,
  type PlayerPhysicalEvolutionSummary,
} from '@/lib/performance/physical-tests-config';
import {
  type PlannedSessionType,
  type PlannedSessionItem,
  type SessionPlanningOverview,
} from '@/lib/performance/planning-types';
import {
  type AutomationCandidate,
  type AutomationRunSummary,
  hasPlayerRgpdConsent,
  evaluateAutomationCandidate,
} from '@/lib/performance/automation-service';
import {
  type CanonicalPosition,
  type GlobalPlayerPerformanceCard,
  type TrainingReminderStatusItem,
  type GlobalPerformanceOverviewResult,
  type PlayerWellnessRecord,
  type PlayerDiscomfortIncident,
  type PlayerTrainingHistoryEntry,
  type CategoryEvolutionSummary,
  type WeeklyReportSummary,
  NON_COLLECTED_METRICS,
} from '@/lib/performance/performance-types';
import {
  getClubAcwrConfig,
  saveClubAcwrConfig,
  type AcwrThresholdConfig,
  type AcwrAuditEntry,
  DEFAULT_ACWR_THRESHOLDS,
  classifyAcwr,
} from '@/lib/performance/acwr-config';
import {
  getClubSessionLoadConfig,
  saveClubSessionLoadConfig,
  type SessionLoadConfig,
  type SessionLoadAuditEntry,
  DEFAULT_SESSION_LOAD_CONFIG,
} from '@/lib/performance/session-load-config';
import {
  getClubTeamHealthCollectionConfigs,
  saveClubTeamHealthCollectionConfig,
  isGlobalHealthCollectionEmergencyStopped,
  type TeamHealthCollectionConfigItem,
  type TeamHealthCollectionAuditEntry,
} from '@/lib/performance/team-health-config';
import {
  verifyBatchPlayersHealthCollectionConsent,
} from '@/lib/performance/health-consent-guard';
import {
  getDemoSeniorPerformanceData,
  DEMO_TEAM_ID,
} from '@/lib/performance/demo-senior-data';
import {
  assertPerformanceServerOnly,
  authorizePerformanceActor,
  getCoachAssignedTeamIds,
  isValidUuid,
  PERFORMANCE_ADMIN_STAFF_ROLES,
  PERFORMANCE_CONFIG_ROLES,
  PERFORMANCE_OPERATIONAL_WRITE_ROLES,
  PERFORMANCE_READ_ROLES,
  verifyEventOwnership,
  verifyPlayerOwnership,
  verifyTeamOwnership,
} from '@/lib/performance/performance-auth';
import { getCoachPermittedClinicalPlayerIds } from '@/lib/performance/clinical-coach-permissions';

export interface PerformanceActionDeps {
  getAuthenticatedContext?: () => Promise<{
    context: AuthenticatedContext | null;
    error?: string;
    statusCode?: number;
  }>;
  createAdminClient?: () => any;
  createServerClient?: () => Promise<any>;
  evaluateReminderEligibility?: typeof import('@/lib/performance/reminders-service').evaluateReminderEligibility;
  scheduleSessionQStashReminders?: typeof import('@/lib/performance/qstash-service').scheduleSessionQStashReminders;
  cancelSessionQStashReminders?: typeof import('@/lib/performance/qstash-service').cancelSessionQStashReminders;
}

function getSpainOffsetForDate(dateStr: string): string {
  try {
    const probe = new Date(`${dateStr}T12:00:00Z`);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Europe/Madrid',
      timeZoneName: 'shortOffset',
    }).formatToParts(probe);
    const tzName = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT+1';
    const match = /^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(tzName);
    if (match) {
      const sign = match[1];
      const hh = match[2].padStart(2, '0');
      const mm = (match[3] || '00').padStart(2, '0');
      return `${sign}${hh}:${mm}`;
    }
  } catch {
    // fallback estacional
  }
  const month = Number(dateStr.split('-')[1] || 1);
  return month >= 4 && month <= 10 ? '+02:00' : '+01:00';
}

function toSpainTimestamptz(dateStr: string, timeStr: string): string {
  const clean = (timeStr || '18:00').trim();
  if (clean.includes('T')) return clean;
  const hhmm = /^\d{2}:\d{2}/.test(clean) ? clean.slice(0, 5) : '18:00';
  return `${dateStr}T${hhmm}:00${getSpainOffsetForDate(dateStr)}`;
}

function extractSpainHHMM(rawTime: string | null | undefined, fallback: string): string {
  if (!rawTime) return fallback;
  const trimmed = String(rawTime).trim();
  if (/^\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) return trimmed.slice(0, 5);
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    try {
      return new Intl.DateTimeFormat('es-ES', {
        timeZone: 'Europe/Madrid',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(parsed);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function resolveAuthorRoleLabel(allRoles: string[]): string {
  if (allRoles.includes('preparador_fisico')) return 'Preparador Físico';
  if (allRoles.includes('coordinador') || allRoles.includes('coordinador_general')) {
    return 'Coordinador Deportivo';
  }
  if (allRoles.includes('director_deportivo') || allRoles.includes('director')) {
    return 'Director Deportivo';
  }
  if (allRoles.includes('metodologo') || allRoles.includes('metodologia')) {
    return 'Metodólogo';
  }
  return 'Administrador';
}

function emptyAutomationSummary(): AutomationRunSummary {
  return {
    runTimestamp: new Date().toISOString(),
    isDryRun: true,
    totalEvaluated: 0,
    eligibleCount: 0,
    skippedCompleted: 0,
    skippedNoConsent: 0,
    skippedOutsideWindow: 0,
    skippedAlreadySent: 0,
    skippedMissingSchedule: 0,
    skippedNoRecipient: 0,
    sentInAppCount: 0,
    sentEmailCount: 0,
    sentPushCount: 0,
    failedCount: 0,
    candidates: [],
  };
}

/**
 * Normaliza y calcula el Índice de Bienestar (Hooper) en escala 5 a 25.
 * - Sueño y Ánimo: higher_is_better (1 peor -> 5 óptimo)
 * - Fatiga, Dolor muscular y Estrés: higher_is_worse (1 óptimo/fresco -> 5 peor). Invertidos como (6 - valor)
 */
function computeNormalizedWellnessScore(
  sleep?: number | null,
  fatigue?: number | null,
  soreness?: number | null,
  stress?: number | null,
  mood?: number | null
): number | null {
  if (sleep == null && fatigue == null && soreness == null && stress == null && mood == null) {
    return null;
  }
  const s = sleep ?? 3;
  const f = fatigue ?? 3;
  const sor = soreness ?? 3;
  const str = stress ?? 3;
  const m = mood ?? 3;
  const normFatigue = 6 - f;
  const normSoreness = 6 - sor;
  const normStress = 6 - str;
  return s + normFatigue + normSoreness + normStress + m;
}

/**
 * Redacta en servidor todos los datos individuales sensibles de bienestar (Hooper), RPE, cargas individuales
 * y detalles clínicos cuando la respuesta se dirige a un entrenador o delegado (`!actor.isAdminOrStaff`).
 * Preserva los KPIs agregados del equipo y el estado semafórico (`availabilityStatus`) de cada futbolista.
 */
function sanitizePlayerCardForCoachRole(card: GlobalPlayerPerformanceCard): GlobalPlayerPerformanceCard {
  const semaphoreReasonMap: Record<GlobalPlayerPerformanceCard['availabilityStatus'], string> = {
    apto: 'Semáforo verde: disponible para entrenamiento y competición.',
    seguimiento: 'Semáforo ámbar (seguimiento): vigilar carga general durante la sesión.',
    precaucion: 'Semáforo ámbar (precaución): recomendada dosificación de carga o minutos.',
    no_disponible: 'Semáforo rojo: no disponible según indicación del área médica o de rendimiento.',
  };

  const semaphoreRecommendationMap: Record<GlobalPlayerPerformanceCard['availabilityStatus'], string> = {
    apto: 'Participación normal.',
    seguimiento: 'Controlar volumen de participación.',
    precaucion: 'Dosificar minutos según indicación del preparador físico.',
    no_disponible: 'Seguir pauta del cuerpo médico / preparador físico.',
  };

  return {
    ...card,
    hooperScore: null,
    sleepQuality: null,
    fatigue: null,
    soreness: null,
    stress: null,
    mood: null,
    wellnessDate: null,
    hasDiscomfort: false,
    discomfortZone: null,
    discomfortIntensity: null,
    discomfortNotes: null,
    isDiscomfortRedacted: true,
    acuteLoad: 0,
    chronicLoad: 0,
    acwr: null,
    latestRpe: null,
    availabilityReason: semaphoreReasonMap[card.availabilityStatus] || 'Estado semafórico de disponibilidad.',
    recommendation: semaphoreRecommendationMap[card.availabilityStatus] || 'Seguir pauta técnica.',
    wellnessHistory: [],
    discomfortHistory: [],
    trainingHistory: (card.trainingHistory || []).map((th) => ({
      ...th,
      rpe: null,
      load: null,
    })),
  };
}

const ANTHROPOMETRY_TEST_KEYS = new Set([
  'anthropometry_height',
  'anthropometry_weight',
  'anthropometry_bmi',
]);

export function sanitizeOverviewForCoachRole(
  result: GlobalPerformanceOverviewResult,
  permittedClinicalPlayerIds?: Set<string>
): GlobalPerformanceOverviewResult {
  const sanitizedPlayers = (result.players || []).map(sanitizePlayerCardForCoachRole);
  const sanitizedAttention = (result.playersNeedingAttention || []).map(sanitizePlayerCardForCoachRole);

  const sanitizeReport = (rep: WeeklyReportSummary): WeeklyReportSummary => ({
    ...rep,
    topLoadedPlayers: [],
    attentionPlayersList: (rep.attentionPlayersList || []).map((item) => ({
      ...item,
      reason:
        item.status === 'no_disponible'
          ? 'Semáforo rojo: no disponible.'
          : item.status === 'precaucion'
          ? 'Semáforo ámbar: precaución de carga.'
          : 'Semáforo ámbar: seguimiento.',
    })),
  });

  const sanitizedTodayTrainings: TrainingReminderStatusItem[] = (result.todayTrainings || []).map((t) => ({
    ...t,
    players: (t.players || []).map((p) => ({
      ...p,
      hooperScore: null,
      rpeValue: null,
      trainingLoad: null,
    })),
  }));

  const sanitizedPhysicalEvolutionList: PlayerPhysicalEvolutionSummary[] = (
    result.physicalEvolutionList || []
  ).map((item) => {
    if (permittedClinicalPlayerIds?.has(item.playerId)) {
      return item;
    }
    const filteredLatestTests: PlayerPhysicalEvolutionSummary['latestTests'] = {};
    for (const [key, val] of Object.entries(item.latestTests || {})) {
      if (!ANTHROPOMETRY_TEST_KEYS.has(key)) {
        filteredLatestTests[key] = val;
      }
    }
    return {
      ...item,
      latestTests: filteredLatestTests,
      testsCount: Object.keys(filteredLatestTests).length,
    };
  });

  return {
    ...result,
    canViewMedicalDetails: false,
    players: sanitizedPlayers,
    playersNeedingAttention: sanitizedAttention,
    weeklyReport: sanitizeReport(result.weeklyReport),
    monthlyReport: sanitizeReport(result.monthlyReport),
    todayTrainings: sanitizedTodayTrainings,
    physicalEvolutionList: sanitizedPhysicalEvolutionList,
    automationSummary: result.automationSummary
      ? {
          ...result.automationSummary,
          candidates: [],
        }
      : undefined,
  };
}

function getFallbackOverviewResult(errorMsg: string): GlobalPerformanceOverviewResult {
  const emptyReport: WeeklyReportSummary = {
    periodType: 'semanal',
    periodLabel: 'Semana Actual',
    startDate: getSpainDateString(),
    endDate: getSpainDateString(),
    totalSquadHealthPct: 100,
    totalSessionsConducted: 0,
    avgClubRpe: 0,
    avgClubHooper: 0,
    topLoadedPlayers: [],
    attentionPlayersList: [],
    categoryBreakdown: [],
  };
  return {
    success: false,
    error: errorMsg,
    isPreparadorFisico: false,
    canViewMedicalDetails: false,
    clubName: 'Sporting Saladar',
    referenceDate: getSpainDateString(),
    allTeams: [],
    enabledTeamIds: [],
    kpis: {
      avgHooper: 0,
      avgSleep: 0,
      avgFatigue: 0,
      avgSoreness: 0,
      avgStress: 0,
      avgMood: 0,
      activeDiscomfortsCount: 0,
      avgAcwr: null,
      totalPlayersTracked: 0,
      fullyFitCount: 0,
      monitoringCount: 0,
      cautionCount: 0,
      unavailableCount: 0,
    },
    players: [],
    playersNeedingAttention: [],
    categoriesEvolution: [],
    weeklyReport: emptyReport,
    monthlyReport: { ...emptyReport, periodType: 'mensual', periodLabel: 'Mes Actual' },
    todayTrainings: [],
    nonCollectedMetrics: NON_COLLECTED_METRICS,
  };
}

export async function getGlobalPerformanceOverviewCore(
  params?: {
    date?: string;
    teamId?: string;
    positionFilter?: string;
  },
  deps?: PerformanceActionDeps
): Promise<GlobalPerformanceOverviewResult> {
  try {
    assertPerformanceServerOnly('getGlobalPerformanceOverviewCore');
    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authErr } = await resolveAuth();
    const authz = authorizePerformanceActor(context, authErr, PERFORMANCE_READ_ROLES);
    if (!authz.ok) {
      return getFallbackOverviewResult(authz.error);
    }

    const { actor } = authz;
    const clubId = actor.clubId;
    const adminClient = (deps?.createAdminClient ?? createAdminClient)();

    const isPreparadorFisico = actor.allRoles.includes('preparador_fisico');
    const healthCollectionBlocked = isGlobalHealthCollectionEmergencyStopped();
    const canViewMedicalDetails = actor.isAdminOrStaff && !healthCollectionBlocked;
    // Minimización de datos Art. 5.1.c y Art. 9 RGPD:
    // Los entrenadores/delegados (!actor.isAdminOrStaff) SOLO reciben información agregada y estado semafórico;
    // NUNCA reciben puntuaciones individuales de sueño, fatiga, dolor, estrés, ánimo, RPE individual, cargas individuales ni notas libres.
    const canViewIndividualPerformanceAndHealth = actor.isAdminOrStaff;
    const referenceDate =
      params?.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : getSpainDateString();

    // 0. Entorno de Demostración del Senior (solo usuarios autorizados con club válido)
    if (params?.teamId === 'demo-senior' || params?.teamId === DEMO_TEAM_ID) {
      const [{ config: demoAcwrConfig }, { config: demoSessionLoadConfig }] = await Promise.all([
        getClubAcwrConfig(clubId, ACTIVE_SEASON_ID, adminClient),
        getClubSessionLoadConfig(clubId, undefined, ACTIVE_SEASON_ID, adminClient),
      ]);
      const demoResult = getDemoSeniorPerformanceData(referenceDate, demoAcwrConfig, demoSessionLoadConfig);
      return canViewIndividualPerformanceAndHealth
        ? demoResult
        : sanitizeOverviewForCoachRole(demoResult);
    }

    // 1. Obtener equipos del club en temporada activa 26/27 ANTES de leer config por equipo o datos deportivos
    const { data: rawTeams } = await adminClient
      .from('teams')
      .select('id, name, category, season_id, coach_id, club_id')
      .eq('club_id', clubId)
      .eq('season_id', ACTIVE_SEASON_ID)
      .neq('season_id', CLOSED_SEASON_ID)
      .order('name');

    const clubActiveTeams = (rawTeams || []).filter(
      (t: any) => t.club_id === clubId && t.season_id === ACTIVE_SEASON_ID && t.season_id !== CLOSED_SEASON_ID
    );
    const clubActiveTeamIdsSet = new Set<string>(clubActiveTeams.map((t: any) => t.id));

    let accessibleTeams = clubActiveTeams;
    if (!actor.isAdminOrStaff) {
      const assignedTeamIds = await getCoachAssignedTeamIds(adminClient, actor.userId, clubId);
      accessibleTeams = clubActiveTeams.filter(
        (t: any) => assignedTeamIds.has(t.id) || t.coach_id === actor.userId
      );
    }

    const accessibleTeamIdsSet = new Set<string>(accessibleTeams.map((t: any) => t.id));

    // SEC-04: Validar teamId solicitado contra equipos accesibles del club y temporada activa
    const requestedSpecificTeam = Boolean(params?.teamId && params.teamId !== 'all');
    if (requestedSpecificTeam) {
      const reqTeamId = params!.teamId!;
      if (!isValidUuid(reqTeamId) || !accessibleTeamIdsSet.has(reqTeamId)) {
        return getFallbackOverviewResult(
          'No tienes acceso al equipo solicitado o no pertenece a la temporada activa 26/27.'
        );
      }
    }

    // Consultar umbrales ACWR y referencias de carga por sesión (UA) tras validar ámbito de equipo
    const [{ config: acwrConfig }, { config: sessionLoadConfig }] = await Promise.all([
      getClubAcwrConfig(clubId, ACTIVE_SEASON_ID, adminClient),
      getClubSessionLoadConfig(
        clubId,
        requestedSpecificTeam ? params!.teamId : undefined,
        ACTIVE_SEASON_ID,
        adminClient
      ),
    ]);

    // 2. Obtener lista de equipos activados para rendimiento (filtrada a equipos activos del club)
    const rawConfiguredEnabledTeamIds = await getPerformanceTrackingTeamIds(clubId, adminClient);
    const configuredEnabledTeamIds = rawConfiguredEnabledTeamIds.filter((id) =>
      clubActiveTeamIdsSet.has(id)
    );
    const enabledSet = new Set(configuredEnabledTeamIds);

    const teamListWithStatus = accessibleTeams.map((t: any) => ({
      id: t.id,
      name: t.name,
      category: t.category || 'Competición',
      playerCount: 0,
      isEnabledForTracking: enabledSet.has(t.id),
    }));

    // Determinar equipos objetivo dentro del conjunto autorizado
    const targetTeamIds: string[] = requestedSpecificTeam
      ? [params!.teamId!]
      : accessibleTeams.filter((t: any) => enabledSet.has(t.id)).map((t: any) => t.id);

    if (targetTeamIds.length === 0) {
      const emptyReport: WeeklyReportSummary = {
        periodType: 'semanal',
        periodLabel: 'Semana Actual',
        startDate: referenceDate,
        endDate: referenceDate,
        totalSquadHealthPct: 100,
        totalSessionsConducted: 0,
        avgClubRpe: 0,
        avgClubHooper: 0,
        topLoadedPlayers: [],
        attentionPlayersList: [],
        categoryBreakdown: [],
      };
      return {
        success: true,
        isPreparadorFisico,
        canViewMedicalDetails,
        healthModuleDisabled: healthCollectionBlocked,
        clubName: 'Sporting Saladar',
        referenceDate,
        allTeams: teamListWithStatus,
        enabledTeamIds: configuredEnabledTeamIds,
        kpis: {
          avgHooper: 0,
          avgSleep: 0,
          avgFatigue: 0,
          avgSoreness: 0,
          avgStress: 0,
          avgMood: 0,
          activeDiscomfortsCount: 0,
          avgAcwr: null,
          totalPlayersTracked: 0,
          fullyFitCount: 0,
          monitoringCount: 0,
          cautionCount: 0,
          unavailableCount: 0,
        },
        players: [],
        playersNeedingAttention: [],
        categoriesEvolution: [],
        weeklyReport: emptyReport,
        monthlyReport: { ...emptyReport, periodType: 'mensual', periodLabel: 'Mes Actual' },
        todayTrainings: [],
        nonCollectedMetrics: NON_COLLECTED_METRICS,
        acwrConfig,
        sessionLoadConfig,
      };
    }

    // 3A. Fase A: Resolver plantilla del club/equipos y eventos activos de 26/27 + perfiles del club
    const [{ data: historyRows }, { data: directPlayers }, { data: trainingEvents }, { data: clubProfileRows }] =
      await Promise.all([
        adminClient
          .from('player_season_history')
          .select(
            'player_id, team_id, club_id, status, players(id, club_id, first_name, last_name, dorsal, avatar_url, posicion_principal, posicion_secundaria, posicion, technical_rating, accumulated_minutes, consent_rgpd_at, gdpr_consent, privacy_policy_accepted, tutor_id, user_auth_id, email, parent1_email)'
          )
          .eq('club_id', clubId)
          .in('team_id', targetTeamIds)
          .eq('season_id', ACTIVE_SEASON_ID)
          .neq('season_id', CLOSED_SEASON_ID)
          .neq('status', 'inactive')
          .neq('status', 'baja'),
        adminClient
          .from('players')
          .select(
            'id, club_id, first_name, last_name, dorsal, avatar_url, posicion_principal, posicion_secundaria, posicion, team_id, technical_rating, accumulated_minutes, consent_rgpd_at, gdpr_consent, privacy_policy_accepted, tutor_id, user_auth_id, email, parent1_email'
          )
          .eq('club_id', clubId)
          .in('team_id', targetTeamIds)
          .neq('status', 'inactive'),
        adminClient
          .from('team_events')
          .select('id, team_id, season_id, date, start_time, end_time, event_type, title, duration, notes, location, teams(name, club_id)')
          .in('team_id', targetTeamIds)
          .eq('season_id', ACTIVE_SEASON_ID)
          .neq('season_id', CLOSED_SEASON_ID),
        adminClient.from('profiles').select('id').eq('club_id', clubId),
      ]);

    // Consolidar futbolistas únicos verificando estrictamente club_id === clubId
    const playerMap = new Map<string, { player: any; teamId: string }>();

    for (const h of historyRows || []) {
      const pl = (h as any).players;
      if (!pl || !pl.id || pl.club_id !== clubId) continue;
      if (!accessibleTeamIdsSet.has(h.team_id)) continue;
      const rawPos = pl.posicion || pl.posicion_principal || '';
      if (
        rawPos.toLowerCase().includes('entrenador') ||
        rawPos.toLowerCase().includes('delegado') ||
        rawPos.toLowerCase().includes('técnico')
      ) {
        continue;
      }
      playerMap.set(pl.id, { player: pl, teamId: h.team_id });
    }

    for (const p of directPlayers || []) {
      if (!p || !p.id || p.club_id !== clubId || playerMap.has(p.id)) continue;
      if (!accessibleTeamIdsSet.has(p.team_id)) continue;
      const rawPos = p.posicion || p.posicion_principal || '';
      if (
        rawPos.toLowerCase().includes('entrenador') ||
        rawPos.toLowerCase().includes('delegado') ||
        rawPos.toLowerCase().includes('técnico')
      ) {
        continue;
      }
      playerMap.set(p.id, { player: p, teamId: p.team_id });
    }

    for (const t of teamListWithStatus) {
      t.playerCount = Array.from(playerMap.values()).filter((item) => item.teamId === t.id).length;
    }

    const targetPlayerIds = Array.from(playerMap.keys());
    const verifiedTrainingEvents = (trainingEvents || []).filter(
      (ev: any) =>
        ev &&
        accessibleTeamIdsSet.has(ev.team_id) &&
        ev.season_id === ACTIVE_SEASON_ID &&
        ev.season_id !== CLOSED_SEASON_ID
    );
    const clubEventIds = verifiedTrainingEvents.map((ev: any) => ev.id);

    const clubRecipientUserIdsSet = new Set<string>();
    for (const prof of clubProfileRows || []) {
      if (isValidUuid(prof?.id)) clubRecipientUserIdsSet.add(prof.id);
    }
    for (const { player } of playerMap.values()) {
      if (isValidUuid(player.user_auth_id)) clubRecipientUserIdsSet.add(player.user_auth_id);
      if (isValidUuid(player.tutor_id)) clubRecipientUserIdsSet.add(player.tutor_id);
    }
    const clubRecipientUserIds = Array.from(clubRecipientUserIdsSet);

    const emptyData = <T,>() => Promise.resolve({ data: [] as T[] });

    // 3B. Fase B: Todas las consultas secundarias estrictamente filtradas por clubId, targetPlayerIds, clubEventIds o clubRecipientUserIds
    // Separación estricta de salud/clínico: cuando el módulo de salud está bloqueado (HEALTH_DATA_EMERGENCY_STOP=true o
    // ENABLE_HEALTH_DATA_COLLECTION=false), NO se consultan tablas clínicas (wellness, molestias, lesiones, RPE feedback ni antropometría).
    const allowedSessionMetricNames = healthCollectionBlocked
      ? ['Minutos de Sesión']
      : ['RPE', 'Minutos de Sesión'];

    const [
      { data: recentWellnessRows },
      { data: activeIncidents },
      { data: matchConvocatorias },
      { data: rawMetricsData },
      { data: clinicalInjuries },
      { data: rawAttendanceRows },
      { data: rawSessionFeedbackRows },
      { data: rawMeasurements },
      { data: rawAllPlayerMetrics },
      { data: rawRecentDeliveries },
    ] = await Promise.all([
      !healthCollectionBlocked && targetPlayerIds.length > 0
        ? adminClient
            .from('player_daily_wellness')
            .select('*')
            .eq('club_id', clubId)
            .in('player_id', targetPlayerIds)
            .order('date', { ascending: false })
        : emptyData<any>(),
      !healthCollectionBlocked && targetPlayerIds.length > 0
        ? adminClient
            .from('player_session_discomfort_incidents')
            .select('player_id, timing, body_zone, intensity, description, created_at')
            .eq('club_id', clubId)
            .in('player_id', targetPlayerIds)
            .order('created_at', { ascending: false })
        : emptyData<any>(),
      targetPlayerIds.length > 0
        ? adminClient
            .from('convocatorias')
            .select(
              'player_id, partido_id, minutos_jugados, minutes_played, titular, estado_asistencia, goles, goals, asistencias, assists, tarjetas_amarillas, yellow_cards, tarjetas_rojas, red_cards, partido:partidos!inner(id, club_id, equipo_id, estado)'
            )
            .in('player_id', targetPlayerIds)
            .eq('partido.club_id', clubId)
            .in('partido.equipo_id', targetTeamIds)
        : emptyData<any>(),
      targetPlayerIds.length > 0 && clubEventIds.length > 0
        ? adminClient
            .from('player_training_metrics')
            .select('event_id, player_id, value_number, club_metrics(name)')
            .in('player_id', targetPlayerIds)
            .in('event_id', clubEventIds)
            .in('club_metrics.name', allowedSessionMetricNames)
        : emptyData<any>(),
      !healthCollectionBlocked && targetPlayerIds.length > 0
        ? adminClient
            .from('player_injuries')
            .select(
              'id, player_id, injury_date, injury_type, notes, expected_return_date, actual_return_date, status, severity, body_region, body_structure, created_at'
            )
            .eq('club_id', clubId)
            .in('player_id', targetPlayerIds)
            .order('injury_date', { ascending: false })
        : emptyData<any>(),
      targetPlayerIds.length > 0 && clubEventIds.length > 0
        ? adminClient
            .from('attendance')
            .select('id, event_id, player_id, status')
            .in('event_id', clubEventIds)
            .in('player_id', targetPlayerIds)
        : emptyData<any>(),
      !healthCollectionBlocked && targetPlayerIds.length > 0 && clubEventIds.length > 0
        ? adminClient
            .from('player_session_feedback')
            .select('id, event_id, player_id, rpe, minutes_played, comments, created_at')
            .eq('club_id', clubId)
            .in('event_id', clubEventIds)
            .in('player_id', targetPlayerIds)
        : emptyData<any>(),
      !healthCollectionBlocked && targetPlayerIds.length > 0
        ? adminClient
            .from('player_measurements')
            .select('id, player_id, date, weight, height, bmi, created_at')
            .in('player_id', targetPlayerIds)
            .order('date', { ascending: false })
        : emptyData<any>(),
      targetPlayerIds.length > 0
        ? adminClient
            .from('player_training_metrics')
            .select('id, event_id, player_id, value_number, value_text, created_at, club_metrics(name, unit, category)')
            .in('player_id', targetPlayerIds)
            .order('created_at', { ascending: false })
            .limit(300)
        : emptyData<any>(),
      !healthCollectionBlocked && clubRecipientUserIds.length > 0
        ? adminClient
            .from('notification_deliveries')
            .select('id, user_id, idempotency_key, channel, status, provider, attempts, last_error, sent_at, created_at')
            .in('user_id', clubRecipientUserIds)
            .order('created_at', { ascending: false })
            .limit(200)
        : emptyData<any>(),
    ]);

    const teamNamesMap = new Map<string, string>(accessibleTeams.map((t: any) => [t.id, t.name]));
    const teamCategoriesMap = new Map<string, string>(
      accessibleTeams.map((t: any) => [t.id, t.category || 'Competición'])
    );

    // Indexar bienestar por jugador
    const wellnessByPlayerLatest = new Map<string, any>();
    const wellnessByPlayerRefDate = new Map<string, any>();
    for (const w of recentWellnessRows || []) {
      if (!w.player_id || !playerMap.has(w.player_id)) continue;
      if (!wellnessByPlayerLatest.has(w.player_id)) {
        wellnessByPlayerLatest.set(w.player_id, w);
      }
      if (w.date === referenceDate && !wellnessByPlayerRefDate.has(w.player_id)) {
        wellnessByPlayerRefDate.set(w.player_id, w);
      }
    }

    const latestIncidentByPlayer = new Map<string, any>();
    for (const inc of activeIncidents || []) {
      if (!inc.player_id || !playerMap.has(inc.player_id)) continue;
      if (!latestIncidentByPlayer.has(inc.player_id)) {
        latestIncidentByPlayer.set(inc.player_id, inc);
      }
    }

    const activeClinicalInjuriesByPlayer = new Map<string, any>();
    for (const inj of clinicalInjuries || []) {
      if (!inj.player_id || !playerMap.has(inj.player_id)) continue;
      if (inj.status === 'activa' && !activeClinicalInjuriesByPlayer.has(inj.player_id)) {
        activeClinicalInjuriesByPlayer.set(inj.player_id, inj);
      }
    }

    const matchMinutesByPlayer = new Map<
      string,
      {
        minutes: number;
        starts: number;
        substitutes: number;
        matches: number;
        goals: number;
        assists: number;
        yellowCards: number;
        redCards: number;
      }
    >();
    for (const conv of matchConvocatorias || []) {
      if (!conv.player_id || !playerMap.has(conv.player_id)) continue;
      const pId = conv.player_id;
      const mStats = matchMinutesByPlayer.get(pId) || {
        minutes: 0,
        starts: 0,
        substitutes: 0,
        matches: 0,
        goals: 0,
        assists: 0,
        yellowCards: 0,
        redCards: 0,
      };
      const partidoObj = (conv as any).partido;
      const resolved = resolveOfficialMatchMinutes({
        matchEstado: partidoObj?.estado,
        minutosJugados: conv.minutos_jugados,
        minutesPlayed: conv.minutes_played,
        titular: conv.titular,
        convocatoriaStatus: conv.estado_asistencia ?? conv.status,
      });
      if (resolved !== null) {
        mStats.minutes += resolved;
      }
      if (conv.titular) {
        mStats.starts++;
      } else {
        mStats.substitutes++;
      }
      mStats.matches++;
      mStats.goals += Math.max(Number(conv.goles || 0), Number(conv.goals || 0));
      mStats.assists += Math.max(Number(conv.asistencias || 0), Number(conv.assists || 0));
      mStats.yellowCards += Math.max(Number(conv.tarjetas_amarillas || 0), Number(conv.yellow_cards || 0));
      mStats.redCards += Math.max(Number(conv.tarjetas_rojas || 0), Number(conv.red_cards || 0));
      matchMinutesByPlayer.set(pId, mStats);
    }

    const attendanceByPlayer = new Map<string, any[]>();
    const attendanceByEventAndPlayer = new Map<string, any>();
    for (const att of rawAttendanceRows || []) {
      if (!att.player_id || !playerMap.has(att.player_id)) continue;
      attendanceByEventAndPlayer.set(`${att.event_id}:${att.player_id}`, att);
      const list = attendanceByPlayer.get(att.player_id) || [];
      list.push(att);
      attendanceByPlayer.set(att.player_id, list);
    }

    const feedbackByEventAndPlayer = new Map<string, any>();
    const feedbackByPlayer = new Map<string, any[]>();
    for (const fb of rawSessionFeedbackRows || []) {
      if (!fb.player_id || !fb.event_id || !playerMap.has(fb.player_id)) continue;
      feedbackByEventAndPlayer.set(`${fb.event_id}:${fb.player_id}`, fb);
      const list = feedbackByPlayer.get(fb.player_id) || [];
      list.push(fb);
      feedbackByPlayer.set(fb.player_id, list);
    }

    const workloadResultsByPlayer = new Map<string, any>();
    const mappedAttendanceSources: RawTrainingAttendanceSource[] = (rawAttendanceRows || [])
      .filter((a: any) => a?.player_id && playerMap.has(a.player_id))
      .map((a: any) => ({
        event_id: a.event_id,
        player_id: a.player_id,
        status: a.status,
        notes: a.notes,
      }));

    for (const teamId of targetTeamIds) {
      const teamPlayers = Array.from(playerMap.values())
        .filter((p) => p.teamId === teamId)
        .map((p) => p.player.id);
      if (teamPlayers.length === 0) continue;

      const teamEvs: RawTrainingEventSource[] = verifiedTrainingEvents
        .filter((e: any) => e.team_id === teamId && (e.event_type === 'Entrenamiento' || e.event_type === 'training'))
        .map((ev: any) => ({
          id: ev.id,
          team_id: ev.team_id,
          season_id: ACTIVE_SEASON_ID,
          date: ev.date,
          start_time: ev.start_time,
          end_time: ev.end_time,
          event_type: ev.event_type,
          title: ev.title,
        }));

      const squadRes = computeAuthorizedTeamSquadWorkloads({
        isAuthorizedForTeam: true,
        contextTeamId: teamId,
        activeSeasonTeamIds: new Set(targetTeamIds),
        authorizedSquadPlayerIds: new Set(teamPlayers),
        requestedPlayerIds: teamPlayers,
        contextTeamEvents: teamEvs,
        attendanceEntries: mappedAttendanceSources,
        metricEntries: (rawMetricsData || [])
          .filter((m: any) => m?.player_id && playerMap.has(m.player_id))
          .map((m: any) => ({
            event_id: m.event_id,
            player_id: m.player_id,
            metric_name: (m.club_metrics as any)?.name ?? null,
            value: m.value_number,
          })),
        now: new Date(),
      });

      for (const [pid, sum] of Object.entries(squadRes.summaries)) {
        workloadResultsByPlayer.set(pid, sum);
      }
    }

    const wellnessHistoryByPlayer = new Map<string, PlayerWellnessRecord[]>();
    for (const w of recentWellnessRows || []) {
      if (!w.player_id || !playerMap.has(w.player_id)) continue;
      let arr = wellnessHistoryByPlayer.get(w.player_id);
      if (!arr) {
        arr = [];
        wellnessHistoryByPlayer.set(w.player_id, arr);
      }
      if (arr.length < 14) {
        const normScore =
          computeNormalizedWellnessScore(w.sleep_quality, w.fatigue, w.soreness, w.stress, w.mood) ?? 20;

        arr.push({
          id: w.id || `${w.player_id}-${w.date}`,
          date: w.date,
          sleepQuality: w.sleep_quality ?? 3,
          fatigue: w.fatigue ?? 3,
          soreness: w.soreness ?? 3,
          stress: w.stress ?? 3,
          mood: w.mood ?? 3,
          totalScore: normScore,
          hasDiscomfort: Boolean(w.has_discomfort),
          discomfortZone: canViewMedicalDetails ? w.discomfort_zone || null : null,
          discomfortIntensity: canViewMedicalDetails ? w.discomfort_intensity || null : null,
          discomfortNotes: canViewMedicalDetails
            ? w.discomfort_notes || null
            : w.has_discomfort
            ? 'Información médica confidencial'
            : null,
        });
      }
    }

    const discomfortHistoryByPlayer = new Map<string, PlayerDiscomfortIncident[]>();

    for (const inj of clinicalInjuries || []) {
      if (!inj.player_id || !playerMap.has(inj.player_id)) continue;
      let arr = discomfortHistoryByPlayer.get(inj.player_id);
      if (!arr) {
        arr = [];
        discomfortHistoryByPlayer.set(inj.player_id, arr);
      }
      const isActiva = inj.status === 'activa';
      const sevIntensity = inj.severity === 'Grave' ? 9 : inj.severity === 'Moderada' ? 6 : 4;
      arr.push({
        id: inj.id,
        date: inj.injury_date || (inj.created_at ? inj.created_at.split('T')[0] : referenceDate),
        bodyZone: canViewMedicalDetails ? inj.body_structure || inj.body_region || 'Zona corporal' : 'Zona reservada',
        intensity: canViewMedicalDetails ? sevIntensity : 5,
        description: canViewMedicalDetails
          ? `[Lesión clínica ${isActiva ? 'ACTIVA' : 'Recuperada'}]: ${inj.injury_type || 'Lesión'}${inj.notes ? ` - ${inj.notes}` : ''}`
          : 'Información médica confidencial',
        timing: isActiva
          ? inj.expected_return_date
            ? `Baja est. hasta ${inj.expected_return_date}`
            : 'Baja médica activa'
          : inj.actual_return_date
          ? `Alta médica: ${inj.actual_return_date}`
          : 'Recuperado',
        isRedacted: !canViewMedicalDetails,
      });
    }

    for (const inc of activeIncidents || []) {
      if (!inc.player_id || !playerMap.has(inc.player_id)) continue;
      let arr = discomfortHistoryByPlayer.get(inc.player_id);
      if (!arr) {
        arr = [];
        discomfortHistoryByPlayer.set(inc.player_id, arr);
      }
      if (arr.length < 15) {
        arr.push({
          id: (inc as any).id || `${inc.player_id}-${inc.created_at || Math.random()}`,
          date: inc.created_at ? inc.created_at.split('T')[0] : referenceDate,
          bodyZone: canViewMedicalDetails ? inc.body_zone || 'Zona muscular' : 'Zona reservada',
          intensity: canViewMedicalDetails ? inc.intensity || 5 : 5,
          description: canViewMedicalDetails
            ? inc.description || 'Molestia registrada en sesión'
            : 'Información médica confidencial',
          timing: inc.timing || 'Sesión',
          isRedacted: !canViewMedicalDetails,
        });
      }
    }

    for (const arr of discomfortHistoryByPlayer.values()) {
      arr.sort((a, b) => b.date.localeCompare(a.date));
    }

    const trainingHistoryByPlayer = new Map<string, PlayerTrainingHistoryEntry[]>();
    const eventsLookup = new Map<string, any>();
    for (const ev of verifiedTrainingEvents) {
      eventsLookup.set(ev.id, ev);
    }
    const metricsByPlayerEvent = new Map<string, { rpe?: number; minutes?: number }>();
    for (const m of rawMetricsData || []) {
      if (!m.player_id || !m.event_id || !playerMap.has(m.player_id)) continue;
      const key = `${m.player_id}_${m.event_id}`;
      let obj = metricsByPlayerEvent.get(key);
      if (!obj) {
        obj = {};
        metricsByPlayerEvent.set(key, obj);
      }
      const mName = (m.club_metrics as any)?.name;
      if (mName === 'RPE') obj.rpe = m.value_number;
      if (mName === 'Minutos de Sesión') obj.minutes = m.value_number;
    }

    for (const ev of verifiedTrainingEvents) {
      for (const [pid] of playerMap.entries()) {
        const att = attendanceByEventAndPlayer.get(`${ev.id}:${pid}`);
        const fb = feedbackByEventAndPlayer.get(`${ev.id}:${pid}`);
        const m = metricsByPlayerEvent.get(`${pid}_${ev.id}`);

        if (att || fb || m) {
          let arr = trainingHistoryByPlayer.get(pid);
          if (!arr) {
            arr = [];
            trainingHistoryByPlayer.set(pid, arr);
          }
          if (arr.length < 120) {
            const rawRpe = fb?.rpe ?? m?.rpe ?? null;
            const rawMinutes = fb?.minutes_played ?? m?.minutes ?? (ev.duration || 75);
            const load = rawRpe !== null && rawMinutes !== null ? rawRpe * rawMinutes : null;
            const attStatus = att?.status
              ? att.status === 'presente'
                ? 'Presente'
                : att.status === 'retraso'
                ? 'Retraso'
                : att.status
              : fb
              ? 'Presente'
              : 'Sin Registro';

            arr.push({
              eventId: ev.id,
              date: ev.date,
              title: ev.title || (ev.event_type === 'Partido' ? 'Partido Oficial' : 'Entrenamiento'),
              eventType: (ev.event_type || 'Entrenamiento') as any,
              rpe: rawRpe,
              minutes: rawMinutes,
              load,
              attendanceStatus: attStatus,
            });
          }
        }
      }
    }

    const playerCardList: GlobalPlayerPerformanceCard[] = [];
    let totalHooperAccum = 0;
    let hooperCount = 0;
    let sleepAccum = 0;
    let fatigueAccum = 0;
    let sorenessAccum = 0;
    let stressAccum = 0;
    let moodAccum = 0;
    let acwrAccum = 0;
    let acwrCount = 0;
    let activeDiscomfortsCount = 0;
    let fullyFitCount = 0;
    let monitoringCount = 0;
    let cautionCount = 0;
    let unavailableCount = 0;

    for (const [playerId, { player, teamId }] of playerMap.entries()) {
      const rawPos = player.posicion_principal || player.posicion || player.posicion_secundaria || null;
      const canonicalPos = normalizeCanonicalPosition(rawPos);

      if (
        params?.positionFilter &&
        params.positionFilter !== 'all' &&
        canonicalPos.toLowerCase() !== params.positionFilter.toLowerCase()
      ) {
        continue;
      }

      const todayWellness = wellnessByPlayerRefDate.get(playerId);
      const latestWellness = wellnessByPlayerLatest.get(playerId) || todayWellness;
      const hasCompletedWellnessToday = Boolean(todayWellness);

      const latestInc = latestIncidentByPlayer.get(playerId);
      const hasDiscomfortReported = Boolean((latestWellness && latestWellness.has_discomfort) || latestInc);

      const resolvedDiscomfortZone = latestInc ? latestInc.body_zone : latestWellness?.discomfort_zone;
      const resolvedDiscomfortIntensity = latestInc ? latestInc.intensity : latestWellness?.discomfort_intensity;
      const resolvedDiscomfortNotes = latestInc
        ? latestInc.description || latestWellness?.discomfort_notes
        : latestWellness?.discomfort_notes;

      if (hasDiscomfortReported) {
        activeDiscomfortsCount++;
      }

      const sleep = latestWellness?.sleep_quality ?? null;
      const fatigue = latestWellness?.fatigue ?? null;
      const soreness = latestWellness?.soreness ?? null;
      const stress = latestWellness?.stress ?? null;
      const mood = latestWellness?.mood ?? null;
      const hScore = computeNormalizedWellnessScore(sleep, fatigue, soreness, stress, mood);

      if (hScore !== null) {
        totalHooperAccum += hScore;
        hooperCount++;
      }
      if (sleep !== null) sleepAccum += sleep;
      if (fatigue !== null) fatigueAccum += fatigue;
      if (soreness !== null) sorenessAccum += soreness;
      if (stress !== null) stressAccum += stress;
      if (mood !== null) moodAccum += mood;

      const wLoad = workloadResultsByPlayer.get(playerId);
      const acuteLoad = wLoad?.acuteLoad || 0;
      const chronicLoad = wLoad?.chronicLoad || 0;
      const acwr = wLoad?.acwr ?? null;
      const trainingMinutes = wLoad?.contextTeamTrainingMinutes || wLoad?.totalClubTrainingMinutes || 0;
      const totalTrainings = wLoad?.totalContextTrainings || 0;
      const trainingAttendancePct = wLoad?.contextTrainingAttendancePct || 0;

      if (acwr !== null && !isNaN(acwr)) {
        acwrAccum += acwr;
        acwrCount++;
      }

      const mStats = matchMinutesByPlayer.get(playerId) || {
        minutes: player.accumulated_minutes || 0,
        starts: 0,
        substitutes: 0,
        matches: 0,
        goals: 0,
        assists: 0,
        yellowCards: 0,
        redCards: 0,
      };

      const playerRpeRows = (rawMetricsData || []).filter(
        (m: any) => m.player_id === playerId && (m.club_metrics as any)?.name === 'RPE'
      );
      const latestRpe =
        playerRpeRows.length > 0 ? Number(playerRpeRows[playerRpeRows.length - 1].value_number) : null;

      let availabilityStatus: 'apto' | 'seguimiento' | 'precaucion' | 'no_disponible' = 'apto';
      let availabilityReason = 'Condiciones óptimas de carga y recuperación.';
      let recommendation = 'Apto para titularidad o máximo rendimiento.';

      const acwrClass = classifyAcwr(acwr, acwrConfig);
      const activeClinicalInj = activeClinicalInjuriesByPlayer.get(playerId);
      if (activeClinicalInj) {
        availabilityStatus = 'no_disponible';
        const zoneStr = canViewMedicalDetails
          ? activeClinicalInj.body_structure || activeClinicalInj.body_region || 'zona lesionada'
          : 'zona reservada';
        const injName = canViewMedicalDetails
          ? `${activeClinicalInj.injury_type || 'Lesión'} en ${zoneStr}`
          : 'Baja médica en tratamiento';
        availabilityReason = `Baja médica oficial: ${injName}${activeClinicalInj.severity ? ` (${activeClinicalInj.severity})` : ''}.`;
        recommendation = activeClinicalInj.expected_return_date
          ? `Retorno previsto según servicios médicos: ${activeClinicalInj.expected_return_date}.${activeClinicalInj.rts_phase ? ` Fase RTS: ${activeClinicalInj.rts_phase}.` : ''}`
          : 'En tratamiento médico y fisioterapia. Evolución clínica según criterio facultativo.';
        unavailableCount++;
      } else if (hasDiscomfortReported && (resolvedDiscomfortIntensity || 0) >= 6) {
        availabilityStatus = 'no_disponible';
        availabilityReason = `Molestia física activa en ${canViewMedicalDetails ? resolvedDiscomfortZone || 'zona no esp.' : 'zona reservada'} (Intensidad ${resolvedDiscomfortIntensity || 6}/10).`;
        recommendation = 'No recomendable para competición sin previa valoración del preparador o fisio.';
        unavailableCount++;
      } else if (hasDiscomfortReported && (resolvedDiscomfortIntensity || 0) >= 3) {
        availabilityStatus = 'precaucion';
        availabilityReason = `Molestia leve en ${canViewMedicalDetails ? resolvedDiscomfortZone || 'zona muscular' : 'zona reservada'} (Intensidad ${resolvedDiscomfortIntensity}/10).`;
        recommendation = 'Dosificar minutos. Vigilar sensaciones en calentamiento.';
        cautionCount++;
      } else if (acwrClass.status === 'prioridad' || acwrClass.status === 'alerta') {
        availabilityStatus = 'precaucion';
        availabilityReason = `${acwrClass.label}. Indicador orientativo de incremento de carga agudo.`;
        recommendation = 'Indicador orientativo: valorar dosificación de minutos o rol revulsivo.';
        cautionCount++;
      } else if (fatigue !== null && fatigue >= 4) {
        availabilityStatus = 'seguimiento';
        availabilityReason = `Fatiga percibida elevada (${fatigue}/5) en los últimos controles.`;
        recommendation = 'Evaluar frescura física antes del inicio.';
        monitoringCount++;
      } else if (soreness !== null && soreness >= 4) {
        availabilityStatus = 'seguimiento';
        availabilityReason = `Dolor muscular o agujetas elevadas (${soreness}/5) reportadas.`;
        recommendation = 'Calentamiento progresivo y vigilancia en cambios de ritmo.';
        monitoringCount++;
      } else if (sleep !== null && sleep <= 2) {
        availabilityStatus = 'seguimiento';
        availabilityReason = `Calidad de sueño deficiente (${sleep}/5) reportada.`;
        recommendation = 'Vigilar nivel de activación y frescura.';
        monitoringCount++;
      } else if (acwrClass.status === 'desacondicionamiento' && chronicLoad > 0) {
        availabilityStatus = 'seguimiento';
        availabilityReason = `${acwrClass.label}. Indicador orientativo de carga baja reciente.`;
        recommendation = 'Indicador orientativo: controlar carga de entrada en competición (30-60 min).';
        monitoringCount++;
      } else {
        fullyFitCount++;
      }

      const playerTeamsSet = new Set<string>();
      if (teamId) playerTeamsSet.add(teamId);
      for (const h of historyRows || []) {
        if (h.player_id === playerId && h.team_id && accessibleTeamIdsSet.has(h.team_id)) {
          playerTeamsSet.add(h.team_id);
        }
      }
      for (const att of attendanceByPlayer.get(playerId) || []) {
        if (att.team_id && accessibleTeamIdsSet.has(att.team_id)) {
          playerTeamsSet.add(att.team_id);
        }
      }
      const participatedTeamNames = Array.from(playerTeamsSet)
        .map((tid) => teamNamesMap.get(tid) || 'Equipo')
        .filter(Boolean);
      const isMultiTeam = playerTeamsSet.size > 1;

      const playerAttList = attendanceByPlayer.get(playerId) || [];
      const confirmedAttList = playerAttList.filter((a) => isConfirmedAttendanceStatus(a.status));
      const clubTotalTrainings = confirmedAttList.length;

      let pendingRpeCount = 0;
      for (const att of confirmedAttList) {
        const fb = feedbackByEventAndPlayer.get(`${att.event_id}:${playerId}`);
        const m = metricsByPlayerEvent.get(`${playerId}_${att.event_id}`);
        const hasValidRpe = (fb && typeof fb.rpe === 'number') || (m && typeof m.rpe === 'number');
        if (!hasValidRpe) {
          pendingRpeCount++;
        }
      }

      playerCardList.push({
        id: playerId,
        firstName: player.first_name || '',
        lastName: player.last_name || '',
        fullName: `${player.first_name || ''} ${player.last_name || ''}`.trim() || 'Jugador',
        dorsal: player.dorsal || null,
        avatarUrl: player.avatar_url || null,
        teamId,
        teamName: teamNamesMap.get(teamId) || 'Equipo',
        category: teamCategoriesMap.get(teamId) || 'Competición',
        canonicalPosition: canonicalPos,
        rawPosition: rawPos,
        hooperScore: hScore,
        sleepQuality: sleep,
        fatigue,
        soreness,
        stress,
        mood,
        wellnessDate: latestWellness?.date || null,
        hasCompletedWellnessToday,
        hasDiscomfort: hasDiscomfortReported,
        discomfortZone: canViewMedicalDetails ? resolvedDiscomfortZone || null : null,
        discomfortIntensity: canViewMedicalDetails ? resolvedDiscomfortIntensity || null : null,
        discomfortNotes: canViewMedicalDetails ? resolvedDiscomfortNotes || null : null,
        isDiscomfortRedacted: !canViewMedicalDetails,
        acuteLoad,
        chronicLoad,
        acwr,
        trainingMinutes,
        totalTrainings,
        trainingAttendancePct,
        matchMinutes: mStats.minutes,
        totalMatches: mStats.matches,
        starts: mStats.starts,
        substitutes: mStats.substitutes,
        goals: mStats.goals,
        assists: mStats.assists,
        yellowCards: mStats.yellowCards,
        redCards: mStats.redCards,
        latestRpe,
        hasCompletedRpeToday: false,
        availabilityStatus,
        availabilityReason,
        recommendation,
        wellnessHistory: wellnessHistoryByPlayer.get(playerId) || [],
        discomfortHistory: discomfortHistoryByPlayer.get(playerId) || [],
        trainingHistory: (trainingHistoryByPlayer.get(playerId) || []).sort((a, b) =>
          b.date.localeCompare(a.date)
        ),
        benchmark: {
          positionAvgHooper: 20,
          positionAvgAcwr: 1.0,
          positionAvgMinutes: 0,
          positionAvgAttendance: 85,
          teamAvgHooper: 20,
          teamAvgAcwr: 1.0,
          teamAvgMinutes: 0,
        },
        isMultiTeam,
        participatedTeamNames,
        clubTotalTrainings,
        pendingRpeCount,
      });
    }

    // 4. Entrenamientos del día de referencia y estado de recordatorios (acotado al club/equipos autorizados)
    const dayTrainings = verifiedTrainingEvents
      .filter((e: any) => e.date === referenceDate && (e.event_type === 'Entrenamiento' || e.event_type === 'training'))
      .sort((a: any, b: any) => (a.start_time || '').localeCompare(b.start_time || ''));

    const todayReminderCards: TrainingReminderStatusItem[] = [];

    if (dayTrainings.length > 0 && targetPlayerIds.length > 0) {
      const dayEventIds = dayTrainings.map((t: any) => t.id);

      const [{ data: attendanceForDay }, { data: deliveriesForDay }, { data: sessionFeedbackForDay }] =
        await Promise.all([
          adminClient
            .from('attendance')
            .select('event_id, player_id, status, notes')
            .in('event_id', dayEventIds)
            .in('player_id', targetPlayerIds),
          clubRecipientUserIds.length > 0
            ? adminClient
                .from('notification_deliveries')
                .select('idempotency_key, channel, status, sent_at, user_id')
                .in('user_id', clubRecipientUserIds)
                .in('status', ['SENT', 'SKIPPED', 'FAILED'])
            : emptyData<any>(),
          adminClient
            .from('player_session_feedback')
            .select('event_id, player_id, rpe, minutes_played')
            .eq('club_id', clubId)
            .in('event_id', dayEventIds)
            .in('player_id', targetPlayerIds),
        ]);

      const deliveryKeySet = new Set((deliveriesForDay || []).map((d: any) => d.idempotency_key));
      const feedbackMap = new Map<string, any>(
        (sessionFeedbackForDay || []).map((f: any) => [`${f.event_id}:${f.player_id}`, f])
      );
      const attMapForDay = new Map<string, any>(
        (attendanceForDay || []).map((a: any) => [`${a.event_id}:${a.player_id}`, a])
      );

      const sessionsPerPlayerToday = new Map<string, number>();
      for (const ev of dayTrainings) {
        const teamSquad = playerCardList.filter((p) => p.teamId === ev.team_id);
        for (const p of teamSquad) {
          sessionsPerPlayerToday.set(p.id, (sessionsPerPlayerToday.get(p.id) || 0) + 1);
        }
      }

      for (let sessionIndex = 0; sessionIndex < dayTrainings.length; sessionIndex++) {
        const ev = dayTrainings[sessionIndex];
        const teamSquad = playerCardList.filter((p) => p.teamId === ev.team_id);

        let confirmedAttCount = 0;
        let absentCount = 0;
        let hooperComp = 0;
        let hooperReused = 0;
        let hooperPend = 0;
        let rpeComp = 0;
        let rpePend = 0;
        let sentCount = 0;

        const playerListStatus = teamSquad.map((p) => {
          const attRecord = attMapForDay.get(`${ev.id}:${p.id}`);
          const rawStatus = (attRecord?.status || '').toLowerCase().trim();
          let attendanceStatus:
            | 'presente'
            | 'ausente'
            | 'justificado'
            | 'lesionado'
            | 'retraso'
            | 'sin_registro' = 'sin_registro';
          if (rawStatus === 'presente' || rawStatus === 'present') attendanceStatus = 'presente';
          else if (rawStatus === 'retraso' || rawStatus === 'late') attendanceStatus = 'retraso';
          else if (rawStatus === 'ausente' || rawStatus === 'absent') attendanceStatus = 'ausente';
          else if (rawStatus === 'justificado' || rawStatus === 'justified' || rawStatus === 'enfermedad')
            attendanceStatus = 'justificado';
          else if (rawStatus === 'lesionado' || rawStatus === 'injured') attendanceStatus = 'lesionado';

          const isConfirmedAttendance = attendanceStatus === 'presente' || attendanceStatus === 'retraso';
          const isAbsent =
            attendanceStatus === 'ausente' ||
            attendanceStatus === 'justificado' ||
            attendanceStatus === 'lesionado';

          if (isConfirmedAttendance) confirmedAttCount++;
          if (isAbsent) absentCount++;

          const hasDailyHooper = p.hasCompletedWellnessToday;
          const isDoubleSession = (sessionsPerPlayerToday.get(p.id) || 0) > 1 && sessionIndex > 0;

          let hooperStatus: 'completed' | 'pending' | 'reused_double_session' | 'not_applicable' = 'pending';
          if (isAbsent) {
            hooperStatus = 'not_applicable';
          } else if (hasDailyHooper) {
            if (isDoubleSession) {
              hooperStatus = 'reused_double_session';
              hooperReused++;
            } else {
              hooperStatus = 'completed';
              hooperComp++;
            }
          } else {
            hooperStatus = 'pending';
            hooperPend++;
          }

          const fb = feedbackMap.get(`${ev.id}:${p.id}`);
          let rpeStatus: 'completed' | 'pending' | 'not_applicable' = 'pending';
          let rpeValue: number | null = null;
          let minutesPlayed: number | null = null;
          let trainingLoad: number | null = null;
          let loadStatus: 'confirmed' | 'pending_rpe' | 'pending_minutes' | 'not_applicable' = 'pending_rpe';

          if (isAbsent) {
            rpeStatus = 'not_applicable';
            loadStatus = 'not_applicable';
          } else if (fb && typeof fb.rpe === 'number') {
            rpeStatus = 'completed';
            const numRpe = fb.rpe;
            rpeValue = numRpe;
            minutesPlayed = fb.minutes_played ?? (ev.duration || 90);
            trainingLoad = numRpe * (minutesPlayed || 0);
            loadStatus = 'confirmed';
            rpeComp++;
          } else {
            rpeStatus = 'pending';
            loadStatus = 'pending_rpe';
            trainingLoad = null;
            rpePend++;
          }

          const wellKey = `reminder:wellness:${ev.id}:${p.id}`;
          const rpeKey = `reminder:rpe:${ev.id}:${p.id}`;

          const wellnessSent = Array.from(deliveryKeySet).some((k: any) => String(k).includes(wellKey));
          const rpeSent = Array.from(deliveryKeySet).some((k: any) => String(k).includes(rpeKey));
          if (wellnessSent || rpeSent) sentCount++;

          return {
            id: p.id,
            fullName: p.fullName,
            dorsal: p.dorsal,
            avatarUrl: p.avatarUrl,
            attendanceStatus,
            isConfirmedAttendance,
            hooperStatus,
            hooperScore: p.hooperScore,
            rpeStatus,
            rpeValue,
            minutesPlayed,
            trainingLoad,
            loadStatus,
            wellnessReminderSent: wellnessSent,
            rpeReminderSent: rpeSent,
            isMultiTeamPlayer: p.isMultiTeam,
            otherTeamsNames: p.participatedTeamNames.filter(
              (tn) => tn !== (teamNamesMap.get(ev.team_id) || 'Equipo')
            ),
          };
        });

        todayReminderCards.push({
          eventId: ev.id,
          eventTitle: ev.title || 'Sesión de Entrenamiento',
          date: ev.date,
          startTime: ev.start_time,
          endTime: ev.end_time,
          teamId: ev.team_id,
          teamName: teamNamesMap.get(ev.team_id) || 'Equipo',
          totalSquad: teamSquad.length,
          confirmedAttendanceCount: confirmedAttCount,
          absentCount,
          hooperCompletedCount: hooperComp,
          reusedHooperCount: hooperReused,
          hooperPendingCount: hooperPend,
          rpeCompletedCount: rpeComp,
          rpePendingCount: rpePend,
          remindersSentCount: sentCount,
          players: playerListStatus,
        });
      }
    }

    const playersWithRpeToday = new Set<string>();
    for (const trc of todayReminderCards) {
      for (const p of trc.players) {
        if (p.rpeStatus === 'completed') {
          playersWithRpeToday.add(p.id);
        }
      }
    }
    for (const card of playerCardList) {
      if (playersWithRpeToday.has(card.id)) {
        card.hasCompletedRpeToday = true;
      }
    }

    // 5. Benchmarks
    const posAverages = new Map<
      CanonicalPosition,
      {
        totalH: number;
        countH: number;
        totalAcwr: number;
        countAcwr: number;
        totalMin: number;
        countMin: number;
        totalAtt: number;
        countAtt: number;
      }
    >();
    const teamAverages = new Map<
      string,
      { totalH: number; countH: number; totalAcwr: number; countAcwr: number; totalMin: number; countMin: number }
    >();

    for (const card of playerCardList) {
      let pStat = posAverages.get(card.canonicalPosition);
      if (!pStat) {
        pStat = {
          totalH: 0,
          countH: 0,
          totalAcwr: 0,
          countAcwr: 0,
          totalMin: 0,
          countMin: 0,
          totalAtt: 0,
          countAtt: 0,
        };
        posAverages.set(card.canonicalPosition, pStat);
      }
      if (card.hooperScore !== null) {
        pStat.totalH += card.hooperScore;
        pStat.countH++;
      }
      if (card.acwr !== null) {
        pStat.totalAcwr += card.acwr;
        pStat.countAcwr++;
      }
      pStat.totalMin += card.matchMinutes;
      pStat.countMin++;
      pStat.totalAtt += card.trainingAttendancePct;
      pStat.countAtt++;

      let tStat = teamAverages.get(card.teamId);
      if (!tStat) {
        tStat = { totalH: 0, countH: 0, totalAcwr: 0, countAcwr: 0, totalMin: 0, countMin: 0 };
        teamAverages.set(card.teamId, tStat);
      }
      if (card.hooperScore !== null) {
        tStat.totalH += card.hooperScore;
        tStat.countH++;
      }
      if (card.acwr !== null) {
        tStat.totalAcwr += card.acwr;
        tStat.countAcwr++;
      }
      tStat.totalMin += card.matchMinutes;
      tStat.countMin++;
    }

    for (const card of playerCardList) {
      const pStat = posAverages.get(card.canonicalPosition);
      const tStat = teamAverages.get(card.teamId);

      card.benchmark = {
        positionAvgHooper: pStat && pStat.countH > 0 ? Math.round((pStat.totalH / pStat.countH) * 10) / 10 : 20,
        positionAvgAcwr:
          pStat && pStat.countAcwr > 0 ? Math.round((pStat.totalAcwr / pStat.countAcwr) * 100) / 100 : null,
        positionAvgMinutes: pStat && pStat.countMin > 0 ? Math.round(pStat.totalMin / pStat.countMin) : 0,
        positionAvgAttendance: pStat && pStat.countAtt > 0 ? Math.round(pStat.totalAtt / pStat.countAtt) : 85,
        teamAvgHooper: tStat && tStat.countH > 0 ? Math.round((tStat.totalH / tStat.countH) * 10) / 10 : 20,
        teamAvgAcwr:
          tStat && tStat.countAcwr > 0 ? Math.round((tStat.totalAcwr / tStat.countAcwr) * 100) / 100 : null,
        teamAvgMinutes: tStat && tStat.countMin > 0 ? Math.round(tStat.totalMin / tStat.countMin) : 0,
      };
    }

    // 6. Atención inmediata
    const playersNeedingAttention = playerCardList.filter(
      (p) =>
        p.availabilityStatus !== 'apto' ||
        (p.acwr !== null && p.acwr >= 1.45) ||
        p.hasDiscomfort ||
        (p.hooperScore !== null && p.hooperScore <= 15) ||
        (p.fatigue !== null && p.fatigue >= 4) ||
        (p.soreness !== null && p.soreness >= 4) ||
        (p.sleepQuality !== null && p.sleepQuality <= 2)
    );

    // 7. Evolución por categorías
    const catMap = new Map<string, { teamNames: Set<string>; players: GlobalPlayerPerformanceCard[] }>();
    for (const card of playerCardList) {
      const cat = card.category || 'Competición';
      let entry = catMap.get(cat);
      if (!entry) {
        entry = { teamNames: new Set(), players: [] };
        catMap.set(cat, entry);
      }
      entry.teamNames.add(card.teamName);
      entry.players.push(card);
    }

    const categoriesEvolution: CategoryEvolutionSummary[] = Array.from(catMap.entries()).map(([cat, val]) => {
      const count = val.players.length;
      const hWithVal = val.players.filter((p) => p.hooperScore !== null);
      const avgH =
        hWithVal.length > 0
          ? Math.round((hWithVal.reduce((s, p) => s + (p.hooperScore || 0), 0) / hWithVal.length) * 10) / 10
          : 0;
      const acwrWithVal = val.players.filter((p) => p.acwr !== null);
      const avgAcwr =
        acwrWithVal.length > 0
          ? Math.round((acwrWithVal.reduce((s, p) => s + (p.acwr || 0), 0) / acwrWithVal.length) * 100) / 100
          : null;
      const avgAtt =
        count > 0 ? Math.round(val.players.reduce((s, p) => s + p.trainingAttendancePct, 0) / count) : 0;
      const activeDisc = val.players.filter((p) => p.hasDiscomfort).length;
      const fit = val.players.filter((p) => p.availabilityStatus === 'apto').length;
      const attention = val.players.filter((p) => p.availabilityStatus !== 'apto').length;

      return {
        category: cat,
        teamNames: Array.from(val.teamNames),
        teamCount: val.teamNames.size,
        playerCount: count,
        avgHooper: avgH,
        avgAcwr,
        avgAttendancePct: avgAtt,
        activeDiscomforts: activeDisc,
        fitCount: fit,
        attentionCount: attention,
      };
    });

    // 8. Informes semanales y mensuales
    const topLoadedPlayers = [...playerCardList]
      .sort((a, b) => b.acuteLoad - a.acuteLoad)
      .slice(0, 6)
      .map((p) => ({
        id: p.id,
        name: p.fullName,
        teamName: p.teamName,
        canonicalPosition: p.canonicalPosition,
        acuteLoad: Math.round(p.acuteLoad),
        minutes: p.trainingMinutes + p.matchMinutes,
        acwr: p.acwr,
      }));

    const attentionPlayersList = playersNeedingAttention.slice(0, 10).map((p) => ({
      id: p.id,
      name: p.fullName,
      teamName: p.teamName,
      reason: p.availabilityReason,
      status: p.availabilityStatus,
    }));

    const totalHealthy = playerCardList.filter((p) => p.availabilityStatus === 'apto').length;
    const totalSquadHealthPct =
      playerCardList.length > 0 ? Math.round((totalHealthy / playerCardList.length) * 100) : 100;

    const nowMs = Date.now();
    const sevenDaysAgoDate = getSpainDateString(new Date(nowMs - 7 * 86400000));
    const thirtyDaysAgoDate = getSpainDateString(new Date(nowMs - 30 * 86400000));

    const weeklySessions = verifiedTrainingEvents.filter(
      (e: any) => e.date >= sevenDaysAgoDate && e.date <= referenceDate
    );
    const monthlySessions = verifiedTrainingEvents.filter(
      (e: any) => e.date >= thirtyDaysAgoDate && e.date <= referenceDate
    );

    const rpeMetrics = (rawMetricsData || []).filter(
      (m: any) => (m.club_metrics as any)?.name === 'RPE' && typeof m.value_number === 'number'
    );
    const realAvgClubRpe =
      rpeMetrics.length > 0
        ? Number((rpeMetrics.reduce((sum: number, m: any) => sum + Number(m.value_number), 0) / rpeMetrics.length).toFixed(1))
        : 0;

    const weeklyRpes = rpeMetrics.filter((m: any) => {
      const ev = eventsLookup.get(m.event_id);
      return ev && ev.date >= sevenDaysAgoDate && ev.date <= referenceDate;
    });
    const avgWeeklyRpe =
      weeklyRpes.length > 0
        ? Number((weeklyRpes.reduce((s: number, m: any) => s + Number(m.value_number), 0) / weeklyRpes.length).toFixed(1))
        : realAvgClubRpe;

    const monthlyRpes = rpeMetrics.filter((m: any) => {
      const ev = eventsLookup.get(m.event_id);
      return ev && ev.date >= thirtyDaysAgoDate && ev.date <= referenceDate;
    });
    const avgMonthlyRpe =
      monthlyRpes.length > 0
        ? Number((monthlyRpes.reduce((s: number, m: any) => s + Number(m.value_number), 0) / monthlyRpes.length).toFixed(1))
        : realAvgClubRpe;

    const weeklyReport: WeeklyReportSummary = {
      periodType: 'semanal',
      periodLabel: 'Semana Actual (Últimos 7 días)',
      startDate: sevenDaysAgoDate,
      endDate: referenceDate,
      totalSquadHealthPct,
      totalSessionsConducted: weeklySessions.length,
      avgClubRpe: avgWeeklyRpe,
      avgClubHooper: hooperCount > 0 ? Number((totalHooperAccum / hooperCount).toFixed(1)) : 20,
      topLoadedPlayers,
      attentionPlayersList,
      categoryBreakdown: categoriesEvolution,
    };

    const monthlyReport: WeeklyReportSummary = {
      periodType: 'mensual',
      periodLabel: 'Mes Actual (Últimos 30 días)',
      startDate: thirtyDaysAgoDate,
      endDate: referenceDate,
      totalSquadHealthPct,
      totalSessionsConducted: monthlySessions.length,
      avgClubRpe: avgMonthlyRpe,
      avgClubHooper: hooperCount > 0 ? Number((totalHooperAccum / hooperCount).toFixed(1)) : 20,
      topLoadedPlayers,
      attentionPlayersList,
      categoryBreakdown: categoriesEvolution,
    };

    // Tests físicos y antropometría
    const physicalEvolutionList: PlayerPhysicalEvolutionSummary[] = [];
    const measurementsByPlayer = new Map<string, any[]>();
    for (const m of rawMeasurements || []) {
      if (!m.player_id || !playerMap.has(m.player_id)) continue;
      let list = measurementsByPlayer.get(m.player_id);
      if (!list) {
        list = [];
        measurementsByPlayer.set(m.player_id, list);
      }
      list.push(m);
    }

    const testMetricsByPlayer = new Map<string, any[]>();
    for (const m of rawAllPlayerMetrics || []) {
      if (!m.player_id || !playerMap.has(m.player_id)) continue;
      const mName = (m.club_metrics as any)?.name;
      if (!mName || mName === 'RPE' || mName === 'Minutos de Sesión') continue;
      let list = testMetricsByPlayer.get(m.player_id);
      if (!list) {
        list = [];
        testMetricsByPlayer.set(m.player_id, list);
      }
      list.push(m);
    }

    for (const card of playerCardList) {
      const pMeasurements = measurementsByPlayer.get(card.id) || [];
      const pMetrics = testMetricsByPlayer.get(card.id) || [];
      const latestTests: PlayerPhysicalEvolutionSummary['latestTests'] = {};
      let testsCount = 0;
      let lastEvalDate: string | null = null;

      if (pMeasurements.length > 0) {
        const latestM = pMeasurements[0];
        const prevM = pMeasurements[1];
        lastEvalDate = latestM.date;

        if (typeof latestM.height === 'number') {
          testsCount++;
          const prev = prevM ? Number(prevM.height) : null;
          const change =
            prev && prev > 0 ? Number((((Number(latestM.height) - prev) / prev) * 100).toFixed(1)) : null;
          latestTests['anthropometry_height'] = {
            value: Number(latestM.height),
            unit: 'cm',
            date: latestM.date,
            evaluator: 'Joaquín (Preparador Físico)',
            previousValue: prev,
            changePct: change,
            rating: 'optimo',
          };
        }

        if (typeof latestM.weight === 'number') {
          testsCount++;
          const prev = prevM ? Number(prevM.weight) : null;
          const change =
            prev && prev > 0 ? Number((((Number(latestM.weight) - prev) / prev) * 100).toFixed(1)) : null;
          latestTests['anthropometry_weight'] = {
            value: Number(latestM.weight),
            unit: 'kg',
            date: latestM.date,
            evaluator: 'Joaquín (Preparador Físico)',
            previousValue: prev,
            changePct: change,
            rating: 'optimo',
          };
        }

        if (typeof latestM.bmi === 'number') {
          testsCount++;
          const numBmi = Number(latestM.bmi);
          const prev = prevM && prevM.bmi ? Number(prevM.bmi) : null;
          const change = prev && prev > 0 ? Number((((numBmi - prev) / prev) * 100).toFixed(1)) : null;
          latestTests['anthropometry_bmi'] = {
            value: numBmi,
            unit: 'kg/m²',
            date: latestM.date,
            evaluator: 'Joaquín (Preparador Físico)',
            previousValue: prev,
            changePct: change,
            rating: numBmi >= 20.5 && numBmi <= 24.5 ? 'optimo' : numBmi >= 19 && numBmi <= 26 ? 'adecuado' : 'mejorable',
          };
        }
      }

      for (const m of pMetrics) {
        const mName = (m.club_metrics as any)?.name;
        const testDef = PHYSICAL_TEST_BATTERIES.find(
          (t) => t.name.toLowerCase() === mName?.toLowerCase() || t.id === mName
        );
        if (!testDef) continue;
        if (healthCollectionBlocked && testDef.category === 'antropometria') continue;

        const val = Number(m.value_number);
        if (isNaN(val)) continue;

        // pMetrics viene ordenado por created_at DESC (el primero es el más reciente y el segundo el previo)
        const existingLatest = latestTests[testDef.id];
        if (existingLatest) {
          if (existingLatest.previousValue === undefined) {
            existingLatest.previousValue = val;
            existingLatest.changePct =
              val > 0 ? Number((((existingLatest.value - val) / val) * 100).toFixed(1)) : null;
          }
          continue;
        }

        testsCount++;
        let evaluator = 'Joaquín (Preparador Físico)';
        if (m.value_text) {
          try {
            const parsed = JSON.parse(m.value_text);
            if (parsed.evaluator) evaluator = parsed.evaluator;
          } catch {
            evaluator = m.value_text;
          }
        }

        const dateStr = m.created_at ? m.created_at.split('T')[0] : referenceDate;
        if (!lastEvalDate || dateStr > lastEvalDate) lastEvalDate = dateStr;

        let rating: 'optimo' | 'adecuado' | 'mejorable' = 'adecuado';
        if (testDef.orientation === 'lower_is_better') {
          if (testDef.optimalMax && val <= testDef.optimalMax) rating = 'optimo';
          else if (testDef.optimalMax && val <= testDef.optimalMax * 1.1) rating = 'adecuado';
          else rating = 'mejorable';
        } else if (testDef.orientation === 'higher_is_better') {
          if (testDef.optimalMin && val >= testDef.optimalMin) rating = 'optimo';
          else if (testDef.optimalMin && val >= testDef.optimalMin * 0.9) rating = 'adecuado';
          else rating = 'mejorable';
        }

        latestTests[testDef.id] = {
          value: val,
          unit: testDef.unit,
          date: dateStr,
          evaluator,
          rating,
        };
      }

      physicalEvolutionList.push({
        playerId: card.id,
        playerName: card.fullName,
        teamId: card.teamId,
        teamName: card.teamName,
        category: card.category,
        canonicalPosition: card.canonicalPosition,
        latestTests,
        testsCount,
        lastEvaluationDate: lastEvalDate,
      });
    }

    // Planificación de Sesiones
    const plannedSessions: PlannedSessionItem[] = [];
    let plannedRpeSum = 0;
    let plannedRpeCount = 0;
    let actualRpeSum = 0;
    let actualRpeCount = 0;
    let durationVarianceSum = 0;
    let durationVarianceCount = 0;

    for (const ev of verifiedTrainingEvents) {
      let sessionType: PlannedSessionType = 'Entrenamiento';
      if (ev.event_type === 'Partido') sessionType = 'Partido';
      else if (ev.title?.toLowerCase().includes('gimnasio') || ev.title?.toLowerCase().includes('fuerza'))
        sessionType = 'Gimnasio';

      let plannedDuration = ev.duration || 90;
      let plannedRpe = 6;
      let objective = 'Preparación técnico-táctica y acondicionamiento neuromuscular';
      let contents: string[] = ['Calentamiento preventivo', 'Parte principal de carga', 'Vuelta a la calma'];
      let evaluatorOrCoach = 'Joaquín (Preparador Físico)';
      let coachNotes = '';

      if (ev.notes) {
        try {
          const parsed = JSON.parse(ev.notes);
          if (parsed.planning) {
            if (parsed.planning.sessionType) sessionType = parsed.planning.sessionType;
            if (typeof parsed.planning.plannedDuration === 'number') plannedDuration = parsed.planning.plannedDuration;
            if (typeof parsed.planning.plannedRpe === 'number') plannedRpe = parsed.planning.plannedRpe;
            if (parsed.planning.objective) objective = parsed.planning.objective;
            if (Array.isArray(parsed.planning.contents)) contents = parsed.planning.contents;
            if (parsed.planning.evaluatorOrCoach) evaluatorOrCoach = parsed.planning.evaluatorOrCoach;
          }
          if (parsed.coachNotes) coachNotes = parsed.coachNotes;
        } catch {
          coachNotes = ev.notes;
        }
      }

      const fbRows = (rawSessionFeedbackRows || []).filter(
        (fb: any) => fb.event_id === ev.id && typeof fb.rpe === 'number'
      );
      const actualRpe =
        fbRows.length > 0
          ? Number((fbRows.reduce((acc: number, f: any) => acc + Number(f.rpe), 0) / fbRows.length).toFixed(1))
          : null;

      const actualDuration =
        fbRows.length > 0 && fbRows[0].minutes_played ? fbRows[0].minutes_played : ev.duration || plannedDuration;

      const durationDelta = actualDuration ? actualDuration - plannedDuration : null;
      const rpeDelta = actualRpe !== null ? Number((actualRpe - plannedRpe).toFixed(1)) : null;

      plannedRpeSum += plannedRpe;
      plannedRpeCount++;

      if (actualRpe !== null) {
        actualRpeSum += actualRpe;
        actualRpeCount++;
      }

      if (durationDelta !== null) {
        durationVarianceSum += Math.abs(durationDelta);
        durationVarianceCount++;
      }

      const isCompleted = ev.date < referenceDate || (ev.date === referenceDate && fbRows.length > 0);

      plannedSessions.push({
        id: ev.id,
        title: ev.title || `${sessionType} ${teamNamesMap.get(ev.team_id) || 'Equipo'}`,
        sessionType,
        teamId: ev.team_id,
        teamName: teamNamesMap.get(ev.team_id) || 'Equipo',
        category: teamCategoriesMap.get(ev.team_id) || 'Competición',
        date: ev.date,
        startTime: extractSpainHHMM(ev.start_time, '18:00'),
        endTime: extractSpainHHMM(ev.end_time, '19:30'),
        plannedDurationMinutes: plannedDuration,
        actualDurationMinutes: actualDuration,
        durationDeltaMinutes: durationDelta,
        plannedRpe,
        actualRpe,
        rpeDelta,
        objective,
        contents,
        evaluatorOrCoach,
        location: ev.location || 'Polideportivo Municipal',
        isCompleted,
        notes: coachNotes || null,
      });
    }

    const planningOverview: SessionPlanningOverview = {
      upcomingPlannedCount: plannedSessions.filter((s) => !s.isCompleted).length,
      completedPlannedCount: plannedSessions.filter((s) => s.isCompleted).length,
      avgPlannedRpe: plannedRpeCount > 0 ? Number((plannedRpeSum / plannedRpeCount).toFixed(1)) : 6.0,
      avgActualRpe: actualRpeCount > 0 ? Number((actualRpeSum / actualRpeCount).toFixed(1)) : null,
      avgDurationVarianceMinutes:
        durationVarianceCount > 0 ? Math.round(durationVarianceSum / durationVarianceCount) : 0,
      sessions: plannedSessions.sort((a, b) => b.date.localeCompare(a.date)),
    };

    // Automatización: Cuando el módulo de salud (Hooper/RPE) está bloqueado, se omite la evaluación clínica/consentimientos Art. 9.
    const autoPlayerIds = healthCollectionBlocked
      ? []
      : Array.from(new Set(todayReminderCards.flatMap((t) => t.players.map((p) => p.id))));
    const autoConsentMap = healthCollectionBlocked
      ? new Map()
      : await verifyBatchPlayersHealthCollectionConsent({
          clubId,
          playerIds: autoPlayerIds,
          channel: 'hooper',
          seasonId: ACTIVE_SEASON_ID,
          adminClient,
        });

    const automationCandidates: AutomationCandidate[] = [];
    let eligibleAutoCount = 0;
    let skippedCompleted = 0;
    let skippedNoConsent = 0;
    let skippedOutsideWindow = 0;
    let skippedAlreadySent = 0;
    let skippedMissingSchedule = 0;
    let skippedNoRecipient = 0;

    for (const training of todayReminderCards) {
      for (const p of training.players) {
        const plObj = playerMap.get(p.id)?.player;
        const hasConsent = hasPlayerRgpdConsent({
          ...plObj,
          verifiedHooperRpeConsent: autoConsentMap.get(p.id)?.allowed === true,
        });

        const sched = {
          eventId: training.eventId,
          date: training.date,
          startTime: training.startTime,
          endTime: training.endTime,
          title: training.eventTitle,
          teamId: training.teamId,
          teamName: training.teamName,
          clubId,
          sessionType: 'Entrenamiento' as const,
        };

        const pRecipientInfo = {
          id: p.id,
          firstName: plObj?.first_name || p.fullName,
          lastName: plObj?.last_name || '',
          userAuthId: plObj?.user_auth_id || null,
          tutorId: plObj?.tutor_id || null,
          email: plObj?.email || null,
          tutorEmail: plObj?.parent1_email || null,
          parent1Email: plObj?.parent1_email || null,
          dorsal: p.dorsal,
          attendanceStatus: p.attendanceStatus,
          isConfirmedAttendance: p.isConfirmedAttendance,
          hasRgpdConsent: hasConsent,
        };

        const wellCandidate = evaluateAutomationCandidate({
          schedule: sched,
          player: pRecipientInfo,
          reminderType: 'WELLNESS_REMINDER',
          isFormCompleted: p.hooperStatus === 'completed' || p.hooperStatus === 'reused_double_session',
          alreadySent: p.wellnessReminderSent,
        });

        automationCandidates.push(wellCandidate);
        if (wellCandidate.isEligible) eligibleAutoCount++;
        else if (wellCandidate.skipReason?.includes('consentimiento')) skippedNoConsent++;
        else if (wellCandidate.skipReason?.includes('completado')) skippedCompleted++;
        else if (wellCandidate.skipReason?.includes('despachado')) skippedAlreadySent++;
        else if (wellCandidate.skipReason?.includes('ventana')) skippedOutsideWindow++;
        else if (wellCandidate.skipReason?.includes('horario')) skippedMissingSchedule++;
        else if (wellCandidate.skipReason?.includes('destinatario')) skippedNoRecipient++;

        const rpeCandidate = evaluateAutomationCandidate({
          schedule: sched,
          player: pRecipientInfo,
          reminderType: 'SESSION_FEEDBACK_REMINDER',
          isFormCompleted: p.rpeStatus === 'completed',
          alreadySent: p.rpeReminderSent,
        });

        automationCandidates.push(rpeCandidate);
        if (rpeCandidate.isEligible) eligibleAutoCount++;
        else if (rpeCandidate.skipReason?.includes('consentimiento')) skippedNoConsent++;
        else if (rpeCandidate.skipReason?.includes('completado')) skippedCompleted++;
        else if (rpeCandidate.skipReason?.includes('despachado')) skippedAlreadySent++;
        else if (rpeCandidate.skipReason?.includes('ventana')) skippedOutsideWindow++;
        else if (rpeCandidate.skipReason?.includes('horario')) skippedMissingSchedule++;
        else if (rpeCandidate.skipReason?.includes('destinatario')) skippedNoRecipient++;
      }
    }

    const sentDeliveries = (rawRecentDeliveries || []).filter((d: any) => d.status === 'SENT');
    const failedDeliveries = (rawRecentDeliveries || []).filter((d: any) => d.status === 'FAILED');

    const automationSummary: AutomationRunSummary = healthCollectionBlocked
      ? emptyAutomationSummary()
      : {
          runTimestamp: new Date().toISOString(),
          isDryRun: true,
          totalEvaluated: automationCandidates.length,
          eligibleCount: eligibleAutoCount,
          skippedCompleted,
          skippedNoConsent,
          skippedOutsideWindow,
          skippedAlreadySent,
          skippedMissingSchedule,
          skippedNoRecipient,
          sentInAppCount: sentDeliveries.filter((d: any) => d.channel === 'IN_APP').length,
          sentEmailCount: sentDeliveries.filter((d: any) => d.channel === 'EMAIL').length,
          sentPushCount: sentDeliveries.filter((d: any) => d.channel === 'PUSH').length,
          failedCount: failedDeliveries.length,
          candidates: automationCandidates,
        };

    const fullResult: GlobalPerformanceOverviewResult = {
      success: true,
      isPreparadorFisico,
      canViewMedicalDetails,
      healthModuleDisabled: healthCollectionBlocked,
      clubName: 'Sporting Saladar',
      referenceDate,
      allTeams: teamListWithStatus,
      enabledTeamIds: configuredEnabledTeamIds,
      kpis: {
        avgHooper: hooperCount > 0 ? Number((totalHooperAccum / hooperCount).toFixed(1)) : 0,
        avgSleep: hooperCount > 0 ? Number((sleepAccum / hooperCount).toFixed(1)) : 0,
        avgFatigue: hooperCount > 0 ? Number((fatigueAccum / hooperCount).toFixed(1)) : 0,
        avgSoreness: hooperCount > 0 ? Number((sorenessAccum / hooperCount).toFixed(1)) : 0,
        avgStress: hooperCount > 0 ? Number((stressAccum / hooperCount).toFixed(1)) : 0,
        avgMood: hooperCount > 0 ? Number((moodAccum / hooperCount).toFixed(1)) : 0,
        activeDiscomfortsCount,
        avgAcwr: acwrCount > 0 ? Number((acwrAccum / acwrCount).toFixed(2)) : null,
        totalPlayersTracked: playerCardList.length,
        fullyFitCount,
        monitoringCount,
        cautionCount,
        unavailableCount,
      },
      players: playerCardList.sort((a, b) => (b.acwr ?? -1) - (a.acwr ?? -1)),
      playersNeedingAttention,
      categoriesEvolution,
      weeklyReport,
      monthlyReport,
      todayTrainings: todayReminderCards,
      nonCollectedMetrics: NON_COLLECTED_METRICS,
      physicalTestBatteries: healthCollectionBlocked
        ? PHYSICAL_TEST_BATTERIES.filter((t) => t.category !== 'antropometria')
        : PHYSICAL_TEST_BATTERIES,
      physicalEvolutionList,
      planningOverview,
      automationSummary,
      acwrConfig,
      sessionLoadConfig,
    };

    if (canViewIndividualPerformanceAndHealth) {
      return fullResult;
    }

    const permittedClinicalPlayerIds = healthCollectionBlocked
      ? new Set<string>()
      : await getCoachPermittedClinicalPlayerIds({
          clubId,
          coachProfileId: actor.userId,
          playerIds: (fullResult.players || []).map((p) => p.id),
          adminClient,
        });

    return sanitizeOverviewForCoachRole(fullResult, permittedClinicalPlayerIds);
  } catch (err: any) {
    console.error('[getGlobalPerformanceOverviewCore Error]:', err);
    return getFallbackOverviewResult(err?.message || 'Error al obtener la visión global de rendimiento');
  }
}

export async function toggleTeamTrackingCore(
  teamId: string,
  enabled: boolean,
  deps?: PerformanceActionDeps
): Promise<{ success: boolean; enabledTeamIds?: string[]; error?: string }> {
  try {
    assertPerformanceServerOnly('toggleTeamTrackingCore');
    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authErr } = await resolveAuth();
    const authz = authorizePerformanceActor(context, authErr, PERFORMANCE_OPERATIONAL_WRITE_ROLES);
    if (!authz.ok) {
      return { success: false, error: authz.error };
    }

    if (!isValidUuid(teamId)) {
      return { success: false, error: 'Identificador de equipo inválido.' };
    }

    const { actor } = authz;
    const adminClient = (deps?.createAdminClient ?? createAdminClient)();

    // Verificar pertenencia al club, temporada activa 26/27 y asignación del entrenador
    const teamCheck = await verifyTeamOwnership(adminClient, {
      teamId,
      clubId: actor.clubId,
      actor,
    });
    if (!teamCheck.ok) {
      return { success: false, error: teamCheck.error };
    }

    const { data: activeClubTeams } = await adminClient
      .from('teams')
      .select('id')
      .eq('club_id', actor.clubId)
      .eq('season_id', ACTIVE_SEASON_ID)
      .neq('season_id', CLOSED_SEASON_ID);
    const activeClubTeamSet = new Set<string>((activeClubTeams || []).map((t: any) => t.id));
    activeClubTeamSet.add(teamCheck.team.id);

    const currentEnabled = (await getPerformanceTrackingTeamIds(actor.clubId, adminClient)).filter((id) =>
      activeClubTeamSet.has(id)
    );

    const updatedList = enabled
      ? Array.from(new Set([...currentEnabled, teamId]))
      : currentEnabled.filter((id) => id !== teamId);

    const saveRes = await setPerformanceTrackingTeamIds(actor.clubId, updatedList, adminClient);
    if (!saveRes.success) {
      return { success: false, error: saveRes.error };
    }

    return { success: true, enabledTeamIds: updatedList };
  } catch (err: any) {
    console.error('[toggleTeamTrackingCore Error]:', err);
    return { success: false, error: err?.message || 'Error al modificar configuración de equipo' };
  }
}

export async function dispatchPerformanceRemindersTestModeCore(
  params: {
    eventId: string;
    reminderType: 'WELLNESS_REMINDER' | 'SESSION_FEEDBACK_REMINDER';
  },
  deps?: PerformanceActionDeps
): Promise<{
  success: boolean;
  message: string;
  processedCount: number;
  eligibleCount: number;
  skippedCount: number;
  recipients: { playerName: string; recipientName: string; reason: string; eligible: boolean }[];
}> {
  const emptyFail = (message: string) => ({
    success: false,
    message,
    processedCount: 0,
    eligibleCount: 0,
    skippedCount: 0,
    recipients: [],
  });

  try {
    assertPerformanceServerOnly('dispatchPerformanceRemindersTestModeCore');
    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authErr } = await resolveAuth();
    const authz = authorizePerformanceActor(context, authErr, PERFORMANCE_ADMIN_STAFF_ROLES);
    if (!authz.ok) {
      return emptyFail(authz.error);
    }

    const { actor } = authz;
    const { eventId, reminderType } = params;

    if (!isValidUuid(eventId)) {
      return emptyFail('Identificador de sesión inválido.');
    }

    const adminClient = (deps?.createAdminClient ?? createAdminClient)();

    // SEC-04: Verificar propiedad de club, temporada activa 26/27 y asignación del coach
    const evCheck = await verifyEventOwnership(adminClient, {
      eventId,
      clubId: actor.clubId,
      actor,
    });
    if (!evCheck.ok) {
      return emptyFail(evCheck.error);
    }

    const { data: training } = await adminClient
      .from('team_events')
      .select('id, title, date, start_time, end_time, team_id, season_id')
      .eq('id', eventId)
      .eq('team_id', evCheck.team.id)
      .eq('season_id', ACTIVE_SEASON_ID)
      .neq('season_id', CLOSED_SEASON_ID)
      .maybeSingle();

    if (!training) {
      return emptyFail('Sesión no encontrada en la temporada activa.');
    }

    // SEC-01/03: Filtrar jugadores estrictamente por actor.clubId y el equipo verificado
    const { data: players } = await adminClient
      .from('players')
      .select(
        'id, club_id, first_name, last_name, tutor_id, user_auth_id, email, tutor_email, parent1_email, tutor:profiles!players_tutor_id_fkey(email)'
      )
      .eq('club_id', actor.clubId)
      .eq('team_id', training.team_id)
      .neq('status', 'inactive');

    const clubPlayers = (players || []).filter((p: any) => p && p.club_id === actor.clubId);
    const clubPlayerIds = clubPlayers.map((p: any) => p.id);

    const evalFn =
      deps?.evaluateReminderEligibility ??
      (await import('@/lib/performance/reminders-service')).evaluateReminderEligibility;

    const [
      { data: completedWellness },
      { data: completedFeedback },
      consentMap,
    ] = await Promise.all([
      clubPlayerIds.length > 0
        ? adminClient
            .from('player_daily_wellness')
            .select('player_id')
            .eq('club_id', actor.clubId)
            .eq('date', training.date)
            .in('player_id', clubPlayerIds)
        : Promise.resolve({ data: [] as any[] }),
      clubPlayerIds.length > 0
        ? adminClient
            .from('player_session_feedback')
            .select('player_id')
            .eq('club_id', actor.clubId)
            .eq('event_id', training.id)
            .in('player_id', clubPlayerIds)
        : Promise.resolve({ data: [] as any[] }),
      verifyBatchPlayersHealthCollectionConsent({
        clubId: actor.clubId,
        playerIds: clubPlayerIds,
        channel: reminderType === 'WELLNESS_REMINDER' ? 'hooper' : 'rpe',
        seasonId: training.season_id || ACTIVE_SEASON_ID,
        adminClient,
      }),
    ]);
    const completedWellnessIds = new Set((completedWellness || []).map((w: any) => w.player_id));
    const completedFeedbackIds = new Set((completedFeedback || []).map((f: any) => f.player_id));

    const isFormCompletedCheck =
      reminderType === 'WELLNESS_REMINDER' ? completedWellnessIds : completedFeedbackIds;

    const schedule = {
      eventId: training.id,
      date: training.date,
      startTime: training.start_time,
      endTime: training.end_time,
      title: training.title,
      teamId: training.team_id,
      teamName: evCheck.team.name || 'Equipo',
      clubId: actor.clubId,
    };

    const recipientLogs: any[] = [];
    let eligibleCount = 0;
    let skippedCount = 0;

    for (const p of clubPlayers) {
      const playerConsent = consentMap.get(p.id);
      const pInfo = {
        id: p.id,
        firstName: p.first_name,
        lastName: p.last_name,
        userAuthId: p.user_auth_id,
        tutorId: p.tutor_id,
        email: p.email,
        tutorEmail: (p.tutor as any)?.email || p.tutor_email || p.parent1_email,
      };

      const evalRes = evalFn({
        reminderType,
        schedule,
        player: pInfo,
        now: new Date(),
        isFormCompleted: isFormCompletedCheck.has(p.id),
        hasExplicitHealthConsent: playerConsent?.allowed === true,
        consentBlockReason: playerConsent?.reason,
      });

      const validRecipientId =
        evalRes.recipient?.userId &&
        (evalRes.recipient.userId === p.user_auth_id || evalRes.recipient.userId === p.tutor_id)
          ? evalRes.recipient.userId
          : null;

      if (evalRes.eligible) {
        eligibleCount++;
        if (evalRes.idempotencyKey && validRecipientId) {
          try {
            await adminClient.from('notification_deliveries').upsert(
              {
                user_id: validRecipientId,
                idempotency_key: `${evalRes.idempotencyKey}:TEST_LOCAL`,
                channel: 'IN_APP',
                status: 'SENT',
                sent_at: new Date().toISOString(),
              },
              { onConflict: 'idempotency_key' }
            );
          } catch {
            // ignore in sandbox
          }
        }
      } else {
        skippedCount++;
      }

      recipientLogs.push({
        playerName: `${p.first_name || ''} ${p.last_name || ''}`.trim(),
        recipientName: evalRes.recipient?.displayName || 'Sin destinatario',
        reason: evalRes.message || evalRes.reason,
        eligible: evalRes.eligible,
      });
    }

    return {
      success: true,
      message: `Simulación completada en local: ${eligibleCount} futbolistas recibirían el aviso de ${reminderType === 'WELLNESS_REMINDER' ? 'Hooper (3h antes)' : 'RPE (al finalizar)'}.`,
      processedCount: clubPlayers.length,
      eligibleCount,
      skippedCount,
      recipients: recipientLogs,
    };
  } catch (err: any) {
    console.error('[dispatchPerformanceRemindersTestModeCore Error]:', err);
    return emptyFail(err?.message || 'Error en la prueba de recordatorios');
  }
}

export interface UpdatePlayerSessionMinutesParams {
  eventId: string;
  playerId: string;
  minutes: number;
  notes?: string;
}

export interface UpdatePlayerSessionMinutesResult {
  success: boolean;
  message: string;
  updatedMinutes?: number;
  newLoad?: number | null;
  error?: string;
}

export async function updatePlayerSessionMinutesCore(
  params: UpdatePlayerSessionMinutesParams,
  deps?: PerformanceActionDeps
): Promise<UpdatePlayerSessionMinutesResult> {
  try {
    assertPerformanceServerOnly('updatePlayerSessionMinutesCore');
    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authError } = await resolveAuth();
    const authz = authorizePerformanceActor(context, authError, PERFORMANCE_OPERATIONAL_WRITE_ROLES);
    if (!authz.ok) {
      return { success: false, message: authz.error };
    }

    const { actor } = authz;
    const { eventId, playerId, minutes, notes } = params;

    if (!isValidUuid(eventId)) {
      return { success: false, message: 'Identificador de sesión inválido.' };
    }
    if (!isValidUuid(playerId)) {
      return { success: false, message: 'Identificador de jugador inválido.' };
    }
    if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 0 || minutes > 300) {
      return { success: false, message: 'Los minutos deben ser un número entre 0 y 300.' };
    }

    const cleanMinutes = Math.round(minutes);
    const adminClient = (deps?.createAdminClient ?? createAdminClient)();

    // 1. Verificar evento (club, temporada activa y coach asignado) ANTES de cualquier escritura
    const eventCheck = await verifyEventOwnership(adminClient, {
      eventId,
      clubId: actor.clubId,
      actor,
    });
    if (!eventCheck.ok) {
      return { success: false, message: eventCheck.error };
    }

    // 2. Verificar jugador (mismo club y asignado al equipo del evento en 26/27) ANTES de cualquier escritura
    const playerCheck = await verifyPlayerOwnership(adminClient, {
      playerId,
      clubId: actor.clubId,
      actor,
      requiredTeamId: eventCheck.event.team_id,
    });
    if (!playerCheck.ok) {
      return { success: false, message: playerCheck.error };
    }

    const clubId = actor.clubId;

    // 3. Obtener o crear métrica 'Minutos de Sesión' del club verificado
    let { data: minMetric } = await adminClient
      .from('club_metrics')
      .select('id')
      .eq('club_id', clubId)
      .eq('name', 'Minutos de Sesión')
      .maybeSingle();

    if (!minMetric) {
      const { data: newMin } = await adminClient
        .from('club_metrics')
        .insert({
          club_id: clubId,
          name: 'Minutos de Sesión',
          category: 'Carga Externa',
          type: 'number',
          unit: 'min',
          description: 'Minutos efectivos de participación en sesión de entrenamiento.',
        })
        .select('id')
        .single();
      minMetric = newMin;
    }

    if (minMetric?.id) {
      const { data: existingMin } = await adminClient
        .from('player_training_metrics')
        .select('id')
        .eq('event_id', eventId)
        .eq('player_id', playerId)
        .eq('metric_id', minMetric.id)
        .maybeSingle();

      if (existingMin) {
        await adminClient
          .from('player_training_metrics')
          .update({ value_number: cleanMinutes })
          .eq('id', existingMin.id)
          .eq('event_id', eventId)
          .eq('player_id', playerId);
      } else {
        await adminClient.from('player_training_metrics').insert({
          event_id: eventId,
          player_id: playerId,
          metric_id: minMetric.id,
          value_number: cleanMinutes,
        });
      }
    }

    let newLoad: number | null = null;
    if (!isGlobalHealthCollectionEmergencyStopped()) {
      const { data: existingFb } = await adminClient
        .from('player_session_feedback')
        .select('id, rpe')
        .eq('club_id', clubId)
        .eq('event_id', eventId)
        .eq('player_id', playerId)
        .maybeSingle();

      if (existingFb) {
        await adminClient
          .from('player_session_feedback')
          .update({
            minutes_played: cleanMinutes,
            comments: notes ? notes.trim() : undefined,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existingFb.id)
          .eq('club_id', clubId);

        if (typeof existingFb.rpe === 'number') {
          newLoad = existingFb.rpe * cleanMinutes;
        }
      }
    }
    // Nota de integridad (A-02): Si el jugador aún no ha enviado su evaluación RPE (existingFb es null),
    // NO se inserta una fila sin rpe en player_session_feedback (rpe es NOT NULL).
    // El ajuste de minutos del entrenador queda persistido de forma autoritativa en player_training_metrics ('Minutos de Sesión').

    return {
      success: true,
      message: `Minutos corregidos correctamente (${cleanMinutes}').`,
      updatedMinutes: cleanMinutes,
      newLoad,
    };
  } catch (err: any) {
    console.error('[updatePlayerSessionMinutesCore Error]:', err);
    return {
      success: false,
      message: err?.message || 'Error al actualizar los minutos de entrenamiento.',
    };
  }
}

export async function recordPlayerPhysicalTestCore(
  params: {
    playerId: string;
    testId: string;
    testName: string;
    category: PhysicalTestCategory;
    value: number;
    unit: string;
    protocol: string;
    evaluator: string;
    date?: string;
    notes?: string;
  },
  deps?: PerformanceActionDeps
): Promise<{ success: boolean; message: string; record?: PlayerPhysicalTestRecord }> {
  try {
    assertPerformanceServerOnly('recordPlayerPhysicalTestCore');
    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authErr } = await resolveAuth();
    const authz = authorizePerformanceActor(context, authErr, PERFORMANCE_OPERATIONAL_WRITE_ROLES);
    if (!authz.ok) {
      return { success: false, message: authz.error };
    }

    const { actor } = authz;

    if (params.category === 'antropometria' && isGlobalHealthCollectionEmergencyStopped()) {
      return {
        success: false,
        message:
          'El registro de antropometría pertenece al módulo de salud (bloqueado por protección de datos). Utiliza las baterías físicas operativas (velocidad, saltos, agilidad o fuerza).',
      };
    }

    if (params.category === 'antropometria' && !actor.isAdminOrStaff) {
      return {
        success: false,
        message: 'Permisos insuficientes: el registro antropométrico está reservado al personal autorizado.',
      };
    }

    if (!isValidUuid(params.playerId)) {
      return { success: false, message: 'Identificador de jugador inválido.' };
    }
    if (typeof params.value !== 'number' || !Number.isFinite(params.value) || params.value < 0) {
      return { success: false, message: 'El valor del test físico debe ser un número positivo válido.' };
    }
    if (!params.testName?.trim() || !params.testId?.trim()) {
      return { success: false, message: 'Identificador o nombre del test inválido.' };
    }
    if (params.date && !/^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
      return { success: false, message: 'Fecha de evaluación inválida.' };
    }

    const clubId = actor.clubId;
    const testDate = params.date || getSpainDateString(new Date());
    const adminClient = (deps?.createAdminClient ?? createAdminClient)();

    // 1. Verificar propiedad del jugador ANTES de crear métricas o sesiones
    const playerCheck = await verifyPlayerOwnership(adminClient, {
      playerId: params.playerId,
      clubId,
      actor,
    });
    if (!playerCheck.ok) {
      return { success: false, message: playerCheck.error };
    }
    const { player } = playerCheck;

    // 2. Resolver equipo activo del jugador en temporada 26/27 ANTES de cualquier escritura
    let resolvedTeamId = player.team_id;
    if (resolvedTeamId) {
      const teamCheck = await verifyTeamOwnership(adminClient, {
        teamId: resolvedTeamId,
        clubId,
        actor,
      });
      if (!teamCheck.ok) {
        resolvedTeamId = null;
      }
    }

    if (!resolvedTeamId) {
      const { data: pshActive } = await adminClient
        .from('player_season_history')
        .select('team_id')
        .eq('player_id', player.id)
        .eq('club_id', clubId)
        .eq('season_id', ACTIVE_SEASON_ID)
        .neq('season_id', CLOSED_SEASON_ID)
        .neq('status', 'inactive')
        .limit(1)
        .maybeSingle();

      if (pshActive?.team_id) {
        const teamCheck = await verifyTeamOwnership(adminClient, {
          teamId: pshActive.team_id,
          clubId,
          actor,
        });
        if (teamCheck.ok) {
          resolvedTeamId = teamCheck.team.id;
        }
      }
    }

    if (!resolvedTeamId) {
      return {
        success: false,
        message: 'El jugador no tiene un equipo activo autorizado en la temporada 26/27.',
      };
    }

    // 3. Todas las validaciones superadas -> obtener o crear métrica en club_metrics
    let { data: existingMetric } = await adminClient
      .from('club_metrics')
      .select('id, name')
      .eq('club_id', clubId)
      .eq('name', params.testName)
      .maybeSingle();

    let metricId = existingMetric?.id;
    if (!metricId) {
      const { data: newMetric, error: metricErr } = await adminClient
        .from('club_metrics')
        .insert({
          club_id: clubId,
          name: params.testName,
          category: params.category,
          type: 'number',
          unit: params.unit,
          description: params.protocol || `Batería de test físico (${params.testId})`,
        })
        .select('id')
        .single();

      if (metricErr || !newMetric) {
        return { success: false, message: 'No se pudo crear la métrica de test físico' };
      }
      metricId = newMetric.id;
    }

    // 4. Vincular o crear sesión de evaluación exclusivamente en temporada activa 26/27
    const { data: testEvent } = await adminClient
      .from('team_events')
      .select('id')
      .eq('team_id', resolvedTeamId)
      .eq('season_id', ACTIVE_SEASON_ID)
      .neq('season_id', CLOSED_SEASON_ID)
      .eq('date', testDate)
      .eq('event_type', 'Entrenamiento')
      .maybeSingle();

    let eventId = testEvent?.id;
    if (!eventId) {
      const { data: newEvent } = await adminClient
        .from('team_events')
        .insert({
          team_id: resolvedTeamId,
          title: `Evaluación de Rendimiento: ${params.testName}`,
          event_type: 'Entrenamiento',
          date: testDate,
          start_time: toSpainTimestamptz(testDate, '18:00'),
          end_time: toSpainTimestamptz(testDate, '19:30'),
          season_id: ACTIVE_SEASON_ID,
          notes: JSON.stringify({
            planning: {
              sessionType: 'Entrenamiento',
              objective: `Batería de Test Físico: ${params.testName}`,
              evaluatorOrCoach: params.evaluator || actor.fullName,
            },
          }),
        })
        .select('id')
        .single();
      eventId = newEvent?.id;
    }

    if (!eventId) {
      return { success: false, message: 'No se pudo vincular la sesión de evaluación' };
    }

    // 5. Upsert en player_training_metrics
    const { data: existingEntry } = await adminClient
      .from('player_training_metrics')
      .select('id, value_number')
      .eq('event_id', eventId)
      .eq('player_id', params.playerId)
      .eq('metric_id', metricId)
      .maybeSingle();

    const previousValue = existingEntry?.value_number ? Number(existingEntry.value_number) : null;
    const evaluatorName = params.evaluator || actor.fullName;
    const valueText = JSON.stringify({
      evaluator: evaluatorName,
      protocol: params.protocol,
      notes: params.notes || null,
      testId: params.testId,
    });

    if (existingEntry) {
      await adminClient
        .from('player_training_metrics')
        .update({
          value_number: params.value,
          value_text: valueText,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingEntry.id)
        .eq('player_id', params.playerId);
    } else {
      await adminClient.from('player_training_metrics').insert({
        event_id: eventId,
        player_id: params.playerId,
        metric_id: metricId,
        value_number: params.value,
        value_text: valueText,
      });
    }

    // 6. Antropometría en player_measurements (validación de propiedad verificada en servidor; RLS/club_id pendiente en BD)
    if (params.category === 'antropometria') {
      const { data: existingMeasure } = await adminClient
        .from('player_measurements')
        .select('id, height, weight, bmi')
        .eq('player_id', params.playerId)
        .eq('date', testDate)
        .maybeSingle();

      const isHeight =
        params.testId === 'anthropometry_height' ||
        params.testName.toLowerCase().includes('talla') ||
        params.testName.toLowerCase().includes('altura');
      const isWeight =
        params.testId === 'anthropometry_weight' || params.testName.toLowerCase().includes('peso');

      let h = existingMeasure?.height ? Number(existingMeasure.height) : null;
      let w = existingMeasure?.weight ? Number(existingMeasure.weight) : null;

      if (isHeight) h = params.value;
      if (isWeight) w = params.value;

      let bmi: number | null = null;
      if (h && w && h > 0) {
        const hMeters = h / 100;
        bmi = Number((w / (hMeters * hMeters)).toFixed(1));
      }

      if (existingMeasure) {
        await adminClient
          .from('player_measurements')
          .update({ height: h, weight: w, bmi })
          .eq('id', existingMeasure.id)
          .eq('player_id', params.playerId);
      } else {
        await adminClient.from('player_measurements').insert({
          player_id: params.playerId,
          date: testDate,
          height: h,
          weight: w,
          bmi,
        });
      }
    }

    const pctChange =
      previousValue && previousValue > 0
        ? Number((((params.value - previousValue) / previousValue) * 100).toFixed(1))
        : null;

    return {
      success: true,
      message: `Test ${params.testName} guardado correctamente (${params.value} ${params.unit}) para ${player.first_name || ''} ${player.last_name || ''}.`,
      record: {
        id: eventId,
        playerId: params.playerId,
        playerName: `${player.first_name || ''} ${player.last_name || ''}`.trim(),
        date: testDate,
        testId: params.testId,
        testName: params.testName,
        category: params.category,
        value: params.value,
        unit: params.unit,
        protocol: params.protocol,
        evaluator: evaluatorName,
        notes: params.notes,
        previousValue,
        percentageChange: pctChange,
      },
    };
  } catch (err: any) {
    console.error('[recordPlayerPhysicalTestCore Error]:', err);
    return { success: false, message: err?.message || 'Error al registrar el test físico' };
  }
}

export async function saveAdvancedSessionPlanningCore(
  params: {
    eventId?: string;
    teamId: string;
    title: string;
    sessionType: 'Entrenamiento' | 'Partido' | 'Gimnasio';
    date: string;
    startTime: string;
    endTime: string;
    plannedDurationMinutes: number;
    plannedRpe: number;
    objective: string;
    contents: string[];
    evaluatorOrCoach?: string;
    location?: string;
    coachNotes?: string;
  },
  deps?: PerformanceActionDeps
): Promise<{ success: boolean; message: string; savedEventId?: string }> {
  try {
    assertPerformanceServerOnly('saveAdvancedSessionPlanningCore');
    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authErr } = await resolveAuth();
    const authz = authorizePerformanceActor(context, authErr, PERFORMANCE_OPERATIONAL_WRITE_ROLES);
    if (!authz.ok) {
      return { success: false, message: authz.error };
    }

    const { actor } = authz;

    if (!isValidUuid(params.teamId)) {
      return { success: false, message: 'Identificador de equipo inválido.' };
    }
    if (params.eventId && !isValidUuid(params.eventId)) {
      return { success: false, message: 'Identificador de sesión inválido.' };
    }
    if (!params.title?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
      return { success: false, message: 'Título o fecha de sesión inválidos.' };
    }
    if (
      typeof params.plannedDurationMinutes !== 'number' ||
      !Number.isFinite(params.plannedDurationMinutes) ||
      params.plannedDurationMinutes <= 0 ||
      params.plannedDurationMinutes > 360
    ) {
      return { success: false, message: 'Duración planificada inválida.' };
    }

    const adminClient = (deps?.createAdminClient ?? createAdminClient)();

    // 1. Verificar equipo dentro del club del actor y temporada activa 26/27
    const teamCheck = await verifyTeamOwnership(adminClient, {
      teamId: params.teamId,
      clubId: actor.clubId,
      actor,
    });
    if (!teamCheck.ok) {
      return { success: false, message: teamCheck.error };
    }

    // 2. Si se actualiza un evento existente, verificar su pertenencia al mismo club, temporada 26/27 y equipo
    if (params.eventId) {
      const evCheck = await verifyEventOwnership(adminClient, {
        eventId: params.eventId,
        clubId: actor.clubId,
        actor,
      });
      if (!evCheck.ok) {
        return { success: false, message: evCheck.error };
      }
      if (evCheck.event.team_id !== params.teamId) {
        return {
          success: false,
          message: 'No está permitido reasignar una sesión a otro equipo mediante actualización.',
        };
      }
    }

    const cleanRpe = Math.max(0, Math.min(10, Math.round(params.plannedRpe * 10) / 10));
    const notesPayload = JSON.stringify({
      planning: {
        sessionType: params.sessionType,
        plannedDuration: Math.round(params.plannedDurationMinutes),
        plannedRpe: cleanRpe,
        objective: params.objective.trim(),
        contents: (params.contents || []).map((c) => c.trim()).filter(Boolean),
        evaluatorOrCoach: params.evaluatorOrCoach || actor.fullName,
      },
      coachNotes: params.coachNotes ? params.coachNotes.trim() : '',
    });

    const startIso = toSpainTimestamptz(params.date, params.startTime);
    const endIso = toSpainTimestamptz(params.date, params.endTime);

    let savedId: string;
    if (params.eventId) {
      const { error: updErr } = await adminClient
        .from('team_events')
        .update({
          title: params.title.trim(),
          event_type: params.sessionType === 'Partido' ? 'Partido' : 'Entrenamiento',
          date: params.date,
          start_time: startIso,
          end_time: endIso,
          duration: Math.round(params.plannedDurationMinutes),
          location: params.location || 'Polideportivo Municipal',
          notes: notesPayload,
          rsvp_reminder_sent: false,
        })
        .eq('id', params.eventId)
        .eq('team_id', params.teamId)
        .eq('season_id', ACTIVE_SEASON_ID);

      if (updErr) {
        return { success: false, message: `Error al actualizar sesión: ${updErr.message}` };
      }
      savedId = params.eventId;
    } else {
      const { data: newEv, error: insErr } = await adminClient
        .from('team_events')
        .insert({
          team_id: params.teamId,
          title: params.title.trim(),
          event_type: params.sessionType === 'Partido' ? 'Partido' : 'Entrenamiento',
          date: params.date,
          start_time: startIso,
          end_time: endIso,
          duration: Math.round(params.plannedDurationMinutes),
          location: params.location || 'Polideportivo Municipal',
          season_id: ACTIVE_SEASON_ID,
          notes: notesPayload,
          rsvp_reminder_sent: false,
        })
        .select('id')
        .single();

      if (insErr || !newEv) {
        return { success: false, message: `Error al crear sesión: ${insErr?.message || 'Error desconocido'}` };
      }
      savedId = newEv.id;
    }

    try {
      const schedFn =
        deps?.scheduleSessionQStashReminders ??
        (await import('@/lib/performance/qstash-service')).scheduleSessionQStashReminders;
      await schedFn(
        {
          id: savedId,
          date: params.date,
          startTime: params.startTime,
          clubId: actor.clubId,
          teamId: params.teamId,
          title: params.title.trim(),
        },
        adminClient
      );
    } catch (qsErr: any) {
      console.warn('[saveAdvancedSessionPlanningCore QStash]:', qsErr?.message || qsErr);
    }

    return {
      success: true,
      message: `Planificación de ${params.sessionType} guardada exitosamente (${Math.round(params.plannedDurationMinutes)}' - RPE previsto: ${cleanRpe}/10).`,
      savedEventId: savedId,
    };
  } catch (err: any) {
    console.error('[saveAdvancedSessionPlanningCore Error]:', err);
    return { success: false, message: err?.message || 'Error al guardar la planificación' };
  }
}

export async function cancelPlannedSessionCore(
  eventId: string,
  deps?: PerformanceActionDeps
): Promise<{ success: boolean; message: string }> {
  try {
    assertPerformanceServerOnly('cancelPlannedSessionCore');
    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authError } = await resolveAuth();
    const authz = authorizePerformanceActor(context, authError, PERFORMANCE_OPERATIONAL_WRITE_ROLES);
    if (!authz.ok) {
      return { success: false, message: authz.error };
    }

    if (!isValidUuid(eventId)) {
      return { success: false, message: 'Identificador de sesión inválido.' };
    }

    const { actor } = authz;
    const adminClient = (deps?.createAdminClient ?? createAdminClient)();

    // SEC-01/SEC-04: Verificar propiedad de club, temporada activa 26/27 y asignación del coach antes de cancelar/eliminar
    const evCheck = await verifyEventOwnership(adminClient, {
      eventId,
      clubId: actor.clubId,
      actor,
    });
    if (!evCheck.ok) {
      return { success: false, message: evCheck.error };
    }

    try {
      const cancelFn =
        deps?.cancelSessionQStashReminders ??
        (await import('@/lib/performance/qstash-service')).cancelSessionQStashReminders;
      await cancelFn(eventId, actor.clubId, adminClient);
    } catch (qsErr: any) {
      console.warn('[cancelPlannedSessionCore QStash]:', qsErr?.message || qsErr);
    }

    const { error: delErr } = await adminClient
      .from('team_events')
      .delete()
      .eq('id', eventId)
      .eq('team_id', evCheck.event.team_id)
      .eq('season_id', ACTIVE_SEASON_ID);

    if (delErr) {
      return { success: false, message: `Error al eliminar sesión: ${delErr.message}` };
    }

    return { success: true, message: 'Sesión y avisos programados cancelados exitosamente.' };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Error al cancelar sesión' };
  }
}

export async function executeAutomationDispatchSimulatedCore(
  params: {
    targetSessionId?: string;
    reminderType?: 'WELLNESS_REMINDER' | 'SESSION_FEEDBACK_REMINDER' | 'ALL';
  },
  deps?: PerformanceActionDeps
): Promise<{
  success: boolean;
  message: string;
  summary: AutomationRunSummary;
}> {
  try {
    assertPerformanceServerOnly('executeAutomationDispatchSimulatedCore');
    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authErr } = await resolveAuth();
    const authz = authorizePerformanceActor(context, authErr, PERFORMANCE_ADMIN_STAFF_ROLES);
    if (!authz.ok) {
      return {
        success: false,
        message: authz.error,
        summary: emptyAutomationSummary(),
      };
    }

    const { actor } = authz;
    const clubId = actor.clubId;
    const adminClient = (deps?.createAdminClient ?? createAdminClient)();
    const todayISO = getSpainDateString(new Date());

    // Obtener equipos autorizados del club en temporada activa 26/27
    const { data: clubTeams } = await adminClient
      .from('teams')
      .select('id, name, club_id, season_id, coach_id')
      .eq('club_id', clubId)
      .eq('season_id', ACTIVE_SEASON_ID)
      .neq('season_id', CLOSED_SEASON_ID);

    const activeClubTeams = (clubTeams || []).filter(
      (t: any) => t.club_id === clubId && t.season_id === ACTIVE_SEASON_ID && t.season_id !== CLOSED_SEASON_ID
    );

    let allowedTeams = activeClubTeams;
    if (!actor.isAdminOrStaff) {
      const coachTeamIds = await getCoachAssignedTeamIds(adminClient, actor.userId, clubId);
      allowedTeams = activeClubTeams.filter(
        (t: any) => coachTeamIds.has(t.id) || t.coach_id === actor.userId
      );
    }

    const allowedTeamMap = new Map<string, any>(allowedTeams.map((t: any) => [t.id, t]));
    const allowedTeamIds = Array.from(allowedTeamMap.keys());

    let sessions: any[] = [];
    if (params.targetSessionId) {
      if (!isValidUuid(params.targetSessionId)) {
        return {
          success: false,
          message: 'Identificador de sesión inválido.',
          summary: emptyAutomationSummary(),
        };
      }

      // SEC-04: Fail-closed si targetSessionId pertenece a otro club, temporada 25/26 o equipo no autorizado
      const evCheck = await verifyEventOwnership(adminClient, {
        eventId: params.targetSessionId,
        clubId,
        actor,
      });
      if (!evCheck.ok) {
        return {
          success: false,
          message: evCheck.error,
          summary: emptyAutomationSummary(),
        };
      }

      const { data: verifiedEv } = await adminClient
        .from('team_events')
        .select('id, title, date, start_time, end_time, event_type, team_id, season_id')
        .eq('id', params.targetSessionId)
        .eq('team_id', evCheck.event.team_id)
        .eq('season_id', ACTIVE_SEASON_ID)
        .neq('season_id', CLOSED_SEASON_ID)
        .maybeSingle();

      if (!verifiedEv) {
        return {
          success: false,
          message: 'Sesión no encontrada en la temporada activa 26/27.',
          summary: emptyAutomationSummary(),
        };
      }

      sessions = [{ ...verifiedEv, teamName: evCheck.team.name || 'Equipo' }];
    } else if (allowedTeamIds.length > 0) {
      const { data: todaySessions } = await adminClient
        .from('team_events')
        .select('id, title, date, start_time, end_time, event_type, team_id, season_id')
        .in('team_id', allowedTeamIds)
        .eq('date', todayISO)
        .eq('season_id', ACTIVE_SEASON_ID)
        .neq('season_id', CLOSED_SEASON_ID);

      sessions = (todaySessions || [])
        .filter((s: any) => allowedTeamMap.has(s.team_id) && s.season_id === ACTIVE_SEASON_ID)
        .map((s: any) => ({ ...s, teamName: allowedTeamMap.get(s.team_id)?.name || 'Equipo' }));
    }

    const candidates: AutomationCandidate[] = [];
    let eligibleCount = 0;
    let skippedCompleted = 0;
    let skippedNoConsent = 0;
    let skippedOutsideWindow = 0;
    let skippedAlreadySent = 0;
    let skippedMissingSchedule = 0;
    let skippedNoRecipient = 0;

    for (const sess of sessions) {
      const { data: players } = await adminClient
        .from('players')
        .select(
          'id, club_id, first_name, last_name, dorsal, tutor_id, user_auth_id, email, parent1_email, consent_rgpd_at, gdpr_consent, privacy_policy_accepted'
        )
        .eq('club_id', clubId)
        .eq('team_id', sess.team_id)
        .neq('status', 'inactive');

      const clubPlayers = (players || []).filter((p: any) => p && p.club_id === clubId);
      const clubPlayerIds = clubPlayers.map((p: any) => p.id);
      const validRecipientUserIds = new Set<string>();
      for (const p of clubPlayers) {
        if (isValidUuid(p.user_auth_id)) validRecipientUserIds.add(p.user_auth_id);
        if (isValidUuid(p.tutor_id)) validRecipientUserIds.add(p.tutor_id);
      }

      const [
        { data: completedWellness },
        { data: completedFeedback },
        { data: existingDeliveries },
        sessConsentMap,
      ] = await Promise.all([
        clubPlayerIds.length > 0
          ? adminClient
              .from('player_daily_wellness')
              .select('player_id')
              .eq('club_id', clubId)
              .eq('date', sess.date)
              .in('player_id', clubPlayerIds)
          : Promise.resolve({ data: [] as any[] }),
        clubPlayerIds.length > 0
          ? adminClient
              .from('player_session_feedback')
              .select('player_id')
              .eq('club_id', clubId)
              .eq('event_id', sess.id)
              .in('player_id', clubPlayerIds)
          : Promise.resolve({ data: [] as any[] }),
        validRecipientUserIds.size > 0
          ? adminClient
              .from('notification_deliveries')
              .select('idempotency_key')
              .in('user_id', Array.from(validRecipientUserIds))
              .like('idempotency_key', `%:${sess.id}:%`)
          : Promise.resolve({ data: [] as any[] }),
        verifyBatchPlayersHealthCollectionConsent({
          clubId,
          playerIds: clubPlayerIds,
          channel: 'hooper',
          seasonId: sess.season_id || ACTIVE_SEASON_ID,
          adminClient,
        }),
      ]);

      const wellCompletedSet = new Set((completedWellness || []).map((w: any) => w.player_id));
      const rpeCompletedSet = new Set((completedFeedback || []).map((f: any) => f.player_id));
      const deliveredKeys = new Set((existingDeliveries || []).map((d: any) => d.idempotency_key));

      const schedule = {
        eventId: sess.id,
        date: sess.date,
        startTime: sess.start_time,
        endTime: sess.end_time,
        title: sess.title,
        teamId: sess.team_id,
        teamName: sess.teamName || 'Equipo',
        clubId,
        sessionType: (sess.event_type === 'Partido' ? 'Partido' : 'Entrenamiento') as any,
      };

      for (const p of clubPlayers) {
        const hasConsent = hasPlayerRgpdConsent({
          ...p,
          verifiedHooperRpeConsent: sessConsentMap.get(p.id)?.allowed === true,
        });
        const pInfo = {
          id: p.id,
          firstName: p.first_name,
          lastName: p.last_name,
          userAuthId: p.user_auth_id,
          tutorId: p.tutor_id,
          email: p.email,
          tutorEmail: p.parent1_email,
          parent1Email: p.parent1_email,
          dorsal: p.dorsal,
          attendanceStatus: 'presente',
          isConfirmedAttendance: true,
          hasRgpdConsent: hasConsent,
        };

        if (!params.reminderType || params.reminderType === 'WELLNESS_REMINDER' || params.reminderType === 'ALL') {
          const isSent = Array.from(deliveredKeys).some((k: any) => String(k).includes(`wellness:${sess.id}:${p.id}`));
          const c = evaluateAutomationCandidate({
            schedule,
            player: pInfo,
            reminderType: 'WELLNESS_REMINDER',
            isFormCompleted: wellCompletedSet.has(p.id),
            alreadySent: isSent,
          });
          candidates.push(c);

          if (c.isEligible) {
            eligibleCount++;
            if (c.idempotencyKey && c.recipientUserId && validRecipientUserIds.has(c.recipientUserId)) {
              await adminClient.from('notification_deliveries').upsert(
                {
                  user_id: c.recipientUserId,
                  idempotency_key: `${c.idempotencyKey}:TEST_SIMULATION`,
                  channel: 'IN_APP',
                  status: 'SENT',
                  provider: 'simulated-local',
                  sent_at: new Date().toISOString(),
                },
                { onConflict: 'idempotency_key' }
              );
            }
          } else if (c.skipReason?.includes('consentimiento')) skippedNoConsent++;
          else if (c.skipReason?.includes('completado')) skippedCompleted++;
          else if (c.skipReason?.includes('despachado')) skippedAlreadySent++;
          else if (c.skipReason?.includes('ventana')) skippedOutsideWindow++;
          else if (c.skipReason?.includes('horario')) skippedMissingSchedule++;
          else if (c.skipReason?.includes('destinatario')) skippedNoRecipient++;
        }

        if (
          !params.reminderType ||
          params.reminderType === 'SESSION_FEEDBACK_REMINDER' ||
          params.reminderType === 'ALL'
        ) {
          const isSent = Array.from(deliveredKeys).some((k: any) => String(k).includes(`rpe:${sess.id}:${p.id}`));
          const c = evaluateAutomationCandidate({
            schedule,
            player: pInfo,
            reminderType: 'SESSION_FEEDBACK_REMINDER',
            isFormCompleted: rpeCompletedSet.has(p.id),
            alreadySent: isSent,
          });
          candidates.push(c);

          if (c.isEligible) {
            eligibleCount++;
            if (c.idempotencyKey && c.recipientUserId && validRecipientUserIds.has(c.recipientUserId)) {
              await adminClient.from('notification_deliveries').upsert(
                {
                  user_id: c.recipientUserId,
                  idempotency_key: `${c.idempotencyKey}:TEST_SIMULATION`,
                  channel: 'IN_APP',
                  status: 'SENT',
                  provider: 'simulated-local',
                  sent_at: new Date().toISOString(),
                },
                { onConflict: 'idempotency_key' }
              );
            }
          } else if (c.skipReason?.includes('consentimiento')) skippedNoConsent++;
          else if (c.skipReason?.includes('completado')) skippedCompleted++;
          else if (c.skipReason?.includes('despachado')) skippedAlreadySent++;
          else if (c.skipReason?.includes('ventana')) skippedOutsideWindow++;
          else if (c.skipReason?.includes('horario')) skippedMissingSchedule++;
          else if (c.skipReason?.includes('destinatario')) skippedNoRecipient++;
        }
      }
    }

    const summary: AutomationRunSummary = {
      runTimestamp: new Date().toISOString(),
      isDryRun: true,
      totalEvaluated: candidates.length,
      eligibleCount,
      skippedCompleted,
      skippedNoConsent,
      skippedOutsideWindow,
      skippedAlreadySent,
      skippedMissingSchedule,
      skippedNoRecipient,
      sentInAppCount: eligibleCount,
      sentEmailCount: eligibleCount,
      sentPushCount: eligibleCount,
      failedCount: 0,
      candidates,
    };

    return {
      success: true,
      message: `Simulación de automatización finalizada: ${eligibleCount} futbolistas recibirían avisos. ${candidates.length - eligibleCount} omitidos por filtros de seguridad y RGPD.`,
      summary,
    };
  } catch (err: any) {
    console.error('[executeAutomationDispatchSimulatedCore Error]:', err);
    return {
      success: false,
      message: err?.message || 'Error ejecutando la simulación de automatización',
      summary: emptyAutomationSummary(),
    };
  }
}

export async function getAcwrConfigCore(
  seasonIdOrDeps?: string | PerformanceActionDeps,
  possibleDeps?: PerformanceActionDeps
): Promise<{
  success: boolean;
  config: AcwrThresholdConfig;
  auditHistory: AcwrAuditEntry[];
  error?: string;
}> {
  try {
    assertPerformanceServerOnly('getAcwrConfigCore');
    const seasonId = typeof seasonIdOrDeps === 'string' ? seasonIdOrDeps : undefined;
    const deps = typeof seasonIdOrDeps === 'object' ? seasonIdOrDeps : possibleDeps;

    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authErr } = await resolveAuth();
    const authz = authorizePerformanceActor(context, authErr, PERFORMANCE_READ_ROLES);
    if (!authz.ok) {
      return {
        success: false,
        config: DEFAULT_ACWR_THRESHOLDS,
        auditHistory: [],
        error: authz.error,
      };
    }

    const adminClient = (deps?.createAdminClient ?? createAdminClient)();
    const result = await getClubAcwrConfig(authz.actor.clubId, seasonId || ACTIVE_SEASON_ID, adminClient);

    return {
      success: true,
      config: result.config,
      auditHistory: result.auditHistory,
    };
  } catch (err: any) {
    console.error('[getAcwrConfigCore Error]:', err);
    return {
      success: false,
      config: DEFAULT_ACWR_THRESHOLDS,
      auditHistory: [],
      error: err?.message || 'Error al obtener la configuración ACWR',
    };
  }
}

export async function saveAcwrConfigCore(
  newConfig: AcwrThresholdConfig,
  reason?: string,
  seasonIdOrDeps?: string | PerformanceActionDeps,
  possibleDeps?: PerformanceActionDeps
): Promise<{
  success: boolean;
  config?: AcwrThresholdConfig;
  auditHistory?: AcwrAuditEntry[];
  error?: string;
  message?: string;
}> {
  try {
    assertPerformanceServerOnly('saveAcwrConfigCore');
    const seasonId = typeof seasonIdOrDeps === 'string' ? seasonIdOrDeps : undefined;
    const deps = typeof seasonIdOrDeps === 'object' ? seasonIdOrDeps : possibleDeps;

    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authErr } = await resolveAuth();
    const authz = authorizePerformanceActor(context, authErr, PERFORMANCE_CONFIG_ROLES);
    if (!authz.ok) {
      return { success: false, error: authz.error };
    }

    const { actor } = authz;
    const rpcClient = deps?.createServerClient
      ? await deps.createServerClient()
      : deps?.createAdminClient
      ? deps.createAdminClient()
      : await createServerSupabaseClient();
    const authorRole = resolveAuthorRoleLabel(actor.allRoles);

    const res = await saveClubAcwrConfig(
      actor.clubId,
      newConfig,
      { id: actor.userId, name: actor.fullName, role: authorRole },
      reason,
      seasonId || ACTIVE_SEASON_ID,
      rpcClient
    );

    if (!res.success) {
      return { success: false, error: res.error };
    }

    return {
      success: true,
      message: 'Umbrales ACWR actualizados y auditados correctamente.',
      config: res.config,
      auditHistory: res.auditHistory,
    };
  } catch (err: any) {
    console.error('[saveAcwrConfigCore Error]:', err);
    return {
      success: false,
      error: err?.message || 'Error al persistir la configuración ACWR',
    };
  }
}

export async function getSessionLoadConfigCore(
  teamId?: string,
  seasonIdOrDeps?: string | PerformanceActionDeps,
  possibleDeps?: PerformanceActionDeps
): Promise<{
  success: boolean;
  config: SessionLoadConfig;
  auditHistory: SessionLoadAuditEntry[];
  error?: string;
}> {
  try {
    assertPerformanceServerOnly('getSessionLoadConfigCore');
    const seasonId = typeof seasonIdOrDeps === 'string' ? seasonIdOrDeps : undefined;
    const deps = typeof seasonIdOrDeps === 'object' ? seasonIdOrDeps : possibleDeps;

    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authErr } = await resolveAuth();
    const authz = authorizePerformanceActor(context, authErr, PERFORMANCE_READ_ROLES);
    if (!authz.ok) {
      return {
        success: false,
        config: DEFAULT_SESSION_LOAD_CONFIG,
        auditHistory: [],
        error: authz.error,
      };
    }

    const { actor } = authz;
    const adminClient = (deps?.createAdminClient ?? createAdminClient)();
    const scopedTeamId = teamId && teamId !== 'all' ? teamId : undefined;

    if (scopedTeamId) {
      const teamCheck = await verifyTeamOwnership(adminClient, {
        teamId: scopedTeamId,
        clubId: actor.clubId,
        actor,
      });
      if (!teamCheck.ok) {
        return {
          success: false,
          config: DEFAULT_SESSION_LOAD_CONFIG,
          auditHistory: [],
          error: teamCheck.error,
        };
      }
    }

    const result = await getClubSessionLoadConfig(actor.clubId, scopedTeamId, seasonId || ACTIVE_SEASON_ID, adminClient);

    return {
      success: true,
      config: result.config,
      auditHistory: result.auditHistory,
    };
  } catch (err: any) {
    console.error('[getSessionLoadConfigCore Error]:', err);
    return {
      success: false,
      config: DEFAULT_SESSION_LOAD_CONFIG,
      auditHistory: [],
      error: err?.message || 'Error al obtener las referencias de carga por sesión',
    };
  }
}

export async function saveSessionLoadConfigCore(
  newConfig: SessionLoadConfig,
  reason?: string,
  teamId?: string,
  seasonIdOrDeps?: string | PerformanceActionDeps,
  possibleDeps?: PerformanceActionDeps
): Promise<{
  success: boolean;
  config?: SessionLoadConfig;
  auditHistory?: SessionLoadAuditEntry[];
  error?: string;
  message?: string;
}> {
  try {
    assertPerformanceServerOnly('saveSessionLoadConfigCore');
    const seasonId = typeof seasonIdOrDeps === 'string' ? seasonIdOrDeps : undefined;
    const deps = typeof seasonIdOrDeps === 'object' ? seasonIdOrDeps : possibleDeps;

    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authErr } = await resolveAuth();
    const authz = authorizePerformanceActor(context, authErr, PERFORMANCE_CONFIG_ROLES);
    if (!authz.ok) {
      return { success: false, error: authz.error };
    }

    const { actor } = authz;
    const adminClient = (deps?.createAdminClient ?? createAdminClient)();
    const scopedTeamId = teamId && teamId !== 'all' ? teamId : undefined;

    if (scopedTeamId) {
      const teamCheck = await verifyTeamOwnership(adminClient, {
        teamId: scopedTeamId,
        clubId: actor.clubId,
        actor,
      });
      if (!teamCheck.ok) {
        return { success: false, error: teamCheck.error };
      }
    }

    const authorRole = resolveAuthorRoleLabel(actor.allRoles);
    const rpcClient = deps?.createServerClient
      ? await deps.createServerClient()
      : deps?.createAdminClient
      ? deps.createAdminClient()
      : await createServerSupabaseClient();
    const res = await saveClubSessionLoadConfig(
      actor.clubId,
      newConfig,
      { id: actor.userId, name: actor.fullName, role: authorRole },
      reason,
      scopedTeamId,
      seasonId || ACTIVE_SEASON_ID,
      rpcClient
    );

    if (!res.success) {
      return { success: false, error: res.error };
    }

    return {
      success: true,
      message: 'Referencias de carga por sesión (UA) actualizadas y auditadas correctamente.',
      config: res.config,
      auditHistory: res.auditHistory,
    };
  } catch (err: any) {
    console.error('[saveSessionLoadConfigCore Error]:', err);
    return {
      success: false,
      error: err?.message || 'Error al persistir las referencias de carga por sesión',
    };
  }
}

export async function getTeamHealthCollectionConfigCore(
  seasonIdOrDeps?: string | PerformanceActionDeps,
  possibleDeps?: PerformanceActionDeps
): Promise<{
  success: boolean;
  emergencyStopped: boolean;
  teams: TeamHealthCollectionConfigItem[];
  auditHistory: TeamHealthCollectionAuditEntry[];
  error?: string;
}> {
  try {
    assertPerformanceServerOnly('getTeamHealthCollectionConfigCore');
    const seasonId = typeof seasonIdOrDeps === 'string' ? seasonIdOrDeps : undefined;
    const deps = typeof seasonIdOrDeps === 'object' ? seasonIdOrDeps : possibleDeps;

    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authErr } = await resolveAuth();
    const authz = authorizePerformanceActor(context, authErr, PERFORMANCE_READ_ROLES);
    if (!authz.ok) {
      return {
        success: false,
        emergencyStopped: true,
        teams: [],
        auditHistory: [],
        error: authz.error,
      };
    }

    const adminClient = (deps?.createAdminClient ?? createAdminClient)();
    const res = await getClubTeamHealthCollectionConfigs(
      authz.actor.clubId,
      seasonId || ACTIVE_SEASON_ID,
      adminClient
    );

    return {
      success: true,
      emergencyStopped: res.emergencyStopped,
      teams: res.teams,
      auditHistory: res.auditHistory,
    };
  } catch (err: any) {
    console.error('[getTeamHealthCollectionConfigCore Error]:', err);
    return {
      success: false,
      emergencyStopped: true,
      teams: [],
      auditHistory: [],
      error: err?.message || 'Error al obtener la configuración de recogida Hooper/RPE por equipo',
    };
  }
}

export async function saveTeamHealthCollectionConfigCore(
  teamId: string,
  hooperEnabled: boolean,
  rpeEnabled: boolean,
  reason: string,
  dpoAuthorizationRef?: string | null,
  seasonIdOrDeps?: string | PerformanceActionDeps,
  possibleDeps?: PerformanceActionDeps
): Promise<{
  success: boolean;
  emergencyStopped?: boolean;
  teams?: TeamHealthCollectionConfigItem[];
  auditHistory?: TeamHealthCollectionAuditEntry[];
  error?: string;
  message?: string;
}> {
  try {
    assertPerformanceServerOnly('saveTeamHealthCollectionConfigCore');
    const seasonId = typeof seasonIdOrDeps === 'string' ? seasonIdOrDeps : undefined;
    const deps = typeof seasonIdOrDeps === 'object' ? seasonIdOrDeps : possibleDeps;

    const resolveAuth = deps?.getAuthenticatedContext ?? getAuthenticatedContext;
    const { context, error: authErr } = await resolveAuth();
    const authz = authorizePerformanceActor(context, authErr, PERFORMANCE_CONFIG_ROLES);
    if (!authz.ok) {
      return { success: false, error: authz.error };
    }

    const { actor } = authz;
    const adminClient = (deps?.createAdminClient ?? createAdminClient)();
    const teamCheck = await verifyTeamOwnership(adminClient, {
      teamId,
      clubId: actor.clubId,
      actor,
    });
    if (!teamCheck.ok) {
      return { success: false, error: teamCheck.error };
    }

    const rpcClient = deps?.createServerClient
      ? await deps.createServerClient()
      : deps?.createAdminClient
      ? deps.createAdminClient()
      : await createServerSupabaseClient();

    const res = await saveClubTeamHealthCollectionConfig(
      actor.clubId,
      teamId,
      hooperEnabled,
      rpeEnabled,
      reason,
      dpoAuthorizationRef,
      seasonId || ACTIVE_SEASON_ID,
      rpcClient
    );

    if (!res.success) {
      return { success: false, error: res.error };
    }

    return {
      success: true,
      message: 'Configuración de recogida Hooper/RPE actualizada y auditada correctamente.',
      emergencyStopped: res.emergencyStopped,
      teams: res.teams,
      auditHistory: res.auditHistory,
    };
  } catch (err: any) {
    console.error('[saveTeamHealthCollectionConfigCore Error]:', err);
    return {
      success: false,
      error: err?.message || 'Error al persistir la configuración de recogida Hooper/RPE',
    };
  }
}
