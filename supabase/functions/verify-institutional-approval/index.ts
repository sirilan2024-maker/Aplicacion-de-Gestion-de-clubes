/**
 * Supabase Edge Function (UE) — Verificación Criptográfica de Acta Institucional (Hooper/RPE)
 * Archivo: supabase/functions/verify-institutional-approval/index.ts
 *
 * - Autentica JWT de usuario institucional (admin/secretaria/directivo) del club.
 * - Verifica PDF binario (%PDF-, <= 10 MB), calcula SHA-256 original, sube a club-legal-minutes
 *   con upsert: false, re-descarga bytes almacenados y compara SHA-256 en tiempo constante.
 * - Mantiene journal con season_id dinámico y limpia huérfanos vía claim_orphan_approval_cleanup.
 * - Sin PII ni contenido del acta en logs.
 */

// @ts-nocheck — Runtime Deno de Supabase Edge Functions
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const LEGAL_MINUTES_BUCKET = 'club-legal-minutes';
const MAX_PDF_BYTES = 10 * 1024 * 1024;
const CLOSED_SEASON_ID = '584f508a-fc1a-4339-b5b2-4296ffde2f4c';
const APPROVAL_CODE_RE = /^[A-Za-z0-9_-]{6,80}$/;
const INSTITUTIONAL_ROLES = new Set(['admin', 'superadmin', 'secretaria', 'secretario', 'directivo', 'directiva']);

function jsonResponse(body: Record<string, unknown>, status: number, origin: string | null) {
  const allowedOrigin =
    origin === 'https://app.clubsportingsaladar.com' || origin === 'http://127.0.0.1:3015'
      ? origin
      : 'https://app.clubsportingsaladar.com';
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Allow-Headers': 'authorization, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    },
  });
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return jsonResponse({ ok: true }, 200, origin);
  if (req.method !== 'POST') return jsonResponse({ success: false, code: 'METHOD_NOT_ALLOWED' }, 405, origin);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ success: false, code: 'SERVER_MISCONFIGURED' }, 500, origin);
  }

  const authHeader = req.headers.get('authorization') || '';
  const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!jwt) return jsonResponse({ success: false, code: 'UNAUTHENTICATED' }, 401, origin);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
  if (userErr || !userData?.user) return jsonResponse({ success: false, code: 'UNAUTHENTICATED' }, 401, origin);

  const { data: profile } = await admin
    .from('profiles')
    .select('id, club_id, role, roles, first_name, last_name')
    .eq('id', userData.user.id)
    .maybeSingle();

  const profileFullName =
    [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim() || 'Secretaría del Club';

  const allRoles = [
    String(profile?.role || '').toLowerCase(),
    ...(Array.isArray(profile?.roles) ? profile.roles.map((r: string) => String(r).toLowerCase()) : []),
  ];
  const primaryRole = allRoles.find((r) => INSTITUTIONAL_ROLES.has(r));
  if (!profile?.club_id || !primaryRole) {
    return jsonResponse({ success: false, code: 'FORBIDDEN_INSTITUTIONAL_ROLE_REQUIRED' }, 403, origin);
  }

  const form = await req.formData();
  const file = form.get('file');
  const approvalCode = String(form.get('approvalCode') || '').trim();
  const approvingBody = String(form.get('approvingBody') || '').trim();
  const resolutionDate = String(form.get('resolutionDate') || '').trim();
  const seasonId = String(form.get('seasonId') || '').trim();

  if (!APPROVAL_CODE_RE.test(approvalCode)) return jsonResponse({ success: false, code: 'INVALID_APPROVAL_CODE' }, 400, origin);
  if (approvingBody !== 'PRESIDENCIA' && approvingBody !== 'JUNTA_DIRECTIVA') {
    return jsonResponse({ success: false, code: 'INVALID_APPROVING_BODY' }, 400, origin);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(resolutionDate) || resolutionDate > new Date().toISOString().slice(0, 10)) {
    return jsonResponse({ success: false, code: 'INVALID_RESOLUTION_DATE' }, 400, origin);
  }
  if (!seasonId || seasonId === CLOSED_SEASON_ID) {
    return jsonResponse({ success: false, code: 'INVALID_OR_CLOSED_SEASON' }, 400, origin);
  }

  const { data: activeSeason } = await admin.rpc('get_active_hooper_rpe_season_id', { p_club_id: profile.club_id });
  if (!activeSeason || activeSeason !== seasonId) {
    return jsonResponse({ success: false, code: 'SEASON_NOT_ACTIVE' }, 400, origin);
  }

  if (!(file instanceof File) || file.type !== 'application/pdf') {
    return jsonResponse({ success: false, code: 'INVALID_PDF_MIME' }, 400, origin);
  }
  const originalBytes = new Uint8Array(await file.arrayBuffer());
  if (
    originalBytes.byteLength === 0 ||
    originalBytes.byteLength > MAX_PDF_BYTES ||
    !(originalBytes[0] === 0x25 && originalBytes[1] === 0x50 && originalBytes[2] === 0x44 && originalBytes[3] === 0x46 && originalBytes[4] === 0x2d)
  ) {
    return jsonResponse({ success: false, code: 'INVALID_PDF_BINARY' }, 400, origin);
  }

  const expectedSha256 = await sha256Hex(originalBytes);
  const expectedSize = originalBytes.byteLength;
  const storagePath = `${profile.club_id}/${seasonId}/${approvalCode}_${expectedSha256}.pdf`;

  const { data: existingApp } = await admin
    .from('club_hooper_rpe_institutional_approvals')
    .select('id, minutes_file_sha256')
    .eq('club_id', profile.club_id)
    .eq('season_id', seasonId)
    .eq('approval_code', approvalCode)
    .maybeSingle();

  if (existingApp) {
    if (constantTimeEqual(existingApp.minutes_file_sha256, expectedSha256)) {
      return jsonResponse({ success: true, idempotentReplay: true, approvalId: existingApp.id, sha256: expectedSha256 }, 200, origin);
    }
    return jsonResponse({ success: false, code: 'APPROVAL_CODE_HASH_CONFLICT' }, 409, origin);
  }

  const cleanupOrphan = async (journalId: string | null, reasonCode: string) => {
    const { data: claim } = await admin.rpc('claim_orphan_approval_cleanup', {
      p_bucket_id: LEGAL_MINUTES_BUCKET,
      p_storage_path: storagePath,
    });
    if (!claim?.can_delete_object) return;
    if (journalId) {
      await admin.from('institutional_approval_upload_journal').update({ state: 'CLEANUP_PENDING', last_error_code: reasonCode, updated_at: new Date().toISOString() }).eq('id', journalId);
    }
    const rm = await admin.storage.from(LEGAL_MINUTES_BUCKET).remove([storagePath]);
    if (journalId) {
      await admin.from('institutional_approval_upload_journal').update({
        state: rm.error ? 'CLEANUP_PENDING' : 'CLEANED',
        last_error_code: rm.error ? 'ORPHAN_DELETE_FAILED' : reasonCode,
        updated_at: new Date().toISOString(),
      }).eq('id', journalId);
    }
  };

  const { data: journalRow, error: jErr } = await admin
    .from('institutional_approval_upload_journal')
    .upsert(
      {
        club_id: profile.club_id,
        season_id: seasonId,
        approval_code: approvalCode,
        minutes_bucket_id: LEGAL_MINUTES_BUCKET,
        minutes_storage_path: storagePath,
        expected_sha256: expectedSha256,
        expected_size_bytes: expectedSize,
        state: 'INITIATED',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'club_id,season_id,approval_code' }
    )
    .select('id')
    .single();

  if (jErr || !journalRow) {
    return jsonResponse({ success: false, code: 'JOURNAL_INIT_FAILED' }, 500, origin);
  }

  const up = await admin.storage.from(LEGAL_MINUTES_BUCKET).upload(storagePath, originalBytes, {
    contentType: 'application/pdf',
    upsert: false,
  });
  const alreadyExists = Boolean(up.error && /already exists|duplicate/i.test(String(up.error.message || '')));
  if (up.error && !alreadyExists) {
    await admin.from('institutional_approval_upload_journal').update({ state: 'FAILED', last_error_code: 'STORAGE_UPLOAD_FAILED', updated_at: new Date().toISOString() }).eq('id', journalRow.id);
    return jsonResponse({ success: false, code: 'STORAGE_UPLOAD_FAILED' }, 502, origin);
  }

  const { error: markUpErr } = await admin.from('institutional_approval_upload_journal').update({ state: 'UPLOADED', updated_at: new Date().toISOString() }).eq('id', journalRow.id);
  if (markUpErr) {
    await cleanupOrphan(journalRow.id, 'JOURNAL_UPDATE_AFTER_UPLOAD_FAILED');
    return jsonResponse({ success: false, code: 'JOURNAL_UPDATE_AFTER_UPLOAD_FAILED' }, 500, origin);
  }

  const dl = await admin.storage.from(LEGAL_MINUTES_BUCKET).download(storagePath);
  if (dl.error || !dl.data) {
    await cleanupOrphan(journalRow.id, 'STORAGE_READBACK_FAILED');
    return jsonResponse({ success: false, code: 'STORAGE_READBACK_FAILED' }, 500, origin);
  }

  const storedBytes = new Uint8Array(await dl.data.arrayBuffer());
  const storedSha256 = await sha256Hex(storedBytes);
  if (storedBytes.byteLength !== expectedSize || !constantTimeEqual(storedSha256, expectedSha256)) {
    await cleanupOrphan(journalRow.id, 'SHA256_INTEGRITY_MISMATCH');
    return jsonResponse({ success: false, code: 'SHA256_INTEGRITY_MISMATCH' }, 500, origin);
  }

  const lastSlash = storagePath.lastIndexOf('/');
  const folderPath = lastSlash >= 0 ? storagePath.slice(0, lastSlash) : '';
  const fileName = lastSlash >= 0 ? storagePath.slice(lastSlash + 1) : storagePath;

  const { data: listedObjects } = await admin.storage
    .from(LEGAL_MINUTES_BUCKET)
    .list(folderPath, { limit: 10, search: fileName });
  const objRow = Array.isArray(listedObjects)
    ? listedObjects.find((o: { name?: string }) => o.name === fileName) ?? null
    : null;

  const metaSize = Number(objRow?.metadata?.size ?? -1);
  if (!objRow?.id || metaSize !== expectedSize) {
    await cleanupOrphan(journalRow.id, 'STORAGE_METADATA_MISMATCH');
    return jsonResponse({ success: false, code: 'STORAGE_METADATA_MISMATCH' }, 500, origin);
  }

  await admin.from('institutional_approval_upload_journal').update({ state: 'VERIFIED', updated_at: new Date().toISOString() }).eq('id', journalRow.id);

  const { data: created, error: insErr } = await admin
    .from('club_hooper_rpe_institutional_approvals')
    .insert({
      club_id: profile.club_id,
      season_id: seasonId,
      approval_code: approvalCode,
      approving_body: approvingBody,
      approver_profile_id: profile.id,
      approver_name_snapshot: profileFullName,
      approver_role_snapshot: primaryRole,
      resolution_date: resolutionDate,
      minutes_bucket_id: LEGAL_MINUTES_BUCKET,
      minutes_storage_path: storagePath,
      storage_object_id: objRow.id,
      storage_object_etag: String(objRow.metadata?.eTag || 'none'),
      minutes_file_sha256: storedSha256,
      minutes_file_size_bytes: expectedSize,
      verified_by_edge_at: new Date().toISOString(),
      verified_by_profile_id: profile.id,
      status: 'VIGENTE',
    })
    .select('id')
    .single();

  if (insErr || !created) {
    await cleanupOrphan(journalRow.id, 'APPROVAL_DB_INSERT_FAILED');
    return jsonResponse({ success: false, code: 'APPROVAL_DB_INSERT_FAILED' }, 500, origin);
  }

  await admin.from('institutional_approval_upload_journal').update({ state: 'COMMITTED', approval_id: created.id, updated_at: new Date().toISOString() }).eq('id', journalRow.id);
  return jsonResponse({ success: true, approvalId: created.id, sha256: storedSha256, sizeBytes: expectedSize }, 201, origin);
});
