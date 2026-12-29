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
    if (specifier === 'server-only') {
      return { shortCircuit: true, url: 'data:text/javascript,export {};' };
    }
    if (specifier === 'next/headers') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export async function cookies(){return {getAll:()=>[],set:()=>{}};} export async function headers(){return new Map();}',
      };
    }
    if (specifier === 'next/cache') {
      return { shortCircuit: true, url: 'data:text/javascript,export function revalidatePath(){} export function revalidateTag(){}' };
    }
    if (specifier.startsWith('@/')) {
      const targetBase = path.join(SRC_ROOT, specifier.slice(2));
      for (const candidate of [`${targetBase}.ts`, `${targetBase}.tsx`, path.join(targetBase, 'index.ts')]) {
        try {
          return nextResolve(pathToFileURL(candidate).href, context);
        } catch {
          // next
        }
      }
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && !path.extname(specifier) && context.parentURL?.startsWith('file:')) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const targetBase = path.resolve(parentDir, specifier);
      for (const candidate of [`${targetBase}.ts`, `${targetBase}.tsx`, path.join(targetBase, 'index.ts')]) {
        try {
          return nextResolve(pathToFileURL(candidate).href, context);
        } catch {
          // next
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  getClubRetentionPolicyCore,
  markPlayerDefinitiveOffboardingCore,
  evaluateArt17ErasureRequestCore,
  executePlayerPerformancePurgeCore,
  buildIrreversibleMetricAggregates,
} = await import('../performance/retention-service.ts');

const CLUB_A = '11111111-1111-4111-8111-111111111111';
const CLUB_B = '22222222-2222-4222-8222-222222222222';
const PLAYER_ADULT = '44444444-4444-4444-8444-444444444401';
const PLAYER_MINOR = '44444444-4444-4444-8444-444444444403';
const USER_ADMIN = '88888888-8888-4888-8888-888888888802';
const USER_COACH = '88888888-8888-4888-8888-888888888803';
const USER_FAMILY = '88888888-8888-4888-8888-888888888805';
const USER_ADMIN_CLUB_B = '88888888-8888-4888-8888-888888888809';

function makeAuth(userId, clubId, role) {
  return async () => ({
    context: {
      user: { id: userId, email: `${role}@synthetic.test` },
      profile: { id: userId, club_id: clubId, role, roles: [role] },
    },
  });
}

function makeMockAdmin(seed) {
  const db = structuredClone(seed);
  const rpcCalls = [];
  const writes = [];

  return {
    db,
    rpcCalls,
    writes,
    client: {
      from(table) {
        const filters = [];
        let limitVal = null;
        let singleMode = null;
        let mode = 'select';
        let payload = null;

        const run = () => {
          const rows = db[table] || [];
          const matched = rows.filter((r) => filters.every((f) => r[f.col] === f.val));
          if (mode === 'insert') {
            db[table] = db[table] || [];
            db[table].push(payload);
            writes.push({ table, op: 'insert', payload });
            return { data: payload, error: null };
          }
          if (mode === 'update') {
            for (const r of matched) Object.assign(r, payload);
            writes.push({ table, op: 'update', payload, count: matched.length });
            return { data: matched, error: null };
          }
          const out = typeof limitVal === 'number' ? matched.slice(0, limitVal) : matched;
          if (singleMode === 'maybeSingle' || singleMode === 'single') {
            return { data: out[0] ?? null, error: null };
          }
          return { data: out, error: null };
        };

        const b = {
          select() { mode = 'select'; return b; },
          insert(v) { mode = 'insert'; payload = v; return b; },
          update(v) { mode = 'update'; payload = v; return b; },
          eq(col, val) { filters.push({ col, val }); return b; },
          limit(n) { limitVal = n; return b; },
          maybeSingle() { singleMode = 'maybeSingle'; return b; },
          single() { singleMode = 'single'; return b; },
          then(resolve) { return resolve(run()); },
        };
        return b;
      },
      async rpc(fnName, args) {
        rpcCalls.push({ fnName, args });
        if (fnName !== 'purge_player_performance_data') {
          return { data: null, error: { message: `Unexpected RPC ${fnName}` } };
        }
        const pid = args.p_player_id;
        const hasLegal =
          (db.rgpd_consent_decisions || []).some((r) => r.player_id === pid) ||
          (db.rgpd_representation_accreditations || []).some((r) => r.player_id === pid) ||
          (db.fees || []).some((r) => r.player_id === pid);

        const rowsAffected = {
          player_training_metrics: (db.player_training_metrics || []).filter((r) => r.player_id === pid).length,
          attendance: (db.attendance || []).filter((r) => r.player_id === pid).length,
          convocatorias: (db.convocatorias || []).filter((r) => r.player_id === pid).length,
          match_events_unlinked: (db.match_events || []).filter((r) => r.player_id === pid).length,
        };

        if (!args.p_dry_run) {
          db.player_training_metrics = (db.player_training_metrics || []).filter((r) => r.player_id !== pid);
          db.attendance = (db.attendance || []).filter((r) => r.player_id !== pid);
          db.convocatorias = (db.convocatorias || []).filter((r) => r.player_id !== pid);
          for (const ev of db.match_events || []) {
            if (ev.player_id === pid) ev.player_id = null;
          }
          if (hasLegal) {
            for (const p of db.players || []) {
              if (p.id === pid) {
                p.status = 'legal_hold_erased';
                p.team_id = null;
                p.tutor_id = null;
                p.legal_hold_at = new Date().toISOString();
              }
            }
          } else {
            db.players = (db.players || []).filter((p) => p.id !== pid);
          }
        }

        return {
          data: {
            dry_run: Boolean(args.p_dry_run),
            erasure_mode: hasLegal ? 'sports_purged_legal_hold' : 'full_delete',
            has_legal_evidence: hasLegal,
            rows_affected: rowsAffected,
          },
          error: null,
        };
      },
    },
  };
}

function baseSeed() {
  return {
    players: [
      { id: PLAYER_ADULT, club_id: CLUB_A, birth_date: '2001-04-12', status: 'active', team_id: '33333333-3333-4333-8333-333333333301', tutor_id: null },
      { id: PLAYER_MINOR, club_id: CLUB_A, birth_date: '2012-05-15', status: 'active', team_id: '33333333-3333-4333-8333-333333333302', tutor_id: USER_FAMILY },
    ],
    player_training_metrics: [
      { id: 'm1', player_id: PLAYER_ADULT, value_number: 1.78 },
      { id: 'm2', player_id: PLAYER_MINOR, value_number: 1.92 },
    ],
    attendance: [
      { id: 'a1', player_id: PLAYER_ADULT, status: 'presente' },
      { id: 'a2', player_id: PLAYER_MINOR, status: 'presente' },
    ],
    convocatorias: [{ id: 'c1', player_id: PLAYER_ADULT }],
    match_events: [{ id: 'e1', player_id: PLAYER_ADULT }],
    rgpd_consent_decisions: [],
    rgpd_representation_accreditations: [],
    clinical_access_audit_log: [],
    fees: [],
    club_retention_policies: [],
    club_retention_execution_log: [],
  };
}

test('RET-01: Migración 09 cumple Regla 6 (RLS, FORCE RLS en log, REVOKE PUBLIC/anon/authenticated, inmutabilidad, sin plazos inventados ni pg_catalog.current_date)', () => {
  const sqlPath = path.join(PROJECT_ROOT, 'FINAL_SECURITY_PACKAGE', 'migrations', '09_20261211010000_performance_retention_and_erasure.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  assert.match(sql, /ALTER TABLE public\.club_retention_policies ENABLE ROW LEVEL SECURITY;/i);
  assert.match(sql, /ALTER TABLE public\.club_retention_execution_log ENABLE ROW LEVEL SECURITY;/i);
  assert.match(sql, /ALTER TABLE public\.club_retention_execution_log FORCE ROW LEVEL SECURITY;/i);
  assert.match(sql, /ALTER TABLE public\.rgpd_erasure_requests ENABLE ROW LEVEL SECURITY;/i);
  assert.match(sql, /REVOKE ALL ON TABLE public\.club_retention_policies FROM PUBLIC, anon, authenticated;/i);
  assert.match(sql, /REVOKE ALL ON TABLE public\.club_retention_execution_log FROM PUBLIC, anon, authenticated;/i);
  assert.match(sql, /REVOKE ALL ON TABLE public\.rgpd_erasure_requests FROM PUBLIC, anon, authenticated;/i);
  assert.match(sql, /prevent_retention_log_mutation/i);
  assert.match(sql, /DEFAULT 'manual_only'/i);
  assert.match(sql, /SET search_path TO ''/i);
  assert.doesNotMatch(sql, /pg_catalog\.current_date/i);
  assert.doesNotMatch(sql, /pg_catalog\.session_user/i);
});

test('RET-02: Evaluación Art. 17 en menor solo vinculado por tutor_id (sin ACREDITADA_PLENA) bloquea en pending_verification con 0 borrados', async () => {
  const mock = makeMockAdmin(baseSeed());
  const deps = { getAuthenticatedContext: makeAuth(USER_ADMIN, CLUB_A, 'admin'), createAdminClient: () => mock.client };

  const evalRes = await evaluateArt17ErasureRequestCore({ playerId: PLAYER_MINOR }, deps);
  assert.equal(evalRes.success, true);
  assert.equal(evalRes.status, 'pending_verification');
  assert.equal(evalRes.accreditationVerified, false);

  const purgeRes = await executePlayerPerformancePurgeCore({ playerId: PLAYER_MINOR, mode: 'erasure_art17', dryRun: false }, deps);
  assert.equal(purgeRes.success, false);
  assert.equal(mock.rpcCalls.length, 0);
  assert.equal(mock.db.player_training_metrics.filter((r) => r.player_id === PLAYER_MINOR).length, 1);
});

test('RET-03 y RET-04: Supresión Art. 17 con evidencias RGPD purga Rendimiento, conserva evidencias y aplica bloqueo legal_hold_erased', async () => {
  const seed = baseSeed();
  seed.rgpd_consent_decisions.push({ id: 'dec-1', player_id: PLAYER_ADULT, club_id: CLUB_A, decision_type: 'OTORGADO' });
  const mock = makeMockAdmin(seed);
  const deps = { getAuthenticatedContext: makeAuth(USER_ADMIN, CLUB_A, 'admin'), createAdminClient: () => mock.client };

  const evalRes = await evaluateArt17ErasureRequestCore({ playerId: PLAYER_ADULT }, deps);
  assert.equal(evalRes.status, 'approved_partial_legal_hold');
  assert.deepEqual(evalRes.exceptionsArt17_3, ['RGPD_PROOF']);

  const purgeRes = await executePlayerPerformancePurgeCore({ playerId: PLAYER_ADULT, mode: 'erasure_art17', dryRun: false }, deps);
  assert.equal(purgeRes.success, true);
  assert.equal(purgeRes.erasureMode, 'sports_purged_legal_hold');
  assert.equal(mock.db.player_training_metrics.filter((r) => r.player_id === PLAYER_ADULT).length, 0);
  assert.equal(mock.db.attendance.filter((r) => r.player_id === PLAYER_ADULT).length, 0);
  assert.equal(mock.db.convocatorias.filter((r) => r.player_id === PLAYER_ADULT).length, 0);
  assert.equal(mock.db.match_events[0].player_id, null);
  assert.equal(mock.db.rgpd_consent_decisions.length, 1);

  const lockedPlayer = mock.db.players.find((p) => p.id === PLAYER_ADULT);
  assert.equal(lockedPlayer.status, 'legal_hold_erased');
  assert.equal(lockedPlayer.team_id, null);
});

test('RET-05: Supresión Art. 17 sin evidencias legales ejecuta full_delete atómico de Rendimiento y players', async () => {
  const mock = makeMockAdmin(baseSeed());
  const deps = { getAuthenticatedContext: makeAuth(USER_ADMIN, CLUB_A, 'admin'), createAdminClient: () => mock.client };

  const evalRes = await evaluateArt17ErasureRequestCore({ playerId: PLAYER_ADULT }, deps);
  assert.equal(evalRes.status, 'approved_full');

  const purgeRes = await executePlayerPerformancePurgeCore({ playerId: PLAYER_ADULT, mode: 'erasure_art17', dryRun: false }, deps);
  assert.equal(purgeRes.success, true);
  assert.equal(purgeRes.erasureMode, 'full_delete');
  assert.equal(mock.db.players.some((p) => p.id === PLAYER_ADULT), false);
  assert.equal(mock.db.player_training_metrics.filter((r) => r.player_id === PLAYER_ADULT).length, 0);
});

test('RET-06: Baja definitiva registra offboarded_at con 0 borrados; scheduled_purge bloqueado fail-closed con plazos NULL; dry_run no borra', async () => {
  const mock = makeMockAdmin(baseSeed());
  const deps = { getAuthenticatedContext: makeAuth(USER_ADMIN, CLUB_A, 'admin'), createAdminClient: () => mock.client };

  const policyRes = await getClubRetentionPolicyCore(deps);
  assert.equal(policyRes.success, true);
  assert.equal(policyRes.policy.autoPurgeAllowed, false);
  assert.equal(policyRes.policy.performanceMetricsRetentionMonths, null);

  const offRes = await markPlayerDefinitiveOffboardingCore(PLAYER_ADULT, deps);
  assert.equal(offRes.success, true);
  assert.equal(mock.db.players.find((p) => p.id === PLAYER_ADULT).status, 'baja_definitiva');
  assert.equal(mock.db.player_training_metrics.filter((r) => r.player_id === PLAYER_ADULT).length, 1);

  const schedRes = await executePlayerPerformancePurgeCore({ playerId: PLAYER_ADULT, mode: 'scheduled_purge', dryRun: false }, deps);
  assert.equal(schedRes.success, false);
  assert.match(schedRes.error || '', /RETENTION_POLICY_NOT_VALIDATED/i);

  const dryRes = await executePlayerPerformancePurgeCore({ playerId: PLAYER_ADULT, mode: 'manual_erasure', dryRun: true }, deps);
  assert.equal(dryRes.success, true);
  assert.equal(dryRes.dryRun, true);
  assert.equal(mock.db.player_training_metrics.filter((r) => r.player_id === PLAYER_ADULT).length, 1);
});

test('RET-07: Anonimización irreversible exige k-anonimato (rechaza < k) y no expone playerId ni min/max', () => {
  const smallGroup = Array.from({ length: 6 }, (_, i) => ({
    playerId: `p-${i}`,
    seasonId: '26/27',
    category: 'Cadete',
    metricId: 'sprint_10m',
    value: 1.8 + i * 0.02,
  }));
  const smallRes = buildIrreversibleMetricAggregates(smallGroup, 10);
  assert.equal(smallRes.length, 1);
  assert.equal(smallRes[0].eligible, false);
  assert.equal(smallRes[0].action, 'delete_individual_rows_below_k');
  assert.equal(smallRes[0].meanRounded, null);

  const validGroup = Array.from({ length: 12 }, (_, i) => ({
    playerId: `p-${i}`,
    seasonId: '26/27',
    category: 'Senior',
    metricId: 'sprint_10m',
    value: 1.7 + i * 0.01,
  }));
  const validRes = buildIrreversibleMetricAggregates(validGroup, 10);
  assert.equal(validRes.length, 1);
  assert.equal(validRes[0].eligible, true);
  assert.equal(validRes[0].action, 'aggregated_anonymously');
  assert.equal('playerId' in validRes[0], false);
  assert.equal('min' in validRes[0], false);
  assert.equal('max' in validRes[0], false);
});

test('RET-08: Control de roles (coach/family) y aislamiento multi-club rechazan operaciones con 0 cambios', async () => {
  const mock = makeMockAdmin(baseSeed());
  const coachDeps = { getAuthenticatedContext: makeAuth(USER_COACH, CLUB_A, 'coach'), createAdminClient: () => mock.client };
  const familyDeps = { getAuthenticatedContext: makeAuth(USER_FAMILY, CLUB_A, 'family'), createAdminClient: () => mock.client };
  const crossClubDeps = { getAuthenticatedContext: makeAuth(USER_ADMIN_CLUB_B, CLUB_B, 'admin'), createAdminClient: () => mock.client };

  assert.equal((await markPlayerDefinitiveOffboardingCore(PLAYER_ADULT, coachDeps)).success, false);
  assert.equal((await executePlayerPerformancePurgeCore({ playerId: PLAYER_ADULT, mode: 'manual_erasure', dryRun: false }, familyDeps)).success, false);
  assert.equal((await markPlayerDefinitiveOffboardingCore(PLAYER_ADULT, crossClubDeps)).success, false);
  assert.equal(mock.writes.length, 0);
  assert.equal(mock.rpcCalls.length, 0);
});
