/**
 * Sporting Saladar — Servicio de Automatización de Rendimiento (Fase 3)
 * Archivo: src/lib/performance/automation-service.ts
 * 
 * Reglas:
 * 1. Hooper: 3 horas antes del inicio del entrenamiento/evento.
 * 2. RPE: al finalizar la sesión o partido.
 * 3. Notificaciones por correo electrónico y Web Push.
 * 4. Recordatorios a futbolistas pendientes con asistencia confirmada.
 * 5. Antiduplicados mediante claves de idempotencia deterministas.
 * 6. Cumplimiento de consentimientos RGPD/LOPD antes de cualquier aviso.
 * 7. Reprogramación de avisos cuando cambien los horarios oficiales.
 * 8. Modo simulación local para verificación sin envíos reales.
 */

import {
  calculateWellnessReminderWindow,
  calculateFeedbackReminderWindow,
  isTimeInReminderWindow,
  resolvePlayerRecipient,
  buildReminderIdempotencyKey,
  type PlayerRecipientInfo,
  type TrainingSessionSchedule,
  type ReminderEvaluationResult,
} from './reminders-service';

export interface AutomationCandidate {
  eventId: string;
  sessionTitle: string;
  sessionType: 'Entrenamiento' | 'Partido' | 'Gimnasio';
  date: string;
  startTime: string | null;
  endTime: string | null;
  teamId: string;
  teamName: string;
  clubId: string;
  playerId: string;
  playerName: string;
  dorsal: number | null;
  attendanceStatus: string;
  isConfirmedAttendance: boolean;
  hasRgpdConsent: boolean;
  recipientType: 'player' | 'tutor' | 'none';
  recipientUserId?: string;
  recipientEmail?: string;
  recipientName: string;
  reminderType: 'WELLNESS_REMINDER' | 'SESSION_FEEDBACK_REMINDER';
  isEligible: boolean;
  skipReason?: string;
  idempotencyKey?: string;
  scheduledTimeWindow: string;
  isAlreadySent: boolean;
  isCompleted: boolean;
}

export interface AutomationRunSummary {
  runTimestamp: string;
  isDryRun: boolean;
  totalEvaluated: number;
  eligibleCount: number;
  skippedCompleted: number;
  skippedNoConsent: number;
  skippedOutsideWindow: number;
  skippedAlreadySent: number;
  skippedMissingSchedule: number;
  skippedNoRecipient: number;
  sentInAppCount: number;
  sentEmailCount: number;
  sentPushCount: number;
  failedCount: number;
  candidates: AutomationCandidate[];
}

/**
 * Comprueba si un jugador tiene consentimiento explícito individual verificado para Hooper/RPE (Art. 9.2.a RGPD).
 * REGLA ESTRICTA DE PRIVACIDAD (PROMPT 13):
 * - NUNCA se acepta `players.gdpr_consent`, `players.consent_rgpd_at` ni `players.privacy_policy_accepted`
 *   como sustituto del consentimiento específico de salud/rendimiento (`seguimiento_rendimiento_hooper_rpe`).
 * - Solo devuelve `true` si se le pasa el flag explícito `verifiedHooperRpeConsent === true`
 *   resuelto por `verifyPlayerHealthCollectionConsent` en el servidor.
 */
export function hasPlayerRgpdConsent(player: {
  verifiedHooperRpeConsent?: boolean | null;
  consent_rgpd_at?: string | null;
  gdpr_consent?: boolean | null;
  privacy_policy_accepted?: boolean | null;
}): boolean {
  return player?.verifiedHooperRpeConsent === true;
}

/**
 * Evalúa los candidatos a recordatorio automático cumpliendo todas las guardas
 */
export function evaluateAutomationCandidate(params: {
  schedule: TrainingSessionSchedule & { sessionType?: 'Entrenamiento' | 'Partido' | 'Gimnasio' };
  player: PlayerRecipientInfo & {
    dorsal?: number | null;
    attendanceStatus: string;
    isConfirmedAttendance: boolean;
    hasRgpdConsent: boolean;
  };
  reminderType: 'WELLNESS_REMINDER' | 'SESSION_FEEDBACK_REMINDER';
  now?: Date;
  isFormCompleted: boolean;
  alreadySent: boolean;
}): AutomationCandidate {
  const { schedule, player, reminderType, now = new Date(), isFormCompleted, alreadySent } = params;

  const recipient = resolvePlayerRecipient(player);
  const fullName = `${player.firstName || ''} ${player.lastName || ''}`.trim() || 'Jugador';

  let window = reminderType === 'WELLNESS_REMINDER'
    ? calculateWellnessReminderWindow(schedule.date, schedule.startTime, 180)
    : calculateFeedbackReminderWindow(schedule.date, schedule.startTime, 90, 240);

  const windowLabel = window.isValid && window.windowStart && window.windowEnd
    ? `${window.windowStart.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} - ${window.windowEnd.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`
    : 'Horario no definido';

  // Guardia 1: Falta de consentimiento RGPD
  if (!player.hasRgpdConsent) {
    return {
      eventId: schedule.eventId,
      sessionTitle: schedule.title || 'Sesión',
      sessionType: schedule.sessionType || 'Entrenamiento',
      date: schedule.date,
      startTime: schedule.startTime || null,
      endTime: schedule.endTime || null,
      teamId: schedule.teamId,
      teamName: schedule.teamName || 'Equipo',
      clubId: schedule.clubId || '',
      playerId: player.id,
      playerName: fullName,
      dorsal: player.dorsal || null,
      attendanceStatus: player.attendanceStatus,
      isConfirmedAttendance: player.isConfirmedAttendance,
      hasRgpdConsent: false,
      recipientType: recipient.recipientType,
      recipientUserId: recipient.userId,
      recipientEmail: recipient.email,
      recipientName: recipient.displayName,
      reminderType,
      isEligible: false,
      skipReason: 'Sin consentimiento RGPD/LOPD firmado',
      scheduledTimeWindow: windowLabel,
      isAlreadySent: alreadySent,
      isCompleted: isFormCompleted,
    };
  }

  // Guardia 2: Formulario ya completado
  if (isFormCompleted) {
    return {
      eventId: schedule.eventId,
      sessionTitle: schedule.title || 'Sesión',
      sessionType: schedule.sessionType || 'Entrenamiento',
      date: schedule.date,
      startTime: schedule.startTime || null,
      endTime: schedule.endTime || null,
      teamId: schedule.teamId,
      teamName: schedule.teamName || 'Equipo',
      clubId: schedule.clubId || '',
      playerId: player.id,
      playerName: fullName,
      dorsal: player.dorsal || null,
      attendanceStatus: player.attendanceStatus,
      isConfirmedAttendance: player.isConfirmedAttendance,
      hasRgpdConsent: true,
      recipientType: recipient.recipientType,
      recipientUserId: recipient.userId,
      recipientEmail: recipient.email,
      recipientName: recipient.displayName,
      reminderType,
      isEligible: false,
      skipReason: 'Formulario ya completado por el jugador',
      scheduledTimeWindow: windowLabel,
      isAlreadySent: alreadySent,
      isCompleted: true,
    };
  }

  // Guardia 3: Ya enviado
  if (alreadySent) {
    return {
      eventId: schedule.eventId,
      sessionTitle: schedule.title || 'Sesión',
      sessionType: schedule.sessionType || 'Entrenamiento',
      date: schedule.date,
      startTime: schedule.startTime || null,
      endTime: schedule.endTime || null,
      teamId: schedule.teamId,
      teamName: schedule.teamName || 'Equipo',
      clubId: schedule.clubId || '',
      playerId: player.id,
      playerName: fullName,
      dorsal: player.dorsal || null,
      attendanceStatus: player.attendanceStatus,
      isConfirmedAttendance: player.isConfirmedAttendance,
      hasRgpdConsent: true,
      recipientType: recipient.recipientType,
      recipientUserId: recipient.userId,
      recipientEmail: recipient.email,
      recipientName: recipient.displayName,
      reminderType,
      isEligible: false,
      skipReason: 'Aviso ya despachado previamente (idempotencia activa)',
      scheduledTimeWindow: windowLabel,
      isAlreadySent: true,
      isCompleted: false,
    };
  }

  // Guardia 4: Sin destinatario con cuenta o correo
  if (recipient.recipientType === 'none' || !recipient.userId) {
    return {
      eventId: schedule.eventId,
      sessionTitle: schedule.title || 'Sesión',
      sessionType: schedule.sessionType || 'Entrenamiento',
      date: schedule.date,
      startTime: schedule.startTime || null,
      endTime: schedule.endTime || null,
      teamId: schedule.teamId,
      teamName: schedule.teamName || 'Equipo',
      clubId: schedule.clubId || '',
      playerId: player.id,
      playerName: fullName,
      dorsal: player.dorsal || null,
      attendanceStatus: player.attendanceStatus,
      isConfirmedAttendance: player.isConfirmedAttendance,
      hasRgpdConsent: true,
      recipientType: recipient.recipientType,
      recipientUserId: undefined,
      recipientEmail: recipient.email,
      recipientName: recipient.displayName,
      reminderType,
      isEligible: false,
      skipReason: 'Sin cuenta o tutor con usuario registrado',
      scheduledTimeWindow: windowLabel,
      isAlreadySent: false,
      isCompleted: false,
    };
  }

  // Guardia 5: Horario inválido o no especificado
  if (!window.isValid) {
    return {
      eventId: schedule.eventId,
      sessionTitle: schedule.title || 'Sesión',
      sessionType: schedule.sessionType || 'Entrenamiento',
      date: schedule.date,
      startTime: schedule.startTime || null,
      endTime: schedule.endTime || null,
      teamId: schedule.teamId,
      teamName: schedule.teamName || 'Equipo',
      clubId: schedule.clubId || '',
      playerId: player.id,
      playerName: fullName,
      dorsal: player.dorsal || null,
      attendanceStatus: player.attendanceStatus,
      isConfirmedAttendance: player.isConfirmedAttendance,
      hasRgpdConsent: true,
      recipientType: recipient.recipientType,
      recipientUserId: recipient.userId,
      recipientEmail: recipient.email,
      recipientName: recipient.displayName,
      reminderType,
      isEligible: false,
      skipReason: 'Sesión sin hora de inicio (start_time). Horario no programable.',
      scheduledTimeWindow: windowLabel,
      isAlreadySent: false,
      isCompleted: false,
    };
  }

  // Guardia 6: Ventana de envío
  const inWindow = isTimeInReminderWindow(window, now);
  const idempotencyKey = buildReminderIdempotencyKey(
    reminderType,
    schedule.eventId,
    player.id,
    recipient.userId,
    schedule.date
  );

  if (!inWindow) {
    return {
      eventId: schedule.eventId,
      sessionTitle: schedule.title || 'Sesión',
      sessionType: schedule.sessionType || 'Entrenamiento',
      date: schedule.date,
      startTime: schedule.startTime || null,
      endTime: schedule.endTime || null,
      teamId: schedule.teamId,
      teamName: schedule.teamName || 'Equipo',
      clubId: schedule.clubId || '',
      playerId: player.id,
      playerName: fullName,
      dorsal: player.dorsal || null,
      attendanceStatus: player.attendanceStatus,
      isConfirmedAttendance: player.isConfirmedAttendance,
      hasRgpdConsent: true,
      recipientType: recipient.recipientType,
      recipientUserId: recipient.userId,
      recipientEmail: recipient.email,
      recipientName: recipient.displayName,
      reminderType,
      isEligible: false,
      skipReason: 'Fuera de la ventana horaria autorizada',
      idempotencyKey,
      scheduledTimeWindow: windowLabel,
      isAlreadySent: false,
      isCompleted: false,
    };
  }

  return {
    eventId: schedule.eventId,
    sessionTitle: schedule.title || 'Sesión',
    sessionType: schedule.sessionType || 'Entrenamiento',
    date: schedule.date,
    startTime: schedule.startTime || null,
    endTime: schedule.endTime || null,
    teamId: schedule.teamId,
    teamName: schedule.teamName || 'Equipo',
    clubId: schedule.clubId || '',
    playerId: player.id,
    playerName: fullName,
    dorsal: player.dorsal || null,
    attendanceStatus: player.attendanceStatus,
    isConfirmedAttendance: player.isConfirmedAttendance,
    hasRgpdConsent: true,
    recipientType: recipient.recipientType,
    recipientUserId: recipient.userId,
    recipientEmail: recipient.email,
    recipientName: recipient.displayName,
    reminderType,
    isEligible: true,
    idempotencyKey,
    scheduledTimeWindow: windowLabel,
    isAlreadySent: false,
    isCompleted: false,
  };
}
