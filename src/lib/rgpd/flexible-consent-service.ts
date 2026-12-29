/**
 * Sporting Saladar — Servicio de RGPD Flexible y Consentimientos Independientes
 * Archivo: src/lib/rgpd/flexible-consent-service.ts
 *
 * Principios garantizados:
 * 1. Acceso general a la aplicación SIN exigir consentimientos opcionales.
 * 2. Registro de lectura de política de privacidad SEPARADO del consentimiento.
 * 3. Consentimientos independientes por finalidad (aceptar, rechazar o revocar sin penalización).
 * 4. Protección de menores: exige acreditación plena (ACREDITADA_PLENA) en
 *    rgpd_representation_accreditations; una autorización general nunca sustituye una específica.
 * 5. Integración con RPE SENIOR 2026/27 (propósito 'seguimiento_rpe_entrenamiento'),
 *    sin reutilizar jamás el consentimiento de Hooper ('seguimiento_rendimiento_hooper_rpe').
 * 6. Hooper, Salud clínica y antropometría permanecen estrictamente bloqueados.
 */

import {
  authorizeRpeAllCategories,
  RPE_ONLY_CONSENT_PURPOSE,
  HOOPER_CONSENT_PURPOSE_LEGACY,
} from '../performance/rpe-all-categories-guard';
import {
  evaluateHooper15PlusAge,
} from '../performance/hooper-15-plus-guard';

export const UNIFIED_MODULE_PURPOSES = {
  RPE: 'seguimiento_rpe_entrenamiento',
  HOOPER_15_PLUS: 'seguimiento_hooper_15_plus',
  SALUD_CLINICA: 'tratamiento_salud_clinica',
  ANTROPOMETRIA: 'tratamiento_antropometria',
} as const;

export type RgpdPurposeId =
  | 'difusion_web'
  | 'difusion_redes'
  | 'difusion_prensa'
  | 'difusion_streaming'
  | 'captacion_interna_analisis'
  | 'seguimiento_rpe_entrenamiento'
  | 'seguimiento_rendimiento_hooper_rpe'
  | 'seguimiento_hooper_15_plus'
  | 'tratamiento_salud_clinica'
  | 'tratamiento_antropometria';

export type RgpdDecisionType = 'OTORGADO' | 'DENEGADO' | 'REVOCADO';

export interface RgpdPurposeDefinition {
  purpose: RgpdPurposeId;
  label: string;
  optional: boolean;
  requiresExplicitConsent: boolean;
  currentlyBlockedByPolicy: boolean;
  legalBasis: string;
}

export const RGPD_PURPOSES_CATALOG: Record<RgpdPurposeId, RgpdPurposeDefinition> = {
  difusion_web: {
    purpose: 'difusion_web',
    label: 'Difusión de imágenes en web oficial del club',
    optional: true,
    requiresExplicitConsent: false,
    currentlyBlockedByPolicy: false,
    legalBasis: 'ART_6_1_A_CONSENTIMIENTO',
  },
  difusion_redes: {
    purpose: 'difusion_redes',
    label: 'Difusión de imágenes en redes sociales del club',
    optional: true,
    requiresExplicitConsent: false,
    currentlyBlockedByPolicy: false,
    legalBasis: 'ART_6_1_A_CONSENTIMIENTO',
  },
  difusion_prensa: {
    purpose: 'difusion_prensa',
    label: 'Difusión en prensa y medios deportivos',
    optional: true,
    requiresExplicitConsent: false,
    currentlyBlockedByPolicy: false,
    legalBasis: 'ART_6_1_A_CONSENTIMIENTO',
  },
  difusion_streaming: {
    purpose: 'difusion_streaming',
    label: 'Retransmisión de partidos en streaming',
    optional: true,
    requiresExplicitConsent: false,
    currentlyBlockedByPolicy: false,
    legalBasis: 'ART_6_1_A_CONSENTIMIENTO',
  },
  captacion_interna_analisis: {
    purpose: 'captacion_interna_analisis',
    label: 'Grabación interna para análisis técnico-táctico',
    optional: true,
    requiresExplicitConsent: false,
    currentlyBlockedByPolicy: false,
    legalBasis: 'ART_6_1_A_CONSENTIMIENTO',
  },
  seguimiento_rpe_entrenamiento: {
    purpose: 'seguimiento_rpe_entrenamiento',
    label: 'Seguimiento de carga percibida (RPE) — Independiente',
    optional: true,
    requiresExplicitConsent: true,
    currentlyBlockedByPolicy: false,
    legalBasis: 'ART_6_1_A_CONSENTIMIENTO_Y_ART_9_2_A',
  },
  seguimiento_rendimiento_hooper_rpe: {
    purpose: 'seguimiento_rendimiento_hooper_rpe',
    label: 'Cuestionario Hooper (legado) — Bloqueado',
    optional: true,
    requiresExplicitConsent: true,
    currentlyBlockedByPolicy: true,
    legalBasis: 'ART_6_1_A_CONSENTIMIENTO_Y_ART_9_2_A',
  },
  seguimiento_hooper_15_plus: {
    purpose: 'seguimiento_hooper_15_plus',
    label: 'Cuestionario Hooper 15+ (sueño, fatiga, estrés, DOMS)',
    optional: true,
    requiresExplicitConsent: true,
    currentlyBlockedByPolicy: false,
    legalBasis: 'ART_6_1_A_CONSENTIMIENTO_Y_ART_9_2_A',
  },
  tratamiento_salud_clinica: {
    purpose: 'tratamiento_salud_clinica',
    label: 'Salud clínica (lesiones, seguimiento y valoraciones)',
    optional: true,
    requiresExplicitConsent: true,
    currentlyBlockedByPolicy: true,
    legalBasis: 'ART_6_1_A_CONSENTIMIENTO_Y_ART_9_2_A',
  },
  tratamiento_antropometria: {
    purpose: 'tratamiento_antropometria',
    label: 'Antropometría (mediciones y evolución corporal)',
    optional: true,
    requiresExplicitConsent: true,
    currentlyBlockedByPolicy: true,
    legalBasis: 'ART_6_1_A_CONSENTIMIENTO_Y_ART_9_2_A',
  },
};

export interface PolicyReadRecord {
  userId: string;
  policyVersion: string;
  policySha256: string;
  readAtIso: string;
  eventType: 'POLICY_READ_ACKNOWLEDGED';
}

export interface PurposeConsentRecord {
  id: string;
  playerId: string;
  purpose: RgpdPurposeId;
  decisionType: RgpdDecisionType;
  documentVersion: string;
  documentId: string;
  docIsActive: boolean;
  docStatus: string;
  decidedAtIso: string;
  signerRole: string;
  representativeProfileId: string | null;
  accreditationId: string | null;
  accreditationStatus: string | null;
  accreditationVerifiedAt: string | null;
  accreditationRelationship: string | null;
}

export interface AppAccessEvaluation {
  canEnterApp: true; // Acceso general NUNCA bloqueado por consentimientos opcionales
  showNonBlockingPolicyNotice: boolean;
  optionalConsentsRequiredForAppEntry: false;
}

/**
 * Evalúa el acceso general a la aplicación:
 * - Nunca bloquea la entrada por falta de consentimientos opcionales o por rechazar/revocar RPE.
 * - Si el usuario aún no ha registrado lectura de la política de privacidad, muestra aviso no bloqueante.
 */
export function evaluateAppAccessPolicy(input: {
  policyReadRecord: PolicyReadRecord | null;
  currentPolicyVersion: string;
}): AppAccessEvaluation {
  const hasReadCurrent =
    Boolean(input.policyReadRecord) &&
    input.policyReadRecord?.policyVersion === input.currentPolicyVersion;
  return {
    canEnterApp: true,
    showNonBlockingPolicyNotice: !hasReadCurrent,
    optionalConsentsRequiredForAppEntry: false,
  };
}

/**
 * Registra lectura o puesta a disposición de la política de privacidad (SEPARADA del consentimiento).
 */
export function buildPrivacyPolicyReadRecord(input: {
  userId: string;
  policyVersion: string;
  policySha256: string;
  now?: Date;
}): PolicyReadRecord {
  if (!input.userId || !input.policyVersion || !/^[0-9a-f]{64}$/i.test(input.policySha256)) {
    throw new Error('INVALID_POLICY_READ_EVIDENCE');
  }
  return {
    userId: input.userId,
    policyVersion: input.policyVersion,
    policySha256: input.policySha256.toLowerCase(),
    readAtIso: (input.now ?? new Date()).toISOString(),
    eventType: 'POLICY_READ_ACKNOWLEDGED',
  };
}

/**
 * Evalúa si una funcionalidad concreta está habilitada para un jugador según su última decisión
 * independiente para esa finalidad exacta.
 */
export function evaluateFlexibleFeatureAccess(input: {
  feature: RgpdPurposeId | 'clinical' | 'anthropometry';
  playerBirthDate: string | null | undefined;
  decisionsByPurpose: Partial<Record<RgpdPurposeId, PurposeConsentRecord>>;
  actorRole?: 'player' | 'coach' | 'physical_trainer' | 'clinical_staff' | 'admin' | 'secretary';
  rpeFlags?: {
    rpeEnabled: boolean;
    rpeEmergencyStop: boolean;
    rpeAllowAccreditedMinors: boolean;
    institutionalRpeApprovalActive: boolean;
  };
  hooper15Flags?: {
    hooperEnabled: boolean;
    hooperEmergencyStop: boolean;
    teamHooperEnabled: boolean;
    institutionalHooperApprovalActive: boolean;
  };
  clinicalFlags?: {
    clinicalEnabled: boolean;
    clinicalEmergencyStop: boolean;
  };
  anthropometryFlags?: {
    anthropometryEnabled: boolean;
    anthropometryEmergencyStop: boolean;
  };
  now?: Date;
}): { allowed: boolean; code: string; canStillUseRestOfApp: true } {
  const now = input.now ?? new Date();

  // 1. Claves heredadas 'clinical' y 'anthropometry' SIEMPRE bloqueadas (compatibilidad FLEX-06)
  if (input.feature === 'clinical' || input.feature === 'anthropometry') {
    return { allowed: false, code: 'CLINICAL_AND_ANTHROPOMETRY_BLOCKED', canStillUseRestOfApp: true };
  }

  // 2. Hooper legado SIEMPRE bloqueado (compatibilidad FLEX-06)
  if (input.feature === HOOPER_CONSENT_PURPOSE_LEGACY) {
    return { allowed: false, code: 'HOOPER_PERMANENTLY_BLOCKED_IN_THIS_PHASE', canStillUseRestOfApp: true };
  }

  // 2B. Hooper 15+ independiente ('seguimiento_hooper_15_plus')
  if (input.feature === UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS) {
    const hFlags = input.hooper15Flags ?? {
      hooperEnabled: false,
      hooperEmergencyStop: true,
      teamHooperEnabled: false,
      institutionalHooperApprovalActive: false,
    };
    if (!hFlags.hooperEnabled || hFlags.hooperEmergencyStop) {
      return { allowed: false, code: 'HOOPER_15_PLUS_EMERGENCY_STOP_ACTIVE', canStillUseRestOfApp: true };
    }
    if (!hFlags.teamHooperEnabled || !hFlags.institutionalHooperApprovalActive) {
      return { allowed: false, code: 'HOOPER_15_PLUS_TEAM_OR_APPROVAL_REQUIRED', canStillUseRestOfApp: true };
    }
    if (input.actorRole === 'admin' || input.actorRole === 'secretary') {
      return { allowed: false, code: 'ADMIN_NO_INDIVIDUAL_HOOPER_ACCESS', canStillUseRestOfApp: true };
    }
    const age = evaluateHooper15PlusAge(input.playerBirthDate, now);
    if (!age.valid) {
      return { allowed: false, code: 'INVALID_OR_MISSING_BIRTH_DATE', canStillUseRestOfApp: true };
    }
    if (!age.isEligible15Plus) {
      return { allowed: false, code: 'HOOPER_UNDER_15_BLOCKED', canStillUseRestOfApp: true };
    }
    const hDec = input.decisionsByPurpose[UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS];
    if (!hDec || hDec.purpose !== UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS) {
      return { allowed: false, code: 'HOOPER_15_PLUS_CONSENT_REQUIRED', canStillUseRestOfApp: true };
    }
    if (hDec.decisionType !== 'OTORGADO' || !hDec.docIsActive || hDec.docStatus !== 'APROBADO_VIGENTE') {
      return { allowed: false, code: `HOOPER_15_PLUS_${hDec.decisionType}`, canStillUseRestOfApp: true };
    }
    if (age.isMinor15To17 && hDec.accreditationStatus !== 'ACREDITADA_PLENA') {
      return { allowed: false, code: 'HOOPER_15_PLUS_MINOR_ACCREDITATION_REQUIRED', canStillUseRestOfApp: true };
    }
    return { allowed: true, code: 'HOOPER_15_PLUS_ALLOWED', canStillUseRestOfApp: true };
  }

  // 2C. Salud clínica independiente ('tratamiento_salud_clinica') — fail-closed y sin acceso admin/entrenador
  if (input.feature === UNIFIED_MODULE_PURPOSES.SALUD_CLINICA) {
    const cFlags = input.clinicalFlags ?? { clinicalEnabled: false, clinicalEmergencyStop: true };
    if (!cFlags.clinicalEnabled || cFlags.clinicalEmergencyStop) {
      return { allowed: false, code: 'CLINICAL_MODULE_LOCKED', canStillUseRestOfApp: true };
    }
    if (input.actorRole && input.actorRole !== 'clinical_staff' && input.actorRole !== 'player') {
      return { allowed: false, code: 'CLINICAL_ROLE_FORBIDDEN', canStillUseRestOfApp: true };
    }
    const cDec = input.decisionsByPurpose[UNIFIED_MODULE_PURPOSES.SALUD_CLINICA];
    if (!cDec || cDec.purpose !== UNIFIED_MODULE_PURPOSES.SALUD_CLINICA) {
      return { allowed: false, code: 'CLINICAL_CONSENT_REQUIRED', canStillUseRestOfApp: true };
    }
    if (cDec.decisionType !== 'OTORGADO' || !cDec.docIsActive || cDec.docStatus !== 'APROBADO_VIGENTE') {
      return { allowed: false, code: `CLINICAL_CONSENT_${cDec.decisionType}`, canStillUseRestOfApp: true };
    }
    const age = evaluateHooper15PlusAge(input.playerBirthDate, now);
    if (!age.valid) {
      return { allowed: false, code: 'INVALID_OR_MISSING_BIRTH_DATE', canStillUseRestOfApp: true };
    }
    if (!age.isAdult18Plus && cDec.accreditationStatus !== 'ACREDITADA_PLENA') {
      return { allowed: false, code: 'CLINICAL_MINOR_ACCREDITATION_REQUIRED', canStillUseRestOfApp: true };
    }
    return { allowed: true, code: 'CLINICAL_ALLOWED', canStillUseRestOfApp: true };
  }

  // 2D. Antropometría independiente ('tratamiento_antropometria') — fail-closed
  if (input.feature === UNIFIED_MODULE_PURPOSES.ANTROPOMETRIA) {
    const aFlags = input.anthropometryFlags ?? { anthropometryEnabled: false, anthropometryEmergencyStop: true };
    if (!aFlags.anthropometryEnabled || aFlags.anthropometryEmergencyStop) {
      return { allowed: false, code: 'ANTHROPOMETRY_MODULE_LOCKED', canStillUseRestOfApp: true };
    }
    if (input.actorRole === 'admin' || input.actorRole === 'secretary') {
      return { allowed: false, code: 'ANTHROPOMETRY_ADMIN_FORBIDDEN', canStillUseRestOfApp: true };
    }
    const aDec = input.decisionsByPurpose[UNIFIED_MODULE_PURPOSES.ANTROPOMETRIA];
    if (!aDec || aDec.purpose !== UNIFIED_MODULE_PURPOSES.ANTROPOMETRIA) {
      return { allowed: false, code: 'ANTHROPOMETRY_CONSENT_REQUIRED', canStillUseRestOfApp: true };
    }
    if (aDec.decisionType !== 'OTORGADO' || !aDec.docIsActive || aDec.docStatus !== 'APROBADO_VIGENTE') {
      return { allowed: false, code: `ANTHROPOMETRY_CONSENT_${aDec.decisionType}`, canStillUseRestOfApp: true };
    }
    const age = evaluateHooper15PlusAge(input.playerBirthDate, now);
    if (!age.valid) {
      return { allowed: false, code: 'INVALID_OR_MISSING_BIRTH_DATE', canStillUseRestOfApp: true };
    }
    if (!age.isAdult18Plus && aDec.accreditationStatus !== 'ACREDITADA_PLENA') {
      return { allowed: false, code: 'ANTHROPOMETRY_MINOR_ACCREDITATION_REQUIRED', canStillUseRestOfApp: true };
    }
    return { allowed: true, code: 'ANTHROPOMETRY_ALLOWED', canStillUseRestOfApp: true };
  }

  // 3. RPE independiente: delega en authorizeRpeAllCategories (sin reutilizar jamás Hooper)
  if (input.feature === RPE_ONLY_CONSENT_PURPOSE) {
    const rpeDec = input.decisionsByPurpose[RPE_ONLY_CONSENT_PURPOSE] ?? null;
    const flags = input.rpeFlags ?? {
      rpeEnabled: false,
      rpeEmergencyStop: true,
      rpeAllowAccreditedMinors: true,
      institutionalRpeApprovalActive: false,
    };
    const res = authorizeRpeAllCategories({
      channel: 'rpe',
      rpeEnabled: flags.rpeEnabled,
      rpeEmergencyStop: flags.rpeEmergencyStop,
      rpeAllowAccreditedMinors: flags.rpeAllowAccreditedMinors,
      institutionalRpeApprovalActive: flags.institutionalRpeApprovalActive,
      playerBirthDate: input.playerBirthDate,
      latestConsentDecision: rpeDec
        ? {
            purpose: rpeDec.purpose,
            decisionType: rpeDec.decisionType,
            signerRole: rpeDec.signerRole,
            accreditationId: rpeDec.accreditationId,
            docIsActive: rpeDec.docIsActive,
            docStatus: rpeDec.docStatus,
          }
        : null,
      accreditation:
        rpeDec && rpeDec.accreditationId
          ? {
              id: rpeDec.accreditationId,
              status: rpeDec.accreditationStatus || '',
              verifiedAt: rpeDec.accreditationVerifiedAt,
              relationshipType: rpeDec.accreditationRelationship || '',
            }
          : null,
      now: input.now,
    });
    return { allowed: res.allowed, code: res.code, canStillUseRestOfApp: true };
  }

  // 4. Resto de finalidades opcionales independientes (web, redes, prensa, streaming, análisis)
  const dec = input.decisionsByPurpose[input.feature];
  if (!dec) {
    return { allowed: false, code: 'OPTIONAL_CONSENT_PENDING', canStillUseRestOfApp: true };
  }
  if (dec.decisionType !== 'OTORGADO' || !dec.docIsActive || dec.docStatus !== 'APROBADO_VIGENTE') {
    return { allowed: false, code: `OPTIONAL_CONSENT_${dec.decisionType}`, canStillUseRestOfApp: true };
  }
  if (dec.signerRole === 'FIRMANTE_NO_ACREDITADO') {
    return { allowed: false, code: 'UNACCREDITED_REPRESENTATIVE_BLOCKED', canStillUseRestOfApp: true };
  }

  // Si es menor, exige representación acreditada ACREDITADA_PLENA
  if (input.playerBirthDate && /^\d{4}-\d{2}-\d{2}$/.test(input.playerBirthDate)) {
    const now = input.now ?? new Date();
    const [y, m, d] = input.playerBirthDate.split('-').map(Number);
    const dob = new Date(Date.UTC(y, m - 1, d));
    const cutoff18 = new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));
    if (dob.getTime() > cutoff18.getTime()) {
      if (!dec.accreditationId || dec.accreditationStatus !== 'ACREDITADA_PLENA' || !dec.accreditationVerifiedAt) {
        return { allowed: false, code: 'MINOR_ACCREDITATION_REQUIRED', canStillUseRestOfApp: true };
      }
    }
  }

  return { allowed: true, code: 'OPTIONAL_CONSENT_GRANTED', canStillUseRestOfApp: true };
}
