/**
 * Sporting Saladar — Core del Worker de Purga Automática Hooper/RPE (<= 15 días)
 * Archivo: src/lib/performance/hooper-rpe-purge-worker-core.ts
 *
 * Controles obligatorios:
 * 1. Exclusivamente POST (405 a GET/PUT/DELETE).
 * 2. Autenticación Bearer >= 32 chars con timingSafeEqual (fail-closed 401).
 * 3. clubId obligatorio y UUID válido en modo normal; nunca degrada a purga global accidental.
 * 4. Modo global separado y explícito: scope === 'all_clubs' && confirmGlobalPurge === true.
 * 5. execute_purge exige confirmPurge === true + idempotencyKey válida (16..128 chars).
 * 6. Lotes acotados (batchLimit 1..500, defecto 50) para evitar timeouts.
 * 7. Idempotencia por (scope_key, idempotency_key) que permite reintentar purgas parciales.
 * 8. 0 PII, 0 puntuaciones y 0 SQLERRM en respuestas y logs.
 */

import crypto from 'node:crypto';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEM_KEY_RE = /^[A-Za-z0-9_-]{16,128}$/;

export interface PurgeWorkerRequestInput {
  method: string;
  authorizationHeader: string | null;
  rawBody: string;
  expectedSecret: string | undefined;
}

export interface PurgeBatchRpcResult {
  skipped_concurrent_run: boolean;
  replayed: boolean;
  dry_run?: boolean;
  status?: 'COMPLETED' | 'PARTIAL' | 'FAILED';
  scope_key?: string;
  batch_limit?: number;
  evaluated_count?: number;
  purged_count?: number;
  failed_count?: number;
  overdue_detected_count?: number;
  has_more?: boolean;
  audit_warning?: boolean;
  executed_at?: string;
}

export interface PurgeWorkerDeps {
  runBatchRpc: (args: {
    p_club_id: string | null;
    p_dry_run: boolean;
    p_idempotency_key: string | null;
    p_batch_limit: number;
    p_allow_global_all_clubs: boolean;
  }) => Promise<{ data: PurgeBatchRpcResult | null; error: { code?: string } | null }>;
  onSafeErrorLog?: (event: { context: string; errorCode: string }) => void;
}

export interface PurgeWorkerResponse {
  status: number;
  body: Record<string, unknown>;
}

function isBearerAuthorized(authHeader: string | null, expectedSecret: string | undefined): boolean {
  if (!authHeader || !expectedSecret) return false;
  const trimmed = expectedSecret.trim();
  if (trimmed.length < 32) return false;
  const expected = `Bearer ${trimmed}`;
  const a = Buffer.from(authHeader, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function handleHooperRpePurgeWorkerCore(
  input: PurgeWorkerRequestInput,
  deps: PurgeWorkerDeps
): Promise<PurgeWorkerResponse> {
  // 1. Solo POST
  if (input.method !== 'POST') {
    return { status: 405, body: { success: false, code: 'METHOD_NOT_ALLOWED_POST_ONLY' } };
  }

  // 2. Autenticación fail-closed (>= 32 chars, timingSafeEqual)
  if (!isBearerAuthorized(input.authorizationHeader, input.expectedSecret)) {
    return { status: 401, body: { success: false, code: 'UNAUTHORIZED_WORKER' } };
  }

  // 3. Parseo estricto de cuerpo JSON
  let parsed: Record<string, unknown>;
  try {
    const raw = JSON.parse(input.rawBody || '');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { status: 400, body: { success: false, code: 'INVALID_JSON_OBJECT' } };
    }
    parsed = raw as Record<string, unknown>;
  } catch {
    return { status: 400, body: { success: false, code: 'INVALID_JSON_BODY' } };
  }

  // 4. Validación estricta de alcance (club único vs. modo global explícito separado)
  const scope = parsed.scope === undefined ? 'single_club' : parsed.scope;
  let clubId: string | null = null;
  let allowGlobalAllClubs = false;

  if (scope === 'single_club') {
    if (typeof parsed.clubId !== 'string' || !UUID_RE.test(parsed.clubId)) {
      return { status: 400, body: { success: false, code: 'VALID_CLUB_ID_REQUIRED' } };
    }
    clubId = parsed.clubId;
  } else if (scope === 'all_clubs') {
    if (parsed.confirmGlobalPurge !== true) {
      return { status: 400, body: { success: false, code: 'GLOBAL_PURGE_CONFIRMATION_REQUIRED' } };
    }
    if (parsed.clubId !== undefined && parsed.clubId !== null) {
      return { status: 400, body: { success: false, code: 'CONFLICTING_CLUB_ID_WITH_GLOBAL_SCOPE' } };
    }
    clubId = null;
    allowGlobalAllClubs = true;
  } else {
    return { status: 400, body: { success: false, code: 'INVALID_SCOPE' } };
  }

  // 5. Validación de modo (dry_run vs execute_purge + confirmPurge + idempotencyKey)
  let dryRun = true;
  let idempotencyKey: string | null = null;

  if (parsed.mode === 'dry_run') {
    dryRun = true;
  } else if (parsed.mode === 'execute_purge') {
    if (parsed.confirmPurge !== true) {
      return { status: 400, body: { success: false, code: 'CONFIRM_PURGE_REQUIRED' } };
    }
    if (typeof parsed.idempotencyKey !== 'string' || !IDEM_KEY_RE.test(parsed.idempotencyKey)) {
      return { status: 400, body: { success: false, code: 'VALID_IDEMPOTENCY_KEY_REQUIRED' } };
    }
    dryRun = false;
    idempotencyKey = parsed.idempotencyKey;
  } else {
    return { status: 400, body: { success: false, code: 'EXPLICIT_MODE_REQUIRED' } };
  }

  // 6. Validación de lote acotado (1..500, defecto 50)
  let batchLimit = 50;
  if (parsed.batchLimit !== undefined && parsed.batchLimit !== null) {
    if (
      typeof parsed.batchLimit !== 'number' ||
      !Number.isInteger(parsed.batchLimit) ||
      parsed.batchLimit < 1 ||
      parsed.batchLimit > 500
    ) {
      return { status: 400, body: { success: false, code: 'INVALID_BATCH_LIMIT' } };
    }
    batchLimit = parsed.batchLimit;
  }

  // 7. Invocación a la RPC transaccional
  const { data, error } = await deps.runBatchRpc({
    p_club_id: clubId,
    p_dry_run: dryRun,
    p_idempotency_key: idempotencyKey,
    p_batch_limit: batchLimit,
    p_allow_global_all_clubs: allowGlobalAllClubs,
  });

  if (error || !data) {
    const safeCode = error?.code && /^[A-Z0-9_]{2,20}$/i.test(error.code) ? error.code : 'RPC_EXECUTION_ERROR';
    deps.onSafeErrorLog?.({ context: 'HOOPER_RPE_PURGE_WORKER', errorCode: safeCode });
    return { status: 500, body: { success: false, code: 'PURGE_EXECUTION_FAILED', errorCode: safeCode } };
  }

  if (data.skipped_concurrent_run) {
    return { status: 409, body: { success: false, code: 'CONCURRENT_RUN_IN_PROGRESS' } };
  }

  const failedCount = data.failed_count ?? 0;
  const httpStatus = failedCount > 0 ? 207 : 200;

  return {
    status: httpStatus,
    body: {
      success: failedCount === 0,
      mode: dryRun ? 'dry_run' : 'execute_purge',
      scope,
      status: data.status || (failedCount > 0 ? 'PARTIAL' : 'COMPLETED'),
      replayed: Boolean(data.replayed),
      batchLimit,
      evaluatedCount: data.evaluated_count ?? 0,
      purgedCount: data.purged_count ?? 0,
      failedCount,
      overdueDetectedCount: data.overdue_detected_count ?? 0,
      hasMore: Boolean(data.has_more),
      auditWarning: Boolean(data.audit_warning),
      slaAlert: (data.overdue_detected_count ?? 0) > 0,
      executedAt: data.executed_at || new Date().toISOString(),
    },
  };
}
