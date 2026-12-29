import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  evaluateAppAccessPolicy,
  buildPrivacyPolicyReadRecord,
  evaluateFlexibleFeatureAccess,
} from '../rgpd/flexible-consent-service.ts';
import {
  RPE_ONLY_CONSENT_PURPOSE,
  HOOPER_CONSENT_PURPOSE_LEGACY,
} from '../performance/rpe-all-categories-guard.ts';

const PROJECT_DIR =
  'C:/Users/siril/Documents/SPORTING SALADAR/GESTION INTEGRAL DEL CLUB/ANTIGRAVITY/work-prod-48927d9-salud-rendimiento';

const RPE_FLAGS_ACTIVE = {
  rpeEnabled: true,
  rpeEmergencyStop: false,
  rpeAllowAccreditedMinors: true,
  institutionalRpeApprovalActive: true,
};

function makeDecision(purpose, overrides = {}) {
  return {
    id: `dec-${purpose}`,
    playerId: 'player-1',
    purpose,
    decisionType: 'OTORGADO',
    documentVersion: 'v3.0',
    documentId: `doc-${purpose}`,
    docIsActive: true,
    docStatus: 'APROBADO_VIGENTE',
    decidedAtIso: '2026-12-16T10:00:00Z',
    signerRole: 'TITULAR_ADULTO',
    representativeProfileId: null,
    accreditationId: null,
    accreditationStatus: null,
    accreditationVerifiedAt: null,
    accreditationRelationship: null,
    ...overrides,
  };
}

test('FLEX-01: Entrada a la aplicación permitida sin consentimientos opcionales ni lectura previa de política', () => {
  const unread = evaluateAppAccessPolicy({ policyReadRecord: null, currentPolicyVersion: '2026.1' });
  assert.equal(unread.canEnterApp, true);
  assert.equal(unread.showNonBlockingPolicyNotice, true);
  assert.equal(unread.optionalConsentsRequiredForAppEntry, false);

  const readRec = buildPrivacyPolicyReadRecord({
    userId: 'user-1',
    policyVersion: '2026.1',
    policySha256: 'a'.repeat(64),
  });
  assert.equal(readRec.eventType, 'POLICY_READ_ACKNOWLEDGED');
  const afterRead = evaluateAppAccessPolicy({ policyReadRecord: readRec, currentPolicyVersion: '2026.1' });
  assert.equal(afterRead.canEnterApp, true);
  assert.equal(afterRead.showNonBlockingPolicyNotice, false);
});

test('FLEX-02: Usuario acepta una finalidad opcional (difusion_web) y rechaza otra (difusion_redes) sin perder acceso general', () => {
  const decisions = {
    difusion_web: makeDecision('difusion_web', { decisionType: 'OTORGADO' }),
    difusion_redes: makeDecision('difusion_redes', { decisionType: 'DENEGADO' }),
  };
  const web = evaluateFlexibleFeatureAccess({
    feature: 'difusion_web',
    playerBirthDate: '1999-05-10',
    decisionsByPurpose: decisions,
  });
  const redes = evaluateFlexibleFeatureAccess({
    feature: 'difusion_redes',
    playerBirthDate: '1999-05-10',
    decisionsByPurpose: decisions,
  });
  assert.equal(web.allowed, true);
  assert.equal(redes.allowed, false);
  assert.equal(redes.canStillUseRestOfApp, true);
});

test('FLEX-03: Revocación de un consentimiento bloquea inmediatamente la finalidad manteniendo acceso al resto de la app', () => {
  const revokedRpe = evaluateFlexibleFeatureAccess({
    feature: RPE_ONLY_CONSENT_PURPOSE,
    playerBirthDate: '1999-05-10',
    decisionsByPurpose: {
      [RPE_ONLY_CONSENT_PURPOSE]: makeDecision(RPE_ONLY_CONSENT_PURPOSE, { decisionType: 'REVOCADO' }),
    },
    rpeFlags: RPE_FLAGS_ACTIVE,
  });
  assert.equal(revokedRpe.allowed, false);
  assert.equal(revokedRpe.code, 'RPE_CONSENT_NOT_ACTIVE');
  assert.equal(revokedRpe.canStillUseRestOfApp, true);
});

test('FLEX-04: Menores con ACREDITADA_PLENA vs sin acreditación y representante no autorizado', () => {
  const minorAccOk = evaluateFlexibleFeatureAccess({
    feature: RPE_ONLY_CONSENT_PURPOSE,
    playerBirthDate: '2012-03-15',
    decisionsByPurpose: {
      [RPE_ONLY_CONSENT_PURPOSE]: makeDecision(RPE_ONLY_CONSENT_PURPOSE, {
        signerRole: 'TUTOR_LEGAL',
        accreditationId: 'acc-1',
        accreditationStatus: 'ACREDITADA_PLENA',
        accreditationVerifiedAt: '2026-09-01T10:00:00Z',
        accreditationRelationship: 'MADRE',
      }),
    },
    rpeFlags: RPE_FLAGS_ACTIVE,
  });
  assert.equal(minorAccOk.allowed, true);

  const minorNoAcc = evaluateFlexibleFeatureAccess({
    feature: RPE_ONLY_CONSENT_PURPOSE,
    playerBirthDate: '2012-03-15',
    decisionsByPurpose: {
      [RPE_ONLY_CONSENT_PURPOSE]: makeDecision(RPE_ONLY_CONSENT_PURPOSE, {
        signerRole: 'TUTOR_LEGAL',
        accreditationId: null,
      }),
    },
    rpeFlags: RPE_FLAGS_ACTIVE,
  });
  assert.equal(minorNoAcc.allowed, false);
  assert.equal(minorNoAcc.code, 'MINOR_ACCREDITED_REPRESENTATION_REQUIRED');

  const unaccreditedRep = evaluateFlexibleFeatureAccess({
    feature: 'difusion_web',
    playerBirthDate: '2012-03-15',
    decisionsByPurpose: {
      difusion_web: makeDecision('difusion_web', { signerRole: 'FIRMANTE_NO_ACREDITADO' }),
    },
  });
  assert.equal(unaccreditedRep.allowed, false);
  assert.equal(unaccreditedRep.code, 'UNACCREDITED_REPRESENTATIVE_BLOCKED');
});

test('FLEX-05: RPE con consentimiento válido vs sin consentimiento vs consentimiento Hooper (0 reutilización) vs emergencia', () => {
  const validRpe = evaluateFlexibleFeatureAccess({
    feature: RPE_ONLY_CONSENT_PURPOSE,
    playerBirthDate: '1999-05-10',
    decisionsByPurpose: { [RPE_ONLY_CONSENT_PURPOSE]: makeDecision(RPE_ONLY_CONSENT_PURPOSE) },
    rpeFlags: RPE_FLAGS_ACTIVE,
  });
  assert.equal(validRpe.allowed, true);

  const noRpe = evaluateFlexibleFeatureAccess({
    feature: RPE_ONLY_CONSENT_PURPOSE,
    playerBirthDate: '1999-05-10',
    decisionsByPurpose: {},
    rpeFlags: RPE_FLAGS_ACTIVE,
  });
  assert.equal(noRpe.allowed, false);
  assert.equal(noRpe.canStillUseRestOfApp, true);

  const hooperOnly = evaluateFlexibleFeatureAccess({
    feature: RPE_ONLY_CONSENT_PURPOSE,
    playerBirthDate: '1999-05-10',
    decisionsByPurpose: { [HOOPER_CONSENT_PURPOSE_LEGACY]: makeDecision(HOOPER_CONSENT_PURPOSE_LEGACY) },
    rpeFlags: RPE_FLAGS_ACTIVE,
  });
  assert.equal(hooperOnly.allowed, false);
  assert.equal(hooperOnly.code, 'RPE_CONSENT_MISSING');

  const emergencyStop = evaluateFlexibleFeatureAccess({
    feature: RPE_ONLY_CONSENT_PURPOSE,
    playerBirthDate: '1999-05-10',
    decisionsByPurpose: { [RPE_ONLY_CONSENT_PURPOSE]: makeDecision(RPE_ONLY_CONSENT_PURPOSE) },
    rpeFlags: { ...RPE_FLAGS_ACTIVE, rpeEmergencyStop: true },
  });
  assert.equal(emergencyStop.allowed, false);
  assert.equal(emergencyStop.code, 'RPE_GLOBALLY_DISABLED');
});

test('FLEX-06: Hooper, Salud clínica y Antropometría permanecen bloqueados; rgpd-pendiente ya no bloquea entrada general', () => {
  for (const blocked of [HOOPER_CONSENT_PURPOSE_LEGACY, 'clinical', 'anthropometry']) {
    const res = evaluateFlexibleFeatureAccess({
      feature: blocked,
      playerBirthDate: '1999-05-10',
      decisionsByPurpose: { [HOOPER_CONSENT_PURPOSE_LEGACY]: makeDecision(HOOPER_CONSENT_PURPOSE_LEGACY) },
      rpeFlags: RPE_FLAGS_ACTIVE,
    });
    assert.equal(res.allowed, false);
    assert.equal(res.canStillUseRestOfApp, true);
  }

  const rgpdPage = fs.readFileSync(path.join(PROJECT_DIR, 'src/app/dashboard/rgpd-pendiente/page.tsx'), 'utf8');
  assert.match(rgpdPage, /Continuar a la aplicación/);
  assert.doesNotMatch(rgpdPage, /Debes aceptar la Política de Privacidad para continuar/);
});
