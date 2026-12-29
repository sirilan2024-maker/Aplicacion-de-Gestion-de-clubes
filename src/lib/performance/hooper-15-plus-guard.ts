/**
 * Guard de autorización independiente para Hooper 15+ (desde el 15.º cumpleaños exacto).
 *
 * Garantías obligatorias:
 * - Elegibilidad por fecha exacta de nacimiento (>= 15 años), nunca por año natural.
 * - Menores de 15 a 17 años: exigen representación legal acreditada ACREDITADA_PLENA vigente
 *   + consentimiento explícito específico de Hooper ('seguimiento_rendimiento_hooper_rpe').
 * - Adultos (>= 18): consentimiento explícito específico de Hooper.
 * - Nunca reutiliza el consentimiento de RPE ('seguimiento_rpe_entrenamiento') ni el RGPD general.
 * - Kill-switch independiente de RPE (hooperEnabled && !hooperEmergencyStop).
 * - Variables permitidas exclusivamente: sleep_quality, fatigue, stress, soreness (DOMS).
 * - Rechaza cualquier dato clínico, mood, molestias, lesiones o texto libre.
 */

export const HOOPER_15_PLUS_CONSENT_PURPOSE = 'seguimiento_rendimiento_hooper_rpe' as const;
export const RPE_INDEPENDENT_CONSENT_PURPOSE = 'seguimiento_rpe_entrenamiento' as const;

export const HOOPER_ALLOWED_VARIABLES = [
  'sleep_quality',
  'fatigue',
  'stress',
  'soreness',
] as const;

export const HOOPER_FORBIDDEN_FIELDS = [
  'mood',
  'has_discomfort',
  'discomfort_zone',
  'discomfort_intensity',
  'notes',
  'diagnosis',
  'injury',
  'symptoms',
  'anthropometry',
] as const;

export interface Hooper15PlusAgeResult {
  valid: boolean;
  isEligible15Plus: boolean;
  isMinor15To17: boolean;
  isAdult18Plus: boolean;
}

export interface Hooper15PlusAuthInput {
  channel: 'hooper' | 'rpe' | 'clinical' | 'anthropometry';
  hooperEnabled: boolean;
  hooperEmergencyStop: boolean;
  teamHooperEnabled: boolean;
  institutionalApprovalActive: boolean;
  birthDateIso: string | null | undefined;
  consentPurpose: string | null | undefined;
  consentStatus: 'OTORGADO' | 'REVOCADO' | 'DENEGADO' | 'NO_REGISTRADO' | null | undefined;
  accreditationStatus?: 'ACREDITADA_PLENA' | 'PENDIENTE' | 'REVOCADA' | 'NINGUNA' | null;
  accreditationValidUntilIso?: string | null;
  actorRole: 'player' | 'coach' | 'physical_trainer' | 'admin' | 'secretary';
  actorIsActive?: boolean;
  actorAssignedToPlayerTeam?: boolean;
  now?: Date;
}

export interface Hooper15PlusAuthResult {
  allowed: boolean;
  code:
    | 'ALLOWED_ADULT_18_PLUS'
    | 'ALLOWED_MINOR_15_TO_17_ACCREDITED'
    | 'CHANNEL_NOT_HOOPER'
    | 'HOOPER_EMERGENCY_STOP_ACTIVE'
    | 'TEAM_HOOPER_DISABLED'
    | 'INSTITUTIONAL_APPROVAL_REQUIRED'
    | 'INVALID_OR_MISSING_BIRTH_DATE'
    | 'UNDER_15_BLOCKED'
    | 'CONSENT_PURPOSE_MISMATCH_NO_RPE_REUSE'
    | 'CONSENT_NOT_GRANTED_OR_REVOKED'
    | 'MINOR_ACCREDITATION_REQUIRED'
    | 'ACTOR_INACTIVE'
    | 'ACTOR_ROLE_NOT_AUTHORIZED'
    | 'ACTOR_NOT_ASSIGNED_TO_TEAM';
  isMinor15To17?: boolean;
}

export function evaluateHooper15PlusAge(
  birthDateIso: string | null | undefined,
  now: Date = new Date()
): Hooper15PlusAgeResult {
  if (!birthDateIso || !/^\d{4}-\d{2}-\d{2}$/.test(birthDateIso)) {
    return { valid: false, isEligible15Plus: false, isMinor15To17: false, isAdult18Plus: false };
  }

  const [y, m, d] = birthDateIso.split('-').map(Number);
  const dob = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(dob.getTime()) ||
    dob.getUTCFullYear() !== y ||
    dob.getUTCMonth() !== m - 1 ||
    dob.getUTCDate() !== d
  ) {
    return { valid: false, isEligible15Plus: false, isMinor15To17: false, isAdult18Plus: false };
  }

  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (dob.getTime() > todayUtc.getTime()) {
    return { valid: false, isEligible15Plus: false, isMinor15To17: false, isAdult18Plus: false };
  }

  const cutoff15 = new Date(Date.UTC(now.getUTCFullYear() - 15, now.getUTCMonth(), now.getUTCDate()));
  const cutoff18 = new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));

  const isEligible15Plus = dob.getTime() <= cutoff15.getTime();
  const isAdult18Plus = dob.getTime() <= cutoff18.getTime();
  const isMinor15To17 = isEligible15Plus && !isAdult18Plus;

  return { valid: true, isEligible15Plus, isMinor15To17, isAdult18Plus };
}

export function authorizeHooper15PlusOperation(
  input: Hooper15PlusAuthInput
): Hooper15PlusAuthResult {
  const now = input.now ?? new Date();

  if (input.channel !== 'hooper') {
    return { allowed: false, code: 'CHANNEL_NOT_HOOPER' };
  }

  if (!input.hooperEnabled || input.hooperEmergencyStop) {
    return { allowed: false, code: 'HOOPER_EMERGENCY_STOP_ACTIVE' };
  }

  if (!input.teamHooperEnabled) {
    return { allowed: false, code: 'TEAM_HOOPER_DISABLED' };
  }

  if (!input.institutionalApprovalActive) {
    return { allowed: false, code: 'INSTITUTIONAL_APPROVAL_REQUIRED' };
  }

  if (input.actorIsActive === false) {
    return { allowed: false, code: 'ACTOR_INACTIVE' };
  }

  if (input.actorRole === 'admin' || input.actorRole === 'secretary') {
    return { allowed: false, code: 'ACTOR_ROLE_NOT_AUTHORIZED' };
  }

  if (
    (input.actorRole === 'coach' || input.actorRole === 'physical_trainer') &&
    !input.actorAssignedToPlayerTeam
  ) {
    return { allowed: false, code: 'ACTOR_NOT_ASSIGNED_TO_TEAM' };
  }

  const age = evaluateHooper15PlusAge(input.birthDateIso, now);
  if (!age.valid) {
    return { allowed: false, code: 'INVALID_OR_MISSING_BIRTH_DATE' };
  }

  if (!age.isEligible15Plus) {
    return { allowed: false, code: 'UNDER_15_BLOCKED' };
  }

  if (input.consentPurpose !== HOOPER_15_PLUS_CONSENT_PURPOSE) {
    return {
      allowed: false,
      code: 'CONSENT_PURPOSE_MISMATCH_NO_RPE_REUSE',
      isMinor15To17: age.isMinor15To17,
    };
  }

  if (input.consentStatus !== 'OTORGADO') {
    return {
      allowed: false,
      code: 'CONSENT_NOT_GRANTED_OR_REVOKED',
      isMinor15To17: age.isMinor15To17,
    };
  }

  if (age.isMinor15To17) {
    if (input.accreditationStatus !== 'ACREDITADA_PLENA') {
      return { allowed: false, code: 'MINOR_ACCREDITATION_REQUIRED', isMinor15To17: true };
    }
    if (input.accreditationValidUntilIso) {
      const validUntil = new Date(`${input.accreditationValidUntilIso}T23:59:59Z`);
      if (Number.isNaN(validUntil.getTime()) || validUntil.getTime() < now.getTime()) {
        return { allowed: false, code: 'MINOR_ACCREDITATION_REQUIRED', isMinor15To17: true };
      }
    }
    return { allowed: true, code: 'ALLOWED_MINOR_15_TO_17_ACCREDITED', isMinor15To17: true };
  }

  return { allowed: true, code: 'ALLOWED_ADULT_18_PLUS', isMinor15To17: false };
}

export interface StrictHooperPayload {
  sleep_quality: number;
  fatigue: number;
  stress: number;
  soreness: number;
}

export function validateStrictHooperPayload(
  raw: Record<string, unknown>
): { valid: true; payload: StrictHooperPayload } | { valid: false; error: string } {
  for (const key of Object.keys(raw)) {
    if ((HOOPER_FORBIDDEN_FIELDS as readonly string[]).includes(key)) {
      return { valid: false, error: `HOOPER_FORBIDDEN_FIELD:${key}` };
    }
    if (!(HOOPER_ALLOWED_VARIABLES as readonly string[]).includes(key)) {
      return { valid: false, error: `HOOPER_UNKNOWN_FIELD:${key}` };
    }
  }

  for (const field of HOOPER_ALLOWED_VARIABLES) {
    const val = raw[field];
    if (typeof val !== 'number' || !Number.isInteger(val) || val < 1 || val > 5) {
      return { valid: false, error: `HOOPER_INVALID_VALUE:${field}` };
    }
  }

  return {
    valid: true,
    payload: {
      sleep_quality: raw.sleep_quality as number,
      fatigue: raw.fatigue as number,
      stress: raw.stress as number,
      soreness: raw.soreness as number,
    },
  };
}
