/**
 * Supabase Edge Function (UE) — Worker de Purga Automática Hooper/RPE (<= 15 días)
 * Archivo: supabase/functions/hooper-rpe-purge-worker/index.ts
 *
 * - Exclusivamente POST (405 a GET/PUT/DELETE).
 * - Autenticación Bearer PURGE_WORKER_SECRET (>= 32 chars, tiempo constante).
 * - Exige clubId UUID válido en modo normal; modo global separado (scope='all_clubs' + confirmGlobalPurge=true).
 * - Lotes acotados (1..500), idempotencia por (scope_key, idempotency_key) reintentable ante fallos parciales.
 * - 0 PII, 0 puntuaciones y 0 SQLERRM en respuestas y logs.
 */

// @ts-nocheck — Runtime Deno de Supabase Edge Functions
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEM_KEY_RE = /^[A-Za-z0-9_-]{16,128}$/;

function json(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return json({ success: false, code: 'METHOD_NOT_ALLOWED_POST_ONLY' }, 405);
  }

  const secret = (Deno.env.get('PURGE_WORKER_SECRET') || '').trim();
  const authHeader = req.headers.get('authorization') || '';
  if (secret.length < 32 || !constantTimeEqual(authHeader, `Bearer ${secret}`)) {
    return json({ success: false, code: 'UNAUTHORIZED_WORKER' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return json({ success: false, code: 'SERVER_MISCONFIGURED' }, 500);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json({ success: false, code: 'INVALID_JSON_OBJECT' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ success: false, code: 'INVALID_JSON_BODY' }, 400);
  }

  const scope = body.scope === undefined ? 'single_club' : body.scope;
  let clubId: string | null = null;
  let allowGlobalAllClubs = false;

  if (scope === 'single_club') {
    if (typeof body.clubId !== 'string' || !UUID_RE.test(body.clubId)) {
      return json({ success: false, code: 'VALID_CLUB_ID_REQUIRED' }, 400);
    }
    clubId = body.clubId;
  } else if (scope === 'all_clubs') {
    if (body.confirmGlobalPurge !== true) {
      return json({ success: false, code: 'GLOBAL_PURGE_CONFIRMATION_REQUIRED' }, 400);
    }
    if (body.clubId !== undefined && body.clubId !== null) {
      return json({ success: false, code: 'CONFLICTING_CLUB_ID_WITH_GLOBAL_SCOPE' }, 400);
    }
    allowGlobalAllClubs = true;
  } else {
    return json({ success: false, code: 'INVALID_SCOPE' }, 400);
  }

  let dryRun = true;
  let idempotencyKey: string | null = null;
  if (body.mode === 'dry_run') {
    dryRun = true;
  } else if (body.mode === 'execute_purge') {
    if (body.confirmPurge !== true) {
      return json({ success: false, code: 'CONFIRM_PURGE_REQUIRED' }, 400);
    }
    if (typeof body.idempotencyKey !== 'string' || !IDEM_KEY_RE.test(body.idempotencyKey)) {
      return json({ success: false, code: 'VALID_IDEMPOTENCY_KEY_REQUIRED' }, 400);
    }
    dryRun = false;
    idempotencyKey = body.idempotencyKey;
  } else {
    return json({ success: false, code: 'EXPLICIT_MODE_REQUIRED' }, 400);
  }

  let batchLimit = 50;
  if (body.batchLimit !== undefined && body.batchLimit !== null) {
    if (typeof body.batchLimit !== 'number' || !Number.isInteger(body.batchLimit) || body.batchLimit < 1 || body.batchLimit > 500) {
      return json({ success: false, code: 'INVALID_BATCH_LIMIT' }, 400);
    }
    batchLimit = body.batchLimit;
  }

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data, error } = await admin.rpc('run_pending_hooper_rpe_purges_batch', {
    p_club_id: clubId,
    p_dry_run: dryRun,
    p_idempotency_key: idempotencyKey,
    p_batch_limit: batchLimit,
    p_allow_global_all_clubs: allowGlobalAllClubs,
  });

  if (error || !data) {
    const safeCode = error?.code && /^[A-Z0-9_]{2,20}$/i.test(error.code) ? error.code : 'RPC_ERROR';
    console.error('[hooper-rpe-purge-worker] RPC_FAILED', JSON.stringify({ errorCode: safeCode }));
    return json({ success: false, code: 'PURGE_EXECUTION_FAILED', errorCode: safeCode }, 500);
  }

  if (data.skipped_concurrent_run) {
    return json({ success: false, code: 'CONCURRENT_RUN_IN_PROGRESS' }, 409);
  }

  const failedCount = data.failed_count ?? 0;
  return json(
    {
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
    failedCount > 0 ? 207 : 200
  );
});
