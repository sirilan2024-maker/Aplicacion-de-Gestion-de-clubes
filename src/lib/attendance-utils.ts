/**
 * Utilidades compartidas para el cálculo e historial de asistencia de jugadores.
 *
 * REGLA PERMANENTE DE FECHA DE ALTA EN ASISTENCIA:
 * - El historial y el porcentaje de asistencia de cada jugador solo deben tener en cuenta
 *   entrenamientos a partir de su fecha de alta (`players.created_at` en huso horario Europe/Madrid).
 * - Si el entrenador ha registrado explícitamente una asistencia en un entrenamiento anterior
 *   a la fecha de alta del jugador, ese registro SIEMPRE se mantiene y computa.
 */

export function getSpainDateString(isoDate?: string | null): string | null {
  if (!isoDate) return null;
  try {
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) {
      return isoDate.slice(0, 10);
    }
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Madrid',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    return isoDate.slice(0, 10);
  }
}

/**
 * Determina si un entrenamiento (o sesión no partido) aplica al historial y porcentaje
 * de un jugador según su fecha de alta (`playerCreatedAt`).
 *
 * - Si existe registro explícito de asistencia (`hasExplicitAttendance === true`),
 *   siempre devuelve `true` aunque la fecha sea anterior al alta.
 * - Si no existe registro y la fecha del entrenamiento es anterior a la fecha de alta,
 *   devuelve `false` para no mostrar "Sin registrar" ni penalizar el porcentaje.
 */
export function isTrainingApplicableForPlayer(
  eventDate?: string | null,
  playerCreatedAt?: string | null,
  hasExplicitAttendance = false
): boolean {
  if (hasExplicitAttendance) return true;
  const registrationDate = getSpainDateString(playerCreatedAt);
  if (!registrationDate || !eventDate) return true;
  const normalizedEventDate = eventDate.slice(0, 10);
  return normalizedEventDate >= registrationDate;
}
