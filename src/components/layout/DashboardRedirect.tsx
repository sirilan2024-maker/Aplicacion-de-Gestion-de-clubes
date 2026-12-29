"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

/**
 * Ejecuta una transición controlada en cliente hacia la ruta ya autorizada
 * y resuelta en servidor por DashboardPage, evitando el fallo React #310
 * de AppRouter al lanzar redirect() SSR dentro de DashboardLayout.
 */
export function DashboardRedirect({ target }: { target: string }) {
  const router = useRouter();

  useEffect(() => {
    router.replace(target);
  }, [router, target]);

  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
    </div>
  );
}
