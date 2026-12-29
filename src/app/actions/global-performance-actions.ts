'use server';

import {
  cancelPlannedSessionCore,
  dispatchPerformanceRemindersTestModeCore,
  executeAutomationDispatchSimulatedCore,
  getAcwrConfigCore,
  getGlobalPerformanceOverviewCore,
  getSessionLoadConfigCore,
  getTeamHealthCollectionConfigCore,
  recordPlayerPhysicalTestCore,
  saveAcwrConfigCore,
  saveAdvancedSessionPlanningCore,
  saveSessionLoadConfigCore,
  saveTeamHealthCollectionConfigCore,
  toggleTeamTrackingCore,
  updatePlayerSessionMinutesCore,
  type UpdatePlayerSessionMinutesParams,
  type UpdatePlayerSessionMinutesResult,
} from '@/lib/performance/performance-actions-core';
import type { AcwrThresholdConfig, AcwrAuditEntry } from '@/lib/performance/acwr-config';
import type { SessionLoadConfig, SessionLoadAuditEntry } from '@/lib/performance/session-load-config';
import type {
  TeamHealthCollectionConfigItem,
  TeamHealthCollectionAuditEntry,
} from '@/lib/performance/team-health-shared';
import { isGlobalHealthCollectionEmergencyStopped } from '@/lib/performance/team-health-config';
import { createHooperRpeGovernedAdminClient } from '@/lib/performance/hooper-rpe-governance';
import { checkHealthDataCollectionAllowed } from '@/lib/health-guard';
import type { GlobalPerformanceOverviewResult } from '@/lib/performance/performance-types';
import type { PhysicalTestCategory, PlayerPhysicalTestRecord } from '@/lib/performance/physical-tests-config';
import type { AutomationRunSummary } from '@/lib/performance/automation-service';

function getHooperRpeGovernedPerformanceDeps() {
  return {
    createAdminClient: () => createHooperRpeGovernedAdminClient(),
  };
}

/**
 * Acción principal que alimenta el Centro de Rendimiento Deportivo de Sporting Saladar
 */
export async function getGlobalPerformanceOverviewAction(params?: {
  date?: string;
  teamId?: string;
  positionFilter?: string;
}): Promise<GlobalPerformanceOverviewResult> {
  return getGlobalPerformanceOverviewCore(params, getHooperRpeGovernedPerformanceDeps());
}

/**
 * Permite al preparador físico o coordinador activar o desactivar un equipo individualmente
 */
export async function toggleTeamTrackingAction(
  teamId: string,
  enabled: boolean
): Promise<{ success: boolean; enabledTeamIds?: string[]; error?: string }> {
  return toggleTeamTrackingCore(teamId, enabled);
}

/**
 * Dispara una prueba simulada de recordatorios en local (dry-run) sin enviar emails reales
 */
export async function dispatchPerformanceRemindersTestModeAction(params: {
  eventId: string;
  reminderType: 'WELLNESS_REMINDER' | 'SESSION_FEEDBACK_REMINDER';
}): Promise<{
  success: boolean;
  message: string;
  processedCount: number;
  eligibleCount: number;
  skippedCount: number;
  recipients: { playerName: string; recipientName: string; reason: string; eligible: boolean }[];
}> {
  if (isGlobalHealthCollectionEmergencyStopped()) {
    return {
      success: false,
      message: 'Envío de recordatorios de bienestar (Hooper) y RPE bloqueado por interruptor global de emergencia.',
      processedCount: 0,
      eligibleCount: 0,
      skippedCount: 0,
      recipients: [],
    };
  }
  return dispatchPerformanceRemindersTestModeCore(params, getHooperRpeGovernedPerformanceDeps());
}

/**
 * Permite al cuerpo técnico (entrenador, preparador físico o coordinador)
 * corregir o individualizar los minutos de entrenamiento de un jugador en una sesión concreta.
 */
export async function updatePlayerSessionMinutesAction(
  params: UpdatePlayerSessionMinutesParams
): Promise<UpdatePlayerSessionMinutesResult> {
  return updatePlayerSessionMinutesCore(params, getHooperRpeGovernedPerformanceDeps());
}

/**
 * FASE 2: Registra un test físico o antropométrico para un jugador
 */
export async function recordPlayerPhysicalTestAction(params: {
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
}): Promise<{ success: boolean; message: string; record?: PlayerPhysicalTestRecord }> {
  // Antropometría pertenece estrictamente a Salud clínica: permanece bloqueada
  // mientras Salud clínica esté detenida, incluso si Hooper/RPE está habilitado por separado.
  if (params.category === 'antropometria' && !checkHealthDataCollectionAllowed().allowed) {
    return {
      success: false,
      message:
        'El registro de antropometría pertenece al módulo de salud clínica (bloqueado por protección de datos). Utiliza las baterías físicas operativas.',
    };
  }
  return recordPlayerPhysicalTestCore(params);
}

/**
 * FASE 2: Planificación avanzada de entrenamientos, partidos y gimnasio
 */
export async function saveAdvancedSessionPlanningAction(params: {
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
}): Promise<{ success: boolean; message: string; savedEventId?: string }> {
  return saveAdvancedSessionPlanningCore(params);
}

/**
 * Cancela una sesión planificada y revoca automáticamente todos sus avisos pendientes en Upstash QStash.
 */
export async function cancelPlannedSessionAction(
  eventId: string
): Promise<{ success: boolean; message: string }> {
  return cancelPlannedSessionCore(eventId);
}

/**
 * FASE 3: Ejecución simulada de automatización con verificación RGPD y registro seguro
 */
export async function executeAutomationDispatchSimulatedAction(params: {
  targetSessionId?: string;
  reminderType?: 'WELLNESS_REMINDER' | 'SESSION_FEEDBACK_REMINDER' | 'ALL';
}): Promise<{
  success: boolean;
  message: string;
  summary: AutomationRunSummary;
}> {
  if (isGlobalHealthCollectionEmergencyStopped()) {
    return {
      success: false,
      message: 'Automatización de bienestar (Hooper) y RPE bloqueada por interruptor global de emergencia.',
      summary: {
        executedAt: new Date().toISOString(),
        mode: 'SIMULATED_SAFE',
        totalSessionsEvaluated: 0,
        totalRecipientsEvaluated: 0,
        eligibleCount: 0,
        skippedCount: 0,
        sentSimulatedCount: 0,
        items: [],
      } as unknown as AutomationRunSummary,
    };
  }
  return executeAutomationDispatchSimulatedCore(params, getHooperRpeGovernedPerformanceDeps());
}

/**
 * Consulta la configuración de umbrales ACWR activa del club y su historial de auditoría.
 */
export async function getAcwrConfigAction(seasonId?: string): Promise<{
  success: boolean;
  config: AcwrThresholdConfig;
  auditHistory: AcwrAuditEntry[];
  error?: string;
}> {
  return getAcwrConfigCore(seasonId);
}

/**
 * Guarda y audita una nueva configuración de umbrales ACWR en club_acwr_threshold_configs y club_acwr_threshold_audit.
 */
export async function saveAcwrConfigAction(
  newConfig: AcwrThresholdConfig,
  reason?: string,
  seasonId?: string
): Promise<{
  success: boolean;
  config?: AcwrThresholdConfig;
  auditHistory?: AcwrAuditEntry[];
  error?: string;
  message?: string;
}> {
  return saveAcwrConfigCore(newConfig, reason, seasonId);
}

/**
 * Consulta la configuración de referencias de carga por sesión (UA) y su historial de auditoría.
 */
export async function getSessionLoadConfigAction(
  teamId?: string,
  seasonId?: string
): Promise<{
  success: boolean;
  config: SessionLoadConfig;
  auditHistory: SessionLoadAuditEntry[];
  error?: string;
}> {
  return getSessionLoadConfigCore(teamId, seasonId);
}

/**
 * Guarda y audita una nueva configuración de referencias de carga por sesión (UA).
 */
export async function saveSessionLoadConfigAction(
  newConfig: SessionLoadConfig,
  reason?: string,
  teamId?: string,
  seasonId?: string
): Promise<{
  success: boolean;
  config?: SessionLoadConfig;
  auditHistory?: SessionLoadAuditEntry[];
  error?: string;
  message?: string;
}> {
  return saveSessionLoadConfigCore(newConfig, reason, teamId, seasonId);
}

/**
 * Consulta el estado independiente de recogida de Hooper y RPE por equipo y su historial de auditoría.
 */
export async function getTeamHealthCollectionConfigAction(
  seasonId?: string
): Promise<{
  success: boolean;
  emergencyStopped: boolean;
  teams: TeamHealthCollectionConfigItem[];
  auditHistory: TeamHealthCollectionAuditEntry[];
  error?: string;
}> {
  return getTeamHealthCollectionConfigCore(seasonId);
}

/**
 * Guarda y audita los interruptores independientes de Hooper y RPE para un equipo de la temporada activa.
 */
export async function saveTeamHealthCollectionConfigAction(
  teamId: string,
  hooperEnabled: boolean,
  rpeEnabled: boolean,
  reason: string,
  dpoAuthorizationRef?: string | null,
  seasonId?: string
): Promise<{
  success: boolean;
  emergencyStopped?: boolean;
  teams?: TeamHealthCollectionConfigItem[];
  auditHistory?: TeamHealthCollectionAuditEntry[];
  error?: string;
  message?: string;
}> {
  if (isGlobalHealthCollectionEmergencyStopped()) {
    return {
      success: false,
      emergencyStopped: true,
      error:
        'La activación o escritura de Hooper/RPE está bloqueada expresamente en servidor mientras el interruptor global de emergencia permanezca activado.',
    };
  }
  return saveTeamHealthCollectionConfigCore(
    teamId,
    hooperEnabled,
    rpeEnabled,
    reason,
    dpoAuthorizationRef,
    seasonId
  );
}
