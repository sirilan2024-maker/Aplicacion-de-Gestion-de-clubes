import { createClient } from "@/lib/supabase/server";
import { COACH_ROLES, getAuthenticatedContext } from "@/lib/auth-helpers";
import { resolveOrAutoLinkFamilyPlayer } from "@/lib/family-helpers";
import { DashboardRedirect } from "@/components/layout/DashboardRedirect";
import { getIndependentModuleState } from "@/lib/performance/module-flags";

async function resolveDashboardTarget(): Promise<string> {
  const { context: ctx } = await getAuthenticatedContext();
  if (ctx?.isImpersonating) {
    const impRole = (ctx.profile.role || "").toLowerCase().trim();
    if (["jugador", "tutor", "familia", "family", "familiar"].includes(impRole)) {
      const targetPlayerId =
        ctx.impersonatedPlayerId ||
        ctx.profile.linked_player_id ||
        (await resolveOrAutoLinkFamilyPlayer(ctx.user.id, ctx.user.email));
      if (targetPlayerId) {
        return `/dashboard/family/e/${targetPlayerId}/perfil`;
      }
      return "/dashboard/bienvenida-familia";
    }
  }

  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();

  if (!authData?.user) {
    return "/login";
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, roles, linked_player_id, is_active")
    .eq("id", authData.user.id)
    .single();

  if (profile?.is_active === false) {
    return "/dashboard/bienvenida-familia";
  }

  const role = profile?.role;
  const userRoles: string[] = profile?.roles || [];

  // 1. Respetar PRIMERO el rol activo seleccionado (profile.role)
  if (role === "admin" || role === "superadmin") {
    return "/admin/inicio";
  } else if (role === "coordinador" || role === "coordinador_general") {
    return "/admin/coordinador";
  } else if (COACH_ROLES.includes(role || "")) {
    const { data: coachTeams } = await supabase
      .from("team_coaches")
      .select("team_id")
      .eq("user_id", authData.user.id)
      .limit(1);

    if ((!coachTeams || coachTeams.length === 0) && profile?.linked_player_id) {
      return `/dashboard/family/e/${profile.linked_player_id}/perfil`;
    }
    return "/dashboard/mis-equipos";
  } else if (role === "metodologo" || role === "metodologia") {
    return "/admin/metodologia";
  } else if (
    role === "fisio" ||
    role === "medico" ||
    userRoles.includes("fisio") ||
    userRoles.includes("medico")
  ) {
    return getIndependentModuleState("salud_clinica").active
      ? "/dashboard/salud"
      : "/dashboard/mi-perfil";
  } else if (role === "utillero") {
    return "/dashboard/utilleria";
  } else if (role === "jugador" || role === "tutor" || role === "familia" || role === "family") {
    const linkedId = await resolveOrAutoLinkFamilyPlayer(authData.user.id, authData.user.email);
    if (linkedId) {
      return `/dashboard/family/e/${linkedId}/perfil`;
    }
    return "/dashboard/bienvenida-familia";
  }

  // 2. Evaluar roles secundarios en profile.roles por jerarquía
  if (userRoles.includes("admin") || userRoles.includes("superadmin")) return "/admin/inicio";
  else if (userRoles.includes("coordinador") || userRoles.includes("coordinador_general")) return "/admin/coordinador";
  else if (userRoles.some((r) => COACH_ROLES.includes(r))) return "/dashboard/mis-equipos";
  else if (userRoles.includes("metodologo") || userRoles.includes("metodologia")) return "/admin/metodologia";
  else if (userRoles.includes("utillero")) return "/dashboard/utilleria";
  else if (userRoles.some((r) => ["jugador", "tutor", "family", "familia"].includes(r))) {
    const linkedId = await resolveOrAutoLinkFamilyPlayer(authData.user.id, authData.user.email);
    if (linkedId) return `/dashboard/family/e/${linkedId}/perfil`;
    return "/dashboard/bienvenida-familia";
  }

  // Fallback seguro
  const allRoles = Array.from(new Set([role, ...userRoles].filter(Boolean)));
  if (allRoles.some((r) => COACH_ROLES.includes(r as string))) {
    return "/dashboard/mis-equipos";
  }

  return "/dashboard/bienvenida-familia";
}

export default async function DashboardPage() {
  const target = await resolveDashboardTarget();
  return <DashboardRedirect target={target} />;
}
