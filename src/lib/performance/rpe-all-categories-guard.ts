/**
 * Sporting Saladar — Guardia Independiente de RPE (Todas las Categorías con Menores Acreditados)
 * Archivo: src/lib/performance/rpe-all-categories-guard.ts
 *
 * Separación estricta:
 * - Finalidad exclusiva RPE: 'seguimiento_rpe_entrenamiento'
 * - Nunca reutiliza automáticamente el consentimiento de Hooper ('seguimiento_rendimiento_hooper_rpe')
 * - Hooper, Salud clínica y antropometría permanecen estrictamente bloqueados (18+ y desactivados)
 * - Menores (<18) requieren obligatoriamente acreditación vigente ACREDITADA_PLENA en
 *   public.rgpd_representation_accreditations (nunca basta tutor_id)
 */

export const RPE_ONLY_CONSENT_PURPOSE = 'seguimiento_rpe_entrenamiento' as const;
export const HOOPER_CONSENT_PURPOSE_LEGACY = 'seguimiento_rendimiento_hooper_rpe' as const;

const ALLOWED_MINOR_RELATIONSHIPS = new Set([
  'PADRE',
  'MADRE',
  'TUTOR_LEGAL_JUDICIAL',
  'REPRESENTANTE_DEPORTIVO_AUTORIZADO',
]);

export interface RpeAuthorizationInput {
  channel: 'rpe' | 'hooper' | 'clinical' | 'anthropometry';
  rpeEnabled: boolean;
  rpeEmergencyStop: boolean;
  rpeAllowAccreditedMinors: boolean;
  institutionalRpeApprovalActive: boolean;
  playerBirthDate: string | null | undefined;
  latestConsentDecision: {
    purpose: string;
    decisionType: string;
    signerRole: string;
    accreditationId: string | null;
    docIsActive: boolean;
    docStatus: string;
  } | null;
  accreditation: {
    id: string;
    status: string;
    verifiedAt: string | null;
    relationshipType: string;
  } | null;
  now?: Date;
}

export interface RpeAuthorizationResult {
  allowed: boolean;
  code: string;
  isMinor?: boolean;
}

function computeIsAdult(birthDateStr: string | null | undefined, now: Date): { valid: boolean; isAdult: boolean } {
  if (!birthDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(birthDateStr)) {
    return { valid: false, isAdult: false };
  }
  const [y, m, d] = birthDateStr.split('-').map(Number);
  const dob = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dob.getTime()) || dob.getUTCFullYear() !== y || dob.getUTCMonth() !== m - 1 || dob.getUTCDate() !== d) {
    return { valid: false, isAdult: false };
  }
  if (dob.getTime() > now.getTime()) return { valid: false, isAdult: false };
  const minDob = new Date(Date.UTC(now.getUTCFullYear() - 120, now.getUTCMonth(), now.getUTCDate()));
  if (dob.getTime() < minDob.getTime()) return { valid: false, isAdult: false };

  const cutoff18 = new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));
  return { valid: true, isAdult: dob.getTime() <= cutoff18.getTime() };
}

export function authorizeRpeAllCategories(input: RpeAuthorizationInput): RpeAuthorizationResult {
  // 1. Separación absoluta: este guard JAMÁS habilita Hooper, Salud clínica ni antropometría
  if (input.channel !== 'rpe') {
    return { allowed: false, code: 'CHANNEL_BLOCKED_ONLY_RPE_PERMITTED' };
  }

  // 2. Kill-switch independiente de RPE (fail-closed)
  if (!input.rpeEnabled || input.rpeEmergencyStop) {
    return { allowed: false, code: 'RPE_GLOBALLY_DISABLED' };
  }

  // 3. Aprobación institucional vigente para canal 'rpe'
  if (!input.institutionalRpeApprovalActive) {
    return { allowed: false, code: 'INSTITUTIONAL_RPE_APPROVAL_REQUIRED' };
  }

  // 4. Validación estricta de fecha de nacimiento
  const age = computeIsAdult(input.playerBirthDate, input.now ?? new Date());
  if (!age.valid) {
    return { allowed: false, code: 'INVALID_OR_MISSING_BIRTH_DATE' };
  }

  // 5. Consentimiento explícito exclusivo de RPE (prohibido reutilizar Hooper)
  const dec = input.latestConsentDecision;
  if (!dec) {
    return { allowed: false, code: 'RPE_CONSENT_MISSING', isMinor: !age.isAdult };
  }
  if (dec.purpose !== RPE_ONLY_CONSENT_PURPOSE) {
    return { allowed: false, code: 'CONSENT_PURPOSE_MISMATCH_NO_HOOPER_REUSE', isMinor: !age.isAdult };
  }
  if (dec.decisionType !== 'OTORGADO' || !dec.docIsActive || dec.docStatus !== 'APROBADO_VIGENTE') {
    return { allowed: false, code: 'RPE_CONSENT_NOT_ACTIVE', isMinor: !age.isAdult };
  }
  if (dec.signerRole === 'FIRMANTE_NO_ACREDITADO') {
    return { allowed: false, code: 'UNACCREDITED_SIGNER_REJECTED', isMinor: !age.isAdult };
  }

  // 6. Menores (<18): exigir representación acreditada ACREDITADA_PLENA
  if (!age.isAdult) {
    if (!input.rpeAllowAccreditedMinors) {
      return { allowed: false, code: 'MINORS_RPE_DISABLED', isMinor: true };
    }
    const acc = input.accreditation;
    if (
      !dec.accreditationId ||
      !acc ||
      acc.id !== dec.accreditationId ||
      acc.status !== 'ACREDITADA_PLENA' ||
      !acc.verifiedAt ||
      !ALLOWED_MINOR_RELATIONSHIPS.has(acc.relationshipType)
    ) {
      return { allowed: false, code: 'MINOR_ACCREDITED_REPRESENTATION_REQUIRED', isMinor: true };
    }
  }

  return { allowed: true, code: 'RPE_AUTHORIZED', isMinor: !age.isAdult };
}

const ALLOWED_RPE_STAFF_ROLES = new Set(['coach', 'entrenador', 'preparador_fisico', 'fisio', 'medico']);

export interface RpeCoachReadInput extends RpeAuthorizationInput {
  actorClubId: string;
  actorIsActive: boolean;
  actorRole: string | null | undefined;
  actorRoles?: string[] | null;
  targetClubId: string;
  targetTeamId: string;
  activeSeasonId: string;
  teamSeasonId: string;
  teamCoachAssignments: Array<{
    teamId: string;
    seasonId: string | null;
  }>;
  isPrimaryTeamCoach?: boolean;
}

/**
 * Autorización RO-07 para lectura de RPE por entrenador/staff asignado:
 * - Exige profiles.is_active === true y mismo club.
 * - Usa exclusivamente role/roles (ignora columna heredada rol).
 * - Verifica equipo en temporada activa y asignación en team_coaches (admitiendo season_id === null).
 * - Exige consentimiento RPE independiente (nunca Hooper), kill-switch y acreditación en menores.
 */
export function authorizeRpeCoachRead(input: RpeCoachReadInput): RpeAuthorizationResult {
  if (!input.actorIsActive) {
    return { allowed: false, code: 'ACTOR_PROFILE_INACTIVE' };
  }
  if (!input.actorClubId || input.actorClubId !== input.targetClubId) {
    return { allowed: false, code: 'CROSS_CLUB_ACCESS_DENIED' };
  }
  const allRoles = [
    String(input.actorRole || '').toLowerCase(),
    ...(input.actorRoles || []).map((r) => String(r).toLowerCase()),
  ].filter(Boolean);
  if (!allRoles.some((r) => ALLOWED_RPE_STAFF_ROLES.has(r))) {
    return { allowed: false, code: 'COACH_OR_STAFF_ROLE_REQUIRED' };
  }
  if (!input.activeSeasonId || input.teamSeasonId !== input.activeSeasonId) {
    return { allowed: false, code: 'TEAM_NOT_IN_ACTIVE_SEASON' };
  }
  const hasAssignment =
    Boolean(input.isPrimaryTeamCoach) ||
    input.teamCoachAssignments.some(
      (a) => a.teamId === input.targetTeamId && (a.seasonId === null || a.seasonId === input.activeSeasonId)
    );
  if (!hasAssignment) {
    return { allowed: false, code: 'COACH_NOT_ASSIGNED_TO_TEAM' };
  }

  return authorizeRpeAllCategories(input);
}
