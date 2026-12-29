"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Shield, ArrowRight } from "lucide-react";
import { getOwnFlexibleRgpdStateAction } from "@/app/actions/flexible-rgpd-actions";

/**
 * Aviso no bloqueante de primer acceso / siguiente acceso para usuarios sin
 * constancia de lectura de la versión vigente de la información RGPD.
 * Nunca bloquea el acceso general ni marca consentimientos automáticamente.
 */
export function RgpdFirstAccessNotice() {
  const pathname = usePathname();
  const [showNotice, setShowNotice] = useState(false);
  const [policyVersion, setPolicyVersion] = useState("2026.1");

  useEffect(() => {
    if (pathname === "/dashboard/privacidad") {
      setShowNotice(false);
      return;
    }
    let active = true;
    getOwnFlexibleRgpdStateAction().then((res) => {
      if (!active) return;
      if (res.success && res.eligible && !res.policyReadAt) {
        setPolicyVersion(res.policyVersion || "2026.1");
        setShowNotice(true);
      } else {
        setShowNotice(false);
      }
    });
    return () => {
      active = false;
    };
  }, [pathname]);

  if (!showNotice) return null;

  return (
    <div
      role="region"
      aria-label="Aviso informativo RGPD"
      className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-sm text-emerald-950 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-sm"
    >
      <div className="flex items-start gap-2.5">
        <Shield className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">
            Información RGPD pendiente de lectura (v{policyVersion})
          </p>
          <p className="text-xs text-emerald-800">
            Revisa la política de privacidad y gestiona tus autorizaciones opcionales de forma
            independiente. Puedes seguir usando la aplicación con normalidad.
          </p>
        </div>
      </div>
      <Link
        href="/dashboard/privacidad"
        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shrink-0"
      >
        Revisar Privacidad RGPD
        <ArrowRight className="w-3.5 h-3.5" />
      </Link>
    </div>
  );
}
