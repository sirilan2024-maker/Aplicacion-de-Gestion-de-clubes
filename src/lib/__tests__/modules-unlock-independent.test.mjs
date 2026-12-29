import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAllIndependentModuleStates,
  evaluateIndependentModuleUnlock,
} from '../performance/module-flags.ts';
import { UNIFIED_MODULE_PURPOSES } from '../rgpd/flexible-consent-service.ts';

const now = new Date('2026-12-17T12:00:00Z');
const mkDec = (purpose, overrides = {}) => ({
  id: `dec-${purpose}`,
  playerId: 'player-1',
  purpose,
  decisionType: 'OTORGADO',
  documentVersion: '2026.1',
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

test('MOD-01: Los 4 módulos nacen APAGADOS (fail-closed) cuando no hay variables configuradas', () => {
  const states = getAllIndependentModuleStates({});
  for (const key of ['rpe', 'hooper_15_plus', 'salud_clinica', 'antropometria']) {
    assert.equal(states[key].enabled, false);
    assert.equal(states[key].emergencyStop, true);
    assert.equal(states[key].active, false);
  }
});

test('MOD-02: Habilitar 1 módulo NO habilita ninguno de los otros 3', () => {
  const envOnlyRpe = { NEXT_PUBLIC_RPE_ENABLED: 'true', RPE_EMERGENCY_STOP: 'false' };
  const states = getAllIndependentModuleStates(envOnlyRpe);
  assert.equal(states.rpe.active, true);
  assert.equal(states.hooper_15_plus.active, false);
  assert.equal(states.salud_clinica.active, false);
  assert.equal(states.antropometria.active, false);
});

test('MOD-03: Aceptar una finalidad en /dashboard/privacidad NO activa las otras ni salta kill-switches', () => {
  const onlyRpeConsent = { [UNIFIED_MODULE_PURPOSES.RPE]: mkDec(UNIFIED_MODULE_PURPOSES.RPE) };
  const allEnvOn = {
    NEXT_PUBLIC_RPE_ENABLED: 'true',
    RPE_EMERGENCY_STOP: 'false',
    NEXT_PUBLIC_HOOPER_15_PLUS_ENABLED: 'true',
    HOOPER_EMERGENCY_STOP: 'false',
    NEXT_PUBLIC_CLINICAL_HEALTH_ENABLED: 'true',
    CLINICAL_EMERGENCY_STOP: 'false',
    NEXT_PUBLIC_ANTHROPOMETRY_ENABLED: 'true',
    ANTHROPOMETRY_EMERGENCY_STOP: 'false',
  };

  const hooperRes = evaluateIndependentModuleUnlock({
    module: 'hooper_15_plus',
    env: allEnvOn,
    playerBirthDate: '2004-01-01',
    decisionsByPurpose: onlyRpeConsent,
    actorRole: 'player',
    teamEnabled: true,
    institutionalApprovalActive: true,
    now,
  });
  assert.equal(hooperRes.allowed, false);

  const antroRes = evaluateIndependentModuleUnlock({
    module: 'antropometria',
    env: allEnvOn,
    playerBirthDate: '2004-01-01',
    decisionsByPurpose: onlyRpeConsent,
    actorRole: 'physical_trainer',
    now,
  });
  assert.equal(antroRes.allowed, false);
});

test('MOD-04: Salud clínica solo accesible por personal clínico o propio jugador (denegado a admin/coach/secretary)', () => {
  const envClinicalOn = { NEXT_PUBLIC_CLINICAL_HEALTH_ENABLED: 'true', CLINICAL_EMERGENCY_STOP: 'false' };
  const dec = { [UNIFIED_MODULE_PURPOSES.SALUD_CLINICA]: mkDec(UNIFIED_MODULE_PURPOSES.SALUD_CLINICA) };

  const okClin = evaluateIndependentModuleUnlock({
    module: 'salud_clinica',
    env: envClinicalOn,
    playerBirthDate: '2004-01-01',
    decisionsByPurpose: dec,
    actorRole: 'clinical_staff',
    now,
  });
  assert.equal(okClin.allowed, true);

  for (const role of ['admin', 'secretary', 'coach']) {
    const denied = evaluateIndependentModuleUnlock({
      module: 'salud_clinica',
      env: envClinicalOn,
      playerBirthDate: '2004-01-01',
      decisionsByPurpose: dec,
      actorRole: role,
      now,
    });
    assert.equal(denied.allowed, false);
  }
});

test('MOD-05: Antropometría tiene finalidad y permisos independientes (denegado a admin/secretary)', () => {
  const envAntroOn = { NEXT_PUBLIC_ANTHROPOMETRY_ENABLED: 'true', ANTHROPOMETRY_EMERGENCY_STOP: 'false' };
  const dec = { [UNIFIED_MODULE_PURPOSES.ANTROPOMETRIA]: mkDec(UNIFIED_MODULE_PURPOSES.ANTROPOMETRIA) };

  const okPf = evaluateIndependentModuleUnlock({
    module: 'antropometria',
    env: envAntroOn,
    playerBirthDate: '2004-01-01',
    decisionsByPurpose: dec,
    actorRole: 'physical_trainer',
    now,
  });
  assert.equal(okPf.allowed, true);

  const deniedAdmin = evaluateIndependentModuleUnlock({
    module: 'antropometria',
    env: envAntroOn,
    playerBirthDate: '2004-01-01',
    decisionsByPurpose: dec,
    actorRole: 'admin',
    now,
  });
  assert.equal(deniedAdmin.allowed, false);
});

test('MOD-06: Menores exigen ACREDITADA_PLENA en Salud clínica y Antropometría', () => {
  const envAntroOn = { NEXT_PUBLIC_ANTHROPOMETRY_ENABLED: 'true', ANTHROPOMETRY_EMERGENCY_STOP: 'false' };
  const minorNoAcc = evaluateIndependentModuleUnlock({
    module: 'antropometria',
    env: envAntroOn,
    playerBirthDate: '2010-05-01',
    decisionsByPurpose: {
      [UNIFIED_MODULE_PURPOSES.ANTROPOMETRIA]: mkDec(UNIFIED_MODULE_PURPOSES.ANTROPOMETRIA, {
        accreditationStatus: 'PENDIENTE',
      }),
    },
    actorRole: 'physical_trainer',
    now,
  });
  assert.equal(minorNoAcc.allowed, false);
  assert.equal(minorNoAcc.code, 'ANTHROPOMETRY_MINOR_ACCREDITATION_REQUIRED');
});
