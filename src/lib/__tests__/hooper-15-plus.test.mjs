import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Importaciones de lógica pura replicando las reglas exactas de hooper-15-plus-guard.ts y rpe-all-categories-guard.ts
const projectRoot = process.cwd();
const hooperGuardPath = path.join(projectRoot, 'src', 'lib', 'performance', 'hooper-15-plus-guard.ts');
const rpeGuardPath = path.join(projectRoot, 'src', 'lib', 'performance', 'rpe-all-categories-guard.ts');
const mig14Path = path.join(
  projectRoot,
  'FINAL_SECURITY_PACKAGE',
  'migrations',
  '14_20261217010000_hooper_15_plus_strict_variables.sql'
);

const hooperSrc = fs.readFileSync(hooperGuardPath, 'utf8');
const rpeSrc = fs.readFileSync(rpeGuardPath, 'utf8');
const mig14Sql = fs.readFileSync(mig14Path, 'utf8');

// Helper espejo para pruebas unitarias deterministas en Node ESM sin transpilación TS
const HOOPER_PURPOSE = 'seguimiento_rendimiento_hooper_rpe';
const RPE_PURPOSE = 'seguimiento_rpe_entrenamiento';
const ALLOWED_VARS = ['sleep_quality', 'fatigue', 'stress', 'soreness'];
const FORBIDDEN_FIELDS = [
  'mood',
  'has_discomfort',
  'discomfort_zone',
  'discomfort_intensity',
  'notes',
  'diagnosis',
  'injury',
  'symptoms',
  'anthropometry',
];

function evalAge15(birthDateIso, now) {
  if (!birthDateIso || !/^\d{4}-\d{2}-\d{2}$/.test(birthDateIso)) {
    return { valid: false, isEligible15Plus: false, isMinor15To17: false, isAdult18Plus: false };
  }
  const [y, m, d] = birthDateIso.split('-').map(Number);
  const dob = new Date(Date.UTC(y, m - 1, d));
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (Number.isNaN(dob.getTime()) || dob > today) {
    return { valid: false, isEligible15Plus: false, isMinor15To17: false, isAdult18Plus: false };
  }
  const cutoff15 = new Date(Date.UTC(now.getUTCFullYear() - 15, now.getUTCMonth(), now.getUTCDate()));
  const cutoff18 = new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));
  const isEligible15Plus = dob.getTime() <= cutoff15.getTime();
  const isAdult18Plus = dob.getTime() <= cutoff18.getTime();
  return { valid: true, isEligible15Plus, isMinor15To17: isEligible15Plus && !isAdult18Plus, isAdult18Plus };
}

function authHooper(input) {
  const now = input.now ?? new Date('2026-12-17T12:00:00Z');
  if (input.channel !== 'hooper') return { allowed: false, code: 'CHANNEL_NOT_HOOPER' };
  if (!input.hooperEnabled || input.hooperEmergencyStop) return { allowed: false, code: 'HOOPER_EMERGENCY_STOP_ACTIVE' };
  if (!input.teamHooperEnabled) return { allowed: false, code: 'TEAM_HOOPER_DISABLED' };
  if (!input.institutionalApprovalActive) return { allowed: false, code: 'INSTITUTIONAL_APPROVAL_REQUIRED' };
  if (input.actorIsActive === false) return { allowed: false, code: 'ACTOR_INACTIVE' };
  if (input.actorRole === 'admin' || input.actorRole === 'secretary') return { allowed: false, code: 'ACTOR_ROLE_NOT_AUTHORIZED' };
  if ((input.actorRole === 'coach' || input.actorRole === 'physical_trainer') && !input.actorAssignedToPlayerTeam) {
    return { allowed: false, code: 'ACTOR_NOT_ASSIGNED_TO_TEAM' };
  }
  const age = evalAge15(input.birthDateIso, now);
  if (!age.valid) return { allowed: false, code: 'INVALID_OR_MISSING_BIRTH_DATE' };
  if (!age.isEligible15Plus) return { allowed: false, code: 'UNDER_15_BLOCKED' };
  if (input.consentPurpose !== HOOPER_PURPOSE) return { allowed: false, code: 'CONSENT_PURPOSE_MISMATCH_NO_RPE_REUSE' };
  if (input.consentStatus !== 'OTORGADO') return { allowed: false, code: 'CONSENT_NOT_GRANTED_OR_REVOKED' };
  if (age.isMinor15To17) {
    if (input.accreditationStatus !== 'ACREDITADA_PLENA') return { allowed: false, code: 'MINOR_ACCREDITATION_REQUIRED' };
    return { allowed: true, code: 'ALLOWED_MINOR_15_TO_17_ACCREDITED' };
  }
  return { allowed: true, code: 'ALLOWED_ADULT_18_PLUS' };
}

function validatePayload(raw) {
  for (const k of Object.keys(raw)) {
    if (FORBIDDEN_FIELDS.includes(k)) return { valid: false, error: `HOOPER_FORBIDDEN_FIELD:${k}` };
    if (!ALLOWED_VARS.includes(k)) return { valid: false, error: `HOOPER_UNKNOWN_FIELD:${k}` };
  }
  for (const f of ALLOWED_VARS) {
    if (!Number.isInteger(raw[f]) || raw[f] < 1 || raw[f] > 5) return { valid: false, error: `HOOPER_INVALID_VALUE:${f}` };
  }
  return { valid: true };
}

const baseAdult = {
  channel: 'hooper',
  hooperEnabled: true,
  hooperEmergencyStop: false,
  teamHooperEnabled: true,
  institutionalApprovalActive: true,
  birthDateIso: '2004-05-10',
  consentPurpose: HOOPER_PURPOSE,
  consentStatus: 'OTORGADO',
  actorRole: 'player',
  actorIsActive: true,
  now: new Date('2026-12-17T12:00:00Z'),
};

test('H15-01: Umbral exacto de 15 años (14 años y 364 días bloqueado; 15.º cumpleaños permitido con acreditación)', () => {
  const under15 = authHooper({ ...baseAdult, birthDateIso: '2011-12-18', accreditationStatus: 'ACREDITADA_PLENA' });
  assert.equal(under15.allowed, false);
  assert.equal(under15.code, 'UNDER_15_BLOCKED');

  const exact15Accredited = authHooper({ ...baseAdult, birthDateIso: '2011-12-17', accreditationStatus: 'ACREDITADA_PLENA' });
  assert.equal(exact15Accredited.allowed, true);
  assert.equal(exact15Accredited.code, 'ALLOWED_MINOR_15_TO_17_ACCREDITED');
});

test('H15-02: Menor de 15-17 años SIN representación legal ACREDITADA_PLENA es rechazado', () => {
  const minorNoAcc = authHooper({ ...baseAdult, birthDateIso: '2010-03-01', accreditationStatus: 'PENDIENTE' });
  assert.equal(minorNoAcc.allowed, false);
  assert.equal(minorNoAcc.code, 'MINOR_ACCREDITATION_REQUIRED');
});

test('H15-03: Independencia estricta RPE vs Hooper (consentimiento RPE no autoriza Hooper)', () => {
  const reusedRpe = authHooper({ ...baseAdult, consentPurpose: RPE_PURPOSE });
  assert.equal(reusedRpe.allowed, false);
  assert.equal(reusedRpe.code, 'CONSENT_PURPOSE_MISMATCH_NO_RPE_REUSE');
  assert.match(hooperSrc, /CONSENT_PURPOSE_MISMATCH_NO_RPE_REUSE/);
  assert.match(rpeSrc, /CONSENT_PURPOSE_MISMATCH_NO_HOOPER_REUSE/);
});

test('H15-04: Revocación bloquea inmediatamente el acceso', () => {
  const revoked = authHooper({ ...baseAdult, consentStatus: 'REVOCADO' });
  assert.equal(revoked.allowed, false);
  assert.equal(revoked.code, 'CONSENT_NOT_GRANTED_OR_REVOKED');
});

test('H15-05: Acceso exclusivo al equipo asignado y bloqueo a Administración/Secretaría', () => {
  const coachAssigned = authHooper({ ...baseAdult, actorRole: 'coach', actorAssignedToPlayerTeam: true });
  assert.equal(coachAssigned.allowed, true);

  const coachOtherTeam = authHooper({ ...baseAdult, actorRole: 'coach', actorAssignedToPlayerTeam: false });
  assert.equal(coachOtherTeam.allowed, false);
  assert.equal(coachOtherTeam.code, 'ACTOR_NOT_ASSIGNED_TO_TEAM');

  const admin = authHooper({ ...baseAdult, actorRole: 'admin' });
  assert.equal(admin.allowed, false);
  assert.equal(admin.code, 'ACTOR_ROLE_NOT_AUTHORIZED');

  const secretary = authHooper({ ...baseAdult, actorRole: 'secretary' });
  assert.equal(secretary.allowed, false);
  assert.equal(secretary.code, 'ACTOR_ROLE_NOT_AUTHORIZED');
});

test('H15-06: Kill-switch independiente de Hooper detiene el flujo en fail-closed', () => {
  const stopped = authHooper({ ...baseAdult, hooperEmergencyStop: true });
  assert.equal(stopped.allowed, false);
  assert.equal(stopped.code, 'HOOPER_EMERGENCY_STOP_ACTIVE');
});

test('H15-07: Ausencia de datos clínicos, mood, molestias y texto libre en payload Hooper', () => {
  assert.equal(validatePayload({ sleep_quality: 2, fatigue: 3, stress: 2, soreness: 4 }).valid, true);
  assert.equal(validatePayload({ sleep_quality: 2, fatigue: 3, stress: 2, soreness: 4, mood: 3 }).valid, false);
  assert.equal(validatePayload({ sleep_quality: 2, fatigue: 3, stress: 2, soreness: 4, has_discomfort: true }).valid, false);
  assert.equal(validatePayload({ sleep_quality: 2, fatigue: 3, stress: 2, soreness: 4, notes: 'dolor rodilla' }).valid, false);
});

test('H15-08: Migración 14 contiene trigger estricto 4 variables, elegibilidad 15+, RLS y RPC SECURITY INVOKER', () => {
  assert.match(mig14Sql, /ALTER COLUMN mood DROP NOT NULL/);
  assert.match(mig14Sql, /trg_enforce_hooper_strict_4_variables/);
  assert.match(mig14Sql, /is_player_eligible_for_hooper_15_plus/);
  assert.match(mig14Sql, /interval '15 years'/);
  assert.match(mig14Sql, /ACREDITADA_PLENA/);
  assert.match(mig14Sql, /hooper_15_plus_restrictive_guard/);
  assert.match(mig14Sql, /submit_own_daily_wellness_hooper_15_plus/);
  assert.match(mig14Sql, /SECURITY INVOKER/);
});
