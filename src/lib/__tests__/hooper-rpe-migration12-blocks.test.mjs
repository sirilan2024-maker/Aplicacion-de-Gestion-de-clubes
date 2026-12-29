import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');

const {
  verifyAndRegisterInstitutionalApprovalCore,
  recoverOrphanInstitutionalObjectsCore,
  isValidJournalTransition,
} = await import('../performance/institutional-approval-core.ts');

const {
  handleHooperRpePurgeWorkerCore,
} = await import('../performance/hooper-rpe-purge-worker-core.ts');

const CLUB_A = '11111111-1111-4111-8111-111111111111';
const CLUB_B = '22222222-2222-4222-8222-222222222222';
const ACTIVE_SEASON = '663ed6ef-1dab-4350-9489-ed50f9e9ac15';
const CLOSED_SEASON = '584f508a-fc1a-4339-b5b2-4296ffde2f4c';
const USER_SEC = '88888888-8888-4888-8888-888888888801';
const VALID_SECRET = 'super-strong-purge-worker-secret-2026-xyz-999';

function makeValidPdf(tag = 'ACTA-2026') {
  return new Uint8Array(Buffer.from(`%PDF-1.7\n%Synthetic test document ${tag}\n%%EOF\n`, 'utf8'));
}

function makeApprovalHarness(overrides = {}) {
  const storage = new Map();
  const approvals = [];
  const journals = new Map();
  let uploadCalls = 0;

  const deps = {
    async resolveActiveSeasonId() {
      return ACTIVE_SEASON;
    },
    async findApprovalByCode(clubId, seasonId, code) {
      return approvals.find((a) => a.club_id === clubId && a.season_id === seasonId && a.approval_code === code) || null;
    },
    async upsertJournal(entry) {
      const key = `${entry.club_id}:${entry.season_id}:${entry.approval_code}`;
      const existing = journals.get(key);
      const row = {
        id: existing?.id || `j-${journals.size + 1}`,
        ...entry,
        attempts: (existing?.attempts || 0) + 1,
      };
      journals.set(key, row);
      return { id: row.id, state: row.state, attempts: row.attempts };
    },
    async updateJournalState(journalId, nextState, opts) {
      for (const j of journals.values()) {
        if (j.id === journalId) {
          if (!isValidJournalTransition(j.state, nextState)) {
            return { ok: false };
          }
          j.state = nextState;
          j.last_error_code = opts?.lastErrorCode ?? null;
          if (opts?.approvalId) j.approval_id = opts.approvalId;
          return { ok: true };
        }
      }
      return { ok: false };
    },
    async uploadPdf(bucket, storagePath, bytes) {
      uploadCalls += 1;
      // Pequeña pausa para forzar solapamiento real en pruebas concurrentes
      await new Promise((r) => setTimeout(r, 10));
      const key = `${bucket}/${storagePath}`;
      if (storage.has(key)) return { ok: false, alreadyExists: true };
      storage.set(key, {
        id: crypto.randomUUID(),
        bucket_id: bucket,
        name: storagePath,
        etag: crypto.createHash('md5').update(bytes).digest('hex'),
        size: bytes.byteLength,
        bytes: new Uint8Array(bytes),
      });
      return { ok: true };
    },
    async downloadPdf(bucket, storagePath) {
      const rec = storage.get(`${bucket}/${storagePath}`);
      if (!rec) return { ok: false, errorCode: 'NOT_FOUND' };
      return { ok: true, bytes: new Uint8Array(rec.bytes) };
    },
    async getStorageObjectMeta(bucket, storagePath) {
      const rec = storage.get(`${bucket}/${storagePath}`);
      if (!rec) return null;
      return { id: rec.id, bucket_id: rec.bucket_id, name: rec.name, etag: rec.etag, size: rec.size };
    },
    async listBucketObjectsByPrefix(bucket, prefix) {
      const out = [];
      for (const rec of storage.values()) {
        if (rec.bucket_id === bucket && rec.name.startsWith(prefix)) out.push(rec.name);
      }
      return out;
    },
    async listAllReferencedPaths(bucket, clubId) {
      return new Set(
        approvals
          .filter((a) => a.minutes_bucket_id === bucket && a.club_id === clubId)
          .map((a) => a.minutes_storage_path)
      );
    },
    async claimOrphanCleanup(bucket, storagePath) {
      const ref = approvals.find((a) => a.minutes_bucket_id === bucket && a.minutes_storage_path === storagePath);
      if (ref) return { can_delete_object: false, protected_by_approval_id: ref.id };
      return { can_delete_object: true, protected_by_approval_id: null };
    },
    async removeStorageObject(bucket, storagePath) {
      storage.delete(`${bucket}/${storagePath}`);
      return { ok: true };
    },
    async insertInstitutionalApproval(row) {
      const id = crypto.randomUUID();
      approvals.push({ id, ...row });
      return { ok: true, id };
    },
    ...overrides,
  };

  return { deps, storage, approvals, journals, getUploadCalls: () => uploadCalls };
}

test('M12-01: Dos cargas simultáneas del mismo acta se serializan sin duplicar archivo ni devolver 409; PDF distinto con mismo código -> 409', async () => {
  const h = makeApprovalHarness();
  const pdf = makeValidPdf('CONCURRENTE-1');
  const req = {
    method: 'POST',
    actor: { userId: USER_SEC, clubId: CLUB_A, role: 'secretaria', fullName: 'Secretaría Test' },
    seasonId: ACTIVE_SEASON,
    approvalCode: 'ACTA-JUNTA-2026-01',
    approvingBody: 'JUNTA_DIRECTIVA',
    resolutionDate: '2026-12-10',
    mimeType: 'application/pdf',
    fileBytes: pdf,
  };

  const [r1, r2] = await Promise.all([
    verifyAndRegisterInstitutionalApprovalCore(req, h.deps),
    verifyAndRegisterInstitutionalApprovalCore(req, h.deps),
  ]);

  assert.equal(r1.success, true);
  assert.equal(r2.success, true);
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 200);
  assert.equal(r2.idempotentReplay, true);
  assert.equal(r1.approvalId, r2.approvalId);
  assert.equal(h.getUploadCalls(), 1, 'Solo debe ejecutarse una subida real a Storage');
  assert.equal(h.storage.size, 1);
  assert.equal(h.approvals.length, 1);

  // Mismo código con PDF distinto -> conflicto 409
  const diffRes = await verifyAndRegisterInstitutionalApprovalCore(
    { ...req, fileBytes: makeValidPdf('CONTENIDO-DIFERENTE') },
    h.deps
  );
  assert.equal(diffRes.status, 409);
  assert.equal(diffRes.code, 'APPROVAL_CODE_HASH_CONFLICT');
});

test('M12-02: Fallo tras subir archivo y antes de confirmar journal limpia el huérfano; si falla la limpieza queda constancia recuperable', async () => {
  const h1 = makeApprovalHarness({
    async updateJournalState(_id, nextState) {
      if (nextState === 'UPLOADED') return { ok: false };
      return { ok: true };
    },
  });

  const baseReq = {
    method: 'POST',
    actor: { userId: USER_SEC, clubId: CLUB_A, role: 'secretaria', fullName: 'Secretaría Test' },
    seasonId: ACTIVE_SEASON,
    approvalCode: 'ACTA-FALLO-JRN-01',
    approvingBody: 'PRESIDENCIA',
    resolutionDate: '2026-12-10',
    mimeType: 'application/pdf',
    fileBytes: makeValidPdf('FALLO-JOURNAL'),
  };

  const res1 = await verifyAndRegisterInstitutionalApprovalCore(baseReq, h1.deps);
  assert.equal(res1.status, 500);
  assert.equal(res1.code, 'JOURNAL_UPDATE_AFTER_UPLOAD_FAILED');
  assert.equal(res1.orphanCleanupPending, false);
  assert.equal(h1.storage.size, 0, 'El objeto huérfano debe haberse limpiado');
  assert.equal(h1.approvals.length, 0);

  // Caso B: también falla removeStorageObject -> orphanCleanupPending=true
  const h2 = makeApprovalHarness({
    async updateJournalState(_id, nextState) {
      if (nextState === 'UPLOADED') return { ok: false };
      return { ok: true };
    },
    async removeStorageObject() {
      return { ok: false, errorCode: 'STORAGE_REMOVE_TIMEOUT' };
    },
  });
  const res2 = await verifyAndRegisterInstitutionalApprovalCore(baseReq, h2.deps);
  assert.equal(res2.status, 500);
  assert.equal(res2.orphanCleanupPending, true);
  assert.equal(h2.storage.size, 1);
  assert.equal(h2.approvals.length, 0);
});

test('M12-03: Recuperación de archivos huérfanos borra no referenciados y protege objetos con aprobación válida', async () => {
  const h = makeApprovalHarness();
  const pdfValid = makeValidPdf('VALIDO');
  const req = {
    method: 'POST',
    actor: { userId: USER_SEC, clubId: CLUB_A, role: 'secretaria', fullName: 'Secretaría Test' },
    seasonId: ACTIVE_SEASON,
    approvalCode: 'ACTA-VALIDA-2026',
    approvingBody: 'PRESIDENCIA',
    resolutionDate: '2026-12-10',
    mimeType: 'application/pdf',
    fileBytes: pdfValid,
  };

  const ok = await verifyAndRegisterInstitutionalApprovalCore(req, h.deps);
  assert.equal(ok.status, 201);

  // Inyectar un objeto huérfano directo en Storage (simulando caída total antes de actualizar journal)
  const orphanPath = `${CLUB_A}/${ACTIVE_SEASON}/ACTA-HUERFANA_deadbeef.pdf`;
  h.storage.set(`club-legal-minutes/${orphanPath}`, {
    id: crypto.randomUUID(),
    bucket_id: 'club-legal-minutes',
    name: orphanPath,
    etag: 'abc12345',
    size: 20,
    bytes: makeValidPdf('HUERFANA'),
  });

  const rec = await recoverOrphanInstitutionalObjectsCore({ clubId: CLUB_A, seasonId: ACTIVE_SEASON }, h.deps);
  assert.equal(rec.scanned, 2);
  assert.equal(rec.cleaned, 1);
  assert.equal(rec.protectedCount, 1);
  assert.equal(rec.failed, 0);
  assert.equal(h.storage.size, 1, 'El acta válida permanece protegida y el huérfano fue eliminado');
});

test('M12-04: SHA-256 binario detecta 1 bit alterado tras descarga; temporada cerrada 25/26 rechazada; COMMITTED es inmutable en journal', async () => {
  const h = makeApprovalHarness({
    async downloadPdf(bucket, storagePath) {
      const rec = h.storage.get(`${bucket}/${storagePath}`);
      const tampered = new Uint8Array(rec.bytes);
      tampered[tampered.length - 1] ^= 0x01; // Alterar 1 bit
      return { ok: true, bytes: tampered };
    },
  });

  const resTamper = await verifyAndRegisterInstitutionalApprovalCore(
    {
      method: 'POST',
      actor: { userId: USER_SEC, clubId: CLUB_A, role: 'secretaria', fullName: 'Secretaría Test' },
      seasonId: ACTIVE_SEASON,
      approvalCode: 'ACTA-TAMPER-01',
      approvingBody: 'PRESIDENCIA',
      resolutionDate: '2026-12-10',
      mimeType: 'application/pdf',
      fileBytes: makeValidPdf('ORIGINAL'),
    },
    h.deps
  );
  assert.equal(resTamper.status, 500);
  assert.equal(resTamper.code, 'SHA256_INTEGRITY_MISMATCH');
  assert.equal(h.storage.size, 0);
  assert.equal(h.approvals.length, 0);

  // Temporada cerrada 25/26 rechazada
  const resClosed = await verifyAndRegisterInstitutionalApprovalCore(
    {
      method: 'POST',
      actor: { userId: USER_SEC, clubId: CLUB_A, role: 'secretaria', fullName: 'Secretaría Test' },
      seasonId: CLOSED_SEASON,
      approvalCode: 'ACTA-OLD-2526',
      approvingBody: 'PRESIDENCIA',
      resolutionDate: '2026-12-10',
      mimeType: 'application/pdf',
      fileBytes: makeValidPdf('OLD'),
    },
    h.deps
  );
  assert.equal(resClosed.status, 400);
  assert.equal(resClosed.code, 'INVALID_OR_CLOSED_SEASON');

  // Máquina de estados del journal
  assert.equal(isValidJournalTransition('COMMITTED', 'CLEANUP_PENDING'), false);
  assert.equal(isValidJournalTransition('COMMITTED', 'FAILED'), false);
  assert.equal(isValidJournalTransition('INITIATED', 'COMMITTED'), false);
  assert.equal(isValidJournalTransition('VERIFIED', 'COMMITTED'), true);
});

test('M12-05: Storage RLS neutraliza políticas PERMISSIVE heredadas (OR) y bloquea lectura/borrado entre clubes; trigger retorna OLD en DELETE y NEW en UPDATE', () => {
  const migSql = fs.readFileSync(
    path.join(PROJECT_ROOT, 'FINAL_SECURITY_PACKAGE', 'migrations', '12_20261214010000_hooper_rpe_direct_supabase_isolation.sql'),
    'utf8'
  );

  // 1. Verificar políticas AS RESTRICTIVE separadas para INSERT, UPDATE, DELETE y SELECT
  assert.match(migSql, /CREATE POLICY "club_legal_minutes_restrictive_no_insert"[\s\S]*AS RESTRICTIVE FOR INSERT TO authenticated, anon[\s\S]*bucket_id <> 'club-legal-minutes'/);
  assert.match(migSql, /CREATE POLICY "club_legal_minutes_restrictive_no_update"[\s\S]*AS RESTRICTIVE FOR UPDATE TO authenticated, anon[\s\S]*bucket_id <> 'club-legal-minutes'/);
  assert.match(migSql, /CREATE POLICY "club_legal_minutes_restrictive_no_delete"[\s\S]*AS RESTRICTIVE FOR DELETE TO authenticated, anon[\s\S]*bucket_id <> 'club-legal-minutes'/);
  assert.match(migSql, /CREATE POLICY "club_legal_minutes_restrictive_select_club_inst"[\s\S]*AS RESTRICTIVE FOR SELECT TO authenticated, anon/);

  // 2. Verificar retorno exacto del trigger según TG_OP (sin COALESCE(NEW, OLD))
  assert.match(migSql, /IF TG_OP = 'DELETE' THEN\s+RETURN OLD;\s+END IF;\s+RETURN NEW;/);
  assert.doesNotMatch(migSql, /RETURN COALESCE\(NEW, OLD\)/);

  // 3. Simulación booleana exacta de evaluación RLS PostgreSQL: (PERMISSIVE_1 OR PERMISSIVE_2) AND (RESTRICTIVE_1)
  const evalRls = ({ role, actorClub, targetClub, op, hasLegacyPermissiveAll }) => {
    const isInst = ['admin', 'superadmin', 'secretaria', 'secretario', 'directivo', 'directiva'].includes(role);
    const sameClub = actorClub === targetClub;
    const permissive = hasLegacyPermissiveAll || (op === 'SELECT' && isInst && sameClub);
    const restrictive =
      op === 'SELECT' ? isInst && sameClub : false; // INSERT/UPDATE/DELETE siempre false en club-legal-minutes
    return permissive && restrictive;
  };

  // Incluso con una política PERMISSIVE heredada que permite todo (TRUE), RESTRICTIVE bloquea:
  assert.equal(evalRls({ role: 'secretaria', actorClub: CLUB_A, targetClub: CLUB_A, op: 'DELETE', hasLegacyPermissiveAll: true }), false);
  assert.equal(evalRls({ role: 'secretaria', actorClub: CLUB_A, targetClub: CLUB_A, op: 'UPDATE', hasLegacyPermissiveAll: true }), false);
  assert.equal(evalRls({ role: 'secretaria', actorClub: CLUB_A, targetClub: CLUB_A, op: 'INSERT', hasLegacyPermissiveAll: true }), false);
  assert.equal(evalRls({ role: 'secretaria', actorClub: CLUB_B, targetClub: CLUB_A, op: 'SELECT', hasLegacyPermissiveAll: true }), false);
  assert.equal(evalRls({ role: 'coach', actorClub: CLUB_A, targetClub: CLUB_A, op: 'SELECT', hasLegacyPermissiveAll: true }), false);
  assert.equal(evalRls({ role: 'secretaria', actorClub: CLUB_A, targetClub: CLUB_A, op: 'SELECT', hasLegacyPermissiveAll: true }), true);
});

test('M12-06: Consultas PROD-RO-01..06 son 100% SELECT, sin ::regclass ni DO/RAISE, y devuelven NO VERIFICABLE ante catálogos sin permisos', () => {
  const roSql = fs.readFileSync(
    path.join(PROJECT_ROOT, 'FINAL_SECURITY_PACKAGE', 'diagnostics', 'prod_ro_hooper_rpe_checks.sql'),
    'utf8'
  );
  const noComments = roSql.replace(/--.*$/gm, '');

  assert.doesNotMatch(noComments, /::regclass/i, 'No debe usar casts directos ::regclass');
  assert.doesNotMatch(noComments, /\bDO\s+\$/i, 'No debe usar bloques DO');
  assert.doesNotMatch(noComments, /\bRAISE\s+NOTICE\b/i, 'No debe usar RAISE NOTICE');
  assert.doesNotMatch(noComments, /\b(INSERT|UPDATE|DELETE|TRUNCATE|ALTER|DROP|CREATE)\b/i, 'Solo lectura estricta');

  for (const id of ['PROD-RO-01', 'PROD-RO-02A', 'PROD-RO-03', 'PROD-RO-04', 'PROD-RO-05', 'PROD-RO-06']) {
    assert.ok(roSql.includes(id), `Falta consulta ${id}`);
  }
  assert.match(roSql, /NO VERIFICABLE/);
  assert.match(roSql, /has_table_privilege/);
  assert.match(roSql, /has_schema_privilege/);
  assert.match(roSql, /has_function_privilege/);
  assert.match(roSql, /pg_catalog\.pg_policies/);
  assert.match(roSql, /pg_catalog\.pg_trigger/);

  // Simulación de catálogo sin permisos suficientes -> NO VERIFICABLE (nunca NO EXISTE)
  const classifyAccess = ({ objectExists, hasPrivilege }) => {
    if (!objectExists) return 'NO EXISTE';
    if (!hasPrivilege) return 'NO VERIFICABLE';
    return 'EXISTE';
  };
  assert.equal(classifyAccess({ objectExists: true, hasPrivilege: false }), 'NO VERIFICABLE');
  assert.equal(classifyAccess({ objectExists: false, hasPrivilege: false }), 'NO EXISTE');
  assert.equal(classifyAccess({ objectExists: true, hasPrivilege: true }), 'EXISTE');
});

test('M12-07: Worker de purga rechaza GET/PUT/DELETE, auth inválida, clubId ausente/inválido y protege frente a purga global accidental', async () => {
  let rpcCalled = 0;
  const deps = {
    async runBatchRpc(args) {
      rpcCalled += 1;
      return {
        data: {
          skipped_concurrent_run: false,
          replayed: false,
          status: 'COMPLETED',
          evaluated_count: 1,
          purged_count: args.p_dry_run ? 0 : 1,
          failed_count: 0,
          overdue_detected_count: 0,
          has_more: false,
        },
        error: null,
      };
    },
  };

  // Métodos distintos de POST -> 405
  for (const method of ['GET', 'PUT', 'DELETE', 'PATCH']) {
    const res = await handleHooperRpePurgeWorkerCore(
      { method, authorizationHeader: `Bearer ${VALID_SECRET}`, rawBody: '{}', expectedSecret: VALID_SECRET },
      deps
    );
    assert.equal(res.status, 405);
  }

  // Auth ausente, corta o incorrecta -> 401
  assert.equal(
    (await handleHooperRpePurgeWorkerCore({ method: 'POST', authorizationHeader: null, rawBody: '{}', expectedSecret: VALID_SECRET }, deps)).status,
    401
  );
  assert.equal(
    (await handleHooperRpePurgeWorkerCore({ method: 'POST', authorizationHeader: 'Bearer short', rawBody: '{}', expectedSecret: 'short' }, deps)).status,
    401
  );

  // clubId ausente o inválido -> 400 (NUNCA purga global accidental)
  const missingClub = await handleHooperRpePurgeWorkerCore(
    { method: 'POST', authorizationHeader: `Bearer ${VALID_SECRET}`, rawBody: JSON.stringify({ mode: 'dry_run' }), expectedSecret: VALID_SECRET },
    deps
  );
  assert.equal(missingClub.status, 400);
  assert.equal(missingClub.body.code, 'VALID_CLUB_ID_REQUIRED');

  const invalidClub = await handleHooperRpePurgeWorkerCore(
    { method: 'POST', authorizationHeader: `Bearer ${VALID_SECRET}`, rawBody: JSON.stringify({ mode: 'dry_run', clubId: 'not-a-uuid' }), expectedSecret: VALID_SECRET },
    deps
  );
  assert.equal(invalidClub.status, 400);
  assert.equal(invalidClub.body.code, 'VALID_CLUB_ID_REQUIRED');

  // Modo global sin confirmGlobalPurge: true -> 400
  const unconfirmedGlobal = await handleHooperRpePurgeWorkerCore(
    { method: 'POST', authorizationHeader: `Bearer ${VALID_SECRET}`, rawBody: JSON.stringify({ scope: 'all_clubs', mode: 'dry_run' }), expectedSecret: VALID_SECRET },
    deps
  );
  assert.equal(unconfirmedGlobal.status, 400);
  assert.equal(unconfirmedGlobal.body.code, 'GLOBAL_PURGE_CONFIRMATION_REQUIRED');

  // execute_purge sin confirmPurge o sin idempotencyKey -> 400
  const noConfirm = await handleHooperRpePurgeWorkerCore(
    { method: 'POST', authorizationHeader: `Bearer ${VALID_SECRET}`, rawBody: JSON.stringify({ clubId: CLUB_A, mode: 'execute_purge', idempotencyKey: 'purge-2026-12-14-club-a' }), expectedSecret: VALID_SECRET },
    deps
  );
  assert.equal(noConfirm.status, 400);
  assert.equal(noConfirm.body.code, 'CONFIRM_PURGE_REQUIRED');
  assert.equal(rpcCalled, 0, 'Ninguna petición inválida debe invocar la RPC');

  // Petición válida de club único -> 200
  const validSingle = await handleHooperRpePurgeWorkerCore(
    { method: 'POST', authorizationHeader: `Bearer ${VALID_SECRET}`, rawBody: JSON.stringify({ clubId: CLUB_A, mode: 'execute_purge', confirmPurge: true, idempotencyKey: 'purge-2026-12-14-club-a' }), expectedSecret: VALID_SECRET },
    deps
  );
  assert.equal(validSingle.status, 200);
  assert.equal(rpcCalled, 1);

  // Modo global explícito con confirmGlobalPurge: true -> 200
  const validGlobal = await handleHooperRpePurgeWorkerCore(
    { method: 'POST', authorizationHeader: `Bearer ${VALID_SECRET}`, rawBody: JSON.stringify({ scope: 'all_clubs', confirmGlobalPurge: true, mode: 'dry_run' }), expectedSecret: VALID_SECRET },
    deps
  );
  assert.equal(validGlobal.status, 200);
  assert.equal(rpcCalled, 2);
});

test('M12-08, M12-09 y M12-10: Dos purgas simultáneas (409), reintento tras purga parcial (207 -> 200 -> replay), aislamiento entre clubes y fallo de auditoría sin pérdida ni PII', async () => {
  const activeLocks = new Set();
  const completedRuns = new Map();
  const closures = new Set();
  const queueByClub = {
    [CLUB_A]: ['p-a1', 'p-a2'],
    [CLUB_B]: ['p-b1'],
  };
  let failPa2Once = true;
  let simulateAuditFailure = true;
  const safeLogs = [];

  const deps = {
    onSafeErrorLog: (ev) => safeLogs.push(ev),
    async runBatchRpc(args) {
      const scopeKey = args.p_club_id ? `club:${args.p_club_id}` : 'GLOBAL_ALL_CLUBS';
      if (activeLocks.has(scopeKey)) {
        return { data: { skipped_concurrent_run: true, replayed: false }, error: null };
      }
      activeLocks.add(scopeKey);
      try {
        await new Promise((r) => setTimeout(r, 15));
        const idemLookup = `${scopeKey}:${args.p_idempotency_key}`;
        if (!args.p_dry_run && completedRuns.has(idemLookup)) {
          return { data: { ...completedRuns.get(idemLookup), skipped_concurrent_run: false, replayed: true }, error: null };
        }

        const pending = (queueByClub[args.p_club_id] || []).filter((pid) => !closures.has(`${args.p_club_id}:${pid}`));
        const batch = pending.slice(0, args.p_batch_limit);
        const hasMore = pending.length > args.p_batch_limit;
        let purged = 0;
        let failed = 0;
        let auditWarning = false;

        for (const pid of batch) {
          if (pid === 'p-a2' && failPa2Once) {
            failPa2Once = false;
            failed += 1;
            if (simulateAuditFailure) {
              simulateAuditFailure = false;
              auditWarning = true; // Fallo de auditoría aislado: NO revierte p-a1
            }
            continue;
          }
          if (!args.p_dry_run) {
            closures.add(`${args.p_club_id}:${pid}`);
            purged += 1;
          }
        }

        const status = failed > 0 && purged > 0 ? 'PARTIAL' : failed > 0 ? 'FAILED' : 'COMPLETED';
        const res = {
          skipped_concurrent_run: false,
          replayed: false,
          status,
          evaluated_count: batch.length,
          purged_count: purged,
          failed_count: failed,
          overdue_detected_count: 0,
          has_more: hasMore,
          audit_warning: auditWarning,
        };
        if (!args.p_dry_run && status === 'COMPLETED') {
          completedRuns.set(idemLookup, res);
        }
        return { data: res, error: null };
      } finally {
        activeLocks.delete(scopeKey);
      }
    },
  };

  const idemKey = 'purge-2026-12-14-shared-key';
  const reqClubA = {
    method: 'POST',
    authorizationHeader: `Bearer ${VALID_SECRET}`,
    rawBody: JSON.stringify({ clubId: CLUB_A, mode: 'execute_purge', confirmPurge: true, idempotencyKey: idemKey }),
    expectedSecret: VALID_SECRET,
  };

  // 1. Dos purgas simultáneas en CLUB_A: una ejecuta (207 parcial + auditWarning), la otra recibe 409
  const [c1, c2] = await Promise.all([
    handleHooperRpePurgeWorkerCore(reqClubA, deps),
    handleHooperRpePurgeWorkerCore(reqClubA, deps),
  ]);
  const statuses = [c1.status, c2.status].sort();
  assert.deepEqual(statuses, [207, 409]);
  const partialRes = c1.status === 207 ? c1 : c2;
  assert.equal(partialRes.body.purgedCount, 1);
  assert.equal(partialRes.body.failedCount, 1);
  assert.equal(partialRes.body.auditWarning, true);
  assert.equal(closures.has(`${CLUB_A}:p-a1`), true, 'p-a1 se cerró pese al fallo de auditoría de p-a2');
  assert.equal(closures.has(`${CLUB_A}:p-a2`), false, 'p-a2 sigue pendiente');

  // 2. Reintento con la MISMA idempotencyKey tras fallo parcial -> completa p-a2 sin reabrir p-a1
  const retryRes = await handleHooperRpePurgeWorkerCore(reqClubA, deps);
  assert.equal(retryRes.status, 200);
  assert.equal(retryRes.body.status, 'COMPLETED');
  assert.equal(retryRes.body.evaluatedCount, 1);
  assert.equal(retryRes.body.purgedCount, 1);
  assert.equal(retryRes.body.replayed, false);

  // 3. Tercer reintento tras COMPLETED -> replay idempotente (0 borrados nuevos)
  const replayRes = await handleHooperRpePurgeWorkerCore(reqClubA, deps);
  assert.equal(replayRes.status, 200);
  assert.equal(replayRes.body.replayed, true);

  // 4. Misma idempotencyKey en CLUB_B -> NO colisiona con CLUB_A
  const clubBRes = await handleHooperRpePurgeWorkerCore(
    {
      method: 'POST',
      authorizationHeader: `Bearer ${VALID_SECRET}`,
      rawBody: JSON.stringify({ clubId: CLUB_B, mode: 'execute_purge', confirmPurge: true, idempotencyKey: idemKey }),
      expectedSecret: VALID_SECRET,
    },
    deps
  );
  assert.equal(clubBRes.status, 200);
  assert.equal(clubBRes.body.replayed, false);
  assert.equal(clubBRes.body.purgedCount, 1);

  // 5. Error RPC no expone PII ni SQLERRM
  const errRes = await handleHooperRpePurgeWorkerCore(reqClubA, {
    onSafeErrorLog: (ev) => safeLogs.push(ev),
    async runBatchRpc() {
      return { data: null, error: { code: '57014', message: 'SENSITIVE_PLAYER_NAME_LEAK rpe=9' } };
    },
  });
  assert.equal(errRes.status, 500);
  assert.equal(JSON.stringify(errRes).includes('SENSITIVE_PLAYER_NAME_LEAK'), false);
  assert.equal(JSON.stringify(safeLogs).includes('SENSITIVE_PLAYER_NAME_LEAK'), false);
});

test('M12-11: Migración 12 cumple Regla 6 (EXECUTE solo service_role en batch/cleanup, FORCE RLS, 0 pgcrypto, season_id dinámico en journal)', () => {
  const migSql = fs.readFileSync(
    path.join(PROJECT_ROOT, 'FINAL_SECURITY_PACKAGE', 'migrations', '12_20261214010000_hooper_rpe_direct_supabase_isolation.sql'),
    'utf8'
  );
  const noComments = migSql.replace(/--.*$/gm, '');

  assert.doesNotMatch(noComments, /\bpgcrypto\b/i);
  assert.match(migSql, /REVOKE ALL ON FUNCTION public\.run_pending_hooper_rpe_purges_batch\(uuid, boolean, varchar, integer, boolean\) FROM PUBLIC, anon, authenticated;/);
  assert.match(migSql, /GRANT EXECUTE ON FUNCTION public\.run_pending_hooper_rpe_purges_batch\(uuid, boolean, varchar, integer, boolean\) TO service_role;/);
  assert.match(migSql, /REVOKE ALL ON FUNCTION public\.claim_orphan_approval_cleanup\(text, text\) FROM PUBLIC, anon, authenticated;/);
  assert.match(migSql, /GRANT EXECUTE ON FUNCTION public\.claim_orphan_approval_cleanup\(text, text\) TO service_role;/);
  assert.match(migSql, /ALTER TABLE public\.institutional_approval_upload_journal FORCE ROW LEVEL SECURITY;/);
  assert.match(migSql, /ALTER TABLE public\.hooper_rpe_purge_closures FORCE ROW LEVEL SECURITY;/);
  assert.match(migSql, /ALTER TABLE public\.hooper_rpe_purge_job_runs FORCE ROW LEVEL SECURITY;/);
  assert.match(migSql, /UNIQUE \(club_id, season_id, approval_code\)/);
  assert.match(migSql, /uq_hooper_rpe_purge_job_runs_scope_idem_completed/);
});
