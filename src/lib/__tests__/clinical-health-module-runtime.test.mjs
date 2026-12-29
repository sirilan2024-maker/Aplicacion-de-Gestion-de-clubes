import test from 'node:test';
import assert from 'node:assert/strict';
import module from 'node:module';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(__dirname, '..', '..');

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
          // siguiente
        }
      }
    }
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !path.extname(specifier) &&
      context.parentURL?.startsWith('file:')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const targetBase = path.resolve(parentDir, specifier);
      for (const candidate of [`${targetBase}.ts`, `${targetBase}.tsx`, path.join(targetBase, 'index.ts')]) {
        try {
          return nextResolve(pathToFileURL(candidate).href, context);
        } catch {
          // siguiente
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  getClubHealthOverviewCore,
  getPlayerClinicalFileCore,
  recordDiscomfortIncidentCore,
  recordClinicalReviewCore,
  recordRtsMilestoneCore,
  recordPlayerValuationCore,
} = await import('../clinical/health-module-core.ts');

const {
  verifyPlayerHealthCollectionConsent,
  CLINICAL_HEALTH_CONSENT_PURPOSE,
  HOOPER_RPE_CONSENT_PURPOSE,
} = await import('../performance/health-consent-guard.ts');
const {
  saveClubTeamHealthCollectionConfig,
  isGlobalHealthCollectionEmergencyStopped,
} = await import('../performance/team-health-config.ts');
const {
  evaluateServerHealthAgeEligibility,
  checkHealthDataCollectionAllowed,
} = await import('../health-guard.ts');
const {
  getGlobalPerformanceOverviewCore,
  saveAdvancedSessionPlanningCore,
  updatePlayerSessionMinutesCore,
  recordPlayerPhysicalTestCore,
} = await import('../performance/performance-actions-core.ts');
const { clearClinicalAccessLogBufferForTests } = await import('../clinical/clinical-access-log.ts');

// Datos 100% sintéticos
const CLUB_A = '11111111-1111-4111-8111-111111111111';
const CLUB_B = '22222222-2222-4222-8222-222222222222';
const ACTIVE_SEASON_ID = '663ed6ef-1dab-4350-9489-ed50f9e9ac15';
const CLOSED_SEASON_ID = '584f508a-fc1a-4339-b5b2-4296ffde2f4c';

const TEAM_A1 = '33333333-3333-4333-8333-333333333301';
const TEAM_A2 = '33333333-3333-4333-8333-333333333302';
const TEAM_OLD = '33333333-3333-4333-8333-333333333303';

const PLAYER_MINOR = '44444444-4444-4444-8444-444444444401';
const PLAYER_ADULT = '44444444-4444-4444-8444-444444444402';
const INJURY_1 = '55555555-5555-4555-8555-555555555501';
const EVENT_1 = '66666666-6666-4666-8666-666666666601';
const PARTIDO_1 = '77777777-7777-4777-8777-777777777701';

const USER_FISIO = '88888888-8888-4888-8888-888888888801';
const USER_ADMIN = '88888888-8888-4888-8888-888888888802';
const USER_COACH_A1 = '88888888-8888-4888-8888-888888888803';
const USER_COACH_CLUB_B = '88888888-8888-4888-8888-888888888804';
const USER_TUTOR_LINKED = '88888888-8888-4888-8888-888888888805';

function makeAuth(userId, clubId, role) {
  return async () => ({
    context: {
      user: { id: userId, email: `${role}@synthetic.test` },
      profile: {
        id: userId,
        club_id: clubId,
        role,
        rol: role,
        roles: [role],
        full_name: `Usuario Sintético (${role})`,
      },
    },
  });
}

function makeMockSupabase(seed) {
  const db = structuredClone(seed);
  const writes = [];
  let seq = 1;

  function applyFilters(rows, filters) {
    return rows.filter((row) => {
      for (const f of filters) {
        const val = f.col.includes('.')
          ? f.col.split('.').reduce((acc, k) => (acc ? acc[k] : undefined), row)
          : row[f.col];
        if (f.op === 'eq' && val !== f.val) return false;
        if (f.op === 'neq' && val === f.val) return false;
        if (f.op === 'in' && !f.val.includes(val)) return false;
        if (f.op === 'is' && val !== f.val) return false;
      }
      return true;
    });
  }

  return {
    db,
    writes,
    client: {
      from(table) {
        const st = { table, op: 'select', payload: null, filters: [], orderCol: null, orderAsc: true, limitVal: null, single: null };
        const b = {
          select() { return b; },
          insert(payload) { st.op = 'insert'; st.payload = Array.isArray(payload) ? payload : [payload]; writes.push({ table, op: 'insert' }); return b; },
          update(payload) { st.op = 'update'; st.payload = payload; writes.push({ table, op: 'update' }); return b; },
          eq(col, val) { st.filters.push({ op: 'eq', col, val }); return b; },
          neq(col, val) { st.filters.push({ op: 'neq', col, val }); return b; },
          in(col, val) { st.filters.push({ op: 'in', col, val }); return b; },
          is(col, val) { st.filters.push({ op: 'is', col, val }); return b; },
          or() { return b; },
          order(col, opts) { st.orderCol = col; st.orderAsc = opts?.ascending !== false; return b; },
          limit(n) { st.limitVal = n; return b; },
          single() { st.single = 'single'; return b; },
          maybeSingle() { st.single = 'maybeSingle'; return b; },
          then(resolve) {
            const rows = db[table] || [];
            if (st.op === 'insert') {
              const inserted = st.payload.map((item) => {
                const row = {
                  id: item.id || `99999999-9999-4999-8999-${String(seq++).padStart(12, '0')}`,
                  created_at: item.created_at || new Date().toISOString(),
                  ...item,
                };
                if (!db[table]) db[table] = [];
                db[table].push(row);
                return row;
              });
              return resolve({ data: st.single ? inserted[0] ?? null : inserted, error: null });
            }
            if (st.op === 'update') {
              const matched = applyFilters(rows, st.filters);
              for (const r of matched) Object.assign(r, st.payload);
              return resolve({ data: st.single ? matched[0] ?? null : matched, error: null });
            }
            let out = applyFilters(rows, st.filters);
            if (st.orderCol) {
              out = [...out].sort((a, bRow) => {
                const av = String(a[st.orderCol] ?? '');
                const bv = String(bRow[st.orderCol] ?? '');
                return st.orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
              });
            }
            if (typeof st.limitVal === 'number') out = out.slice(0, st.limitVal);
            return resolve({ data: st.single ? out[0] ?? null : out, error: null });
          },
        };
        return b;
      },
    },
  };
}

function createSyntheticSeed(opts = { grantCoachPermissionForMinor: false }) {
  return {
    teams: [
      { id: TEAM_A1, club_id: CLUB_A, name: 'CADETE A SINTÉTICO', category: 'Cadete', season_id: ACTIVE_SEASON_ID, coach_id: USER_COACH_A1 },
      { id: TEAM_A2, club_id: CLUB_A, name: 'SENIOR SINTÉTICO', category: 'Senior', season_id: ACTIVE_SEASON_ID, coach_id: null },
      { id: TEAM_OLD, club_id: CLUB_A, name: 'ARCHIVO 25/26', category: 'Senior', season_id: CLOSED_SEASON_ID, coach_id: null },
    ],
    team_coaches: [{ team_id: TEAM_A1, profile_id: USER_COACH_A1 }],
    players: [
      {
        id: PLAYER_MINOR,
        club_id: CLUB_A,
        team_id: TEAM_A1,
        first_name: 'Jugador',
        last_name: 'Menor Sintético',
        dorsal: 10,
        posicion_principal: 'Centrocampista',
        birth_date: '2012-05-15',
        tutor_id: USER_TUTOR_LINKED,
        status: 'active',
      },
      {
        id: PLAYER_ADULT,
        club_id: CLUB_A,
        team_id: TEAM_A1,
        first_name: 'Jugador',
        last_name: 'Senior Sintético',
        dorsal: 4,
        posicion_principal: 'Defensa',
        birth_date: '2002-02-10',
        tutor_id: null,
        status: 'active',
      },
    ],
    player_season_history: [
      {
        player_id: PLAYER_MINOR,
        team_id: TEAM_A1,
        club_id: CLUB_A,
        season_id: ACTIVE_SEASON_ID,
        status: 'active',
        players: {
          id: PLAYER_MINOR,
          club_id: CLUB_A,
          first_name: 'Jugador',
          last_name: 'Menor Sintético',
          dorsal: 10,
          posicion_principal: 'Centrocampista',
          birth_date: '2012-05-15',
          team_id: TEAM_A1,
        },
      },
      {
        player_id: PLAYER_ADULT,
        team_id: TEAM_A1,
        club_id: CLUB_A,
        season_id: ACTIVE_SEASON_ID,
        status: 'active',
        players: {
          id: PLAYER_ADULT,
          club_id: CLUB_A,
          first_name: 'Jugador',
          last_name: 'Senior Sintético',
          dorsal: 4,
          posicion_principal: 'Defensa',
          birth_date: '2002-02-10',
          team_id: TEAM_A1,
        },
      },
    ],
    team_events: [
      { id: EVENT_1, team_id: TEAM_A1, season_id: ACTIVE_SEASON_ID, event_type: 'Entrenamiento' },
    ],
    attendance: [
      { event_id: EVENT_1, player_id: PLAYER_MINOR, status: 'present' },
      { event_id: EVENT_1, player_id: PLAYER_ADULT, status: 'present' },
    ],
    player_training_metrics: [
      { event_id: EVENT_1, player_id: PLAYER_MINOR, value_number: 60, club_metrics: { name: 'Minutos de Sesión' } },
      { event_id: EVENT_1, player_id: PLAYER_ADULT, value_number: 90, club_metrics: { name: 'Minutos de Sesión' } },
    ],
    convocatorias: [
      {
        player_id: PLAYER_ADULT,
        minutos_jugados: 90,
        titular: true,
        estado_asistencia: 'Confirmado',
        goles: 1,
        asistencias: 0,
        partido: { id: PARTIDO_1, club_id: CLUB_A, equipo_id: TEAM_A1, estado: 'Finalizado' },
      },
    ],
    player_injuries: [
      {
        id: INJURY_1,
        club_id: CLUB_A,
        player_id: PLAYER_MINOR,
        injury_date: '2026-12-01',
        injury_type: 'Sobrecarga isquiotibial sintética',
        body_region: 'Muslo posterior',
        body_structure: 'Bíceps femoral',
        laterality: 'derecha',
        severity: 'Moderada',
        status: 'activa',
        rts_phase: 'Return to Play progresivo',
        expected_return_date: '2026-12-15',
        actual_return_date: null,
        notes: 'Evolución favorable en readaptación sintética.',
      },
    ],
    injury_status_history: [
      {
        id: 'ish-1',
        injury_id: INJURY_1,
        previous_status: 'activa',
        new_status: 'activa',
        notes: 'Paso a carrera continua en campo.',
        created_at: '2026-12-06T10:00:00.000Z',
      },
    ],
    player_session_discomfort_incidents: [
      {
        id: 'disc-1',
        club_id: CLUB_A,
        player_id: PLAYER_ADULT,
        body_zone: 'Gemelo izquierdo',
        intensity: 4,
        timing: 'Post-entrenamiento',
        description: 'Tirantez leve sintética',
        created_at: '2026-12-07T19:00:00.000Z',
      },
    ],
    injury_examinations: [
      {
        id: 'ex-1',
        player_id: PLAYER_MINOR,
        injury_id: INJURY_1,
        examination_date: '2026-12-07',
        findings: 'Sin dolor a la palpación',
        clinical_notes: 'Apto para progresión de carrera.',
        created_at: '2026-12-07T18:00:00.000Z',
      },
    ],
    injury_functional_assessments: [
      {
        id: 'fa-1',
        player_id: PLAYER_MINOR,
        injury_id: INJURY_1,
        assessment_date: '2026-12-07',
        test_name: 'Simetría fuerza isquiotibial',
        score: 92,
        notes: 'Dentro de rango objetivo.',
        created_at: '2026-12-07T18:30:00.000Z',
      },
    ],
    injury_medical_tests: [],
    player_measurements: [],
    injury_rts_milestones: [
      {
        id: 'rts-1',
        injury_id: INJURY_1,
        phase: 'Fase 2 - Campo',
        title: 'Carrera lineal al 80%',
        is_completed: true,
        completed_at: '2026-12-06T12:00:00.000Z',
        notes: 'Completado sin molestias.',
      },
    ],
    injury_rehabilitation_sessions: [
      {
        id: 'reh-1',
        injury_id: INJURY_1,
        session_date: '2026-12-07',
        focus: 'Excéntrico + carrera lineal',
        pain_level: 1,
        notes: 'Buena tolerancia.',
      },
    ],
    injury_treatments: [
      {
        id: 'tr-1',
        injury_id: INJURY_1,
        treatment_date: '2026-12-07',
        treatment_type: 'Terapia manual descarga',
        notes: 'Sesión completada.',
        created_at: '2026-12-07T17:30:00.000Z',
      },
    ],
    club_coach_clinical_access_permissions: opts.grantCoachPermissionForMinor
      ? [
          {
            id: 'perm-1',
            club_id: CLUB_A,
            season_id: ACTIVE_SEASON_ID,
            player_id: PLAYER_MINOR,
            coach_profile_id: USER_COACH_A1,
            granted_by: USER_ADMIN,
            granted_at: '2026-12-05T10:00:00.000Z',
            status: 'active',
            revoked_by: null,
            revoked_at: null,
            scope_purpose: 'Coordinación readaptación en campo',
          },
        ]
      : [],
    club_coach_clinical_access_audit: [],
  };
}

test.beforeEach(() => {
  process.env.HEALTH_DATA_EMERGENCY_STOP = 'true';
  process.env.ENABLE_HEALTH_DATA_COLLECTION = 'false';
  clearClinicalAccessLogBufferForTests();
});

test.afterEach(() => {
  process.env.HEALTH_DATA_EMERGENCY_STOP = 'true';
  process.env.ENABLE_HEALTH_DATA_COLLECTION = 'false';
});

test('CLIN-01: Panel de Salud del club para personal clínico (fisio) muestra lesiones, RTS, molestias, integración con Rendimiento y registra trazabilidad', async () => {
  const mock = makeMockSupabase(createSyntheticSeed());
  const res = await getClubHealthOverviewCore(undefined, {
    getAuthenticatedContext: makeAuth(USER_FISIO, CLUB_A, 'fisio'),
    createAdminClient: () => mock.client,
  });

  assert.equal(res.success, true);
  assert.equal(res.viewerAccessLevel, 'full_clinical');
  assert.equal(res.healthCollectionLocked, true);
  assert.equal(res.canWriteClinical, false);
  // Excluye 25/26
  assert.equal(res.teams.some((t) => t.id === TEAM_OLD), false);
  assert.equal(res.kpis.activeInjuriesCount, 1);
  assert.equal(res.kpis.minorsCount, 1);

  const minorRow = res.players.find((p) => p.playerId === PLAYER_MINOR);
  assert.ok(minorRow);
  assert.equal(minorRow.accessLevel, 'full_clinical');
  assert.equal(minorRow.availabilityStatus, 'precaucion');
  assert.equal(minorRow.activeInjurySummary?.injuryType, 'Sobrecarga isquiotibial sintética');
  assert.equal(minorRow.trainingMinutes, 60);
  assert.equal(minorRow.trainingAttendancePct, 100);
  assert.ok(res.recentAccessLogs.length >= 1);
});

test('CLIN-02: Entrenador sin permiso clínico ve solo su equipo asignado, semáforo operativo sin diagnósticos y queda bloqueado en otros equipos', async () => {
  const mock = makeMockSupabase(createSyntheticSeed());
  const deps = {
    getAuthenticatedContext: makeAuth(USER_COACH_A1, CLUB_A, 'coach'),
    createAdminClient: () => mock.client,
  };

  const res = await getClubHealthOverviewCore(undefined, deps);
  assert.equal(res.success, true);
  assert.equal(res.viewerAccessLevel, 'operational_only');
  assert.deepEqual(res.teams.map((t) => t.id), [TEAM_A1]);

  const minorRow = res.players.find((p) => p.playerId === PLAYER_MINOR);
  assert.equal(minorRow?.accessLevel, 'operational_only');
  assert.equal(minorRow?.availabilityStatus, 'precaucion');
  assert.equal(minorRow?.activeInjurySummary, null);
  assert.equal(minorRow?.latestDiscomfortSummary, null);

  // Acceso cruzado a otro equipo del club (TEAM_A2) -> DENEGADO
  const otherTeamRes = await getClubHealthOverviewCore({ teamId: TEAM_A2 }, deps);
  assert.equal(otherTeamRes.success, false);
  assert.equal(otherTeamRes.statusCode, 403);
});

test('CLIN-03: Entrenador CON permiso expreso individual ve datos clínicos SOLO de ese jugador y semáforo operativo del resto', async () => {
  const mock = makeMockSupabase(createSyntheticSeed({ grantCoachPermissionForMinor: true }));
  const res = await getClubHealthOverviewCore(undefined, {
    getAuthenticatedContext: makeAuth(USER_COACH_A1, CLUB_A, 'coach'),
    createAdminClient: () => mock.client,
  });

  assert.equal(res.success, true);
  const minorRow = res.players.find((p) => p.playerId === PLAYER_MINOR);
  const adultRow = res.players.find((p) => p.playerId === PLAYER_ADULT);
  assert.equal(minorRow?.accessLevel, 'full_clinical');
  assert.ok(minorRow?.activeInjurySummary);
  assert.equal(adultRow?.accessLevel, 'operational_only');
  assert.equal(adultRow?.latestDiscomfortSummary, null);
});

test('CLIN-04: Administrador general sin rol clínico solo ve semáforo operativo y auditoría de permisos (sin diagnósticos individuales)', async () => {
  const mock = makeMockSupabase(createSyntheticSeed());
  const res = await getClubHealthOverviewCore(undefined, {
    getAuthenticatedContext: makeAuth(USER_ADMIN, CLUB_A, 'admin'),
    createAdminClient: () => mock.client,
  });

  assert.equal(res.success, true);
  assert.equal(res.viewerAccessLevel, 'operational_only');
  assert.equal(res.players.every((p) => p.activeInjurySummary === null && p.latestDiscomfortSummary === null), true);
});

test('CLIN-05: Tutor vinculado por players.tutor_id, usuario cross-club y no autenticado NO obtienen acceso clínico', async () => {
  const mock = makeMockSupabase(createSyntheticSeed());

  const tutorPanel = await getClubHealthOverviewCore(undefined, {
    getAuthenticatedContext: makeAuth(USER_TUTOR_LINKED, CLUB_A, 'family'),
    createAdminClient: () => mock.client,
  });
  assert.equal(tutorPanel.success, false);
  assert.equal(tutorPanel.statusCode, 403);

  const tutorFile = await getPlayerClinicalFileCore(PLAYER_MINOR, {
    getAuthenticatedContext: makeAuth(USER_TUTOR_LINKED, CLUB_A, 'family'),
    createAdminClient: () => mock.client,
  });
  assert.equal(tutorFile.success, false);
  assert.equal(tutorFile.statusCode, 403);

  const crossClubFile = await getPlayerClinicalFileCore(PLAYER_MINOR, {
    getAuthenticatedContext: makeAuth(USER_COACH_CLUB_B, CLUB_B, 'fisio'),
    createAdminClient: () => mock.client,
  });
  assert.equal(crossClubFile.success, false);
  assert.equal(crossClubFile.statusCode, 403);

  const unauthFile = await getPlayerClinicalFileCore(PLAYER_MINOR, {
    getAuthenticatedContext: async () => ({ context: null, error: 'No autenticado' }),
    createAdminClient: () => mock.client,
  });
  assert.equal(unauthFile.success, false);
  assert.equal(unauthFile.statusCode, 401);
});

test('CLIN-06: Ficha individual entrega historial completo a fisio y SOLO semáforo + rendimiento a coach sin permiso', async () => {
  const mock = makeMockSupabase(createSyntheticSeed());

  const fisioFile = await getPlayerClinicalFileCore(PLAYER_MINOR, {
    getAuthenticatedContext: makeAuth(USER_FISIO, CLUB_A, 'fisio'),
    createAdminClient: () => mock.client,
  });
  assert.equal(fisioFile.success, true);
  assert.equal(fisioFile.accessLevel, 'full_clinical');
  assert.equal(fisioFile.player?.isMinor, true);
  assert.equal(fisioFile.player?.tutorAutoClinicalAccessBlocked, true);
  assert.equal(fisioFile.injuries.length, 1);
  assert.equal(fisioFile.rtsTracking.milestones.length, 1);
  assert.equal(fisioFile.rtsTracking.rehabSessions.length, 1);
  assert.equal(fisioFile.valuations.length, 1);
  assert.equal(fisioFile.professionalReviews.length, 2);
  assert.equal(fisioFile.performanceSummary?.trainingMinutes, 60);
  assert.ok(fisioFile.accessLogs.length >= 1);

  const coachFile = await getPlayerClinicalFileCore(PLAYER_MINOR, {
    getAuthenticatedContext: makeAuth(USER_COACH_A1, CLUB_A, 'coach'),
    createAdminClient: () => mock.client,
  });
  assert.equal(coachFile.success, true);
  assert.equal(coachFile.accessLevel, 'operational_only');
  assert.equal(coachFile.availability?.status, 'precaucion');
  assert.equal(coachFile.performanceSummary?.trainingMinutes, 60);
  assert.deepEqual(coachFile.injuries, []);
  assert.deepEqual(coachFile.discomfortIncidents, []);
  assert.deepEqual(coachFile.valuations, []);
  assert.deepEqual(coachFile.professionalReviews, []);
});

test('CLIN-07: Con banderas clínicas desactivadas, TODAS las escrituras clínicas fallan cerradas con 0 escrituras en BD', async () => {
  const mock = makeMockSupabase(createSyntheticSeed());
  const deps = {
    getAuthenticatedContext: makeAuth(USER_FISIO, CLUB_A, 'fisio'),
    createAdminClient: () => mock.client,
  };

  const r1 = await recordDiscomfortIncidentCore(
    { playerId: PLAYER_MINOR, bodyZone: 'Cuádriceps', intensity: 5, timing: 'Sesión' },
    deps
  );
  const r2 = await recordClinicalReviewCore(
    { playerId: PLAYER_MINOR, injuryId: INJURY_1, examinationDate: '2026-12-08', findings: 'Revisión sintética' },
    deps
  );
  const r3 = await recordRtsMilestoneCore(
    { playerId: PLAYER_MINOR, injuryId: INJURY_1, phase: 'RTP', title: 'Entreno completo', completed: true },
    deps
  );
  const r4 = await recordPlayerValuationCore(
    { playerId: PLAYER_MINOR, injuryId: INJURY_1, assessmentDate: '2026-12-08', testName: 'Test funcional', score: 95 },
    deps
  );

  assert.equal(r1.success, false);
  assert.equal(r2.success, false);
  assert.equal(r3.success, false);
  assert.equal(r4.success, false);
  assert.equal(mock.writes.length, 0);
});

test('CLIN-08: En simulación controlada con banderas habilitadas y autorización RGPD v2 vigente, fisio registra actuaciones clínicas y coach/admin sin rol clínico siguen bloqueados', async () => {
  process.env.HEALTH_DATA_EMERGENCY_STOP = 'false';
  process.env.ENABLE_HEALTH_DATA_COLLECTION = 'true';
  delete process.env.LOCAL_SYNTHETIC_CLINICAL_SANDBOX;

  const DOC_CLIN_ID = 'd1111111-1111-4111-8111-111111111101';
  const ACC_MINOR_ID = 'a2222222-2222-4222-8222-222222222201';
  const seed = createSyntheticSeed();
  seed.rgpd_legal_documents = [
    {
      id: DOC_CLIN_ID,
      club_id: CLUB_A,
      season_id: ACTIVE_SEASON_ID,
      version_code: 'MOCK-TEST-V1',
      purpose: CLINICAL_HEALTH_CONSENT_PURPOSE,
      text_sha256: 'a'.repeat(64),
      special_condition_article_9: null,
      legal_validation_status: 'APROBADO_VIGENTE',
      is_active: true,
    },
  ];
  seed.rgpd_representation_accreditations = [
    {
      id: ACC_MINOR_ID,
      player_id: PLAYER_MINOR,
      club_id: CLUB_A,
      accreditation_status: 'ACREDITADA_PLENA',
      verified_at: '2026-10-01T10:00:00Z',
      revoked_at: null,
      verified_by_profile_id: USER_ADMIN,
    },
  ];
  seed.rgpd_consent_decisions = [
    {
      id: 'c3333333-3333-4333-8333-333333333301',
      player_id: PLAYER_MINOR,
      club_id: CLUB_A,
      season_id: ACTIVE_SEASON_ID,
      legal_document_id: DOC_CLIN_ID,
      purpose: CLINICAL_HEALTH_CONSENT_PURPOSE,
      decision_type: 'OTORGADO',
      subject_is_adult: false,
      signer_role: 'TUTOR_LEGAL',
      signer_profile_id: USER_TUTOR_LINKED,
      signer_name_snapshot: 'Tutor Acreditado Sintético',
      accreditation_id: ACC_MINOR_ID,
      decided_at: '2026-10-02T10:00:00Z',
      created_at: '2026-10-02T10:00:00Z',
    },
  ];

  const mock = makeMockSupabase(seed);
  const fisioDeps = {
    getAuthenticatedContext: makeAuth(USER_FISIO, CLUB_A, 'fisio'),
    createAdminClient: () => mock.client,
  };
  const coachDeps = {
    getAuthenticatedContext: makeAuth(USER_COACH_A1, CLUB_A, 'coach'),
    createAdminClient: () => mock.client,
  };

  const okDisc = await recordDiscomfortIncidentCore(
    { playerId: PLAYER_MINOR, bodyZone: 'Aductor', intensity: 3, timing: 'Pre-sesión' },
    fisioDeps
  );
  const okRev = await recordClinicalReviewCore(
    { playerId: PLAYER_MINOR, injuryId: INJURY_1, examinationDate: '2026-12-08', findings: 'Evolución positiva sintética' },
    fisioDeps
  );
  const okRts = await recordRtsMilestoneCore(
    { playerId: PLAYER_MINOR, injuryId: INJURY_1, phase: 'Return to Play', title: 'Alta deportiva progresiva', completed: true },
    fisioDeps
  );
  const okVal = await recordPlayerValuationCore(
    { playerId: PLAYER_MINOR, injuryId: INJURY_1, assessmentDate: '2026-12-08', testName: 'Hop test sintético', score: 96 },
    fisioDeps
  );

  assert.equal(okDisc.success, true);
  assert.equal(okRev.success, true);
  assert.equal(okRts.success, true);
  assert.equal(okVal.success, true);
  assert.equal(mock.db.player_injuries[0].rts_phase, 'Return to Play');

  // Coach no puede escribir datos clínicos ni con banderas activas
  const deniedCoachWrite = await recordDiscomfortIncidentCore(
    { playerId: PLAYER_MINOR, bodyZone: 'Aductor', intensity: 4, timing: 'Sesión' },
    coachDeps
  );
  assert.equal(deniedCoachWrite.success, false);
});

test('CLIN-09: RGPD v2 — Adulto con consentimiento vigente permite escritura clínica y mantiene separada la finalidad Hooper/RPE', async () => {
  process.env.HEALTH_DATA_EMERGENCY_STOP = 'false';
  process.env.ENABLE_HEALTH_DATA_COLLECTION = 'true';
  delete process.env.LOCAL_SYNTHETIC_CLINICAL_SANDBOX;

  const DOC_CLIN_ID = 'd1111111-1111-4111-8111-111111111109';
  const seed = createSyntheticSeed();
  seed.rgpd_legal_documents = [
    {
      id: DOC_CLIN_ID,
      club_id: CLUB_A,
      season_id: ACTIVE_SEASON_ID,
      version_code: 'MOCK-CLIN-V1',
      purpose: CLINICAL_HEALTH_CONSENT_PURPOSE,
      text_sha256: 'b'.repeat(64),
      special_condition_article_9: null,
      legal_validation_status: 'APROBADO_VIGENTE',
      is_active: true,
    },
  ];
  seed.rgpd_consent_decisions = [
    {
      id: 'c3333333-3333-4333-8333-333333333309',
      player_id: PLAYER_ADULT,
      club_id: CLUB_A,
      season_id: ACTIVE_SEASON_ID,
      legal_document_id: DOC_CLIN_ID,
      purpose: CLINICAL_HEALTH_CONSENT_PURPOSE,
      decision_type: 'OTORGADO',
      subject_is_adult: true,
      signer_role: 'TITULAR_ADULTO',
      signer_profile_id: PLAYER_ADULT,
      signer_name_snapshot: 'Jugador Senior Sintético',
      accreditation_id: null,
      decided_at: '2026-11-01T09:00:00Z',
      created_at: '2026-11-01T09:00:00Z',
    },
  ];

  const mock = makeMockSupabase(seed);
  const fisioDeps = {
    getAuthenticatedContext: makeAuth(USER_FISIO, CLUB_A, 'fisio'),
    createAdminClient: () => mock.client,
  };

  const res = await recordDiscomfortIncidentCore(
    { playerId: PLAYER_ADULT, bodyZone: 'Gemelo', intensity: 2, timing: 'post_session' },
    fisioDeps
  );
  assert.equal(res.success, true);

  // La autorización clínica NO desbloquea Hooper/RPE (finalidades separadas)
  const hooperCheck = await verifyPlayerHealthCollectionConsent({
    clubId: CLUB_A,
    playerId: PLAYER_ADULT,
    channel: 'hooper',
    purpose: HOOPER_RPE_CONSENT_PURPOSE,
    adminClient: mock.client,
  });
  assert.equal(hooperCheck.allowed, false);
  assert.equal(hooperCheck.code, 'CONSENT_NOT_FOUND');
});

test('CLIN-10: RGPD v2 — Menor con representación acreditada vigente permite escritura clínica y bloquea si acreditación está revocada', async () => {
  process.env.HEALTH_DATA_EMERGENCY_STOP = 'false';
  process.env.ENABLE_HEALTH_DATA_COLLECTION = 'true';
  delete process.env.LOCAL_SYNTHETIC_CLINICAL_SANDBOX;

  const DOC_CLIN_ID = 'd1111111-1111-4111-8111-111111111110';
  const ACC_ID = 'a2222222-2222-4222-8222-222222222210';
  const seed = createSyntheticSeed();
  seed.rgpd_legal_documents = [
    {
      id: DOC_CLIN_ID,
      club_id: CLUB_A,
      season_id: ACTIVE_SEASON_ID,
      version_code: 'MOCK-CLIN-V1',
      purpose: CLINICAL_HEALTH_CONSENT_PURPOSE,
      text_sha256: 'c'.repeat(64),
      special_condition_article_9: null,
      legal_validation_status: 'APROBADO_VIGENTE',
      is_active: true,
    },
  ];
  seed.rgpd_representation_accreditations = [
    {
      id: ACC_ID,
      player_id: PLAYER_MINOR,
      club_id: CLUB_A,
      accreditation_status: 'ACREDITADA_PLENA',
      verified_at: '2026-10-05T10:00:00Z',
      revoked_at: null,
      verified_by_profile_id: USER_ADMIN,
    },
  ];
  seed.rgpd_consent_decisions = [
    {
      id: 'c3333333-3333-4333-8333-333333333310',
      player_id: PLAYER_MINOR,
      club_id: CLUB_A,
      season_id: ACTIVE_SEASON_ID,
      legal_document_id: DOC_CLIN_ID,
      purpose: CLINICAL_HEALTH_CONSENT_PURPOSE,
      decision_type: 'OTORGADO',
      subject_is_adult: false,
      signer_role: 'TUTOR_LEGAL',
      signer_profile_id: USER_TUTOR_LINKED,
      signer_name_snapshot: 'Tutor Legal Acreditado',
      accreditation_id: ACC_ID,
      decided_at: '2026-10-06T10:00:00Z',
      created_at: '2026-10-06T10:00:00Z',
    },
  ];

  const mock = makeMockSupabase(seed);
  const fisioDeps = {
    getAuthenticatedContext: makeAuth(USER_FISIO, CLUB_A, 'fisio'),
    createAdminClient: () => mock.client,
  };

  const okRes = await recordDiscomfortIncidentCore(
    { playerId: PLAYER_MINOR, bodyZone: 'Tobillo', intensity: 3, timing: 'post_session' },
    fisioDeps
  );
  assert.equal(okRes.success, true);

  // Si la acreditación del tutor es revocada, la escritura clínica se bloquea fail-closed
  mock.db.rgpd_representation_accreditations[0].revoked_at = '2026-12-01T12:00:00Z';
  const blockedRes = await recordDiscomfortIncidentCore(
    { playerId: PLAYER_MINOR, bodyZone: 'Tobillo', intensity: 4, timing: 'post_session' },
    fisioDeps
  );
  assert.equal(blockedRes.success, false);
  assert.match(blockedRes.message, /representación legal/i);
});

test('CLIN-11: RGPD v2 — Consentimiento revocado bloquea escritura clínica con 0 escrituras y deja auditoría denegada', async () => {
  process.env.HEALTH_DATA_EMERGENCY_STOP = 'false';
  process.env.ENABLE_HEALTH_DATA_COLLECTION = 'true';
  delete process.env.LOCAL_SYNTHETIC_CLINICAL_SANDBOX;

  const DOC_CLIN_ID = 'd1111111-1111-4111-8111-111111111111';
  const seed = createSyntheticSeed();
  seed.rgpd_legal_documents = [
    {
      id: DOC_CLIN_ID,
      club_id: CLUB_A,
      season_id: ACTIVE_SEASON_ID,
      version_code: 'MOCK-CLIN-V1',
      purpose: CLINICAL_HEALTH_CONSENT_PURPOSE,
      text_sha256: 'd'.repeat(64),
      special_condition_article_9: null,
      legal_validation_status: 'APROBADO_VIGENTE',
      is_active: true,
    },
  ];
  seed.rgpd_consent_decisions = [
    {
      id: 'c3333333-3333-4333-8333-333333333311',
      player_id: PLAYER_ADULT,
      club_id: CLUB_A,
      season_id: ACTIVE_SEASON_ID,
      legal_document_id: DOC_CLIN_ID,
      purpose: CLINICAL_HEALTH_CONSENT_PURPOSE,
      decision_type: 'OTORGADO',
      subject_is_adult: true,
      signer_role: 'TITULAR_ADULTO',
      signer_profile_id: PLAYER_ADULT,
      signer_name_snapshot: 'Jugador Senior Sintético',
      accreditation_id: null,
      decided_at: '2026-10-01T10:00:00Z',
      created_at: '2026-10-01T10:00:00Z',
    },
    {
      id: 'c3333333-3333-4333-8333-333333333312',
      player_id: PLAYER_ADULT,
      club_id: CLUB_A,
      season_id: ACTIVE_SEASON_ID,
      legal_document_id: DOC_CLIN_ID,
      purpose: CLINICAL_HEALTH_CONSENT_PURPOSE,
      decision_type: 'REVOCADO',
      subject_is_adult: true,
      signer_role: 'TITULAR_ADULTO',
      signer_profile_id: PLAYER_ADULT,
      signer_name_snapshot: 'Jugador Senior Sintético',
      accreditation_id: null,
      decided_at: '2026-11-15T10:00:00Z',
      created_at: '2026-11-15T10:00:00Z',
    },
  ];

  const mock = makeMockSupabase(seed);
  const fisioDeps = {
    getAuthenticatedContext: makeAuth(USER_FISIO, CLUB_A, 'fisio'),
    createAdminClient: () => mock.client,
  };

  const res = await recordDiscomfortIncidentCore(
    { playerId: PLAYER_ADULT, bodyZone: 'Rodilla', intensity: 5, timing: 'post_session' },
    fisioDeps
  );
  assert.equal(res.success, false);
  assert.match(res.message, /revocada/i);
  assert.equal(
    mock.writes.filter((w) => w.table === 'player_session_discomfort_incidents').length,
    0
  );
  const deniedAudit = (mock.db.clinical_access_audit_log || []).find((a) => a.allowed === false);
  assert.ok(deniedAudit, 'Debe quedar rastro denegado en auditoría clínica');
});

test('CLIN-12: RGPD v2 — Ausencia de consentimiento o documento sin validación legal bloquea escritura clínica; bypass solo en sandbox local sintético', async () => {
  process.env.HEALTH_DATA_EMERGENCY_STOP = 'false';
  process.env.ENABLE_HEALTH_DATA_COLLECTION = 'true';
  delete process.env.LOCAL_SYNTHETIC_CLINICAL_SANDBOX;

  const seed = createSyntheticSeed();
  seed.rgpd_legal_documents = [];
  seed.rgpd_consent_decisions = [];

  const mock = makeMockSupabase(seed);
  const fisioDeps = {
    getAuthenticatedContext: makeAuth(USER_FISIO, CLUB_A, 'fisio'),
    createAdminClient: () => mock.client,
  };

  // Sin consentimiento -> bloqueado fail-closed
  const blocked = await recordDiscomfortIncidentCore(
    { playerId: PLAYER_ADULT, bodyZone: 'Isquio', intensity: 4, timing: 'post_session' },
    fisioDeps
  );
  assert.equal(blocked.success, false);
  assert.equal(
    mock.writes.filter((w) => w.table === 'player_session_discomfort_incidents').length,
    0
  );

  // Con sandbox local sintético + loopback + NODE_ENV != production -> bypass permitido SOLO en local
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevEnv = process.env.NODE_ENV;
  process.env.LOCAL_SYNTHETIC_CLINICAL_SANDBOX = 'true';
  process.env.NODE_ENV = 'development';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54421';

  const sandboxOk = await recordDiscomfortIncidentCore(
    { playerId: PLAYER_ADULT, bodyZone: 'Isquio', intensity: 4, timing: 'post_session' },
    fisioDeps
  );
  assert.equal(sandboxOk.success, true);

  // En NODE_ENV=production o URL remota -> bypass ignorado y sigue bloqueado
  process.env.NODE_ENV = 'production';
  const prodBlocked = await recordDiscomfortIncidentCore(
    { playerId: PLAYER_ADULT, bodyZone: 'Isquio', intensity: 4, timing: 'post_session' },
    fisioDeps
  );
  assert.equal(prodBlocked.success, false);

  delete process.env.LOCAL_SYNTHETIC_CLINICAL_SANDBOX;
  process.env.NODE_ENV = prevEnv;
  if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
});

test('CLIN-13: Modo 18+ (HEALTH_ADULTS_ONLY_MODE=true) — Adulto autorizado pasa; menor incluso con acreditación plena queda excluido de listados/KPIs y bloqueado en lectura, escritura clínica y Hooper/RPE', async () => {
  const prevAdultsOnly = process.env.HEALTH_ADULTS_ONLY_MODE;
  process.env.HEALTH_ADULTS_ONLY_MODE = 'true';
  process.env.HEALTH_DATA_EMERGENCY_STOP = 'false';
  process.env.ENABLE_HEALTH_DATA_COLLECTION = 'true';
  delete process.env.LOCAL_SYNTHETIC_CLINICAL_SANDBOX;

  try {
    const DOC_CLIN_ID = 'd1111111-1111-4111-8111-111111111113';
    const DOC_HOOPER_ID = 'd1111111-1111-4111-8111-111111111114';
    const ACC_MINOR_ID = 'a2222222-2222-4222-8222-222222222213';
    const seed = createSyntheticSeed();

    seed.rgpd_legal_documents = [
      {
        id: DOC_CLIN_ID,
        club_id: CLUB_A,
        season_id: ACTIVE_SEASON_ID,
        version_code: 'MOCK-CLIN-18P',
        purpose: CLINICAL_HEALTH_CONSENT_PURPOSE,
        text_sha256: 'e'.repeat(64),
        special_condition_article_9: null,
        legal_validation_status: 'APROBADO_VIGENTE',
        is_active: true,
      },
      {
        id: DOC_HOOPER_ID,
        club_id: CLUB_A,
        season_id: ACTIVE_SEASON_ID,
        version_code: 'MOCK-HOOPER-18P',
        purpose: HOOPER_RPE_CONSENT_PURPOSE,
        text_sha256: 'f'.repeat(64),
        special_condition_article_9: null,
        legal_validation_status: 'APROBADO_VIGENTE',
        is_active: true,
      },
    ];

    // Menor con acreditación plena vigente + consentimientos otorgados para ambas finalidades
    seed.rgpd_representation_accreditations = [
      {
        id: ACC_MINOR_ID,
        player_id: PLAYER_MINOR,
        club_id: CLUB_A,
        accreditation_status: 'ACREDITADA_PLENA',
        verified_at: '2026-10-01T10:00:00Z',
        revoked_at: null,
        verified_by_profile_id: USER_ADMIN,
      },
    ];
    seed.rgpd_consent_decisions = [
      {
        id: 'c3333333-3333-4333-8333-333333333313',
        player_id: PLAYER_ADULT,
        club_id: CLUB_A,
        season_id: ACTIVE_SEASON_ID,
        legal_document_id: DOC_CLIN_ID,
        purpose: CLINICAL_HEALTH_CONSENT_PURPOSE,
        decision_type: 'OTORGADO',
        subject_is_adult: true,
        signer_role: 'TITULAR_ADULTO',
        signer_profile_id: PLAYER_ADULT,
        signer_name_snapshot: 'Jugador Senior Sintético',
        accreditation_id: null,
        decided_at: '2026-10-05T10:00:00Z',
        created_at: '2026-10-05T10:00:00Z',
      },
      {
        id: 'c3333333-3333-4333-8333-333333333314',
        player_id: PLAYER_ADULT,
        club_id: CLUB_A,
        season_id: ACTIVE_SEASON_ID,
        legal_document_id: DOC_HOOPER_ID,
        purpose: HOOPER_RPE_CONSENT_PURPOSE,
        decision_type: 'OTORGADO',
        subject_is_adult: true,
        signer_role: 'TITULAR_ADULTO',
        signer_profile_id: PLAYER_ADULT,
        signer_name_snapshot: 'Jugador Senior Sintético',
        accreditation_id: null,
        decided_at: '2026-10-05T10:05:00Z',
        created_at: '2026-10-05T10:05:00Z',
      },
      {
        id: 'c3333333-3333-4333-8333-333333333315',
        player_id: PLAYER_MINOR,
        club_id: CLUB_A,
        season_id: ACTIVE_SEASON_ID,
        legal_document_id: DOC_CLIN_ID,
        purpose: CLINICAL_HEALTH_CONSENT_PURPOSE,
        decision_type: 'OTORGADO',
        subject_is_adult: false,
        signer_role: 'TUTOR_LEGAL',
        signer_profile_id: USER_TUTOR_LINKED,
        signer_name_snapshot: 'Tutor Acreditado Sintético',
        accreditation_id: ACC_MINOR_ID,
        decided_at: '2026-10-05T10:10:00Z',
        created_at: '2026-10-05T10:10:00Z',
      },
      {
        id: 'c3333333-3333-4333-8333-333333333316',
        player_id: PLAYER_MINOR,
        club_id: CLUB_A,
        season_id: ACTIVE_SEASON_ID,
        legal_document_id: DOC_HOOPER_ID,
        purpose: HOOPER_RPE_CONSENT_PURPOSE,
        decision_type: 'OTORGADO',
        subject_is_adult: false,
        signer_role: 'TUTOR_LEGAL',
        signer_profile_id: USER_TUTOR_LINKED,
        signer_name_snapshot: 'Tutor Acreditado Sintético',
        accreditation_id: ACC_MINOR_ID,
        decided_at: '2026-10-05T10:15:00Z',
        created_at: '2026-10-05T10:15:00Z',
      },
    ];

    const mock = makeMockSupabase(seed);
    const fisioDeps = {
      getAuthenticatedContext: makeAuth(USER_FISIO, CLUB_A, 'fisio'),
      createAdminClient: () => mock.client,
    };

    // 1. Overview agregado: excluye al menor de listados y de KPIs (no revela su lesión)
    const overview = await getClubHealthOverviewCore(undefined, fisioDeps);
    assert.equal(overview.success, true);
    assert.equal(overview.players.some((p) => p.playerId === PLAYER_MINOR), false);
    assert.equal(overview.kpis.activeInjuriesCount, 0);
    assert.equal(overview.kpis.minorsCount, 0);

    // 2. Ficha clínica del menor: bloqueada (success=false, accessLevel='none') + arrays vacíos + auditoría denegada
    const minorFile = await getPlayerClinicalFileCore(PLAYER_MINOR, fisioDeps);
    assert.equal(minorFile.success, false);
    assert.equal(minorFile.accessLevel, 'none');
    assert.equal(minorFile.injuries.length, 0);

    // 3. Escritura clínica sobre menor (incluso con acreditación plena): bloqueada, 0 escrituras
    const minorWrite = await recordDiscomfortIncidentCore(
      { playerId: PLAYER_MINOR, bodyZone: 'Rodilla', intensity: 4, timing: 'post_session' },
      fisioDeps
    );
    assert.equal(minorWrite.success, false);
    assert.equal(
      mock.writes.filter((w) => w.table === 'player_session_discomfort_incidents').length,
      0
    );

    // 4. Hooper/RPE sobre menor (incluso con acreditación plena): ADULTS_ONLY_MINORS_BLOCKED
    const minorHooper = await verifyPlayerHealthCollectionConsent({
      clubId: CLUB_A,
      playerId: PLAYER_MINOR,
      channel: 'hooper',
      purpose: HOOPER_RPE_CONSENT_PURPOSE,
      adminClient: mock.client,
    });
    assert.equal(minorHooper.allowed, false);
    assert.equal(minorHooper.code, 'ADULTS_ONLY_MINORS_BLOCKED');

    // 5. Adulto autorizado: lectura, escritura clínica y Hooper/RPE permitidos
    const adultFile = await getPlayerClinicalFileCore(PLAYER_ADULT, fisioDeps);
    assert.equal(adultFile.success, true);
    const adultWrite = await recordDiscomfortIncidentCore(
      { playerId: PLAYER_ADULT, bodyZone: 'Gemelo', intensity: 2, timing: 'post_session' },
      fisioDeps
    );
    assert.equal(adultWrite.success, true);
    const adultHooper = await verifyPlayerHealthCollectionConsent({
      clubId: CLUB_A,
      playerId: PLAYER_ADULT,
      channel: 'hooper',
      purpose: HOOPER_RPE_CONSENT_PURPOSE,
      adminClient: mock.client,
    });
    assert.equal(adultHooper.allowed, true);
    assert.equal(adultHooper.code, 'ALLOWED');
  } finally {
    if (prevAdultsOnly === undefined) delete process.env.HEALTH_ADULTS_ONLY_MODE;
    else process.env.HEALTH_ADULTS_ONLY_MODE = prevAdultsOnly;
  }
});

test('CLIN-14: Fechas de nacimiento ausentes o inválidas bloquean fail-closed en lectura, escritura clínica, KPIs y Hooper/RPE', async () => {
  const prevAdultsOnly = process.env.HEALTH_ADULTS_ONLY_MODE;
  process.env.HEALTH_ADULTS_ONLY_MODE = 'true';
  process.env.HEALTH_DATA_EMERGENCY_STOP = 'false';
  process.env.ENABLE_HEALTH_DATA_COLLECTION = 'true';
  delete process.env.LOCAL_SYNTHETIC_CLINICAL_SANDBOX;

  try {
    assert.equal(evaluateServerHealthAgeEligibility(null).code, 'BIRTH_DATE_UNVERIFIED');
    assert.equal(evaluateServerHealthAgeEligibility('2099-05-01').code, 'BIRTH_DATE_UNVERIFIED');
    assert.equal(evaluateServerHealthAgeEligibility('no-es-fecha').code, 'BIRTH_DATE_UNVERIFIED');

    const PLAYER_NO_DOB = '44444444-4444-4444-8444-444444444499';
    const seed = createSyntheticSeed();
    seed.players.push({
      id: PLAYER_NO_DOB,
      club_id: CLUB_A,
      team_id: TEAM_A2,
      first_name: 'Sin',
      last_name: 'FechaNac',
      dorsal: 99,
      birth_date: null,
      tutor_id: null,
      status: 'active',
    });
    seed.player_injuries.push({
      id: '55555555-5555-4555-8555-555555555599',
      club_id: CLUB_A,
      player_id: PLAYER_NO_DOB,
      season_id: ACTIVE_SEASON_ID,
      injury_date: '2026-12-01',
      injury_type: 'Lesión sintética sin DOB',
      body_zone: 'Gemelo',
      severity: 'Leve',
      status: 'active',
      diagnosis: 'Diagnóstico sintético',
      treatment_plan: 'Plan sintético',
      rts_phase: 'Rehab',
    });

    const mock = makeMockSupabase(seed);
    const fisioDeps = {
      getAuthenticatedContext: makeAuth(USER_FISIO, CLUB_A, 'fisio'),
      createAdminClient: () => mock.client,
    };

    // Excluido de overview y KPIs
    const overview = await getClubHealthOverviewCore(undefined, fisioDeps);
    assert.equal(overview.success, true);
    assert.equal(overview.players.some((p) => p.playerId === PLAYER_NO_DOB), false);
    assert.equal(overview.kpis.activeInjuriesCount, 0);

    // Bloqueado en lectura de ficha
    const fileRes = await getPlayerClinicalFileCore(PLAYER_NO_DOB, fisioDeps);
    assert.equal(fileRes.success, false);
    assert.equal(fileRes.accessLevel, 'none');
    assert.equal(fileRes.injuries.length, 0);

    // Bloqueado en escritura clínica + auditoría denegada
    const writeRes = await recordDiscomfortIncidentCore(
      { playerId: PLAYER_NO_DOB, bodyZone: 'Gemelo', intensity: 3, timing: 'post_session' },
      fisioDeps
    );
    assert.equal(writeRes.success, false);
    assert.equal(
      mock.writes.filter((w) => w.table === 'player_session_discomfort_incidents').length,
      0
    );
    const deniedAudit = (mock.db.clinical_access_audit_log || []).find(
      (a) => a.player_id === PLAYER_NO_DOB && a.allowed === false
    );
    assert.ok(deniedAudit, 'Debe registrar auditoría denegada para fecha de nacimiento ausente');

    // Bloqueado en Hooper/RPE
    const hooperRes = await verifyPlayerHealthCollectionConsent({
      clubId: CLUB_A,
      playerId: PLAYER_NO_DOB,
      channel: 'rpe',
      purpose: HOOPER_RPE_CONSENT_PURPOSE,
      adminClient: mock.client,
    });
    assert.equal(hooperRes.allowed, false);
    assert.equal(hooperRes.code, 'BIRTH_DATE_UNVERIFIED');
  } finally {
    if (prevAdultsOnly === undefined) delete process.env.HEALTH_ADULTS_ONLY_MODE;
    else process.env.HEALTH_ADULTS_ONLY_MODE = prevAdultsOnly;
  }
});

test('CLIN-15: Interruptor global bloquea fail-closed la activación de Hooper/RPE en servidor con 0 escrituras en BD', async () => {
  process.env.HEALTH_DATA_EMERGENCY_STOP = 'true';
  process.env.ENABLE_HEALTH_DATA_COLLECTION = 'false';

  const mock = makeMockSupabase(createSyntheticSeed());
  const res = await saveClubTeamHealthCollectionConfig(
    {
      clubId: CLUB_A,
      teamId: TEAM_A2,
      hooperEnabled: true,
      rpeEnabled: true,
      dpoAuthorizationRef: 'EIPD-2026-TEST-001',
      updatedBy: USER_ADMIN,
      updatedByRole: 'admin',
    },
    mock.client
  );

  assert.equal(res.success, false);
  assert.match(res.error || '', /interruptor global de emergencia del servidor/i);
  assert.equal(mock.writes.length, 0);
});

test('CLIN-16: Desacople Hooper/RPE — ENABLE_PERFORMANCE_HOOPER_RPE=true desbloquea Hooper/RPE sin abrir Salud clínica; parada específica vuelve a bloquear', async () => {
  const prevEnableHooper = process.env.ENABLE_PERFORMANCE_HOOPER_RPE;
  const prevStopHooper = process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP;
  process.env.HEALTH_DATA_EMERGENCY_STOP = 'true';
  process.env.ENABLE_HEALTH_DATA_COLLECTION = 'false';
  delete process.env.LOCAL_SYNTHETIC_CLINICAL_SANDBOX;

  try {
    // 1. Por defecto (sin bandera específica): ambos bloqueados
    delete process.env.ENABLE_PERFORMANCE_HOOPER_RPE;
    delete process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP;
    assert.equal(isGlobalHealthCollectionEmergencyStopped(), true);
    assert.equal(checkHealthDataCollectionAllowed().allowed, false);

    // 2. Habilitando SOLO Hooper/RPE: Rendimiento/Hooper-RPE se desbloquea a nivel global,
    //    pero Salud clínica permanece 100% bloqueada (0 escrituras)
    process.env.ENABLE_PERFORMANCE_HOOPER_RPE = 'true';
    assert.equal(isGlobalHealthCollectionEmergencyStopped(), false);
    assert.equal(checkHealthDataCollectionAllowed().allowed, false);

    const mock = makeMockSupabase(createSyntheticSeed());
    const fisioDeps = {
      getAuthenticatedContext: makeAuth(USER_FISIO, CLUB_A, 'fisio'),
      createAdminClient: () => mock.client,
    };
    const clinWrite = await recordDiscomfortIncidentCore(
      { playerId: PLAYER_ADULT, bodyZone: 'Gemelo', intensity: 3, timing: 'post_session' },
      fisioDeps
    );
    assert.equal(clinWrite.success, false);
    assert.equal(mock.writes.length, 0);

    // 3. Parada específica PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP=true prevalece siempre
    process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP = 'true';
    assert.equal(isGlobalHealthCollectionEmergencyStopped(), true);
  } finally {
    if (prevEnableHooper === undefined) delete process.env.ENABLE_PERFORMANCE_HOOPER_RPE;
    else process.env.ENABLE_PERFORMANCE_HOOPER_RPE = prevEnableHooper;
    if (prevStopHooper === undefined) delete process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP;
    else process.env.PERFORMANCE_HOOPER_RPE_EMERGENCY_STOP = prevStopHooper;
  }
});

test('CLIN-17: Rendimiento operativo — Adultos y menores operan sin bloqueo de edad en planificación, asistencia, minutos, estadísticas y pruebas físicas ordinarias incluso con HEALTH_ADULTS_ONLY_MODE=true; Hooper/RPE 18+, Salud clínica y antropometría siguen bloqueados', async () => {
  const prevAdultsOnly = process.env.HEALTH_ADULTS_ONLY_MODE;
  process.env.HEALTH_ADULTS_ONLY_MODE = 'true';
  process.env.HEALTH_DATA_EMERGENCY_STOP = 'true';
  process.env.ENABLE_HEALTH_DATA_COLLECTION = 'false';
  delete process.env.LOCAL_SYNTHETIC_CLINICAL_SANDBOX;

  try {
    const seed = createSyntheticSeed();
    seed.club_performance_tracking_teams = [
      { club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, team_id: TEAM_A1, is_enabled: true },
      { club_id: CLUB_A, season_id: ACTIVE_SEASON_ID, team_id: TEAM_A2, is_enabled: true },
    ];
    seed.player_season_history = [
      {
        player_id: PLAYER_MINOR,
        team_id: TEAM_A1,
        club_id: CLUB_A,
        season_id: ACTIVE_SEASON_ID,
        status: 'active',
        players: {
          id: PLAYER_MINOR,
          club_id: CLUB_A,
          first_name: 'Jugador',
          last_name: 'Cadete Sintético',
          dorsal: 10,
          posicion_principal: 'Centrocampista',
        },
      },
      {
        player_id: PLAYER_ADULT,
        team_id: TEAM_A2,
        club_id: CLUB_A,
        season_id: ACTIVE_SEASON_ID,
        status: 'active',
        players: {
          id: PLAYER_ADULT,
          club_id: CLUB_A,
          first_name: 'Jugador',
          last_name: 'Senior Sintético',
          dorsal: 9,
          posicion_principal: 'Delantero',
        },
      },
    ];
    seed.club_metrics = [
      { id: '99999999-9999-4999-8999-999999999901', club_id: CLUB_A, name: 'Minutos de Sesión', unit: 'min', category: 'Carga Externa' },
      { id: '99999999-9999-4999-8999-999999999902', club_id: CLUB_A, name: 'Sprint 10m', unit: 's', category: 'velocidad' },
    ];
    seed.player_training_metrics = [];
    seed.club_acwr_threshold_configs = [];
    seed.club_session_load_configs = [];
    seed.club_team_health_collection_configs = [];
    seed.club_team_health_collection_audit = [];
    seed.partido_asistencia = [];
    seed.players = seed.players.map((p) => ({
      ...p,
      teams: { club_id: p.club_id, season_id: ACTIVE_SEASON_ID },
    }));

    const mock = makeMockSupabase(seed);
    const pfDeps = {
      getAuthenticatedContext: makeAuth(USER_ADMIN, CLUB_A, 'preparador_fisico'),
      createAdminClient: () => mock.client,
    };

    // 1. Visión global y estadísticas incluye tanto al menor como al adulto
    const overview = await getGlobalPerformanceOverviewCore({ date: '2026-12-08' }, pfDeps);
    assert.equal(overview.success, true);
    assert.equal(overview.players.some((p) => p.playerId === PLAYER_MINOR || p.id === PLAYER_MINOR), true);
    assert.equal(overview.players.some((p) => p.playerId === PLAYER_ADULT || p.id === PLAYER_ADULT), true);

    // 2. Planificación de sesión en equipo de menores funciona sin bloqueo de edad
    const planRes = await saveAdvancedSessionPlanningCore(
      {
        teamId: TEAM_A1,
        title: 'Sesión Técnica Cadete',
        sessionType: 'Entrenamiento',
        date: '2026-12-12',
        startTime: '18:00',
        endTime: '19:30',
        plannedDurationMinutes: 90,
        plannedRpe: 6,
        objective: 'Velocidad de reacción',
        contents: ['Técnica', 'Velocidad'],
      },
      pfDeps
    );
    assert.equal(planRes.success, true);

    // 3. Minutos / asistencia sobre menor funciona sin bloqueo de edad
    const minRes = await updatePlayerSessionMinutesCore(
      { eventId: EVENT_1, playerId: PLAYER_MINOR, minutes: 75 },
      pfDeps
    );
    assert.equal(minRes.success, true);
    assert.equal(minRes.updatedMinutes, 75);

    // 4. Prueba física deportiva ordinaria sobre menor funciona; antropometría permanece bloqueada
    const speedRes = await recordPlayerPhysicalTestCore(
      {
        playerId: PLAYER_MINOR,
        testId: 'sprint_10m',
        testName: 'Sprint 10m',
        category: 'velocidad',
        value: 1.85,
        unit: 's',
        protocol: 'Células fotoeléctricas',
        evaluator: 'Preparador Físico',
        date: '2026-12-08',
      },
      pfDeps
    );
    assert.equal(speedRes.success, true);

    const antroRes = await recordPlayerPhysicalTestCore(
      {
        playerId: PLAYER_MINOR,
        testId: 'pliegues',
        testName: 'Pliegues cutáneos',
        category: 'antropometria',
        value: 11.2,
        unit: 'mm',
        protocol: 'ISAK',
        evaluator: 'Preparador Físico',
        date: '2026-12-08',
      },
      pfDeps
    );
    assert.equal(antroRes.success, false);

    // 5. Hooper/RPE mantiene restricción 18+ para el menor
    const hooperMinor = await verifyPlayerHealthCollectionConsent({
      clubId: CLUB_A,
      playerId: PLAYER_MINOR,
      channel: 'hooper',
      purpose: HOOPER_RPE_CONSENT_PURPOSE,
      adminClient: mock.client,
    });
    assert.equal(hooperMinor.allowed, false);
    assert.equal(hooperMinor.code, 'ADULTS_ONLY_MINORS_BLOCKED');
  } finally {
    if (prevAdultsOnly === undefined) delete process.env.HEALTH_ADULTS_ONLY_MODE;
    else process.env.HEALTH_ADULTS_ONLY_MODE = prevAdultsOnly;
  }
});
