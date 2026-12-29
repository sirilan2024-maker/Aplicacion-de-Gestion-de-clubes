/**
 * Registro centralizado de interruptores independientes (fail-closed) para los 4 módulos:
 * - rpe (seguimiento_rpe_entrenamiento)
 * - hooper_15_plus (seguimiento_hooper_15_plus)
 * - salud_clinica (tratamiento_salud_clinica)
 * - antropometria (tratamiento_antropometria)
 *
 * Reglas innegociables:
 * 1. Todos los módulos nacen APAGADOS (enabled=false, emergencyStop=true) por defecto.
 * 2. Activar un módulo jamás activa ni desbloquea los otros tres.
 * 3. Aceptar una finalidad en /dashboard/privacidad no activa el módulo si su kill-switch está activo.
 * 4. Cada módulo exige su propia finalidad, rol autorizado y acreditación ACREDITADA_PLENA en menores.
 */

import {
  evaluateFlexibleFeatureAccess,
  UNIFIED_MODULE_PURPOSES,
  type PurposeConsentRecord,
  type RgpdPurposeId,
} from '../rgpd/flexible-consent-service';

export type IndependentModuleKey =
  | 'rpe'
  | 'hooper_15_plus'
  | 'salud_clinica'
  | 'antropometria';

export interface ModuleSwitchState {
  module: IndependentModuleKey;
  purpose: RgpdPurposeId;
  enabled: boolean;
  emergencyStop: boolean;
  active: boolean;
  envEnableVar: string;
  envEmergencyStopVar: string;
}

const MODULE_ENV_MAP: Record<
  IndependentModuleKey,
  { purpose: RgpdPurposeId; envEnableVar: string; envEmergencyStopVar: string }
> = {
  rpe: {
    purpose: UNIFIED_MODULE_PURPOSES.RPE,
    envEnableVar: 'NEXT_PUBLIC_RPE_ENABLED',
    envEmergencyStopVar: 'RPE_EMERGENCY_STOP',
  },
  hooper_15_plus: {
    purpose: UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS,
    envEnableVar: 'NEXT_PUBLIC_HOOPER_15_PLUS_ENABLED',
    envEmergencyStopVar: 'HOOPER_EMERGENCY_STOP',
  },
  salud_clinica: {
    purpose: UNIFIED_MODULE_PURPOSES.SALUD_CLINICA,
    envEnableVar: 'NEXT_PUBLIC_CLINICAL_HEALTH_ENABLED',
    envEmergencyStopVar: 'CLINICAL_EMERGENCY_STOP',
  },
  antropometria: {
    purpose: UNIFIED_MODULE_PURPOSES.ANTROPOMETRIA,
    envEnableVar: 'NEXT_PUBLIC_ANTHROPOMETRY_ENABLED',
    envEmergencyStopVar: 'ANTHROPOMETRY_EMERGENCY_STOP',
  },
};

export function getIndependentModuleState(
  module: IndependentModuleKey,
  env: Record<string, string | undefined> = process.env
): ModuleSwitchState {
  const cfg = MODULE_ENV_MAP[module];
  const enabled = env[cfg.envEnableVar] === 'true';
  // Fail-closed: si no se fija explícitamente 'false', la parada de emergencia sigue activa
  const emergencyStop = env[cfg.envEmergencyStopVar] !== 'false';
  return {
    module,
    purpose: cfg.purpose,
    enabled,
    emergencyStop,
    active: enabled && !emergencyStop,
    envEnableVar: cfg.envEnableVar,
    envEmergencyStopVar: cfg.envEmergencyStopVar,
  };
}

export function getAllIndependentModuleStates(
  env: Record<string, string | undefined> = process.env
): Record<IndependentModuleKey, ModuleSwitchState> {
  return {
    rpe: getIndependentModuleState('rpe', env),
    hooper_15_plus: getIndependentModuleState('hooper_15_plus', env),
    salud_clinica: getIndependentModuleState('salud_clinica', env),
    antropometria: getIndependentModuleState('antropometria', env),
  };
}

export function evaluateIndependentModuleUnlock(input: {
  module: IndependentModuleKey;
  env?: Record<string, string | undefined>;
  playerBirthDate: string | null | undefined;
  decisionsByPurpose: Partial<Record<RgpdPurposeId, PurposeConsentRecord>>;
  actorRole: 'player' | 'coach' | 'physical_trainer' | 'clinical_staff' | 'admin' | 'secretary';
  teamEnabled?: boolean;
  institutionalApprovalActive?: boolean;
  now?: Date;
}) {
  const sw = getIndependentModuleState(input.module, input.env);

  if (input.module === 'rpe') {
    return evaluateFlexibleFeatureAccess({
      feature: UNIFIED_MODULE_PURPOSES.RPE,
      playerBirthDate: input.playerBirthDate,
      decisionsByPurpose: input.decisionsByPurpose,
      actorRole: input.actorRole,
      rpeFlags: {
        rpeEnabled: sw.enabled,
        rpeEmergencyStop: sw.emergencyStop,
        rpeAllowAccreditedMinors: true,
        institutionalRpeApprovalActive: Boolean(input.institutionalApprovalActive),
      },
      now: input.now,
    });
  }

  if (input.module === 'hooper_15_plus') {
    return evaluateFlexibleFeatureAccess({
      feature: UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS,
      playerBirthDate: input.playerBirthDate,
      decisionsByPurpose: input.decisionsByPurpose,
      actorRole: input.actorRole,
      hooper15Flags: {
        hooperEnabled: sw.enabled,
        hooperEmergencyStop: sw.emergencyStop,
        teamHooperEnabled: Boolean(input.teamEnabled),
        institutionalHooperApprovalActive: Boolean(input.institutionalApprovalActive),
      },
      now: input.now,
    });
  }

  if (input.module === 'salud_clinica') {
    return evaluateFlexibleFeatureAccess({
      feature: UNIFIED_MODULE_PURPOSES.SALUD_CLINICA,
      playerBirthDate: input.playerBirthDate,
      decisionsByPurpose: input.decisionsByPurpose,
      actorRole: input.actorRole,
      clinicalFlags: {
        clinicalEnabled: sw.enabled,
        clinicalEmergencyStop: sw.emergencyStop,
      },
      now: input.now,
    });
  }

  return evaluateFlexibleFeatureAccess({
    feature: UNIFIED_MODULE_PURPOSES.ANTROPOMETRIA,
    playerBirthDate: input.playerBirthDate,
    decisionsByPurpose: input.decisionsByPurpose,
    actorRole: input.actorRole,
    anthropometryFlags: {
      anthropometryEnabled: sw.enabled,
      anthropometryEmergencyStop: sw.emergencyStop,
    },
    now: input.now,
  });
}
