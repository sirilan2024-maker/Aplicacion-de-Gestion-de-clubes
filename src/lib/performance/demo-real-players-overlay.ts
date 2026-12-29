import type {
  CategoryEvolutionSummary,
  GlobalPerformanceOverviewResult,
  GlobalPlayerPerformanceCard,
  PlayerDiscomfortIncident,
  PlayerTrainingHistoryEntry,
  PlayerWellnessRecord,
  TrainingReminderStatusItem,
  WeeklyReportSummary,
} from './performance-types';

export const DEMO_REAL_CLUB_MODE_ID = 'demo-real-club';
export const DEMO_DATA_TAG = 'DEMOSTRACIÓN / DATOS FICTICIOS';

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function shiftDateIso(baseDate: string, daysDelta: number): string {
  const d = new Date(`${baseDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return baseDate;
  d.setUTCDate(d.getUTCDate() + daysDelta);
  return d.toISOString().slice(0, 10);
}

const DEMO_DISCOMFORT_ZONES = [
  'Isquiotibiales (Muslo post.)',
  'Cuádriceps derecho',
  'Aductor izquierdo',
  'Gemelo / Sóleo',
  'Tobillo derecho',
];

/**
 * Genera una capa de demostración en memoria sobre las fichas REALES (temporada 2026/27)
 * sin modificar la base de datos oficial ni generar consentimientos/notificaciones.
 */
export function buildDemoRealPlayersOverview(
  baseData: GlobalPerformanceOverviewResult,
  options?: {
    referenceDate?: string;
    teamId?: string;
    positionFilter?: string;
  }
): GlobalPerformanceOverviewResult {
  const refDate = options?.referenceDate || baseData.referenceDate || new Date().toISOString().slice(0, 10);
  const teamFilter =
    options?.teamId &&
    options.teamId !== 'all' &&
    options.teamId !== DEMO_REAL_CLUB_MODE_ID &&
    options.teamId !== 'demo-senior'
      ? options.teamId
      : null;
  const posFilter =
    options?.positionFilter && options.positionFilter !== 'all' ? options.positionFilter : null;

  const acwrLower = baseData.acwrConfig?.lowerThreshold ?? 0.8;
  const acwrUpper = baseData.acwrConfig?.upperThreshold ?? 1.3;
  const acwrWarning = baseData.acwrConfig?.warningThreshold ?? 1.5;
  const acwrPriority = baseData.acwrConfig?.priorityThreshold ?? 1.75;

  const filteredBasePlayers = baseData.players.filter((p) => {
    if (teamFilter && p.teamId !== teamFilter) return false;
    if (posFilter && p.canonicalPosition !== posFilter) return false;
    return true;
  });

  const overlaidPlayers: GlobalPlayerPerformanceCard[] = filteredBasePlayers.map((player) => {
    const seed = hashSeed(`${player.id}:${refDate}`);
    const profileBucket = seed % 10; // 0-5 apto, 6-7 seguimiento, 8 precaucion, 9 no_disponible

    const sleep = profileBucket >= 8 ? 4 + (seed % 2) : 2 + (seed % 2);
    const fatigue = profileBucket >= 8 ? 5 + (seed % 2) : 2 + ((seed >> 2) % 3);
    const soreness = profileBucket >= 8 ? 5 + ((seed >> 3) % 2) : 2 + ((seed >> 4) % 3);
    const stress = profileBucket === 9 ? 5 : 2 + ((seed >> 5) % 2);
    const mood = 2 + ((seed >> 6) % 3);
    const hooperScore = sleep + fatigue + soreness + stress;

    const hasDiscomfort = profileBucket >= 8;
    const discomfortZone = hasDiscomfort
      ? DEMO_DISCOMFORT_ZONES[seed % DEMO_DISCOMFORT_ZONES.length]
      : null;
    const discomfortIntensity = hasDiscomfort ? (profileBucket === 9 ? 7 : 4) : null;
    const discomfortNotes = hasDiscomfort
      ? `[${DEMO_DATA_TAG}] Molestia muscular simulada para validación visual de flujo.`
      : null;

    const wellnessHistory: PlayerWellnessRecord[] = [0, -1, -2, -3, -4].map((delta, idx) => {
      const s = Math.max(1, Math.min(7, sleep + (idx % 2 === 0 ? 0 : -1)));
      const f = Math.max(1, Math.min(7, fatigue - (idx > 1 ? 1 : 0)));
      const so = Math.max(1, Math.min(7, soreness - (idx > 2 ? 1 : 0)));
      const st = Math.max(1, Math.min(7, stress));
      return {
        id: `demo-real-well-${player.id}-${idx}`,
        date: shiftDateIso(refDate, delta),
        sleepQuality: s,
        fatigue: f,
        soreness: so,
        stress: st,
        mood,
        totalScore: s + f + so + st,
        hasDiscomfort: idx === 0 ? hasDiscomfort : false,
        discomfortZone: idx === 0 ? discomfortZone : null,
        discomfortIntensity: idx === 0 ? discomfortIntensity : null,
        discomfortNotes: idx === 0 ? discomfortNotes : null,
      };
    });

    const discomfortHistory: PlayerDiscomfortIncident[] = hasDiscomfort
      ? [
          {
            id: `demo-real-inc-${player.id}`,
            date: refDate,
            bodyZone: discomfortZone!,
            intensity: discomfortIntensity!,
            description: discomfortNotes!,
            timing: 'previa',
            isRedacted: false,
          },
        ]
      : [];

    const baseMins = 70 + (seed % 20);
    const rpeToday = profileBucket === 9 ? 9 : profileBucket === 8 ? 8 : 5 + (seed % 3);
    const trainingHistory: PlayerTrainingHistoryEntry[] = [0, -2, -4, -6, -8].map((delta, idx) => {
      const mins = idx === 0 ? baseMins : 65 + ((seed + idx * 7) % 25);
      const rpeVal = idx === 0 ? rpeToday : Math.max(3, Math.min(9, rpeToday - (idx % 3)));
      const isCoachFallback = idx === 1 && profileBucket % 2 === 1;
      const entryDate = shiftDateIso(refDate, delta);
      return {
        eventId: `demo-real-evt-${player.teamId}-${idx}`,
        date: entryDate,
        title:
          idx === 2
            ? `[DEMOSTRACIÓN] Partido Oficial — ${player.teamName}`
            : `[DEMOSTRACIÓN] Sesión Técnico-Táctica — ${player.teamName}`,
        eventType: idx === 2 ? 'Partido' : 'Entrenamiento',
        rpe: rpeVal,
        minutes: mins,
        load: rpeVal * mins,
        attendanceStatus: 'presente',
        rpeSource: isCoachFallback ? 'coach_fallback' : 'player',
        rpeRecordedBy: isCoachFallback
          ? 'Entrenador Principal (DEMOSTRACIÓN / DATOS FICTICIOS)'
          : `${player.fullName} (DEMOSTRACIÓN)`,
        rpeRecordedAt: `${entryDate}T20:15:00Z`,
        isDemo: true,
      };
    });

    const acuteLoad = trainingHistory.slice(0, 3).reduce((acc, e) => acc + (e.load || 0), 0);
    const chronicBase = Math.max(850, Math.round(acuteLoad / (profileBucket === 9 ? 1.78 : profileBucket === 8 ? 1.54 : profileBucket >= 6 ? 1.36 : 1.05)));
    const acwr = Number((acuteLoad / chronicBase).toFixed(2));

    let availabilityStatus: GlobalPlayerPerformanceCard['availabilityStatus'] = 'apto';
    let availabilityReason = `[${DEMO_DATA_TAG}] Carga y bienestar dentro de rango óptimo.`;
    let recommendation = `[${DEMO_DATA_TAG}] Mantener carga planificada.`;

    if (acwr >= acwrPriority || (discomfortIntensity !== null && discomfortIntensity >= 7)) {
      availabilityStatus = 'no_disponible';
      availabilityReason = `[${DEMO_DATA_TAG}] Sobrecarga aguda ACWR ${acwr} o molestia intensa.`;
      recommendation = `[${DEMO_DATA_TAG}] Derivar a valoración fisioterapéutica y descarga.`;
    } else if (acwr >= acwrWarning || hasDiscomfort) {
      availabilityStatus = 'precaucion';
      availabilityReason = `[${DEMO_DATA_TAG}] Alerta moderada (ACWR ${acwr} / Hooper ${hooperScore}).`;
      recommendation = `[${DEMO_DATA_TAG}] Modular volumen en tareas de alta intensidad.`;
    } else if (acwr > acwrUpper || acwr < acwrLower || hooperScore >= 17) {
      availabilityStatus = 'seguimiento';
      availabilityReason = `[${DEMO_DATA_TAG}] Seguimiento preventivo de recuperación.`;
      recommendation = `[${DEMO_DATA_TAG}] Observar respuesta RPE post-sesión.`;
    }

    const totalTrainings = trainingHistory.filter((t) => t.eventType !== 'Partido').length;
    const totalMinutes = trainingHistory
      .filter((t) => t.eventType !== 'Partido')
      .reduce((sum, t) => sum + t.minutes, 0);

    return {
      ...player,
      hooperScore,
      sleepQuality: sleep,
      fatigue,
      soreness,
      stress,
      mood,
      wellnessDate: refDate,
      hasCompletedWellnessToday: true,
      hasDiscomfort,
      discomfortZone,
      discomfortIntensity,
      discomfortNotes,
      isDiscomfortRedacted: false,
      acuteLoad,
      chronicLoad: chronicBase,
      acwr,
      trainingMinutes: totalMinutes,
      totalTrainings,
      trainingAttendancePct: 92 + (seed % 8),
      latestRpe: rpeToday,
      hasCompletedRpeToday: profileBucket !== 7, // Algunos con RPE pendiente para ilustrar fallback entrenador
      availabilityStatus,
      availabilityReason,
      recommendation,
      wellnessHistory,
      discomfortHistory,
      trainingHistory,
      clubTotalTrainings: totalTrainings,
      pendingRpeCount: profileBucket === 7 ? 1 : 0,
      benchmark: {
        positionAvgHooper: 12.4,
        positionAvgAcwr: 1.08,
        positionAvgMinutes: 270,
        positionAvgAttendance: 91,
        teamAvgHooper: 12.8,
        teamAvgAcwr: 1.1,
        teamAvgMinutes: 275,
      },
    };
  });

  const n = overlaidPlayers.length || 1;
  const avg = (getter: (p: GlobalPlayerPerformanceCard) => number) =>
    Number((overlaidPlayers.reduce((s, p) => s + getter(p), 0) / n).toFixed(1));

  const acwrVals = overlaidPlayers.map((p) => p.acwr).filter((v): v is number => v !== null);
  const avgAcwr =
    acwrVals.length > 0
      ? Number((acwrVals.reduce((a, b) => a + b, 0) / acwrVals.length).toFixed(2))
      : null;

  const fullyFitCount = overlaidPlayers.filter((p) => p.availabilityStatus === 'apto').length;
  const monitoringCount = overlaidPlayers.filter((p) => p.availabilityStatus === 'seguimiento').length;
  const cautionCount = overlaidPlayers.filter((p) => p.availabilityStatus === 'precaucion').length;
  const unavailableCount = overlaidPlayers.filter((p) => p.availabilityStatus === 'no_disponible').length;
  const activeDiscomfortsCount = overlaidPlayers.filter((p) => p.hasDiscomfort).length;
  const playersNeedingAttention = overlaidPlayers.filter((p) => p.availabilityStatus !== 'apto');

  // Agrupación por categoría real
  const byCategory = new Map<string, GlobalPlayerPerformanceCard[]>();
  for (const p of overlaidPlayers) {
    const list = byCategory.get(p.category) || [];
    list.push(p);
    byCategory.set(p.category, list);
  }

  const categoriesEvolution: CategoryEvolutionSummary[] = Array.from(byCategory.entries()).map(
    ([category, list]) => {
      const m = list.length || 1;
      const catAcwr = list.map((p) => p.acwr).filter((v): v is number => v !== null);
      return {
        category,
        teamNames: Array.from(new Set(list.map((p) => p.teamName))),
        teamCount: new Set(list.map((p) => p.teamId)).size,
        playerCount: list.length,
        avgHooper: Number((list.reduce((s, p) => s + (p.hooperScore || 0), 0) / m).toFixed(1)),
        avgAcwr:
          catAcwr.length > 0
            ? Number((catAcwr.reduce((a, b) => a + b, 0) / catAcwr.length).toFixed(2))
            : null,
        avgAttendancePct: Math.round(
          list.reduce((s, p) => s + p.trainingAttendancePct, 0) / m
        ),
        activeDiscomforts: list.filter((p) => p.hasDiscomfort).length,
        fitCount: list.filter((p) => p.availabilityStatus === 'apto').length,
        attentionCount: list.filter((p) => p.availabilityStatus !== 'apto').length,
      };
    }
  );

  // Sesiones demo de hoy por equipo real (sin notificaciones ni envíos)
  const byTeam = new Map<string, GlobalPlayerPerformanceCard[]>();
  for (const p of overlaidPlayers) {
    const list = byTeam.get(p.teamId) || [];
    list.push(p);
    byTeam.set(p.teamId, list);
  }

  const todayTrainings: TrainingReminderStatusItem[] = Array.from(byTeam.entries()).map(
    ([tId, list]) => {
      const tName = list[0]?.teamName || 'Equipo';
      const rpeCompleted = list.filter((p) => p.hasCompletedRpeToday).length;
      return {
        eventId: `demo-real-today-${tId}`,
        eventTitle: `[DEMOSTRACIÓN] Entrenamiento — ${tName}`,
        date: refDate,
        startTime: '18:30',
        endTime: '20:00',
        teamId: tId,
        teamName: tName,
        totalSquad: list.length,
        confirmedAttendanceCount: list.length,
        absentCount: 0,
        hooperCompletedCount: list.length,
        reusedHooperCount: 0,
        hooperPendingCount: 0,
        rpeCompletedCount: rpeCompleted,
        rpePendingCount: list.length - rpeCompleted,
        remindersSentCount: 0,
        players: list.map((p) => ({
          id: p.id,
          fullName: p.fullName,
          dorsal: p.dorsal,
          avatarUrl: p.avatarUrl,
          attendanceStatus: 'presente',
          isConfirmedAttendance: true,
          hooperStatus: 'completed',
          hooperScore: p.hooperScore,
          rpeStatus: p.hasCompletedRpeToday ? 'completed' : 'pending',
          rpeValue: p.hasCompletedRpeToday ? p.latestRpe : null,
          minutesPlayed: 80,
          trainingLoad: p.hasCompletedRpeToday && p.latestRpe ? p.latestRpe * 80 : null,
          loadStatus: p.hasCompletedRpeToday ? 'confirmed' : 'pending_rpe',
          wellnessReminderSent: false,
          rpeReminderSent: false,
        })),
      };
    }
  );

  const avgHooper = avg((p) => p.hooperScore || 0);
  const avgClubRpe = avg((p) => p.latestRpe || 0);
  const healthPct = Math.round(((fullyFitCount + monitoringCount) / n) * 100);

  const buildReport = (periodType: 'semanal' | 'mensual'): WeeklyReportSummary => ({
    periodType,
    periodLabel: `[${DEMO_DATA_TAG}] Resumen ${periodType === 'semanal' ? 'Semanal' : 'Mensual'} — Plantilla Real 26/27`,
    startDate: shiftDateIso(refDate, periodType === 'semanal' ? -6 : -29),
    endDate: refDate,
    totalSquadHealthPct: healthPct,
    totalSessionsConducted: todayTrainings.length * (periodType === 'semanal' ? 3 : 12),
    avgClubRpe,
    avgClubHooper: avgHooper,
    topLoadedPlayers: [...overlaidPlayers]
      .sort((a, b) => b.acuteLoad - a.acuteLoad)
      .slice(0, 8)
      .map((p) => ({
        id: p.id,
        name: p.fullName,
        teamName: p.teamName,
        canonicalPosition: p.canonicalPosition,
        acuteLoad: p.acuteLoad,
        minutes: p.trainingMinutes,
        acwr: p.acwr,
      })),
    attentionPlayersList: playersNeedingAttention.slice(0, 12).map((p) => ({
      id: p.id,
      name: p.fullName,
      teamName: p.teamName,
      reason: p.availabilityReason,
      status: p.availabilityStatus,
    })),
    categoryBreakdown: categoriesEvolution,
  });

  return {
    ...baseData,
    referenceDate: refDate,
    kpis: {
      avgHooper,
      avgSleep: avg((p) => p.sleepQuality || 0),
      avgFatigue: avg((p) => p.fatigue || 0),
      avgSoreness: avg((p) => p.soreness || 0),
      avgStress: avg((p) => p.stress || 0),
      avgMood: avg((p) => p.mood || 0),
      activeDiscomfortsCount,
      avgAcwr,
      totalPlayersTracked: overlaidPlayers.length,
      fullyFitCount,
      monitoringCount,
      cautionCount,
      unavailableCount,
    },
    players: overlaidPlayers,
    playersNeedingAttention,
    categoriesEvolution,
    weeklyReport: buildReport('semanal'),
    monthlyReport: buildReport('mensual'),
    todayTrainings,
  };
}
