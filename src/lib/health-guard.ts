export interface HealthGuardResult {
  allowed: boolean;
  reason?: string;
}

export interface ServerHealthAgeEligibilityResult {
  allowed: boolean;
  code: 'ALLOWED' | 'BIRTH_DATE_UNVERIFIED' | 'ADULTS_ONLY_MINORS_BLOCKED';
  ageYears: number | null;
  isAdult: boolean;
  reason?: string;
}

/**
 * Cuando HEALTH_ADULTS_ONLY_MODE === 'true', el módulo de Salud clínica y Hooper/RPE
 * opera EXCLUSIVAMENTE para mayores de 18 años verificados en servidor (players.birth_date):
 * bloquea a menores incluso con representante acreditado y bloquea fechas ausentes o inválidas.
 */
export function isAdultsOnlyHealthModeActive(
  env: Record<string, string | undefined> = process.env
): boolean {
  return env.HEALTH_ADULTS_ONLY_MODE === 'true';
}

export function computeServerCompletedAgeYears(
  birthDateInput: string | Date | null | undefined,
  referenceDate: Date = new Date()
): number | null {
  if (!birthDateInput) return null;
  const rawStr =
    typeof birthDateInput === 'string'
      ? birthDateInput.trim().slice(0, 10)
      : birthDateInput instanceof Date && !Number.isNaN(birthDateInput.getTime())
      ? birthDateInput.toISOString().slice(0, 10)
      : '';

  if (!/^\d{4}-\d{2}-\d{2}$/.test(rawStr)) return null;

  const [y, m, d] = rawStr.split('-').map(Number);
  const birth = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(birth.getTime()) ||
    birth.getUTCFullYear() !== y ||
    birth.getUTCMonth() !== m - 1 ||
    birth.getUTCDate() !== d
  ) {
    return null;
  }

  let age = referenceDate.getUTCFullYear() - y;
  const refM = referenceDate.getUTCMonth() + 1;
  const refD = referenceDate.getUTCDate();
  if (refM < m || (refM === m && refD < d)) {
    age--;
  }

  if (age < 0 || age > 120) return null;
  return age;
}

export function evaluateServerHealthAgeEligibility(
  birthDateInput: string | Date | null | undefined,
  env: Record<string, string | undefined> = process.env,
  referenceDate: Date = new Date()
): ServerHealthAgeEligibilityResult {
  const ageYears = computeServerCompletedAgeYears(birthDateInput, referenceDate);
  const isAdult = ageYears !== null && ageYears >= 18;

  if (isAdultsOnlyHealthModeActive(env)) {
    if (ageYears === null) {
      return {
        allowed: false,
        code: 'BIRTH_DATE_UNVERIFIED',
        ageYears: null,
        isAdult: false,
        reason:
          'Operación de salud bloqueada en servidor: la fecha de nacimiento está ausente o es inválida en base de datos.',
      };
    }
    if (!isAdult) {
      return {
        allowed: false,
        code: 'ADULTS_ONLY_MINORS_BLOCKED',
        ageYears,
        isAdult: false,
        reason:
          'Operación de salud bloqueada en servidor: el modo exclusivo para mayores de 18 años impide tratar datos de menores incluso con representante acreditado.',
      };
    }
  }

  return {
    allowed: true,
    code: 'ALLOWED',
    ageYears,
    isAdult,
  };
}

export function isLocalSyntheticClinicalSandboxActive(
  env: Record<string, string | undefined> = process.env
): boolean {
  // Modo sandbox clínico exclusivamente para pruebas locales sintéticas:
  // SOLO activo si NODE_ENV !== 'production' Y NEXT_PUBLIC_SUPABASE_URL apunta estrictamente a loopback local.
  // En producción o contra cualquier Supabase remoto se ignora por completo.
  const isStrictLocalLoopback = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(
    env.NEXT_PUBLIC_SUPABASE_URL || ''
  );
  return (
    env.LOCAL_SYNTHETIC_CLINICAL_SANDBOX === 'true' &&
    env.NODE_ENV !== 'production' &&
    isStrictLocalLoopback
  );
}

/**
 * Control centralizado en servidor (fail-closed) para cualquier escritura de datos de salud,
 * bienestar (Hooper), RPE o historial clínico/lesiones.
 * Falla cerrado salvo que HEALTH_DATA_EMERGENCY_STOP !== 'true' y ENABLE_HEALTH_DATA_COLLECTION === 'true'.
 */
export function checkHealthDataCollectionAllowed(
  env: Record<string, string | undefined> = process.env
): HealthGuardResult {
  if (isLocalSyntheticClinicalSandboxActive(env)) {
    return {
      allowed: true,
      reason: 'Modo sandbox clínico local sintético activo (solo 127.0.0.1/localhost, nunca producción).',
    };
  }

  if (env.HEALTH_DATA_EMERGENCY_STOP === 'true') {
    return {
      allowed: false,
      reason:
        'La recopilación de datos de salud está detenida por parada de emergencia (HEALTH_DATA_EMERGENCY_STOP=true).',
    };
  }

  if (env.ENABLE_HEALTH_DATA_COLLECTION !== 'true') {
    return {
      allowed: false,
      reason:
        'La recopilación de datos de salud está deshabilitada (ENABLE_HEALTH_DATA_COLLECTION!=true).',
    };
  }

  return { allowed: true };
}
