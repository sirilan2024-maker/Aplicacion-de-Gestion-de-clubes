/**
 * Sporting Saladar — Planificación Avanzada de Sesiones (Entrenamientos, Partidos y Gimnasio)
 * Archivo: src/lib/performance/planning-types.ts
 */

export type PlannedSessionType = 'Entrenamiento' | 'Partido' | 'Gimnasio';

export interface PlannedSessionItem {
  id: string; // eventId
  title: string;
  sessionType: PlannedSessionType;
  teamId: string;
  teamName: string;
  category: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  plannedDurationMinutes: number;
  actualDurationMinutes: number | null;
  durationDeltaMinutes: number | null;
  // RPE previsto y real (Escala 0-10 Borg CR-10 modificada aprobada por Joaquín)
  plannedRpe: number; // 0-10
  actualRpe: number | null; // 0-10
  rpeDelta: number | null;
  // Objetivos y contenidos
  objective: string;
  contents: string[];
  evaluatorOrCoach: string;
  location: string;
  isCompleted: boolean;
  notes?: string | null;
}

export interface SessionPlanningOverview {
  upcomingPlannedCount: number;
  completedPlannedCount: number;
  avgPlannedRpe: number;
  avgActualRpe: number | null;
  avgDurationVarianceMinutes: number;
  sessions: PlannedSessionItem[];
}
