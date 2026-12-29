'use client';

import React, { useEffect, useState } from 'react';
import { ShieldCheck, Loader2, Eye, EyeOff, Clock, CheckCircle2, XCircle, AlertTriangle } from 'lucide-react';
import { getAdminHooperRpeConsentAuditPanelAction } from '@/app/actions/hooper-rpe-consent-actions';
import type { AdminHooperRpeConsentPanelResult } from '@/lib/performance/hooper-rpe-consent-service';

export function HooperRpeConsentAdminPanel() {
  const [loading, setLoading] = useState(true);
  const [includeTech, setIncludeTech] = useState(false);
  const [data, setData] = useState<AdminHooperRpeConsentPanelResult | null>(null);

  const loadPanel = async (withTech: boolean) => {
    setLoading(true);
    try {
      const res = await getAdminHooperRpeConsentAuditPanelAction({
        includeTechnicalEvidence: withTech,
      });
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPanel(includeTech);
  }, [includeTech]);

  if (loading) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-slate-200 flex items-center justify-center gap-3 text-slate-500 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
        Cargando evidencias RGPD Hooper/RPE y cola de purgas...
      </div>
    );
  }

  if (!data || !data.success) {
    return (
      <div className="bg-rose-50 p-6 rounded-2xl border border-rose-200 text-sm text-rose-800">
        {data?.error || 'No tienes permisos institucionales para consultar este panel.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <ShieldCheck className="w-6 h-6 text-indigo-600" />
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Registro RGPD v2 Hooper/RPE — Evidencias y Cola de Purgas (Solo lectura)
            </h2>
            <p className="text-xs text-slate-500">
              Sin acceso a respuestas Hooper/RPE ni datos clínicos. Todos los accesos quedan auditados.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIncludeTech((v) => !v)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700"
        >
          {includeTech ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          {includeTech ? 'Ocultar IP y User-Agent' : 'Mostrar IP y User-Agent (auditado)'}
        </button>
      </div>

      {/* Documento legal vigente */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm text-xs">
        <h3 className="text-sm font-bold text-slate-800 mb-2">Documento legal vigente (`seguimiento_rendimiento_hooper_rpe`)</h3>
        {data.activeDocument ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-slate-700">
            <div><span className="text-slate-500 block">Versión</span><code className="font-mono">{data.activeDocument.versionCode}</code></div>
            <div><span className="text-slate-500 block">SHA-256</span><code className="font-mono">{data.activeDocument.textSha256.slice(0, 20)}…</code></div>
            <div><span className="text-slate-500 block">Vigente desde (UTC)</span><code className="font-mono">{data.activeDocument.effectiveFrom}</code></div>
            <div><span className="text-slate-500 block">Aprobado por</span><span>{data.activeDocument.approvedBy || '—'}</span></div>
          </div>
        ) : (
          <p className="text-amber-700">No existe ningún documento en estado <code>APROBADO_VIGENTE</code> para esta temporada.</p>
        )}
      </div>

      {/* Cola de purgas <= 15 días */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-indigo-600" />
          <h3 className="text-sm font-bold text-slate-800">
            Cola de purgas pendientes tras revocación / baja (plazo máximo 15 días): {data.purgeQueue.length}
          </h3>
        </div>
        {data.purgeQueue.length === 0 ? (
          <p className="text-xs text-slate-500">No hay registros Hooper/RPE pendientes de purga en este club.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">Jugador (ID)</th>
                  <th className="py-2 pr-3">Motivo</th>
                  <th className="py-2 pr-3">Fecha evento (UTC)</th>
                  <th className="py-2 pr-3">Días restantes</th>
                  <th className="py-2 pr-3">Filas Hooper / RPE</th>
                  <th className="py-2">Estado SLA</th>
                </tr>
              </thead>
              <tbody>
                {data.purgeQueue.map((q) => (
                  <tr key={q.playerId} className="border-b border-slate-100">
                    <td className="py-2 pr-3 font-mono">{q.playerId}</td>
                    <td className="py-2 pr-3">{q.triggerReason}</td>
                    <td className="py-2 pr-3 font-mono">{q.triggeredAtUtc}</td>
                    <td className="py-2 pr-3">{q.daysRemaining} / {q.maxPurgeDays} d</td>
                    <td className="py-2 pr-3">{q.wellnessRows} / {q.feedbackRows}</td>
                    <td className="py-2">
                      {q.overdue ? (
                        <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" /> Vencido (&gt;15d)
                        </span>
                      ) : (
                        <span className="text-amber-700 font-semibold">Pendiente en plazo</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Tabla de consentimientos por deportista */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <h3 className="text-sm font-bold text-slate-800">Consentimientos por deportista ({data.rows.length})</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">Deportista</th>
                <th className="py-2 pr-3">Equipo</th>
                <th className="py-2 pr-3">Estado</th>
                <th className="py-2 pr-3">Fecha (UTC)</th>
                <th className="py-2 pr-3">Versión / Hash</th>
                <th className="py-2 pr-3">Método</th>
                <th className="py-2 pr-3">Purga</th>
                {includeTech && <th className="py-2">Evidencia técnica (IP / UA)</th>}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.playerId} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-semibold text-slate-800">{r.playerName}</td>
                  <td className="py-2 pr-3 text-slate-600">{r.teamName}</td>
                  <td className="py-2 pr-3">
                    {r.state === 'granted' && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Otorgado ({r.historyCount})
                      </span>
                    )}
                    {r.state === 'revoked' && (
                      <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                        <XCircle className="w-3.5 h-3.5" /> Revocado ({r.historyCount})
                      </span>
                    )}
                    {r.state === 'denied' && <span className="text-rose-600 font-semibold">Denegado</span>}
                    {r.state === 'pending' && <span className="text-slate-500">Pendiente</span>}
                  </td>
                  <td className="py-2 pr-3 font-mono">{r.decidedAtUtc || '—'}</td>
                  <td className="py-2 pr-3 font-mono">
                    {r.versionCode ? `${r.versionCode} (${(r.documentSha256 || '').slice(0, 10)}…)` : '—'}
                  </td>
                  <td className="py-2 pr-3">{r.acceptanceMethod || '—'}</td>
                  <td className="py-2 pr-3">{r.purgeStatus}</td>
                  {includeTech && (
                    <td className="py-2 font-mono text-[11px] text-slate-500">
                      {r.ipAddress || '—'} | {(r.userAgent || '—').slice(0, 45)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
