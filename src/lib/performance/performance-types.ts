import type { CanonicalPosition } from './canonical-positions';
import type {
  PhysicalTestDefinition,
  PlayerPhysicalTestRecord,
  PlayerPhysicalEvolutionSummary,
} from './physical-tests-config';
import type {
  PlannedSessionItem,
  SessionPlanningOverview,
} from './planning-types';
import type {
  AutomationCandidate,
  AutomationRunSummary,
} from './automation-service';

export type { CanonicalPosition };
export type {
  PhysicalTestDefinition,
  PlayerPhysicalTestRecord,
  PlayerPhysicalEvolutionSummary,
  PlannedSessionItem,
  SessionPlanningOverview,
  AutomationCandidate,
  AutomationRunSummary,
};

export interface PlayerWellnessRecord {
  id: string;
  date: string;
  sleepQuality: number;
  fatigue: number;
  soreness: number;
  stress: number;
  mood: number;
  totalScore: number;
  hasDiscomfort: boolean;
  discomfortZone: string | null;
  discomfortIntensity: number | null;
  discomfortNotes: string | null;
}

export interface PlayerDiscomfortIncident {
  id: string;
  date: string;
  bodyZone: string;
  intensity: number;
  description: string;
  timing?: string;
  isRedacted?: boolean;
}

export interface PlayerTrainingHistoryEntry {
  eventId: string;
  date: string;
  title: string;
  eventType?: 'Entrenamiento' | 'Partido' | string;
  rpe: number | null;
  minutes: number;
  load: number | null;
  attendanceStatus?: string;
  rpeSource?: 'player' | 'coach_fallback';
  rpeRecordedBy?: string | null;
  rpeRecordedAt?: string | null;
  isDemo?: boolean;
}

export interface PlayerBenchmarkComparison {
  positionAvgHooper: number;
  positionAvgAcwr: number | null;
  positionAvgMinutes: number;
  positionAvgAttendance: number;
  teamAvgHooper: number;
  teamAvgAcwr: number | null;
  teamAvgMinutes: number;
}

export interface CategoryEvolutionSummary {
  category: string;
  teamNames: string[];
  teamCount: number;
  playerCount: number;
  avgHooper: number;
  avgAcwr: number | null;
  avgAttendancePct: number;
  activeDiscomforts: number;
  fitCount: number;
  attentionCount: number;
}

export interface GlobalPlayerPerformanceCard {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  dorsal: number | null;
  avatarUrl: string | null;
  teamId: string;
  teamName: string;
  category: string;
  canonicalPosition: CanonicalPosition;
  rawPosition: string | null;
  // Bienestar Hooper actual
  hooperScore: number | null;
  sleepQuality: number | null;
  fatigue: number | null;
  soreness: number | null;
  stress: number | null;
  mood: number | null;
  wellnessDate: string | null;
  hasCompletedWellnessToday: boolean;
  // Molestias actuales
  hasDiscomfort: boolean;
  discomfortZone: string | null;
  discomfortIntensity: number | null;
  discomfortNotes: string | null;
  isDiscomfortRedacted: boolean;
  // Cargas y ACWR
  acuteLoad: number;
  chronicLoad: number;
  acwr: number | null;
  trainingMinutes: number;
  totalTrainings: number;
  trainingAttendancePct: number;
  // Competición
  matchMinutes: number;
  totalMatches: number;
  starts: number;
  substitutes: number;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  // RPE reciente
  latestRpe: number | null;
  hasCompletedRpeToday: boolean;
  // Disponibilidad para competir
  availabilityStatus: 'apto' | 'seguimiento' | 'precaucion' | 'no_disponible';
  availabilityReason: string;
  recommendation: string;
  // Históricos individuales (ampliación profesional)
  wellnessHistory: PlayerWellnessRecord[];
  discomfortHistory: PlayerDiscomfortIncident[];
  trainingHistory: PlayerTrainingHistoryEntry[];
  benchmark: PlayerBenchmarkComparison;
  // Multi-equipo y consolidación de club
  isMultiTeam: boolean;
  participatedTeamNames: string[];
  clubTotalTrainings: number;
  pendingRpeCount: number;
}

export interface TrainingReminderStatusItem {
  eventId: string;
  eventTitle: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  teamId: string;
  teamName: string;
  totalSquad: number;
  confirmedAttendanceCount: number;
  absentCount: number;
  hooperCompletedCount: number;
  reusedHooperCount: number;
  hooperPendingCount: number;
  rpeCompletedCount: number;
  rpePendingCount: number;
  remindersSentCount: number;
  players: {
    id: string;
    fullName: string;
    dorsal: number | null;
    avatarUrl: string | null;
    attendanceStatus: 'presente' | 'ausente' | 'justificado' | 'lesionado' | 'retraso' | 'sin_registro';
    isConfirmedAttendance: boolean;
    hooperStatus: 'completed' | 'pending' | 'reused_double_session' | 'not_applicable';
    hooperScore?: number | null;
    rpeStatus: 'completed' | 'pending' | 'not_applicable';
    rpeValue?: number | null;
    minutesPlayed?: number | null;
    trainingLoad?: number | null;
    loadStatus: 'confirmed' | 'pending_rpe' | 'pending_minutes' | 'not_applicable';
    wellnessReminderSent: boolean;
    rpeReminderSent: boolean;
    isMultiTeamPlayer?: boolean;
    otherTeamsNames?: string[];
  }[];
}

export interface WeeklyReportSummary {
  periodType: 'semanal' | 'mensual';
  periodLabel: string;
  startDate: string;
  endDate: string;
  totalSquadHealthPct: number;
  totalSessionsConducted: number;
  avgClubRpe: number;
  avgClubHooper: number;
  topLoadedPlayers: {
    id: string;
    name: string;
    teamName: string;
    canonicalPosition: CanonicalPosition;
    acuteLoad: number;
    minutes: number;
    acwr: number | null;
  }[];
  attentionPlayersList: {
    id: string;
    name: string;
    teamName: string;
    reason: string;
    status: 'apto' | 'seguimiento' | 'precaucion' | 'no_disponible';
  }[];
  categoryBreakdown: CategoryEvolutionSummary[];
}

export interface NonCollectedMetricNotice {
  metricName: string;
  category: string;
  status: 'no_sensorizado' | 'requiere_hardware_adicional';
  description: string;
}

export const NON_COLLECTED_METRICS: NonCollectedMetricNotice[] = [
  {
    metricName: 'Distancia Total Recorrida (m)',
    category: 'Cinemática GPS',
    status: 'requiere_hardware_adicional',
    description: 'Requiere chalecos GPS físicos con módulo de satélite (10-18Hz). No disponibles actualmente en el club.',
  },
  {
    metricName: 'Velocidad Máxima / Sprint (km/h)',
    category: 'Cinemática GPS',
    status: 'requiere_hardware_adicional',
    description: 'Requiere sensor de posicionamiento GPS y acelerómetro de alta frecuencia para calibrar velocidad punta.',
  },
  {
    metricName: 'Distancia en Alta Intensidad HSR (>21 km/h)',
    category: 'Cinemática GPS',
    status: 'requiere_hardware_adicional',
    description: 'Métrica cinemática avanzada pendiente de dotación de microtecnología para fútbol base.',
  },
  {
    metricName: 'Frecuencia Cardíaca Continua (FC Máx / FC Reserva)',
    category: 'Fisiología Interna',
    status: 'no_sensorizado',
    description: 'Se monitoriza la carga interna mediante la escala validada RPE (Borg CR-10 modificada 0-10, validada por Joaquín) en formularios post-entrenamiento.',
  },
  {
    metricName: 'Cineantropometría / % Masa Grasa y Muscular (ISAK)',
    category: 'Composición Corporal',
    status: 'no_sensorizado',
    description: 'Requiere valoración presencial de plicometría y bioimpedancia con los servicios médicos del club.',
  },
];

export interface GlobalPerformanceOverviewResult {
  success: boolean;
  error?: string;
  isPreparadorFisico: boolean;
  canViewMedicalDetails: boolean;
  healthModuleDisabled?: boolean;
  clubName: string;
  referenceDate: string;
  allTeams: {
    id: string;
    name: string;
    category: string;
    playerCount: number;
    isEnabledForTracking: boolean;
  }[];
  enabledTeamIds: string[];
  kpis: {
    avgHooper: number;
    avgSleep: number;
    avgFatigue: number;
    avgSoreness: number;
    avgStress: number;
    avgMood: number;
    activeDiscomfortsCount: number;
    avgAcwr: number | null;
    totalPlayersTracked: number;
    fullyFitCount: number;
    monitoringCount: number;
    cautionCount: number;
    unavailableCount: number;
  };
  players: GlobalPlayerPerformanceCard[];
  playersNeedingAttention: GlobalPlayerPerformanceCard[];
  categoriesEvolution: CategoryEvolutionSummary[];
  weeklyReport: WeeklyReportSummary;
  monthlyReport: WeeklyReportSummary;
  todayTrainings: TrainingReminderStatusItem[];
  nonCollectedMetrics: NonCollectedMetricNotice[];
  // Fases 2 y 3: Planificación, Test Físicos y Automatización
  physicalTestBatteries?: PhysicalTestDefinition[];
  physicalEvolutionList?: PlayerPhysicalEvolutionSummary[];
  planningOverview?: SessionPlanningOverview;
  automationSummary?: AutomationRunSummary;
  // Umbrales y Referencias Configurables de Rendimiento
  acwrConfig?: {
    lowerThreshold: number;
    upperThreshold: number;
    warningThreshold: number;
    priorityThreshold: number;
  };
  sessionLoadConfig?: {
    targetLoad: number;
    referenceLoad: number;
    warningLoadThreshold: number;
    priorityLoadThreshold: number;
    trainingReferenceLoad: number;
    matchReferenceLoad: number;
    teamId?: string;
  };
}
