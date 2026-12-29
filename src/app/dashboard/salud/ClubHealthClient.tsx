'use client';

import React, { useState, useTransition } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ClipboardList,
  HeartPulse,
  Lock,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Stethoscope,
  Users,
} from 'lucide-react';
import type { ClubHealthOverviewResult, AvailabilitySemaphore } from '@/lib/clinical/health-module-core';
import { getClubHealthOverviewAction } from '@/app/actions/clinical-health-actions';

type HealthTab = 'disponibilidad' | 'lesiones_rts' | 'molestias' | 'trazabilidad';

const SEMAPHORE_BADGE: Record<AvailabilitySemaphore, { bg: string; label: string }> = {
  apto: { bg: 'bg-emerald-50 text-emerald-700 border-emerald-200', label: '🟢 Apto' },
  seguimiento: { bg: 'bg-sky-50 text-sky-700 border-sky-200', label: '🔵 Seguimiento' },
  precaucion: { bg: 'bg-amber-50 text-amber-800 border-amber-200', label: '🟡 Precaución' },
  no_disponible: { bg: 'bg-rose-50 text-rose-700 border-rose-200', label: '🔴 No disponible' },
};

export default function ClubHealthClient({ initialData }: { initialData: ClubHealthOverviewResult }) {
  const [data, setData] = useState<ClubHealthOverviewResult>(initialData);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<HealthTab>('disponibilidad');
  const [isPending, startTransition] = useTransition();

  const handleTeamChange = (teamId: string) => {
    setSelectedTeamId(teamId);
    startTransition(async () => {
      const refreshed = await getClubHealthOverviewAction({ teamId });
      setData(refreshed);
    });
  };

  if (!data.success) {
    return (
      <div className="max-w-3xl mx-auto bg-white rounded-3xl border border-rose-200 p-8 text-center space-y-4 shadow-xs">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <ShieldAlert size={28} />
        </div>
        <h1 className="text-xl font-black text-slate-900">Acceso Clínico Restringido</h1>
        <p className="text-sm text-slate-600">{data.error || 'No tienes permisos para acceder al panel de salud.'}</p>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
        >
          <span>Volver al Inicio</span>
          <ArrowRight size={14} />
        </Link>
      </div>
    );
  }

  const isClinical = data.viewerAccessLevel === 'full_clinical';
  const filteredPlayers = data.players.filter((p) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return p.fullName.toLowerCase().includes(q) || p.teamName.toLowerCase().includes(q);
  });
  const playersWithInjuries = filteredPlayers.filter((p) => p.activeInjurySummary);
  const playersWithDiscomfort = filteredPlayers.filter((p) => p.activeDiscomfortCount > 0);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Banner de bloqueo cautelar de recogida clínica */}
      {data.healthCollectionLocked && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-amber-950">
          <Lock size={18} className="text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed">
            <strong className="font-black">Recogida de datos clínicos reales bloqueada (Art. 9 RGPD):</strong>{' '}
            {data.healthLockReason ||
              'Las banderas de seguridad mantienen bloqueada la escritura y recogida de datos clínicos reales hasta autorización jurídica y de menores.'}
          </div>
        </div>
      )}

      {/* Cabecera */}
      <header className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200">
              Área de Salud · Temporada 26/27
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200">
              {data.viewerRoleLabel}
            </span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <HeartPulse className="text-rose-600" size={26} />
            <span>Panel Integral de Salud y Disponibilidad</span>
          </h1>
          <p className="text-xs text-slate-500">
            Seguimiento clínico, recuperación deportiva (RTS), disponibilidad semafórica e integración con Rendimiento respetando permisos por perfil y protección de menores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedTeamId}
            onChange={(e) => handleTeamChange(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800"
          >
            <option value="all">Todos los equipos autorizados ({data.teams.length})</option>
            {data.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.playerCount})
              </option>
            ))}
          </select>

          <button
            onClick={() => handleTeamChange(selectedTeamId)}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50"
          >
            <RefreshCw size={14} className={isPending ? 'animate-spin' : ''} />
            <span>Actualizar</span>
          </button>

          <Link
            href="/dashboard/rendimiento"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
          >
            <Activity size={14} />
            <span>Ir a Rendimiento</span>
          </Link>
        </div>
      </header>

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <span className="text-[10px] font-black uppercase text-slate-400 block">Plantilla 26/27</span>
          <span className="text-2xl font-black text-slate-900">{data.kpis.totalPlayers}</span>
          <span className="text-[11px] text-slate-500 block">{data.kpis.minorsCount} menores protegidos</span>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4">
          <span className="text-[10px] font-black uppercase text-emerald-600 block">Aptos</span>
          <span className="text-2xl font-black text-emerald-700">{data.kpis.aptoCount}</span>
          <span className="text-[11px] text-slate-500 block">Semáforo verde</span>
        </div>
        <div className="bg-white rounded-2xl border border-sky-200 p-4">
          <span className="text-[10px] font-black uppercase text-sky-600 block">Seguimiento</span>
          <span className="text-2xl font-black text-sky-700">{data.kpis.seguimientoCount}</span>
          <span className="text-[11px] text-slate-500 block">Control ordinario</span>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4">
          <span className="text-[10px] font-black uppercase text-amber-600 block">Precaución / RTP</span>
          <span className="text-2xl font-black text-amber-700">{data.kpis.precaucionCount}</span>
          <span className="text-[11px] text-slate-500 block">Dosificar carga</span>
        </div>
        <div className="bg-white rounded-2xl border border-rose-200 p-4">
          <span className="text-[10px] font-black uppercase text-rose-600 block">No disponibles</span>
          <span className="text-2xl font-black text-rose-700">{data.kpis.noDisponibleCount}</span>
          <span className="text-[11px] text-slate-500 block">Baja deportiva</span>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <span className="text-[10px] font-black uppercase text-slate-400 block">Lesiones / RTS</span>
          <span className="text-2xl font-black text-slate-900">
            {isClinical ? `${data.kpis.activeInjuriesCount} / ${data.kpis.inRtsRecoveryCount}` : 'Reservado'}
          </span>
          <span className="text-[11px] text-slate-500 block">
            {isClinical ? `${data.kpis.recentDiscomfortsCount} incidencias` : 'Solo personal clínico'}
          </span>
        </div>
      </div>

      {/* Pestañas */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200">
        {[
          { id: 'disponibilidad', label: 'Disponibilidad y Rendimiento', icon: Users },
          ...(isClinical
            ? [
                { id: 'lesiones_rts', label: `Lesiones y RTS (${playersWithInjuries.length})`, icon: Stethoscope },
                { id: 'molestias', label: `Incidencias y Molestias (${playersWithDiscomfort.length})`, icon: AlertTriangle },
              ]
            : []),
          { id: 'trazabilidad', label: 'Trazabilidad y Accesos', icon: Shield },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as HealthTab)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: DISPONIBILIDAD INTEGRADA CON RENDIMIENTO */}
      {activeTab === 'disponibilidad' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar jugador o equipo..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
              />
            </div>
            <span className="text-xs font-bold text-slate-500">
              {filteredPlayers.length} futbolistas mostrados
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-black text-slate-400">
                  <th className="py-3 px-4">Futbolista</th>
                  <th className="py-3 px-4">Equipo</th>
                  <th className="py-3 px-4">Disponibilidad</th>
                  <th className="py-3 px-4 text-center">Asist. / Mins Entreno</th>
                  <th className="py-3 px-4 text-center">Partidos / Mins</th>
                  <th className="py-3 px-4">Estado Clínico / Operativo</th>
                  <th className="py-3 px-4 text-right">Ficha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPlayers.map((p) => {
                  const badge = SEMAPHORE_BADGE[p.availabilityStatus];
                  return (
                    <tr key={p.playerId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-bold text-slate-900">
                        <div className="flex items-center gap-2">
                          <span>{p.fullName}</span>
                          {p.isMinor && (
                            <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                              Menor
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 font-medium">
                          {p.dorsal ? `#${p.dorsal}` : 'Sin dorsal'} {p.position ? `· ${p.position}` : ''}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-700">{p.teamName}</td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-bold border ${badge.bg}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center font-semibold text-slate-700">
                        {p.trainingAttendancePct}% · {p.trainingMinutes}&apos;
                      </td>
                      <td className="py-3 px-4 text-center font-semibold text-slate-700">
                        {p.matchesPlayed} · {p.matchMinutes}&apos;
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-600 max-w-xs">
                        {p.accessLevel === 'full_clinical' && p.activeInjurySummary ? (
                          <div>
                            <span className="font-bold text-rose-700 block">
                              {p.activeInjurySummary.injuryType} ({p.activeInjurySummary.severity || 'En valoración'})
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {p.activeInjurySummary.rtsPhase ? `RTS: ${p.activeInjurySummary.rtsPhase}` : 'Seguimiento clínico activo'}
                              {p.activeInjurySummary.expectedReturnDate
                                ? ` · Retorno est. ${p.activeInjurySummary.expectedReturnDate}`
                                : ''}
                            </span>
                          </div>
                        ) : (
                          <span>{p.operationalGuidance}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Link
                          href={`/dashboard/salud/${p.playerId}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200"
                        >
                          <span>Ver ficha</span>
                          <ArrowRight size={12} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: LESIONES Y RTS (SOLO PERSONAL CLÍNICO) */}
      {activeTab === 'lesiones_rts' && isClinical && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
          <h2 className="text-base font-black text-slate-900">Lesiones Activas y Reincorporación Deportiva (RTS)</h2>
          {playersWithInjuries.length === 0 ? (
            <p className="text-xs text-slate-500">No constan lesiones activas en los equipos seleccionados de 26/27.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {playersWithInjuries.map((p) => (
                <div key={p.playerId} className="p-4 rounded-2xl border border-rose-200 bg-rose-50/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-slate-900 text-sm">{p.fullName}</span>
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-rose-100 text-rose-700">
                      {p.activeInjurySummary?.severity || 'Activa'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 font-semibold">
                    {p.activeInjurySummary?.injuryType} · {p.activeInjurySummary?.bodyRegion || 'Zona en seguimiento'}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Fase RTS: <strong>{p.activeInjurySummary?.rtsPhase || 'Inicial'}</strong> · Retorno estimado:{' '}
                    <strong>{p.activeInjurySummary?.expectedReturnDate || 'Pendiente'}</strong>
                  </p>
                  <Link
                    href={`/dashboard/salud/${p.playerId}`}
                    className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline"
                  >
                    <span>Abrir ficha clínica y seguimiento RTS</span>
                    <ArrowRight size={12} />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: INCIDENCIAS Y MOLESTIAS */}
      {activeTab === 'molestias' && isClinical && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
          <h2 className="text-base font-black text-slate-900">Incidencias y Molestias Recientes</h2>
          {playersWithDiscomfort.length === 0 ? (
            <p className="text-xs text-slate-500">Sin incidencias o molestias registradas en el ámbito seleccionado.</p>
          ) : (
            <div className="space-y-2">
              {playersWithDiscomfort.map((p) => (
                <div key={p.playerId} className="p-4 rounded-2xl border border-amber-200 bg-amber-50/40 flex items-center justify-between gap-4">
                  <div>
                    <span className="font-bold text-slate-900 text-xs block">
                      {p.fullName} ({p.teamName})
                    </span>
                    <span className="text-[11px] text-slate-600">
                      Zona: <strong>{p.latestDiscomfortSummary?.bodyZone || 'Sin especificar'}</strong> · Intensidad:{' '}
                      <strong>{p.latestDiscomfortSummary?.intensity ?? '-'}/10</strong> · Momento:{' '}
                      {p.latestDiscomfortSummary?.timing || 'Sesión'}
                    </span>
                  </div>
                  <Link
                    href={`/dashboard/salud/${p.playerId}`}
                    className="px-3 py-1.5 rounded-lg bg-white border border-amber-200 text-xs font-bold text-amber-900"
                  >
                    Ver historial ({p.activeDiscomfortCount})
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: TRAZABILIDAD Y ACCESOS */}
      {activeTab === 'trazabilidad' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-3">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <ClipboardList size={16} className="text-indigo-600" />
              <span>Registro de Accesos Clínicos Recientes</span>
            </h2>
            {data.recentAccessLogs.length === 0 ? (
              <p className="text-xs text-slate-500">Sin registros recientes visibles para este perfil.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {data.recentAccessLogs.map((log) => (
                  <div key={log.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px]">
                    <div className="flex items-center justify-between font-bold text-slate-800">
                      <span>{log.action}</span>
                      <span className={log.allowed ? 'text-emerald-700' : 'text-rose-700'}>
                        {log.allowed ? `Permitido (${log.accessLevel})` : 'Denegado'}
                      </span>
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      {log.actorName} ({log.actorRole}) · {new Date(log.timestamp).toLocaleString('es-ES')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-3">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <Shield size={16} className="text-emerald-600" />
              <span>Auditoría de Permisos Expresos a Entrenadores</span>
            </h2>
            <p className="text-[11px] text-slate-500">
              Protección de menores y representantes legales: la vinculación familiar (`players.tutor_id`) nunca concede acceso clínico automático.
            </p>
            {data.permissionAuditTrail.length === 0 ? (
              <p className="text-xs text-slate-500">Sin concesiones o revocaciones registradas.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {data.permissionAuditTrail.map((a) => (
                  <div key={a.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px]">
                    <div className="flex items-center justify-between font-bold text-slate-800">
                      <span>{a.actionType}</span>
                      <span className="text-slate-400">{new Date(a.createdAt).toLocaleDateString('es-ES')}</span>
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      Actor: {a.actorName} · Finalidad: {a.scopePurpose}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
