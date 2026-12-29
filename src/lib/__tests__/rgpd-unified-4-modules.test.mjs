import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  evaluateAppAccessPolicy,
  buildPrivacyPolicyReadRecord,
  evaluateFlexibleFeatureAccess,
  UNIFIED_MODULE_PURPOSES,
  RGPD_PURPOSES_CATALOG,
} from '../rgpd/flexible-consent-service.ts';

const mig15Sql = fs.readFileSync(
  path.join(
    process.cwd(),
    'FINAL_SECURITY_PACKAGE',
    'migrations',
    '15_20261217020000_rgpd_unified_4_modules_audit.sql'
  ),
  'utf8'
);

const now = new Date('2026-12-17T12:00:00Z');
const mkDecision = (purpose, overrides = {}) => ({
  id: `dec-${purpose}`,
  playerId: 'player-1',
  purpose,
  decisionType: 'OTORGADO',
  documentVersion: 'v1.0',
  documentId: `doc-${purpose}`,
  docIsActive: true,
  docStatus: 'APROBADO_VIGENTE',
  decidedAtIso: '2026-12-17T10:00:00Z',
  signerRole: 'JUGADOR_ADULTO',
  representativeProfileId: null,
  accreditationId: null,
  accreditationStatus: null,
  accreditationVerifiedAt: null,
  accreditationRelationship: null,
  ...overrides,
});

test('UNI-01: Lectura de política de privacidad separada y acceso general SIN bloqueo RGPD', () => {
  const beforeRead = evaluateAppAccessPolicy({ policyReadRecord: null, currentPolicyVersion: '2026.1' });
  assert.equal(beforeRead.canEnterApp, true);
  assert.equal(beforeRead.showNonBlockingPolicyNotice, true);
  assert.equal(beforeRead.optionalConsentsRequiredForAppEntry, false);

  const rec = buildPrivacyPolicyReadRecord({
    userId: 'user-1',
    policyVersion: '2026.1',
    policySha256: 'a'.repeat(64),
    now,
  });
  const afterRead = evaluateAppAccessPolicy({ policyReadRecord: rec, currentPolicyVersion: '2026.1' });
  assert.equal(afterRead.canEnterApp, true);
  assert.equal(afterRead.showNonBlockingPolicyNotice, false);
});

test('UNI-02: Las 4 finalidades existen en el catálogo y son estrictamente independientes (0 reutilización cruzada)', () => {
  assert.ok(RGPD_PURPOSES_CATALOG[UNIFIED_MODULE_PURPOSES.RPE]);
  assert.ok(RGPD_PURPOSES_CATALOG[UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS]);
  assert.ok(RGPD_PURPOSES_CATALOG[UNIFIED_MODULE_PURPOSES.SALUD_CLINICA]);
  assert.ok(RGPD_PURPOSES_CATALOG[UNIFIED_MODULE_PURPOSES.ANTROPOMETRIA]);

  // Consentir RPE NO autoriza Hooper 15+, ni Salud clínica, ni Antropometría
  const onlyRpe = { [UNIFIED_MODULE_PURPOSES.RPE]: mkDecision(UNIFIED_MODULE_PURPOSES.RPE) };
  const hRes = evaluateFlexibleFeatureAccess({
    feature: UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS,
    playerBirthDate: '2004-01-01',
    decisionsByPurpose: onlyRpe,
    hooper15Flags: { hooperEnabled: true, hooperEmergencyStop: false, teamHooperEnabled: true, institutionalHooperApprovalActive: true },
    now,
  });
  assert.equal(hRes.allowed, false);
  assert.equal(hRes.code, 'HOOPER_15_PLUS_CONSENT_REQUIRED');

  const cRes = evaluateFlexibleFeatureAccess({
    feature: UNIFIED_MODULE_PURPOSES.SALUD_CLINICA,
    playerBirthDate: '2004-01-01',
    decisionsByPurpose: onlyRpe,
    actorRole: 'clinical_staff',
    clinicalFlags: { clinicalEnabled: true, clinicalEmergencyStop: false },
    now,
  });
  assert.equal(cRes.allowed, false);
  assert.equal(cRes.code, 'CLINICAL_CONSENT_REQUIRED');
});

test('UNI-03: Revocación de un módulo lo detiene inmediatamente sin bloquear otros módulos ni la app', () => {
  const decisions = {
    [UNIFIED_MODULE_PURPOSES.RPE]: mkDecision(UNIFIED_MODULE_PURPOSES.RPE, { decisionType: 'OTORGADO' }),
    [UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS]: mkDecision(UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS, { decisionType: 'REVOCADO' }),
  };
  const rpeRes = evaluateFlexibleFeatureAccess({
    feature: UNIFIED_MODULE_PURPOSES.RPE,
    playerBirthDate: '2004-01-01',
    decisionsByPurpose: decisions,
    rpeFlags: { rpeEnabled: true, rpeEmergencyStop: false, rpeAllowAccreditedMinors: true, institutionalRpeApprovalActive: true },
    now,
  });
  assert.equal(rpeRes.allowed, true);

  const hooperRes = evaluateFlexibleFeatureAccess({
    feature: UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS,
    playerBirthDate: '2004-01-01',
    decisionsByPurpose: decisions,
    hooper15Flags: { hooperEnabled: true, hooperEmergencyStop: false, teamHooperEnabled: true, institutionalHooperApprovalActive: true },
    now,
  });
  assert.equal(hooperRes.allowed, false);
  assert.equal(hooperRes.code, 'HOOPER_15_PLUS_REVOCADO');
  assert.equal(hooperRes.canStillUseRestOfApp, true);
});

test('UNI-04: Menores en Hooper 15+ (<15 bloqueado; 15-17 exige ACREDITADA_PLENA)', () => {
  const hFlags = { hooperEnabled: true, hooperEmergencyStop: false, teamHooperEnabled: true, institutionalHooperApprovalActive: true };
  const under15 = evaluateFlexibleFeatureAccess({
    feature: UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS,
    playerBirthDate: '2011-12-18',
    decisionsByPurpose: { [UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS]: mkDecision(UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS, { accreditationStatus: 'ACREDITADA_PLENA' }) },
    hooper15Flags: hFlags,
    now,
  });
  assert.equal(under15.allowed, false);
  assert.equal(under15.code, 'HOOPER_UNDER_15_BLOCKED');

  const minor15NoAcc = evaluateFlexibleFeatureAccess({
    feature: UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS,
    playerBirthDate: '2011-12-17',
    decisionsByPurpose: { [UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS]: mkDecision(UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS, { accreditationStatus: 'PENDIENTE' }) },
    hooper15Flags: hFlags,
    now,
  });
  assert.equal(minor15NoAcc.allowed, false);
  assert.equal(minor15NoAcc.code, 'HOOPER_15_PLUS_MINOR_ACCREDITATION_REQUIRED');

  const minor15Ok = evaluateFlexibleFeatureAccess({
    feature: UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS,
    playerBirthDate: '2011-12-17',
    decisionsByPurpose: { [UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS]: mkDecision(UNIFIED_MODULE_PURPOSES.HOOPER_15_PLUS, { accreditationStatus: 'ACREDITADA_PLENA' }) },
    hooper15Flags: hFlags,
    now,
  });
  assert.equal(minor15Ok.allowed, true);
});

test('UNI-05: Administración y entrenadores sin acceso accidental a Salud clínica individual', () => {
  const decisions = { [UNIFIED_MODULE_PURPOSES.SALUD_CLINICA]: mkDecision(UNIFIED_MODULE_PURPOSES.SALUD_CLINICA) };
  for (const role of ['admin', 'secretary', 'coach']) {
    const res = evaluateFlexibleFeatureAccess({
      feature: UNIFIED_MODULE_PURPOSES.SALUD_CLINICA,
      playerBirthDate: '2004-01-01',
      decisionsByPurpose: decisions,
      actorRole: role,
      clinicalFlags: { clinicalEnabled: true, clinicalEmergencyStop: false },
      now,
    });
    assert.equal(res.allowed, false);
    assert.equal(res.code, 'CLINICAL_ROLE_FORBIDDEN');
  }
});

test('UNI-06: Migración 15 garantiza append-only en rgpd_consent_decisions y tabla separada rgpd_privacy_policy_reads con RLS', () => {
  assert.match(mig15Sql, /CREATE TABLE IF NOT EXISTS public\.rgpd_privacy_policy_reads/);
  assert.match(mig15Sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(mig15Sql, /FORCE ROW LEVEL SECURITY/);
  assert.match(mig15Sql, /trg_rgpd_consent_decisions_append_only/);
  assert.match(mig15Sql, /BEFORE UPDATE OR DELETE ON public\.rgpd_consent_decisions/);
  assert.match(mig15Sql, /get_player_module_consent_status/);
});
