'use server'

import { createClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { getAuthenticatedContext, ADMIN_ROLES, SUPER_ADMIN_ROLES, canUserManageClubStaff, canUserUpdateStaffProfile, getEffectiveSelectedSeasonId } from "@/lib/auth-helpers"
import { fetchLatestStandingsForGroups, getMatchPositions } from "@/lib/ffcv/standings-helper"

export async function updateUserRoleAction(userId: string, newRole: string) {
  const { context, error: authError } = await getAuthenticatedContext()
  if (!context || authError) {
    return { success: false, error: authError || 'No autenticado' }
  }

  const allRoles = Array.from(new Set([context.profile.role, ...(context.profile.roles || [])])).filter(Boolean);
  if (!allRoles.some((r) => SUPER_ADMIN_ROLES.includes(r))) {
    return { success: false, error: 'Solo los administradores generales pueden cambiar roles' }
  }

  const { createAdminClient } = await import('@/lib/supabase/admin')
  const adminClient = createAdminClient()

  const access = await canUserManageClubStaff(adminClient, context, userId)
  if (!access.allowed) {
    return { success: false, error: access.reason || 'No autorizado para modificar este usuario' }
  }

  // Update the user's role scoped to the user and club
  const { error } = await adminClient
    .from("profiles")
    .update({ role: newRole })
    .eq("id", userId)
    .eq("club_id", context.profile.club_id)

  if (error) {
    console.error('Error updating role:', error)
    return { success: false, error: error.message }
  }

  revalidatePath("/dashboard/club/miembros")
  return { success: true }
}

export async function generateStaffInviteAction(role: string) {
  const { context, error: authError } = await getAuthenticatedContext()
  if (!context || authError) {
    return { success: false, error: authError || 'No autenticado' }
  }

  const allRoles = Array.from(new Set([context.profile.role, ...(context.profile.roles || [])])).filter(Boolean);
  if (!allRoles.some((r) => SUPER_ADMIN_ROLES.includes(r))) {
    return { success: false, error: 'Solo los administradores generales pueden generar invitaciones de staff' }
  }

  const { createAdminClient } = await import('@/lib/supabase/admin')
  const adminClient = createAdminClient()

  const { data: invite, error } = await adminClient
    .from("staff_invitations")
    .insert({
      club_id: context.profile.club_id,
      role: role,
      created_by: context.user.id
    })
    .select("token")
    .single()

  if (error || !invite) {
    console.error('Error creating invite:', error)
    return { success: false, error: 'Error al generar la invitación' }
  }

  return { success: true, token: invite.token }
}

export async function fetchClubPeopleWizardAction(clubId: string) {
  const { context, error: authError } = await getAuthenticatedContext()
  if (!context || authError || context.profile.club_id !== clubId) {
    return { players: [], coaches: [] }
  }

  const { createClient } = await import('@supabase/supabase-js')
  const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  
  const { data: players } = await supabaseAdmin
    .from('players')
    .select('id, first_name, last_name, team_id, birth_date')
    .eq('club_id', clubId)
    .neq('status', 'inactive')
    
  const { data: coaches } = await supabaseAdmin
    .from('profiles')
    .select('id, first_name, last_name')
    .eq('club_id', clubId)
    .in('role', ['entrenador', 'coach'])
    
  return { players: players || [], coaches: coaches || [] }
}

export async function assignStaffToTeamAction(staffId: string, teamIds: string[]) {
  const { context, error: authError } = await getAuthenticatedContext()
  if (!context || authError) {
    return { success: false, error: authError || 'No autenticado' }
  }

  if (!ADMIN_ROLES.includes(context.profile.role)) {
    return { success: false, error: 'No tienes permisos para asignar miembros del staff' }
  }

  const { createAdminClient } = await import('@/lib/supabase/admin')
  const adminClient = createAdminClient()

  const access = await canUserManageClubStaff(adminClient, context, staffId)
  if (!access.allowed) {
    return { success: false, error: access.reason || 'No autorizado para asignar este miembro de staff' }
  }

  // Siempre limpiamos las asignaciones anteriores en el club
  await adminClient.from('team_coaches').delete().eq('profile_id', staffId).eq('club_id', context.profile.club_id)

  if (teamIds && teamIds.length > 0) {
    // Validar el rol del miembro: SOLO roles de cuerpo técnico de campo/banquillo van a team_coaches
    const { data: staffProfile } = await adminClient
      .from('profiles')
      .select('role, roles')
      .eq('id', staffId)
      .maybeSingle()

    const benchRoles = ['entrenador', 'coach', 'delegado', 'utillero', 'preparador_fisico', 'segundo_entrenador']
    const userRoles = [staffProfile?.role, ...(staffProfile?.roles || [])].filter(Boolean).map((r: string) => r.toLowerCase())
    const isBenchStaff = userRoles.some((r: string) => benchRoles.includes(r))

    if (isBenchStaff) {
      // Validar que todos los equipos pertenezcan al club del administrador
      const { data: validTeams } = await adminClient
        .from('teams')
        .select('id')
        .in('id', teamIds)
        .eq('club_id', context.profile.club_id)

      const validTeamIds = (validTeams || []).map(t => t.id)
      if (validTeamIds.length !== teamIds.length) {
        return { success: false, error: 'Uno o más equipos seleccionados no pertenecen a tu club' }
      }

      const benchRoleFound = benchRoles.find(r => userRoles.includes(r)) || 'entrenador'
      const roleToUse = benchRoles.includes((staffProfile?.role || '').toLowerCase()) 
        ? (staffProfile?.role || 'Entrenador')
        : benchRoleFound
      const roleCapitalized = roleToUse.charAt(0).toUpperCase() + roleToUse.slice(1)
      const inserts = validTeamIds.map(id => ({
        profile_id: staffId, 
        team_id: id, 
        role: roleCapitalized,
        club_id: context.profile.club_id 
      }))

      const { error } = await adminClient.from('team_coaches').insert(inserts)
      if (error) return { success: false, error: error.message }
    }
  }
  
  revalidatePath("/dashboard/club/miembros")
  return { success: true }
}

export async function bulkCreateStaffInvitationsAction(
  clubId: string, 
  staffList: { first_name: string, last_name: string, role: string, team_id?: string }[]
) {
  const { context, error: authError } = await getAuthenticatedContext()
  if (!context || authError) {
    return { success: false, error: authError || 'No autenticado' }
  }

  if (!ADMIN_ROLES.includes(context.profile.role) || context.profile.club_id !== clubId) {
    return { success: false, error: 'No tienes permisos para invitar staff en este club' }
  }

  const { createAdminClient } = await import('@/lib/supabase/admin')
  const adminClient = createAdminClient()
  
  const invitationsToInsert = staffList.map(staff => {
    let sanitizedRole = staff.role.toLowerCase();
    if (!['admin', 'coordinador', 'entrenador'].includes(sanitizedRole)) {
      sanitizedRole = 'entrenador'; // Default fallback para delegados, etc.
    }
    
    const fullName = `${(staff as any).first_name || ''} ${(staff as any).last_name || ''}`.trim() || 'Staff Invitado';
    
    return {
      club_id: context.profile.club_id,
      role: sanitizedRole,
      team_id: staff.team_id || null,
      name: fullName
    };
  })

  const { data, error } = await adminClient
    .from('staff_invitations')
    .insert(invitationsToInsert)
    .select('id, token')

  if (error || !data) {
    console.error('[Bulk Staff Invite]', error)
    return { success: false, error: 'Error generando invitaciones de staff' }
  }

  const results = staffList.map((staff, index) => ({
    name: `${staff.first_name} ${staff.last_name}`.trim(),
    role: staff.role,
    token: data[index].token
  }))

  return { success: true, invitations: results }
}


export async function getPendingStaffInvitationsAction(clubId: string) {
  const { context, error: authError } = await getAuthenticatedContext()
  if (!context || authError) {
    return { success: false, error: authError || 'No autenticado' }
  }

  if (!ADMIN_ROLES.includes(context.profile.role) || context.profile.club_id !== clubId) {
    return { success: false, error: 'No tienes permisos para consultar las invitaciones de este club' }
  }

  const { createAdminClient } = await import('@/lib/supabase/admin')
  const adminClient = createAdminClient()

  const { data, error } = await adminClient
    .from('staff_invitations')
    .select(`
      id, role, token, created_at, team_id, name,
      teams (name, color)
    `)
    .eq('club_id', clubId)
    .eq('used', false)

  if (error) {
    console.error('[getPendingStaffInvitationsAction]', error)
    return { success: false, error: error.message }
  }

  return { success: true, data }
}


export async function updateStaffProfileAction(staffId: string, data: { phone: string, dni: string, birth_date: string, license_number: string, first_name?: string, last_name?: string, email?: string, avatar_url?: string }) {

  const { context, error: authError } = await getAuthenticatedContext();
  if (!context || authError) {
    return { success: false, error: authError || "No autenticado" };
  }

  const { createAdminClient } = await import('@/lib/supabase/admin');
  const adminClient = createAdminClient();

  const access = await canUserUpdateStaffProfile(adminClient, context, staffId);
  if (!access.allowed) {
    return { success: false, error: access.reason || "No tienes permisos para modificar este perfil de staff" };
  }

  const payload: any = {
    phone: data.phone || null,
    dni: data.dni || null,
    birth_date: data.birth_date || null,
    license_number: data.license_number || null
  };
  
  if (data.first_name !== undefined) payload.first_name = data.first_name;
  if (data.last_name !== undefined) payload.last_name = data.last_name;
  if (data.email !== undefined) payload.email = data.email;
  if (data.avatar_url !== undefined) payload.avatar_url = data.avatar_url;

  const { error } = await adminClient
    .from('profiles')
    .update(payload)
    .eq('id', staffId)
    .eq('club_id', context.profile.club_id);

  if (error) {
    return { success: false, error: error.message };
  }

  // Update Auth email if provided
  if (data.email) {
    const { error: authErr } = await adminClient.auth.admin.updateUserById(staffId, { email: data.email });
    if (authErr) {
      return { success: false, error: authErr.message };
    }
  }

  return { success: true };
}

export async function updateStaffAvatarAction(staffId: string, avatarUrl: string) {
  const { context, error: authError } = await getAuthenticatedContext();
  if (!context || authError) {
    return { success: false, error: authError || "No autenticado" };
  }

  const { createAdminClient } = await import('@/lib/supabase/admin');
  const adminClient = createAdminClient();

  const access = await canUserUpdateStaffProfile(adminClient, context, staffId);
  if (!access.allowed) {
    return { success: false, error: access.reason || "No tienes permisos para modificar este perfil de staff" };
  }

  const { error } = await adminClient
    .from('profiles')
    .update({ avatar_url: avatarUrl })
    .eq('id', staffId)
    .eq('club_id', context.profile.club_id);

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true };
}


export async function removeStaffFromClubAction(staffId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'No autenticado' }

  // Verify the current user is admin
  const { data: currentProfile } = await supabase.from("profiles").select("role, club_id").eq("id", user.id).single()
  if (currentProfile?.role !== 'admin') {
    return { success: false, error: 'No tienes permisos para realizar esta acción' }
  }

  // 1. Desasignar de cualquier equipo (usamos adminClient por si RLS bloquea update en teams)
  const { createAdminClient } = await import('@/lib/supabase/admin')
  const adminClient = createAdminClient()
  await adminClient.from("team_coaches").delete().eq("profile_id", staffId)

  // 2. Quitar del club
  const { error } = await adminClient
    .from("profiles")
    .update({ club_id: null, role: 'coach' })
    .eq("id", staffId)
    .eq("club_id", currentProfile.club_id) // Check de seguridad

  if (error) {
    return { success: false, error: error.message }
  }

  revalidatePath("/dashboard/club/miembros")
  return { success: true }
}

export async function cancelStaffInvitationAction(invitationId: string) {
  const { context, error: authError } = await getAuthenticatedContext()
  if (!context || authError) {
    return { success: false, error: authError || 'No autenticado' }
  }

  if (!ADMIN_ROLES.includes(context.profile.role)) {
    return { success: false, error: 'No tienes permisos para realizar esta acción' }
  }

  const { createAdminClient } = await import('@/lib/supabase/admin')
  const adminClient = createAdminClient()
  
  const { error } = await adminClient
    .from('staff_invitations')
    .delete()
    .eq('id', invitationId)
    .eq('club_id', context.profile.club_id)
  
  if (error) {
    return { success: false, error: error.message }
  }

  revalidatePath("/dashboard/club/miembros")
  return { success: true }
}

export async function updateUserRolesAction(userId: string, activeRole: string, rolesList: string[]) {
  const { context, error: authError } = await getAuthenticatedContext()
  if (!context || authError) {
    return { success: false, error: authError || 'No autenticado' }
  }

  if (!ADMIN_ROLES.includes(context.profile.role)) {
    return { success: false, error: 'No tienes permisos para realizar esta acción' }
  }

  const { createAdminClient } = await import('@/lib/supabase/admin')
  const adminClient = createAdminClient()

  const access = await canUserManageClubStaff(adminClient, context, userId)
  if (!access.allowed) {
    return { success: false, error: access.reason || 'No autorizado para modificar este usuario' }
  }

  const { error } = await adminClient
    .from("profiles")
    .update({ 
      role: activeRole,
      roles: rolesList
    })
    .eq("id", userId)
    .eq("club_id", context.profile.club_id)

  if (error) {
    console.error('Error updating user roles:', error)
    return { success: false, error: error.message }
  }

  // FASE 3: Auditoría Interna de Control de Roles
  await adminClient.from("auditoria_roles").insert({
    admin_id: context.user.id,
    usuario_afectado_id: userId,
    rol_anterior: context.profile.role || 'unknown',
    rol_nuevo: activeRole
  })

  revalidatePath("/dashboard/club/miembros")
  return { success: true }
}

export async function switchActiveRoleAction(selectedRole: string) {
  const { context, error: authError } = await getAuthenticatedContext()
  if (!context || authError) {
    return { success: false, error: authError || 'No autenticado' }
  }

  const roles = context.profile.roles || [context.profile.role]
  if (!roles.includes(selectedRole)) {
    return { success: false, error: 'No tienes este rol asignado' }
  }

  const { createAdminClient } = await import('@/lib/supabase/admin')
  const adminClient = createAdminClient()

  const { error } = await adminClient
    .from("profiles")
    .update({ role: selectedRole })
    .eq("id", context.user.id)

  if (error) {
    console.error('Error switching role:', error)
    return { success: false, error: error.message }
  }

  return { success: true }
}

export async function updateClubSettingsAction(clubId: string, formData: FormData) {
  const { context, error: authError } = await getAuthenticatedContext()
  if (!context || authError) {
    return { success: false, error: authError || 'No autenticado' }
  }

  if (!ADMIN_ROLES.includes(context.profile.role) || context.profile.club_id !== clubId) {
    return { success: false, error: 'No tienes permisos para modificar la configuración de este club' }
  }

  const { createAdminClient } = await import('@/lib/supabase/admin');
  const adminClient = createAdminClient();
  const name = formData.get('name') as string;
  const file = formData.get('logo') as File | null;
  let logo_url = formData.get('currentLogoUrl') as string | null;

  if (file && file.size > 0) {
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const fileExt = file.name.split('.').pop() || 'png';
    const fileName = `club-${clubId}-${Date.now()}.${fileExt}`;
    const filePath = `clubs/${fileName}`;
    
    const { error: uploadError } = await adminClient.storage
      .from('avatars')
      .upload(filePath, buffer, { contentType: file.type, upsert: true });
      
    if (uploadError) return { success: false, error: 'Error subiendo archivo: ' + uploadError.message };
    
    const { data: { publicUrl } } = adminClient.storage.from('avatars').getPublicUrl(filePath);
    logo_url = publicUrl;
  }
  
  const updateData: any = { name: name };
  if (logo_url) updateData.logo_url = logo_url;
  
  const { error } = await adminClient.from('clubs').update(updateData).eq('id', clubId);
  if (error) return { success: false, error: 'Error actualizando club: ' + error.message };
  
  return { success: true, logo_url };
}

export async function getClubInfoAction(clubId: string) {
  const { createAdminClient } = await import('@/lib/supabase/admin');
  const adminClient = createAdminClient();
  const { data, error } = await adminClient.from('clubs').select('id, name, logo_url').eq('id', clubId).single();
  if (error) return null;
  return data;
}

export async function getClubSepaAction(clubId?: string) {
  const { context, error: authError } = await getAuthenticatedContext();
  if (!context || authError) {
    return { success: false, error: authError || 'No autenticado' };
  }

  const targetClubId = clubId || context.profile.club_id;
  const allRoles = Array.from(new Set([context.profile.role, ...(context.profile.roles || [])])).filter(Boolean);
  if (!allRoles.some((r) => SUPER_ADMIN_ROLES.includes(r)) || context.profile.club_id !== targetClubId) {
    return { success: false, error: 'No tienes permisos para consultar los datos SEPA de este club' };
  }

  const { createAdminClient } = await import('@/lib/supabase/admin');
  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from('clubs')
    .select('id, sepa_creditor_id, sepa_iban')
    .eq('id', targetClubId)
    .single();

  if (error || !data) {
    return { success: false, error: 'Club no encontrado' };
  }

  return {
    success: true,
    data: {
      sepa_creditor_id: data.sepa_creditor_id || '',
      sepa_iban: data.sepa_iban || ''
    }
  };
}

export async function updateClubSepaAction({
  clubId,
  sepaCreditorId,
  sepaIban,
}: {
  clubId?: string;
  sepaCreditorId: string;
  sepaIban: string;
}) {
  const { context, error: authError } = await getAuthenticatedContext();
  if (!context || authError) {
    return { success: false, error: authError || 'No autenticado' };
  }

  const targetClubId = clubId || context.profile.club_id;
  const allRoles = Array.from(new Set([context.profile.role, ...(context.profile.roles || [])])).filter(Boolean);
  if (!allRoles.some((r) => SUPER_ADMIN_ROLES.includes(r)) || context.profile.club_id !== targetClubId) {
    return { success: false, error: 'No tienes permisos para modificar la configuración SEPA de este club' };
  }

  // Sanitizar IBAN y Creditor ID sin exponer secretos en logs
  const cleanIban = sepaIban ? sepaIban.replace(/\s+/g, '').toUpperCase() : null;
  const cleanCreditorId = sepaCreditorId ? sepaCreditorId.trim().toUpperCase() : null;

  if (cleanIban && !/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(cleanIban)) {
    return { success: false, error: 'El formato del IBAN no es válido' };
  }

  const { createAdminClient } = await import('@/lib/supabase/admin');
  const adminClient = createAdminClient();

  const { error } = await adminClient
    .from('clubs')
    .update({
      sepa_creditor_id: cleanCreditorId,
      sepa_iban: cleanIban,
    })
    .eq('id', targetClubId);

  if (error) {
    console.error('[updateClubSepaAction] Error actualizando configuración bancaria del club');
    return { success: false, error: 'Error al actualizar datos SEPA del club' };
  }

  revalidatePath('/admin/configuracion');
  return { success: true };
}

// ─────────────────────────────────────────────────────────────────────────────
// P12: Panel Ejecutivo de Control del Club
// ─────────────────────────────────────────────────────────────────────────────

export interface ExecutiveDashboardData {
  club: {
    id: string;
    name: string;
    logoUrl?: string | null;
  };
  activeSeason: {
    id: string;
    name: string;
    isActive: boolean;
  };
  kpis: {
    activePlayers: number;
    activeTeams: number;
    pendingInscriptions: number;
    pendingFeesCount: number;
    pendingFeesAmount: number; // in €
    pendingSepaCount: number;
    pendingSepaAmount: number; // in €
  };
  alerts: {
    hasPendingInscriptions: boolean;
    pendingInscriptionsCount: number;
    hasPendingFees: boolean;
    pendingFeesCount: number;
    pendingFeesAmount: number;
    hasPendingSepaRemittances: boolean;
    pendingSepaCount: number;
    pendingSepaAmount: number;
    isSepaConfigured: boolean;
    apercibidosCount?: number;
    unreportedMatchesCount?: number;
    activeInjuriesCount?: number;
    unassignedFormalizedPlayersCount?: number;
    singleUnassignedPlayerId?: string | null;
  };
  sports: {
    totalPlayedMatches: number;
    wins: number;
    draws: number;
    losses: number;
    goalsFor: number;
    goalsAgainst: number;
    globalWinRate: number;
    points: number;
    possiblePoints: number;
    pointsPercentage: number;
    attendanceRate: number;
    topScorer?: {
      playerId: string;
      playerName: string;
      goals: number;
      teamName: string;
    } | null;
    topMinutes?: {
      playerId: string;
      playerName: string;
      minutesPlayed: number;
      teamName: string;
    } | null;
    teamStats?: Array<{
      teamId: string;
      teamName: string;
      teamCategory: string;
      competitionName?: string;
      groupName?: string;
      currentPosition?: number;
      totalTeamsInGroup?: number;
      matchesPlayed: number;
      wins: number;
      draws: number;
      losses: number;
      goalsFor: number;
      goalsAgainst: number;
      goalDiff: number;
      points: number;
      winRate: number;
    }>;
  };
  injuries: {
    activeInjuriesCount: number;
    activeInjuriesList: Array<{
      id: string;
      playerId: string;
      playerName: string;
      teamId?: string | null;
      teamName?: string | null;
      injuryType: string;
      bodyRegion?: string | null;
      bodyStructure?: string | null;
      laterality?: string | null;
      severity?: string | null;
      injuryDate: string;
      expectedReturnDate?: string | null;
      estimatedMinDays?: number | null;
      estimatedMaxDays?: number | null;
      rtsPhase?: string | null;
      status: string;
      mechanismDetails?: string | null;
      daysInjured?: number;
      daysRemaining?: number | null;
      formattedRecoveryTime?: string;
    }>;
  };
  economy: {
    totalPaidAmount: number;
    totalPendingAmount: number;
    sepaPendingCount: number;
    sepaPendingAmount: number;
    isSepaConfigured: boolean;
  };
  agenda: {
    activeTeams?: Array<{
      id: string;
      name: string;
      category?: string;
      color?: string;
    }>;
    weekBounds?: {
      weekStartYmd: string;
      weekEndYmd: string;
      satYmd: string;
    };
    upcomingMatches: Array<{
      id: string;
      teamId?: string;
      fechaHora: string;
      rivalNombre: string;
      lugar?: string;
      jornada?: number | string;
      esLocal?: boolean;
      estado?: string;
      tipoPartido?: string;
      resultadoPropio?: number | null;
      resultadoRival?: number | null;
      teamName: string;
      teamCategory?: string;
      teamColor?: string;
      teamPosition?: number | null;
      rivalPosition?: number | null;
      homePosition?: number | null;
      awayPosition?: number | null;
      equipacionAsignada?: string | null;
      equipacionPreparada?: boolean | null;
      rivalCamisetaColor?: string | null;
      conflictoEquipacion?: boolean | null;
    }>;
    upcomingTrainings: Array<{
      id: string;
      title: string;
      date: string;
      startTime?: string;
      endTime?: string;
      location?: string;
      teamName?: string;
      eventType?: string;
    }>;
  };
  communications: {
    activeChannelsCount: number;
    latestAnnouncement: {
      id: string;
      content: string;
      createdAt: string;
    } | null;
  };
  upcomingMatches: Array<{
    id: string;
    teamId?: string;
    fechaHora: string;
    rivalNombre: string;
    lugar?: string;
    jornada?: number | string;
    esLocal?: boolean;
    estado?: string;
    tipoPartido?: string;
    resultadoPropio?: number | null;
    resultadoRival?: number | null;
    teamName: string;
    teamCategory?: string;
    teamColor?: string;
    teamPosition?: number | null;
    rivalPosition?: number | null;
    homePosition?: number | null;
    awayPosition?: number | null;
    equipacionAsignada?: string | null;
    equipacionPreparada?: boolean | null;
    rivalCamisetaColor?: string | null;
    conflictoEquipacion?: boolean | null;
  }>;
}

function normalizeTeamMatchName(str: string): string {
  if (!str) return '';
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export async function getExecutiveDashboardAction(targetSeasonId?: string): Promise<{
  success: boolean;
  data?: ExecutiveDashboardData;
  error?: string;
}> {
  try {
    const { context, error: authError } = await getAuthenticatedContext();
    if (!context || authError) {
      return { success: false, error: authError || 'No autenticado' };
    }

    if (!ADMIN_ROLES.includes(context.profile.role)) {
      return { success: false, error: 'No tienes permisos administrativos para acceder al panel ejecutivo' };
    }

    const { createAdminClient } = await import('@/lib/supabase/admin');
    const adminClient = createAdminClient();
    const clubId = context.profile.club_id;

    // 1. Club Info
    const { data: club } = await adminClient
      .from('clubs')
      .select('id, name, logo_url, sepa_creditor_id, sepa_iban')
      .eq('id', clubId)
      .single();

    // 2. Temporada dinámica (targetSeasonId ?? cookie 'sporting_selected_season_id' ?? is_active = true)
    const { seasonId: resolvedSeasonId, seasonName: resolvedSeasonName, isActive: resolvedIsActive } = await getEffectiveSelectedSeasonId(
      adminClient,
      clubId,
      targetSeasonId
    );

    const activeSeason = {
      id: resolvedSeasonId,
      name: resolvedSeasonName || 'Temporada 2026/27',
      isActive: resolvedIsActive,
    };

    // Obtenemos los player_id pertenecientes a la temporada consultada y activos/pendientes en el club (igual que Miembros)
    let seasonalPlayerIds: string[] = [];
    if (resolvedSeasonId) {
      const { data: pshRows } = await adminClient
        .from('player_season_history')
        .select('player_id')
        .eq('season_id', resolvedSeasonId);
      const rawSeasonalIds = Array.from(new Set((pshRows || []).map(r => r.player_id).filter(Boolean)));

      if (rawSeasonalIds.length > 0) {
        const CHUNK_SIZE = 100;
        const activeIds: string[] = [];
        for (let i = 0; i < rawSeasonalIds.length; i += CHUNK_SIZE) {
          const chunk = rawSeasonalIds.slice(i, i + CHUNK_SIZE);
          const { data: activePlayersRows } = await adminClient
            .from('players')
            .select('id')
            .eq('club_id', clubId)
            .in('id', chunk)
            .in('status', ['active', 'activo', 'pending']);
          if (activePlayersRows) {
            activeIds.push(...activePlayersRows.map(p => p.id));
          }
        }
        seasonalPlayerIds = activeIds;
      }
    }

    // 3. Total active players (activos / pendientes en la temporada elegida)
    const activePlayersCount = seasonalPlayerIds.length;

    // 4. Equipos del club asignados a esta temporada
    let teamsQuery = adminClient
      .from('teams')
      .select('id, name, category, color, ffcv_group_id, ffcv_team_id, season_id')
      .eq('club_id', clubId);

    if (activeSeason.id) {
      teamsQuery = teamsQuery.eq('season_id', activeSeason.id);
    }

    const { data: rawTeams } = await teamsQuery;
    const teams = rawTeams || [];
    const federatedTeams = teams.filter(t => Boolean(t.ffcv_group_id));
    const activeTeamsCount = teams.filter(t => t.season_id === activeSeason.id).length;

    // 5. Pending inscriptions in Secretaría (jugadores en estado de inscripción vinculados a la temporada)
    let pendingInscriptionsCount = 0;
    if (seasonalPlayerIds.length > 0) {
      const { count: pendingInscCount } = await adminClient
        .from('players')
        .select('id', { count: 'exact', head: true })
        .eq('club_id', clubId)
        .in('id', seasonalPlayerIds)
        .in('registration_status', ['pending_revision', 'request_correction']);
      pendingInscriptionsCount = pendingInscCount || 0;
    }

    const unassignedFormalizedPlayersCount = 0;
    const singleUnassignedPlayerId = null;

    // 6. Fees in Tesorería
    // Obtener cuotas pendientes para el club
    const { data: rawFees } = await adminClient
      .from('fees')
      .select('id, amount_cents, amount_paid_cents, estado, payment_method')
      .eq('club_id', clubId);

    const feesList = rawFees || [];
    const pendingFeesList = feesList.filter(f => f.estado === 'pendiente' || f.estado === 'pending');
    const pendingFeesCount = pendingFeesList.length;
    const pendingFeesAmount = pendingFeesList.reduce((sum, f) => sum + (f.amount_cents || 0), 0) / 100;

    const pendingSepaList = pendingFeesList.filter(f => (f.payment_method || '').toLowerCase().includes('domicilia'));
    const pendingSepaCount = pendingSepaList.length;
    const pendingSepaAmount = pendingSepaList.reduce((sum, f) => sum + (f.amount_cents || 0), 0) / 100;
    const isSepaConfigured = Boolean(club?.sepa_creditor_id?.trim() && club?.sepa_iban?.trim());
    
    const paidFeesList = feesList.filter(f => f.estado === 'pagado' || f.estado === 'paid');
    const totalPaidAmount = paidFeesList.reduce((sum, f) => sum + (f.amount_paid_cents || f.amount_cents || 0), 0) / 100;

    // 7. Motor Estadístico Dinámico por Temporada
    const teamIds = teams.map(t => t.id);
    const { data: rawPartidos } = await adminClient
      .from('partidos')
      .select('id, estado, resultado_propio, resultado_rival, equipo_id, rival_nombre, lugar, fecha_hora, tipo_partido')
      .in('equipo_id', teamIds.length > 0 ? teamIds : ['00000000-0000-0000-0000-000000000000'])
      .neq('season_id', '584f508a-fc1a-4339-b5b2-4296ffde2f4c')
      .order('fecha_hora', { ascending: false });

    const allMatches = rawPartidos || [];
    // REGLA: Los partidos amistosos no computan para los registros, estadísticas ni clasificaciones de liga
    const playedMatches = allMatches.filter(p => 
      p.estado === 'Finalizado' &&
      p.resultado_propio !== null && 
      p.resultado_rival !== null && 
      p.tipo_partido !== 'amistoso'
    );

    let totalPlayedMatches = playedMatches.length;
    let wins = 0;
    let draws = 0;
    let losses = 0;
    let goalsFor = 0;
    let goalsAgainst = 0;

    const teamMatchMap = new Map<string, typeof playedMatches>();
    playedMatches.forEach(p => {
      const list = teamMatchMap.get(p.equipo_id) || [];
      list.push(p);
      teamMatchMap.set(p.equipo_id, list);

      goalsFor += p.resultado_propio || 0;
      goalsAgainst += p.resultado_rival || 0;
      if ((p.resultado_propio || 0) > (p.resultado_rival || 0)) wins++;
      else if ((p.resultado_propio || 0) === (p.resultado_rival || 0)) draws++;
      else losses++;
    });

    const teamStats: Array<{
      teamId: string;
      teamName: string;
      teamCategory: string;
      competitionName?: string;
      groupName?: string;
      currentPosition?: number;
      totalTeamsInGroup?: number;
      matchesPlayed: number;
      wins: number;
      draws: number;
      losses: number;
      goalsFor: number;
      goalsAgainst: number;
      goalDiff: number;
      points: number;
      winRate: number;
    }> = [];

    const groupIds = (federatedTeams.map(t => t.ffcv_group_id).filter(Boolean) as string[]);
    const { data: groupsData } = await adminClient
      .from('ffcv_groups')
      .select('ffcv_group_id, competition_name, group_name, total_teams, total_matchdays')
      .in('ffcv_group_id', groupIds.length > 0 ? groupIds : ['none']);

    const groupMap = new Map<string, { competition_name: string; group_name: string; total_teams: number; total_matchdays: number }>();
    (groupsData || []).forEach(g => groupMap.set(g.ffcv_group_id, g));

    // Mapear clasificación más reciente por ffcv_group_id (consultando por grupo con límite para evitar truncamiento de 1.000 filas de Supabase)
    const standingsByGroup = new Map<string, any[]>();
    if (groupIds.length > 0) {
      const standingsResults = await Promise.all(
        groupIds.map(async (gid) => {
          const { data } = await adminClient
            .from('ffcv_standings')
            .select('ffcv_group_id, matchday, position, points, team_name, team_ffcv_id, played, won, drawn, lost, goals_for, goals_against')
            .neq('ffcv_season_id', '21')
            .eq('ffcv_group_id', gid)
            .order('matchday', { ascending: false })
            .limit(30);
          return { gid, data: data || [] };
        })
      );
      standingsResults.forEach(r => standingsByGroup.set(r.gid, r.data));
    }

    for (const team of federatedTeams) {
      const groupInfo = team.ffcv_group_id ? groupMap.get(team.ffcv_group_id) : undefined;
      const tMatches = teamMatchMap.get(team.id) || [];
      
      let tWins = 0, tDraws = 0, tLosses = 0, tGf = 0, tGa = 0;
      tMatches.forEach(m => {
        tGf += m.resultado_propio || 0;
        tGa += m.resultado_rival || 0;
        if ((m.resultado_propio || 0) > (m.resultado_rival || 0)) tWins++;
        else if ((m.resultado_propio || 0) === (m.resultado_rival || 0)) tDraws++;
        else tLosses++;
      });

      let tPoints = (tWins * 3) + tDraws;
      let tPlayed = tMatches.length;

      // Buscar fila oficial en ffcv_standings si existe para el club
      let currentPos: number | undefined = undefined;
      const groupSt = standingsByGroup.get(team.ffcv_group_id || '');
      if (groupSt && groupSt.length > 0) {
        const teamIdStr = team.ffcv_team_id ? String(team.ffcv_team_id).trim() : '';
        const clubRow = groupSt.find(r => 
          (teamIdStr && String(r.team_ffcv_id || '').trim() === teamIdStr) ||
          r.team_name.toLowerCase().includes('saladar') ||
          r.team_name.toLowerCase().includes(team.name.toLowerCase().trim())
        );
        if (clubRow) {
          currentPos = clubRow.position;
          // Si la clasificación oficial tiene datos registrados que superan los partidos internos, usar oficiales.
          // Si internamente hay partidos jugados más recientes que la clasificación federativa, preservar los datos internos.
          if (clubRow.played !== undefined && clubRow.played !== null) {
            const fedPlayed = Number(clubRow.played);
            if (fedPlayed > tMatches.length || (fedPlayed > 0 && tMatches.length === 0)) {
              tPlayed = fedPlayed;
              tWins = Number(clubRow.won ?? 0);
              tDraws = Number(clubRow.drawn ?? 0);
              tLosses = Number(clubRow.lost ?? 0);
              tGf = Number(clubRow.goals_for ?? 0);
              tGa = Number(clubRow.goals_against ?? 0);
              tPoints = Number(clubRow.points ?? 0);
            }
          }
        }
      }

      const tWinRate = tPlayed > 0 ? Math.round((tWins / tPlayed) * 100) : 0;

      const defaultCompName = 
        team.name.toUpperCase().includes('SENIOR') ? '3ª FFCV' :
        team.name.toUpperCase().includes('JUVENIL A') ? '2ª Regional Juvenil' :
        team.name.toUpperCase().includes('JUVENIL B') ? '3ª Regional Juvenil' :
        team.name.toUpperCase().includes('CADETE A') ? '1ª Regional Cadete' :
        team.name.toUpperCase().includes('INFANTIL A') ? '2ª Regional Infantil' :
        'Liga FFCV';

      const defaultGroupName = 
        team.name.toUpperCase().includes('SENIOR') ? 'Grupo 14' :
        team.name.toUpperCase().includes('JUVENIL A') ? 'Grupo 12' :
        team.name.toUpperCase().includes('JUVENIL B') ? 'Grupo 11' :
        'Grupo Oficial';

      teamStats.push({
        teamId: team.id,
        teamName: team.name,
        teamCategory: team.category || 'Federado',
        competitionName: groupInfo?.competition_name || defaultCompName,
        groupName: groupInfo?.group_name || defaultGroupName,
        currentPosition: currentPos,
        totalTeamsInGroup: groupInfo?.total_teams,
        matchesPlayed: tPlayed,
        wins: tWins,
        draws: tDraws,
        losses: tLosses,
        goalsFor: tGf,
        goalsAgainst: tGa,
        goalDiff: tGf - tGa,
        points: tPoints,
        winRate: tWinRate,
      });
    }

    // Equipos no federados / formativos del club
    const nonFederatedTeams = teams.filter(t => !t.ffcv_group_id);
    for (const team of nonFederatedTeams) {
      const isLigaBrave = team.name.toLowerCase().includes('infantil') || team.name.toLowerCase().includes('cadete') || team.category?.toLowerCase().includes('brave');
      const tMatches = teamMatchMap.get(team.id) || [];
      let tWins = 0, tDraws = 0, tLosses = 0, tGf = 0, tGa = 0;
      tMatches.forEach(m => {
        tGf += m.resultado_propio || 0;
        tGa += m.resultado_rival || 0;
        if ((m.resultado_propio || 0) > (m.resultado_rival || 0)) tWins++;
        else if ((m.resultado_propio || 0) === (m.resultado_rival || 0)) tDraws++;
        else tLosses++;
      });
      const tPlayed = tMatches.length;

      teamStats.push({
        teamId: team.id,
        teamName: team.name,
        teamCategory: team.category || (isLigaBrave ? 'Infantil' : 'No federado'),
        competitionName: isLigaBrave ? 'Liga Brave' : 'No federado',
        groupName: isLigaBrave ? 'Grupo Formativo' : '',
        currentPosition: undefined,
        totalTeamsInGroup: undefined,
        matchesPlayed: tPlayed,
        wins: tWins,
        draws: tDraws,
        losses: tLosses,
        goalsFor: tGf,
        goalsAgainst: tGa,
        goalDiff: tGf - tGa,
        points: (tWins * 3) + tDraws,
        winRate: tPlayed > 0 ? Math.round((tWins / tPlayed) * 100) : 0,
      });
    }

    const teamHierarchy: Record<string, number> = {
      'senior': 1,
      'juvenil a': 2,
      'juvenil b': 3,
      'juvenil': 4,
      'cadete a': 5,
      'cadete b': 6,
      'cadete': 7,
      'infantil a': 8,
      'infantil b': 9,
      'infantil c': 10,
      'infantil': 11,
      'alevin a': 12,
      'alevin b': 13,
      'alevin': 14,
      'benjamin a': 15,
      'benjamin b': 16,
      'benjamin': 17,
      'prebenjamin': 18,
    };

    teamStats.sort((a, b) => {
      const posA = a.currentPosition && a.currentPosition > 0 ? a.currentPosition : null;
      const posB = b.currentPosition && b.currentPosition > 0 ? b.currentPosition : null;

      // 1. Equipos con posición oficial en su liga primero (1º, 2º, 3º...)
      if (posA !== null && posB !== null) {
        if (posA !== posB) return posA - posB;
        if (b.points !== a.points) return b.points - a.points;
        if (b.goalDiff !== a.goalDiff) return b.goalDiff - a.goalDiff;
        return b.goalsFor - a.goalsFor;
      }
      if (posA !== null) return -1;
      if (posB !== null) return 1;

      // 2. Equipos sin posición oficial fijada: ordenar por jerarquía y puntos
      const rankA = teamHierarchy[a.teamName.toLowerCase().trim()] || 99;
      const rankB = teamHierarchy[b.teamName.toLowerCase().trim()] || 99;
      if (rankA !== rankB) return rankA - rankB;
      return b.points - a.points;
    });

    const globalWinRate = totalPlayedMatches > 0 ? Math.round((wins / totalPlayedMatches) * 100) : 0;
    const points = (wins * 3) + draws;
    const possiblePoints = totalPlayedMatches * 3;
    const pointsPercentage = possiblePoints > 0 ? Math.round((points / possiblePoints) * 100) : 0;

    // 8. Estadísticas individuales de jugadores y Líderes Deportivos (excluyendo suspendidos, aplazados y descansos)
    const unreportedMatchesCount = allMatches.filter(p => 
      p.estado === 'Programado' && 
      p.estado !== 'Suspendido' && 
      p.estado !== 'Aplazado' && 
      !p.rival_nombre?.toLowerCase().includes('descansa') &&
      p.fecha_hora < new Date().toISOString()
    ).length;
    
    // Calcular dinámicamente máximo goleador y más minutos a partir de convocatorias
    let topScorer: { playerId: string; playerName: string; goals: number; teamName: string } | null = null;
    let topMinutes: { playerId: string; playerName: string; minutesPlayed: number; teamName: string } | null = null;
    let apercibidosCount = 0;

    const matchIds = allMatches.map(m => m.id);
    if (matchIds.length > 0) {
      const { data: convData } = await adminClient
        .from('convocatorias')
        .select('id, player_id, goals, goles, minutes_played, minutos_jugados, yellow_cards, tarjetas_amarillas, red_cards, tarjetas_rojas, players(id, first_name, last_name, team_id, teams:team_id(name))')
        .in('partido_id', matchIds)
        .or('goals.gt.0,goles.gt.0,minutes_played.gt.0,minutos_jugados.gt.0,yellow_cards.gt.0,tarjetas_amarillas.gt.0');

      if (convData && convData.length > 0) {
        const playerStatsMap = new Map<string, { id: string; name: string; teamName: string; goals: number; minutes: number; yellows: number; cycleYellows: number }>();

        convData.forEach((c: any) => {
          const p = c.players;
          if (!p) return;
          const pid = p.id;
          const existing = playerStatsMap.get(pid) || {
            id: pid,
            name: `${p.first_name || ''} ${p.last_name || ''}`.trim(),
            teamName: p.teams?.name || 'Equipo',
            goals: 0,
            minutes: 0,
            yellows: 0,
            cycleYellows: 0
          };

          const yCount = Number(c.yellow_cards ?? c.tarjetas_amarillas ?? 0);
          existing.goals += Number(c.goals ?? c.goles ?? 0);
          existing.minutes += Number(c.minutes_played ?? c.minutos_jugados ?? 0);
          existing.yellows += yCount;
          // Regla FFCV: 1 amarilla (con o sin roja directa) suma al ciclo de 5; 2 amarillas en el mismo partido (doble amarilla) NO suman al ciclo
          if (yCount === 1) {
            existing.cycleYellows += 1;
          }
          playerStatsMap.set(pid, existing);
        });

        const pList = Array.from(playerStatsMap.values());
        
        // Máximo goleador
        const scorers = [...pList].filter(p => p.goals > 0).sort((a, b) => b.goals - a.goals);
        if (scorers.length > 0) {
          topScorer = {
            playerId: scorers[0].id,
            playerName: scorers[0].name,
            goals: scorers[0].goals,
            teamName: scorers[0].teamName
          };
        }

        // Más minutos disputados
        const minuteLeaders = [...pList].filter(p => p.minutes > 0).sort((a, b) => b.minutes - a.minutes);
        if (minuteLeaders.length > 0) {
          topMinutes = {
            playerId: minuteLeaders[0].id,
            playerName: minuteLeaders[0].name,
            minutesPlayed: minuteLeaders[0].minutes,
            teamName: minuteLeaders[0].teamName
          };
        }

        // Apercibidos (con 4 amarillas acumuladas en ciclo oficial)
        apercibidosCount = pList.filter(p => p.cycleYellows % 5 === 4).length;
      }
    }

    // 9. Enfermería y Lesiones Activas (filtradas por jugadores de la temporada consultada)
    let activeInjuriesList: Array<{
      id: string;
      playerId: string;
      playerName: string;
      teamId: string | null;
      teamName: string;
      injuryType: string;
      injuryDate: string;
      status: 'active';
    }> = [];

    if (seasonalPlayerIds.length > 0) {
      const { data: rawInjuries } = await adminClient
        .from('players')
        .select('id, first_name, last_name, injury_description, team_id, teams:team_id(name)')
        .eq('club_id', clubId)
        .in('id', seasonalPlayerIds)
        .not('injury_description', 'is', null);

      activeInjuriesList = (rawInjuries || [])
        .filter(p => Boolean(p.injury_description && p.injury_description.trim().length > 0))
        .map(p => ({
          id: p.id,
          playerId: p.id,
          playerName: `${p.first_name || ''} ${p.last_name || ''}`.trim(),
          teamId: p.team_id,
          teamName: (p.teams as any)?.name || 'Equipo',
          injuryType: p.injury_description || 'Molestia física',
          injuryDate: new Date().toISOString(),
          status: 'active' as const,
        }));
    }
    const activeInjuriesCount = activeInjuriesList.length;

    // 10. Tasa de Asistencia Dinámica por Temporada
    let attendanceRate = 0;
    if (seasonalPlayerIds.length > 0) {
      const { data: attRows } = await adminClient
        .from('attendance')
        .select('status')
        .in('player_id', seasonalPlayerIds);

      const totalAtt = attRows?.length || 0;
      if (totalAtt > 0) {
        const presentes = attRows!.filter(r => {
          const s = (r.status || '').toLowerCase().trim();
          return s === 'presente' || s === 'present' || s === 'retraso' || s === 'late';
        }).length;
        attendanceRate = Math.round((presentes / totalAtt) * 100);
      }
    }

    // 11. Upcoming matches (Agenda filtrada por equipos de la temporada consultada)
    const madridNowParts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Europe/Madrid',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const mYear = Number(madridNowParts.find(p => p.type === 'year')?.value || '1970');
    const mMonth = Number(madridNowParts.find(p => p.type === 'month')?.value || '1');
    const mDay = Number(madridNowParts.find(p => p.type === 'day')?.value || '1');
    const mUtcDay = new Date(Date.UTC(mYear, mMonth - 1, mDay)).getUTCDay();
    const mIsoWeekday = mUtcDay === 0 ? 7 : mUtcDay;
    const formatUtcYmd = (deltaDays: number) => {
      const u = new Date(Date.UTC(mYear, mMonth - 1, mDay + deltaDays));
      return `${u.getUTCFullYear()}-${String(u.getUTCMonth() + 1).padStart(2, '0')}-${String(u.getUTCDate()).padStart(2, '0')}`;
    };
    const weekBounds = {
      weekStartYmd: formatUtcYmd(-(mIsoWeekday - 1)),
      weekEndYmd: formatUtcYmd(7 - mIsoWeekday),
      satYmd: formatUtcYmd(6 - mIsoWeekday),
    };
    const weekStartIso = new Date(
      Date.UTC(mYear, mMonth - 1, mDay - (mIsoWeekday - 1), 0, 0, 0) - 2 * 60 * 60 * 1000
    ).toISOString();

    const { data: rawMatches } = await adminClient
      .from('partidos')
      .select(`
        id, fecha_hora, rival_nombre, lugar, estado,
        resultado_propio, resultado_rival, tipo_partido,
        equipacion_asignada, equipacion_preparada, rival_camiseta_color, conflicto_equipacion,
        equipo_id,
        teams:equipo_id (id, name, category, color, ffcv_group_id, ffcv_team_id)
      `)
      .eq('club_id', clubId)
      .in('equipo_id', teamIds.length > 0 ? teamIds : ['00000000-0000-0000-0000-000000000000'])
      .neq('season_id', '584f508a-fc1a-4339-b5b2-4296ffde2f4c')
      .gte('fecha_hora', weekStartIso)
      .order('fecha_hora', { ascending: true })
      .limit(50);

    interface TeamRel {
      id?: string;
      name?: string;
      category?: string;
      color?: string;
      ffcv_group_id?: string;
      ffcv_team_id?: string;
    }

    const matchGroupIds = Array.from(new Set(
      (rawMatches || [])
        .map(m => (m.teams as unknown as TeamRel | null)?.ffcv_group_id)
        .filter(Boolean) as string[]
    ));
    const standingsMap = await fetchLatestStandingsForGroups(adminClient, matchGroupIds);

    const upcomingMatches = (rawMatches || []).map(m => {
      const team = m.teams as unknown as TeamRel | null;
      const isLocal = m.lugar === 'Local' || (m.lugar !== 'Visitante' && !/\b(fuera|visitante)\b/i.test(m.lugar || ''));
      const posResult = getMatchPositions({
        groupId: team?.ffcv_group_id,
        isLocal,
        clubTeamName: team?.name,
        clubFfcvId: team?.ffcv_team_id,
        rivalTeamName: m.rival_nombre,
        standingsMap,
      });

      return {
        id: m.id,
        teamId: m.equipo_id || team?.id,
        fechaHora: m.fecha_hora,
        rivalNombre: m.rival_nombre || 'Rival por definir',
        lugar: m.lugar || (isLocal ? 'Local' : 'Visitante'),
        jornada: undefined,
        esLocal: isLocal,
        estado: m.estado || 'Programado',
        tipoPartido: (m as any).tipo_partido || 'liga',
        resultadoPropio: m.resultado_propio,
        resultadoRival: m.resultado_rival,
        teamName: team?.name || 'Equipo del Club',
        teamCategory: team?.category || '',
        teamColor: team?.color || '#4F46E5',
        teamPosition: posResult.clubPosition,
        rivalPosition: posResult.rivalPosition,
        homePosition: posResult.homePosition,
        awayPosition: posResult.awayPosition,
        equipacionAsignada: (m as any).equipacion_asignada || null,
        equipacionPreparada: Boolean((m as any).equipacion_preparada),
        rivalCamisetaColor: (m as any).rival_camiseta_color || null,
        conflictoEquipacion: Boolean((m as any).conflicto_equipacion),
      };
    });

    const activeTeamsForAgenda = teams.map(t => ({
      id: t.id,
      name: t.name,
      category: t.category || '',
      color: t.color || '#4F46E5',
    }));

    // 12. Próximos Entrenamientos / Eventos (Todos los equipos del club)
    const todayDate = new Date().toISOString().split('T')[0];
    const { data: rawTrainings } = await adminClient
      .from('team_events')
      .select('id, title, event_type, date, start_time, end_time, location, team_id, teams:team_id(name)')
      .in('team_id', teamIds.length > 0 ? teamIds : ['00000000-0000-0000-0000-000000000000'])
      .gte('date', todayDate)
      .order('date', { ascending: true })
      .order('start_time', { ascending: true })
      .limit(14);

    const upcomingTrainings = (rawTrainings || []).map((e: any) => ({
      id: e.id,
      title: e.title || 'Entrenamiento',
      date: e.date,
      startTime: (e.start_time || '').slice(0, 5),
      endTime: (e.end_time || '').slice(0, 5),
      location: e.location || 'Campo de fútbol',
      teamName: e.teams?.name || 'Equipo',
      eventType: e.event_type || 'entrenamiento',
    }));

    // 13. Estado de Comunicaciones
    const { data: channels, count: activeChannelsCount } = await adminClient
      .from('chat_channels')
      .select('id, type, name', { count: 'exact' })
      .eq('club_id', clubId);

    const globalChannel = (channels || []).find((c: { type: string }) => c.type === 'global');
    let latestAnnouncement: { id: string; content: string; createdAt: string } | null = null;
    if (globalChannel) {
      const { data: msgs } = await adminClient
        .from('chat_messages')
        .select('id, content, created_at')
        .eq('channel_id', globalChannel.id)
        .order('created_at', { ascending: false })
        .limit(1);

      if (msgs && msgs.length > 0) {
        latestAnnouncement = {
          id: msgs[0].id,
          content: msgs[0].content,
          createdAt: msgs[0].created_at,
        };
      }
    }

    return {
      success: true,
      data: {
        club: {
          id: clubId,
          name: club?.name || 'Club Deportivo',
          logoUrl: club?.logo_url || null,
        },
        activeSeason,
        kpis: {
          activePlayers: activePlayersCount || 0,
          activeTeams: activeTeamsCount,
          pendingInscriptions: pendingInscriptionsCount || 0,
          pendingFeesCount,
          pendingFeesAmount,
          pendingSepaCount,
          pendingSepaAmount,
        },
        alerts: {
          hasPendingInscriptions: (pendingInscriptionsCount || 0) > 0,
          pendingInscriptionsCount: pendingInscriptionsCount || 0,
          hasPendingFees: pendingFeesCount > 0,
          pendingFeesCount,
          pendingFeesAmount,
          hasPendingSepaRemittances: pendingSepaCount > 0,
          pendingSepaCount,
          pendingSepaAmount,
          isSepaConfigured,
          apercibidosCount,
          unreportedMatchesCount,
          activeInjuriesCount: activeInjuriesCount || 0,
          unassignedFormalizedPlayersCount,
          singleUnassignedPlayerId,
        },
        sports: {
          totalPlayedMatches,
          wins,
          draws,
          losses,
          goalsFor,
          goalsAgainst,
          globalWinRate,
          points,
          possiblePoints,
          pointsPercentage,
          attendanceRate,
          topScorer,
          topMinutes,
          teamStats,
        },
        injuries: {
          activeInjuriesCount: activeInjuriesCount || activeInjuriesList.length || 0,
          activeInjuriesList: activeInjuriesList || [],
        },
        economy: {
          totalPaidAmount,
          totalPendingAmount: pendingFeesAmount,
          sepaPendingCount: pendingSepaCount,
          sepaPendingAmount: pendingSepaAmount,
          isSepaConfigured,
        },
        agenda: {
          activeTeams: activeTeamsForAgenda,
          weekBounds,
          upcomingMatches,
          upcomingTrainings,
        },
        communications: {
          activeChannelsCount: activeChannelsCount || 0,
          latestAnnouncement,
        },
        upcomingMatches,
      },
    };
  } catch (err: any) {
    console.error('Error in getExecutiveDashboardAction:', err);
    return { success: false, error: err?.message || 'Error al recuperar datos del panel ejecutivo' };
  }
}

export interface FfcvIntegrationData {
  club: {
    id: string;
    name: string;
  };
  sources: {
    officialApi: {
      status: 'UNAVAILABLE';
      label: 'NO DISPONIBLE';
      message: string;
    };
    calendarPdf: {
      status: 'AVAILABLE';
      label: 'DISPONIBLE';
      matchesCount: number;
      teamsCount: number;
      importerPath: string;
    };
    standingsScraper: {
      status: 'AVAILABLE';
      label: 'DISPONIBLE';
      endpoint: string;
      allowedDomains: string[];
    };
  };
  teams: Array<{
    id: string;
    name: string;
    category: string;
    matchesCount: number;
  }>;
}

export async function getFfcvIntegrationStatusAction(targetSeasonId?: string): Promise<{ success: boolean; data?: FfcvIntegrationData; error?: string }> {
  const { context, error: authError } = await getAuthenticatedContext();
  if (!context || authError) {
    return { success: false, error: authError || 'No autenticado' };
  }

  if (!ADMIN_ROLES.includes(context.profile.role)) {
    return { success: false, error: 'No tienes permisos para acceder a la integración FFCV' };
  }

  const { createAdminClient } = await import('@/lib/supabase/admin');
  const adminClient = createAdminClient();
  const clubId = context.profile.club_id;

  try {
    const { data: club } = await adminClient
      .from('clubs')
      .select('id, name')
      .eq('id', clubId)
      .single();

    let seasonId = targetSeasonId;
    if (!seasonId) {
      const { data: activeSeason } = await adminClient
        .from('seasons')
        .select('id, name')
        .eq('club_id', clubId)
        .eq('is_active', true)
        .maybeSingle();
      seasonId = activeSeason?.id;
    }

    let teamsQuery = adminClient
      .from('teams')
      .select('id, name, category, season_id')
      .eq('club_id', clubId)
      .order('name');

    if (seasonId) {
      teamsQuery = teamsQuery.eq('season_id', seasonId);
    } else {
      teamsQuery = teamsQuery.neq('season_id', '584f508a-fc1a-4339-b5b2-4296ffde2f4c');
    }

    const { data: teams } = await teamsQuery;

    const teamIds = (teams || []).map(t => t.id);

    let matchesQuery = adminClient
      .from('partidos')
      .select('equipo_id', { count: 'exact' })
      .eq('club_id', clubId)
      .neq('season_id', '584f508a-fc1a-4339-b5b2-4296ffde2f4c');

    if (teamIds.length > 0) {
      matchesQuery = matchesQuery.in('equipo_id', teamIds);
    } else {
      matchesQuery = matchesQuery.eq('equipo_id', '00000000-0000-0000-0000-000000000000');
    }

    const { data: teamMatches, count: matchesCount } = await matchesQuery;

    const matchCountByTeam: Record<string, number> = {};
    (teamMatches || []).forEach((m: { equipo_id: string }) => {
      if (m.equipo_id) {
        matchCountByTeam[m.equipo_id] = (matchCountByTeam[m.equipo_id] || 0) + 1;
      }
    });

    const teamsWithStats = (teams || []).map(t => ({
      id: t.id,
      name: t.name,
      category: t.category || 'General',
      matchesCount: matchCountByTeam[t.id] || 0,
    }));

    return {
      success: true,
      data: {
        club: {
          id: clubId,
          name: club?.name || 'Club Deportivo',
        },
        sources: {
          officialApi: {
            status: 'UNAVAILABLE',
            label: 'NO DISPONIBLE',
            message: 'FFCV no dispone actualmente de API pública oficial. La aplicación utiliza exclusivamente fuentes públicas disponibles.',
          },
          calendarPdf: {
            status: 'AVAILABLE',
            label: 'DISPONIBLE',
            matchesCount: matchesCount || 0,
            teamsCount: teams?.length || 0,
            importerPath: '/admin/calendario-ffcv',
          },
          standingsScraper: {
            status: 'AVAILABLE',
            label: 'DISPONIBLE',
            endpoint: '/api/ffcv-scraper',
            allowedDomains: ['ffcv.es', 'competiciones.ffcv.es', 'novanet.es'],
          },
        },
        teams: teamsWithStats,
      },
    };
  } catch {
    return { success: false, error: 'Error al obtener estado de integración FFCV' };
  }
}

export async function promotePlayerToStaffAction(
  playerId: string,
  email: string,
  role: string,
  rolesList: string[],
  teamIds: string[]
) {
  try {
    const { context, error: authError } = await getAuthenticatedContext();
    if (!context || authError) {
      return { success: false, error: authError || 'No autenticado' };
    }

    if (!ADMIN_ROLES.includes(context.profile.role)) {
      return { success: false, error: 'No tienes permisos de administración para promover miembros' };
    }

    const { createAdminClient } = await import('@/lib/supabase/admin');
    const adminClient = createAdminClient();

    // Obtener los datos del jugador
    const { data: player, error: pError } = await adminClient
      .from('players')
      .select('*')
      .eq('id', playerId)
      .eq('club_id', context.profile.club_id)
      .single();

    if (pError || !player) {
      return { success: false, error: 'Jugador no encontrado en tu club' };
    }

    const targetEmail = (email || player.email || player.parent1_email || '').trim().toLowerCase();
    const hasValidEmail = targetEmail && targetEmail.includes('@');

    // Actualizar datos del jugador en la tabla players sin sobreescribir su posición deportiva de campo
    const updatePlayerPayload: any = {};
    if (hasValidEmail) {
      updatePlayerPayload.email = targetEmail;
    }
    if (Object.keys(updatePlayerPayload).length > 0) {
      await adminClient
        .from('players')
        .update(updatePlayerPayload)
        .eq('id', playerId);
    }

    let staffProfileId: string | null = null;
    let generatedPassword: string | null = null;
    let generatedToken: string | null = null;
    let isAlreadyRegistered = false;

    // 1. Buscar si ya existe un perfil vinculado a este jugador o con este email
    let existingProfile: any = null;
    if (player.user_auth_id) {
      const { data: p } = await adminClient
        .from('profiles')
        .select('id, email, club_id, roles, role, first_name, last_name')
        .eq('id', player.user_auth_id)
        .maybeSingle();
      if (p) existingProfile = p;
    }
    if (!existingProfile) {
      const { data: p } = await adminClient
        .from('profiles')
        .select('id, email, club_id, roles, role, first_name, last_name')
        .eq('linked_player_id', playerId)
        .maybeSingle();
      if (p) existingProfile = p;
    }
    if (!existingProfile && hasValidEmail) {
      const { data: p } = await adminClient
        .from('profiles')
        .select('id, email, club_id, roles, role, first_name, last_name')
        .eq('email', targetEmail)
        .maybeSingle();
      if (p) existingProfile = p;
    }

    if (existingProfile) {
      staffProfileId = existingProfile.id;
      isAlreadyRegistered = true;
      const mergedRoles = Array.from(new Set([...(existingProfile.roles || []), ...rolesList, role]));
      await adminClient
        .from('profiles')
        .update({
          role: role,
          roles: mergedRoles,
          club_id: context.profile.club_id,
          first_name: player.first_name || existingProfile.first_name,
          last_name: player.last_name || existingProfile.last_name,
          linked_player_id: playerId,
          is_active: true
        })
        .eq('id', existingProfile.id);

      const resolvedEmail = existingProfile.email || targetEmail || null;
      if (resolvedEmail && (!player.email || player.email !== resolvedEmail)) {
        await adminClient
          .from('players')
          .update({ email: resolvedEmail })
          .eq('id', playerId);
      }

      // Eliminar invitaciones previas de staff pendientes para este usuario
      if (resolvedEmail) {
        await adminClient
          .from('staff_invitations')
          .delete()
          .eq('club_id', context.profile.club_id)
          .eq('email', resolvedEmail);
      }
      await adminClient
        .from('staff_invitations')
        .delete()
        .eq('club_id', context.profile.club_id)
        .eq('name', `${player.first_name} ${player.last_name}`.trim());
    } else if (hasValidEmail) {
      // Crear usuario auth con contraseña temporal
      generatedPassword = 'Club' + Math.random().toString(36).substring(2, 8) + '!';
      const { data: newAuth, error: createAuthErr } = await adminClient.auth.admin.createUser({
        email: targetEmail,
        password: generatedPassword,
        email_confirm: true,
        user_metadata: {
          first_name: player.first_name,
          last_name: player.last_name,
          role: role
        }
      });

      if (newAuth?.user) {
        staffProfileId = newAuth.user.id;
        await adminClient
          .from('profiles')
          .upsert({
            id: staffProfileId,
            club_id: context.profile.club_id,
            email: targetEmail,
            first_name: player.first_name,
            last_name: player.last_name,
            role: role,
            roles: rolesList.length > 0 ? rolesList : [role],
            linked_player_id: playerId,
            is_active: true
          });
      }

      // Generar token de invitación solo si NO existía la cuenta previamente
      const { data: inviteRec } = await adminClient
        .from('staff_invitations')
        .insert({
          club_id: context.profile.club_id,
          role: role,
          name: `${player.first_name} ${player.last_name}`.trim(),
          email: targetEmail,
          team_id: teamIds[0] || null,
          created_by: context.user.id
        })
        .select('token')
        .maybeSingle();

      if (inviteRec?.token) {
        generatedToken = inviteRec.token;
      }
    } else {
      // No se proporcionó email: Generar enlace de invitación de staff para que el propio miembro configure su cuenta
      const { data: inviteRec, error: inviteErr } = await adminClient
        .from('staff_invitations')
        .insert({
          club_id: context.profile.club_id,
          role: role,
          name: `${player.first_name} ${player.last_name}`.trim(),
          email: null,
          team_id: teamIds[0] || null,
          created_by: context.user.id
        })
        .select('token')
        .maybeSingle();

      if (inviteErr || !inviteRec?.token) {
        return { success: false, error: 'Error al generar la invitación de staff: ' + (inviteErr?.message || 'desconocido') };
      }
      generatedToken = inviteRec.token;
    }

    // Vincular user_auth_id en la tabla players
    if (staffProfileId) {
      await adminClient
        .from('players')
        .update({ user_auth_id: staffProfileId })
        .eq('id', playerId);

      // Limpiar asignaciones previas de staff técnico en team_coaches
      await adminClient
        .from('team_coaches')
        .delete()
        .eq('profile_id', staffProfileId)
        .eq('club_id', context.profile.club_id);

      // SOLO asignar en team_coaches si alguno de los roles es de cuerpo técnico de campo/banquillo
      // Roles de gestión de club como "coordinador", "admin", "directivo", etc. NO van a team_coaches
      const benchRoles = ['entrenador', 'coach', 'delegado', 'utillero', 'preparador_fisico', 'segundo_entrenador'];
      const allRoles = Array.from(new Set([role, ...(rolesList || [])])).filter(Boolean).map(r => r.toLowerCase());
      const hasBenchRole = allRoles.some(r => benchRoles.includes(r));

      if (hasBenchRole && teamIds && teamIds.length > 0) {
        const benchRoleFound = benchRoles.find(r => allRoles.includes(r)) || 'entrenador';
        const roleToUse = benchRoles.includes(role.toLowerCase()) ? role : benchRoleFound;
        const roleCapitalized = roleToUse.charAt(0).toUpperCase() + roleToUse.slice(1);
        const inserts = teamIds.map(tId => ({
          profile_id: staffProfileId,
          team_id: tId,
          role: roleCapitalized,
          club_id: context.profile.club_id
        }));
        await adminClient.from('team_coaches').insert(inserts);
      }
    }

    revalidatePath('/dashboard/club/miembros');
    return { 
      success: true, 
      profileId: staffProfileId, 
      tempPassword: generatedPassword, 
      inviteToken: generatedToken,
      alreadyRegistered: isAlreadyRegistered,
      email: isAlreadyRegistered ? (existingProfile?.email || targetEmail) : (hasValidEmail ? targetEmail : null)
    };
  } catch (err: any) {
    console.error('Error promoting player to staff:', err);
    return { success: false, error: err.message };
  }
}

export async function updateMemberRolesAndTeamsAction(params: {
  memberId: string;
  memberType: 'staff' | 'player';
  staffProfileId?: string | null;
  playerId?: string | null;
  activeRole: string;
  assignedRoles: string[];
  playerTeamId?: string | null;
  staffTeamIds?: string[];
  emailInput?: string;
}): Promise<{ success: boolean; error?: string; promotionResult?: any }> {
  try {
    const { context, error: authError } = await getAuthenticatedContext();
    if (!context || authError) {
      return { success: false, error: authError || 'No autenticado' };
    }

    if (!ADMIN_ROLES.includes(context.profile.role)) {
      return { success: false, error: 'No tienes permisos para modificar roles y equipos de miembros' };
    }

    const { createAdminClient } = await import('@/lib/supabase/admin');
    const adminClient = createAdminClient();
    const clubId = context.profile.club_id;

    const {
      memberId,
      memberType,
      activeRole,
      assignedRoles,
      playerTeamId,
      staffTeamIds = [],
      emailInput
    } = params;

    let targetPlayerId: string | null = params.playerId || (memberType === 'player' ? memberId : null);
    let targetProfileId: string | null = params.staffProfileId || (memberType === 'staff' ? memberId : null);

    // Si no tenemos targetProfileId pero sí targetPlayerId, buscar si el jugador tiene user_auth_id
    if (!targetProfileId && targetPlayerId) {
      const { data: p } = await adminClient
        .from('players')
        .select('user_auth_id, email, club_id')
        .eq('id', targetPlayerId)
        .eq('club_id', clubId)
        .maybeSingle();

      if (p?.user_auth_id) {
        targetProfileId = p.user_auth_id;
      }
    }

    // Si no tenemos targetPlayerId pero sí targetProfileId, buscar si el perfil tiene linked_player_id
    if (!targetPlayerId && targetProfileId) {
      const { data: prof } = await adminClient
        .from('profiles')
        .select('linked_player_id, first_name, last_name, email, phone, dni')
        .eq('id', targetProfileId)
        .eq('club_id', clubId)
        .maybeSingle();

      if (prof?.linked_player_id) {
        targetPlayerId = prof.linked_player_id;
      } else if (assignedRoles.includes('jugador')) {
        const { data: existingPlayer } = await adminClient
          .from('players')
          .select('id')
          .eq('club_id', clubId)
          .or(`user_auth_id.eq.${targetProfileId}${prof?.email ? `,email.eq.${prof.email}` : ''}`)
          .maybeSingle();

        if (existingPlayer) {
          targetPlayerId = existingPlayer.id;
        } else if (playerTeamId) {
          const { data: newPlayer, error: npErr } = await adminClient
            .from('players')
            .insert({
              club_id: clubId,
              user_auth_id: targetProfileId,
              first_name: prof?.first_name || '',
              last_name: prof?.last_name || '',
              email: prof?.email || null,
              phone: prof?.phone || null,
              dni: prof?.dni || null,
              team_id: playerTeamId,
              posicion_principal: 'Jugador',
              posicion: 'jugador',
              status: 'active'
            })
            .select('id')
            .single();

          if (!npErr && newPlayer) {
            targetPlayerId = newPlayer.id;
          }
        }
      }
    }

    if (targetProfileId && targetPlayerId) {
      await adminClient
        .from('profiles')
        .update({ linked_player_id: targetPlayerId })
        .eq('id', targetProfileId);

      await adminClient
        .from('players')
        .update({ user_auth_id: targetProfileId })
        .eq('id', targetPlayerId);
    }

    // Obtener temporada activa vigente
    const { data: activeSeason } = await adminClient
      .from('seasons')
      .select('id')
      .eq('club_id', clubId)
      .eq('is_active', true)
      .maybeSingle();

    // 1. GESTIÓN DEL ROL Y EQUIPO DE JUGADOR
    if (assignedRoles.includes('jugador')) {
      if (targetPlayerId) {
        const { error: plErr } = await adminClient
          .from('players')
          .update({
            team_id: playerTeamId || null,
            posicion: 'jugador',
            status: 'active'
          })
          .eq('id', targetPlayerId)
          .eq('club_id', clubId);

        if (plErr) console.error('[updateMemberRolesAndTeamsAction] Error updating player team:', plErr.message);

        if (playerTeamId && activeSeason?.id) {
          await adminClient
            .from('player_season_history')
            .upsert({
              player_id: targetPlayerId,
              season_id: activeSeason.id,
              team_id: playerTeamId,
              club_id: clubId,
              status: 'active'
            }, { onConflict: 'player_id,season_id' });
        }
      }
    } else {
      // SI SE RETIRÓ EL ROL DE JUGADOR: Desvincular equipo, marcar inactivo y limpiar de player_season_history
      if (targetPlayerId) {
        await adminClient
          .from('players')
          .update({
            team_id: null,
            status: 'inactive'
          })
          .eq('id', targetPlayerId)
          .eq('club_id', clubId);

        if (activeSeason?.id) {
          await adminClient
            .from('player_season_history')
            .delete()
            .eq('player_id', targetPlayerId)
            .eq('season_id', activeSeason.id);
        }
      }

      if (targetProfileId) {
        await adminClient
          .from('profiles')
          .update({ linked_player_id: null })
          .eq('id', targetProfileId);
      }
    }

    // 2. GESTIÓN DE ROLES Y EQUIPOS DE STAFF / CUERPO TÉCNICO
    const benchRoles = ['entrenador', 'coach', 'delegado', 'utillero', 'preparador_fisico', 'segundo_entrenador', 'metodologo'];
    const staffRoles = ['admin', 'administrador', 'directivo', 'coordinador', 'metodologo', 'secretario', 'tesorero', 'socio', ...benchRoles];
    const hasStaffRole = assignedRoles.some(r => staffRoles.includes(r.toLowerCase())) || staffRoles.includes(activeRole.toLowerCase());

    let promotionResult = null;

    if (hasStaffRole) {
      if (!targetProfileId && targetPlayerId) {
        // Necesita ser promovido a staff
        const promRes = await promotePlayerToStaffAction(
          targetPlayerId,
          emailInput || '',
          activeRole,
          assignedRoles,
          staffTeamIds
        );
        if (!promRes.success) {
          return { success: false, error: promRes.error };
        }
        promotionResult = promRes;
      } else if (targetProfileId) {
        // Actualizar roles en el perfil existente
        const { error: profErr } = await adminClient
          .from('profiles')
          .update({
            role: activeRole,
            roles: assignedRoles,
            is_active: true
          })
          .eq('id', targetProfileId)
          .eq('club_id', clubId);

        if (profErr) {
          return { success: false, error: profErr.message };
        }

        // Actualizar team_coaches
        await adminClient
          .from('team_coaches')
          .delete()
          .eq('profile_id', targetProfileId)
          .eq('club_id', clubId);

        const hasBenchRole = assignedRoles.some(r => benchRoles.includes(r.toLowerCase())) || benchRoles.includes(activeRole.toLowerCase());
        if (hasBenchRole && staffTeamIds.length > 0) {
          const benchRoleFound = benchRoles.find(r => assignedRoles.map(x => x.toLowerCase()).includes(r)) || 'entrenador';
          let roleCapitalized = benchRoleFound.charAt(0).toUpperCase() + benchRoleFound.slice(1);
          if (benchRoleFound === 'preparador_fisico') roleCapitalized = 'Preparador Físico';
          if (benchRoleFound === 'metodologo') roleCapitalized = 'Metodólogo';
          if (benchRoleFound === 'segundo_entrenador') roleCapitalized = 'Segundo Entrenador';

          const inserts = staffTeamIds.map(tId => ({
            profile_id: targetProfileId,
            team_id: tId,
            role: roleCapitalized,
            club_id: clubId
          }));

          const { error: tcErr } = await adminClient.from('team_coaches').insert(inserts);
          if (tcErr) console.error('[updateMemberRolesAndTeamsAction] Error inserting team_coaches:', tcErr.message);
        }
      }
    } else {
      // No tiene rol de staff, limpiar team_coaches si existía perfil
      if (targetProfileId) {
        await adminClient
          .from('team_coaches')
          .delete()
          .eq('profile_id', targetProfileId)
          .eq('club_id', clubId);

        await adminClient
          .from('profiles')
          .update({
            role: 'jugador',
            roles: ['jugador']
          })
          .eq('id', targetProfileId)
          .eq('club_id', clubId);
      }
    }

    revalidatePath('/dashboard/club/miembros');
    revalidatePath('/dashboard/equipos/[teamId]/plantilla', 'page');

    return { success: true, promotionResult };
  } catch (err: any) {
    console.error('[updateMemberRolesAndTeamsAction] Unexpected error:', err);
    return { success: false, error: err.message || 'Error inesperado al guardar roles' };
  }
}
