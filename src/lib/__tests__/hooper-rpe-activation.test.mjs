import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(__dirname, '..', '..');
const PROJECT_ROOT = path.resolve(SRC_ROOT, '..');

module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') return { shortCircuit: true, url: 'data:text/javascript,export {};' };
    if (specifier === 'next/headers') {
      return { shortCircuit: true, url: 'data:text/javascript,export async function cookies(){return {getAll:()=>[],set:()=>{}};} export async function headers(){return new Map();}' };
    }
    if (specifier === 'next/cache') {
      return { shortCircuit: true, url: 'data:text/javascript,export function revalidatePath(){} export function revalidateTag(){}' };
    }
    if (specifier.startsWith('@/')) {
      const targetBase = path.join(SRC_ROOT, specifier.slice(2));
      for (const c of [`${targetBase}.ts`, `${targetBase}.tsx`, path.join(targetBase, 'index.ts')]) {
        try { return nextResolve(pathToFileURL(c).href, context); } catch {}
      }
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && !path.extname(specifier) && context.parentURL?.startsWith('file:')) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const targetBase = path.resolve(parentDir, specifier);
      for (const c of [`${targetBase}.ts`, `${targetBase}.tsx`, path.join(targetBase, 'index.ts')]) {
        try { return nextResolve(pathToFileURL(c).href, context); } catch {}
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  authorizeHooperRpeOperationCore,
  recordHooperRpeAccessAudit,
  evaluateHooperRpe15DayPurgeSla,
  executeHooperRpePurgeCore,
  buildIrreversibleHooperRpeGroupSummary,
} = await import('../performance/hooper-rpe-governance.ts');
const { checkHealthDataCollectionAllowed } = await import('../health-guard.ts');

const CLUB_A = '11111111-1111-4111-8111-111111111111';
const CLUB_B = '22222222-2222-4222-8222-222222222222';
const ACTIVE_SEASON_ID = '663ed6ef-1dab-4350-9489-ed50f9e9ac15';
const TEAM_SENIOR = '33333333-3333-4333-8333-333333333301';
const TEAM_OTHER = '33333333-3333-4333-8333-333333333302';
const PLAYER_ADULT = '44444444-4444-4444-8444-444444444401';
const PLAYER_MINOR = '44444444-4444-4444-8444-444444444403';
const PLAYER_NO_DOB = '44444444-4444-4444-8444-444444444499';
const USER_ADULT_PLAYER = '88888888-8888-4888-8888-888888888811';
const USER_PF = '88888888-8888-4888-8888-888888888812';
const USER_COACH_SENIOR = '88888888-8888-4888-8888-888888888813';
const USER_COACH_OTHER = '88888888-8888-4888-8888-888888888814';
const USER_ADMIN = '88888888-8888-4888-8888-888888888815';
const DOC_HOOPER_ID = 'd1111111-1111-4111-8111-111111111155';
const ACC_MINOR_ID = 'a2222222-2222-4222-8222-222222222255';

function makeAuth(userId, clubId, role) {
  return async () => ({
    context: {
      user: { id: userId, email: `${role}@synthetic.test` },
      profile: { id: userId, club_id: clubId, role, roles: [role] },
    },
  });
}

function makeMock(seed) {
  const db = structuredClone(seed);
  return {
    db,
    client: {
      from(table) {
        const filters = [];
        let orderCol = null;
        let orderAsc = true;
        let limitVal = null;
        let singleMode = null;
        let op = 'select';
        let payload = null;

        const exec = () => {
          if (op === 'insert') {
            db[table] = db[table] || [];
            db[table].push(payload);
            return { data: payload, error: null };
          }
          let rows = (db[table] || []).filter((r) =>
            filters.every((f) => {
              if (f.op === 'eq') return r[f.col] === f.val;
              if (f.op === 'neq') return r[f.col] !== f.val;
              if (f.op === 'in') return f.val.includes(r[f.col]);
              return true;
            })
          );
          if (orderCol) {
            rows = [...rows].sort((a, b) => {
              const av = String(a[orderCol] ?? '');
              const bv = String(b[orderCol] ?? '');
              return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
            });
          }
          if (typeof limitVal === 'number') rows = rows.slice(0, limitVal);
          if (singleMode === 'maybeSingle' || singleMode === 'single') {
            return { data: rows[0] ?? null, error: null };
          }
          return { data: rows, error: null };
        };

        const b = {
          select() { op = 'select'; return b; },
          insert(v) { op = 'insert'; payload = v; return b; },
          eq(col, val) { filters.push({ op: 'eq', col, val }); return b; },
          neq(col, val) { filters.push({ op: 'neq', col, val }); return b; },
          in(col, val) { filters.push({ op: 'in', col, val }); return b; },
          order(col, opts) { orderCol = col; orderAsc = opts?.ascending !== false; return b; },
          limit(n) { limitVal = n; return b; },
          maybeSingle() { singleMode = 'maybeSingle'; return b; },
          single() { singleMode = 'single'; return b; },
          then(resolve) { return resolve(exec()); },
        };
        return b;
      },
      async rpc(fnName, args) {
        if (fnName !== 'purge_player_hooper_rpe_data') return { data: null, error: { message: 'Unknown RPC' } };
        const wCount = (db.player_daily_wellness || []).filter((r) => r.player_id === args.p_player_id).length;
        const fCount = (db.player_session_feedback || []).filter((r) => r.player_id === args.p_player_id).length;
        if (!args.p_dry_run) {
          db.player_daily_wellness = (db.player_daily_wellness || []).filter((r) => r.player_id !== args.p_player_id);
          db.player_session_feedback = (db.player_session_feedback || []).filter((r) => r.player_id !== args.p_player_id);
        }
        return {
          data: {
            dry_run: Boolean(args.p_dry_run),
            rows_affected: { player_daily_wellness: wCount, player_session_feedback: fCount },
          },
          error: null,
        };
      },
    },
  };
}

function createSeed() {
  return {
    teams: [
      { id: TEAM_SENIOR, club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, coach_id: USER_COACH_SENIOR, name: 'SENIOR' },
      { id: TEAM_OTHER, club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, coach_id: USER_COACH_OTHER, name: 'CADETE' },
    ],
    players: [
      { id: PLAYER_ADULT, club_id: CLUB_A, team_id: TEAM_SENIOR, user_auth_id: USER_ADULT_PLAYER, birth_date: '2001-04-12', status: 'active' },
      { id: PLAYER_MINOR, club_id: CLUB_A, team_id: TEAM_OTHER, user_auth_id: '88888888-8888-4888-8888-888888888822', birth_date: '2012-05-15', status: 'active' },
      { id: PLAYER_NO_DOB, club_id: CLUB_A, team_id: TEAM_SENIOR, user_auth_id: null, birth_date: null, status: 'active' },
    ],
    club_team_health_collection_configs: [
      { club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, team_id: TEAM_SENIOR, hooper_enabled: true, rpe_enabled: true, dpo_authorization_ref: 'EIPD-SALADAR-2026-01' },
      { club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, team_id: TEAM_OTHER, hooper_enabled: true, rpe_enabled: true, dpo_authorization_ref: 'EIPD-SALADAR-2026-01' },
    ],
    rgpd_legal_documents: [
      { id: DOC_HOOPER_ID, club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, version_code: 'HOOPER-V3', purpose: 'seguimiento_rendimiento_hooper_rpe', text_sha256: 'a'.repeat(64), legal_validation_status: 'APROBADO_VIGENTE', is_active: true },
    ],
    rgpd_representation_accreditations: [
      { id: ACC_MINOR_ID, club_id: CLUB_A, player_id: PLAYER_MINOR, accreditation_status: 'ACREDITADA_PLENA', verified_at: '2026-10-01T10:00:00Z', revoked_at: null },
    ],
    rgpd_consent_decisions: [
      { id: 'dec-adult', club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, player_id: PLAYER_ADULT, legal_document_id: DOC_HOOPER_ID, purpose: 'seguimiento_rendimiento_hooper_rpe', decision_type: 'OTORGADO', subject_is_adult: true, signer_role: 'TITULAR_ADULTO', decided_at: '2026-10-05T10:00:00Z', created_at: '2026-10-05T10:00:00Z' },
      { id: 'dec-minor', club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, player_id: PLAYER_MINOR, legal_document_id: DOC_HOOPER_ID, purpose: 'seguimiento_rendimiento_hooper_rpe', decision_type: 'OTORGADO', subject_is_adult: false, signer_role: 'TUTOR_LEGAL', accreditation_id: ACC_MINOR_ID, decided_at: '2026-10-05T10:00:00Z', created_at: '2026-10-05T10:00:00Z' },
    ],
    player_daily_wellness: [{ id: 'w1', club_id: CLUB_A, player_id: PLAYER_ADULT, sleep_quality: 4, fatigue: 3 }],
    player_session_feedback: [{ id: 'f1', club_id: CLUB_A, player_id: PLAYER_ADULT, rpe: 6 }],
    hooper_rpe_access_audit_log: [],
  };
}

test('HOOPER-01: Migración 10 cumple Regla 6, RLS, auditoría sin valores sensibles e inmutable, y SLA <= 15 días', () => {
  const sql = fs.readFileSync(
    path.join(PROJECT_ROOT, 'FINAL_SECURITY_PACKAGE', 'migrations', '10_20261211020000_hooper_rpe_rls_audit_and_15d_purge.sql'),
    'utf8'
  );
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.has_active_hooper_rpe_consent/i);
  assert.match(sql, /ALTER TABLE public\.hooper_rpe_access_audit_log FORCE ROW LEVEL SECURITY;/i);
  assert.match(sql, /REVOKE ALL ON TABLE public\.hooper_rpe_access_audit_log FROM PUBLIC, anon, authenticated;/i);
  assert.match(sql, /prevent_hooper_rpe_audit_mutation/i);
  assert.match(sql, /CHECK \(hooper_rpe_revocation_purge_max_days BETWEEN 1 AND 15\)/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.purge_player_hooper_rpe_data/i);
  assert.doesNotMatch(sql, /pg_catalog\.current_date/i);
});

test('HOOPER-02 y HOOPER-03: Interruptor independiente habilita Hooper/RPE para adulto autorizado sin abrir Salud clínica', async () => {
  const prevEnable = process.env.ENABLE_PERFORMANCE_HOOPER_RPE;
  const prevStop = process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP;
  process.env.HEALTH_DATA_EMERGENCY_STOP = 'true';
  process.env.ENABLE_HEALTH_DATA_COLLECTION = 'false';
  delete process.env.LOCAL_SYNTHETIC_CLINICAL_SANDBOX;

  try {
    const mock = makeMock(createSeed());
    const playerDeps = { getAuthenticatedContext: makeAuth(USER_ADULT_PLAYER, CLUB_A, 'player'), createAdminClient: () => mock.client };
    const pfDeps = { getAuthenticatedContext: makeAuth(USER_PF, CLUB_A, 'preparador_fisico'), createAdminClient: () => mock.client };

    // Por defecto bloqueado
    delete process.env.ENABLE_PERFORMANCE_HOOPER_RPE;
    const blocked = await authorizeHooperRpeOperationCore({ playerId: PLAYER_ADULT, teamId: TEAM_SENIOR, channel: 'hooper', operation: 'write' }, playerDeps);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.code, 'HOOPER_RPE_EMERGENCY_STOPPED');

    // Con bandera independiente: Hooper/RPE pasa, Salud clínica sigue cerrada
    process.env.ENABLE_PERFORMANCE_HOOPER_RPE = 'true';
    assert.equal(checkHealthDataCollectionAllowed().allowed, false);

    const okWrite = await authorizeHooperRpeOperationCore({ playerId: PLAYER_ADULT, teamId: TEAM_SENIOR, channel: 'hooper', operation: 'write' }, playerDeps);
    assert.equal(okWrite.allowed, true);
    const okReadPf = await authorizeHooperRpeOperationCore({ playerId: PLAYER_ADULT, teamId: TEAM_SENIOR, channel: 'hooper', operation: 'read' }, pfDeps);
    assert.equal(okReadPf.allowed, true);

    // Parada específica prevalece
    process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP = 'true';
    const stopped = await authorizeHooperRpeOperationCore({ playerId: PLAYER_ADULT, teamId: TEAM_SENIOR, channel: 'hooper', operation: 'write' }, playerDeps);
    assert.equal(stopped.allowed, false);
  } finally {
    if (prevEnable === undefined) delete process.env.ENABLE_PERFORMANCE_HOOPER_RPE; else process.env.ENABLE_PERFORMANCE_HOOPER_RPE = prevEnable;
    if (prevStop === undefined) delete process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP; else process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP = prevStop;
  }
});

test('HOOPER-04, HOOPER-05 y HOOPER-06: Revocación bloquea al instante; menor incluso con acreditación plena y DOB ausente bloqueados', async () => {
  const prevEnable = process.env.ENABLE_PERFORMANCE_HOOPER_RPE;
  process.env.ENABLE_PERFORMANCE_HOOPER_RPE = 'true';
  delete process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP;

  try {
    const seed = createSeed();
    seed.rgpd_consent_decisions.push({
      id: 'dec-adult-rev',
      club_id: CLUB_A,
      season_id: ACTIVE_SEASON_ID,
      player_id: PLAYER_ADULT,
      legal_document_id: DOC_HOOPER_ID,
      purpose: 'seguimiento_rendimiento_hooper_rpe',
      decision_type: 'REVOCADO',
      subject_is_adult: true,
      signer_role: 'TITULAR_ADULTO',
      decided_at: '2026-11-01T10:00:00Z',
      created_at: '2026-11-01T10:00:00Z',
    });

    const mock = makeMock(seed);
    const pfDeps = { getAuthenticatedContext: makeAuth(USER_PF, CLUB_A, 'preparador_fisico'), createAdminClient: () => mock.client };

    const revRes = await authorizeHooperRpeOperationCore({ playerId: PLAYER_ADULT, teamId: TEAM_SENIOR, channel: 'rpe', operation: 'read' }, pfDeps);
    assert.equal(revRes.allowed, false);
    assert.equal(revRes.code, 'CONSENT_REVOKED');

    const minorRes = await authorizeHooperRpeOperationCore({ playerId: PLAYER_MINOR, teamId: TEAM_OTHER, channel: 'hooper', operation: 'read' }, pfDeps);
    assert.equal(minorRes.allowed, false);
    assert.equal(minorRes.code, 'ADULTS_ONLY_MINORS_BLOCKED');

    const noDobRes = await authorizeHooperRpeOperationCore({ playerId: PLAYER_NO_DOB, teamId: TEAM_SENIOR, channel: 'rpe', operation: 'read' }, pfDeps);
    assert.equal(noDobRes.allowed, false);
    assert.equal(noDobRes.code, 'BIRTH_DATE_UNVERIFIED');
  } finally {
    if (prevEnable === undefined) delete process.env.ENABLE_PERFORMANCE_HOOPER_RPE; else process.env.ENABLE_PERFORMANCE_HOOPER_RPE = prevEnable;
  }
});

test('HOOPER-07 y HOOPER-08: Permisos por rol/equipo/canal y auditoría garantizada sin valores sensibles', async () => {
  const prevEnable = process.env.ENABLE_PERFORMANCE_HOOPER_RPE;
  process.env.ENABLE_PERFORMANCE_HOOPER_RPE = 'true';
  delete process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP;

  try {
    const mock = makeMock(createSeed());
    const coachSeniorDeps = { getAuthenticatedContext: makeAuth(USER_COACH_SENIOR, CLUB_A, 'coach'), createAdminClient: () => mock.client };
    const coachOtherDeps = { getAuthenticatedContext: makeAuth(USER_COACH_OTHER, CLUB_A, 'coach'), createAdminClient: () => mock.client };
    const crossClubDeps = { getAuthenticatedContext: makeAuth(USER_PF, CLUB_B, 'preparador_fisico'), createAdminClient: () => mock.client };

    // Entrenador NO puede leer Hooper individual ni escribir RPE
    assert.equal((await authorizeHooperRpeOperationCore({ playerId: PLAYER_ADULT, teamId: TEAM_SENIOR, channel: 'hooper', operation: 'read' }, coachSeniorDeps)).code, 'ROLE_FORBIDDEN_CHANNEL');
    assert.equal((await authorizeHooperRpeOperationCore({ playerId: PLAYER_ADULT, teamId: TEAM_SENIOR, channel: 'rpe', operation: 'write' }, coachSeniorDeps)).code, 'WRITE_RESTRICTED_TO_PLAYER');
    // Entrenador de otro equipo bloqueado en RPE
    assert.equal((await authorizeHooperRpeOperationCore({ playerId: PLAYER_ADULT, teamId: TEAM_SENIOR, channel: 'rpe', operation: 'read' }, coachOtherDeps)).code, 'COACH_TEAM_NOT_ASSIGNED');
    // Entrenador asignado SÍ puede leer RPE de su equipo
    assert.equal((await authorizeHooperRpeOperationCore({ playerId: PLAYER_ADULT, teamId: TEAM_SENIOR, channel: 'rpe', operation: 'read' }, coachSeniorDeps)).allowed, true);
    // Cross-club bloqueado
    assert.equal((await authorizeHooperRpeOperationCore({ playerId: PLAYER_ADULT, teamId: TEAM_SENIOR, channel: 'hooper', operation: 'read' }, crossClubDeps)).code, 'CROSS_CLUB_OR_NOT_FOUND');

    // Auditoría sin valores sensibles
    const { sanitizedRecord } = await recordHooperRpeAccessAudit({
      clubId: CLUB_A,
      actorId: USER_PF,
      actorRole: 'preparador_fisico',
      playerId: PLAYER_ADULT,
      channel: 'hooper',
      action: 'READ_HOOPER',
      allowed: true,
      reasonCode: 'AUTHORIZED',
    }, mock.client);
    const forbiddenKeys = ['rpe', 'sleep_quality', 'fatigue', 'soreness', 'stress', 'mood', 'notes', 'comments', 'wellness_score'];
    for (const k of forbiddenKeys) {
      assert.equal(k in sanitizedRecord, false, `Auditoría no puede contener ${k}`);
    }
  } finally {
    if (prevEnable === undefined) delete process.env.ENABLE_PERFORMANCE_HOOPER_RPE; else process.env.ENABLE_PERFORMANCE_HOOPER_RPE = prevEnable;
  }
});

test('HOOPER-09 y HOOPER-10: SLA purga <= 15 días sin borrar evidencias RGPD y anonimización k-grupo sin reidentificación', async () => {
  const ref = new Date('2026-12-16T12:00:00Z');
  const slaOk = evaluateHooperRpe15DayPurgeSla('2026-12-11T12:00:00Z', ref, 15);
  assert.equal(slaOk.daysElapsed, 5);
  assert.equal(slaOk.daysRemaining, 10);
  assert.equal(slaOk.overdue, false);

  const slaOverdue = evaluateHooperRpe15DayPurgeSla('2026-11-29T12:00:00Z', ref, 15);
  assert.equal(slaOverdue.overdue, true);
  assert.equal(slaOverdue.mustPurgeImmediately, true);

  const mock = makeMock(createSeed());
  const adminDeps = { getAuthenticatedContext: makeAuth(USER_ADMIN, CLUB_A, 'admin'), createAdminClient: () => mock.client };
  const coachDeps = { getAuthenticatedContext: makeAuth(USER_COACH_SENIOR, CLUB_A, 'coach'), createAdminClient: () => mock.client };

  // Coach rechazado
  assert.equal((await executeHooperRpePurgeCore({ playerId: PLAYER_ADULT, dryRun: false }, coachDeps)).success, false);
  // Admin purga solo wellness/feedback, conserva rgpd_consent_decisions
  const purge = await executeHooperRpePurgeCore({ playerId: PLAYER_ADULT, dryRun: false }, adminDeps);
  assert.equal(purge.success, true);
  assert.equal(mock.db.player_daily_wellness.length, 0);
  assert.equal(mock.db.player_session_feedback.length, 0);
  assert.equal(mock.db.rgpd_consent_decisions.length, 2);

  // Anonimización k-grupo (>=10)
  const small = Array.from({ length: 7 }, (_, i) => ({ playerId: `p-${i}`, seasonId: '26/27', category: 'Senior', channel: 'rpe', score: 6 }));
  const smallRes = buildIrreversibleHooperRpeGroupSummary(small, 10);
  assert.equal(smallRes[0].eligible, false);
  assert.equal(smallRes[0].meanRounded, null);

  const valid = Array.from({ length: 11 }, (_, i) => ({ playerId: `p-${i}`, seasonId: '26/27', category: 'Senior', channel: 'hooper', score: 12 + (i % 3) }));
  const validRes = buildIrreversibleHooperRpeGroupSummary(valid, 10);
  assert.equal(validRes[0].eligible, true);
  assert.equal('playerId' in validRes[0], false);
  assert.equal('min' in validRes[0], false);
  assert.equal('max' in validRes[0], false);
});
