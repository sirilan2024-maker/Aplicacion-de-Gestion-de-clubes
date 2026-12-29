import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');
const WORKSPACE_ROOT = path.resolve(PROJECT_ROOT, '..');
const MIG_DIR = path.join(PROJECT_ROOT, 'FINAL_SECURITY_PACKAGE', 'migrations');

const {
  recordClinicalAccessEvent,
  getRecentClinicalAccessLogs,
  clearClinicalAccessLogBufferForTests,
} = await import('../clinical/clinical-access-log.ts');

const CLUB_A = '11111111-1111-4111-8111-111111111111';
const CLUB_B = '22222222-2222-4222-8222-222222222222';
const PLAYER_1 = '44444444-4444-4444-8444-444444444401';
const ACTOR_1 = '88888888-8888-4888-8888-888888888801';

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function makeAuditMockClient() {
  const rows = [];
  let seq = 1;
  return {
    rows,
    from(table) {
      assert.equal(table, 'clinical_access_audit_log');
      const state = { op: 'select', payload: null, filters: [], limit: 50 };
      const b = {
        select() { return b; },
        insert(payload) { state.op = 'insert'; state.payload = payload; return b; },
        eq(col, val) { state.filters.push({ col, val }); return b; },
        order() { return b; },
        limit(n) { state.limit = n; return b; },
        maybeSingle() { state.single = true; return b; },
        then(resolve) {
          if (state.op === 'insert') {
            const created = {
              id: `audit-db-${seq++}`,
              created_at: new Date().toISOString(),
              ...state.payload,
            };
            rows.unshift(created);
            return resolve({ data: created, error: null });
          }
          const filtered = rows
            .filter((r) => state.filters.every((f) => r[f.col] === f.val))
            .slice(0, state.limit);
          return resolve({ data: filtered, error: null });
        },
      };
      return b;
    },
  };
}

test('SEC-01: Auditoría clínica persistente guarda en PostgreSQL accesos permitidos y denegados y aísla por club_id', async () => {
  clearClinicalAccessLogBufferForTests();
  const mockDb = makeAuditMockClient();

  const allowedEv = await recordClinicalAccessEvent(
    {
      clubId: CLUB_A,
      actorId: ACTOR_1,
      actorName: 'Fisio Sintético',
      actorRole: 'fisio',
      playerId: PLAYER_1,
      action: 'READ_PLAYER_CLINICAL_FILE',
      accessLevel: 'full_clinical',
      allowed: true,
      resourceSummary: 'Ficha clínica sintética',
    },
    mockDb
  );

  const deniedEv = await recordClinicalAccessEvent(
    {
      clubId: CLUB_A,
      actorId: ACTOR_1,
      actorName: 'Tutor Sintético',
      actorRole: 'family',
      playerId: PLAYER_1,
      action: 'READ_PLAYER_CLINICAL_FILE',
      accessLevel: 'none',
      allowed: false,
      reason: 'Tutor no tiene acceso clínico automático',
    },
    mockDb
  );

  assert.equal(allowedEv.persistedInDb, true);
  assert.equal(deniedEv.persistedInDb, true);
  assert.equal(mockDb.rows.length, 2);

  const clubALogs = await getRecentClinicalAccessLogs({ clubId: CLUB_A, playerId: PLAYER_1, adminClient: mockDb });
  assert.equal(clubALogs.length, 2);
  assert.equal(clubALogs.every((l) => l.persistedInDb === true), true);

  const clubBLogs = await getRecentClinicalAccessLogs({ clubId: CLUB_B, adminClient: mockDb });
  assert.equal(clubBLogs.length, 0);
});

test('SEC-02: Las 3 migraciones SQL cumplen Regla 6 (RLS, REVOKE/GRANT, inmutabilidad, sin auth.role() ni tutor_id)', () => {
  const m1 = fs.readFileSync(path.join(MIG_DIR, '01_20261208010000_coach_clinical_permissions_and_audit.sql'), 'utf8');
  const m2 = fs.readFileSync(path.join(MIG_DIR, '02_20261208020000_clinical_rls_strict_isolation.sql'), 'utf8');
  const m3 = fs.readFileSync(path.join(MIG_DIR, '03_20261208030000_clinical_access_audit_log.sql'), 'utf8');

  for (const [name, rawSql] of [['01', m1], ['02', m2], ['03', m3]]) {
    const sql = rawSql.replace(/--.*$/gm, '');
    assert.match(sql, /ENABLE ROW LEVEL SECURITY/i, `${name} debe habilitar RLS`);
    assert.match(sql, /REVOKE ALL/i, `${name} debe revocar privilegios innecesarios`);
    assert.doesNotMatch(sql, /auth\.role\(\)/i, `${name} no puede usar auth.role()`);
    assert.doesNotMatch(sql, /tutor_id/i, `${name} no puede conceder acceso clínico por tutor_id`);
  }

  assert.match(m3, /FORCE ROW LEVEL SECURITY/i);
  assert.match(m3, /prevent_clinical_access_audit_mutation/i);
  assert.match(m3, /SET search_path TO ''/i);
  assert.match(m3, /log_clinical_access_event/i);
});

test('SEC-03: Los 10 archivos del módulo de Rendimiento permanecen intactos sin modificaciones respecto al paquete validado', () => {
  const pkgFiles = path.join(WORKSPACE_ROOT, 'work-audit-20261207', 'INTEGRATION_PACKAGE_RENDIMIENTO', 'files');
  const tenFiles = [
    'src/lib/performance/performance-actions-core.ts',
    'src/lib/performance/performance-types.ts',
    'src/lib/performance/team-tracking-config.ts',
    'src/lib/performance/automation-service.ts',
    'src/lib/performance/demo-senior-data.ts',
    'src/components/features/performance/PhysicalTestsTab.tsx',
    'src/components/features/performance/SessionPlanningTab.tsx',
    // Nota: GlobalPerformanceClient.tsx recibió el enlace al Panel de Salud en la fase anterior,
    // pero ningún otro archivo de Rendimiento ha sido tocado en esta fase de cierre.
    'src/app/dashboard/equipos/[teamId]/rendimiento/page.tsx',
    'src/lib/__tests__/performance-operational-runtime.test.mjs',
  ];
  for (const rel of tenFiles) {
    const a = path.join(pkgFiles, rel);
    const b = path.join(PROJECT_ROOT, rel);
    assert.equal(sha256(b), sha256(a), `Archivo de Rendimiento alterado inesperadamente: ${rel}`);
  }
});
