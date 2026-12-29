'use client';

import React, { useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck, Lock, Save, History, AlertTriangle } from 'lucide-react';
import {
  getTeamHealthCollectionConfigAction,
  saveTeamHealthCollectionConfigAction,
} from '@/app/actions/global-performance-actions';
import type {
  TeamHealthCollectionConfigItem,
  TeamHealthCollectionAuditEntry,
} from '@/lib/performance/team-health-shared';
import { isValidDpoAuthorizationRef } from '@/lib/performance/team-health-shared';

export function TeamHealthCollectionPanel() {
  const [loading, setLoading] = useState(true);
  const [savingTeamId, setSavingTeamId] = useState<string | null>(null);
  const [emergencyStopped, setEmergencyStopped] = useState(false);
  const [teams, setTeams] = useState<TeamHealthCollectionConfigItem[]>([]);
  const [auditHistory, setAuditHistory] = useState<TeamHealthCollectionAuditEntry[]>([]);
  const [drafts, setDrafts] = useState<Record<string, { hooperEnabled: boolean; rpeEnabled: boolean }>>({});
  const [reason, setReason] = useState('');
  const [dpoRef, setDpoRef] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getTeamHealthCollectionConfigAction()
      .then((res) => {
        if (cancelled) return;
        if (res.success) {
          setEmergencyStopped(res.emergencyStopped);
          setTeams(res.teams);
          setAuditHistory(res.auditHistory);
          const nextDrafts: Record<string, { hooperEnabled: boolean; rpeEnabled: boolean }> = {};
          for (const t of res.teams) {
            nextDrafts[t.teamId] = {
              hooperEnabled: t.hooperEnabled,
              rpeEnabled: t.rpeEnabled,
            };
          }
          setDrafts(nextDrafts);
        } else if (res.error) {
          setFeedback({ type: 'error', msg: res.error });
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : 'Error al cargar la configuración Hooper/RPE.';
        setFeedback({ type: 'error', msg });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggle = (teamId: string, field: 'hooperEnabled' | 'rpeEnabled') => {
    setDrafts((prev) => {
      const current = prev[teamId] || { hooperEnabled: false, rpeEnabled: false };
      return {
        ...prev,
        [teamId]: { ...current, [field]: !current[field] },
      };
    });
  };

  const handleSaveTeam = async (team: TeamHealthCollectionConfigItem) => {
    const draft = drafts[team.teamId] || { hooperEnabled: false, rpeEnabled: false };
    const cleanReason = reason.trim();
    if (!cleanReason) {
      setFeedback({
        type: 'error',
        msg: 'Debe indicar un motivo (p. ej. referencia de autorización DPO) antes de guardar cambios.',
      });
      return;
    }

    const effectiveDpoRef = dpoRef.trim() || team.dpoAuthorizationRef || '';
    if ((draft.hooperEnabled || draft.rpeEnabled) && !isValidDpoAuthorizationRef(effectiveDpoRef)) {
      setFeedback({
        type: 'error',
        msg: 'No se puede activar Hooper o RPE sin una referencia formal de aprobación institucional / validación jurídica EIPD válida (distinta de PENDIENTE_DE_DOCUMENTAR).',
      });
      return;
    }

    setSavingTeamId(team.teamId);
    setFeedback(null);
    try {
      const res = await saveTeamHealthCollectionConfigAction(
        team.teamId,
        draft.hooperEnabled,
        draft.rpeEnabled,
        cleanReason,
        dpoRef.trim() || null
      );
      if (res.success && res.teams) {
        setEmergencyStopped(Boolean(res.emergencyStopped));
        setTeams(res.teams);
        setAuditHistory(res.auditHistory || []);
        const nextDrafts: Record<string, { hooperEnabled: boolean; rpeEnabled: boolean }> = {};
        for (const t of res.teams) {
          nextDrafts[t.teamId] = { hooperEnabled: t.hooperEnabled, rpeEnabled: t.rpeEnabled };
        }
        setDrafts(nextDrafts);
        setReason('');
        setFeedback({
          type: 'success',
          msg: `Configuración de ${team.teamName} guardada y auditada (Hooper: ${draft.hooperEnabled ? 'ON' : 'OFF'}, RPE: ${draft.rpeEnabled ? 'ON' : 'OFF'}).`,
        });
      } else {
        setFeedback({ type: 'error', msg: res.error || 'No se pudo guardar la configuración del equipo.' });
      }
    } catch (e: any) {
      setFeedback({ type: 'error', msg: e?.message || 'Error de conexión al guardar.' });
    } finally {
      setSavingTeamId(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            Control Independiente de Recogida Hooper y RPE por Equipo (Art. 9 RGPD)
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Activación granular en servidor por equipo y cuestionario. Por defecto cualquier equipo nuevo nace desactivado (<em>fail-closed</em>). Requiere aprobación institucional / validación jurídica EIPD del equipo y, adicionalmente, verifica en servidor el consentimiento explícito individual (Art. 9.2.a RGPD) de cada jugador o representante legal acreditado.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold shrink-0 ${
            emergencyStopped
              ? 'bg-rose-100 text-rose-800 border border-rose-200'
              : 'bg-slate-100 text-slate-700 border border-slate-200'
          }`}
        >
          {emergencyStopped ? (
            <>
              <AlertTriangle className="w-3.5 h-3.5" /> Parada Global de Emergencia ACTIVA
            </>
          ) : (
            <>Control por Equipo Activo</>
          )}
        </span>
      </div>

      {emergencyStopped && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <div>
            <strong>Interruptor Global de Emergencia activado:</strong> todas las escrituras de Hooper y RPE están bloqueadas en el servidor independientemente de los interruptores por equipo.
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs font-medium border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
        <div>
          <label className="block text-[11px] font-bold text-slate-700 mb-1">
            Motivo obligatorio del cambio (Auditoría inmutable)
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ej: Habilitación piloto SENIOR tras resolución DPO"
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-700 mb-1">
            Ref. Aprobación Institucional / Validación Jurídica EIPD (Dictamen DPD / Junta)
          </label>
          <input
            type="text"
            value={dpoRef}
            onChange={(e) => setDpoRef(e.target.value)}
            placeholder="Ej: EIPD-SALADAR-2026-001 (No sustituye consentimiento individual)"
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {loading ? (
        <div className="text-xs text-slate-500 py-4 text-center">Cargando configuración por equipo...</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <th className="py-2.5 px-3">Equipo (26/27)</th>
                <th className="py-2.5 px-3 text-center">Hooper (Bienestar)</th>
                <th className="py-2.5 px-3 text-center">RPE (Esfuerzo)</th>
                <th className="py-2.5 px-3 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {teams.map((team) => {
                const draft = drafts[team.teamId] || { hooperEnabled: false, rpeEnabled: false };
                const changed =
                  draft.hooperEnabled !== team.hooperEnabled || draft.rpeEnabled !== team.rpeEnabled;
                const bothOn = team.hooperEnabled && team.rpeEnabled;
                const partialOn = team.hooperEnabled || team.rpeEnabled;
                const dpoValid = isValidDpoAuthorizationRef(team.dpoAuthorizationRef);

                return (
                  <tr key={team.teamId} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900">{team.teamName}</span>
                        {partialOn && !dpoValid ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            DPO Pendiente — Recogida Bloqueada
                          </span>
                        ) : bothOn ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            Hooper + RPE Activos
                          </span>
                        ) : partialOn ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                            Parcial
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-500">
                            <Lock className="w-2.5 h-2.5" /> Desactivado
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {team.category}
                        {team.dpoAuthorizationRef ? ` · DPO: ${team.dpoAuthorizationRef}` : ''}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggle(team.teamId, 'hooperEnabled')}
                        className={`px-3 py-1 rounded-full text-[11px] font-bold transition cursor-pointer hover:opacity-90 ${
                          draft.hooperEnabled
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-slate-100 text-slate-500 border border-slate-200'
                        }`}
                      >
                        {draft.hooperEnabled ? 'HOOPER ON' : 'HOOPER OFF'}
                      </button>
                    </td>

                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggle(team.teamId, 'rpeEnabled')}
                        className={`px-3 py-1 rounded-full text-[11px] font-bold transition cursor-pointer hover:opacity-90 ${
                          draft.rpeEnabled
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-slate-100 text-slate-500 border border-slate-200'
                        }`}
                      >
                        {draft.rpeEnabled ? 'RPE ON' : 'RPE OFF'}
                      </button>
                    </td>

                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        disabled={!changed || savingTeamId === team.teamId}
                        onClick={() => handleSaveTeam(team)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-white disabled:opacity-40 hover:bg-slate-800 transition"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {savingTeamId === team.teamId ? 'Guardando...' : 'Guardar'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {auditHistory.length > 0 && (
        <div className="pt-3 border-t border-slate-200 space-y-2">
          <h4 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-slate-500" />
            Historial de Auditoría Inmutable ({auditHistory.length})
          </h4>
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {auditHistory.map((entry) => (
              <div
                key={entry.id}
                className="text-[11px] bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
              >
                <div>
                  <span className="font-bold text-slate-800">{entry.teamName}</span> · Hooper:{' '}
                  <strong>{entry.newValues.hooperEnabled ? 'ON' : 'OFF'}</strong> · RPE:{' '}
                  <strong>{entry.newValues.rpeEnabled ? 'ON' : 'OFF'}</strong>
                  <span className="text-slate-500"> — {entry.reason}</span>
                  {entry.dpoAuthorizationRef && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold">
                      DPO: {entry.dpoAuthorizationRef}
                    </span>
                  )}
                </div>
                <div className="text-slate-400 shrink-0">
                  {entry.modifiedByName} ({entry.modifiedByRole})
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
