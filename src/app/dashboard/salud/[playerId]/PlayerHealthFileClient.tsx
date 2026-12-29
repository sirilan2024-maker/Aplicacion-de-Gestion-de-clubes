'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  HeartPulse,
  Lock,
  Plus,
  Shield,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import type { PlayerClinicalFileResult, AvailabilitySemaphore } from '@/lib/clinical/health-module-core';
import {
  getPlayerClinicalFileAction,
  recordClinicalInjuryAction,
  updateClinicalInjuryAction,
  updateInjuryStatusAction,
  recordRehabSessionAction,
  recordDiscomfortIncidentAction,
  recordClinicalReviewAction,
  recordRtsMilestoneAction,
  toggleRtsMilestoneAction,
  recordPlayerValuationAction,
  recordInjuryTreatmentAction,
  updateInjuryTreatmentAction,
} from '@/app/actions/clinical-health-actions';

type FileTab = 'lesiones' | 'rts' | 'molestias' | 'valoraciones' | 'revisiones' | 'trazabilidad';

const SEMAPHORE_STYLE: Record<AvailabilitySemaphore, string> = {
  apto: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  seguimiento: 'bg-sky-50 text-sky-700 border-sky-200',
  precaucion: 'bg-amber-50 text-amber-800 border-amber-200',
  no_disponible: 'bg-rose-50 text-rose-700 border-rose-200',
};

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function PlayerHealthFileClient({ initialData }: { initialData: PlayerClinicalFileResult }) {
  const [data, setData] = useState<PlayerClinicalFileResult>(initialData);
  const [activeTab, setActiveTab] = useState<FileTab>('lesiones');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Form states (rendered only when data.canWriteClinical === true)
  const [injDate, setInjDate] = useState(getTodayIso);
  const [injType, setInjType] = useState('');
  const [injPhase, setInjPhase] = useState('Fase 1: Aguda');
  const [injExpectedReturn, setInjExpectedReturn] = useState('');
  const [injNotes, setInjNotes] = useState('');

  const defaultInjuryId = data.injuries[0]?.id || '';
  const [selectedInjuryId, setSelectedInjuryId] = useState(defaultInjuryId);

  const [rtsPhase, setRtsPhase] = useState('Fase 2: Readaptación en campo');
  const [rtsTitle, setRtsTitle] = useState('');
  const [rtsCompleted, setRtsCompleted] = useState(false);
  const [rtsNotes, setRtsNotes] = useState('');

  const [rehabDate, setRehabDate] = useState(getTodayIso);
  const [rehabPhase, setRehabPhase] = useState('Readaptación funcional');
  const [rehabExercises, setRehabExercises] = useState('');
  const [rehabPain, setRehabPain] = useState('2');
  const [rehabNotes, setRehabNotes] = useState('');

  const [discZone, setDiscZone] = useState('');
  const [discIntensity, setDiscIntensity] = useState('4');
  const [discTiming, setDiscTiming] = useState('post_session');
  const [discDesc, setDiscDesc] = useState('');

  const [valDate, setValDate] = useState(getTodayIso);
  const [valTest, setValTest] = useState('');
  const [valScore, setValScore] = useState('');
  const [valNotes, setValNotes] = useState('');

  const [revDate, setRevDate] = useState(getTodayIso);
  const [revFindings, setRevFindings] = useState('');
  const [revNotes, setRevNotes] = useState('');

  const [treatDate, setTreatDate] = useState(getTodayIso);
  const [treatName, setTreatName] = useState('');
  const [treatCategory, setTreatCategory] = useState('fisioterapia');
  const [treatNotes, setTreatNotes] = useState('');

  const [editingInjuryId, setEditingInjuryId] = useState<string | null>(null);
  const [editInjType, setEditInjType] = useState('');
  const [editInjPhase, setEditInjPhase] = useState('');
  const [editInjReturn, setEditInjReturn] = useState('');
  const [editInjNotes, setEditInjNotes] = useState('');

  const [editingTreatId, setEditingTreatId] = useState<string | null>(null);
  const [editTreatName, setEditTreatName] = useState('');
  const [editTreatNotes, setEditTreatNotes] = useState('');

  if (!data.success || !data.player || !data.availability) {
    return (
      <div className="max-w-3xl mx-auto bg-white rounded-3xl border border-rose-200 p-8 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <ShieldAlert size={28} />
        </div>
        <h1 className="text-xl font-black text-slate-900">Acceso Clínico No Autorizado</h1>
        <p className="text-sm text-slate-600">
          {data.error || 'No dispones de autorización clínica vigente para consultar esta ficha.'}
        </p>
        <Link
          href="/dashboard/salud"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
        >
          <ArrowLeft size={14} />
          <span>Volver al Panel de Salud</span>
        </Link>
      </div>
    );
  }

  const { player, availability, performanceSummary } = data;
  const isFullClinical = data.accessLevel === 'full_clinical';
  const canWrite = Boolean(isFullClinical && data.canWriteClinical && !data.healthCollectionLocked);
  const effectiveInjuryId = selectedInjuryId || data.injuries[0]?.id || '';

  async function refreshFile() {
    if (!player) return;
    const fresh = await getPlayerClinicalFileAction(player.id);
    if (fresh.success) {
      setData(fresh);
      if (!selectedInjuryId && fresh.injuries[0]?.id) {
        setSelectedInjuryId(fresh.injuries[0].id);
      }
    }
  }

  async function runAction(fn: () => Promise<{ success: boolean; error?: string; message?: string }>, okMsg: string) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fn();
      if (!res.success) {
        setFeedback({ type: 'err', text: res.error || res.message || 'No se pudo completar la operación.' });
      } else {
        await refreshFile();
        setFeedback({ type: 'ok', text: okMsg });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error inesperado';
      setFeedback({ type: 'err', text: msg });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {data.healthCollectionLocked ? (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-amber-950 text-xs">
          <Lock size={16} className="text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong>Modo lectura protegida:</strong> {data.healthLockReason}
          </div>
        </div>
      ) : canWrite ? (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 flex items-start gap-3 text-emerald-950 text-xs">
          <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <strong>Entorno local sintético habilitado para pruebas clínicas E2E:</strong> Puedes registrar lesiones, molestias, hitos RTS, readaptación, valoraciones y revisiones con trazabilidad persistente. En producción las banderas legales permanecen bloqueadas.
          </div>
        </div>
      ) : null}

      {feedback && (
        <div
          className={`rounded-2xl p-3.5 text-xs font-bold border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Cabecera de ficha */}
      <header className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard/salud"
              className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-slate-800"
            >
              <ArrowLeft size={13} />
              <span>Panel de Salud</span>
            </Link>
            <span className="text-slate-300">·</span>
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${SEMAPHORE_STYLE[availability.status]}`}>
              {availability.label}
            </span>
            {player.isMinor && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200">
                Menor Protegido (RGPD/LOPIVI)
              </span>
            )}
          </div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
            <HeartPulse className="text-rose-600" size={24} />
            <span>{player.fullName}</span>
          </h1>
          <p className="text-xs text-slate-500">
            {player.teamName} {player.dorsal ? `· Dorsal #${player.dorsal}` : ''} {player.position ? `· ${player.position}` : ''}
          </p>
        </div>

        <Link
          href="/dashboard/rendimiento"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 self-start md:self-auto"
        >
          <Activity size={14} />
          <span>Ver en Rendimiento</span>
        </Link>
      </header>

      {/* Aviso de protección de menores / representación legal */}
      <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-4 text-xs text-indigo-950 flex items-start gap-2.5">
        <Shield size={16} className="text-indigo-600 shrink-0 mt-0.5" />
        <div>
          <strong className="font-black">Protección Jurídica y Privacidad:</strong> {player.legalProtectionNotice}
        </div>
      </div>

      {/* Integración con Rendimiento (siempre visible en ámbito autorizado) */}
      <section className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <span className="text-[10px] font-black uppercase text-slate-400 block">Pauta Operativa</span>
          <p className="text-xs font-bold text-slate-800 mt-1">{availability.operationalGuidance}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <span className="text-[10px] font-black uppercase text-slate-400 block">Asistencia Entrenos</span>
          <span className="text-2xl font-black text-slate-900">{performanceSummary?.trainingAttendancePct ?? 0}%</span>
          <span className="text-[11px] text-slate-500 block">{performanceSummary?.trainingSessionsCount ?? 0} sesiones 26/27</span>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <span className="text-[10px] font-black uppercase text-slate-400 block">Minutos Entrenamiento</span>
          <span className="text-2xl font-black text-slate-900">{performanceSummary?.trainingMinutes ?? 0}&apos;</span>
          <span className="text-[11px] text-slate-500 block">Carga externa registrada</span>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <span className="text-[10px] font-black uppercase text-slate-400 block">Competición 26/27</span>
          <span className="text-2xl font-black text-indigo-700">{performanceSummary?.matchMinutes ?? 0}&apos;</span>
          <span className="text-[11px] text-slate-500 block">
            {performanceSummary?.matchesPlayed ?? 0} partidos · {performanceSummary?.goals ?? 0}G / {performanceSummary?.assists ?? 0}A
          </span>
        </div>
      </section>

      {/* Si el usuario solo tiene nivel operational_only, no renderizar ningún detalle clínico */}
      {!isFullClinical ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 text-xs text-slate-600 flex items-start gap-3">
          <Lock size={18} className="text-slate-400 shrink-0 mt-0.5" />
          <div>
            <strong className="text-slate-900 block mb-1">Vista limitada a semáforo operativo y seguimiento deportivo</strong>
            No dispones de permiso clínico individual vigente para consultar diagnósticos, lesiones detalladas, molestias ni notas médicas de este jugador.
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200">
            {[
              { id: 'lesiones', label: `Lesiones (${data.injuries.length})`, icon: Stethoscope },
              { id: 'rts', label: `Recuperación RTS (${data.rtsTracking.milestones.length})`, icon: ClipboardCheck },
              { id: 'molestias', label: `Molestias (${data.discomfortIncidents.length})`, icon: AlertTriangle },
              { id: 'valoraciones', label: `Valoraciones (${data.valuations.length})`, icon: Activity },
              { id: 'revisiones', label: `Revisiones (${data.professionalReviews.length})`, icon: FileText },
              { id: 'trazabilidad', label: `Accesos (${data.accessLogs.length})`, icon: Shield },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id as FileTab)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold ${
                    activeTab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Icon size={14} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-5">
            {activeTab === 'lesiones' && (
              <div className="space-y-4">
                <h2 className="text-sm font-black text-slate-900">Historial y Seguimiento de Lesiones</h2>

                {canWrite && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!injType.trim()) return;
                      runAction(
                        async () => {
                          const r = await recordClinicalInjuryAction({
                            playerId: player.id,
                            injuryDate: injDate,
                            injuryType: injType.trim(),
                            rtsPhase: injPhase.trim() || undefined,
                            expectedReturnDate: injExpectedReturn || null,
                            notes: injNotes.trim() || undefined,
                          });
                          if (r.success) {
                            setInjType('');
                            setInjNotes('');
                            setInjExpectedReturn('');
                          }
                          return r;
                        },
                        'Lesión registrada correctamente.'
                      );
                    }}
                    className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-3 text-xs"
                  >
                    <div className="font-black text-slate-800 flex items-center gap-1.5">
                      <Plus size={14} /> Registrar nueva lesión
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                      <input
                        type="date"
                        value={injDate}
                        onChange={(e) => setInjDate(e.target.value)}
                        required
                        className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                      />
                      <input
                        type="text"
                        placeholder="Tipo de lesión (ej. Esguince tobillo grado I)"
                        value={injType}
                        onChange={(e) => setInjType(e.target.value)}
                        required
                        className="px-3 py-2 rounded-xl border border-slate-300 bg-white md:col-span-2"
                      />
                      <input
                        type="text"
                        placeholder="Fase RTS"
                        value={injPhase}
                        onChange={(e) => setInjPhase(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      <input
                        type="date"
                        placeholder="Retorno estimado"
                        value={injExpectedReturn}
                        onChange={(e) => setInjExpectedReturn(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                      />
                      <input
                        type="text"
                        placeholder="Notas clínicas / observaciones"
                        value={injNotes}
                        onChange={(e) => setInjNotes(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-300 bg-white md:col-span-2"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800 disabled:opacity-50"
                    >
                      Guardar lesión
                    </button>
                  </form>
                )}

                {data.injuries.length === 0 ? (
                  <p className="text-xs text-slate-500">Sin lesiones registradas para este jugador.</p>
                ) : (
                  data.injuries.map((inj) => {
                    const isRecovered = inj.status.toLowerCase().includes('recuper') || inj.status.toLowerCase().includes('alta');
                    const isEditing = editingInjuryId === inj.id;
                    return (
                      <div key={inj.id} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-slate-900">
                          <span>{inj.injuryType} {inj.bodyRegion ? `(${inj.bodyRegion})` : ''}</span>
                          <div className="flex items-center gap-2">
                            <span className="uppercase text-[10px] px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                              {inj.status} {inj.severity ? `· ${inj.severity}` : ''}
                            </span>
                            {canWrite && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    if (isEditing) {
                                      setEditingInjuryId(null);
                                    } else {
                                      setEditingInjuryId(inj.id);
                                      setEditInjType(inj.injuryType);
                                      setEditInjPhase(inj.rtsPhase || '');
                                      setEditInjReturn(inj.expectedReturnDate || '');
                                      setEditInjNotes(inj.notes || '');
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                                >
                                  {isEditing ? 'Cancelar' : 'Editar'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    runAction(
                                      () =>
                                        updateInjuryStatusAction({
                                          playerId: player.id,
                                          injuryId: inj.id,
                                          newStatus: isRecovered ? 'activa' : 'recuperado',
                                          rtsPhase: isRecovered ? 'Fase 2: Readaptación' : 'Alta competitiva',
                                          reason: isRecovered ? 'Recaída / reactivación de seguimiento' : 'Alta médica y retorno al juego',
                                        }),
                                      isRecovered ? 'Lesión reactivada.' : 'Lesión marcada como recuperada.'
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                                >
                                  {isRecovered ? 'Reactivar' : 'Marcar Recuperado'}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                        <p className="text-slate-600">
                          Fecha: {inj.injuryDate} · Fase RTS: {inj.rtsPhase || 'No asignada'} · Retorno est.: {inj.expectedReturnDate || '-'}
                        </p>
                        {inj.notes && <p className="text-slate-500 italic">{inj.notes}</p>}

                        {canWrite && isEditing && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (!editInjType.trim()) return;
                              runAction(async () => {
                                const r = await updateClinicalInjuryAction({
                                  playerId: player.id,
                                  injuryId: inj.id,
                                  injuryType: editInjType.trim(),
                                  rtsPhase: editInjPhase.trim() || undefined,
                                  expectedReturnDate: editInjReturn || null,
                                  notes: editInjNotes.trim() || undefined,
                                });
                                if (r.success) setEditingInjuryId(null);
                                return r;
                              }, 'Lesión actualizada correctamente.');
                            }}
                            className="pt-2 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-2"
                          >
                            <input
                              type="text"
                              value={editInjType}
                              onChange={(e) => setEditInjType(e.target.value)}
                              required
                              placeholder="Tipo de lesión"
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                            />
                            <input
                              type="text"
                              value={editInjPhase}
                              onChange={(e) => setEditInjPhase(e.target.value)}
                              placeholder="Fase RTS"
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                            />
                            <input
                              type="date"
                              value={editInjReturn}
                              onChange={(e) => setEditInjReturn(e.target.value)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                            />
                            <input
                              type="text"
                              value={editInjNotes}
                              onChange={(e) => setEditInjNotes(e.target.value)}
                              placeholder="Notas clínicas"
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white md:col-span-2"
                            />
                            <button
                              type="submit"
                              disabled={busy}
                              className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold hover:bg-slate-800 disabled:opacity-50"
                            >
                              Guardar cambios
                            </button>
                          </form>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {activeTab === 'rts' && (
              <div className="space-y-4">
                <h2 className="text-sm font-black text-slate-900">Recuperación y Reincorporación Deportiva (RTS)</h2>

                {canWrite && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!effectiveInjuryId || !rtsTitle.trim()) return;
                        runAction(
                          async () => {
                            const r = await recordRtsMilestoneAction({
                              playerId: player.id,
                              injuryId: effectiveInjuryId,
                              phase: rtsPhase.trim() || 'RTS',
                              title: rtsTitle.trim(),
                              completed: rtsCompleted,
                              notes: rtsNotes.trim() || undefined,
                            });
                            if (r.success) {
                              setRtsTitle('');
                              setRtsNotes('');
                              setRtsCompleted(false);
                            }
                            return r;
                          },
                          'Hito RTS registrado correctamente.'
                        );
                      }}
                      className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-2.5 text-xs"
                    >
                      <div className="font-black text-slate-800 flex items-center gap-1.5">
                        <Plus size={14} /> Nuevo hito RTS
                      </div>
                      {data.injuries.length === 0 ? (
                        <p className="text-amber-700">Registra primero una lesión para asociar hitos RTS.</p>
                      ) : (
                        <>
                          <select
                            value={effectiveInjuryId}
                            onChange={(e) => setSelectedInjuryId(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          >
                            {data.injuries.map((i) => (
                              <option key={i.id} value={i.id}>
                                {i.injuryType} ({i.injuryDate})
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            placeholder="Fase (ej. Fase 2: Carrera continua)"
                            value={rtsPhase}
                            onChange={(e) => setRtsPhase(e.target.value)}
                            required
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          />
                          <input
                            type="text"
                            placeholder="Objetivo / hito (ej. Sprint 85% sin dolor)"
                            value={rtsTitle}
                            onChange={(e) => setRtsTitle(e.target.value)}
                            required
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          />
                          <label className="flex items-center gap-2 text-slate-700 font-medium">
                            <input
                              type="checkbox"
                              checked={rtsCompleted}
                              onChange={(e) => setRtsCompleted(e.target.checked)}
                            />
                            Hito superado / completado
                          </label>
                          <input
                            type="text"
                            placeholder="Notas adicionales"
                            value={rtsNotes}
                            onChange={(e) => setRtsNotes(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          />
                          <button
                            type="submit"
                            disabled={busy}
                            className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800 disabled:opacity-50"
                          >
                            Guardar hito RTS
                          </button>
                        </>
                      )}
                    </form>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!effectiveInjuryId || !rehabExercises.trim()) return;
                        runAction(
                          async () => {
                            const r = await recordRehabSessionAction({
                              playerId: player.id,
                              injuryId: effectiveInjuryId,
                              sessionDate: rehabDate,
                              rtsPhase: rehabPhase.trim() || 'Readaptación',
                              exercisesSummary: rehabExercises.trim(),
                              painExperienced: rehabPain === '' ? null : Number(rehabPain),
                              notes: rehabNotes.trim() || undefined,
                            });
                            if (r.success) {
                              setRehabExercises('');
                              setRehabNotes('');
                            }
                            return r;
                          },
                          'Sesión de readaptación registrada.'
                        );
                      }}
                      className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-2.5 text-xs"
                    >
                      <div className="font-black text-slate-800 flex items-center gap-1.5">
                        <Plus size={14} /> Nueva sesión de readaptación
                      </div>
                      {data.injuries.length === 0 ? (
                        <p className="text-amber-700">Registra primero una lesión para asociar sesiones.</p>
                      ) : (
                        <>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="date"
                              value={rehabDate}
                              onChange={(e) => setRehabDate(e.target.value)}
                              required
                              className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                            />
                            <input
                              type="number"
                              min={0}
                              max={10}
                              placeholder="Dolor (0-10)"
                              value={rehabPain}
                              onChange={(e) => setRehabPain(e.target.value)}
                              className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                            />
                          </div>
                          <input
                            type="text"
                            placeholder="Fase / enfoque"
                            value={rehabPhase}
                            onChange={(e) => setRehabPhase(e.target.value)}
                            required
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          />
                          <input
                            type="text"
                            placeholder="Ejercicios realizados (ej. Excéntricos + movilidad)"
                            value={rehabExercises}
                            onChange={(e) => setRehabExercises(e.target.value)}
                            required
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          />
                          <input
                            type="text"
                            placeholder="Observaciones"
                            value={rehabNotes}
                            onChange={(e) => setRehabNotes(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          />
                          <button
                            type="submit"
                            disabled={busy}
                            className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800 disabled:opacity-50"
                          >
                            Guardar sesión
                          </button>
                        </>
                      )}
                    </form>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-slate-700">Hitos RTS</h3>
                    {data.rtsTracking.milestones.length === 0 ? (
                      <p className="text-xs text-slate-500">Sin hitos RTS registrados.</p>
                    ) : (
                      data.rtsTracking.milestones.map((m) => (
                        <div key={m.id} className="p-3 rounded-xl border border-slate-200 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2 font-bold text-slate-900">
                            <span>
                              [{m.phase}] {m.title} — {m.completed ? '✅ Completado' : '⏳ Pendiente'}
                            </span>
                            {canWrite && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  runAction(
                                    () =>
                                      toggleRtsMilestoneAction({
                                        playerId: player.id,
                                        milestoneId: m.id,
                                        completed: !m.completed,
                                      }),
                                    m.completed ? 'Hito RTS reabierto.' : 'Hito RTS completado.'
                                  )
                                }
                                className="px-2 py-0.5 rounded border border-slate-300 bg-white text-[10px] font-bold text-slate-700 hover:bg-slate-100 shrink-0"
                              >
                                {m.completed ? 'Reabrir' : 'Completar'}
                              </button>
                            )}
                          </div>
                          {m.notes && <p className="text-slate-500">{m.notes}</p>}
                        </div>
                      ))
                    )}
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-slate-700">Sesiones de Readaptación</h3>
                    {data.rtsTracking.rehabSessions.length === 0 ? (
                      <p className="text-xs text-slate-500">Sin sesiones de readaptación registradas.</p>
                    ) : (
                      data.rtsTracking.rehabSessions.map((rs) => (
                        <div key={rs.id} className="p-3 rounded-xl border border-slate-200 text-xs">
                          <div className="font-bold text-slate-900">
                            {rs.sessionDate} · {rs.focus || 'Readaptación'}
                          </div>
                          <p className="text-slate-500">Dolor: {rs.painLevel ?? '-'}/10 {rs.notes ? `· ${rs.notes}` : ''}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'molestias' && (
              <div className="space-y-4">
                <h2 className="text-sm font-black text-slate-900">Incidencias y Molestias</h2>

                {canWrite && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!discZone.trim()) return;
                      runAction(
                        async () => {
                          const r = await recordDiscomfortIncidentAction({
                            playerId: player.id,
                            bodyZone: discZone.trim(),
                            intensity: Number(discIntensity) || 3,
                            timing: discTiming,
                            description: discDesc.trim() || undefined,
                          });
                          if (r.success) {
                            setDiscZone('');
                            setDiscDesc('');
                          }
                          return r;
                        },
                        'Molestia registrada correctamente.'
                      );
                    }}
                    className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-2.5 text-xs"
                  >
                    <div className="font-black text-slate-800 flex items-center gap-1.5">
                      <Plus size={14} /> Registrar molestia / incidencia
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                      <input
                        type="text"
                        placeholder="Zona corporal (ej. Gemelo derecho)"
                        value={discZone}
                        onChange={(e) => setDiscZone(e.target.value)}
                        required
                        className="px-3 py-2 rounded-xl border border-slate-300 bg-white md:col-span-2"
                      />
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={discIntensity}
                        onChange={(e) => setDiscIntensity(e.target.value)}
                        required
                        className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                      />
                      <select
                        value={discTiming}
                        onChange={(e) => setDiscTiming(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                      >
                        <option value="pre_session">Pre-sesión</option>
                        <option value="in_session">Durante sesión</option>
                        <option value="post_session">Post-sesión</option>
                      </select>
                    </div>
                    <input
                      type="text"
                      placeholder="Descripción / contexto de la molestia"
                      value={discDesc}
                      onChange={(e) => setDiscDesc(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800 disabled:opacity-50"
                    >
                      Guardar molestia
                    </button>
                  </form>
                )}

                {data.discomfortIncidents.length === 0 ? (
                  <p className="text-xs text-slate-500">Sin molestias registradas.</p>
                ) : (
                  data.discomfortIncidents.map((d) => (
                    <div key={d.id} className="p-3 rounded-xl border border-amber-200 bg-amber-50/40 text-xs">
                      <div className="font-bold text-slate-900">
                        {d.bodyZone || 'Zona corporal'} · Intensidad {d.intensity ?? '-'}/10 ({d.timing || 'Sesión'})
                      </div>
                      {d.description && <p className="text-slate-600 mt-0.5">{d.description}</p>}
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'valoraciones' && (
              <div className="space-y-4">
                <h2 className="text-sm font-black text-slate-900">Valoraciones y Evolución Clínica</h2>

                {canWrite && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!effectiveInjuryId || !valTest.trim()) return;
                      runAction(
                        async () => {
                          const r = await recordPlayerValuationAction({
                            playerId: player.id,
                            injuryId: effectiveInjuryId,
                            assessmentDate: valDate,
                            testName: valTest.trim(),
                            score: valScore === '' ? null : Number(valScore),
                            notes: valNotes.trim() || undefined,
                          });
                          if (r.success) {
                            setValTest('');
                            setValScore('');
                            setValNotes('');
                          }
                          return r;
                        },
                        'Valoración funcional registrada.'
                      );
                    }}
                    className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-2.5 text-xs"
                  >
                    <div className="font-black text-slate-800 flex items-center gap-1.5">
                      <Plus size={14} /> Registrar valoración funcional
                    </div>
                    {data.injuries.length === 0 ? (
                      <p className="text-amber-700">Registra primero una lesión para asociar valoraciones funcionales.</p>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                          <select
                            value={effectiveInjuryId}
                            onChange={(e) => setSelectedInjuryId(e.target.value)}
                            className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          >
                            {data.injuries.map((i) => (
                              <option key={i.id} value={i.id}>
                                {i.injuryType}
                              </option>
                            ))}
                          </select>
                          <input
                            type="date"
                            value={valDate}
                            onChange={(e) => setValDate(e.target.value)}
                            required
                            className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          />
                          <input
                            type="text"
                            placeholder="Prueba (ej. Simetría isquio %)"
                            value={valTest}
                            onChange={(e) => setValTest(e.target.value)}
                            required
                            className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          />
                          <input
                            type="number"
                            step="0.1"
                            placeholder="Resultado numérico"
                            value={valScore}
                            onChange={(e) => setValScore(e.target.value)}
                            className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          />
                        </div>
                        <input
                          type="text"
                          placeholder="Interpretación / notas clínicas"
                          value={valNotes}
                          onChange={(e) => setValNotes(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800 disabled:opacity-50"
                        >
                          Guardar valoración
                        </button>
                      </>
                    )}
                  </form>
                )}

                {data.valuations.length === 0 ? (
                  <p className="text-xs text-slate-500">Sin valoraciones clínicas registradas.</p>
                ) : (
                  data.valuations.map((v) => (
                    <div key={v.id} className="p-3 rounded-xl border border-slate-200 text-xs">
                      <div className="flex justify-between font-bold text-slate-900">
                        <span>{v.title}</span>
                        <span className="text-slate-400">{v.date}</span>
                      </div>
                      <p className="text-slate-600 mt-0.5">{v.summary}</p>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'revisiones' && (
              <div className="space-y-4">
                <h2 className="text-sm font-black text-slate-900">Revisiones Clínicas y Tratamientos</h2>

                {canWrite && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!effectiveInjuryId || !revFindings.trim()) return;
                        runAction(
                          async () => {
                            const r = await recordClinicalReviewAction({
                              playerId: player.id,
                              injuryId: effectiveInjuryId,
                              examinationDate: revDate,
                              findings: revFindings.trim(),
                              clinicalNotes: revNotes.trim() || undefined,
                            });
                            if (r.success) {
                              setRevFindings('');
                              setRevNotes('');
                            }
                            return r;
                          },
                          'Revisión profesional registrada.'
                        );
                      }}
                      className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-2.5 text-xs"
                    >
                      <div className="font-black text-slate-800 flex items-center gap-1.5">
                        <Plus size={14} /> Registrar revisión clínica
                      </div>
                      {data.injuries.length === 0 ? (
                        <p className="text-amber-700">Registra primero una lesión para asociar revisiones clínicas.</p>
                      ) : (
                        <>
                          <select
                            value={effectiveInjuryId}
                            onChange={(e) => setSelectedInjuryId(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          >
                            {data.injuries.map((i) => (
                              <option key={i.id} value={i.id}>
                                {i.injuryType}
                              </option>
                            ))}
                          </select>
                          <input
                            type="date"
                            value={revDate}
                            onChange={(e) => setRevDate(e.target.value)}
                            required
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          />
                          <input
                            type="text"
                            placeholder="Hallazgos principales"
                            value={revFindings}
                            onChange={(e) => setRevFindings(e.target.value)}
                            required
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          />
                          <input
                            type="text"
                            placeholder="Observaciones y pauta clínica"
                            value={revNotes}
                            onChange={(e) => setRevNotes(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          />
                          <button
                            type="submit"
                            disabled={busy}
                            className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800 disabled:opacity-50"
                          >
                            Guardar revisión
                          </button>
                        </>
                      )}
                    </form>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!effectiveInjuryId || !treatName.trim()) return;
                        runAction(
                          async () => {
                            const r = await recordInjuryTreatmentAction({
                              playerId: player.id,
                              injuryId: effectiveInjuryId,
                              startDate: treatDate,
                              treatmentName: treatName.trim(),
                              treatmentCategory: treatCategory,
                              notes: treatNotes.trim() || undefined,
                            });
                            if (r.success) {
                              setTreatName('');
                              setTreatNotes('');
                            }
                            return r;
                          },
                          'Tratamiento registrado correctamente.'
                        );
                      }}
                      className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-2.5 text-xs"
                    >
                      <div className="font-black text-slate-800 flex items-center gap-1.5">
                        <Plus size={14} /> Registrar tratamiento
                      </div>
                      {data.injuries.length === 0 ? (
                        <p className="text-amber-700">Registra primero una lesión para asociar tratamientos.</p>
                      ) : (
                        <>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="date"
                              value={treatDate}
                              onChange={(e) => setTreatDate(e.target.value)}
                              required
                              className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                            />
                            <select
                              value={treatCategory}
                              onChange={(e) => setTreatCategory(e.target.value)}
                              className="px-3 py-2 rounded-xl border border-slate-300 bg-white"
                            >
                              <option value="fisioterapia">Fisioterapia</option>
                              <option value="readaptacion">Readaptación</option>
                              <option value="terapia_manual">Terapia manual</option>
                              <option value="electroterapia">Electroterapia</option>
                            </select>
                          </div>
                          <input
                            type="text"
                            placeholder="Tratamiento (ej. Punción seca + indiba)"
                            value={treatName}
                            onChange={(e) => setTreatName(e.target.value)}
                            required
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          />
                          <input
                            type="text"
                            placeholder="Notas / respuesta al tratamiento"
                            value={treatNotes}
                            onChange={(e) => setTreatNotes(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          />
                          <button
                            type="submit"
                            disabled={busy}
                            className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800 disabled:opacity-50"
                          >
                            Guardar tratamiento
                          </button>
                        </>
                      )}
                    </form>
                  </div>
                )}

                {data.professionalReviews.length === 0 ? (
                  <p className="text-xs text-slate-500">Sin revisiones ni tratamientos registrados.</p>
                ) : (
                  data.professionalReviews.map((r) => {
                    const isTreatment = r.category === 'treatment';
                    const isEditingTreat = editingTreatId === r.id;
                    return (
                      <div key={r.id} className="p-3 rounded-xl border border-slate-200 text-xs space-y-1.5">
                        <div className="flex items-center justify-between gap-2 font-bold text-slate-900">
                          <span>
                            <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 mr-1.5">
                              {isTreatment ? 'Tratamiento' : 'Revisión'}
                            </span>
                            {r.summary}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-slate-400">{r.date}</span>
                            {canWrite && isTreatment && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  if (isEditingTreat) {
                                    setEditingTreatId(null);
                                  } else {
                                    setEditingTreatId(r.id);
                                    setEditTreatName(r.summary);
                                    setEditTreatNotes(r.notes || '');
                                  }
                                }}
                                className="px-2 py-0.5 rounded border border-slate-300 bg-white text-[10px] font-bold text-slate-700 hover:bg-slate-100"
                              >
                                {isEditingTreat ? 'Cancelar' : 'Editar'}
                              </button>
                            )}
                          </div>
                        </div>
                        {r.notes && <p className="text-slate-600">{r.notes}</p>}
                        {canWrite && isTreatment && isEditingTreat && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (!editTreatName.trim()) return;
                              runAction(async () => {
                                const res = await updateInjuryTreatmentAction({
                                  playerId: player.id,
                                  treatmentId: r.id,
                                  treatmentName: editTreatName.trim(),
                                  notes: editTreatNotes.trim() || undefined,
                                });
                                if (res.success) setEditingTreatId(null);
                                return res;
                              }, 'Tratamiento actualizado correctamente.');
                            }}
                            className="pt-2 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-2"
                          >
                            <input
                              type="text"
                              value={editTreatName}
                              onChange={(e) => setEditTreatName(e.target.value)}
                              required
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                            />
                            <input
                              type="text"
                              value={editTreatNotes}
                              onChange={(e) => setEditTreatNotes(e.target.value)}
                              placeholder="Notas"
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                            />
                            <button
                              type="submit"
                              disabled={busy}
                              className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold hover:bg-slate-800 disabled:opacity-50"
                            >
                              Guardar cambios
                            </button>
                          </form>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {activeTab === 'trazabilidad' && (
              <div className="space-y-2">
                <h2 className="text-sm font-black text-slate-900">Trazabilidad de Accesos a esta Ficha</h2>
                {data.accessLogs.length === 0 ? (
                  <p className="text-xs text-slate-500">Sin accesos registrados en esta sesión.</p>
                ) : (
                  data.accessLogs.map((l) => (
                    <div key={l.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px]">
                      <div className="flex justify-between font-bold text-slate-800">
                        <span>{l.action}</span>
                        <span className={l.allowed ? 'text-emerald-700' : 'text-rose-700'}>
                          {l.allowed ? l.accessLevel : 'Denegado'}
                        </span>
                      </div>
                      <div className="text-slate-500">
                        {l.actorName} ({l.actorRole}) · {new Date(l.timestamp).toLocaleString('es-ES')}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
