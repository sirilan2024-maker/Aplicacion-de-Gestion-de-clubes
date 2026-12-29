import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  authorizeRpeAllCategories,
  authorizeRpeCoachRead,
  RPE_ONLY_CONSENT_PURPOSE,
  HOOPER_CONSENT_PURPOSE_LEGACY,
} from '../performance/rpe-all-categories-guard.ts';

const PROJECT_DIR =
  'C:/Users/siril/Documents/SPORTING SALADAR/GESTION INTEGRAL DEL CLUB/ANTIGRAVITY/work-prod-48927d9-salud-rendimiento';

const BASE_OK_MINOR = {
  channel: 'rpe',
  rpeEnabled: true,
  rpeEmergencyStop: false,
  rpeAllowAccreditedMinors: true,
  institutionalRpeApprovalActive: true,
  playerBirthDate: '2012-04-10',
  latestConsentDecision: {
    purpose: RPE_ONLY_CONSENT_PURPOSE,
    decisionType: 'OTORGADO',
    signerRole: 'TUTOR_LEGAL',
    accreditationId: 'acc-001',
    docIsActive: true,
    docStatus: 'APROBADO_VIGENTE',
  },
  accreditation: {
    id: 'acc-001',
    status: 'ACREDITADA_PLENA',
    verifiedAt: '2026-09-01T10:00:00Z',
    relationshipType: 'MADRE',
  },
  now: new Date('2026-12-15T12:00:00Z'),
};

test('RPE-MIN-01: Menor con ACREDITADA_PLENA y consentimiento RPE exclusivo es autorizado', () => {
  const res = authorizeRpeAllCategories(BASE_OK_MINOR);
  assert.equal(res.allowed, true);
  assert.equal(res.code, 'RPE_AUTHORIZED');
  assert.equal(res.isMinor, true);
});

test('RPE-MIN-02 (NEGATIVA): Menor con ACREDITADA_PLENA queda BLOQUEADO en Hooper, Salud clínica y Antropometría', () => {
  for (const blockedChannel of ['hooper', 'clinical', 'anthropometry']) {
    const res = authorizeRpeAllCategories({ ...BASE_OK_MINOR, channel: blockedChannel });
    assert.equal(res.allowed, false);
    assert.equal(res.code, 'CHANNEL_BLOCKED_ONLY_RPE_PERMITTED');
  }
});

test('RPE-MIN-03 (NEGATIVA): Consentimiento de Hooper NO se reutiliza automáticamente como consentimiento de RPE', () => {
  const res = authorizeRpeAllCategories({
    ...BASE_OK_MINOR,
    latestConsentDecision: {
      ...BASE_OK_MINOR.latestConsentDecision,
      purpose: HOOPER_CONSENT_PURPOSE_LEGACY,
    },
  });
  assert.equal(res.allowed, false);
  assert.equal(res.code, 'CONSENT_PURPOSE_MISMATCH_NO_HOOPER_REUSE');
});

test('RPE-MIN-04 (NEGATIVA): Menor sin ACREDITADA_PLENA (pendiente o sin acreditación) es rechazado', () => {
  const noAcc = authorizeRpeAllCategories({ ...BASE_OK_MINOR, accreditation: null });
  assert.equal(noAcc.allowed, false);
  assert.equal(noAcc.code, 'MINOR_ACCREDITED_REPRESENTATION_REQUIRED');

  const pendingAcc = authorizeRpeAllCategories({
    ...BASE_OK_MINOR,
    accreditation: { ...BASE_OK_MINOR.accreditation, status: 'PENDIENTE_DOCUMENTACION' },
  });
  assert.equal(pendingAcc.allowed, false);
  assert.equal(pendingAcc.code, 'MINOR_ACCREDITED_REPRESENTATION_REQUIRED');
});

test('RPE-MIN-05 (NEGATIVA): Revocación inmediata o kill-switch bloquean RPE; fecha ausente/inválida bloqueada', () => {
  const revoked = authorizeRpeAllCategories({
    ...BASE_OK_MINOR,
    latestConsentDecision: { ...BASE_OK_MINOR.latestConsentDecision, decisionType: 'REVOCADO' },
  });
  assert.equal(revoked.allowed, false);
  assert.equal(revoked.code, 'RPE_CONSENT_NOT_ACTIVE');

  const stopped = authorizeRpeAllCategories({ ...BASE_OK_MINOR, rpeEmergencyStop: true });
  assert.equal(stopped.allowed, false);
  assert.equal(stopped.code, 'RPE_GLOBALLY_DISABLED');

  const noDob = authorizeRpeAllCategories({ ...BASE_OK_MINOR, playerBirthDate: null });
  assert.equal(noDob.allowed, false);
  assert.equal(noDob.code, 'INVALID_OR_MISSING_BIRTH_DATE');
});

test('RPE-MIN-06: Migración 13 mantiene defaults fail-closed, separa propósito RPE, exige ACREDITADA_PLENA y bloquea RPE en player_training_metrics', () => {
  const sql = fs.readFileSync(
    path.join(PROJECT_DIR, 'FINAL_SECURITY_PACKAGE/migrations/13_20261215010000_rpe_all_categories_accredited_minors.sql'),
    'utf8'
  );
  assert.match(sql, /rpe_enabled boolean NOT NULL DEFAULT false/i);
  assert.match(sql, /rpe_emergency_stop boolean NOT NULL DEFAULT true/i);
  assert.match(sql, /d\.purpose = 'seguimiento_rpe_entrenamiento'/);
  assert.match(sql, /acc\.accreditation_status = 'ACREDITADA_PLENA'/);
  assert.match(sql, /RPE_SHARED_TABLE_FORBIDDEN/);
  assert.doesNotMatch(sql, /ALTER TABLE public\.player_daily_wellness/i);
  assert.doesNotMatch(sql, /DROP POLICY.*player_daily_wellness/i);
});

const CLUB_ID = '7ff5dbeb-2942-4576-8e74-b45a17646fb7';
const ACTIVE_SEASON_ID = '663ed6ef-1dab-4350-9489-ed50f9e9ac15';
const SENIOR_TEAM_ID = 'c29af0ae-55aa-4bd2-87f0-7697189d5293';
const OTHER_TEAM_ID = 'bbbbbbbb-0000-4000-8000-000000009999';

const BASE_COACH_SENIOR_ADULT = {
  ...BASE_OK_MINOR,
  playerBirthDate: '1999-05-10',
  latestConsentDecision: {
    purpose: RPE_ONLY_CONSENT_PURPOSE,
    decisionType: 'OTORGADO',
    signerRole: 'TITULAR_ADULTO',
    accreditationId: null,
    docIsActive: true,
    docStatus: 'APROBADO_VIGENTE',
  },
  accreditation: null,
  actorClubId: CLUB_ID,
  actorIsActive: true,
  actorRole: 'entrenador',
  actorRoles: ['entrenador'],
  targetClubId: CLUB_ID,
  targetTeamId: SENIOR_TEAM_ID,
  activeSeasonId: ACTIVE_SEASON_ID,
  teamSeasonId: ACTIVE_SEASON_ID,
  teamCoachAssignments: [{ teamId: SENIOR_TEAM_ID, seasonId: null }],
};

test('RO07-01: Ambos entrenadores SENIOR activos con team_coaches.season_id=NULL acceden al RPE consentido del SENIOR', () => {
  const coach1 = authorizeRpeCoachRead({ ...BASE_COACH_SENIOR_ADULT, actorRole: 'entrenador' });
  const coach2 = authorizeRpeCoachRead({ ...BASE_COACH_SENIOR_ADULT, actorRole: 'entrenador' });
  assert.equal(coach1.allowed, true);
  assert.equal(coach2.allowed, true);
});

test('RO07-02 (NEGATIVA): Perfil inactivo (is_active=false) es denegado incluso asignado en team_coaches', () => {
  const res = authorizeRpeCoachRead({ ...BASE_COACH_SENIOR_ADULT, actorIsActive: false });
  assert.equal(res.allowed, false);
  assert.equal(res.code, 'ACTOR_PROFILE_INACTIVE');
});

test('RO07-03 (NEGATIVA): Entrenador de otro equipo no puede leer RPE del SENIOR', () => {
  const res = authorizeRpeCoachRead({
    ...BASE_COACH_SENIOR_ADULT,
    teamCoachAssignments: [{ teamId: OTHER_TEAM_ID, seasonId: null }],
  });
  assert.equal(res.allowed, false);
  assert.equal(res.code, 'COACH_NOT_ASSIGNED_TO_TEAM');
});

test('RO07-04 (NEGATIVA): Consentimiento Hooper sin RPE o interruptor de emergencia RPE bloquean al entrenador', () => {
  const hooperOnly = authorizeRpeCoachRead({
    ...BASE_COACH_SENIOR_ADULT,
    latestConsentDecision: {
      ...BASE_COACH_SENIOR_ADULT.latestConsentDecision,
      purpose: HOOPER_CONSENT_PURPOSE_LEGACY,
    },
  });
  assert.equal(hooperOnly.allowed, false);
  assert.equal(hooperOnly.code, 'CONSENT_PURPOSE_MISMATCH_NO_HOOPER_REUSE');

  const emergency = authorizeRpeCoachRead({ ...BASE_COACH_SENIOR_ADULT, rpeEmergencyStop: true });
  assert.equal(emergency.allowed, false);
  assert.equal(emergency.code, 'RPE_GLOBALLY_DISABLED');
});

test('RO07-05: Migración 13 incluye COALESCE(pr.is_active, false) = true y (tc.season_id IS NULL OR tc.season_id = t.season_id)', () => {
  const sql = fs.readFileSync(
    path.join(PROJECT_DIR, 'FINAL_SECURITY_PACKAGE/migrations/13_20261215010000_rpe_all_categories_accredited_minors.sql'),
    'utf8'
  );
  assert.match(sql, /COALESCE\(pr\.is_active,\s*false\)\s*=\s*true/i);
  assert.match(sql, /tc\.season_id IS NULL OR tc\.season_id = t\.season_id/i);
});
