'use client';

import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  FileText,
  CheckCircle2,
  XCircle,
  Loader2,
  Lock,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  acceptOwnHooperRpeConsentAction,
  getOwnHooperRpeConsentStatusAction,
  revokeOwnHooperRpeConsentAction,
} from '@/app/actions/hooper-rpe-consent-actions';
import type { OwnHooperRpeConsentStatus } from '@/lib/performance/hooper-rpe-consent-service';

export function HooperRpeConsentCard() {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<OwnHooperRpeConsentStatus | null>(null);
  const [hasReadInformation, setHasReadInformation] = useState(false);
  const [grantsExplicitConsent, setGrantsExplicitConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showAcceptedText, setShowAcceptedText] = useState(false);
  const [confirmRevokeOpen, setConfirmRevokeOpen] = useState(false);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const timeoutPromise = new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), 8000)
      );
      const res = await Promise.race([
        getOwnHooperRpeConsentStatusAction(),
        timeoutPromise,
      ]);
      setStatus(res);
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  if (loading) {
    return (
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
        Cargando estado de consentimiento Hooper/RPE...
      </div>
    );
  }

  // Solo visible para cuentas de deportistas (no mostrar a entrenadores, familias o admins sin ficha titular)
  if (!status || status.eligibilityBlockCode === 'NOT_A_PLAYER_ACCOUNT' || status.eligibilityBlockCode === 'UNAUTHENTICATED') {
    return null;
  }

  // Menores de 18 años o fecha de nacimiento ausente/inválida: bloqueado sin opción de aceptación
  if (!status.eligibleForUi) {
    return (
      <div className="bg-white p-6 rounded-2xl border border-amber-200 shadow-sm space-y-3">
        <div className="flex items-center gap-2 text-amber-800">
          <Lock className="w-5 h-5" />
          <h2 className="text-lg font-bold">Consentimiento para seguimiento Hooper/RPE</h2>
        </div>
        <p className="text-sm text-slate-600">
          {status.eligibilityMessage ||
            'Esta opción no está disponible para tu cuenta. El seguimiento Hooper/RPE está restringido a deportistas mayores de 18 años con fecha de nacimiento verificada.'}
        </p>
      </div>
    );
  }

  const handleAccept = async () => {
    if (!hasReadInformation || !grantsExplicitConsent || submitting) return;
    setSubmitting(true);
    try {
      const res = await acceptOwnHooperRpeConsentAction({
        hasReadInformation,
        grantsExplicitConsent,
      });
      if (!res.success) {
        toast.error(res.error || 'No se pudo registrar el consentimiento.');
      } else {
        toast.success(res.message || 'Consentimiento registrado correctamente.');
        setHasReadInformation(false);
        setGrantsExplicitConsent(false);
        await loadStatus();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await revokeOwnHooperRpeConsentAction();
      if (!res.success) {
        toast.error(res.error || 'No se pudo registrar la revocación.');
      } else {
        toast.success(res.message || 'Revocación registrada con efecto inmediato.');
        setConfirmRevokeOpen(false);
        await loadStatus();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const activeDoc = status.activeDocument;

  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-6 h-6 text-indigo-600" />
          <div>
            <h2 className="text-lg font-bold text-slate-900">Consentimiento para seguimiento Hooper/RPE</h2>
            <p className="text-xs text-slate-500">
              Finalidad independiente (RGPD v2 · Exclusivo mayores de 18 años)
            </p>
          </div>
        </div>
        {status.state === 'granted' && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5" /> Consentimiento vigente
          </span>
        )}
        {(status.state === 'revoked' || status.state === 'denied') && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle className="w-3.5 h-3.5" />
            {status.state === 'revoked' ? 'Consentimiento revocado' : 'Consentimiento denegado'}
          </span>
        )}
        {status.state === 'pending' && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            Pendiente de decisión
          </span>
        )}
      </div>

      {/* Sin documento aprobado vigente */}
      {status.eligibilityBlockCode === 'NO_APPROVED_DOCUMENT' && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 flex gap-3">
          <ShieldAlert className="w-5 h-5 shrink-0 text-amber-600 mt-0.5" />
          <div>
            <p className="font-semibold">Consentimiento todavía no disponible</p>
            <p className="mt-1 text-amber-800">
              El club aún no ha publicado una cláusula legal aprobada y vigente para el seguimiento Hooper/RPE. No se recogen respuestas hasta completar la aprobación institucional.
            </p>
          </div>
        </div>
      )}

      {/* ESTADO OTORGADO */}
      {status.state === 'granted' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-emerald-50/50 border border-emerald-100 text-sm">
            <div>
              <span className="text-xs font-semibold text-slate-500 block">Fecha y hora de aceptación (UTC)</span>
              <span className="font-mono text-slate-900">{status.decidedAtUtc || '—'}</span>
            </div>
            <div>
              <span className="text-xs font-semibold text-slate-500 block">Versión aceptada</span>
              <span className="font-mono text-slate-900">{status.acceptedVersionCode || '—'}</span>
            </div>
          </div>

          {status.acceptedDocumentText && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAcceptedText((v) => !v)}
                className="w-full px-4 py-2.5 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-sm font-semibold text-slate-700"
              >
                <span className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-indigo-600" />
                  Consultar texto íntegro de la cláusula aceptada
                </span>
                {showAcceptedText ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {showAcceptedText && (
                <div className="p-4 max-h-64 overflow-y-auto whitespace-pre-wrap text-xs text-slate-700 bg-white border-t border-slate-200">
                  {status.acceptedDocumentText}
                </div>
              )}
            </div>
          )}

          {!confirmRevokeOpen ? (
            <button
              type="button"
              onClick={() => setConfirmRevokeOpen(true)}
              className="px-4 py-2 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 text-sm font-semibold transition-colors"
            >
              Revocar consentimiento Hooper/RPE
            </button>
          ) : (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-3">
              <p className="text-sm text-rose-900">
                Al revocar, se bloqueará inmediatamente cualquier nueva recogida y acceso a tus respuestas Hooper/RPE, y tus registros anteriores pasarán a la cola de purga (plazo máximo 15 días). Negarte o revocar no conlleva ninguna penalización deportiva.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleRevoke}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold"
                >
                  {submitting ? 'Registrando revocación...' : 'Confirmar revocación inmediata'}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setConfirmRevokeOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ESTADO REVOCADO O DENEGADO */}
      {(status.state === 'revoked' || status.state === 'denied') && (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">
            {status.state === 'revoked'
              ? 'Has revocado tu consentimiento para Hooper/RPE.'
              : 'Has denegado tu consentimiento para Hooper/RPE.'}
          </p>
          <p>
            No se recogerán nuevas respuestas Hooper/RPE ni se penalizará tu participación en entrenamientos, partidos ni Rendimiento ordinario.
          </p>
          {status.purgePendingMessage && (
            <p className="text-xs text-slate-600 border-t border-slate-200 pt-2">
              {status.purgePendingMessage}
            </p>
          )}
        </div>
      )}

      {/* ESTADO PENDIENTE CON DOCUMENTO APROBADO VIGENTE */}
      {status.state === 'pending' && activeDoc && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4 rounded-xl bg-indigo-50/50 border border-indigo-100 text-xs text-slate-700">
            <div><strong>Finalidad:</strong> Seguimiento voluntario de bienestar (Hooper) y carga deportiva percibida (RPE).</div>
            <div><strong>Datos recogidos:</strong> Escalas subjetivas de sueño, fatiga, dolor muscular, estrés, ánimo y esfuerzo percibido.</div>
            <div><strong>Sin diagnóstico médico:</strong> No constituye asistencia sanitaria ni diagnóstico clínico.</div>
            <div><strong>Destinatarios y acceso:</strong> Propio deportista, preparador físico autorizado y (solo RPE si está habilitado) entrenador asignado.</div>
            <div><strong>Conservación y derechos:</strong> Revocación inmediata con purga en máximo 15 días y derechos RGPD ante el club y la AEPD.</div>
            <div><strong>Sin penalización deportiva:</strong> Negarse o revocar no afecta a entrenamientos, convocatorias ni Rendimiento ordinario.</div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span><strong>Versión:</strong> <code className="font-mono">{activeDoc.versionCode}</code></span>
              <span><strong>Vigente desde (UTC):</strong> <code className="font-mono">{activeDoc.effectiveFrom}</code></span>
              <span><strong>SHA-256:</strong> <code className="font-mono">{activeDoc.textSha256.slice(0, 16)}…</code></span>
            </div>
            <div className="p-4 max-h-64 overflow-y-auto whitespace-pre-wrap text-xs text-slate-700 bg-white">
              {activeDoc.fullText}
            </div>
          </div>

          {/* Dos casillas independientes inicialmente desmarcadas */}
          <div className="space-y-3 pt-1">
            <label className="flex items-start gap-3 text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={hasReadInformation}
                onChange={(e) => setHasReadInformation(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Confirmo que he leído y comprendido la información.</span>
            </label>

            <label className="flex items-start gap-3 text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={grantsExplicitConsent}
                onChange={(e) => setGrantsExplicitConsent(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Otorgo expresamente mi consentimiento voluntario para el tratamiento descrito.</span>
            </label>
          </div>

          <button
            type="button"
            disabled={!hasReadInformation || !grantsExplicitConsent || submitting}
            onClick={handleAccept}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-sm transition-colors"
          >
            {submitting ? 'Registrando consentimiento...' : 'Aceptar y registrar consentimiento explícito'}
          </button>
        </div>
      )}
    </div>
  );
}
