"use client";

import React, { useState } from 'react';
import {
  Calendar,
  Clock,
  Dumbbell,
  Target,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Flame,
  ChevronRight,
  TrendingUp,
  User,
  Shield,
  X,
  Loader2,
  FileText,
} from 'lucide-react';
import type {
  PlannedSessionItem,
  SessionPlanningOverview,
  PlannedSessionType,
} from '@/lib/performance/planning-types';
import { saveAdvancedSessionPlanningAction } from '@/app/actions/global-performance-actions';

interface SessionPlanningTabProps {
  overview?: SessionPlanningOverview;
  allTeams: { id: string; name: string; category: string }[];
  onRefresh: () => void;
}

export function SessionPlanningTab({ overview, allTeams, onRefresh }: SessionPlanningTabProps) {
  const [filterType, setFilterType] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<PlannedSessionItem | null>(null);

  // Form states
  const [teamId, setTeamId] = useState(allTeams[0]?.id || '');
  const [title, setTitle] = useState('');
  const [sessionType, setSessionType] = useState<PlannedSessionType>('Entrenamiento');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('19:30');
  const [plannedDurationMinutes, setPlannedDurationMinutes] = useState(90);
  const [plannedRpe, setPlannedRpe] = useState(6);
  const [objective, setObjective] = useState('');
  const [contentsText, setContentsText] = useState('Calentamiento dinámico\nCircuito de fuerza preventiva\nJuego de posición y posesión\nVuelta a la calma');
  const [evaluatorOrCoach, setEvaluatorOrCoach] = useState('Joaquín (Preparador Físico)');
  const [location, setLocation] = useState('Polideportivo Municipal');
  const [coachNotes, setCoachNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const sessions = overview?.sessions || [];
  const filteredSessions = sessions.filter(s => {
    if (filterType !== 'all' && s.sessionType !== filterType) return false;
    return true;
  });

  const handleOpenCreateModal = () => {
    setEditingSession(null);
    if (!teamId && allTeams[0]?.id) {
      setTeamId(allTeams[0].id);
    }
    setTitle('');
    setSessionType('Entrenamiento');
    setDate(new Date().toISOString().split('T')[0]);
    setStartTime('18:00');
    setEndTime('19:30');
    setPlannedDurationMinutes(90);
    setPlannedRpe(6);
    setObjective('Potencia aeróbica y fuerza neuromuscular específica');
    setContentsText('Activación preventiva con bandas\nPress y sentadilla submáxima\nTransferencia en campo reducido 4v4+2\nEstiramientos guiados');
    setCoachNotes('');
    setFeedbackMsg(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (s: PlannedSessionItem) => {
    setEditingSession(s);
    setTeamId(s.teamId);
    setTitle(s.title);
    setSessionType(s.sessionType);
    setDate(s.date);
    setStartTime(s.startTime);
    setEndTime(s.endTime);
    setPlannedDurationMinutes(s.plannedDurationMinutes);
    setPlannedRpe(s.plannedRpe);
    setObjective(s.objective);
    setContentsText(s.contents.join('\n'));
    setEvaluatorOrCoach(s.evaluatorOrCoach);
    setLocation(s.location);
    setCoachNotes(s.notes || '');
    setFeedbackMsg(null);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFeedbackMsg(null);

    const contents = contentsText
      .split('\n')
      .map(c => c.trim())
      .filter(Boolean);

    const res = await saveAdvancedSessionPlanningAction({
      eventId: editingSession?.id,
      teamId,
      title: title || `${sessionType} ${allTeams.find(t => t.id === teamId)?.name || 'Equipo'}`,
      sessionType,
      date,
      startTime,
      endTime,
      plannedDurationMinutes: Number(plannedDurationMinutes),
      plannedRpe: Number(plannedRpe),
      objective,
      contents,
      evaluatorOrCoach,
      location,
      coachNotes,
    });

    setIsSubmitting(false);
    if (res.success) {
      setFeedbackMsg({ type: 'success', text: res.message });
      setTimeout(() => {
        setIsModalOpen(false);
        onRefresh();
      }, 1000);
    } else {
      setFeedbackMsg({ type: 'error', text: res.message });
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. KPIs DE PLANIFICACIÓN */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-3xl bg-white border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
              Sesiones Programadas
            </span>
            <span className="text-2xl font-black text-indigo-700 mt-1 block">
              {overview?.upcomingPlannedCount ?? 0}
            </span>
            <span className="text-[11px] text-slate-500 font-medium">
              Próximos microciclos
            </span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-black">
            <Calendar size={22} />
          </div>
        </div>

        <div className="p-5 rounded-3xl bg-white border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
              RPE Previsto Promedio
            </span>
            <span className="text-2xl font-black text-indigo-700 mt-1 block">
              {overview?.avgPlannedRpe ?? 6.0} <span className="text-xs text-slate-400 font-normal">/10</span>
            </span>
            <span className="text-[11px] text-slate-500 font-medium">
              Escala Borg CR-10 modificada
            </span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-black">
            <Flame size={22} />
          </div>
        </div>

        <div className="p-5 rounded-3xl bg-white border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
              RPE Real Registrado
            </span>
            <span className="text-2xl font-black text-emerald-600 mt-1 block">
              {overview?.avgActualRpe !== null && overview?.avgActualRpe !== undefined ? overview.avgActualRpe : '-'}{' '}
              <span className="text-xs text-slate-400 font-normal">/10</span>
            </span>
            <span className="text-[11px] text-slate-500 font-medium">
              Carga interna real futbolistas
            </span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-black">
            <TrendingUp size={22} />
          </div>
        </div>

        <div className="p-5 rounded-3xl bg-white border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
              Desviación de Tiempo
            </span>
            <span className="text-2xl font-black text-slate-800 mt-1 block">
              {overview?.avgDurationVarianceMinutes ?? 0}&apos;
            </span>
            <span className="text-[11px] text-slate-500 font-medium">
              Diferencia media prevista vs real
            </span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-slate-50 text-slate-600 flex items-center justify-center font-black">
            <Clock size={22} />
          </div>
        </div>
      </div>

      {/* 2. BARRA DE ACCIÓN Y FILTROS */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setFilterType('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              filterType === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Todas ({sessions.length})
          </button>
          <button
            onClick={() => setFilterType('Entrenamiento')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              filterType === 'Entrenamiento'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Entrenamientos
          </button>
          <button
            onClick={() => setFilterType('Partido')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              filterType === 'Partido'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Partidos
          </button>
          <button
            onClick={() => setFilterType('Gimnasio')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              filterType === 'Gimnasio'
                ? 'bg-purple-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Gimnasio / Fuerza
          </button>
        </div>

        <button
          onClick={handleOpenCreateModal}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-100 transition-all active:scale-95"
        >
          <Plus size={16} />
          <span>Planificar Nueva Sesión</span>
        </button>
      </div>

      {/* 3. LISTADO DE SESIONES PLANIFICADAS */}
      <div className="space-y-3">
        {filteredSessions.length === 0 ? (
          <div className="p-8 text-center bg-white rounded-3xl border border-slate-200">
            <p className="text-sm font-bold text-slate-600">No hay sesiones planificadas en este filtro.</p>
            <p className="text-xs text-slate-400 mt-1">Pulsa en «Planificar Nueva Sesión» para definir los objetivos y RPE previsto de la sesión.</p>
          </div>
        ) : (
          filteredSessions.map((session) => (
            <div
              key={session.id}
              className="p-5 rounded-3xl bg-white border border-slate-200 shadow-sm hover:border-indigo-300 transition-all flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4"
            >
              <div className="space-y-2 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                      session.sessionType === 'Entrenamiento'
                        ? 'bg-indigo-100 text-indigo-800'
                        : session.sessionType === 'Partido'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-purple-100 text-purple-800'
                    }`}
                  >
                    {session.sessionType}
                  </span>
                  <span className="text-xs font-black text-slate-900">
                    {session.teamName} ({session.category})
                  </span>
                  <span className="text-xs text-slate-400 font-mono">
                    • {session.date} ({session.startTime} - {session.endTime})
                  </span>
                  {session.isCompleted ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px] flex items-center gap-1">
                      <CheckCircle2 size={12} /> Realizada
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-bold text-[10px] flex items-center gap-1">
                      <Clock size={12} /> Programada
                    </span>
                  )}
                </div>

                <h3 className="text-base font-black text-slate-900 tracking-tight">
                  {session.title}
                </h3>

                <div className="flex items-start gap-2 text-xs text-slate-600">
                  <Target size={14} className="text-indigo-600 shrink-0 mt-0.5" />
                  <span className="font-medium"><strong>Objetivo:</strong> {session.objective}</span>
                </div>

                {/* Chips de contenidos */}
                {session.contents.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {session.contents.map((item, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 bg-slate-100 text-slate-700 text-[10px] font-bold rounded-lg border border-slate-200"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Métricas de Duración y RPE Previsto vs Real */}
              <div className="flex items-center gap-4 w-full lg:w-auto justify-between lg:justify-end pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                {/* Duración */}
                <div className="text-center bg-slate-50 p-2.5 rounded-2xl min-w-[90px] border border-slate-100">
                  <span className="text-[9px] font-black uppercase text-slate-400 block">Duración</span>
                  <span className="text-sm font-black text-slate-800 block">
                    {session.plannedDurationMinutes}&apos; <span className="text-[10px] text-slate-400 font-normal">prev.</span>
                  </span>
                  {session.actualDurationMinutes !== null && (
                    <span
                      className={`text-[10px] font-bold block ${
                        session.durationDeltaMinutes && session.durationDeltaMinutes > 0
                          ? 'text-amber-600'
                          : 'text-slate-500'
                      }`}
                    >
                      Real: {session.actualDurationMinutes}&apos; ({session.durationDeltaMinutes && session.durationDeltaMinutes > 0 ? `+${session.durationDeltaMinutes}` : session.durationDeltaMinutes || 0}&apos;)
                    </span>
                  )}
                </div>

                {/* RPE (0-10) */}
                <div className="text-center bg-indigo-50/60 p-2.5 rounded-2xl min-w-[90px] border border-indigo-100">
                  <span className="text-[9px] font-black uppercase text-indigo-600 block">RPE Previsto</span>
                  <span className="text-sm font-black text-indigo-700 block">
                    {session.plannedRpe} <span className="text-[10px] text-indigo-400 font-normal">/10</span>
                  </span>
                  {session.actualRpe !== null ? (
                    <span
                      className={`text-[10px] font-bold block ${
                        session.rpeDelta && Math.abs(session.rpeDelta) >= 1.5
                          ? 'text-rose-600'
                          : 'text-emerald-700'
                      }`}
                    >
                      Real: {session.actualRpe} ({session.rpeDelta && session.rpeDelta > 0 ? `+${session.rpeDelta}` : session.rpeDelta})
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 italic block">Pendiente fin</span>
                  )}
                </div>

                {/* Botón Editar */}
                <button
                  onClick={() => handleOpenEditModal(session)}
                  className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-all"
                >
                  Editar
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* 4. MODAL DE CREACIÓN / EDICIÓN DE PLANIFICACIÓN */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-black text-slate-900">
                  {editingSession ? 'Editar Planificación de Sesión' : 'Planificar Nueva Sesión'}
                </h3>
                <p className="text-xs text-slate-400">
                  Define objetivos, duración y RPE previsto (Escala 0-10 aprobada por Joaquín).
                </p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs font-bold text-slate-700">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1">Equipo</label>
                  <select
                    value={teamId}
                    onChange={(e) => setTeamId(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                    required
                  >
                    {allTeams.map(t => (
                      <option key={t.id} value={t.id}>{t.name} ({t.category})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block mb-1">Tipo de Sesión</label>
                  <select
                    value={sessionType}
                    onChange={(e) => setSessionType(e.target.value as PlannedSessionType)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                  >
                    <option value="Entrenamiento">⚽ Entrenamiento en Campo</option>
                    <option value="Partido">🏆 Partido Oficial / Amistoso</option>
                    <option value="Gimnasio">🏋️ Gimnasio / Fuerza Neuromuscular</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block mb-1">Título de la Sesión</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej: Microciclo MD-3: Fuerza y Velocidad Reactiva"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block mb-1">Fecha</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                    required
                  />
                </div>
                <div>
                  <label className="block mb-1">Hora Inicio</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                    required
                  />
                </div>
                <div>
                  <label className="block mb-1">Hora Fin</label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1">Duración Prevista (minutos)</label>
                  <input
                    type="number"
                    min="15"
                    max="240"
                    value={plannedDurationMinutes}
                    onChange={(e) => setPlannedDurationMinutes(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                    required
                  />
                </div>

                <div>
                  <label className="block mb-1">
                    RPE Previsto (0 - 10)
                    <span className="ml-1 text-[10px] text-indigo-600 font-normal">
                      {plannedRpe === 0 ? '0: Reposo' : plannedRpe <= 3 ? 'Suave' : plannedRpe <= 6 ? 'Moderado' : plannedRpe <= 8 ? 'Duro' : 'Máximo'}
                    </span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="10"
                    step="0.5"
                    value={plannedRpe}
                    onChange={(e) => setPlannedRpe(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 font-black text-indigo-700"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block mb-1">Objetivo Metodológico Principal</label>
                <input
                  type="text"
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                  placeholder="Ej: Acondicionamiento aeróbico interválico y duelos 1v1 defensivos"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                  required
                />
              </div>

              <div>
                <label className="block mb-1">
                  Contenidos y Tareas (1 por línea)
                </label>
                <textarea
                  value={contentsText}
                  onChange={(e) => setContentsText(e.target.value)}
                  rows={3}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1">Evaluador / Responsable</label>
                  <input
                    type="text"
                    value={evaluatorOrCoach}
                    onChange={(e) => setEvaluatorOrCoach(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                  />
                </div>
                <div>
                  <label className="block mb-1">Ubicación</label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                  />
                </div>
              </div>

              {feedbackMsg && (
                <div
                  className={`p-3 rounded-xl text-xs font-bold ${
                    feedbackMsg.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {feedbackMsg.text}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-md shadow-indigo-100 flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Guardando...</span>
                    </>
                  ) : (
                    <span>Guardar Planificación</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
