/**
 * Sporting Saladar — Verificación Individual en Servidor de Consentimiento Explícito
 * y Representación Legal para Recogida de Salud y Rendimiento (Hooper / RPE)
 * Archivo: src/lib/performance/health-consent-guard.ts
 *
 * Reglas obligatorias (Art. 9.2.a RGPD y LOPDGDD):
 * 1. Exclusivamente ejecutable en servidor (server-only).
 * 2. NUNCA utiliza players.gdpr_consent, players.consent_rgpd_at ni players.privacy_policy_accepted
 *    como sustituto del consentimiento explícito de salud y seguimiento Hooper/RPE.
 * 3. Verifica contra el registro permanente RGPD:
 *    - public.rgpd_consent_decisions (purpose = 'seguimiento_rendimiento_hooper_rpe', última decisión 'OTORGADO', no revocada).
 *    - public.rgpd_legal_documents (is_active = true, legal_validation_status = 'APROBADO_VIGENTE', text_sha256 y version_code).
 *    - public.rgpd_representation_accreditations (cuando el jugador es menor de edad según criterio parametrizado:
 *      accreditation_status IN ('ACREDITADA_PLENA', 'REPRESENTACION_ACREDITADA') y verified_at IS NOT NULL).
 * 4. Comportamiento fail-closed: si falta información, fecha de nacimiento, versión documental,
 *    representación verificada o el consentimiento fue revocado/denegado, bloquea la operación.
 */

import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { isAdultsOnlyHealthModeActive } from '@/lib/health-guard';
import { ACTIVE_SEASON_ID, CLOSED_SEASON_ID } from './team-tracking-config';
import type { HealthMetricChannel } from './team-health-shared';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const HOOPER_RPE_CONSENT_PURPOSE = 'seguimiento_rendimiento_hooper_rpe' as const;
export const CLINICAL_HEALTH_CONSENT_PURPOSE = 'seguimiento_clinico_salud' as const;

export type HealthConsentChannel = HealthMetricChannel | 'clinical';

/**
 * Criterio de mayoría de edad y representación legal parametrizable.
 * Por defecto permanece cerrado al umbral legal de mayoría de edad civil (18 años)
 * exigiendo representación legal verificada para todo menor de 18 años hasta validación jurídica expresa.
 */
export interface HealthConsentAgePolicy {
  /** Edad a partir de la cual el futbolista puede otorgar por sí mismo consentimiento sin tutor (por defecto 18). */
  adultAgeThreshold: number;
  /** Si se exige representación legal acreditada para todos los menores por debajo de adultAgeThreshold (por defecto true). */
  requireVerifiedRepresentationForMinors: boolean;
  /** Si true (o si HEALTH_ADULTS_ONLY_MODE=true), bloquea a menores incluso con representante acreditado. */
  blockMinorsEvenWithAccreditation?: boolean;
}

export const DEFAULT_HEALTH_CONSENT_AGE_POLICY: HealthConsentAgePolicy = {
  adultAgeThreshold: 18,
  requireVerifiedRepresentationForMinors: true,
};

export type HealthConsentBlockCode =
  | 'ALLOWED'
  | 'INVALID_PARAMETERS'
  | 'ARCHIVED_SEASON'
  | 'PLAYER_NOT_FOUND'
  | 'CLUB_MISMATCH'
  | 'BIRTH_DATE_UNVERIFIED'
  | 'ADULTS_ONLY_MINORS_BLOCKED'
  | 'CONSENT_NOT_FOUND'
  | 'CONSENT_REVOKED'
  | 'CONSENT_DENIED'
  | 'CONSENT_NOT_GRANTED'
  | 'LEGAL_DOCUMENT_MISSING'
  | 'LEGAL_DOCUMENT_NOT_APPROVED'
  | 'MINOR_REPRESENTATION_REQUIRED'
  | 'MINOR_REPRESENTATION_NOT_VERIFIED'
  | 'ADULT_SIGNER_INVALID'
  | 'VERIFICATION_ERROR';

export interface PlayerHealthConsentVerificationResult {
  allowed: boolean;
  code: HealthConsentBlockCode;
  reason?: string;
  playerId: string;
  isAdult?: boolean;
  ageYears?: number;
  consentDecisionId?: string;
  legalDocumentId?: string;
  legalDocumentVersion?: string;
  decidedAt?: string;
  accreditationId?: string | null;
}

function assertServerOnly() {
  if (typeof window !== 'undefined') {
    throw new Error('[health-consent-guard] Acceso denegado: módulo exclusivo de servidor.');
  }
}

/**
 * Calcula la edad cumplida en años a partir de una fecha YYYY-MM-DD respecto a una fecha de referencia.
 * Devuelve null si la fecha no es válida o es futura.
 */
export function calculateCompletedYears(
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

  if (!/^\d{4}-\d{2}-\d{2}$/.test(rawStr)) {
    return null;
  }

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

  const refY = referenceDate.getUTCFullYear();
  const refM = referenceDate.getUTCMonth() + 1;
  const refD = referenceDate.getUTCDate();

  let age = refY - y;
  if (refM < m || (refM === m && refD < d)) {
    age--;
  }

  if (age < 0 || age > 120) {
    return null;
  }
  return age;
}

export interface VerifyPlayerHealthCollectionConsentParams {
  clubId: string;
  playerId: string;
  channel?: HealthConsentChannel;
  purpose?: string;
  seasonId?: string;
  adminClient?: any;
  referenceDate?: Date;
  agePolicy?: Partial<HealthConsentAgePolicy>;
}

/**
 * Verifica de forma centralizada en servidor (fail-closed) si un jugador concreto
 * cuenta con autorización/consentimiento individual vigente en RGPD v2 para la finalidad
 * indicada (por defecto `'seguimiento_rendimiento_hooper_rpe'`), documento legal activo
 * aprobado y, cuando es menor de edad, representación legal verificada.
 */
export async function verifyPlayerHealthCollectionConsent(
  params: VerifyPlayerHealthCollectionConsentParams
): Promise<PlayerHealthConsentVerificationResult> {
  assertServerOnly();

  const {
    clubId,
    playerId,
    channel: rawChannel,
    purpose: rawPurpose,
    seasonId = ACTIVE_SEASON_ID,
    adminClient: customClient,
    referenceDate = new Date(),
    agePolicy: customAgePolicy,
  } = params;

  const targetPurpose = (rawPurpose || '').trim() || HOOPER_RPE_CONSENT_PURPOSE;
  const channel: HealthConsentChannel =
    rawChannel || (targetPurpose === HOOPER_RPE_CONSENT_PURPOSE ? 'hooper' : 'clinical');
  const channelLabel =
    channel === 'hooper'
      ? 'bienestar diario (Hooper)'
      : channel === 'rpe'
      ? 'percepción de esfuerzo (RPE)'
      : 'seguimiento clínico de salud';
  const policy: HealthConsentAgePolicy = {
    ...DEFAULT_HEALTH_CONSENT_AGE_POLICY,
    ...customAgePolicy,
  };

  if (
    !clubId ||
    !playerId ||
    !seasonId ||
    !UUID_REGEX.test(clubId) ||
    !UUID_REGEX.test(playerId) ||
    !UUID_REGEX.test(seasonId)
  ) {
    return {
      allowed: false,
      code: 'INVALID_PARAMETERS',
      playerId: playerId || '',
      reason: `Identificadores inválidos al verificar el consentimiento individual de ${channelLabel}.`,
    };
  }

  if (seasonId === CLOSED_SEASON_ID) {
    return {
      allowed: false,
      code: 'ARCHIVED_SEASON',
      playerId,
      reason: 'No se permite recoger datos de salud o rendimiento en una temporada archivada.',
    };
  }

  const supabase = customClient || createAdminClient();

  try {
    // 1. Verificar identidad del jugador, pertenencia al club y fecha de nacimiento
    const { data: player, error: plErr } = await supabase
      .from('players')
      .select('id, club_id, team_id, birth_date, status')
      .eq('id', playerId)
      .maybeSingle();

    if (plErr || !player) {
      return {
        allowed: false,
        code: 'PLAYER_NOT_FOUND',
        playerId,
        reason: 'Jugador no encontrado al verificar el consentimiento individual RGPD.',
      };
    }

    if (player.club_id !== clubId) {
      return {
        allowed: false,
        code: 'CLUB_MISMATCH',
        playerId,
        reason: 'El jugador no pertenece al club autorizado.',
      };
    }

    // Fail-closed si no consta fecha de nacimiento verificable para determinar mayoría de edad / minoría
    const ageYears = calculateCompletedYears(player.birth_date, referenceDate);
    if (ageYears === null) {
      return {
        allowed: false,
        code: 'BIRTH_DATE_UNVERIFIED',
        playerId,
        reason: `Recogida de ${channelLabel} bloqueada: el jugador no tiene fecha de nacimiento verificada para acreditar mayoría de edad o representación legal (Art. 8 y 9 RGPD).`,
      };
    }

    const isAdult = ageYears >= policy.adultAgeThreshold;
    const adultsOnlyEnforced =
      policy.blockMinorsEvenWithAccreditation === true || isAdultsOnlyHealthModeActive();

    if (adultsOnlyEnforced && !isAdult) {
      return {
        allowed: false,
        code: 'ADULTS_ONLY_MINORS_BLOCKED',
        playerId,
        isAdult: false,
        ageYears,
        reason: `Tratamiento de ${channelLabel} bloqueado: el modo exclusivo para mayores de ${policy.adultAgeThreshold} años impide tratar datos de menores incluso con representación acreditada.`,
      };
    }

    // 2. Consultar decisiones del jugador en la temporada activa para la finalidad solicitada
    //    (NUNCA consentimiento general de inscripción ni urgencias básicas)
    const { data: decisions, error: decErr } = await supabase
      .from('rgpd_consent_decisions')
      .select(
        'id, player_id, club_id, season_id, legal_document_id, purpose, decision_type, decision_outcome, subject_is_adult, signer_role, signer_profile_id, signer_name_snapshot, accreditation_id, decided_at, created_at'
      )
      .eq('player_id', playerId)
      .eq('club_id', clubId)
      .eq('season_id', seasonId)
      .eq('purpose', targetPurpose)
      .order('decided_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(5);

    if (decErr || !decisions || decisions.length === 0) {
      return {
        allowed: false,
        code: 'CONSENT_NOT_FOUND',
        playerId,
        isAdult,
        ageYears,
        reason: `Tratamiento de ${channelLabel} bloqueado: no consta autorización individual vigente para la finalidad '${targetPurpose}' en el registro RGPD v2.`,
      };
    }

    const latestDecision = decisions[0];

    // 3. Verificar que la última decisión sea OTORGADO y no esté revocada ni denegada ni sea mera importación histórica
    if (
      latestDecision.decision_type === 'REVOCADO' ||
      latestDecision.decision_outcome === 'REVOCADO'
    ) {
      return {
        allowed: false,
        code: 'CONSENT_REVOKED',
        playerId,
        isAdult,
        ageYears,
        consentDecisionId: latestDecision.id,
        reason: `Tratamiento de ${channelLabel} bloqueado: la autorización para '${targetPurpose}' ha sido revocada.`,
      };
    }

    if (
      latestDecision.decision_type === 'DENEGADO' ||
      latestDecision.decision_outcome === 'DENEGADO'
    ) {
      return {
        allowed: false,
        code: 'CONSENT_DENIED',
        playerId,
        isAdult,
        ageYears,
        consentDecisionId: latestDecision.id,
        reason: `Tratamiento de ${channelLabel} bloqueado: la autorización para '${targetPurpose}' fue denegada.`,
      };
    }

    if (
      latestDecision.decision_type !== 'OTORGADO' ||
      (latestDecision.decision_outcome && latestDecision.decision_outcome !== 'OTORGADO')
    ) {
      return {
        allowed: false,
        code: 'CONSENT_NOT_GRANTED',
        playerId,
        isAdult,
        ageYears,
        consentDecisionId: latestDecision.id,
        reason: `Tratamiento de ${channelLabel} bloqueado: no existe autorización otorgada vigente para '${targetPurpose}'.`,
      };
    }

    // Verificar trazabilidad mínima (timestamp decided_at y legal_document_id)
    if (
      !latestDecision.decided_at ||
      !latestDecision.legal_document_id ||
      !UUID_REGEX.test(latestDecision.legal_document_id)
    ) {
      return {
        allowed: false,
        code: 'LEGAL_DOCUMENT_MISSING',
        playerId,
        isAdult,
        ageYears,
        consentDecisionId: latestDecision.id,
        reason: `Recogida de ${channelLabel} bloqueada: el registro de consentimiento carece de documento legal o marca temporal verificable.`,
      };
    }

    // 4. Verificar versión de documento legal vigente, activa y aprobada para esta finalidad
    const { data: legalDoc, error: docErr } = await supabase
      .from('rgpd_legal_documents')
      .select(
        'id, club_id, season_id, version_code, purpose, text_sha256, special_condition_article_9, legal_validation_status, is_active'
      )
      .eq('id', latestDecision.legal_document_id)
      .eq('club_id', clubId)
      .eq('season_id', seasonId)
      .maybeSingle();

    if (docErr || !legalDoc) {
      return {
        allowed: false,
        code: 'LEGAL_DOCUMENT_MISSING',
        playerId,
        isAdult,
        ageYears,
        consentDecisionId: latestDecision.id,
        reason: `Recogida de ${channelLabel} bloqueada: no se encontró el documento legal asociado al consentimiento Hooper/RPE.`,
      };
    }

    if (
      legalDoc.purpose !== targetPurpose ||
      legalDoc.is_active !== true ||
      legalDoc.legal_validation_status !== 'APROBADO_VIGENTE' ||
      !legalDoc.version_code ||
      !legalDoc.text_sha256 ||
      String(legalDoc.text_sha256).trim().length < 32
    ) {
      return {
        allowed: false,
        code: 'LEGAL_DOCUMENT_NOT_APPROVED',
        playerId,
        isAdult,
        ageYears,
        consentDecisionId: latestDecision.id,
        legalDocumentId: legalDoc.id,
        legalDocumentVersion: legalDoc.version_code,
        reason: `Tratamiento de ${channelLabel} bloqueado: la versión del documento legal para '${targetPurpose}' no está aprobada o vigente (pendiente de validación jurídica).`,
      };
    }

    // 5. Verificar condición de edad y representación legal cuando corresponda
    if (!isAdult && policy.requireVerifiedRepresentationForMinors) {
      const validMinorSignerRoles = new Set(['TUTOR_LEGAL', 'REPRESENTANTE_JUDICIAL']);
      if (!validMinorSignerRoles.has(latestDecision.signer_role)) {
        return {
          allowed: false,
          code: 'MINOR_REPRESENTATION_REQUIRED',
          playerId,
          isAdult: false,
          ageYears,
          consentDecisionId: latestDecision.id,
          legalDocumentId: legalDoc.id,
          legalDocumentVersion: legalDoc.version_code,
          reason: `Tratamiento de ${channelLabel} bloqueado: el deportista es menor de edad y la autorización debe ser otorgada por su madre, padre o tutor legal acreditado.`,
        };
      }

      let accreditationQuery = supabase
        .from('rgpd_representation_accreditations')
        .select('id, player_id, club_id, accreditation_status, verified_at, revoked_at, verified_by_profile_id')
        .eq('player_id', playerId)
        .eq('club_id', clubId);

      if (latestDecision.accreditation_id && UUID_REGEX.test(latestDecision.accreditation_id)) {
        accreditationQuery = accreditationQuery.eq('id', latestDecision.accreditation_id);
      }

      const { data: accRows, error: accErr } = await accreditationQuery;
      const verifiedAcc = (accRows || []).find(
        (a: any) =>
          a &&
          a.player_id === playerId &&
          a.club_id === clubId &&
          (a.accreditation_status === 'ACREDITADA_PLENA' ||
            a.accreditation_status === 'REPRESENTACION_ACREDITADA') &&
          Boolean(a.verified_at) &&
          !a.revoked_at
      );

      if (accErr || !verifiedAcc) {
        return {
          allowed: false,
          code: 'MINOR_REPRESENTATION_NOT_VERIFIED',
          playerId,
          isAdult: false,
          ageYears,
          consentDecisionId: latestDecision.id,
          legalDocumentId: legalDoc.id,
          legalDocumentVersion: legalDoc.version_code,
          reason: `Recogida de ${channelLabel} bloqueada: la representación legal o patria potestad del menor está pendiente de acreditación documental verificada.`,
        };
      }

      return {
        allowed: true,
        code: 'ALLOWED',
        playerId,
        isAdult: false,
        ageYears,
        consentDecisionId: latestDecision.id,
        legalDocumentId: legalDoc.id,
        legalDocumentVersion: legalDoc.version_code,
        decidedAt: latestDecision.decided_at,
        accreditationId: verifiedAcc.id,
      };
    }

    // Caso jugador adulto (ageYears >= adultAgeThreshold)
    if (
      latestDecision.signer_role !== 'TITULAR_ADULTO' ||
      latestDecision.subject_is_adult !== true
    ) {
      return {
        allowed: false,
        code: 'ADULT_SIGNER_INVALID',
        playerId,
        isAdult: true,
        ageYears,
        consentDecisionId: latestDecision.id,
        legalDocumentId: legalDoc.id,
        legalDocumentVersion: legalDoc.version_code,
        reason: `Recogida de ${channelLabel} bloqueada: el deportista mayor de edad debe constar como firmante titular adulto de su consentimiento explícito.`,
      };
    }

    return {
      allowed: true,
      code: 'ALLOWED',
      playerId,
      isAdult: true,
      ageYears,
      consentDecisionId: latestDecision.id,
      legalDocumentId: legalDoc.id,
      legalDocumentVersion: legalDoc.version_code,
      decidedAt: latestDecision.decided_at,
      accreditationId: null,
    };
  } catch (err: any) {
    console.warn('[verifyPlayerHealthCollectionConsent] Fail-closed por error:', err?.message || err);
    return {
      allowed: false,
      code: 'VERIFICATION_ERROR',
      playerId,
      reason: `No se pudo verificar el consentimiento individual RGPD para la recogida de ${channelLabel}.`,
    };
  }
}

/**
 * Evalúa en lote el consentimiento explícito individual Hooper/RPE para una lista de jugadores
 * del mismo club y temporada activa, devolviendo un Map<playerId, PlayerHealthConsentVerificationResult>.
 */
export async function verifyBatchPlayersHealthCollectionConsent(params: {
  clubId: string;
  playerIds: string[];
  channel?: HealthConsentChannel;
  purpose?: string;
  seasonId?: string;
  adminClient?: any;
  referenceDate?: Date;
  agePolicy?: Partial<HealthConsentAgePolicy>;
}): Promise<Map<string, PlayerHealthConsentVerificationResult>> {
  assertServerOnly();
  const resultMap = new Map<string, PlayerHealthConsentVerificationResult>();
  const uniqueIds = Array.from(new Set((params.playerIds || []).filter((id) => UUID_REGEX.test(id))));

  await Promise.all(
    uniqueIds.map(async (playerId) => {
      const res = await verifyPlayerHealthCollectionConsent({
        clubId: params.clubId,
        playerId,
        channel: params.channel,
        purpose: params.purpose,
        seasonId: params.seasonId,
        adminClient: params.adminClient,
        referenceDate: params.referenceDate,
        agePolicy: params.agePolicy,
      });
      resultMap.set(playerId, res);
    })
  );

  return resultMap;
}
