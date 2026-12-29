/**
 * Sporting Saladar — Generador y Fixture de Demostración del Senior
 * Archivo: src/lib/performance/demo-senior-data.ts
 * 
 * DATOS 100% FICTICIOS Y AISLADOS (1 de Agosto de 2026 al 7 de Noviembre de 2026).
 * No interactúa ni contamina tablas de base de datos reales ni historiales reales.
 */

import type {
  GlobalPerformanceOverviewResult,
  GlobalPlayerPerformanceCard,
  CanonicalPosition,
  PlayerWellnessRecord,
  PlayerDiscomfortIncident,
  PlayerTrainingHistoryEntry,
  PlayerBenchmarkComparison,
  TrainingReminderStatusItem,
  WeeklyReportSummary,
  PlayerPhysicalEvolutionSummary,
} from './performance-types';
import {
  type AcwrThresholdConfig,
  DEFAULT_ACWR_THRESHOLDS,
  classifyAcwr,
} from './acwr-shared';
import {
  type SessionLoadConfig,
  DEFAULT_SESSION_LOAD_CONFIG,
} from './session-load-shared';

export const DEMO_TEAM_ID = 'demo-senior-team';
export const DEMO_TEAM_NAME = 'Senior — MODO DEMOSTRACIÓN';
export const DEMO_REFERENCE_DATE = '2026-11-07';

interface DemoPlayerMeta {
  id: string;
  dorsal: number;
  fullName: string;
  firstName: string;
  lastName: string;
  canonicalPosition: CanonicalPosition;
  profile: 'star_loaded' | 'regular' | 'substitute' | 'recovering' | 'pending_records' | 'fatigued' | 'discomfort';
  avatarUrl?: string | null;
  discomfortZone?: string;
  discomfortIntensity?: number;
}

export const DEMO_PLAYERS_META: DemoPlayerMeta[] = [
  { id: 'demo-p01', dorsal: 1, fullName: 'David Sempere Beltrán', firstName: 'David', lastName: 'Sempere Beltrán', canonicalPosition: 'Portero', profile: 'regular', avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p02', dorsal: 2, fullName: 'Carlos Morata Vidal', firstName: 'Carlos', lastName: 'Morata Vidal', canonicalPosition: 'Defensa', profile: 'regular', avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p03', dorsal: 3, fullName: 'Javier Soler Gomis', firstName: 'Javier', lastName: 'Soler Gomis', canonicalPosition: 'Defensa', profile: 'regular', avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p04', dorsal: 4, fullName: 'Marc Bernabéu Orts', firstName: 'Marc', lastName: 'Bernabéu Orts', canonicalPosition: 'Defensa', profile: 'star_loaded', avatarUrl: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p05', dorsal: 5, fullName: 'Rubén Pastor Gil', firstName: 'Rubén', lastName: 'Pastor Gil', canonicalPosition: 'Defensa', profile: 'regular', avatarUrl: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p06', dorsal: 6, fullName: 'Adrián Navarro Soto', firstName: 'Adrián', lastName: 'Navarro Soto', canonicalPosition: 'Centrocampista', profile: 'regular', avatarUrl: 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p07', dorsal: 7, fullName: 'Marcos Valero Ruiz', firstName: 'Marcos', lastName: 'Valero Ruiz', canonicalPosition: 'Centrocampista', profile: 'pending_records', avatarUrl: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p08', dorsal: 8, fullName: 'Lucas Alcaraz Ferrer', firstName: 'Lucas', lastName: 'Alcaraz Ferrer', canonicalPosition: 'Centrocampista', profile: 'discomfort', discomfortZone: 'Isquiotibial', discomfortIntensity: 5, avatarUrl: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p09', dorsal: 9, fullName: 'Alejandro Gómez Miró', firstName: 'Alejandro', lastName: 'Gómez Miró', canonicalPosition: 'Extremo', profile: 'regular', avatarUrl: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p10', dorsal: 10, fullName: 'Mateo Fernández Ripoll', firstName: 'Mateo', lastName: 'Fernández Ripoll', canonicalPosition: 'Delantero', profile: 'star_loaded', avatarUrl: 'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p11', dorsal: 11, fullName: 'Pablo Senent Moncho', firstName: 'Pablo', lastName: 'Senent Moncho', canonicalPosition: 'Delantero', profile: 'fatigued', avatarUrl: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p12', dorsal: 13, fullName: 'Iker Caselles Esteve', firstName: 'Iker', lastName: 'Caselles Esteve', canonicalPosition: 'Portero', profile: 'substitute', avatarUrl: 'https://images.unsplash.com/photo-1501196354995-cbb51c65aaea?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p13', dorsal: 14, fullName: 'Sergi Vives Benavent', firstName: 'Sergi', lastName: 'Vives Benavent', canonicalPosition: 'Defensa', profile: 'substitute', avatarUrl: 'https://images.unsplash.com/photo-1513956589380-bad6acb9b9d4?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p14', dorsal: 15, fullName: 'Gonzalo Doménech Pons', firstName: 'Gonzalo', lastName: 'Doménech Pons', canonicalPosition: 'Centrocampista', profile: 'pending_records', avatarUrl: 'https://images.unsplash.com/photo-1463453091185-61582044d556?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p15', dorsal: 17, fullName: 'Víctor Cardona Femenía', firstName: 'Víctor', lastName: 'Cardona Femenía', canonicalPosition: 'Defensa', profile: 'recovering', discomfortZone: 'Tobillo', discomfortIntensity: 3, avatarUrl: 'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p16', dorsal: 19, fullName: 'Álvaro Cano Garrido', firstName: 'Álvaro', lastName: 'Cano Garrido', canonicalPosition: 'Centrocampista', profile: 'regular', avatarUrl: 'https://images.unsplash.com/photo-1521119989659-a83eee488004?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p17', dorsal: 21, fullName: 'Pau Mascarell Sendra', firstName: 'Pau', lastName: 'Mascarell Sendra', canonicalPosition: 'Extremo', profile: 'substitute', avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p18', dorsal: 22, fullName: 'Jorge Peiró Signes', firstName: 'Jorge', lastName: 'Peiró Signes', canonicalPosition: 'Extremo', profile: 'pending_records', avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=256&h=256&q=80' },
  { id: 'demo-p19', dorsal: 23, fullName: 'Raúl Blanquer Cabrera', firstName: 'Raúl', lastName: 'Blanquer Cabrera', canonicalPosition: 'Delantero', profile: 'recovering', discomfortZone: 'Rodilla', discomfortIntensity: 7, avatarUrl: 'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?auto=format&fit=crop&w=256&h=256&q=80' },
];

interface SyntheticSession {
  date: string;
  title: string;
  eventType: 'Entrenamiento' | 'Partido';
  baseMinutes: number;
  baseRpe: number;
}

/**
 * Genera el calendario sintético de sesiones entre el 1 de agosto y el 7 de noviembre de 2026.
 */
function generateSyntheticSessions(): SyntheticSession[] {
  const sessions: SyntheticSession[] = [];
  const start = new Date(2026, 7, 1); // 1 agosto 2026
  const end = new Date(2026, 10, 7);  // 7 noviembre 2026

  let cur = new Date(start);
  let matchCounter = 1;

  while (cur <= end) {
    const year = cur.getFullYear();
    const month = String(cur.getMonth() + 1).padStart(2, '0');
    const day = String(cur.getDate()).padStart(2, '0');
    const dateStr = `${year}-${month}-${day}`;
    const dayOfWeek = cur.getDay(); // 0 Dom, 2 Mar, 4 Jue, 5 Vie, 6 Sab
    const isAugust = cur.getMonth() === 7;

    if (isAugust) {
      // Pretemporada (Agosto): Mayor volumen
      if (dayOfWeek === 2) {
        sessions.push({ date: dateStr, title: 'Pretemporada: Carga Aeróbica y Fuerza', eventType: 'Entrenamiento', baseMinutes: 85, baseRpe: 7 });
      } else if (dayOfWeek === 4) {
        sessions.push({ date: dateStr, title: 'Pretemporada: Táctica de Bloque y Rondo', eventType: 'Entrenamiento', baseMinutes: 80, baseRpe: 6 });
      } else if (dayOfWeek === 5) {
        sessions.push({ date: dateStr, title: 'Pretemporada: Velocidad y Posesión', eventType: 'Entrenamiento', baseMinutes: 70, baseRpe: 6 });
      } else if (dayOfWeek === 6) {
        sessions.push({ date: dateStr, title: `Amistoso Demo vs Rival ${matchCounter++}`, eventType: 'Partido', baseMinutes: 90, baseRpe: 8 });
      }
    } else {
      // Temporada Regular Competitiva (Septiembre a Noviembre)
      if (dayOfWeek === 2) {
        sessions.push({ date: dateStr, title: 'Entrenamiento Táctico y Fuerza', eventType: 'Entrenamiento', baseMinutes: 80, baseRpe: 6 });
      } else if (dayOfWeek === 4) {
        sessions.push({ date: dateStr, title: 'Entrenamiento: Transiciones y ABP', eventType: 'Entrenamiento', baseMinutes: 75, baseRpe: 6 });
      } else if (dayOfWeek === 5) {
        sessions.push({ date: dateStr, title: 'Activación Pre-Partido y Velocidad', eventType: 'Entrenamiento', baseMinutes: 55, baseRpe: 4 });
      } else if (dayOfWeek === 6 || (dayOfWeek === 0 && cur.getDate() % 2 === 0)) {
        sessions.push({ date: dateStr, title: `Liga FFCV Senior: Jornada ${matchCounter++}`, eventType: 'Partido', baseMinutes: 90, baseRpe: 8 });
      }
    }

    cur.setDate(cur.getDate() + 1);
  }

  return sessions;
}

const SYNTHETIC_SESSIONS = generateSyntheticSessions();

/**
 * Genera el dataset completo de demostración del Senior
 * con soporte reactivo para los umbrales ACWR configurados.
 */
export function getDemoSeniorPerformanceData(
  referenceDate: string = DEMO_REFERENCE_DATE,
  acwrThresholds: AcwrThresholdConfig = DEFAULT_ACWR_THRESHOLDS,
  sessionLoadConfig: SessionLoadConfig = DEFAULT_SESSION_LOAD_CONFIG
): GlobalPerformanceOverviewResult {
  // Filtrar sesiones hasta la fecha de referencia elegida
  const activeSessions = SYNTHETIC_SESSIONS.filter(s => s.date <= referenceDate);

  let totalHooperSum = 0;
  let hooperCount = 0;
  let sleepSum = 0;
  let fatigueSum = 0;
  let sorenessSum = 0;
  let stressSum = 0;
  let moodSum = 0;
  let activeDiscomfortsTotal = 0;
  let acwrSum = 0;
  let acwrCount = 0;

  const playerDetails: GlobalPlayerPerformanceCard[] = DEMO_PLAYERS_META.map(meta => {
    // 1. Generar historial de entrenamientos y partidos
    const trainingHistory: PlayerTrainingHistoryEntry[] = [];
    let matchMinutes = 0;
    let totalMatches = 0;
    let starts = 0;
    let substitutes = 0;
    let goals = 0;
    let assists = 0;
    let yellowCards = 0;
    let redCards = 0;
    let attendedTrainings = 0;
    let totalTrainingsOffered = 0;

    // Calcular cargas acumuladas diarias para ACWR
    const dailyLoadMap: Record<string, number> = {};

    activeSessions.forEach((sess, sIdx) => {
      const isMatch = sess.eventType === 'Partido';
      let participated = true;
      let minutes = sess.baseMinutes;
      let rpe: number | null = sess.baseRpe;

      // Variabilidad según perfil
      if (meta.profile === 'star_loaded') {
        minutes = isMatch ? 90 : sess.baseMinutes + 5;
        rpe = Math.min(10, sess.baseRpe + 1);
      } else if (meta.profile === 'substitute') {
        if (isMatch) {
          participated = sIdx % 2 === 0;
          minutes = participated ? 25 + (sIdx % 20) : 0;
        } else {
          minutes = sess.baseMinutes;
        }
      } else if (meta.profile === 'recovering') {
        // En rehabilitación: menos minutos en las últimas 3 semanas
        if (sIdx > activeSessions.length - 8) {
          minutes = Math.max(0, sess.baseMinutes - 40);
          rpe = 3;
        }
      } else if (meta.profile === 'pending_records' && sIdx === activeSessions.length - 1) {
        // La última sesión está pendiente de RPE
        rpe = null;
      }

      if (!isMatch) totalTrainingsOffered++;

      if (participated && minutes > 0) {
        if (!isMatch) attendedTrainings++;
        if (isMatch) {
          totalMatches++;
          matchMinutes += minutes;
          if (minutes >= 60) starts++;
          else substitutes++;

          if (meta.canonicalPosition === 'Delantero' && Math.random() > 0.6) goals += 1;
          if (meta.canonicalPosition === 'Extremo' && Math.random() > 0.7) assists += 1;
          if (meta.canonicalPosition === 'Defensa' && Math.random() > 0.85) yellowCards += 1;
        }

        const sessionLoad = rpe !== null ? minutes * rpe : null;
        if (sessionLoad !== null) {
          dailyLoadMap[sess.date] = (dailyLoadMap[sess.date] || 0) + sessionLoad;
        }

        trainingHistory.unshift({
          eventId: `demo-evt-${sIdx}-${meta.id}`,
          date: sess.date,
          title: sess.title,
          eventType: sess.eventType,
          minutes,
          rpe,
          load: sessionLoad,
          attendanceStatus: 'presente',
        });
      }
    });

    // 2. Cálculo matemático estricto de Carga Aguda (7d) y Crónica (28d)
    const refDateObj = new Date(referenceDate);
    let acuteLoad = 0;
    let chronicLoadSum = 0;

    for (let i = 0; i < 28; i++) {
      const d = new Date(refDateObj);
      d.setDate(d.getDate() - i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const dateStr = `${y}-${m}-${day}`;
      const dayLoad = dailyLoadMap[dateStr] || 0;

      if (i < 7) {
        acuteLoad += dayLoad;
      }
      chronicLoadSum += dayLoad;
    }

    const chronicLoad = Math.round(chronicLoadSum / 4); // Media semanal de las 4 semanas
    let acwr: number | null = null;
    if (chronicLoad > 50) {
      acwr = Number((acuteLoad / chronicLoad).toFixed(2));
      acwrSum += acwr;
      acwrCount++;
    }

    // 3. Generar historial Hooper
    const wellnessHistory: PlayerWellnessRecord[] = [];
    const recentSessions = activeSessions.slice(-14);

    recentSessions.forEach((sess, idx) => {
      let sleep = 4;
      let fatigue = 2;
      let soreness = 2;
      let stress = 2;
      let mood = 4;

      if (meta.profile === 'fatigued') {
        fatigue = 4;
        soreness = 3;
        sleep = 3;
      } else if (meta.profile === 'star_loaded') {
        fatigue = 3;
        soreness = 3;
      } else if (meta.profile === 'discomfort') {
        soreness = 4;
        fatigue = 3;
      }

      // Variación reproducible según el día
      const dayMod = (idx + meta.dorsal) % 3;
      if (dayMod === 1) sleep = Math.max(1, sleep - 1);
      if (dayMod === 2) mood = Math.min(5, mood + 1);

      // Fórmula oficial: Sueño + (6 - Fatiga) + (6 - Dolor) + (6 - Estrés) + Ánimo
      const totalScore = sleep + (6 - fatigue) + (6 - soreness) + (6 - stress) + mood;
      const isLatest = idx === recentSessions.length - 1;

      const hasDiscomfort = !!meta.discomfortZone;
      const record: PlayerWellnessRecord = {
        id: `demo-well-${idx}-${meta.id}`,
        date: sess.date,
        sleepQuality: sleep,
        fatigue,
        soreness,
        stress,
        mood,
        totalScore,
        hasDiscomfort,
        discomfortZone: meta.discomfortZone || null,
        discomfortIntensity: meta.discomfortIntensity || null,
        discomfortNotes: hasDiscomfort ? `Sobrecarga leve advertida en ${meta.discomfortZone}.` : null,
      };

      wellnessHistory.unshift(record);

      if (isLatest) {
        totalHooperSum += totalScore;
        hooperCount++;
        sleepSum += sleep;
        fatigueSum += fatigue;
        sorenessSum += soreness;
        stressSum += stress;
        moodSum += mood;
        if (hasDiscomfort) activeDiscomfortsTotal++;
      }
    });

    const latestWellness = wellnessHistory[0];

    // 4. Historial de molestias
    const discomfortHistory: PlayerDiscomfortIncident[] = [];
    if (meta.discomfortZone) {
      discomfortHistory.push({
        id: `demo-disc-1-${meta.id}`,
        date: referenceDate,
        bodyZone: meta.discomfortZone,
        intensity: meta.discomfortIntensity || 4,
        description: `Sensación de tirantez en ${meta.discomfortZone} tras bloque de velocidad.`,
        timing: 'Durante el entrenamiento',
      });
    }

    // 5. Disponibilidad dinámica vinculada a los umbrales ACWR
    let availabilityStatus: 'apto' | 'seguimiento' | 'precaucion' | 'no_disponible' = 'apto';
    let availabilityReason = 'Futbolista disponible al 100% sin restricciones de carga.';
    let recommendation = 'Planificación regular y participación plena en competición.';

    const acwrClassification = classifyAcwr(acwr, acwrThresholds);

    if (meta.profile === 'recovering' && meta.discomfortIntensity && meta.discomfortIntensity >= 6) {
      availabilityStatus = 'no_disponible';
      availabilityReason = `Baja preventiva por lesión en ${meta.discomfortZone} (Dolor ${meta.discomfortIntensity}/10).`;
      recommendation = 'Trabajo diferenciado con fisioterapeuta y preparador físico.';
    } else if (meta.discomfortZone && meta.discomfortIntensity && meta.discomfortIntensity >= 4) {
      availabilityStatus = 'precaucion';
      availabilityReason = `Molestia activa en ${meta.discomfortZone} (Dolor ${meta.discomfortIntensity}/10).`;
      recommendation = 'Controlar minutos y vigilar sensaciones durante el calentamiento.';
    } else if (acwrClassification.status === 'prioridad' || acwrClassification.status === 'alerta') {
      availabilityStatus = 'precaucion';
      availabilityReason = `${acwrClassification.label}. Indicador orientativo de incremento de carga agudo.`;
      recommendation = 'Valorar dosificación de minutos o rol de revulsivo.';
    } else if (acwrClassification.status === 'desacondicionamiento') {
      availabilityStatus = 'seguimiento';
      availabilityReason = `${acwrClassification.label}. Indicador orientativo de carga baja reciente.`;
      recommendation = 'Entrada progresiva en competición (30-60 min).';
    } else if (latestWellness && latestWellness.fatigue >= 4) {
      availabilityStatus = 'seguimiento';
      availabilityReason = `Fatiga percibida elevada (${latestWellness.fatigue}/5) en los últimos cuestionarios.`;
      recommendation = 'Evaluar frescura física antes del pitido inicial.';
    }

    const trainingAttendancePct = totalTrainingsOffered > 0
      ? Math.round((attendedTrainings / totalTrainingsOffered) * 100)
      : 100;

    const benchmark: PlayerBenchmarkComparison = {
      positionAvgHooper: 19,
      positionAvgAcwr: 1.05,
      positionAvgMinutes: 520,
      positionAvgAttendance: 88,
      teamAvgHooper: 19.5,
      teamAvgAcwr: 1.08,
      teamAvgMinutes: 510,
    };

    return {
      id: meta.id,
      firstName: meta.firstName,
      lastName: meta.lastName,
      fullName: meta.fullName,
      dorsal: meta.dorsal,
      avatarUrl: meta.avatarUrl || null,
      teamId: DEMO_TEAM_ID,
      teamName: DEMO_TEAM_NAME,
      category: 'Senior (Demo)',
      canonicalPosition: meta.canonicalPosition,
      rawPosition: meta.canonicalPosition,
      hooperScore: latestWellness ? latestWellness.totalScore : 20,
      sleepQuality: latestWellness ? latestWellness.sleepQuality : 4,
      fatigue: latestWellness ? latestWellness.fatigue : 2,
      soreness: latestWellness ? latestWellness.soreness : 2,
      stress: latestWellness ? latestWellness.stress : 2,
      mood: latestWellness ? latestWellness.mood : 4,
      wellnessDate: latestWellness ? latestWellness.date : referenceDate,
      hasCompletedWellnessToday: meta.profile !== 'pending_records',
      hasDiscomfort: !!meta.discomfortZone,
      discomfortZone: meta.discomfortZone || null,
      discomfortIntensity: meta.discomfortIntensity || null,
      discomfortNotes: meta.discomfortZone ? `Molestia en ${meta.discomfortZone}` : null,
      isDiscomfortRedacted: false,
      acuteLoad,
      chronicLoad,
      acwr,
      trainingMinutes: attendedTrainings * 75,
      totalTrainings: attendedTrainings,
      trainingAttendancePct,
      matchMinutes,
      totalMatches,
      starts,
      substitutes,
      goals,
      assists,
      yellowCards,
      redCards,
      latestRpe: trainingHistory[0]?.rpe ?? null,
      hasCompletedRpeToday: meta.profile !== 'pending_records',
      availabilityStatus,
      availabilityReason,
      recommendation,
      wellnessHistory,
      discomfortHistory,
      trainingHistory,
      benchmark,
      isMultiTeam: false,
      participatedTeamNames: [DEMO_TEAM_NAME],
      clubTotalTrainings: attendedTrainings,
      pendingRpeCount: meta.profile === 'pending_records' ? 1 : 0,
    };
  });

  // Futbolistas en seguimiento / alerta
  const playersNeedingAttention = playerDetails.filter(p =>
    p.availabilityStatus === 'no_disponible' ||
    p.availabilityStatus === 'precaucion' ||
    p.availabilityStatus === 'seguimiento'
  );

  const fullyFitCount = playerDetails.filter(p => p.availabilityStatus === 'apto').length;
  const monitoringCount = playerDetails.filter(p => p.availabilityStatus === 'seguimiento').length;
  const cautionCount = playerDetails.filter(p => p.availabilityStatus === 'precaucion').length;
  const unavailableCount = playerDetails.filter(p => p.availabilityStatus === 'no_disponible').length;

  const avgHooper = hooperCount > 0 ? Number((totalHooperSum / hooperCount).toFixed(1)) : 20;
  const avgSleep = hooperCount > 0 ? Number((sleepSum / hooperCount).toFixed(1)) : 4.0;
  const avgFatigue = hooperCount > 0 ? Number((fatigueSum / hooperCount).toFixed(1)) : 2.2;
  const sorenessAvg = hooperCount > 0 ? Number((sorenessSum / hooperCount).toFixed(1)) : 2.1;
  const avgStress = hooperCount > 0 ? Number((stressSum / hooperCount).toFixed(1)) : 1.9;
  const avgMood = hooperCount > 0 ? Number((moodSum / hooperCount).toFixed(1)) : 4.1;
  const avgAcwr = acwrCount > 0 ? Number((acwrSum / acwrCount).toFixed(2)) : 1.05;

  const weeklyReport: WeeklyReportSummary = {
    periodType: 'semanal',
    periodLabel: 'Semana 45 (1 nov - 7 nov 2026)',
    startDate: '2026-11-01',
    endDate: '2026-11-07',
    totalSquadHealthPct: Math.round((fullyFitCount / playerDetails.length) * 100),
    totalSessionsConducted: 4,
    avgClubRpe: 6.2,
    avgClubHooper: avgHooper,
    topLoadedPlayers: playerDetails.slice(0, 5).map(p => ({
      id: p.id,
      name: p.fullName,
      teamName: p.teamName,
      canonicalPosition: p.canonicalPosition,
      acuteLoad: p.acuteLoad,
      minutes: p.trainingMinutes,
      acwr: p.acwr,
    })),
    attentionPlayersList: playersNeedingAttention.map(p => ({
      id: p.id,
      name: p.fullName,
      teamName: p.teamName,
      reason: p.availabilityReason,
      status: p.availabilityStatus,
    })),
    categoryBreakdown: [],
  };

  const todayTrainings: TrainingReminderStatusItem[] = [
    {
      eventId: 'demo-today-event-1',
      eventTitle: 'Jornada 10 vs CF Gandia B Demo',
      date: referenceDate,
      startTime: '10:00',
      endTime: '12:00',
      teamId: DEMO_TEAM_ID,
      teamName: DEMO_TEAM_NAME,
      totalSquad: 19,
      confirmedAttendanceCount: 18,
      absentCount: 1,
      hooperCompletedCount: 16,
      reusedHooperCount: 0,
      hooperPendingCount: 3,
      rpeCompletedCount: 16,
      rpePendingCount: 3,
      remindersSentCount: 18,
      players: playerDetails.map(p => ({
        id: p.id,
        fullName: p.fullName,
        dorsal: p.dorsal,
        avatarUrl: p.avatarUrl || null,
        attendanceStatus: p.availabilityStatus === 'no_disponible' ? 'lesionado' : 'presente',
        isConfirmedAttendance: p.availabilityStatus !== 'no_disponible',
        hooperStatus: p.hasCompletedWellnessToday ? 'completed' : 'pending',
        hooperScore: p.hooperScore,
        rpeStatus: p.hasCompletedRpeToday ? 'completed' : 'pending',
        rpeValue: p.latestRpe,
        minutesPlayed: 90,
        trainingLoad: p.latestRpe ? 90 * p.latestRpe : null,
        loadStatus: p.hasCompletedRpeToday ? 'confirmed' : 'pending_rpe',
        wellnessReminderSent: true,
        rpeReminderSent: true,
      })),
    },
  ];

  const physicalEvolutionList: PlayerPhysicalEvolutionSummary[] = playerDetails.map((p, idx) => {
    const d = p.dorsal ?? (idx + 1);
    return {
      playerId: p.id,
      playerName: p.fullName,
      teamId: DEMO_TEAM_ID,
      teamName: DEMO_TEAM_NAME,
      category: 'Senior (Demo)',
      position: p.canonicalPosition,
      canonicalPosition: p.canonicalPosition,
      testsCount: 4,
      totalBatteriesCompleted: 4,
      lastEvaluationDate: '2026-10-15',
      latestTests: {
        sprint_10m: {
          value: Number((1.72 + (d % 5) * 0.04).toFixed(2)),
          unit: 's',
          date: '2026-10-15',
          evaluator: 'Joaquín (PF)',
          rating: 'optimo',
          previousValue: 1.78,
          changePct: -3.3,
        },
        cmj_jump: {
          value: Number((38.5 + (d % 7) * 1.2).toFixed(1)),
          unit: 'cm',
          date: '2026-10-15',
          evaluator: 'Joaquín (PF)',
          rating: 'optimo',
          previousValue: 36.8,
          changePct: 4.6,
        },
        yoyo_ir1: {
          value: 1800 + (d % 6) * 120,
          unit: 'm',
          date: '2026-09-20',
          evaluator: 'Joaquín (PF)',
          rating: 'adecuado',
          previousValue: 1680,
          changePct: 7.1,
        },
      },
    };
  });

  return {
    success: true,
    isPreparadorFisico: true,
    canViewMedicalDetails: true,
    clubName: 'Sporting Saladar (MODO DEMOSTRACIÓN)',
    referenceDate,
    allTeams: [
      { id: DEMO_TEAM_ID, name: DEMO_TEAM_NAME, category: 'Senior FFCV (Demo)', playerCount: 19, isEnabledForTracking: true },
    ],
    enabledTeamIds: [DEMO_TEAM_ID],
    kpis: {
      avgHooper,
      avgSleep,
      avgFatigue,
      avgSoreness: sorenessAvg,
      avgStress,
      avgMood,
      activeDiscomfortsCount: activeDiscomfortsTotal,
      avgAcwr,
      totalPlayersTracked: 19,
      fullyFitCount,
      monitoringCount,
      cautionCount,
      unavailableCount,
    },
    players: playerDetails,
    playersNeedingAttention,
    categoriesEvolution: [
      {
        category: 'Senior (Demo)',
        teamNames: [DEMO_TEAM_NAME],
        teamCount: 1,
        playerCount: 19,
        avgHooper,
        avgAcwr,
        avgAttendancePct: 91,
        activeDiscomforts: activeDiscomfortsTotal,
        fitCount: fullyFitCount,
        attentionCount: playersNeedingAttention.length,
      },
    ],
    weeklyReport,
    monthlyReport: {
      ...weeklyReport,
      periodType: 'mensual',
      periodLabel: 'Octubre - Noviembre 2026 (Demo)',
    },
    todayTrainings,
    nonCollectedMetrics: [],
    physicalEvolutionList,
    acwrConfig: acwrThresholds,
    sessionLoadConfig,
  };
}
