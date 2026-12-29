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
  computeCanonicalDocumentSha256,
  getActiveHooperRpeLegalDocumentCore,
  getOwnHooperRpeConsentStatusCore,
  acceptOwnHooperRpeConsentCore,
  revokeOwnHooperRpeConsentCore,
  getAdminHooperRpeConsentAuditPanelCore,
  publishApprovedHooperRpeLegalDocumentCore,
} = await import('../performance/hooper-rpe-consent-service.ts');
const { authorizeHooperRpeByVerifiedTokenOrSessionCore } = await import('../performance/hooper-rpe-governance.ts');

const CLUB_A = '11111111-1111-4111-8111-111111111111';
const CLUB_B = '22222222-2222-4222-8222-222222222222';
const ACTIVE_SEASON_ID = '663ed6ef-1dab-4350-9489-ed50f9e9ac15';
const TEAM_SENIOR = '33333333-3333-4333-8333-333333333301';
const PLAYER_ADULT = '44444444-4444-4444-8444-444444444401';
const PLAYER_MINOR = '44444444-4444-4444-8444-444444444403';
const PLAYER_NO_DOB = '44444444-4444-4444-8444-444444444499';
const USER_ADULT = '88888888-8888-4888-8888-888888888811';
const USER_MINOR = '88888888-8888-4888-8888-888888888812';
const USER_NO_DOB = '88888888-8888-4888-8888-888888888813';
const USER_COACH = '88888888-8888-4888-8888-888888888814';
const USER_ADMIN = '88888888-8888-4888-8888-888888888815';
const USER_ADMIN_B = '88888888-8888-4888-8888-888888888816';
const DOC_APPROVED_ID = 'd1111111-1111-4111-8111-111111111101';
const DOC_DRAFT_ID = 'd1111111-1111-4111-8111-111111111102';
const APPROVED_TEXT = 'Cláusula sintética de prueba Hooper/RPE 18+ temporada 2026/27 — solo para test automatizado aislado.';
const APPROVED_SHA = computeCanonicalDocumentSha256(APPROVED_TEXT);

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
  let decSeq = 1;
  let docSeq = 10;

  const client = {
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
          const row = { id: payload.id || `id-${++docSeq}`, ...payload };
          db[table].push(row);
          if (singleMode === 'single' || singleMode === 'maybeSingle') return { data: row, error: null };
          return { data: [row], error: null };
        }
        let rows = (db[table] || []).filter((r) =>
          filters.every((f) => (f.op === 'eq' ? r[f.col] === f.val : f.op === 'neq' ? r[f.col] !== f.val : true))
        );
        if (op === 'update') {
          for (const r of rows) Object.assign(r, payload);
          return { data: rows, error: null };
        }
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
        select() { if (op !== 'insert' && op !== 'update') op = 'select'; return b; },
        insert(v) { op = 'insert'; payload = v; return b; },
        update(v) { op = 'update'; payload = v; return b; },
        eq(col, val) { filters.push({ op: 'eq', col, val }); return b; },
        neq(col, val) { filters.push({ op: 'neq', col, val }); return b; },
        order(col, opts) { orderCol = col; orderAsc = opts?.ascending !== false; return b; },
        limit(n) { limitVal = n; return b; },
        maybeSingle() { singleMode = 'maybeSingle'; return b; },
        single() { singleMode = 'single'; return b; },
        then(resolve) { return resolve(exec()); },
      };
      return b;
    },
    async rpc(fnName, args) {
      if (fnName === 'record_rgpd_consent_decision') {
        const id = `dec-tx-${++decSeq}`;
        const ts = new Date(Date.now() + decSeq * 1000).toISOString();
        db.rgpd_consent_decisions = db.rgpd_consent_decisions || [];
        db.rgpd_consent_decisions.push({
          id,
          player_id: args.p_player_id,
          club_id: CLUB_A,
          season_id: ACTIVE_SEASON_ID,
          legal_document_id: args.p_legal_document_id,
          purpose: 'seguimiento_rendimiento_hooper_rpe',
          decision_type: args.p_decision_type,
          subject_is_adult: true,
          signer_role: args.p_signer_role,
          signer_name_snapshot: args.p_signer_name,
          acceptance_method: args.p_acceptance_method,
          ip_address: args.p_ip_address,
          user_agent: args.p_user_agent,
          decided_at: ts,
          created_at: ts,
        });
        return { data: id, error: null };
      }
      if (fnName === 'get_pending_hooper_rpe_revocation_purges') {
        const clubId = args.p_club_id;
        const out = [];
        for (const p of db.players || []) {
          if (clubId && p.club_id !== clubId) continue;
          const decs = (db.rgpd_consent_decisions || [])
            .filter((d) => d.player_id === p.id)
            .sort((a, b) => String(b.decided_at).localeCompare(String(a.decided_at)));
          const latest = decs[0];
          const wCnt = (db.player_daily_wellness || []).filter((w) => w.player_id === p.id).length;
          const fCnt = (db.player_session_feedback || []).filter((f) => f.player_id === p.id).length;
          if (latest?.decision_type === 'REVOCADO' && (wCnt > 0 || fCnt > 0)) {
            out.push({
              club_id: p.club_id,
              player_id: p.id,
              trigger_reason: 'REVOCATION_15D_SLA',
              triggered_at: latest.decided_at,
              max_purge_days: 15,
              days_elapsed: 0,
              days_remaining: 15,
              overdue: false,
              wellness_rows: wCnt,
              feedback_rows: fCnt,
            });
          }
        }
        return { data: out, error: null };
      }
      return { data: null, error: { code: '42883' } };
    },
  };

  return { db, client };
}

function createFixtureSeed(withApprovedDoc = true) {
  return {
    teams: [{ id: TEAM_SENIOR, club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, name: 'SENIOR PRUEBA' }],
    players: [
      { id: PLAYER_ADULT, club_id: CLUB_A, team_id: TEAM_SENIOR, user_auth_id: USER_ADULT, first_name: 'Alex', last_name: 'Adulto', birth_date: '2001-04-12', status: 'active' },
      { id: PLAYER_MINOR, club_id: CLUB_A, team_id: TEAM_SENIOR, user_auth_id: USER_MINOR, first_name: 'Mateo', last_name: 'Menor', birth_date: '2012-05-15', status: 'active' },
      { id: PLAYER_NO_DOB, club_id: CLUB_A, team_id: TEAM_SENIOR, user_auth_id: USER_NO_DOB, first_name: 'Sin', last_name: 'Fecha', birth_date: null, status: 'active' },
    ],
    rgpd_legal_documents: withApprovedDoc
      ? [
          { id: DOC_APPROVED_ID, club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, version_code: 'HOOPER-V3-TEST', purpose: 'seguimiento_rendimiento_hooper_rpe', title: 'Consentimiento Hooper/RPE', full_text: APPROVED_TEXT, text_sha256: APPROVED_SHA, legal_validation_status: 'APROBADO_VIGENTE', is_active: true, effective_from: '2026-12-01T00:00:00Z', approved_by: 'Presidencia Club', approved_at: '2026-12-01T00:00:00Z' },
        ]
      : [
          { id: DOC_DRAFT_ID, club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, version_code: 'HOOPER-BORRADOR', purpose: 'seguimiento_rendimiento_hooper_rpe', title: 'Borrador', full_text: 'Borrador no aprobado', text_sha256: '0'.repeat(64), legal_validation_status: 'EN_VALIDACION_JURIDICA', is_active: false, effective_from: '2026-12-01T00:00:00Z' },
        ],
    rgpd_consent_decisions: [],
    club_team_health_collection_configs: [
      { club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, team_id: TEAM_SENIOR, hooper_enabled: true, rpe_enabled: true, dpo_authorization_ref: 'ACTA-JUNTA-2026-01' },
    ],
    player_daily_wellness: [{ id: 'w1', club_id: CLUB_A, player_id: PLAYER_ADULT, sleep_quality: 2, fatigue: 5, notes: 'dato sensible secreto' }],
    player_session_feedback: [{ id: 'f1', club_id: CLUB_A, player_id: PLAYER_ADULT, rpe: 9, notes: 'dolor oculto' }],
    hooper_rpe_access_audit_log: [],
  };
}

function makeDeps(mock, userId, clubId, role) {
  return {
    getAuthenticatedContext: makeAuth(userId, clubId, role),
    createAdminClient: () => mock.client,
    createSessionClient: async () => mock.client,
    getRequestMetadata: async () => ({ ipAddress: '127.0.0.1', userAgent: 'SyntheticTestAgent/1.0' }),
  };
}

test('CONSENT-01 y CONSENT-02: Documento APROBADO_VIGENTE visible; borrador EN_VALIDACION_JURIDICA no visible', async () => {
  const mOk = makeMock(createFixtureSeed(true));
  const resOk = await getActiveHooperRpeLegalDocumentCore(makeDeps(mOk, USER_ADULT, CLUB_A, 'player'));
  assert.equal(resOk.success, true);
  assert.equal(resOk.document?.versionCode, 'HOOPER-V3-TEST');
  assert.equal(resOk.document?.textSha256, APPROVED_SHA);

  const mDraft = makeMock(createFixtureSeed(false));
  const resDraft = await getActiveHooperRpeLegalDocumentCore(makeDeps(mDraft, USER_ADULT, CLUB_A, 'player'));
  assert.equal(resDraft.success, true);
  assert.equal(resDraft.document, null);
});

test('CONSENT-03, CONSENT-04 y CONSENT-05: No autenticado, menor (<18) y fecha de nacimiento ausente bloqueados', async () => {
  const mock = makeMock(createFixtureSeed(true));
  const unauth = await getOwnHooperRpeConsentStatusCore({
    getAuthenticatedContext: async () => ({ context: null, error: 'No autenticado' }),
    createAdminClient: () => mock.client,
  });
  assert.equal(unauth.eligibleForUi, false);
  assert.equal(unauth.eligibilityBlockCode, 'UNAUTHENTICATED');

  const minor = await getOwnHooperRpeConsentStatusCore(makeDeps(mock, USER_MINOR, CLUB_A, 'player'));
  assert.equal(minor.eligibleForUi, false);
  assert.equal(minor.eligibilityBlockCode, 'MINOR_BLOCKED');

  const noDob = await getOwnHooperRpeConsentStatusCore(makeDeps(mock, USER_NO_DOB, CLUB_A, 'player'));
  assert.equal(noDob.eligibleForUi, false);
  assert.equal(noDob.eligibilityBlockCode, 'BIRTH_DATE_UNVERIFIED');
});

test('CONSENT-06 y CONSENT-07: Casillas independientes inicialmente desmarcadas en UI; aceptación sin ambas casillas bloqueada', async () => {
  const cardSrc = fs.readFileSync(
    path.join(PROJECT_ROOT, 'src', 'components', 'features', 'profile', 'HooperRpeConsentCard.tsx'),
    'utf8'
  );
  assert.match(cardSrc, /useState\(false\);\s*\n\s*const \[grantsExplicitConsent, setGrantsExplicitConsent\] = useState\(false\)/);
  assert.match(cardSrc, /disabled=\{!hasReadInformation \|\| !grantsExplicitConsent \|\| submitting\}/);

  const mock = makeMock(createFixtureSeed(true));
  const r1 = await acceptOwnHooperRpeConsentCore(
    { hasReadInformation: true, grantsExplicitConsent: false },
    makeDeps(mock, USER_ADULT, CLUB_A, 'player')
  );
  assert.equal(r1.success, false);
  assert.equal(r1.code, 'CONFIRMATIONS_REQUIRED');
  assert.equal(mock.db.rgpd_consent_decisions.length, 0);
});

test('CONSENT-08, CONSENT-09 y CONSENT-10: Aceptación correcta de adulto, anti-duplicidad y consulta del estado vigente', async () => {
  const mock = makeMock(createFixtureSeed(true));
  const deps = makeDeps(mock, USER_ADULT, CLUB_A, 'player');

  const ok = await acceptOwnHooperRpeConsentCore({ hasReadInformation: true, grantsExplicitConsent: true }, deps);
  assert.equal(ok.success, true);
  assert.equal(ok.state, 'granted');
  assert.equal(ok.versionCode, 'HOOPER-V3-TEST');
  assert.equal(ok.textSha256, APPROVED_SHA);
  assert.equal(mock.db.rgpd_consent_decisions.length, 1);

  // Doble clic consecutivo sobre la misma versión -> idempotente sin duplicar fila
  const dup = await acceptOwnHooperRpeConsentCore({ hasReadInformation: true, grantsExplicitConsent: true }, deps);
  assert.equal(dup.success, true);
  assert.equal(dup.code, 'ALREADY_GRANTED_IDEMPOTENT');
  assert.equal(mock.db.rgpd_consent_decisions.length, 1);

  // Consulta del estado vigente
  const status = await getOwnHooperRpeConsentStatusCore(deps);
  assert.equal(status.state, 'granted');
  assert.equal(status.acceptedVersionCode, 'HOOPER-V3-TEST');
  assert.equal(status.acceptedDocumentSha256, APPROVED_SHA);
  assert.equal(status.acceptedDocumentText, APPROVED_TEXT);
});

test('CONSENT-11, CONSENT-12, CONSENT-13 y CONSENT-14: Revocación bloquea al instante, encola purga y NO declara purga completada antes de tiempo', async () => {
  const prevEnable = process.env.ENABLE_PERFORMANCE_HOOPER_RPE;
  process.env.ENABLE_PERFORMANCE_HOOPER_RPE = 'true';
  delete process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP;

  try {
    const mock = makeMock(createFixtureSeed(true));
    const deps = makeDeps(mock, USER_ADULT, CLUB_A, 'player');

    await acceptOwnHooperRpeConsentCore({ hasReadInformation: true, grantsExplicitConsent: true }, deps);
    const rev = await revokeOwnHooperRpeConsentCore(deps);
    assert.equal(rev.success, true);
    assert.equal(rev.state, 'revoked');
    // Conserva historial (OTORGADO + REVOCADO = 2)
    assert.equal(mock.db.rgpd_consent_decisions.length, 2);
    // Purga pendiente detectada y mensaje no miente diciendo que ya está borrado
    assert.equal(rev.purgePending, true);
    assert.match(rev.message || '', /en cola de purga/i);

    // Bloqueo inmediato de escrituras (incluso con token HMAC)
    const writeAfterRevoke = await authorizeHooperRpeByVerifiedTokenOrSessionCore(
      { clubId: CLUB_A, teamId: TEAM_SENIOR, playerId: PLAYER_ADULT, channel: 'hooper', operation: 'write', verifiedTokenPlayerId: PLAYER_ADULT },
      { createAdminClient: () => mock.client }
    );
    assert.equal(writeAfterRevoke.allowed, false);
    assert.equal(writeAfterRevoke.code, 'CONSENT_REVOKED');

    // Estado consultado refleja purga pendiente
    const statusAfter = await getOwnHooperRpeConsentStatusCore(deps);
    assert.equal(statusAfter.state, 'revoked');
    assert.equal(statusAfter.purgePending, true);
    assert.match(statusAfter.purgePendingMessage || '', /en cola/i);
  } finally {
    if (prevEnable === undefined) delete process.env.ENABLE_PERFORMANCE_HOOPER_RPE; else process.env.ENABLE_PERFORMANCE_HOOPER_RPE = prevEnable;
  }
});

test('CONSENT-15 y CONSENT-16: Entrenador y administrador NO pueden otorgar consentimiento en nombre del deportista adulto', async () => {
  const mock = makeMock(createFixtureSeed(true));
  const coachRes = await acceptOwnHooperRpeConsentCore(
    { hasReadInformation: true, grantsExplicitConsent: true },
    makeDeps(mock, USER_COACH, CLUB_A, 'coach')
  );
  assert.equal(coachRes.success, false);
  assert.equal(coachRes.code, 'NOT_A_PLAYER_ACCOUNT');

  const adminRes = await acceptOwnHooperRpeConsentCore(
    { hasReadInformation: true, grantsExplicitConsent: true },
    makeDeps(mock, USER_ADMIN, CLUB_A, 'admin')
  );
  assert.equal(adminRes.success, false);
  assert.equal(adminRes.code, 'NOT_A_PLAYER_ACCOUNT');
  assert.equal(mock.db.rgpd_consent_decisions.length, 0);
});

test('CONSENT-17, CONSENT-18, CONSENT-19 y CONSENT-20: Panel admin sin respuestas sensibles, aislamiento multi-club, logs limpios y hash/versión verificados', async () => {
  const mock = makeMock(createFixtureSeed(true));
  const playerDeps = makeDeps(mock, USER_ADULT, CLUB_A, 'player');
  const adminADeps = makeDeps(mock, USER_ADMIN, CLUB_A, 'secretaria');
  const adminBDeps = makeDeps(mock, USER_ADMIN_B, CLUB_B, 'admin');

  await acceptOwnHooperRpeConsentCore({ hasReadInformation: true, grantsExplicitConsent: true }, playerDeps);
  await revokeOwnHooperRpeConsentCore(playerDeps);

  const panelA = await getAdminHooperRpeConsentAuditPanelCore({ includeTechnicalEvidence: false }, adminADeps);
  assert.equal(panelA.success, true);
  assert.equal(panelA.purgeQueue.length, 1);
  const serialized = JSON.stringify(panelA);
  // Cero respuestas sensibles en panel admin
  assert.equal(serialized.includes('dato sensible secreto'), false);
  assert.equal(serialized.includes('dolor oculto'), false);
  assert.equal(serialized.includes('sleep_quality'), false);
  // Sin IP cuando includeTechnicalEvidence=false
  assert.equal(panelA.rows[0].ipAddress, undefined);

  // Aislamiento multi-club: admin de CLUB_B no ve datos ni cola de CLUB_A
  const panelB = await getAdminHooperRpeConsentAuditPanelCore({ includeTechnicalEvidence: true }, adminBDeps);
  assert.equal(panelB.success, true);
  assert.equal(panelB.rows.length, 0);
  assert.equal(panelB.purgeQueue.length, 0);

  // Logs sin respuestas sensibles
  const auditJson = JSON.stringify(mock.db.hooper_rpe_access_audit_log);
  assert.equal(auditJson.includes('dato sensible secreto'), false);
  assert.equal(auditJson.includes('dolor oculto'), false);

  // Publicación controlada calcula SHA-256 en servidor y desactiva versión previa
  const newText = 'Nueva versión aprobada institucionalmente por Junta Directiva para Hooper/RPE 18+ temporada 2026/27.';
  const pubRes = await publishApprovedHooperRpeLegalDocumentCore(
    {
      versionCode: 'HOOPER-V4-TEST',
      title: 'Consentimiento Hooper/RPE v4',
      fullText: newText,
      legalBasisArticle6: 'ART_6_1_A_CONSENTIMIENTO',
      specialConditionArticle9: 'ART_9_2_A_CONSENTIMIENTO_EXPLICITO',
      approvedBy: 'Presidencia Sporting Saladar',
      approvedAtUtc: '2026-12-12T10:00:00Z',
      legalValidationStatus: 'APROBADO_VIGENTE',
    },
    adminADeps
  );
  assert.equal(pubRes.success, true);
  assert.equal(pubRes.textSha256, computeCanonicalDocumentSha256(newText));
  const activeDocs = mock.db.rgpd_legal_documents.filter((d) => d.is_active === true);
  assert.equal(activeDocs.length, 1);
  assert.equal(activeDocs[0].version_code, 'HOOPER-V4-TEST');
});
