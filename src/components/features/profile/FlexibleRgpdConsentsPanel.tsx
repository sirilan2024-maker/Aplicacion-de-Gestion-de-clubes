"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Shield, CheckCircle2, XCircle, Lock, FileText } from "lucide-react";
import toast from "react-hot-toast";
import {
  getOwnFlexibleRgpdStateAction,
  acknowledgePrivacyPolicyReadAction,
  recordFlexibleRgpdDecisionAction,
} from "@/app/actions/flexible-rgpd-actions";
import type { RgpdDecisionType, RgpdPurposeId } from "@/lib/rgpd/flexible-consent-service";

export interface FlexiblePurposeItem {
  purpose: string;
  label: string;
  status: "OTORGADO" | "DENEGADO" | "REVOCADO" | "PENDIENTE";
  documentVersion?: string | null;
  decidedAt?: string | null;
  blockedByClubPolicy?: boolean;
  requiresMinorAccreditation?: boolean;
  minorAccredited?: boolean;
}

interface FlexibleRgpdConsentsPanelProps {
  policyReadAt?: string | null;
  policyVersion?: string;
  purposes?: FlexiblePurposeItem[];
  onAcknowledgePolicy?: () => Promise<void>;
  onDecisionChange?: (purpose: string, decision: "OTORGADO" | "DENEGADO" | "REVOCADO") => Promise<void>;
}

export function FlexibleRgpdConsentsPanel(props: FlexibleRgpdConsentsPanelProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(Boolean(props.purposes));
  const [eligible, setEligible] = useState(Boolean(props.purposes));
  const [policyReadAt, setPolicyReadAt] = useState<string | null>(props.policyReadAt ?? null);
  const [policyVersion, setPolicyVersion] = useState<string>(props.policyVersion ?? "2026.1");
  const [purposes, setPurposes] = useState<FlexiblePurposeItem[]>(props.purposes ?? []);

  const refreshFromServer = useCallback(async () => {
    if (props.purposes) return;
    const state = await getOwnFlexibleRgpdStateAction();
    if (state.success && state.eligible) {
      setEligible(true);
      setPolicyReadAt(state.policyReadAt);
      setPolicyVersion(state.policyVersion);
      setPurposes(state.purposes);
    } else {
      setEligible(false);
    }
    setLoaded(true);
  }, [props.purposes]);

  useEffect(() => {
    refreshFromServer();
  }, [refreshFromServer]);

  const handlePolicyRead = async () => {
    setBusyKey("policy");
    try {
      if (props.onAcknowledgePolicy) {
        await props.onAcknowledgePolicy();
      } else {
        const res = await acknowledgePrivacyPolicyReadAction();
        if (!res.success) {
          toast.error(res.error || "No se pudo registrar la lectura");
        } else {
          toast.success("Lectura de Política de Privacidad registrada");
          await refreshFromServer();
        }
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDecision = async (purpose: string, decision: RgpdDecisionType) => {
    setBusyKey(`${purpose}:${decision}`);
    try {
      if (props.onDecisionChange) {
        await props.onDecisionChange(purpose, decision);
      } else {
        const res = await recordFlexibleRgpdDecisionAction({
          purpose: purpose as RgpdPurposeId,
          decision,
        });
        if (!res.success) {
          toast.error(res.error || "No se pudo registrar la decisión");
        } else {
          toast.success("Decisión RGPD registrada con trazabilidad");
          await refreshFromServer();
        }
      }
    } finally {
      setBusyKey(null);
    }
  };

  if (!loaded || !eligible) {
    return null;
  }

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Privacidad y Consentimientos Independientes (RGPD)</h2>
            <p className="text-xs text-slate-500">
              Puedes aceptar, rechazar o revocar cada finalidad opcional de forma independiente sin perder acceso al resto de la aplicación.
            </p>
          </div>
        </div>
        <Link
          href="/legal/lopd"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline shrink-0"
        >
          <FileText className="w-3.5 h-3.5" />
          Política de Privacidad
        </Link>
      </div>

      {/* Lectura de política separada del consentimiento */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-800">
            Información de privacidad (versión {policyVersion})
          </p>
          <p className="text-xs text-slate-500">
            {policyReadAt
              ? `Lectura registrada el ${new Date(policyReadAt).toLocaleDateString("es-ES")}. (La lectura es informativa y no supone aceptar finalidades opcionales.)`
              : "La lectura de la política es informativa y no bloquea tu acceso ni sustituye ningún consentimiento opcional."}
          </p>
        </div>
        {!policyReadAt && (
          <button
            type="button"
            disabled={busyKey === "policy"}
            onClick={handlePolicyRead}
            className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-medium hover:bg-slate-700 disabled:opacity-50"
          >
            Marcar política como leída
          </button>
        )}
      </div>

      {/* Listado independiente por finalidad */}
      <div className="divide-y divide-slate-100">
        {purposes.map((item) => {
          const disabledByMinor = Boolean(item.requiresMinorAccreditation && !item.minorAccredited);
          const locked = Boolean(item.blockedByClubPolicy || disabledByMinor);
          return (
            <div key={item.purpose} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 max-w-xl">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-slate-900">{item.label}</span>
                  {item.blockedByClubPolicy && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600">
                      <Lock className="w-3 h-3" /> Desactivado
                    </span>
                  )}
                  {!item.blockedByClubPolicy && item.status === "OTORGADO" && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700">
                      <CheckCircle2 className="w-3 h-3" /> Aceptado
                    </span>
                  )}
                  {!item.blockedByClubPolicy && (item.status === "DENEGADO" || item.status === "REVOCADO") && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700">
                      <XCircle className="w-3 h-3" /> {item.status === "REVOCADO" ? "Revocado" : "Rechazado"}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  {disabledByMinor
                    ? "Requiere acreditación plena del representante legal (ACREDITADA_PLENA) en Secretaría."
                    : item.decidedAt
                    ? `Última decisión: ${item.status} · Versión ${item.documentVersion || "vigente"} · ${new Date(item.decidedAt).toLocaleDateString("es-ES")}`
                    : "Sin decisión registrada todavía (opcional)."}
                </p>
              </div>

              {!locked && (
                <div className="flex items-center gap-2">
                  {item.status !== "OTORGADO" && (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleDecision(item.purpose, "OTORGADO")}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Aceptar
                    </button>
                  )}
                  {item.status === "PENDIENTE" && (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleDecision(item.purpose, "DENEGADO")}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
                    >
                      Rechazar
                    </button>
                  )}
                  {item.status === "OTORGADO" && (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleDecision(item.purpose, "REVOCADO")}
                      className="px-3 py-1.5 rounded-lg border border-rose-300 text-rose-700 text-xs font-medium hover:bg-rose-50 disabled:opacity-50"
                    >
                      Revocar
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
