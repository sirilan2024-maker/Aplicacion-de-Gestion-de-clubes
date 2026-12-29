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
    if (specifier === 'next/server') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export const NextResponse = { json(body, init) { return { status: init?.status ?? 200, async json() { return body; } }; } };',
      };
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
  authorizeHooperRpeByVerifiedTokenOrSessionCore,
  createHooperRpeGovernedAdminClient,
  runHooperRpePurgeBatchCore,
  sanitizeHooperRpeErrorLog,
  buildIrreversibleHooperRpeGroupSummary,
} = await import('../performance/hooper-rpe-governance.ts');
const { GET: cronPurgeGet, POST: cronPurgePost } = await import('../../app/api/cron/hooper-rpe-purge/route.ts');

const CLUB_A = '11111111-1111-4111-8111-111111111111';
const ACTIVE_SEASON_ID = '663ed6ef-1dab-4350-9489-ed50f9e9ac15';
const TEAM_SENIOR = '33333333-3333-4333-8333-333333333301';
const PLAYER_ADULT = '44444444-4444-4444-8444-444444444401';
const PLAYER_MINOR = '44444444-4444-4444-8444-444444444403';
const PLAYER_NO_DOB = '44444444-4444-4444-8444-444444444499';
const DOC_HOOPER_ID = 'd1111111-1111-4111-8111-111111111155';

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
            filters.every((f) =>
              f.op === 'eq'
                ? r[f.col] === f.val
                : f.op === 'neq'
                ? r[f.col] !== f.val
                : f.op === 'in'
                ? Array.isArray(f.val) && f.val.includes(r[f.col])
                : true
            )
          );
          if (orderCol) {
            rows = [...rows].sort((a, b) => {
              const av = String(a[orderCol] ?? '');
              const bv = String(b[orderCol] ?? '');
              return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
            });
          }
          if (typeof limitVal === 'number') rows = rows.slice(0, limitVal);
          if (singleMode === 'maybeSingle' || singleMode === 'single') return { data: rows[0] ?? null, error: null };
          return { data: rows, error: null };
        };
        const b = {
          select() { op = 'select'; return b; },
          insert(v) { op = 'insert'; payload = v; return b; },
          eq(col, val) { filters.push({ op: 'eq', col, val }); return b; },
          neq(col, val) { filters.push({ op: 'neq', col, val }); return b; },
          in(col, vals) { filters.push({ op: 'in', col, val: vals }); return b; },
          order(col, opts) { orderCol = col; orderAsc = opts?.ascending !== false; return b; },
          limit(n) { limitVal = n; return b; },
          maybeSingle() { singleMode = 'maybeSingle'; return b; },
          single() { singleMode = 'single'; return b; },
          then(resolve) { return resolve(exec()); },
        };
        return b;
      },
    },
  };
}

test('ENTRY-01: Token HMAC anterior a revocación queda bloqueado al instante; menores y DOB ausente bloqueados', async () => {
  const prevEnable = process.env.ENABLE_PERFORMANCE_HOOPER_RPE;
  process.env.ENABLE_PERFORMANCE_HOOPER_RPE = 'true';
  delete process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP;

  try {
    const seed = {
      players: [
        { id: PLAYER_ADULT, club_id: CLUB_A, team_id: TEAM_SENIOR, birth_date: '2001-04-12', status: 'active' },
        { id: PLAYER_MINOR, club_id: CLUB_A, team_id: TEAM_SENIOR, birth_date: '2012-05-15', status: 'active' },
        { id: PLAYER_NO_DOB, club_id: CLUB_A, team_id: TEAM_SENIOR, birth_date: null, status: 'active' },
      ],
      club_team_health_collection_configs: [
        { club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, team_id: TEAM_SENIOR, hooper_enabled: true, rpe_enabled: true, dpo_authorization_ref: 'EIPD-2026-REAL' },
      ],
      rgpd_legal_documents: [
        { id: DOC_HOOPER_ID, club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, version_code: 'HR-V3', purpose: 'seguimiento_rendimiento_hooper_rpe', text_sha256: 'a'.repeat(64), legal_validation_status: 'APROBADO_VIGENTE', is_active: true },
      ],
      rgpd_representation_accreditations: [
        { id: 'acc-1', club_id: CLUB_A, player_id: PLAYER_MINOR, accreditation_status: 'ACREDITADA_PLENA', verified_at: '2026-10-01T10:00:00Z', revoked_at: null },
      ],
      rgpd_consent_decisions: [
        { id: 'd1', club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, player_id: PLAYER_ADULT, legal_document_id: DOC_HOOPER_ID, purpose: 'seguimiento_rendimiento_hooper_rpe', decision_type: 'OTORGADO', subject_is_adult: true, signer_role: 'TITULAR_ADULTO', decided_at: '2026-10-01T10:00:00Z', created_at: '2026-10-01T10:00:00Z' },
        { id: 'd2', club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, player_id: PLAYER_MINOR, legal_document_id: DOC_HOOPER_ID, purpose: 'seguimiento_rendimiento_hooper_rpe', decision_type: 'OTORGADO', subject_is_adult: false, signer_role: 'TUTOR_LEGAL', accreditation_id: 'acc-1', decided_at: '2026-10-01T10:00:00Z', created_at: '2026-10-01T10:00:00Z' },
      ],
      hooper_rpe_access_audit_log: [],
    };
    const mock = makeMock(seed);
    const deps = { createAdminClient: () => mock.client };

    // 1. Antes de revocar: adulto con token HMAC verificado -> permitido
    const beforeRevoke = await authorizeHooperRpeByVerifiedTokenOrSessionCore(
      { clubId: CLUB_A, teamId: TEAM_SENIOR, playerId: PLAYER_ADULT, channel: 'hooper', operation: 'write', verifiedTokenPlayerId: PLAYER_ADULT },
      deps
    );
    assert.equal(beforeRevoke.allowed, true);

    // 2. Jugador revoca consentimiento: el MISMO token HMAC queda bloqueado al instante
    mock.db.rgpd_consent_decisions.push({
      id: 'd1-rev',
      club_id: CLUB_A,
      season_id: ACTIVE_SEASON_ID,
      player_id: PLAYER_ADULT,
      legal_document_id: DOC_HOOPER_ID,
      purpose: 'seguimiento_rendimiento_hooper_rpe',
      decision_type: 'REVOCADO',
      subject_is_adult: true,
      signer_role: 'TITULAR_ADULTO',
      decided_at: '2026-12-01T10:00:00Z',
      created_at: '2026-12-01T10:00:00Z',
    });
    const afterRevoke = await authorizeHooperRpeByVerifiedTokenOrSessionCore(
      { clubId: CLUB_A, teamId: TEAM_SENIOR, playerId: PLAYER_ADULT, channel: 'hooper', operation: 'write', verifiedTokenPlayerId: PLAYER_ADULT },
      deps
    );
    assert.equal(afterRevoke.allowed, false);
    assert.equal(afterRevoke.code, 'CONSENT_REVOKED');

    // 3. Menor con token HMAC + ACREDITADA_PLENA -> bloqueado (ADULTS_ONLY_MINORS_BLOCKED)
    const minorToken = await authorizeHooperRpeByVerifiedTokenOrSessionCore(
      { clubId: CLUB_A, teamId: TEAM_SENIOR, playerId: PLAYER_MINOR, channel: 'rpe', operation: 'write', verifiedTokenPlayerId: PLAYER_MINOR },
      deps
    );
    assert.equal(minorToken.allowed, false);
    assert.equal(minorToken.code, 'ADULTS_ONLY_MINORS_BLOCKED');

    // 4. Fecha de nacimiento ausente -> bloqueado (BIRTH_DATE_UNVERIFIED)
    const noDobToken = await authorizeHooperRpeByVerifiedTokenOrSessionCore(
      { clubId: CLUB_A, teamId: TEAM_SENIOR, playerId: PLAYER_NO_DOB, channel: 'rpe', operation: 'write', verifiedTokenPlayerId: PLAYER_NO_DOB },
      deps
    );
    assert.equal(noDobToken.allowed, false);
    assert.equal(noDobToken.code, 'BIRTH_DATE_UNVERIFIED');
  } finally {
    if (prevEnable === undefined) delete process.env.ENABLE_PERFORMANCE_HOOPER_RPE; else process.env.ENABLE_PERFORMANCE_HOOPER_RPE = prevEnable;
  }
});

test('ENTRY-02: Las rutas reales feedback-actions.ts y send-reminders/route.ts conectan gobernanza Hooper/RPE y logs sanitizados', () => {
  const fbSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'app', 'actions', 'feedback-actions.ts'), 'utf8');
  const remSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'app', 'api', 'events', 'send-reminders', 'route.ts'), 'utf8');

  // feedback-actions.ts invoca authorizeHooperRpeByVerifiedTokenOrSessionCore en submitTrainingFeedback y submitDailyWellness
  const govCalls = (fbSrc.match(/authorizeHooperRpeByVerifiedTokenOrSessionCore\(/g) || []).length;
  assert.ok(govCalls >= 2, `Esperadas >= 2 llamadas a authorizeHooperRpeByVerifiedTokenOrSessionCore, encontradas ${govCalls}`);
  // getTeamDailyWellnessAction filtra con isGlobalHealthCollectionEmergencyStopped + isTeamHealthCollectionAllowed + verifyPlayerHealthCollectionConsent
  assert.match(fbSrc, /isGlobalHealthCollectionEmergencyStopped\(\)/);
  assert.match(fbSrc, /isTeamHealthCollectionAllowed\(/);
  assert.match(fbSrc, /blockMinorsEvenWithAccreditation:\s*true/);
  // Ningún console.warn/error con .message en player_session_feedback ni player_daily_wellness
  assert.doesNotMatch(fbSrc, /console\.(warn|error)\([^)]*player_session_feedback[^)]*\.message/);
  assert.doesNotMatch(fbSrc, /console\.(warn|error)\([^)]*player_daily_wellness[^)]*\.message/);

  // send-reminders/route.ts exige flag + equipo + consentimiento 18+ antes de consultar wellness/feedback
  assert.match(remSrc, /isGlobalHealthCollectionEmergencyStopped\(\)/);
  assert.match(remSrc, /isTeamHealthCollectionAllowed\(/);
  assert.match(remSrc, /verifyPlayerHealthCollectionConsent\(/);
  assert.match(remSrc, /blockMinorsEvenWithAccreditation:\s*true/);
});

test('ENTRY-03 y ENTRY-04: Endpoint cron rechaza 401 sin CRON_SECRET; ejecutor de cola soporta dry_run, recuperación ante fallos e idempotencia', async () => {
  const prevSecret = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  try {
    const unauthReq = new Request('http://127.0.0.1:3015/api/cron/hooper-rpe-purge', { method: 'POST' });
    const unauthRes = await cronPurgePost(unauthReq);
    assert.equal(unauthRes.status, 401);

    process.env.CRON_SECRET = 'super-secret-cron-token-123456';
    const wrongReq = new Request('http://127.0.0.1:3015/api/cron/hooper-rpe-purge', {
      method: 'POST',
      headers: { authorization: 'Bearer wrong-token' },
    });
    assert.equal((await cronPurgePost(wrongReq)).status, 401);
  } finally {
    if (prevSecret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = prevSecret;
  }

  // Simular cola con 2 jugadores: jugador 1 falla en intento 1 (recuperación parcial), jugador 2 se purga;
  // en intento 2 jugador 1 se purga; en intento 3 cola vacía (idempotencia).
  let queue = [
    { club_id: CLUB_A, player_id: PLAYER_ADULT, trigger_reason: 'REVOCATION_15D_SLA', overdue: true },
    { club_id: CLUB_A, player_id: PLAYER_MINOR, trigger_reason: 'OFFBOARDING_15D_SLA', overdue: false },
  ];
  let failOnce = true;

  const mockAdmin = {
    async rpc(fnName, args) {
      if (fnName === 'get_pending_hooper_rpe_revocation_purges') {
        return { data: [...queue], error: null };
      }
      if (fnName === 'purge_player_hooper_rpe_data') {
        if (args.p_dry_run) {
          return { data: { dry_run: true, rows_affected: { player_daily_wellness: 1, player_session_feedback: 1 } }, error: null };
        }
        if (args.p_player_id === PLAYER_ADULT && failOnce) {
          failOnce = false;
          return { data: null, error: { code: '40001', message: 'serialization failure (sensitive row detail must never leak)' } };
        }
        queue = queue.filter((q) => q.player_id !== args.p_player_id);
        return { data: { dry_run: false, rows_affected: { player_daily_wellness: 1, player_session_feedback: 1 } }, error: null };
      }
      return { data: null, error: { code: '42883' } };
    },
  };

  // 1. dry_run=true -> 0 borrados
  const dry = await runHooperRpePurgeBatchCore({ dryRun: true }, { createAdminClient: () => mockAdmin });
  assert.equal(dry.dryRun, true);
  assert.equal(dry.evaluatedCount, 2);
  assert.equal(dry.purgedCount, 0);
  assert.equal(dry.overdueDetectedCount, 1);
  assert.equal(queue.length, 2);

  // 2. Corrida 1 real -> ítem 1 falla (errorCode '40001', sin message), ítem 2 se purga
  const run1 = await runHooperRpePurgeBatchCore({ dryRun: false }, { createAdminClient: () => mockAdmin });
  assert.equal(run1.success, false);
  assert.equal(run1.purgedCount, 1);
  assert.equal(run1.failedCount, 1);
  assert.equal(run1.items[0].errorCode, '40001');
  assert.equal(queue.length, 1);

  // 3. Reintento (corrida 2) -> ítem 1 recuperado y purgado
  const run2 = await runHooperRpePurgeBatchCore({ dryRun: false }, { createAdminClient: () => mockAdmin });
  assert.equal(run2.success, true);
  assert.equal(run2.purgedCount, 1);
  assert.equal(queue.length, 0);

  // 4. Idempotencia (corrida 3) -> 0 evaluados, 0 purgados, success=true
  const run3 = await runHooperRpePurgeBatchCore({ dryRun: false }, { createAdminClient: () => mockAdmin });
  assert.equal(run3.success, true);
  assert.equal(run3.evaluatedCount, 0);
  assert.equal(run3.purgedCount, 0);
});

test('ENTRY-05 y ENTRY-06: sanitizeHooperRpeErrorLog nunca expone detail/message; anonimización bloquea recálculo incremental y está desactivada por defecto', () => {
  const safe = sanitizeHooperRpeErrorLog('TEST_CTX', {
    code: '23514',
    message: 'Failing row contains (rpe=9, notes=dolor rodilla)',
    detail: 'sleep_quality=1, fatigue=5',
  });
  assert.deepEqual(safe, { contextTag: 'TEST_CTX', errorCode: '23514' });
  assert.equal(JSON.stringify(safe).includes('rodilla'), false);
  assert.equal(JSON.stringify(safe).includes('sleep_quality'), false);

  const samples = Array.from({ length: 12 }, (_, i) => ({
    playerId: `p-${i}`,
    seasonId: '26/27',
    category: 'Senior',
    channel: 'rpe',
    score: 6,
  }));
  // Desactivada por defecto
  const disabled = buildIrreversibleHooperRpeGroupSummary(samples, 10, {
    executionContext: 'season_closure_only',
    env: {},
  });
  assert.equal(disabled.length, 0);

  // Bloquea recálculo incremental (anti-diferenciación temporal)
  assert.throws(
    () =>
      buildIrreversibleHooperRpeGroupSummary(samples, 10, {
        executionContext: 'incremental',
        env: { HOOPER_RPE_ENABLE_ANONYMIZED_AGGREGATES: 'true' },
      }),
    /ANTI_DIFFERENCING_BLOCK/
  );
});

test('ENTRY-07: Migración 08 desacoplada de 05 y migración 11 aplica políticas AS RESTRICTIVE + cola verificable', () => {
  const m08 = fs.readFileSync(
    path.join(PROJECT_ROOT, 'FINAL_SECURITY_PACKAGE', 'migrations', '08_20261210010000_adults_only_clinical_and_rgpd_guard.sql'),
    'utf8'
  );
  const m11 = fs.readFileSync(
    path.join(PROJECT_ROOT, 'FINAL_SECURITY_PACKAGE', 'migrations', '11_20261211030000_hooper_rpe_restrictive_rls_and_purge_queue.sql'),
    'utf8'
  );

  assert.match(m08, /to_regclass\('public\.club_coach_clinical_access_permissions'\) IS NOT NULL/i);
  assert.match(m11, /DROP POLICY IF EXISTS "player_daily_wellness_strict_select"/i);
  assert.match(m11, /AS RESTRICTIVE/i);
  assert.match(m11, /CREATE OR REPLACE FUNCTION public\.get_pending_hooper_rpe_revocation_purges/i);
});

test('ENTRY-08: Cron de purga exporta GET autenticado con CRON_SECRET, purga real por defecto, conserva dryRun y figura en vercel.json', async () => {
  const prevSecret = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  try {
    // 1. GET rechaza 401 sin CRON_SECRET
    const unauthGet = await cronPurgeGet(new Request('http://127.0.0.1:3015/api/cron/hooper-rpe-purge', { method: 'GET' }));
    assert.equal(unauthGet.status, 401);

    // 2. GET rechaza 401 con token incorrecto
    process.env.CRON_SECRET = 'super-secret-cron-token-123456';
    const wrongGet = await cronPurgeGet(
      new Request('http://127.0.0.1:3015/api/cron/hooper-rpe-purge', {
        method: 'GET',
        headers: { authorization: 'Bearer wrong-secret-value' },
      })
    );
    assert.equal(wrongGet.status, 401);
  } finally {
    if (prevSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevSecret;
  }

  // 3. vercel.json programa ejecución diaria del endpoint
  const vercelCfg = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'vercel.json'), 'utf8'));
  const purgeCron = (vercelCfg.crons || []).find((c) => c.path === '/api/cron/hooper-rpe-purge');
  assert.ok(purgeCron, 'vercel.json debe incluir /api/cron/hooper-rpe-purge');
  assert.match(purgeCron.schedule, /^\d+\s+\d+\s+\*\s+\*\s+\*$/, 'La programación debe ser diaria');

  // 4. route.ts exporta dynamic='force-dynamic', GET con defaultDryRun=false y POST con defaultDryRun=true
  const routeSrc = fs.readFileSync(
    path.join(PROJECT_ROOT, 'src', 'app', 'api', 'cron', 'hooper-rpe-purge', 'route.ts'),
    'utf8'
  );
  assert.match(routeSrc, /export const dynamic = 'force-dynamic'/);
  assert.match(routeSrc, /export async function GET\(/);
  assert.match(routeSrc, /defaultDryRun:\s*false/);
  assert.match(routeSrc, /dryRunParam === 'true'/);
  assert.match(routeSrc, /export async function POST\(/);
  assert.match(routeSrc, /defaultDryRun:\s*true/);
});

test('ENTRY-09: createHooperRpeGovernedAdminClient cierra bypass RLS en player_daily_wellness y player_session_feedback sin modificar performance-actions-core.ts', async () => {
  const prevEnable = process.env.ENABLE_PERFORMANCE_HOOPER_RPE;
  const prevStop = process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP;

  const CLUB_B = '22222222-2222-4222-8222-222222222222';
  const TEAM_OTHER = '33333333-3333-4333-8333-333333333302';
  const PLAYER_REVOKED = '44444444-4444-4444-8444-444444444402';
  const PLAYER_OTHER_TEAM = '44444444-4444-4444-8444-444444444404';
  const PLAYER_OTHER_CLUB = '44444444-4444-4444-8444-444444444405';
  const USER_PF = '99999999-9999-4999-8999-999999999901';
  const USER_COACH = '99999999-9999-4999-8999-999999999902';
  const USER_ADMIN = '99999999-9999-4999-8999-999999999903';

  const seed = {
    teams: [
      { id: TEAM_SENIOR, club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, coach_id: USER_COACH },
      { id: TEAM_OTHER, club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, coach_id: '99999999-9999-4999-8999-999999999999' },
    ],
    team_coaches: [],
    players: [
      { id: PLAYER_ADULT, club_id: CLUB_A, team_id: TEAM_SENIOR, birth_date: '2001-04-12', status: 'active' },
      { id: PLAYER_REVOKED, club_id: CLUB_A, team_id: TEAM_SENIOR, birth_date: '2000-01-10', status: 'active' },
      { id: PLAYER_MINOR, club_id: CLUB_A, team_id: TEAM_SENIOR, birth_date: '2012-05-15', status: 'active' },
      { id: PLAYER_NO_DOB, club_id: CLUB_A, team_id: TEAM_SENIOR, birth_date: null, status: 'active' },
      { id: PLAYER_OTHER_TEAM, club_id: CLUB_A, team_id: TEAM_OTHER, birth_date: '2000-06-10', status: 'active' },
      { id: PLAYER_OTHER_CLUB, club_id: CLUB_B, team_id: TEAM_SENIOR, birth_date: '2000-06-10', status: 'active' },
    ],
    club_team_health_collection_configs: [
      { club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, team_id: TEAM_SENIOR, hooper_enabled: true, rpe_enabled: true, dpo_authorization_ref: 'EIPD-2026-REAL' },
      { club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, team_id: TEAM_OTHER, hooper_enabled: true, rpe_enabled: true, dpo_authorization_ref: 'EIPD-2026-REAL' },
    ],
    rgpd_legal_documents: [
      { id: DOC_HOOPER_ID, club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, version_code: 'HR-V3', purpose: 'seguimiento_rendimiento_hooper_rpe', text_sha256: 'a'.repeat(64), legal_validation_status: 'APROBADO_VIGENTE', is_active: true },
    ],
    rgpd_representation_accreditations: [
      { id: 'acc-1', club_id: CLUB_A, player_id: PLAYER_MINOR, accreditation_status: 'ACREDITADA_PLENA', verified_at: '2026-10-01T10:00:00Z', revoked_at: null },
    ],
    rgpd_consent_decisions: [
      { id: 'd1', club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, player_id: PLAYER_ADULT, legal_document_id: DOC_HOOPER_ID, purpose: 'seguimiento_rendimiento_hooper_rpe', decision_type: 'OTORGADO', subject_is_adult: true, signer_role: 'TITULAR_ADULTO', decided_at: '2026-10-01T10:00:00Z', created_at: '2026-10-01T10:00:00Z' },
      { id: 'd2', club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, player_id: PLAYER_REVOKED, legal_document_id: DOC_HOOPER_ID, purpose: 'seguimiento_rendimiento_hooper_rpe', decision_type: 'OTORGADO', subject_is_adult: true, signer_role: 'TITULAR_ADULTO', decided_at: '2026-10-01T10:00:00Z', created_at: '2026-10-01T10:00:00Z' },
      { id: 'd2-rev', club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, player_id: PLAYER_REVOKED, legal_document_id: DOC_HOOPER_ID, purpose: 'seguimiento_rendimiento_hooper_rpe', decision_type: 'REVOCADO', subject_is_adult: true, signer_role: 'TITULAR_ADULTO', decided_at: '2026-11-01T10:00:00Z', created_at: '2026-11-01T10:00:00Z' },
      { id: 'd3', club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, player_id: PLAYER_MINOR, legal_document_id: DOC_HOOPER_ID, purpose: 'seguimiento_rendimiento_hooper_rpe', decision_type: 'OTORGADO', subject_is_adult: false, signer_role: 'TUTOR_LEGAL', accreditation_id: 'acc-1', decided_at: '2026-10-01T10:00:00Z', created_at: '2026-10-01T10:00:00Z' },
      { id: 'd4', club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, player_id: PLAYER_OTHER_TEAM, legal_document_id: DOC_HOOPER_ID, purpose: 'seguimiento_rendimiento_hooper_rpe', decision_type: 'OTORGADO', subject_is_adult: true, signer_role: 'TITULAR_ADULTO', decided_at: '2026-10-01T10:00:00Z', created_at: '2026-10-01T10:00:00Z' },
    ],
    player_daily_wellness: [
      { id: 'w1', club_id: CLUB_A, player_id: PLAYER_ADULT, date: '2026-12-10', sleep_quality: 4, fatigue: 2 },
      { id: 'w2', club_id: CLUB_A, player_id: PLAYER_REVOKED, date: '2026-12-10', sleep_quality: 2, fatigue: 5 },
      { id: 'w3', club_id: CLUB_A, player_id: PLAYER_MINOR, date: '2026-12-10', sleep_quality: 3, fatigue: 4 },
      { id: 'w4', club_id: CLUB_A, player_id: PLAYER_NO_DOB, date: '2026-12-10', sleep_quality: 3, fatigue: 3 },
      { id: 'w5', club_id: CLUB_B, player_id: PLAYER_OTHER_CLUB, date: '2026-12-10', sleep_quality: 5, fatigue: 1 },
    ],
    player_session_feedback: [
      { id: 'f1', club_id: CLUB_A, player_id: PLAYER_ADULT, rpe: 7, minutes_played: 80 },
      { id: 'f2', club_id: CLUB_A, player_id: PLAYER_REVOKED, rpe: 9, minutes_played: 80 },
      { id: 'f3', club_id: CLUB_A, player_id: PLAYER_MINOR, rpe: 8, minutes_played: 80 },
      { id: 'f4', club_id: CLUB_A, player_id: PLAYER_OTHER_TEAM, rpe: 6, minutes_played: 75 },
    ],
    attendance: [
      { id: 'a1', player_id: PLAYER_MINOR, status: 'presente' },
    ],
    hooper_rpe_access_audit_log: [],
  };

  try {
    // 1. Con interruptor global detenido -> 0 filas en wellness/feedback, pero attendance (Rendimiento ordinario) sigue pasando
    delete process.env.ENABLE_PERFORMANCE_HOOPER_RPE;
    process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP = 'true';
    const mockStopped = makeMock(seed);
    const pfStopped = createHooperRpeGovernedAdminClient({
      createAdminClient: () => mockStopped.client,
      getAuthenticatedContext: async () => ({
        context: { user: { id: USER_PF }, profile: { club_id: CLUB_A, role: 'preparador_fisico', roles: ['preparador_fisico'] } },
      }),
    });
    assert.deepEqual((await pfStopped.from('player_daily_wellness').select('*').eq('club_id', CLUB_A)).data, []);
    assert.deepEqual((await pfStopped.from('player_session_feedback').select('*').eq('club_id', CLUB_A)).data, []);
    assert.equal((await pfStopped.from('attendance').select('*')).data.length, 1);

    // 2. Con Hooper/RPE habilitado y preparador_fisico -> SOLO adultos 18+ con consentimiento vigente del club
    process.env.ENABLE_PERFORMANCE_HOOPER_RPE = 'true';
    delete process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP;

    const mockPf = makeMock(seed);
    const pfClient = createHooperRpeGovernedAdminClient({
      createAdminClient: () => mockPf.client,
      getAuthenticatedContext: async () => ({
        context: { user: { id: USER_PF }, profile: { club_id: CLUB_A, role: 'preparador_fisico', roles: ['preparador_fisico'] } },
      }),
    });
    const pfWellness = await pfClient.from('player_daily_wellness').select('*').eq('club_id', CLUB_A);
    assert.deepEqual(pfWellness.data.map((r) => r.player_id), [PLAYER_ADULT]);

    const pfFeedback = await pfClient.from('player_session_feedback').select('*').eq('club_id', CLUB_A);
    assert.deepEqual(pfFeedback.data.map((r) => r.player_id), [PLAYER_ADULT, PLAYER_OTHER_TEAM]);
    assert.ok(mockPf.db.hooper_rpe_access_audit_log.length >= 1);
    assert.equal(JSON.stringify(mockPf.db.hooper_rpe_access_audit_log).includes('sleep_quality'), false);

    // 3. Con entrenador asignado a TEAM_SENIOR -> 0 filas en wellness; en feedback SOLO TEAM_SENIOR (sin TEAM_OTHER, sin menor, sin revocado)
    const mockCoach = makeMock(seed);
    const coachClient = createHooperRpeGovernedAdminClient({
      createAdminClient: () => mockCoach.client,
      getAuthenticatedContext: async () => ({
        context: { user: { id: USER_COACH }, profile: { club_id: CLUB_A, role: 'entrenador', roles: ['entrenador'] } },
      }),
    });
    assert.deepEqual((await coachClient.from('player_daily_wellness').select('*').eq('club_id', CLUB_A)).data, []);
    const coachFeedback = await coachClient.from('player_session_feedback').select('*').eq('club_id', CLUB_A);
    assert.deepEqual(coachFeedback.data.map((r) => r.player_id), [PLAYER_ADULT]);

    // 4. Con administrador genérico sin rol sanitario/PF -> 0 filas en wellness y feedback
    const mockAdmin = makeMock(seed);
    const adminClient = createHooperRpeGovernedAdminClient({
      createAdminClient: () => mockAdmin.client,
      getAuthenticatedContext: async () => ({
        context: { user: { id: USER_ADMIN }, profile: { club_id: CLUB_A, role: 'admin', roles: ['admin'] } },
      }),
    });
    assert.deepEqual((await adminClient.from('player_daily_wellness').select('*').eq('club_id', CLUB_A)).data, []);
    assert.deepEqual((await adminClient.from('player_session_feedback').select('*').eq('club_id', CLUB_A)).data, []);

    // 5. global-performance-actions.ts inyecta el cliente gobernado en las 4 acciones core que consultan wellness/feedback
    const gpaSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'app', 'actions', 'global-performance-actions.ts'),
      'utf8'
    );
    assert.match(gpaSrc, /createHooperRpeGovernedAdminClient/);
    assert.match(gpaSrc, /getGlobalPerformanceOverviewCore\(params,\s*getHooperRpeGovernedPerformanceDeps\(\)\)/);
    assert.match(gpaSrc, /updatePlayerSessionMinutesCore\(params,\s*getHooperRpeGovernedPerformanceDeps\(\)\)/);
    assert.match(gpaSrc, /dispatchPerformanceRemindersTestModeCore\(params,\s*getHooperRpeGovernedPerformanceDeps\(\)\)/);
    assert.match(gpaSrc, /executeAutomationDispatchSimulatedCore\(params,\s*getHooperRpeGovernedPerformanceDeps\(\)\)/);
  } finally {
    if (prevEnable === undefined) delete process.env.ENABLE_PERFORMANCE_HOOPER_RPE;
    else process.env.ENABLE_PERFORMANCE_HOOPER_RPE = prevEnable;
    if (prevStop === undefined) delete process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP;
    else process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP = prevStop;
  }
});
