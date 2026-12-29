/**
 * Sporting Saladar — Core de Verificación, Idempotencia y Recuperación del Acta Institucional
 * Archivo: src/lib/performance/institutional-approval-core.ts
 *
 * Garantías implementadas:
 * 1. Sin temporada codificada manualmente: resuelve season_id dinámicamente (excluyendo 25/26).
 * 2. Concurrencia e idempotencia reales: dos cargas simultáneas del mismo acta se serializan
 *    sin crear archivos duplicados ni devolver 409 injustificados.
 * 3. Integridad criptográfica real: re-descarga los bytes almacenados y compara SHA-256 binario
 *    en tiempo constante frente al PDF original (eTag nunca es prueba criptográfica).
 * 4. Recuperación de huérfanos incluso si falla la actualización del journal: concilia objetos
 *    en el bucket contra club_hooper_rpe_institutional_approvals usando claim_orphan_approval_cleanup
 *    atómico para eliminar carreras entre comprobación de referencia y borrado.
 */

import crypto from 'node:crypto';

/** Temporada 25/26 archivada — exclusión obligatoria por Regla 1 (AGENTS.md) */
const CLOSED_SEASON_ID = '584f508a-fc1a-4339-b5b2-4296ffde2f4c';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const APPROVAL_CODE_RE = /^[A-Za-z0-9_-]{6,80}$/;
const INSTITUTIONAL_ROLES = new Set([
  'admin',
  'superadmin',
  'secretaria',
  'secretario',
  'directivo',
  'directiva',
]);
const ALLOWED_APPROVING_BODIES = new Set(['PRESIDENCIA', 'JUNTA_DIRECTIVA']);
const MAX_PDF_BYTES = 10 * 1024 * 1024;
const LEGAL_MINUTES_BUCKET = 'club-legal-minutes';

export type JournalState =
  | 'INITIATED'
  | 'UPLOADED'
  | 'VERIFIED'
  | 'COMMITTED'
  | 'CLEANUP_PENDING'
  | 'CLEANED'
  | 'FAILED';

const ALLOWED_JOURNAL_TRANSITIONS: Record<JournalState, Set<JournalState>> = {
  INITIATED: new Set(['UPLOADED', 'CLEANUP_PENDING', 'FAILED']),
  UPLOADED: new Set(['VERIFIED', 'CLEANUP_PENDING', 'FAILED']),
  VERIFIED: new Set(['COMMITTED', 'CLEANUP_PENDING', 'FAILED']),
  COMMITTED: new Set([]),
  CLEANUP_PENDING: new Set(['CLEANED', 'COMMITTED', 'FAILED']),
  CLEANED: new Set(['INITIATED', 'UPLOADED', 'CLEANUP_PENDING']),
  FAILED: new Set(['INITIATED', 'UPLOADED', 'CLEANUP_PENDING']),
};

export function isValidJournalTransition(from: JournalState, to: JournalState): boolean {
  if (from === 'COMMITTED') return false;
  if (from === to) return true;
  return ALLOWED_JOURNAL_TRANSITIONS[from]?.has(to) ?? false;
}

export interface InstitutionalApprovalActor {
  userId: string;
  clubId: string;
  role: string;
  roles?: string[];
  fullName: string;
}

export interface InstitutionalApprovalRequestInput {
  method: string;
  actor: InstitutionalApprovalActor | null;
  seasonId: string;
  approvalCode: string;
  approvingBody: string;
  resolutionDate: string;
  mimeType: string;
  fileBytes: Uint8Array;
}

export interface InstitutionalApprovalResult {
  status: number;
  success: boolean;
  code: string;
  idempotentReplay?: boolean;
  approvalId?: string;
  sha256?: string;
  sizeBytes?: number;
  storagePath?: string;
  orphanCleanupPending?: boolean;
}

export interface StorageObjectRecord {
  id: string;
  bucket_id: string;
  name: string;
  etag: string;
  size: number;
}

export interface InstitutionalApprovalDeps {
  resolveActiveSeasonId: (clubId: string) => Promise<string | null>;
  findApprovalByCode: (
    clubId: string,
    seasonId: string,
    approvalCode: string
  ) => Promise<{ id: string; minutes_file_sha256: string; status: string } | null>;
  upsertJournal: (entry: {
    club_id: string;
    season_id: string;
    approval_code: string;
    minutes_bucket_id: string;
    minutes_storage_path: string;
    expected_sha256: string;
    expected_size_bytes: number;
    state: JournalState;
  }) => Promise<{ id: string; state: JournalState; attempts: number }>;
  updateJournalState: (
    journalId: string,
    nextState: JournalState,
    opts?: { lastErrorCode?: string | null; approvalId?: string | null }
  ) => Promise<{ ok: boolean }>;
  uploadPdf: (bucket: string, path: string, bytes: Uint8Array) => Promise<{ ok: boolean; alreadyExists?: boolean; errorCode?: string }>;
  downloadPdf: (bucket: string, path: string) => Promise<{ ok: boolean; bytes?: Uint8Array; errorCode?: string }>;
  getStorageObjectMeta: (bucket: string, path: string) => Promise<StorageObjectRecord | null>;
  listBucketObjectsByPrefix?: (bucket: string, prefix: string) => Promise<string[]>;
  listAllReferencedPaths?: (bucket: string, clubId: string) => Promise<Set<string>>;
  claimOrphanCleanup: (
    bucket: string,
    path: string
  ) => Promise<{ can_delete_object: boolean; protected_by_approval_id: string | null }>;
  removeStorageObject: (bucket: string, path: string) => Promise<{ ok: boolean; errorCode?: string }>;
  insertInstitutionalApproval: (row: {
    club_id: string;
    season_id: string;
    approval_code: string;
    approving_body: string;
    approver_profile_id: string;
    approver_name_snapshot: string;
    approver_role_snapshot: string;
    resolution_date: string;
    minutes_bucket_id: string;
    minutes_storage_path: string;
    storage_object_id: string;
    storage_object_etag: string;
    minutes_file_sha256: string;
    minutes_file_size_bytes: number;
    verified_by_edge_at: string;
    verified_by_profile_id: string;
    status: 'VIGENTE';
  }) => Promise<{ ok: boolean; id?: string; errorCode?: string }>;
}

const IN_FLIGHT_APPROVAL_KEYS = new Map<string, Promise<InstitutionalApprovalResult>>();

function computeSha256Hex(bytes: Uint8Array): string {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

function hasPdfMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

async function cleanupOrphanAtomically(
  bucket: string,
  storagePath: string,
  journalId: string | null,
  reasonCode: string,
  deps: InstitutionalApprovalDeps
): Promise<{ cleaned: boolean; protectedByApprovalId: string | null }> {
  // 1. Adquirir lock atómico y comprobar referencias en BD antes de tocar Storage (sin carrera)
  const claim = await deps.claimOrphanCleanup(bucket, storagePath);
  if (!claim.can_delete_object) {
    if (journalId) {
      await deps.updateJournalState(journalId, 'COMMITTED', {
        approvalId: claim.protected_by_approval_id,
        lastErrorCode: null,
      }).catch(() => {});
    }
    return { cleaned: false, protectedByApprovalId: claim.protected_by_approval_id };
  }

  if (journalId) {
    await deps.updateJournalState(journalId, 'CLEANUP_PENDING', { lastErrorCode: reasonCode }).catch(() => {});
  }

  const rm = await deps.removeStorageObject(bucket, storagePath);
  if (!rm.ok) {
    if (journalId) {
      await deps.updateJournalState(journalId, 'CLEANUP_PENDING', { lastErrorCode: 'ORPHAN_DELETE_FAILED' }).catch(() => {});
    }
    return { cleaned: false, protectedByApprovalId: null };
  }

  if (journalId) {
    await deps.updateJournalState(journalId, 'CLEANED', { lastErrorCode: reasonCode }).catch(() => {});
  }
  return { cleaned: true, protectedByApprovalId: null };
}

async function executeVerifyAndRegister(
  input: InstitutionalApprovalRequestInput,
  deps: InstitutionalApprovalDeps
): Promise<InstitutionalApprovalResult> {
  if (input.method !== 'POST') {
    return { status: 405, success: false, code: 'METHOD_NOT_ALLOWED' };
  }

  if (!input.actor || !UUID_RE.test(input.actor.userId) || !UUID_RE.test(input.actor.clubId)) {
    return { status: 401, success: false, code: 'UNAUTHENTICATED' };
  }

  const allRoles = [
    String(input.actor.role || '').toLowerCase(),
    ...(input.actor.roles || []).map((r) => String(r).toLowerCase()),
  ].filter(Boolean);
  const primaryInstitutionalRole = allRoles.find((r) => INSTITUTIONAL_ROLES.has(r));
  if (!primaryInstitutionalRole) {
    return { status: 403, success: false, code: 'FORBIDDEN_INSTITUTIONAL_ROLE_REQUIRED' };
  }

  if (!UUID_RE.test(input.seasonId) || input.seasonId === CLOSED_SEASON_ID) {
    return { status: 400, success: false, code: 'INVALID_OR_CLOSED_SEASON' };
  }

  const activeSeasonId = await deps.resolveActiveSeasonId(input.actor.clubId);
  if (!activeSeasonId || activeSeasonId !== input.seasonId) {
    return { status: 400, success: false, code: 'SEASON_NOT_ACTIVE' };
  }

  const cleanCode = String(input.approvalCode || '').trim();
  if (!APPROVAL_CODE_RE.test(cleanCode)) {
    return { status: 400, success: false, code: 'INVALID_APPROVAL_CODE' };
  }

  if (!ALLOWED_APPROVING_BODIES.has(input.approvingBody)) {
    return { status: 400, success: false, code: 'INVALID_APPROVING_BODY' };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.resolutionDate)) {
    return { status: 400, success: false, code: 'INVALID_RESOLUTION_DATE' };
  }
  const todayUtc = new Date().toISOString().slice(0, 10);
  if (input.resolutionDate > todayUtc) {
    return { status: 400, success: false, code: 'FUTURE_RESOLUTION_DATE' };
  }

  if (input.mimeType !== 'application/pdf') {
    return { status: 400, success: false, code: 'INVALID_PDF_MIME' };
  }
  if (!input.fileBytes || input.fileBytes.byteLength === 0 || input.fileBytes.byteLength > MAX_PDF_BYTES) {
    return { status: 400, success: false, code: 'INVALID_PDF_SIZE' };
  }
  if (!hasPdfMagicBytes(input.fileBytes)) {
    return { status: 400, success: false, code: 'INVALID_PDF_MAGIC_BYTES' };
  }

  const expectedSha256 = computeSha256Hex(input.fileBytes);
  const expectedSize = input.fileBytes.byteLength;
  const storagePath = `${input.actor.clubId}/${input.seasonId}/${cleanCode}_${expectedSha256}.pdf`;

  // 1. Idempotencia real antes de tocar Storage
  const existingApp = await deps.findApprovalByCode(input.actor.clubId, input.seasonId, cleanCode);
  if (existingApp) {
    if (timingSafeHexEqual(existingApp.minutes_file_sha256, expectedSha256)) {
      return {
        status: 200,
        success: true,
        code: 'IDEMPOTENT_REPLAY',
        idempotentReplay: true,
        approvalId: existingApp.id,
        sha256: expectedSha256,
        sizeBytes: expectedSize,
        storagePath,
      };
    }
    return { status: 409, success: false, code: 'APPROVAL_CODE_HASH_CONFLICT' };
  }

  // 2. Journal técnico con season_id (iniciado antes de subir a Storage)
  let journalId: string | null = null;
  try {
    const j = await deps.upsertJournal({
      club_id: input.actor.clubId,
      season_id: input.seasonId,
      approval_code: cleanCode,
      minutes_bucket_id: LEGAL_MINUTES_BUCKET,
      minutes_storage_path: storagePath,
      expected_sha256: expectedSha256,
      expected_size_bytes: expectedSize,
      state: 'INITIATED',
    });
    journalId = j.id;
  } catch {
    return { status: 500, success: false, code: 'JOURNAL_INIT_FAILED' };
  }

  // 3. Subida sin sobrescritura; si el mismo archivo ya existía de un intento previo incompleto,
  //    NO devuelve 409 injustificado: continúa a descarga + verificación criptográfica SHA-256.
  const uploadRes = await deps.uploadPdf(LEGAL_MINUTES_BUCKET, storagePath, input.fileBytes);
  if (!uploadRes.ok && !uploadRes.alreadyExists) {
    await deps.updateJournalState(journalId, 'FAILED', { lastErrorCode: 'STORAGE_UPLOAD_FAILED' }).catch(() => {});
    return { status: 502, success: false, code: 'STORAGE_UPLOAD_FAILED' };
  }

  // Actualizar journal a UPLOADED; si esta actualización falla, abortar y limpiar el objeto huérfano
  const markUploaded = await deps.updateJournalState(journalId, 'UPLOADED', { lastErrorCode: null }).catch(() => ({ ok: false }));
  if (!markUploaded.ok) {
    const clean = await cleanupOrphanAtomically(LEGAL_MINUTES_BUCKET, storagePath, journalId, 'JOURNAL_UPDATE_AFTER_UPLOAD_FAILED', deps);
    return {
      status: 500,
      success: false,
      code: 'JOURNAL_UPDATE_AFTER_UPLOAD_FAILED',
      orphanCleanupPending: !clean.cleaned && !clean.protectedByApprovalId,
    };
  }

  // 4. Re-descarga obligatoria y recálculo criptográfico SHA-256 sobre bytes almacenados
  const dlRes = await deps.downloadPdf(LEGAL_MINUTES_BUCKET, storagePath);
  if (!dlRes.ok || !dlRes.bytes) {
    const clean = await cleanupOrphanAtomically(LEGAL_MINUTES_BUCKET, storagePath, journalId, 'STORAGE_READBACK_FAILED', deps);
    return {
      status: 500,
      success: false,
      code: 'STORAGE_READBACK_FAILED',
      orphanCleanupPending: !clean.cleaned && !clean.protectedByApprovalId,
    };
  }

  const storedSha256 = computeSha256Hex(dlRes.bytes);
  if (dlRes.bytes.byteLength !== expectedSize || !timingSafeHexEqual(storedSha256, expectedSha256)) {
    const clean = await cleanupOrphanAtomically(LEGAL_MINUTES_BUCKET, storagePath, journalId, 'SHA256_INTEGRITY_MISMATCH', deps);
    return {
      status: 500,
      success: false,
      code: 'SHA256_INTEGRITY_MISMATCH',
      orphanCleanupPending: !clean.cleaned && !clean.protectedByApprovalId,
    };
  }

  // 5. Verificación de metadatos reales en storage.objects (eTag solo auxiliar, nunca prueba criptográfica)
  const objMeta = await deps.getStorageObjectMeta(LEGAL_MINUTES_BUCKET, storagePath);
  if (!objMeta || !objMeta.id || objMeta.bucket_id !== LEGAL_MINUTES_BUCKET || objMeta.name !== storagePath || objMeta.size !== expectedSize) {
    const clean = await cleanupOrphanAtomically(LEGAL_MINUTES_BUCKET, storagePath, journalId, 'STORAGE_METADATA_MISMATCH', deps);
    return {
      status: 500,
      success: false,
      code: 'STORAGE_METADATA_MISMATCH',
      orphanCleanupPending: !clean.cleaned && !clean.protectedByApprovalId,
    };
  }

  await deps.updateJournalState(journalId, 'VERIFIED', { lastErrorCode: null }).catch(() => {});

  // 6. INSERT en tabla inmutable de aprobaciones
  const insRes = await deps.insertInstitutionalApproval({
    club_id: input.actor.clubId,
    season_id: input.seasonId,
    approval_code: cleanCode,
    approving_body: input.approvingBody,
    approver_profile_id: input.actor.userId,
    approver_name_snapshot: input.actor.fullName,
    approver_role_snapshot: primaryInstitutionalRole,
    resolution_date: input.resolutionDate,
    minutes_bucket_id: LEGAL_MINUTES_BUCKET,
    minutes_storage_path: storagePath,
    storage_object_id: objMeta.id,
    storage_object_etag: objMeta.etag || 'none',
    minutes_file_sha256: storedSha256,
    minutes_file_size_bytes: expectedSize,
    verified_by_edge_at: new Date().toISOString(),
    verified_by_profile_id: input.actor.userId,
    status: 'VIGENTE',
  });

  if (!insRes.ok || !insRes.id) {
    // Re-comprobar idempotencia si fue carrera con otra instancia que ya commiteó el mismo acta
    const afterConflict = await deps.findApprovalByCode(input.actor.clubId, input.seasonId, cleanCode);
    if (afterConflict && timingSafeHexEqual(afterConflict.minutes_file_sha256, expectedSha256)) {
      await deps.updateJournalState(journalId, 'COMMITTED', { approvalId: afterConflict.id }).catch(() => {});
      return {
        status: 200,
        success: true,
        code: 'IDEMPOTENT_REPLAY',
        idempotentReplay: true,
        approvalId: afterConflict.id,
        sha256: expectedSha256,
        sizeBytes: expectedSize,
        storagePath,
      };
    }

    const clean = await cleanupOrphanAtomically(LEGAL_MINUTES_BUCKET, storagePath, journalId, 'APPROVAL_DB_INSERT_FAILED', deps);
    return {
      status: 500,
      success: false,
      code: 'APPROVAL_DB_INSERT_FAILED',
      orphanCleanupPending: !clean.cleaned && !clean.protectedByApprovalId,
    };
  }

  await deps.updateJournalState(journalId, 'COMMITTED', { approvalId: insRes.id, lastErrorCode: null }).catch(() => {});

  return {
    status: 201,
    success: true,
    code: 'APPROVAL_VERIFIED_AND_REGISTERED',
    idempotentReplay: false,
    approvalId: insRes.id,
    sha256: storedSha256,
    sizeBytes: expectedSize,
    storagePath,
  };
}

/**
 * Punto de entrada con serialización en vuelo por (clubId, seasonId, approvalCode):
 * dos cargas simultáneas del mismo acta ejecutan una única subida y la segunda recibe replay idempotente.
 */
export async function verifyAndRegisterInstitutionalApprovalCore(
  input: InstitutionalApprovalRequestInput,
  deps: InstitutionalApprovalDeps
): Promise<InstitutionalApprovalResult> {
  if (input.method !== 'POST' || !input.actor) {
    return executeVerifyAndRegister(input, deps);
  }
  const cleanCode = String(input.approvalCode || '').trim();
  const lockKey = `${input.actor.clubId}:${input.seasonId}:${cleanCode}`;
  const inFlight = IN_FLIGHT_APPROVAL_KEYS.get(lockKey);

  if (inFlight) {
    const firstResult = await inFlight;
    if (firstResult.success && firstResult.sha256) {
      const incomingSha = input.fileBytes ? computeSha256Hex(input.fileBytes) : '';
      if (timingSafeHexEqual(firstResult.sha256, incomingSha)) {
        return {
          ...firstResult,
          status: 200,
          code: 'IDEMPOTENT_REPLAY',
          idempotentReplay: true,
        };
      }
      return { status: 409, success: false, code: 'APPROVAL_CODE_HASH_CONFLICT' };
    }
    return executeVerifyAndRegister(input, deps);
  }

  const promise = executeVerifyAndRegister(input, deps).finally(() => {
    IN_FLIGHT_APPROVAL_KEYS.delete(lockKey);
  });
  IN_FLIGHT_APPROVAL_KEYS.set(lockKey, promise);
  return promise;
}

/**
 * Conciliador de objetos huérfanos en club-legal-minutes:
 * localiza objetos NO referenciados en club_hooper_rpe_institutional_approvals incluso si
 * falló una actualización previa del journal, y los elimina solo tras claimOrphanCleanup atómico.
 */
export async function recoverOrphanInstitutionalObjectsCore(
  params: { clubId: string; seasonId: string },
  deps: InstitutionalApprovalDeps
): Promise<{ scanned: number; cleaned: number; protectedCount: number; failed: number }> {
  if (!deps.listBucketObjectsByPrefix || !deps.listAllReferencedPaths) {
    return { scanned: 0, cleaned: 0, protectedCount: 0, failed: 0 };
  }
  const prefix = `${params.clubId}/${params.seasonId}/`;
  const [objects, referenced] = await Promise.all([
    deps.listBucketObjectsByPrefix(LEGAL_MINUTES_BUCKET, prefix),
    deps.listAllReferencedPaths(LEGAL_MINUTES_BUCKET, params.clubId),
  ]);

  let cleaned = 0;
  let protectedCount = 0;
  let failed = 0;

  for (const path of objects) {
    if (referenced.has(path)) {
      protectedCount += 1;
      continue;
    }
    const res = await cleanupOrphanAtomically(LEGAL_MINUTES_BUCKET, path, null, 'RECONCILED_ORPHAN', deps);
    if (res.protectedByApprovalId) {
      protectedCount += 1;
    } else if (res.cleaned) {
      cleaned += 1;
    } else {
      failed += 1;
    }
  }

  return { scanned: objects.length, cleaned, protectedCount, failed };
}
