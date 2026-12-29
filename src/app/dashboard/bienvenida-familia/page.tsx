import Link from "next/link";
import { redirect } from "next/navigation";
import { Shield, User, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { resolveOrAutoLinkFamilyPlayer } from "@/lib/family-helpers";

export const dynamic = "force-dynamic";

export default async function BienvenidaFamiliaPage() {
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();

  if (!authData?.user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, roles, full_name")
    .eq("id", authData.user.id)
    .maybeSingle();

  const role = (profile?.role || "").toLowerCase().trim();
  const roles: string[] = Array.isArray(profile?.roles) ? profile.roles : [];
  const isStaff =
    ["admin", "superadmin", "coordinador", "coordinador_general", "entrenador", "coach", "metodologo", "metodologia", "utillero"].includes(role) ||
    roles.some((r) => ["admin", "superadmin", "coordinador", "coordinador_general"].includes((r || "").toLowerCase()));

  // Evitar cualquier redirección circular hacia /dashboard:
  // si el usuario es staff sin perfil familia, dirigir a su panel concreto (/admin/inicio o /dashboard/mi-perfil).
  if (isStaff && !["familia", "family", "familiar", "tutor", "jugador"].includes(role)) {
    redirect("/dashboard/mi-perfil");
  }

  // Si existe un menor activo con acreditación plena vigente (ACREDITADA_PLENA, revoked_at IS NULL),
  // redirigir directamente a su ficha sin pasar por /dashboard.
  const accreditedPlayerId = await resolveOrAutoLinkFamilyPlayer(authData.user.id, authData.user.email);
  if (accreditedPlayerId) {
    redirect(`/dashboard/family/e/${accreditedPlayerId}/perfil`);
  }

  return (
    <div className="max-w-2xl mx-auto py-8 px-4 space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
            <Shield className="w-6 h-6 text-emerald-700" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">
              Bienvenido al Portal de Familias
            </h1>
            <p className="text-xs text-slate-500">
              Club Sporting Saladar · Acceso seguro y verificado
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-700 leading-relaxed">
          Tu cuenta está activa, pero todavía no consta ninguna acreditación de representación legal
          vigente (<code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">ACREDITADA_PLENA</code>)
          asociada a un jugador activo del club. Por seguridad y protección de menores, no se muestra
          información de ningún jugador hasta completar la verificación por parte del club.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          <Link
            href="/dashboard/privacidad"
            className="flex items-center justify-between gap-2 p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-50 text-emerald-950 font-semibold text-sm transition-colors"
          >
            <span className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-700" />
              Privacidad RGPD
            </span>
            <ArrowRight className="w-4 h-4 text-emerald-700" />
          </Link>

          <Link
            href="/dashboard/mi-perfil"
            className="flex items-center justify-between gap-2 p-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-900 font-semibold text-sm transition-colors"
          >
            <span className="flex items-center gap-2">
              <User className="w-4 h-4 text-slate-600" />
              Mi Perfil
            </span>
            <ArrowRight className="w-4 h-4 text-slate-600" />
          </Link>
        </div>
      </div>
    </div>
  );
}
