"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Shield,
  FileText,
  ArrowLeft,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Lock,
  Info,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  getOwnFlexibleRgpdStateAction,
  acknowledgePrivacyPolicyReadAction,
  recordFlexibleRgpdDecisionAction,
} from "@/app/actions/flexible-rgpd-actions";
import type { RgpdDecisionType, RgpdPurposeId } from "@/lib/rgpd/flexible-consent-service";

const POLICY_VERSION = "2026.1";

interface PurposeSectionDef {
  purpose: RgpdPurposeId;
  title: string;
  dataCollected: string;
  purposeText: string;
  accessText: string;
  retentionText: string;
  revocationText: string;
}

const MODULE_SECTIONS: PurposeSectionDef[] = [
  {
    purpose: "seguimiento_rpe_entrenamiento",
    title: "2. RPE — Percepción del esfuerzo de entrenamiento",
    dataCollected: "Valoración numérica subjetiva del esfuerzo percibido (escala 1–10) tras entrenamientos o partidos. Sin datos clínicos ni texto libre.",
    purposeText: "Ajustar cargas de entrenamiento y prevenir sobrecargas deportivas. Disponible para todas las categorías (menores con representación legal acreditada).",
    accessText: "Propio jugador/representante y cuerpo técnico activo asignado al equipo concreto.",
    retentionText: "Durante la temporada activa mientras exista autorización; supresión al cierre de temporada y en un máximo de 15 días naturales tras revocación o baja.",
    revocationText: "Puedes retirar esta autorización en cualquier momento pulsando REVOCAR o escribiendo a csportingsaladar@gmail.com, sin penalización deportiva.",
  },
  {
    purpose: "seguimiento_hooper_15_plus",
    title: "3. Hooper 15+ — Sueño, fatiga, estrés y dolor muscular (DOMS)",
    dataCollected: "Exclusivamente 4 indicadores subjetivos (escala 1–5): calidad del sueño, fatiga, estrés y dolor muscular tardío (DOMS). Sin lesiones, diagnósticos ni texto libre.",
    purposeText: "Prevención de fatiga y ajuste de carga deportiva para jugadores a partir de su 15.º cumpleaños exacto (entre 15 y 17 años con representación legal acreditada).",
    accessText: "Propio jugador/representante y técnicos activos del equipo. Administración y Secretaría sin acceso a respuestas individuales.",
    retentionText: "Durante la temporada activa mientras exista autorización; supresión en un máximo de 15 días naturales tras revocación o baja.",
    revocationText: "Puedes retirar esta autorización en cualquier momento pulsando REVOCAR o escribiendo a csportingsaladar@gmail.com, sin afectar al resto de la aplicación.",
  },
  {
    purpose: "tratamiento_salud_clinica",
    title: "4. Salud clínica — Lesiones, evolución, tratamientos y retorno deportivo",
    dataCollected: "Información sobre lesiones deportivas, seguimiento evolutivo, tratamientos y valoraciones funcionales de retorno al deporte.",
    purposeText: "Seguimiento sanitario y deportivo de lesiones para cuidar la recuperación segura del deportista cuando el club disponga del servicio habilitado.",
    accessText: "Exclusivamente personal sanitario expresamente autorizado y el propio jugador/representante. Sin acceso clínico para Administración ni entrenadores.",
    retentionText: "Conservación conforme a los plazos legales y sanitarios aplicables al servicio (pendiente de concreción jurídica definitiva).",
    revocationText: "Puedes retirar esta autorización en cualquier momento pulsando REVOCAR o escribiendo a csportingsaladar@gmail.com, deteniendo cualquier tratamiento futuro.",
  },
  {
    purpose: "tratamiento_antropometria",
    title: "5. Antropometría — Peso, talla, pliegues y evolución corporal",
    dataCollected: "Mediciones y evolución corporal (peso, talla, pliegues y parámetros físicos de seguimiento).",
    purposeText: "Seguimiento físico evolutivo del deportista para adaptar la preparación física cuando el servicio esté disponible.",
    accessText: "Personal técnico o sanitario expresamente autorizado y el propio jugador/representante. Sin acceso para Administración ni Secretaría.",
    retentionText: "Conservación durante la temporada deportiva conforme al plazo definitivo que establezca el club.",
    revocationText: "Puedes retirar esta autorización en cualquier momento pulsando REVOCAR o escribiendo a csportingsaladar@gmail.com, sin afectar a ningún otro apartado.",
  },
];

const MEDIA_SECTIONS: PurposeSectionDef[] = [
  {
    purpose: "difusion_web",
    title: "6A. Difusión de imágenes y vídeos en la web oficial del club",
    dataCollected: "Fotografías y vídeos tomados en entrenamientos, partidos y actos del club.",
    purposeText: "Publicación informativa y deportiva en la web oficial del Club Sporting Saladar.",
    accessText: "Público general de la web oficial del club.",
    retentionText: "Mientras exista autorización vigente y no se solicite retirada.",
    revocationText: "Puedes retirar esta autorización en cualquier momento pulsando REVOCAR o escribiendo a csportingsaladar@gmail.com.",
  },
  {
    purpose: "difusion_redes",
    title: "6B. Difusión de imágenes y vídeos en redes sociales del club",
    dataCollected: "Fotografías y vídeos de la actividad deportiva.",
    purposeText: "Comunicación deportiva en perfiles oficiales de redes sociales del club.",
    accessText: "Seguidores y usuarios de las redes sociales oficiales.",
    retentionText: "Mientras exista autorización vigente.",
    revocationText: "Puedes retirar esta autorización en cualquier momento pulsando REVOCAR o escribiendo a csportingsaladar@gmail.com.",
  },
];

async function computeSha256Hex(text: string): Promise<string | undefined> {
  if (typeof window === "undefined" || !window.crypto?.subtle) return undefined;
  const encoded = new TextEncoder().encode(text);
  const digest = await window.crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export default function PrivacidadPage() {
  const [loaded, setLoaded] = useState(false);
  const [eligible, setEligible] = useState(false);
  const [readChecked, setReadChecked] = useState(false);
  const [policyReadAt, setPolicyReadAt] = useState<string | null>(null);
  const [policySha256, setPolicySha256] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<
    Record<string, { status: string; decidedAt?: string | null; sha256?: string | null }>
  >({});

  const loadState = useCallback(async () => {
    const res = await getOwnFlexibleRgpdStateAction();
    setLoaded(true);
    if (res.success) {
      setEligible(res.eligible);
      setPolicyReadAt(res.policyReadAt ?? null);
      setPolicySha256(res.policySha256 ?? null);
      const map: Record<string, { status: string; decidedAt?: string | null; sha256?: string | null }> = {};
      for (const p of res.purposes) {
        map[p.purpose] = { status: p.status, decidedAt: p.decidedAt, sha256: p.documentSha256 ?? null };
      }
      setDecisions(map);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleConfirmGeneralInfo = async () => {
    setBusyKey("general");
    try {
      const text = "Club Sporting Saladar CIF G03671971 - Informacion general RGPD v" + POLICY_VERSION;
      const hash = await computeSha256Hex(text);
      const res = await acknowledgePrivacyPolicyReadAction({
        policyVersion: POLICY_VERSION,
        documentSha256: hash,
      });
      if (!res.success) {
        toast.error(res.error || "No se pudo registrar la lectura");
      } else {
        setPolicyReadAt(res.recordedAt ?? new Date().toISOString());
        setPolicySha256(res.documentSha256 ?? hash ?? null);
        toast.success("Lectura de la información general RGPD registrada");
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleIndividualDecision = async (section: PurposeSectionDef, decision: RgpdDecisionType) => {
    setBusyKey(`${section.purpose}:${decision}`);
    try {
      const exactText = [
        section.title,
        section.dataCollected,
        section.purposeText,
        section.accessText,
        section.retentionText,
        section.revocationText,
      ].join("\n");
      const hash = await computeSha256Hex(exactText);
      const res = await recordFlexibleRgpdDecisionAction({
        purpose: section.purpose,
        decision,
        documentVersion: POLICY_VERSION,
        documentSha256: hash,
      });
      if (!res.success) {
        toast.error(res.error || "No se pudo registrar tu decisión");
      } else {
        setDecisions((prev) => ({
          ...prev,
          [section.purpose]: {
            status: decision,
            decidedAt: res.decidedAt ?? new Date().toISOString(),
            sha256: res.documentSha256 ?? hash ?? null,
          },
        }));
        toast.success(`Decisión ${decision} registrada para ${section.purpose}`);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const renderSectionCard = (sec: PurposeSectionDef) => {
    const current = decisions[sec.purpose];
    const status = current?.status && current.status !== "PENDIENTE" ? current.status : null;
    return (
      <article
        key={sec.purpose}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900">{sec.title}</h3>
          <span
            className={`self-start px-2.5 py-1 rounded-full text-xs font-semibold ${
              status === "OTORGADO"
                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                : status === "DENEGADO" || status === "REVOCADO"
                ? "bg-rose-50 text-rose-800 border border-rose-200"
                : "bg-slate-100 text-slate-700 border border-slate-200"
            }`}
          >
            {status ? `Estado histórico registrado: ${status}` : "Sin decisión registrada"}
          </span>
        </div>

        <div className="text-sm text-slate-700 space-y-1.5 leading-relaxed">
          <p><strong>Datos recogidos:</strong> {sec.dataCollected}</p>
          <p><strong>Finalidad:</strong> {sec.purposeText}</p>
          <p><strong>Quién accede:</strong> {sec.accessText}</p>
          <p><strong>Conservación:</strong> {sec.retentionText}</p>
          <p><strong>Revocación:</strong> {sec.revocationText}</p>
        </div>

        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!eligible || busyKey !== null}
            onClick={() => handleIndividualDecision(sec, "OTORGADO")}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-emerald-50 hover:border-emerald-400 hover:text-emerald-900 disabled:opacity-50 text-slate-800 text-xs font-bold cursor-pointer transition-colors"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            ACEPTO
          </button>
          <button
            type="button"
            disabled={!eligible || busyKey !== null}
            onClick={() => handleIndividualDecision(sec, "DENEGADO")}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-800 text-xs font-bold cursor-pointer transition-colors"
          >
            <XCircle className="w-4 h-4 text-slate-600" />
            NO ACEPTO
          </button>
          {status === "OTORGADO" && (
            <button
              type="button"
              disabled={!eligible || busyKey !== null}
              onClick={() => handleIndividualDecision(sec, "REVOCADO")}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 disabled:opacity-50 text-rose-800 text-xs font-bold cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              REVOCAR
            </button>
          )}
        </div>

        {status && current?.decidedAt && (
          <div className="text-[11px] text-slate-500 space-y-0.5">
            <p>
              Decisión histórica guardada: <strong>{status}</strong> el{" "}
              {new Date(current.decidedAt).toLocaleString("es-ES")} (v{POLICY_VERSION})
            </p>
            {current.sha256 && (
              <p className="font-mono break-all">SHA-256 texto: {current.sha256}</p>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Privacidad y Consentimientos Independientes
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Lee cada apartado y decide individualmente con «ACEPTO» o «NO ACEPTO». Ninguna opción
              está marcada por defecto y rechazar finalidades opcionales no bloquea la aplicación.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/legal/lopd"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            <FileText className="w-4 h-4" />
            Política LOPD
          </Link>
          <Link
            href="/dashboard/mi-perfil"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4" />
            Mi Perfil
          </Link>
        </div>
      </div>

      {loaded && !eligible && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Esta cuenta no tiene una ficha de jugador o representante legal vinculada. Inicia sesión
          con una cuenta de jugador o familia para registrar o revocar autorizaciones.
        </div>
      )}

      {/* 1. INFORMACIÓN GENERAL RGPD */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 text-sm text-slate-700">
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Info className="w-4 h-4 text-emerald-700 shrink-0" />
          1. Información general RGPD
        </h2>
        <p>
          <strong>Responsable:</strong> Club Sporting Saladar (CIF <code>G03671971</code>) — C/ La
          Cruz, 7, Saladar, 03160 Almoradí (Alicante) — Contacto:{" "}
          <a href="mailto:csportingsaladar@gmail.com" className="text-emerald-700 underline">
            csportingsaladar@gmail.com
          </a>.
        </p>
        <p>
          <strong>Proveedores y alojamiento:</strong> Supabase (base de datos en <code>eu-west-1</code>,
          Irlanda; DPA/SCC/TIA pendientes de archivo) y Vercel (alojamiento en <code>dub1</code>,
          Dublín; plan Hobby sin cobertura DPA automática, pendiente de resolución contractual).
          Recordatorios automáticos desactivados.
        </p>
        <p>
          <strong>Menores y derechos:</strong> Menores de 18 años requieren representación legal
          acreditada (<code>ACREDITADA_PLENA</code>). Puedes ejercer acceso, rectificación,
          supresión, oposición, limitación, portabilidad y revocación desde esta página o en{" "}
          <code>csportingsaladar@gmail.com</code>.
        </p>
        <div className="pt-2 border-t border-slate-100 space-y-3">
          <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={readChecked}
              onChange={(e) => setReadChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
            />
            <span>
              He leído la información general de protección de datos (v{POLICY_VERSION}). Entiendo
              que esta confirmación <strong>no autoriza automáticamente</strong> RPE, Hooper 15+,
              Salud clínica, Antropometría ni difusión de imágenes.
            </span>
          </label>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={!eligible || !readChecked || busyKey !== null}
              onClick={handleConfirmGeneralInfo}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              CONFIRMAR LECTURA DE INFORMACIÓN GENERAL
            </button>
          </div>
        </div>
        {policyReadAt && (
          <p className="text-xs text-emerald-800 font-medium">
            Lectura registrada el {new Date(policyReadAt).toLocaleString("es-ES")} (v{POLICY_VERSION})
            {policySha256 ? ` · SHA-256: ${policySha256.slice(0, 16)}…` : ""}
          </p>
        )}
      </section>

      {/* 2–5. MÓDULOS DE RENDIMIENTO Y SALUD */}
      <div className="space-y-4">
        {MODULE_SECTIONS.map(renderSectionCard)}
      </div>

      {/* 6. DIFUSIÓN DE IMÁGENES Y VÍDEOS */}
      <div className="space-y-4">
        {MEDIA_SECTIONS.map(renderSectionCard)}
      </div>
    </div>
  );
}
