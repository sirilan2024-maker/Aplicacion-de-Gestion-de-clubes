/**
 * Núcleo puro ejecutable en servidor y pruebas runtime de autorización clínica individual.
 * Invocado desde `clinical-coach-permissions.ts` (server-only).
 */

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ACTIVE_SEASON_ID_CORE = '663ed6ef-1dab-4350-9489-ed50f9e9ac15';
export const CLOSED_SEASON_ID_CORE = '584f508a-fc1a-4339-b5b2-4296ffde2f4c';
const CLOSED_SEASON_ID = CLOSED_SEASON_ID_CORE;

export const CLINICAL_PERMISSION_ADMIN_GRANTOR_ROLES_CORE = new Set<string>([
  'admin',
  'superadmin',
  'administrador',
  'admin_club',
]);

export const CLINICAL_STAFF_ROLES_CORE = new Set<string>([
  'fisio',
  'medico',
  'preparador_fisico',
]);

export const COACH_ONLY_ROLES_CORE = new Set<string>(['coach', 'entrenador', 'delegado']);

export function isValidUuidCore(val: unknown): val is string {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

export interface ClinicalAuthContextLike {
  user?: { id?: string | null } | null;
  profile?: {
    club_id?: string | null;
    role?: string | null;
    roles?: string[] | null;
  } | null;
  isImpersonating?: boolean;
  impersonatedPlayerId?: string | null;
}

export interface ClinicalAccessDecision {
  allowed: boolean;
  accessLevel: 'full_clinical' | 'operational_only' | 'denied';
  player?: { id: string; club_id: string; team_id: string | null };
  permission?: any;
  reason?: string;
}

function getAllNormalizedRoles(ctx: ClinicalAuthContextLike): string[] {
  const raw = [ctx.profile?.role, ...(ctx.profile?.roles || [])];
  return Array.from(
    new Set(raw.filter(Boolean).map((r) => String(r).toLowerCase().trim()))
  );
}

export async function authorizePlayerClinicalAccessCore(params: {
  adminClient: any;
  context: ClinicalAuthContextLike | null;
  playerId: string;
  mode: 'read' | 'write';
  checkCoachAssigned?: (args: {
    adminClient: any;
    clubId: string;
    coachUserId: string;
    playerId: string;
    playerTeamId?: string | null;
  }) => Promise<boolean>;
}): Promise<ClinicalAccessDecision> {
  const { adminClient, context, playerId, mode, checkCoachAssigned } = params;

  if (!context || !context.user || !isValidUuidCore(context.user.id)) {
    return { allowed: false, accessLevel: 'denied', reason: 'No autenticado' };
  }

  const clubId = context.profile?.club_id;
  if (!isValidUuidCore(clubId)) {
    return { allowed: false, accessLevel: 'denied', reason: 'Usuario sin club válido asignado' };
  }

  if (!isValidUuidCore(playerId)) {
    return { allowed: false, accessLevel: 'denied', reason: 'Identificador de jugador inválido' };
  }

  const { data: player, error: pErr } = await adminClient
    .from('players')
    .select('id, club_id, team_id, user_auth_id, tutor_id')
    .eq('id', playerId)
    .maybeSingle();

  if (pErr || !player) {
    return { allowed: false, accessLevel: 'denied', reason: 'Jugador no encontrado' };
  }

  if (player.club_id !== clubId) {
    return {
      allowed: false,
      accessLevel: 'denied',
      reason: 'Acceso no autorizado: el jugador pertenece a otro club',
    };
  }

  const allRoles = getAllNormalizedRoles(context);
  const isClinicalStaff = allRoles.some((r) => CLINICAL_STAFF_ROLES_CORE.has(r));

  if (isClinicalStaff) {
    return {
      allowed: true,
      accessLevel: 'full_clinical',
      player: { id: player.id, club_id: player.club_id, team_id: player.team_id },
    };
  }

  if (mode === 'write') {
    return {
      allowed: false,
      accessLevel: 'denied',
      reason:
        'Permisos insuficientes: solo el personal clínico autorizado (fisio, médico o preparador físico) puede registrar o modificar información clínica.',
    };
  }

  // Modo lectura: propio jugador únicamente.
  // IMPORTANTE: players.tutor_id por sí solo NO concede acceso a datos médicos ni acredita tutela legal.
  // Tampoco se consulta player_tutors.verified_at ni se concede acceso clínico por relaciones no verificadas.
  const isSelfOrSimulated =
    player.user_auth_id === context.user.id ||
    (Boolean(context.isImpersonating) && context.impersonatedPlayerId === playerId);
  if (isSelfOrSimulated) {
    return {
      allowed: true,
      accessLevel: 'full_clinical',
      player: { id: player.id, club_id: player.club_id, team_id: player.team_id },
    };
  }

  // Permiso clínico expreso, individual y vigente (aplica a entrenadores y roles administrativos sin rol sanitario)
  const { data: permRow } = await adminClient
    .from('club_coach_clinical_access_permissions')
    .select(
      'id, club_id, season_id, player_id, coach_profile_id, granted_by, granted_at, status, revoked_by, revoked_at, scope_purpose, revocation_reason'
    )
    .eq('club_id', clubId)
    .eq('player_id', playerId)
    .eq('coach_profile_id', context.user.id)
    .maybeSingle();

  const hasActivePerm =
    Boolean(permRow) &&
    permRow.club_id === clubId &&
    permRow.player_id === playerId &&
    permRow.coach_profile_id === context.user.id &&
    permRow.season_id !== CLOSED_SEASON_ID &&
    permRow.status === 'active' &&
    permRow.revoked_at === null &&
    isValidUuidCore(permRow.granted_by) &&
    Boolean(permRow.granted_at) &&
    typeof permRow.scope_purpose === 'string' &&
    permRow.scope_purpose.trim().length >= 5;

  if (hasActivePerm) {
    return {
      allowed: true,
      accessLevel: 'full_clinical',
      player: { id: player.id, club_id: player.club_id, team_id: player.team_id },
      permission: permRow,
    };
  }

  // Entrenador asignado al equipo en 26/27 sin permiso clínico expreso -> solo disponibilidad operativa
  const isCoachRole = allRoles.some((r) => COACH_ONLY_ROLES_CORE.has(r));
  if (isCoachRole && checkCoachAssigned) {
    const isAssigned = await checkCoachAssigned({
      adminClient,
      clubId,
      coachUserId: context.user.id,
      playerId,
      playerTeamId: player.team_id,
    });
    if (isAssigned) {
      return {
        allowed: true,
        accessLevel: 'operational_only',
        player: { id: player.id, club_id: player.club_id, team_id: player.team_id },
        reason: 'Sin permiso clínico expreso vigente: solo disponibilidad operativa.',
      };
    }
    return {
      allowed: false,
      accessLevel: 'denied',
      reason: 'No tienes permiso para acceder a jugadores de otros equipos.',
    };
  }

  return {
    allowed: false,
    accessLevel: 'denied',
    reason: 'No tienes autorización para consultar la información clínica de este jugador.',
  };
}

export interface ManageCoachClinicalPermissionCoreParams {
  playerId: string;
  coachProfileId: string;
  action: 'GRANT' | 'REVOKE';
  scopePurpose?: string;
  reason?: string;
  seasonId?: string;
}

export interface ManageCoachClinicalPermissionCoreResult {
  success: boolean;
  permission?: {
    id: string;
    clubId: string;
    seasonId: string;
    playerId: string;
    coachProfileId: string;
    grantedBy: string;
    grantedAt: string;
    status: 'active' | 'revoked';
    revokedBy: string | null;
    revokedAt: string | null;
    scopePurpose: string;
    revocationReason: string | null;
  };
  auditEntry?: {
    id: string;
    permissionId: string;
    clubId: string;
    seasonId: string;
    playerId: string;
    coachProfileId: string;
    actionType: 'GRANTED' | 'REVOKED';
    actorProfileId: string;
    actorName: string;
    actorRole: string;
    scopePurpose: string;
    reason: string | null;
    createdAt: string;
  };
  error?: string;
}

/**
 * Ejecuta la concesión o revocación de permisos clínicos y su auditoría inmutable
 * en una ÚNICA transacción de base de datos mediante la RPC
 * `public.manage_coach_clinical_permission_with_audit`, invocada exclusivamente
 * con el cliente autenticado (JWT del administrador) y nunca con `service_role`.
 */
export async function executeManageCoachClinicalPermission(
  params: ManageCoachClinicalPermissionCoreParams,
  deps: {
    getAuthenticatedContext: () => Promise<{ context: any | null; error?: string }>;
    createAdminClient: () => any;
    createServerClient: () => Promise<any>;
  }
): Promise<ManageCoachClinicalPermissionCoreResult> {
  try {
    const { context, error: authErr } = await deps.getAuthenticatedContext();
    if (authErr || !context || !context.user || !isValidUuidCore(context.user.id)) {
      return { success: false, error: authErr || 'No autenticado' };
    }

    const clubId = context.profile?.club_id;
    if (!isValidUuidCore(clubId)) {
      return { success: false, error: 'Usuario sin club válido asignado.' };
    }

    const allRoles = getAllNormalizedRoles(context);
    const isAdmin = allRoles.some((r) => CLINICAL_PERMISSION_ADMIN_GRANTOR_ROLES_CORE.has(r));
    if (!isAdmin) {
      return {
        success: false,
        error: 'Acceso denegado: solo el administrador del club puede conceder o revocar permisos clínicos expresos.',
      };
    }

    const {
      playerId,
      coachProfileId,
      action,
      scopePurpose,
      reason,
      seasonId = ACTIVE_SEASON_ID_CORE,
    } = params;

    if (!isValidUuidCore(playerId) || !isValidUuidCore(coachProfileId) || !isValidUuidCore(seasonId)) {
      return { success: false, error: 'Identificadores de jugador, entrenador o temporada inválidos.' };
    }
    if (seasonId === CLOSED_SEASON_ID_CORE) {
      return { success: false, error: 'No se pueden gestionar permisos en la temporada archivada 25/26.' };
    }
    if (action !== 'GRANT' && action !== 'REVOKE') {
      return { success: false, error: 'Acción inválida: debe ser GRANT o REVOKE.' };
    }

    const cleanScope = (scopePurpose || '').trim();
    if (action === 'GRANT' && cleanScope.length < 5) {
      return {
        success: false,
        error: 'Debe especificar el alcance o finalidad del permiso clínico (mínimo 5 caracteres).',
      };
    }

    // 1. Verificar pertenencia al club del administrador (solo lectura) antes de invocar la RPC
    const adminClient = deps.createAdminClient();
    const [{ data: player, error: playerErr }, { data: coachProfile, error: coachErr }] = await Promise.all([
      adminClient.from('players').select('id, club_id').eq('id', playerId).maybeSingle(),
      adminClient.from('profiles').select('id, club_id, role, roles').eq('id', coachProfileId).maybeSingle(),
    ]);

    if (playerErr || !player || player.club_id !== clubId) {
      return { success: false, error: 'El jugador indicado no pertenece a tu club.' };
    }

    if (coachErr || !coachProfile || coachProfile.club_id !== clubId) {
      return { success: false, error: 'El entrenador indicado no pertenece a tu club.' };
    }

    const coachNormalizedRoles = Array.from(
      new Set(
        [
          coachProfile.role,
          ...(Array.isArray(coachProfile.roles) ? coachProfile.roles : []),
        ]
          .filter(Boolean)
          .map((r: unknown) => String(r).toLowerCase().trim())
      )
    );
    const hasAllowedCoachRecipientRole = coachNormalizedRoles.some((r) =>
      COACH_ONLY_ROLES_CORE.has(r)
    );
    if (!hasAllowedCoachRecipientRole) {
      return {
        success: false,
        error:
          'El destinatario no tiene rol de entrenador autorizado (debe tener rol coach, entrenador o delegado).',
      };
    }

    // 2. Obtener el cliente SSR autenticado con el JWT del administrador (NUNCA service_role)
    const serverClient = await deps.createServerClient();
    if (!serverClient || typeof serverClient.rpc !== 'function') {
      return {
        success: false,
        error: 'No se pudo inicializar el cliente autenticado del administrador para ejecutar la RPC.',
      };
    }

    if (serverClient.auth && typeof serverClient.auth.getUser === 'function') {
      const { data: jwtData, error: jwtErr } = await serverClient.auth.getUser();
      const jwtUserId = jwtData?.user?.id;
      if (jwtErr || !isValidUuidCore(jwtUserId) || jwtUserId !== context.user.id) {
        return {
          success: false,
          error: 'Acceso denegado: la sesión JWT autenticada no coincide con el administrador solicitante.',
        };
      }
    }

    const cleanReason = reason?.trim() || null;

    // 3. Ejecutar permiso + auditoría inmutable en una ÚNICA transacción de BD vía RPC
    const { data: rpcData, error: rpcError } = await serverClient.rpc(
      'manage_coach_clinical_permission_with_audit',
      {
        p_player_id: playerId,
        p_coach_profile_id: coachProfileId,
        p_action: action,
        p_scope_purpose: action === 'GRANT' ? cleanScope : cleanScope || 'Revocación administrativa',
        p_reason: cleanReason,
        p_season_id: seasonId,
      }
    );

    if (rpcError || !rpcData || rpcData.success !== true || !isValidUuidCore(rpcData.permissionId)) {
      return {
        success: false,
        error:
          rpcError?.message ||
          'La operación transaccional de permiso clínico y auditoría falló y fue revertida.',
      };
    }

    const permissionId: string = rpcData.permissionId;
    const txTimestamp: string =
      typeof rpcData.timestamp === 'string' && rpcData.timestamp
        ? rpcData.timestamp
        : new Date().toISOString();

    // 4. Lectura de confirmación del permiso y asiento de auditoría recién confirmados en la transacción
    const [{ data: permRow }, { data: auditRows }] = await Promise.all([
      adminClient
        .from('club_coach_clinical_access_permissions')
        .select(
          'id, club_id, season_id, player_id, coach_profile_id, granted_by, granted_at, status, revoked_by, revoked_at, scope_purpose, revocation_reason'
        )
        .eq('id', permissionId)
        .maybeSingle(),
      adminClient
        .from('club_coach_clinical_access_audit')
        .select(
          'id, permission_id, club_id, season_id, player_id, coach_profile_id, action_type, actor_profile_id, actor_name, actor_role, scope_purpose, reason, created_at'
        )
        .eq('permission_id', permissionId)
        .eq('action_type', action === 'GRANT' ? 'GRANTED' : 'REVOKED')
        .order('created_at', { ascending: false })
        .limit(1),
    ]);

    const latestAudit = Array.isArray(auditRows) ? auditRows[0] : null;
    const actorName =
      `${context.profile?.first_name || ''} ${context.profile?.last_name || ''}`.trim() ||
      context.user.email ||
      'Administrador';
    const actorRole = context.profile?.role || 'admin';

    return {
      success: true,
      permission: permRow
        ? {
            id: permRow.id,
            clubId: permRow.club_id,
            seasonId: permRow.season_id,
            playerId: permRow.player_id,
            coachProfileId: permRow.coach_profile_id,
            grantedBy: permRow.granted_by,
            grantedAt: permRow.granted_at,
            status: permRow.status,
            revokedBy: permRow.revoked_by,
            revokedAt: permRow.revoked_at,
            scopePurpose: permRow.scope_purpose,
            revocationReason: permRow.revocation_reason,
          }
        : {
            id: permissionId,
            clubId,
            seasonId,
            playerId,
            coachProfileId,
            grantedBy: context.user.id,
            grantedAt: txTimestamp,
            status: action === 'GRANT' ? 'active' : 'revoked',
            revokedBy: action === 'REVOKE' ? context.user.id : null,
            revokedAt: action === 'REVOKE' ? txTimestamp : null,
            scopePurpose: cleanScope,
            revocationReason: action === 'REVOKE' ? cleanReason || 'Revocación administrativa expresa' : null,
          },
      auditEntry: latestAudit
        ? {
            id: latestAudit.id,
            permissionId: latestAudit.permission_id,
            clubId: latestAudit.club_id,
            seasonId: latestAudit.season_id,
            playerId: latestAudit.player_id,
            coachProfileId: latestAudit.coach_profile_id,
            actionType: latestAudit.action_type,
            actorProfileId: latestAudit.actor_profile_id,
            actorName: latestAudit.actor_name,
            actorRole: latestAudit.actor_role,
            scopePurpose: latestAudit.scope_purpose,
            reason: latestAudit.reason,
            createdAt: latestAudit.created_at,
          }
        : {
            id: permissionId,
            permissionId,
            clubId,
            seasonId,
            playerId,
            coachProfileId,
            actionType: action === 'GRANT' ? 'GRANTED' : 'REVOKED',
            actorProfileId: context.user.id,
            actorName,
            actorRole,
            scopePurpose: cleanScope,
            reason: cleanReason,
            createdAt: txTimestamp,
          },
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Error al gestionar el permiso clínico expreso del entrenador.',
    };
  }
}
