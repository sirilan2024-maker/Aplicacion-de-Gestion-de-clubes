"use server"

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { revalidatePath } from "next/cache"
import crypto from "crypto"
import { headers } from "next/headers"
import { getAuthenticatedContext, ADMIN_ROLES, SUPER_ADMIN_ROLES, COACH_ROLES, canUserAccessPlayer } from "@/lib/auth-helpers"


export async function createFamilyAndPlayerAction(playerData: any, familyAuthData: any) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }

    const { data: profile } = await supabase.from('profiles').select('club_id').eq('id', user.id).single()
    if (!profile?.club_id) return { success: false, error: "No tienes club asignado" }

    const clubId = profile.club_id
    let familyProfileId = null
    let isExistingUser = false

    // 1. Crear el usuario de la familia si se proporcionan datos de auth
    if (familyAuthData?.email && familyAuthData?.password) {
      const adminClient = createAdminClient()
      
      // Verificar si ya existe un perfil con ese correo electrónico
      const { data: existingProfile } = await adminClient
        .from('profiles')
        .select('id, club_id')
        .eq('email', familyAuthData.email)
        .maybeSingle()

      if (existingProfile) {
        familyProfileId = existingProfile.id
        isExistingUser = true
        // Si no tiene club_id, asociarlo con este club
        if (!existingProfile.club_id) {
          await adminClient
            .from('profiles')
            .update({ club_id: clubId })
            .eq('id', familyProfileId)
        }
      } else {
        const { data: authUser, error: authError } = await adminClient.auth.admin.createUser({
          email: familyAuthData.email,
          password: familyAuthData.password,
          email_confirm: true // Saltamos la validación
        })

        if (authError) {
          return { success: false, error: "Error creando cuenta: " + authError.message }
        }

        if (authUser?.user) {
          familyProfileId = authUser.user.id
          // Upsert del perfil familiar
          await adminClient.from('profiles').upsert({
            id: familyProfileId,
            club_id: clubId,
            email: familyAuthData.email,
            role: 'family'
          })
        }
      }
    }

    // 2. Crear el jugador
    const linkCode = crypto.randomBytes(5).toString('hex')
    const { data: insertedPlayer, error: playerError } = await supabase
      .from('players')
      .insert({
        ...playerData,
        club_id: clubId,
        tutor_id: familyProfileId,
        gdpr_consent: false,
        link_code: linkCode
      })
      .select()
      .single()

    if (playerError) {
      return { success: false, error: "Error creando jugador: " + playerError.message }
    }

    // 3. Vincular tutor ↔ jugador en player_tutors (necesario para la redirección de login)
    if (familyProfileId && insertedPlayer) {
      const adminClient = createAdminClient()
      await adminClient.from('player_tutors').upsert({
        player_id: insertedPlayer.id,
        tutor_id: familyProfileId
      }, { onConflict: 'player_id,tutor_id' })
    }

    // 4. Asignar temporada e historial si hay equipo
    if (playerData.team_id && insertedPlayer) {
      const { data: activeSeason } = await supabase.from('seasons').select('id').eq('club_id', clubId).eq('is_active', true).single()
      if (activeSeason) {
        await supabase.from('player_season_history').insert({
          player_id: insertedPlayer.id,
          club_id: clubId,
          season_id: activeSeason.id,
          team_id: playerData.team_id,
          status: 'active'
        })
      }
    }

    revalidatePath('/dashboard/club/miembros')
    
    return { 
      success: true, 
      playerId: insertedPlayer.id, 
      linkCode,
      familyCreated: !!familyProfileId && !isExistingUser
    }

  } catch (err: any) {
    return { success: false, error: err.message }
  }
}
export async function getPlayerByLinkCodeAction(linkCode: string) {
  try {
    const adminClient = await createAdminClient()
    const { data: player, error } = await adminClient
      .from("players")
      .select("first_name, last_name, gdpr_consent")
      .eq("link_code", linkCode)
      .single()

    if (error || !player) {
      return { success: false, error: "Jugador no encontrado" }
    }

    return { success: true, data: player }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

export async function acceptGdprAction({ linkCode, playerId }: { linkCode?: string, playerId?: string }) {
  try {
    const headersList = await headers()
    const ip = headersList.get('x-forwarded-for') || headersList.get('x-real-ip') || 'IP desconocida'
    const userAgent = headersList.get('user-agent') || 'Dispositivo desconocido'
    const consentData = {
      gdpr_consent: true,
      gdpr_consent_date: new Date().toISOString(),
      gdpr_consent_ip: ip,
      gdpr_consent_user_agent: userAgent,
      gdpr_consent_version: 'v1.0'
    }

    if (linkCode) {
      // Use admin client for anonymous public link
      const adminClient = await createAdminClient()
      const { error } = await adminClient
        .from('players')
        .update(consentData)
        .eq('link_code', linkCode)
        
      if (error) return { success: false, error: error.message }
    } else if (playerId) {
      // Must verify user is authenticated and is the tutor
      const supabase = await createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { success: false, error: "No autenticado" }
      
      const { error } = await supabase
        .from('players')
        .update(consentData)
        .eq('id', playerId)
        .eq('tutor_id', user.id)
        
      if (error) return { success: false, error: error.message }
    } else {
      return { success: false, error: "Parámetros inválidos" }
    }

    revalidatePath('/', 'layout')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

export async function exportRgpdAction(clubId: string) {
  try {
    const { context, error: authError } = await getAuthenticatedContext();
    if (!context || authError) {
      return { success: false, error: authError || "No autenticado" };
    }

    const allRoles = Array.from(new Set([context.profile.role, ...(context.profile.roles || [])])).filter(Boolean);
    if (!allRoles.some((r) => SUPER_ADMIN_ROLES.includes(r)) || context.profile.club_id !== clubId) {
      return { success: false, error: "No tienes permisos para exportar datos RGPD de este club" };
    }

    const adminClient = createAdminClient();
    const { data: players, error } = await adminClient
      .from('players')
      .select('first_name, last_name, consent_rgpd_at, consent_ip, consent_user_agent')
      .eq('club_id', context.profile.club_id)
      .order('first_name')
      
    if (error) throw error
    
    // Generate CSV
    const headers = ['Nombre', 'Apellidos', 'Consentimiento', 'Fecha y Hora', 'IP', 'Dispositivo']
    const rows = players.map(p => [
      `"${(p.first_name || '').replace(/"/g, '""')}"`,
      `"${(p.last_name || '').replace(/"/g, '""')}"`,
      p.consent_rgpd_at ? 'SI' : 'NO',
      p.consent_rgpd_at ? new Date(p.consent_rgpd_at).toLocaleString('es-ES') : '',
      p.consent_ip || '',
      `"${(p.consent_user_agent || '').replace(/"/g, '""')}"`
    ])
    
    const csvContent = [headers.join(';'), ...rows.map(r => r.join(';'))].join('\r\n')
    
    return { success: true, csv: csvContent }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

export async function updatePlayerPositionAction(playerId: string, newPosition: string) {
  try {
    const { context, error: authError } = await getAuthenticatedContext();
    if (!context || authError) {
      return { success: false, error: { message: authError || "No autenticado" } };
    }

    const adminClient = createAdminClient();
    const access = await canUserAccessPlayer(adminClient, context, playerId);
    if (!access.allowed || !access.player || access.player.club_id !== context.profile.club_id) {
      return { success: false, error: { message: access.reason || "No tienes permisos para modificar este jugador" } };
    }

    const { error } = await adminClient
      .from('players')
      .update({ posicion: newPosition })
      .eq('id', playerId)
      .eq('club_id', context.profile.club_id);

    if (error) {
      console.error("Error updating player position:", error);
      return { success: false, error };
    }

    revalidatePath('/dashboard/club/miembros');
    revalidatePath('/dashboard/equipos/[teamId]/plantilla', 'page');
    
    return { success: true };
  } catch (err: any) {
    return { success: false, error: { message: err.message } };
  }
}

export async function archivePlayerAction(playerId: string, isArchived: boolean = true) {
  try {
    const { context, error: authError } = await getAuthenticatedContext();
    if (!context || authError) {
      return { success: false, error: { message: authError || "No autenticado" } };
    }

    const userRole = (context.profile.role || "").toLowerCase();
    const isStaff = ADMIN_ROLES.some(r => r.toLowerCase() === userRole) || COACH_ROLES.some(r => r.toLowerCase() === userRole);
    if (!isStaff) {
      return { success: false, error: { message: "Solo los administradores y técnicos autorizados pueden archivar o desarchivar jugadores" } };
    }

    const adminClient = createAdminClient();
    const access = await canUserAccessPlayer(adminClient, context, playerId);
    if (!access.allowed || !access.player || access.player.club_id !== context.profile.club_id) {
      return { success: false, error: { message: access.reason || "No tienes permisos para archivar este jugador" } };
    }

    const { data: activeSeason } = await adminClient
      .from('seasons')
      .select('id')
      .eq('club_id', context.profile.club_id)
      .eq('is_active', true)
      .single();

    const { error } = await adminClient
      .from('players')
      .update({ status: isArchived ? 'inactive' : 'active' })
      .eq('id', playerId)
      .eq('club_id', context.profile.club_id);

    if (activeSeason?.id) {
      await adminClient
        .from('player_season_history')
        .update({ status: isArchived ? 'inactive' : 'active' })
        .eq('player_id', playerId)
        .eq('season_id', activeSeason.id)
        .eq('club_id', context.profile.club_id);
    }

    if (error) {
      console.error("Error archiving player:", error);
      return { success: false, error };
    }

    revalidatePath('/dashboard/club/miembros');
    revalidatePath('/dashboard/club/miembros/archivo');
    revalidatePath('/dashboard/equipos');
    revalidatePath('/dashboard/equipos/[teamId]/plantilla', 'page');
    revalidatePath('/dashboard/equipos/[teamId]/asistencia', 'page');
    
    return { success: true };
  } catch (err: any) {
    return { success: false, error: { message: err.message } };
  }
}

export async function reactivatePlayerAction(playerId: string, teamId: string | null) {
  try {
    const { context, error: authError } = await getAuthenticatedContext();
    if (!context || authError) {
      return { success: false, error: { message: authError || "No autenticado" } };
    }

    if (!ADMIN_ROLES.includes(context.profile.role)) {
      return { success: false, error: { message: "Solo los administradores pueden reactivar jugadores" } };
    }

    const adminClient = createAdminClient();
    const access = await canUserAccessPlayer(adminClient, context, playerId);
    if (!access.allowed || !access.player || access.player.club_id !== context.profile.club_id) {
      return { success: false, error: { message: access.reason || "No tienes permisos sobre este jugador" } };
    }

    if (teamId) {
      const { data: targetTeam } = await adminClient
        .from('teams')
        .select('id, club_id')
        .eq('id', teamId)
        .single();
      if (!targetTeam || targetTeam.club_id !== context.profile.club_id) {
        return { success: false, error: { message: "El equipo seleccionado no pertenece a tu club" } };
      }
    }

    const { data: activeSeason } = await adminClient
      .from('seasons')
      .select('id')
      .eq('club_id', context.profile.club_id)
      .eq('is_active', true)
      .single();

    // Reactivar al jugador
    const { error: updateError } = await adminClient
      .from('players')
      .update({ status: 'active', team_id: teamId })
      .eq('id', playerId)
      .eq('club_id', context.profile.club_id);

    if (updateError) {
      return { success: false, error: updateError };
    }

    // Si se le ha asignado un equipo y hay temporada activa, lo registramos en el historial
    if (teamId && activeSeason?.id) {
      const { data: existing } = await adminClient
        .from('player_season_history')
        .select('id')
        .eq('player_id', playerId)
        .eq('season_id', activeSeason.id)
        .eq('team_id', teamId)
        .maybeSingle();
        
      if (!existing) {
        await adminClient.from('player_season_history').insert({
          player_id: playerId,
          team_id: teamId,
          season_id: activeSeason.id,
          club_id: context.profile.club_id,
          status: 'active'
        });
      }
    }

    revalidatePath('/dashboard/club/miembros');
    revalidatePath('/dashboard/club/miembros/archivo');
    
    return { success: true };
  } catch (err: any) {
    return { success: false, error: { message: err.message } };
  }
}

export async function deletePlayerAction(playerId: string) {
  try {
    const { context, error: authError } = await getAuthenticatedContext();
    if (!context || authError) {
      return { success: false, error: { message: authError || "No autenticado" } };
    }

    const userRole = (context.profile.role || "").toLowerCase();
    const isAdmin = ADMIN_ROLES.some(r => r.toLowerCase() === userRole) || userRole === 'secretaria' || userRole === 'secretario';
    if (!isAdmin) {
      return { success: false, error: { message: "Solo administración o secretaría del club pueden ejecutar la supresión definitiva de jugadores" } };
    }

    const adminClient = createAdminClient();
    const access = await canUserAccessPlayer(adminClient, context, playerId);
    if (!access.allowed || !access.player || access.player.club_id !== context.profile.club_id) {
      return { success: false, error: { message: access.reason || "No autorizado para eliminar este jugador" } };
    }

    // 1. Intentar primero la RPC transaccional de retención/supresión (respeta ON DELETE RESTRICT -> legal_hold_erased)
    const { data: rpcResult, error: rpcError } = await adminClient.rpc('purge_player_performance_data', {
      p_club_id: context.profile.club_id,
      p_player_id: playerId,
      p_mode: 'manual_erasure',
      p_erasure_request_id: null,
      p_reason_code: 'RGPD_PROOF',
      p_legal_ref: null,
      p_dry_run: false,
    });

    if (!rpcError && rpcResult) {
      revalidatePath('/dashboard/club/miembros');
      revalidatePath('/dashboard/club/miembros/archivo');
      revalidatePath('/dashboard/equipos');
      return { success: true, erasureMode: rpcResult.erasure_mode };
    }

    // 2. Fallback compatible si la migración 09 aún no está desplegada en el entorno:
    //    incluye explícitamente player_training_metrics antes del borrado físico.
    const cascadeDeletions = [
      adminClient.from('player_training_metrics').delete().eq('player_id', playerId),
      adminClient.from('attendance').delete().eq('player_id', playerId),
      adminClient.from('convocatorias').delete().eq('player_id', playerId),
      adminClient.from('partidos_convocados').delete().eq('player_id', playerId),
      adminClient.from('player_evaluations').delete().eq('player_id', playerId),
      adminClient.from('player_wellness').delete().eq('player_id', playerId),
      adminClient.from('player_notes').delete().eq('player_id', playerId),
      adminClient.from('player_injuries').delete().eq('player_id', playerId),
      adminClient.from('player_penalties').delete().eq('player_id', playerId),
      adminClient.from('player_equipment').delete().eq('player_id', playerId),
      adminClient.from('player_fees').delete().eq('player_id', playerId),
      adminClient.from('player_authorizations').delete().eq('player_id', playerId),
      adminClient.from('player_documents').delete().eq('player_id', playerId),
      adminClient.from('player_medical_records').delete().eq('player_id', playerId),
      adminClient.from('player_tutors').delete().eq('player_id', playerId),
      adminClient.from('player_season_history').delete().eq('player_id', playerId).eq('club_id', context.profile.club_id),
    ];
    await Promise.allSettled(cascadeDeletions);

    const { error } = await adminClient
      .from('players')
      .delete()
      .eq('id', playerId)
      .eq('club_id', context.profile.club_id);

    if (error) {
      console.error("Error deleting player:", error);
      return { success: false, error };
    }

    revalidatePath('/dashboard/club/miembros');
    revalidatePath('/dashboard/club/miembros/archivo');
    revalidatePath('/dashboard/equipos');
    revalidatePath('/dashboard/equipos/[teamId]/plantilla', 'page');
    revalidatePath('/dashboard/equipos/[teamId]/asistencia', 'page');
    
    return { success: true };
  } catch (err: any) {
    return { success: false, error: { message: err.message } };
  }
}


export async function getPlayerTutorsAction(playerId: string) {
  try {
    const { context, error: authError } = await getAuthenticatedContext();
    if (!context || authError) {
      return { success: false, error: authError || "No autenticado" };
    }

    const supabase = createAdminClient();
    const access = await canUserAccessPlayer(supabase, context, playerId);
    if (!access.allowed || !access.player || access.player.club_id !== context.profile.club_id) {
      return { success: false, error: access.reason || "No autorizado" };
    }

    const { data, error } = await supabase
      .from('player_tutors')
      .select('profiles(id, first_name, last_name, email, role)')
      .eq('player_id', playerId);

    if (error) {
      return { success: false, error: error.message };
    }
    
    return { success: true, tutors: data };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function getClubStaffAction(clubId: string) {
  try {
    const { context, error: authError } = await getAuthenticatedContext();
    if (!context || authError) {
      return { success: false, error: authError || "No autenticado" };
    }

    if (context.profile.club_id !== clubId) {
      return { success: false, error: "No tienes permisos para ver el staff de este club" };
    }

    const adminClient = createAdminClient();
    const { data, error } = await adminClient
      .from('profiles')
      .select(`
        id, 
        first_name, 
        last_name, 
        email, 
        role,
        roles,
        phone,
        dni,
        birth_date,
        license_number,
        avatar_url,
        linked_player_id,
        team_coaches(role, teams(id, name, color))
      `)
      .eq('club_id', clubId)
      .or('role.in.(admin,coordinador,entrenador,coach,utillero,directivo,secretario,tesorero,delegado,preparador_fisico,metodologo,socio),roles.ov.{admin,coordinador,entrenador,coach,utillero,directivo,secretario,tesorero,delegado,preparador_fisico,metodologo,socio}');
    
    if (error) throw error;

    const mappedData = data.map(profile => {
      const tcArray = profile.team_coaches || [];
      const teamsArray = tcArray.map((tc: any) => ({
        id: tc.teams?.id,
        name: tc.teams?.name,
        color: tc.teams?.color,
        role: tc.role || 'Entrenador'
      })).filter((t: any) => Boolean(t.id));
      return {
        ...profile,
        teams: teamsArray,
        team_coaches: undefined
      };
    });

    return { success: true, data: mappedData };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function revokeImageConsentAction(playerId: string) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }

    // Captura estricta legal RGPD para revocación
    const headersList = await headers();
    const ip = headersList.get('x-forwarded-for') || headersList.get('x-real-ip') || 'IP desconocida';
    const timestamp = new Date().toISOString();

    // Actualizar solo si el usuario actual es el tutor
    const { error } = await supabase
      .from('players')
      .update({
        consent_image: false,
        consent_image_at: timestamp,
        consent_ip: ip
      })
      .eq('id', playerId)
      .eq('tutor_id', user.id);

    if (error) throw error;
    
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function assignPlayerToTeamAction(playerId: string, teamId: string) {
  try {
    const { context, error: authError } = await getAuthenticatedContext();
    if (!context || authError) {
      return { success: false, error: { message: authError || "No autenticado" } };
    }

    if (!ADMIN_ROLES.includes(context.profile.role) && !COACH_ROLES.includes(context.profile.role)) {
      return { success: false, error: { message: "No tienes permisos para asignar jugadores a equipos" } };
    }

    const adminClient = createAdminClient();
    const access = await canUserAccessPlayer(adminClient, context, playerId);
    if (!access.allowed || !access.player || access.player.club_id !== context.profile.club_id) {
      return { success: false, error: { message: access.reason || "No autorizado sobre este jugador" } };
    }

    if (teamId) {
      const { data: team } = await adminClient
        .from('teams')
        .select('id, club_id')
        .eq('id', teamId)
        .eq('club_id', context.profile.club_id)
        .maybeSingle();

      if (!team) {
        return { success: false, error: { message: "El equipo seleccionado no pertenece a tu club" } };
      }
    }

    const { error } = await adminClient
      .from('players')
      .update({ team_id: teamId || null })
      .eq('id', playerId)
      .eq('club_id', context.profile.club_id);

    if (error) {
      return { success: false, error };
    }

    revalidatePath('/dashboard/club/miembros');
    revalidatePath('/admin/secretaria');
    revalidatePath('/admin');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: { message: err.message } };
  }
}

export async function uploadPlayerAvatarAction(playerId: string, formData: FormData) {
  try {
    const { context, error: authError } = await getAuthenticatedContext();
    if (!context || authError) return { success: false, error: authError || "No autenticado" };

    const file = formData.get('file') as File;
    if (!file) return { success: false, error: "No se proporcionó archivo de imagen" };

    const adminClient = createAdminClient();
    const access = await canUserAccessPlayer(adminClient, context, playerId);
    if (!access.allowed || !access.player || access.player.club_id !== context.profile.club_id) {
      return { success: false, error: access.reason || "No autorizado para cambiar el avatar de este jugador" };
    }

    const fileExt = file.name.split('.').pop() || 'jpg';
    const fileName = `${playerId}-${Date.now()}.${fileExt}`;
    const filePath = `jugadores/${fileName}`;

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const { error: uploadError } = await adminClient.storage
      .from('avatars')
      .upload(filePath, buffer, {
        contentType: file.type || 'image/jpeg',
        upsert: true
      });

    if (uploadError) {
      console.error("Admin Storage Upload Error:", uploadError);
      return { success: false, error: uploadError.message };
    }

    const { data: { publicUrl } } = adminClient.storage
      .from('avatars')
      .getPublicUrl(filePath);

    const { error: updateError } = await adminClient
      .from('players')
      .update({ avatar_url: publicUrl })
      .eq('id', playerId)
      .eq('club_id', context.profile.club_id);

    if (updateError) {
      console.error("Admin DB Update Error:", updateError);
      return { success: false, error: updateError.message };
    }

    revalidatePath(`/dashboard/equipos/[teamId]/jugador/${playerId}`, 'page');
    return { success: true, publicUrl };
  } catch (err: any) {
    console.error("uploadPlayerAvatarAction catch error:", err);
    return { success: false, error: err.message };
  }
}



