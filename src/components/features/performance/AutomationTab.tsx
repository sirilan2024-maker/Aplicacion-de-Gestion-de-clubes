"use client";

import React, { useState } from 'react';
import {
  Bell,
  Mail,
  Smartphone,
  ShieldCheck,
  ShieldAlert,
  Clock,
  CheckCircle2,
  AlertCircle,
  Play,
  RefreshCw,
  Search,
  Filter,
  Info,
  Calendar,
  Lock,
  Loader2,
} from 'lucide-react';
import type {
  AutomationCandidate,
  AutomationRunSummary,
} from '@/lib/performance/automation-service';
import type { TrainingReminderStatusItem } from '@/lib/performance/performance-types';
import { executeAutomationDispatchSimulatedAction } from '@/app/actions/global-performance-actions';

interface AutomationTabProps {
  automationSummary?: AutomationRunSummary;
  todaySessions: TrainingReminderStatusItem[];
  onRefresh: () => void;
}

export function AutomationTab({
  automationSummary,
  todaySessions,
  onRefresh,
}: AutomationTabProps) {
  const [filterType, setFilterType] = useState<'all' | 'WELLNESS_REMINDER' | 'SESSION_FEEDBACK_REMINDER'>('all');
  const [filterEligibleOnly, setFilterEligibleOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulatedSummary, setSimulatedSummary] = useState<AutomationRunSummary | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const activeSummary = simulatedSummary || automationSummary;
  const candidates = activeSummary?.candidates || [];

  const handleRunSimulation = async (reminderType: 'WELLNESS_REMINDER' | 'SESSION_FEEDBACK_REMINDER' | 'ALL' = 'ALL') => {
    setIsSimulating(true);
    setFeedbackMessage(null);

    const res = await executeAutomationDispatchSimulatedAction({
      reminderType,
    });

    setIsSimulating(false);
    if (res.success) {
      setSimulatedSummary(res.summary);
      setFeedbackMessage(res.message);
    } else {
      setFeedbackMessage(res.message || 'Error al ejecutar la simulación de automatización');
    }
  };

  const filteredCandidates = candidates.filter(c => {
    if (filterType !== 'all' && c.reminderType !== filterType) return false;
    if (filterEligibleOnly && !c.isEligible) return false;
    if (searchQuery.trim() && !c.playerName.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* 1. CABECERA DE AUTOMATIZACIÓN DE SPORTING SALADAR */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-800">
                Fase 3 de Rendimiento
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800">
                Automatización Inteligente
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-800">
                Modo Pruebas Local (Sin Envíos Reales)
              </span>
            </div>
            <h2 className="text-xl font-black text-slate-900 tracking-tight mt-1 flex items-center gap-2">
              <Bell className="text-indigo-600" size={22} />
              <span>Automatización de Cuestionarios Hooper y Feedback RPE</span>
            </h2>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Programación horaria estricta peninsular, antiduplicados deterministas, verificación RGPD de tutores y canales Correo + Web Push.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <button
              onClick={() => handleRunSimulation('ALL')}
              disabled={isSimulating}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-100 transition-all active:scale-95 disabled:opacity-50"
            >
              {isSimulating ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Simulando Despacho...</span>
                </>
              ) : (
                <>
                  <Play size={16} className="fill-current" />
                  <span>Simular Despacho Completo (Local)</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* 2. REGLAS ACTIVAS APROBADAS POR JOAQUÍN */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
          <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-100 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-indigo-900 flex items-center gap-1.5">
                <Clock size={16} className="text-indigo-600" />
                <span>Hooper Previo (-3 Horas)</span>
              </span>
              <span className="px-2 py-0.5 bg-indigo-200 text-indigo-800 text-[9px] font-black rounded-full">
                Activo
              </span>
            </div>
            <p className="text-[11px] text-slate-600">
              Se despacha exactamente <strong>3 horas antes</strong> del inicio oficial de la sesión. Cierra automáticamente al comenzar.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-100 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 size={16} className="text-emerald-600" />
                <span>Feedback RPE (+90 min tras inicio)</span>
              </span>
              <span className="px-2 py-0.5 bg-emerald-200 text-emerald-800 text-[9px] font-black rounded-full">
                Activo
              </span>
            </div>
            <p className="text-[11px] text-slate-600">
              Se despacha exactamente <strong>90 minutos después del inicio</strong> (start_time), sin requerir end_time. Escala 0-10 Borg CR-10 modificada.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-purple-50/60 border border-purple-100 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-purple-900 flex items-center gap-1.5">
                <ShieldCheck size={16} className="text-purple-600" />
                <span>Canales & Filtro RGPD</span>
              </span>
              <span className="px-2 py-0.5 bg-purple-200 text-purple-800 text-[9px] font-black rounded-full">
                Protegido
              </span>
            </div>
            <p className="text-[11px] text-slate-600">
              Canales <strong>Correo (Email)</strong> y <strong>Notificaciones Push</strong>. Bloqueo estricto si no existe consentimiento firmado.
            </p>
          </div>
        </div>

        {feedbackMessage && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center justify-between">
            <span>{feedbackMessage}</span>
            <button
              onClick={() => setFeedbackMessage(null)}
              className="text-emerald-700 hover:text-emerald-900 text-xs"
            >
              Cerrar
            </button>
          </div>
        )}
      </div>

      {/* 3. MÉTRICAS EN VIVO DE LA EVALUACIÓN */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-black uppercase text-slate-400 block">Total Evaluados</span>
          <span className="text-xl font-black text-slate-900 mt-1 block">
            {activeSummary?.totalEvaluated ?? 0}
          </span>
          <span className="text-[10px] text-slate-400">Jugador × Evento</span>
        </div>

        <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-black uppercase text-emerald-600 block">Elegibles para Envío</span>
          <span className="text-xl font-black text-emerald-600 mt-1 block">
            {activeSummary?.eligibleCount ?? 0}
          </span>
          <span className="text-[10px] text-emerald-700 font-bold">Listos en ventana</span>
        </div>

        <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-black uppercase text-slate-400 block">Ya Respondidos</span>
          <span className="text-xl font-black text-indigo-700 mt-1 block">
            {activeSummary?.skippedCompleted ?? 0}
          </span>
          <span className="text-[10px] text-slate-400">Omitidos (Ahorro)</span>
        </div>

        <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-black uppercase text-rose-600 block">Falta RGPD</span>
          <span className="text-xl font-black text-rose-600 mt-1 block">
            {activeSummary?.skippedNoConsent ?? 0}
          </span>
          <span className="text-[10px] text-rose-700 font-bold">Bloqueados LOPD</span>
        </div>

        <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-black uppercase text-amber-600 block">Fuera de Ventana</span>
          <span className="text-xl font-black text-amber-600 mt-1 block">
            {activeSummary?.skippedOutsideWindow ?? 0}
          </span>
          <span className="text-[10px] text-slate-400">Aún no abren</span>
        </div>

        <div className="p-4 rounded-3xl bg-white border border-slate-200 shadow-sm text-center">
          <span className="text-[10px] font-black uppercase text-slate-400 block">Ya Despachados</span>
          <span className="text-xl font-black text-slate-800 mt-1 block">
            {activeSummary?.skippedAlreadySent ?? 0}
          </span>
          <span className="text-[10px] text-slate-400">Antiduplicados</span>
        </div>
      </div>

      {/* 4. BARRA DE FILTROS Y BÚSQUEDA */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setFilterType('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              filterType === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Todos ({candidates.length})
          </button>
          <button
            onClick={() => setFilterType('WELLNESS_REMINDER')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              filterType === 'WELLNESS_REMINDER'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Solo Hooper (-3h)
          </button>
          <button
            onClick={() => setFilterType('SESSION_FEEDBACK_REMINDER')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              filterType === 'SESSION_FEEDBACK_REMINDER'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Solo RPE (Fin Sesión)
          </button>

          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 ml-2 cursor-pointer">
            <input
              type="checkbox"
              checked={filterEligibleOnly}
              onChange={(e) => setFilterEligibleOnly(e.target.checked)}
              className="rounded accent-indigo-600"
            />
            <span>Solo listos para enviar</span>
          </label>
        </div>

        <div className="relative w-full sm:w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por jugador..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {/* 5. LISTADO AUDITADO DE CANDIDATOS */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase font-black tracking-wider text-slate-400">
                <th className="py-3 px-4">Futbolista</th>
                <th className="py-3 px-4">Sesión / Tipo</th>
                <th className="py-3 px-4">Destinatario</th>
                <th className="py-3 px-4 text-center">Ventana Horaria</th>
                <th className="py-3 px-4 text-center">Consentimiento RGPD</th>
                <th className="py-3 px-4 text-center">Estado Elegibilidad</th>
                <th className="py-3 px-4">Motivo / Filtro</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
              {filteredCandidates.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No hay candidatos en este filtro. Pulsa en «Simular Despacho Completo» para evaluar las sesiones de hoy.
                  </td>
                </tr>
              ) : (
                filteredCandidates.map((cand, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-bold text-slate-900">
                      <div className="flex items-center gap-2">
                        <span>{cand.playerName}</span>
                        {cand.dorsal && (
                          <span className="text-[10px] font-mono text-slate-400">#{cand.dorsal}</span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-800 block text-[11px]">{cand.sessionTitle}</span>
                      <span
                        className={`text-[9px] font-black uppercase px-1.5 py-0.2 rounded-full ${
                          cand.reminderType === 'WELLNESS_REMINDER'
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {cand.reminderType === 'WELLNESS_REMINDER' ? 'Hooper Previo (-3h)' : 'RPE (+90 min)'}
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        {cand.recipientType === 'player' ? (
                          <Smartphone size={14} className="text-emerald-600" />
                        ) : cand.recipientType === 'tutor' ? (
                          <Mail size={14} className="text-indigo-600" />
                        ) : (
                          <AlertCircle size={14} className="text-slate-400" />
                        )}
                        <div>
                          <span className="font-bold text-slate-800 block text-[11px]">{cand.recipientName}</span>
                          <span className="text-[10px] text-slate-400">{cand.recipientEmail || 'Sin email'}</span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4 text-center font-mono text-[10px] text-slate-600">
                      {cand.scheduledTimeWindow}
                    </td>

                    <td className="py-3 px-4 text-center">
                      {cand.hasRgpdConsent ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">
                          <ShieldCheck size={12} /> Acreditado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-black">
                          <ShieldAlert size={12} /> Falta firma
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-center">
                      {cand.isEligible ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-black shadow-sm">
                          ✓ Listo Envío
                        </span>
                      ) : cand.isCompleted ? (
                        <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                          Ya completado
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                          Omitido
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-[11px] text-slate-500">
                      {cand.skipReason || (cand.isEligible ? 'Ventana horaria y requisitos cumplidos' : '-')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
