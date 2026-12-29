import test from 'node:test';
import assert from 'node:assert/strict';
import module from 'node:module';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(__dirname, '..', '..');

// Resolver alias @/ y stubs de Next.js ('server-only', 'next/headers', 'next/cache') para pruebas unitarias en Node puro
module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') {
      return { shortCircuit: true, url: 'data:text/javascript,export {};' };
    }
    if (specifier === 'next/headers') {
      return { shortCircuit: true, url: 'data:text/javascript,export async function cookies(){return {getAll:()=>[],set:()=>{}};} export async function headers(){return new Map();}' };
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
          // continuar con siguiente candidato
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
          // continuar
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  getGlobalPerformanceOverviewCore,
  saveAdvancedSessionPlanningCore,
  cancelPlannedSessionCore,
  updatePlayerSessionMinutesCore,
  recordPlayerPhysicalTestCore,
  toggleTeamTrackingCore,
} = await import('../performance/performance-actions-core.ts');

const CLUB_ID = '11111111-1111-4111-8111-111111111111';
const ACTIVE_SEASON_ID = '663ed6ef-1dab-4350-9489-ed50f9e9ac15';
const CLOSED_SEASON_ID = '584f508a-fc1a-4339-b5b2-4296ffde2f4c';
const TEAM_SENIOR_26_27 = '33333333-3333-4333-8333-333333333331';
const TEAM_OLD_25_26 = '33333333-3333-4333-8333-333333333332';
const PLAYER_1 = '44444444-4444-4444-8444-444444444441';
const EVENT_1 = '55555555-5555-4555-8555-555555555551';
const EVENT_OLD = '55555555-5555-4555-8555-555555555552';
const PARTIDO_1 = '66666666-6666-4666-8666-666666666661';
const USER_PF = '77777777-7777-4777-8777-777777777771';
const METRIC_SPRINT_10M = '88888888-8888-4888-8888-888888888881';
const METRIC_MINUTES = '88888888-8888-4888-8888-888888888882';
const METRIC_ANTRO = '88888888-8888-4888-8888-888888888883';

const CLINICAL_TABLES = new Set([
  'player_daily_wellness',
  'player_session_discomfort_incidents',
  'player_injuries',
  'player_session_feedback',
  'player_measurements',
  'club_coach_clinical_access_permissions',
]);

function makeAuthContext(role = 'preparador_fisico') {
  return async () => ({
    context: {
      user: { id: USER_PF, email: 'joaquin@sportingsaladar.es' },
      profile: {
        id: USER_PF,
        club_id: CLUB_ID,
        role,
        rol: role,
        roles: [role],
        full_name: 'Joaquín PF',
        first_name: 'Joaquín',
        last_name: 'PF',
      },
    },
  });
}

function makeMockSupabase(seed) {
  const db = structuredClone(seed);
  const queriedTables = [];
  const writtenTables = [];
  let idCounter = 1;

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
    queriedTables,
    writtenTables,
    client: {
      from(table) {
        queriedTables.push(table);
        const state = {
          table,
          op: 'select',
          payload: null,
          filters: [],
          orderCol: null,
          orderAsc: true,
          limitVal: null,
          singleMode: null,
        };

        const builder = {
          select() {
            return builder;
          },
          insert(payload) {
            state.op = 'insert';
            state.payload = Array.isArray(payload) ? payload : [payload];
            writtenTables.push({ table, op: 'insert' });
            return builder;
          },
          update(payload) {
            state.op = 'update';
            state.payload = payload;
            writtenTables.push({ table, op: 'update' });
            return builder;
          },
          delete() {
            state.op = 'delete';
            writtenTables.push({ table, op: 'delete' });
            return builder;
          },
          eq(col, val) {
            state.filters.push({ op: 'eq', col, val });
            return builder;
          },
          neq(col, val) {
            state.filters.push({ op: 'neq', col, val });
            return builder;
          },
          in(col, val) {
            state.filters.push({ op: 'in', col, val });
            return builder;
          },
          is(col, val) {
            state.filters.push({ op: 'is', col, val });
            return builder;
          },
          or() {
            return builder;
          },
          order(col, opts) {
            state.orderCol = col;
            state.orderAsc = opts?.ascending !== false;
            return builder;
          },
          limit(n) {
            state.limitVal = n;
            return builder;
          },
          single() {
            state.singleMode = 'single';
            return builder;
          },
          maybeSingle() {
            state.singleMode = 'maybeSingle';
            return builder;
          },
          then(resolve) {
            const rows = db[table] || [];
            if (state.op === 'insert') {
              const inserted = state.payload.map((item) => {
                const copy = {
                  id: item.id || `99999999-9999-4999-8999-${String(idCounter++).padStart(12, '0')}`,
                  created_at: item.created_at || new Date().toISOString(),
                  ...item,
                };
                if (!db[table]) db[table] = [];
                db[table].push(copy);
                return copy;
              });
              const data = state.singleMode ? inserted[0] ?? null : inserted;
              return resolve({ data, error: null });
            }

            if (state.op === 'update') {
              const matched = applyFilters(rows, state.filters);
              for (const row of matched) {
                Object.assign(row, state.payload);
              }
              const data = state.singleMode ? matched[0] ?? null : matched;
              return resolve({ data, error: null });
            }

            if (state.op === 'delete') {
              const matched = applyFilters(rows, state.filters);
              const matchedSet = new Set(matched);
              db[table] = rows.filter((r) => !matchedSet.has(r));
              return resolve({ data: matched, error: null });
            }

            let out = applyFilters(rows, state.filters);
            if (state.orderCol) {
              out = [...out].sort((a, b) => {
                const av = String(a[state.orderCol] ?? '');
                const bv = String(b[state.orderCol] ?? '');
                return state.orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
              });
            }
            if (typeof state.limitVal === 'number') {
              out = out.slice(0, state.limitVal);
            }
            if (state.singleMode === 'single' || state.singleMode === 'maybeSingle') {
              return resolve({ data: out[0] ?? null, error: null });
            }
            return resolve({ data: out, error: null });
          },
        };
        return builder;
      },
      rpc() {
        return Promise.resolve({ data: null, error: { message: 'RPC not deployed yet' } });
      },
    },
  };
}

function createBaseSeed() {
  return {
    teams: [
      { id: TEAM_SENIOR_26_27, club_id: CLUB_ID, name: 'SENIOR', category: 'Senior', season_id: ACTIVE_SEASON_ID, coach_id: null },
      { id: TEAM_OLD_25_26, club_id: CLUB_ID, name: 'SENIOR 25/26', category: 'Senior', season_id: CLOSED_SEASON_ID, coach_id: null },
    ],
    players: [
      {
        id: PLAYER_1,
        club_id: CLUB_ID,
        team_id: TEAM_SENIOR_26_27,
        first_name: 'Carlos',
        last_name: 'Saladar',
        dorsal: 9,
        posicion_principal: 'Delantero',
        status: 'active',
        teams: { club_id: CLUB_ID, season_id: ACTIVE_SEASON_ID },
      },
    ],
    player_season_history: [
      {
        player_id: PLAYER_1,
        team_id: TEAM_SENIOR_26_27,
        club_id: CLUB_ID,
        season_id: ACTIVE_SEASON_ID,
        status: 'active',
        players: {
          id: PLAYER_1,
          club_id: CLUB_ID,
          first_name: 'Carlos',
          last_name: 'Saladar',
          dorsal: 9,
          posicion_principal: 'Delantero',
        },
      },
    ],
    team_events: [
      {
        id: EVENT_1,
        team_id: TEAM_SENIOR_26_27,
        season_id: ACTIVE_SEASON_ID,
        date: '2026-12-07',
        start_time: '18:00',
        end_time: '19:30',
        event_type: 'Entrenamiento',
        title: 'Sesión Fuerza Explosiva',
        duration: 90,
        location: 'Polideportivo Municipal',
        notes: JSON.stringify({
          planning: {
            sessionType: 'Entrenamiento',
            plannedDuration: 90,
            plannedRpe: 6,
            objective: 'Fuerza explosiva y velocidad',
            contents: ['Calentamiento', 'Sprints 10m', 'Juego reducido'],
            evaluatorOrCoach: 'Joaquín (Preparador Físico)',
          },
        }),
        teams: { name: 'SENIOR', club_id: CLUB_ID, season_id: ACTIVE_SEASON_ID },
      },
      {
        id: EVENT_OLD,
        team_id: TEAM_OLD_25_26,
        season_id: CLOSED_SEASON_ID,
        date: '2026-03-10',
        start_time: '18:00',
        end_time: '19:30',
        event_type: 'Entrenamiento',
        title: 'Sesión Temporada Pasada',
        duration: 90,
        teams: { name: 'SENIOR 25/26', club_id: CLUB_ID, season_id: CLOSED_SEASON_ID },
      },
    ],
    attendance: [
      {
        id: 'att-1',
        event_id: EVENT_1,
        player_id: PLAYER_1,
        team_id: TEAM_SENIOR_26_27,
        date: '2026-12-07',
        status: 'presente',
        notes: null,
      },
    ],
    convocatorias: [
      {
        player_id: PLAYER_1,
        partido_id: PARTIDO_1,
        minutos_jugados: 85,
        titular: true,
        status: 'convocado',
        goles: 2,
        asistencias: 1,
        tarjetas_amarillas: 0,
        tarjetas_rojas: 0,
        partido: { id: PARTIDO_1, club_id: CLUB_ID, equipo_id: TEAM_SENIOR_26_27, estado: 'Finalizado' },
      },
    ],
    club_metrics: [
      { id: METRIC_SPRINT_10M, club_id: CLUB_ID, name: 'Sprint 10m (Aceleración)', category: 'velocidad', unit: 's' },
      { id: METRIC_MINUTES, club_id: CLUB_ID, name: 'Minutos de Sesión', category: 'Carga Externa', unit: 'min' },
      { id: METRIC_ANTRO, club_id: CLUB_ID, name: 'Peso Corporal', category: 'antropometria', unit: 'kg' },
    ],
    player_training_metrics: [
      // Dos mediciones de Sprint 10m: más reciente (1.70s) y anterior (1.80s) -> debe mostrar 1.70s con mejora -5.6%
      {
        id: 'ptm-new',
        event_id: EVENT_1,
        player_id: PLAYER_1,
        metric_id: METRIC_SPRINT_10M,
        value_number: 1.70,
        value_text: JSON.stringify({ evaluator: 'Joaquín PF' }),
        created_at: '2026-12-07T19:00:00.000Z',
        club_metrics: { name: 'Sprint 10m (Aceleración)', unit: 's', category: 'velocidad' },
      },
      {
        id: 'ptm-old',
        event_id: EVENT_1,
        player_id: PLAYER_1,
        metric_id: METRIC_SPRINT_10M,
        value_number: 1.80,
        value_text: JSON.stringify({ evaluator: 'Joaquín PF' }),
        created_at: '2026-11-10T19:00:00.000Z',
        club_metrics: { name: 'Sprint 10m (Aceleración)', unit: 's', category: 'velocidad' },
      },
      // Dato antropométrico previo que NO debe filtrarse al módulo operativo mientras salud esté bloqueada
      {
        id: 'ptm-antro',
        event_id: EVENT_1,
        player_id: PLAYER_1,
        metric_id: METRIC_ANTRO,
        value_number: 74.5,
        value_text: JSON.stringify({ evaluator: 'Joaquín PF' }),
        created_at: '2026-12-01T19:00:00.000Z',
        club_metrics: { name: 'Peso Corporal', unit: 'kg', category: 'antropometria' },
      },
      {
        id: 'ptm-min',
        event_id: EVENT_1,
        player_id: PLAYER_1,
        metric_id: METRIC_MINUTES,
        value_number: 80,
        created_at: '2026-12-07T19:15:00.000Z',
        club_metrics: { name: 'Minutos de Sesión', unit: 'min', category: 'Carga Externa' },
      },
    ],
    profiles: [{ id: USER_PF, club_id: CLUB_ID }],
    club_acwr_threshold_configs: [],
    club_acwr_threshold_audit: [],
    club_session_load_configs: [],
    club_session_load_audit: [],
  };
}

test.beforeEach(() => {
  process.env.HEALTH_DATA_EMERGENCY_STOP = 'true';
  process.env.ENABLE_HEALTH_DATA_COLLECTION = 'false';
});

test('PERF-01: Visión global de rendimiento funciona al 100% sin consultar tablas clínicas, aísla 26/27 y calcula evolución física más reciente', async () => {
  const mock = makeMockSupabase(createBaseSeed());
  const res = await getGlobalPerformanceOverviewCore(
    { date: '2026-12-08' },
    {
      getAuthenticatedContext: makeAuthContext('preparador_fisico'),
      createAdminClient: () => mock.client,
    }
  );

  assert.equal(res.success, true);
  assert.equal(res.healthModuleDisabled, true);
  assert.equal(res.canViewMedicalDetails, false);

  // Cero consultas a tablas clínicas bloqueadas
  const touchedClinical = mock.queriedTables.filter((t) => CLINICAL_TABLES.has(t));
  assert.deepEqual(touchedClinical, [], `No debe consultar tablas clínicas: ${touchedClinical.join(', ')}`);

  // Solo temporada activa 26/27 (excluye SENIOR 25/26)
  assert.equal(res.allTeams.length, 1);
  assert.equal(res.allTeams[0].id, TEAM_SENIOR_26_27);

  // Jugador y métricas deportivas operativas (asistencia, minutos, partidos, goles)
  assert.equal(res.players.length, 1);
  assert.equal(res.players[0].matchMinutes, 85);
  assert.equal(res.players[0].goals, 2);
  assert.equal(res.players[0].assists, 1);

  // Baterías de test físicos excluyen antropometría
  assert.ok(res.physicalTestBatteries && res.physicalTestBatteries.length > 0);
  assert.equal(res.physicalTestBatteries.some((b) => b.category === 'antropometria'), false);

  // Evolución física conserva el dato MÁS RECIENTE (1.70s) y calcula variación frente al previo (1.80s -> -5.6%)
  const evo = res.physicalEvolutionList?.[0];
  assert.ok(evo);
  assert.equal(evo.latestTests['sprint_10m']?.value, 1.7);
  assert.equal(evo.latestTests['sprint_10m']?.previousValue, 1.8);
  assert.equal(evo.latestTests['sprint_10m']?.changePct, -5.6);
  assert.equal(evo.latestTests['anthropometry_weight'], undefined);

  // Planificación operativa cargada correctamente
  assert.equal(res.planningOverview?.sessions.length, 1);
  assert.equal(res.planningOverview?.sessions[0].title, 'Sesión Fuerza Explosiva');
});

test('PERF-02: Planificación de sesiones (crear, actualizar y cancelar) opera en 26/27 sin errores', async () => {
  const mock = makeMockSupabase(createBaseSeed());
  const deps = {
    getAuthenticatedContext: makeAuthContext('preparador_fisico'),
    createAdminClient: () => mock.client,
    scheduleSessionQStashReminders: async () => {},
    cancelSessionQStashReminders: async () => {},
  };

  const createRes = await saveAdvancedSessionPlanningCore(
    {
      teamId: TEAM_SENIOR_26_27,
      title: 'Microciclo Martes - Velocidad',
      sessionType: 'Entrenamiento',
      date: '2026-12-09',
      startTime: '18:30',
      endTime: '20:00',
      plannedDurationMinutes: 90,
      plannedRpe: 7,
      objective: 'Aceleración y cambios de dirección',
      contents: ['Activación', 'Test 10m', 'Transiciones'],
    },
    deps
  );

  assert.equal(createRes.success, true);
  assert.ok(createRes.savedEventId);

  const createdRow = mock.db.team_events.find((e) => e.id === createRes.savedEventId);
  assert.ok(createdRow);
  assert.equal(createdRow.season_id, ACTIVE_SEASON_ID);
  assert.equal(createdRow.duration, 90);

  // Cancelar sesión creada
  const cancelRes = await cancelPlannedSessionCore(createRes.savedEventId, deps);
  assert.equal(cancelRes.success, true);
  assert.equal(mock.db.team_events.some((e) => e.id === createRes.savedEventId), false);
});

test('PERF-03: Actualización de minutos de entrenamiento guarda en player_training_metrics sin tocar player_session_feedback', async () => {
  const mock = makeMockSupabase(createBaseSeed());
  const res = await updatePlayerSessionMinutesCore(
    {
      eventId: EVENT_1,
      playerId: PLAYER_1,
      minutes: 75,
      notes: 'Dosificación parcial en última tarea',
    },
    {
      getAuthenticatedContext: makeAuthContext('preparador_fisico'),
      createAdminClient: () => mock.client,
    }
  );

  assert.equal(res.success, true);
  assert.equal(res.updatedMinutes, 75);
  assert.equal(mock.queriedTables.includes('player_session_feedback'), false);
  const updatedMetric = mock.db.player_training_metrics.find((m) => m.id === 'ptm-min');
  assert.equal(updatedMetric.value_number, 75);
});

test('PERF-04: Registro de test físico operativo (velocidad/saltos) funciona y bloquea antropometría mientras salud esté desactivada', async () => {
  const mock = makeMockSupabase(createBaseSeed());
  const deps = {
    getAuthenticatedContext: makeAuthContext('preparador_fisico'),
    createAdminClient: () => mock.client,
  };

  // 1. Test físico no clínico (Salto CMJ) -> DEBE funcionar
  const cmjRes = await recordPlayerPhysicalTestCore(
    {
      playerId: PLAYER_1,
      testId: 'jump_cmj',
      testName: 'Salto CMJ (Countermovement Jump)',
      category: 'saltos',
      value: 41.5,
      unit: 'cm',
      protocol: 'Manos en caderas',
      evaluator: 'Joaquín (Preparador Físico)',
      date: '2026-12-08',
    },
    deps
  );

  assert.equal(cmjRes.success, true);
  assert.equal(cmjRes.record?.value, 41.5);
  assert.equal(mock.queriedTables.includes('player_measurements'), false);

  // 2. Test antropométrico (Peso Corporal) -> DEBE bloquearse incluso para preparador físico/admin
  const antroRes = await recordPlayerPhysicalTestCore(
    {
      playerId: PLAYER_1,
      testId: 'anthropometry_weight',
      testName: 'Peso Corporal',
      category: 'antropometria',
      value: 73.2,
      unit: 'kg',
      protocol: 'Báscula',
      evaluator: 'Joaquín (Preparador Físico)',
      date: '2026-12-08',
    },
    deps
  );

  assert.equal(antroRes.success, false);
  assert.match(antroRes.message, /antropometr|salud|bloqueado/i);
  assert.equal(mock.queriedTables.includes('player_measurements'), false);
});

test('PERF-05: Activación de equipos en rendimiento respeta temporada activa 26/27 y rechaza equipos de 25/26', async () => {
  const mock = makeMockSupabase(createBaseSeed());
  const deps = {
    getAuthenticatedContext: makeAuthContext('preparador_fisico'),
    createAdminClient: () => mock.client,
  };

  const okRes = await toggleTeamTrackingCore(TEAM_SENIOR_26_27, true, deps);
  assert.equal(okRes.success, true);

  const oldSeasonRes = await toggleTeamTrackingCore(TEAM_OLD_25_26, true, deps);
  assert.equal(oldSeasonRes.success, false);
});
