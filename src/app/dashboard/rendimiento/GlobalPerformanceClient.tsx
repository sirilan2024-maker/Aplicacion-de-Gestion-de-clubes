'use client';

import React, { useState, useTransition, useMemo } from 'react';
import {
  Activity,
  Shield,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Moon,
  Zap,
  Brain,
  User,
  Users,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Clock,
  Calendar,
  Filter,
  ArrowRightLeft,
  Settings,
  RefreshCw,
  Send,
  AlertCircle,
  BarChart3,
  TrendingUp,
  Info,
  Lock,
  Search,
  Eye,
  Sliders,
  Check,
  ChevronDown,
  FileText,
  Printer,
  HeartPulse,
  Flame,
  Scale,
  Pencil,
  Edit3,
  Layers,
  Bell,
  Dumbbell,
  Target,
  Plus
} from 'lucide-react';
import type {
  GlobalPerformanceOverviewResult,
  GlobalPlayerPerformanceCard,
  CanonicalPosition,
  CategoryEvolutionSummary,
  WeeklyReportSummary,
  PlayerWellnessRecord,
  PlayerDiscomfortIncident,
  PlayerTrainingHistoryEntry,
  PlayerBenchmarkComparison,
  NonCollectedMetricNotice,
} from '@/lib/performance/performance-types';
import {
  getGlobalPerformanceOverviewAction,
  toggleTeamTrackingAction,
  dispatchPerformanceRemindersTestModeAction,
  updatePlayerSessionMinutesAction,
  getAcwrConfigAction,
  saveAcwrConfigAction,
  getSessionLoadConfigAction,
  saveSessionLoadConfigAction,
} from '@/app/actions/global-performance-actions';
import { SessionPlanningTab } from '@/components/features/performance/SessionPlanningTab';
import { TeamHealthCollectionPanel } from '@/components/features/performance/TeamHealthCollectionPanel';
import { PhysicalTestsTab } from '@/components/features/performance/PhysicalTestsTab';
import { AutomationTab } from '@/components/features/performance/AutomationTab';
import { PHYSICAL_TEST_BATTERIES } from '@/lib/performance/physical-tests-config';
import {
  DEFAULT_ACWR_THRESHOLDS,
  type AcwrThresholdConfig,
  type AcwrAuditEntry,
  classifyAcwr,
  validateAcwrThresholds,
} from '@/lib/performance/acwr-shared';
import {
  DEFAULT_SESSION_LOAD_CONFIG,
  type SessionLoadConfig,
  type SessionLoadAuditEntry,
  classifySessionLoad,
  validateSessionLoadConfig,
} from '@/lib/performance/session-load-shared';
import {
  DEMO_TEAM_ID,
  DEMO_TEAM_NAME,
  DEMO_REFERENCE_DATE,
  getDemoSeniorPerformanceData,
} from '@/lib/performance/demo-senior-data';
import {
  DEMO_REAL_CLUB_MODE_ID,
  buildDemoRealPlayersOverview,
} from '@/lib/performance/demo-real-players-overlay';

interface Props {
  initialData: GlobalPerformanceOverviewResult;
}

type MainTab =
  | 'resumen'
  | 'disponibilidad'
  | 'comparador'
  | 'informes'
  | 'recordatorios'
  | 'planificacion'
  | 'test_fisicos'
  | 'automatizacion'
  | 'equipos'
  | 'umbrales_acwr'
  | 'referencias_ua';

type PlayerModalTab =
  | 'resumen'
  | 'cargas'
  | 'hooper'
  | 'formularios'
  | 'molestias'
  | 'benchmark'
  | 'test_fisicos';


/**
 * Componente Visual de Silueta Anatómica (Frontend UI)
 * Resalta la zona muscular o articular afectada en función de la localización de la molestia.
 */
function AnatomicalSilhouette({ activeZone }: { activeZone?: string | null }) {
  const normZone = (activeZone || '').toLowerCase();
  
  const isHamstring = normZone.includes('isquio') || normZone.includes('posterior');
  const isQuad = normZone.includes('cuad') || normZone.includes('muslo');
  const isCalf = normZone.includes('gemelo') || normZone.includes('soleo');
  const isAnkle = normZone.includes('tobillo') || normZone.includes('aquiles');
  const isKnee = normZone.includes('rodilla') || normZone.includes('rotul');
  const isAdductor = normZone.includes('aductor') || normZone.includes('ingle');
  const isBack = normZone.includes('espalda') || normZone.includes('lumbar') || normZone.includes('dorsal');
  const isHip = normZone.includes('cadera') || normZone.includes('pelvis');
  const isShoulder = normZone.includes('hombro') || normZone.includes('brazo');

  return (
    <div className="flex flex-col items-center justify-center p-3.5 bg-slate-900 border border-slate-800 rounded-2xl shadow-inner">
      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2">
        {activeZone ? `Molestia: ${activeZone}` : 'Mapa Anatómico'}
      </span>
      <svg viewBox="0 0 100 160" className="w-24 h-36 drop-shadow-md">
        {/* Cabeza */}
        <circle cx="50" cy="14" r="9" fill="#334155" />
        {/* Cuello */}
        <path d="M47,23 L53,23 L53,27 L47,27 Z" fill="#334155" />
        {/* Hombros y Torso */}
        <path d="M34,27 L66,27 L61,72 L39,72 Z" fill={isBack ? "#ef4444" : "#334155"} className={isBack ? "animate-pulse" : ""} />
        {/* Hombros */}
        <circle cx="33" cy="30" r="5" fill={isShoulder ? "#ef4444" : "#334155"} className={isShoulder ? "animate-pulse" : ""} />
        <circle cx="67" cy="30" r="5" fill={isShoulder ? "#ef4444" : "#334155"} className={isShoulder ? "animate-pulse" : ""} />
        {/* Brazos */}
        <path d="M31,34 L27,70 L32,70 L35,34 Z" fill="#334155" />
        <path d="M69,34 L73,70 L68,70 L65,34 Z" fill="#334155" />
        {/* Pelvis / Cadera */}
        <path d="M39,72 L61,72 L58,86 L42,86 Z" fill={isHip ? "#ef4444" : "#334155"} className={isHip ? "animate-pulse" : ""} />
        {/* Aductor */}
        {isAdductor && <ellipse cx="50" cy="88" rx="4" ry="6" fill="#ef4444" className="animate-pulse" />}
        {/* Pierna Izquierda - Muslo / Cuádriceps / Isquiotibial */}
        <path d="M41,86 L49,86 L48,118 L43,118 Z" fill={(isQuad || isHamstring) ? "#f87171" : "#334155"} />
        {/* Pierna Derecha - Muslo / Cuádriceps / Isquiotibial */}
        <path d="M51,86 L59,86 L57,118 L52,118 Z" fill={(isQuad || isHamstring) ? "#ef4444" : "#334155"} className={(isQuad || isHamstring) ? "animate-pulse" : ""} />
        {/* Rodillas */}
        <circle cx="45.5" cy="120" r="3.5" fill={isKnee ? "#ef4444" : "#334155"} className={isKnee ? "animate-pulse" : ""} />
        <circle cx="54.5" cy="120" r="3.5" fill={isKnee ? "#ef4444" : "#334155"} className={isKnee ? "animate-pulse" : ""} />
        {/* Gemelos / Piernas inferiores */}
        <path d="M43,122 L48,122 L46,148 L42,148 Z" fill={isCalf ? "#ef4444" : "#334155"} className={isCalf ? "animate-pulse" : ""} />
        <path d="M52,122 L57,122 L58,148 L54,148 Z" fill={isCalf ? "#ef4444" : "#334155"} className={isCalf ? "animate-pulse" : ""} />
        {/* Tobillos / Pies */}
        <ellipse cx="44" cy="151" rx="4" ry="2.5" fill={isAnkle ? "#ef4444" : "#334155"} className={isAnkle ? "animate-pulse" : ""} />
        <ellipse cx="56" cy="151" rx="4" ry="2.5" fill={isAnkle ? "#ef4444" : "#334155"} className={isAnkle ? "animate-pulse" : ""} />
      </svg>
      {activeZone && (
        <span className="text-[10px] font-bold text-rose-400 bg-rose-950/60 border border-rose-800/80 px-2 py-0.5 rounded-full mt-2">
          ● {activeZone}
        </span>
      )}
    </div>
  );
}

/**
 * Componente Visual de Avatar de Jugador
 * Renderiza la fotografía real del futbolista o iniciales con gradiente corporativo y badge de dorsal.
 */
function PlayerAvatar({
  player,
  size = 'md',
  showDorsal = true,
}: {
  player: { fullName: string; firstName?: string; dorsal?: number | null; avatarUrl?: string | null };
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showDorsal?: boolean;
}) {
  const [imageError, setImageError] = useState(false);

  const sizeClasses = {
    xs: 'w-7 h-7 text-[10px] rounded-lg',
    sm: 'w-8 h-8 text-xs rounded-xl',
    md: 'w-10 h-10 text-xs rounded-xl',
    lg: 'w-12 h-12 text-sm rounded-2xl',
    xl: 'w-16 h-16 text-lg rounded-2xl',
  }[size];

  const initials = player.fullName
    ? player.fullName
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map(n => n.charAt(0).toUpperCase())
        .join('')
    : (player.firstName ? player.firstName.charAt(0) : '?');

  return (
    <div className={`relative shrink-0 ${sizeClasses} overflow-hidden shadow-2xs border border-slate-200/90 bg-slate-100 flex items-center justify-center font-black select-none`}>
      {player.avatarUrl && !imageError ? (
        <img
          src={player.avatarUrl}
          alt={player.fullName}
          className="w-full h-full object-cover"
          onError={() => setImageError(true)}
          loading="lazy"
        />
      ) : (
        <div className="w-full h-full bg-gradient-to-tr from-blue-600 via-indigo-600 to-indigo-500 text-white flex items-center justify-center font-black font-mono">
          {initials}
        </div>
      )}
      {showDorsal && player.dorsal && (
        <span className="absolute -bottom-0.5 -right-0.5 bg-slate-900 text-white text-[8px] font-black px-1 py-0.2 rounded-md border border-white leading-tight shadow-xs font-mono">
          #{player.dorsal}
        </span>
      )}
    </div>
  );
}

/**
 * ─────────────────────────────────────────────────────────────────
 * COMPONENTE: GRÁFICA LONGITUDINAL REAL DE CARGAS sRPE POR JUGADOR
 * ─────────────────────────────────────────────────────────────────
 */
interface LongitudinalLoadChartProps {
  history: PlayerTrainingHistoryEntry[];
  playerName: string;
  onOpenRpeForm?: () => void;
}

function LongitudinalLoadChart({ history, playerName, onOpenRpeForm }: LongitudinalLoadChartProps) {
  const [periodFilter, setPeriodFilter] = useState<'7d' | '28d' | '8w' | 'season'>('28d');
  const [typeFilter, setTypeFilter] = useState<'all' | 'entrenamiento' | 'partido'>('all');
  const [hoveredSession, setHoveredSession] = useState<PlayerTrainingHistoryEntry | null>(null);

  // Filtrado reactivo estricto por periodo temporal y tipo de evento
  const filteredSessions = useMemo(() => {
    const now = new Date();
    let minDateStr = '';

    if (periodFilter === '7d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      minDateStr = d.toISOString().split('T')[0];
    } else if (periodFilter === '28d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 28);
      minDateStr = d.toISOString().split('T')[0];
    } else if (periodFilter === '8w') {
      const d = new Date(now);
      d.setDate(d.getDate() - 56);
      minDateStr = d.toISOString().split('T')[0];
    }

    return history.filter(s => {
      // Filtro de fecha
      if (minDateStr && s.date < minDateStr) return false;
      // Filtro de tipo
      const isMatch = s.eventType === 'Partido' || s.title.toLowerCase().includes('partid') || s.title.toLowerCase().includes('vs');
      if (typeFilter === 'entrenamiento' && isMatch) return false;
      if (typeFilter === 'partido' && !isMatch) return false;
      return true;
    }).sort((a, b) => a.date.localeCompare(b.date));
  }, [history, periodFilter, typeFilter]);

  // Cálculos agregados en el periodo
  const totalMinutes = useMemo(() => filteredSessions.reduce((acc, s) => acc + (s.minutes || 0), 0), [filteredSessions]);
  const totalLoad = useMemo(() => filteredSessions.reduce((acc, s) => acc + (s.load || 0), 0), [filteredSessions]);
  const sessionsWithRpe = useMemo(() => filteredSessions.filter(s => s.rpe !== null), [filteredSessions]);
  const avgRpe = useMemo(() => sessionsWithRpe.length > 0 ? (sessionsWithRpe.reduce((acc, s) => acc + (s.rpe || 0), 0) / sessionsWithRpe.length) : 0, [sessionsWithRpe]);
  const maxLoadInSet = useMemo(() => Math.max(600, ...filteredSessions.map(s => s.load || 0)), [filteredSessions]);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
      {/* Controles de Periodo y Filtros de Tipo */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
            Evolución Longitudinal de Carga
          </span>
          <h4 className="text-sm font-black text-slate-900 flex items-center gap-1.5 mt-0.5">
            <BarChart3 size={15} className="text-indigo-600" />
            <span>Carga sRPE por Sesión (sRPE = minutos × RPE)</span>
          </h4>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Selector de Periodo */}
          <div className="bg-slate-100 p-0.5 rounded-xl flex items-center text-xs font-bold text-slate-600">
            <button
              onClick={() => setPeriodFilter('7d')}
              className={`px-2.5 py-1 rounded-lg transition-all ${periodFilter === '7d' ? 'bg-white text-indigo-900 shadow-xs' : 'hover:text-slate-900'}`}
            >
              7d
            </button>
            <button
              onClick={() => setPeriodFilter('28d')}
              className={`px-2.5 py-1 rounded-lg transition-all ${periodFilter === '28d' ? 'bg-white text-indigo-900 shadow-xs' : 'hover:text-slate-900'}`}
            >
              28d
            </button>
            <button
              onClick={() => setPeriodFilter('8w')}
              className={`px-2.5 py-1 rounded-lg transition-all ${periodFilter === '8w' ? 'bg-white text-indigo-900 shadow-xs' : 'hover:text-slate-900'}`}
            >
              8 sem
            </button>
            <button
              onClick={() => setPeriodFilter('season')}
              className={`px-2.5 py-1 rounded-lg transition-all ${periodFilter === 'season' ? 'bg-white text-indigo-900 shadow-xs' : 'hover:text-slate-900'}`}
            >
              Temporada
            </button>
          </div>

          {/* Filtro de Tipo de Sesión */}
          <div className="bg-slate-100 p-0.5 rounded-xl flex items-center text-xs font-bold text-slate-600">
            <button
              onClick={() => setTypeFilter('all')}
              className={`px-2 py-1 rounded-lg transition-all ${typeFilter === 'all' ? 'bg-white text-indigo-900 shadow-xs' : 'hover:text-slate-900'}`}
            >
              Todo
            </button>
            <button
              onClick={() => setTypeFilter('entrenamiento')}
              className={`px-2 py-1 rounded-lg transition-all ${typeFilter === 'entrenamiento' ? 'bg-blue-600 text-white shadow-xs' : 'hover:text-slate-900'}`}
            >
              Entrenos
            </button>
            <button
              onClick={() => setTypeFilter('partido')}
              className={`px-2 py-1 rounded-lg transition-all ${typeFilter === 'partido' ? 'bg-purple-600 text-white shadow-xs' : 'hover:text-slate-900'}`}
            >
              Partidos
            </button>
          </div>
        </div>
      </div>

      {/* Resumen Cuantitativo del Periodo Seleccionado */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
        <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
          <span className="text-[10px] text-slate-400 font-bold uppercase block">Sesiones</span>
          <span className="text-base font-black text-slate-900">{filteredSessions.length}</span>
        </div>
        <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
          <span className="text-[10px] text-slate-400 font-bold uppercase block">Minutos Totales</span>
          <span className="text-base font-black text-slate-900">{totalMinutes}&apos;</span>
        </div>
        <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
          <span className="text-[10px] text-slate-400 font-bold uppercase block">Carga sRPE</span>
          <span className="text-base font-black text-indigo-600">{totalLoad} UA</span>
        </div>
        <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
          <span className="text-[10px] text-slate-400 font-bold uppercase block">RPE Medio</span>
          <span className="text-base font-black text-slate-900">{avgRpe > 0 ? avgRpe.toFixed(1) : '-'}/10</span>
        </div>
      </div>

      {/* Gráfica SVG Responsive o Estado Vacío */}
      {filteredSessions.length === 0 ? (
        <div className="bg-slate-50 rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 space-y-2">
          <Calendar size={28} className="mx-auto text-slate-300" />
          <p className="font-bold text-slate-700">Sin sesiones registradas en el periodo seleccionado</p>
          <p className="text-[11px] text-slate-400">
            No se han encontrado registros de entrenamiento o partido para {playerName} en esta ventana temporal.
          </p>
          {onOpenRpeForm && (
            <button
              onClick={onOpenRpeForm}
              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 transition-colors shadow-xs"
            >
              <Plus size={14} />
              <span>Registrar RPE para este jugador</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="relative bg-slate-900 rounded-2xl p-4 border border-slate-800 text-white overflow-hidden shadow-inner">
            {/* Cabecera del Gráfico con Leyenda */}
            <div className="flex items-center justify-between text-[11px] mb-2 text-slate-400 font-medium border-b border-slate-800 pb-2">
              <span className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-blue-500" /> Entrenamientos
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-purple-500" /> Partidos Oficiales
                </span>
                <span className="flex items-center gap-1 text-slate-400">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500/50 border border-amber-400" /> Pendiente RPE
                </span>
              </span>
              <span className="text-[10px] font-mono text-slate-400">Escala máx: {maxLoadInSet} UA</span>
            </div>

            {/* SVG con Barras de Carga y Tooltip interactivo */}
            <div className="w-full h-44 overflow-x-auto">
              <svg viewBox="0 0 620 160" className="w-full h-full min-w-[500px]" preserveAspectRatio="none">
                {/* Líneas guía horizontales */}
                <line x1="40" y1="20" x2="610" y2="20" stroke="#334155" strokeDasharray="3 3" />
                <line x1="40" y1="55" x2="610" y2="55" stroke="#334155" strokeDasharray="3 3" />
                <line x1="40" y1="90" x2="610" y2="90" stroke="#334155" strokeDasharray="3 3" />
                <line x1="40" y1="125" x2="610" y2="125" stroke="#475569" />

                {/* Etiquetas de escala Y */}
                <text x="32" y="24" fill="#94a3b8" fontSize="8" textAnchor="end" fontFamily="monospace">600</text>
                <text x="32" y="59" fill="#94a3b8" fontSize="8" textAnchor="end" fontFamily="monospace">400</text>
                <text x="32" y="94" fill="#94a3b8" fontSize="8" textAnchor="end" fontFamily="monospace">200</text>
                <text x="32" y="128" fill="#94a3b8" fontSize="8" textAnchor="end" fontFamily="monospace">0</text>

                {/* Barras de sesión */}
                {filteredSessions.map((s, idx) => {
                  const count = filteredSessions.length;
                  const availableWidth = 560;
                  const barWidth = Math.min(26, Math.max(12, Math.floor(availableWidth / (count * 1.6))));
                  const spacing = (availableWidth - (count * barWidth)) / (count + 1);
                  const x = 45 + spacing + idx * (barWidth + spacing);

                  const isMatch = s.eventType === 'Partido' || s.title.toLowerCase().includes('partid') || s.title.toLowerCase().includes('vs');
                  const hasLoad = s.load !== null && s.load > 0;
                  const barHeight = hasLoad ? Math.max(6, Math.min(105, ((s.load || 0) / maxLoadInSet) * 105)) : 10;
                  const y = 125 - barHeight;

                  const isHovered = hoveredSession?.eventId === s.eventId && hoveredSession?.date === s.date;
                  const fillColor = isHovered 
                    ? '#38bdf8' 
                    : !hasLoad 
                    ? '#78350f' 
                    : isMatch 
                    ? '#a855f7' 
                    : '#3b82f6';

                  return (
                    <g key={`${s.eventId}-${idx}`} className="cursor-pointer" onMouseEnter={() => setHoveredSession(s)} onClick={() => setHoveredSession(s)}>
                      <rect
                        x={x}
                        y={y}
                        width={barWidth}
                        height={barHeight}
                        rx="3"
                        fill={fillColor}
                        opacity={isHovered ? 1 : 0.9}
                        stroke={isHovered ? '#ffffff' : hasLoad ? 'transparent' : '#f59e0b'}
                        strokeWidth={isHovered ? 1.5 : 1}
                        strokeDasharray={hasLoad ? undefined : '2 2'}
                      />
                      {/* Fecha abajo */}
                      <text
                        x={x + barWidth / 2}
                        y="142"
                        fill={isHovered ? '#ffffff' : '#94a3b8'}
                        fontSize="7"
                        fontWeight={isHovered ? 'bold' : 'normal'}
                        textAnchor="middle"
                        fontFamily="monospace"
                      >
                        {s.date.substring(5)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Detalle o Tooltip de la sesión seleccionada */}
            <div className="mt-2 pt-2 border-t border-slate-800 text-xs flex flex-wrap items-center justify-between gap-2 min-h-[32px]">
              {hoveredSession ? (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-bold text-white flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${hoveredSession.eventType === 'Partido' ? 'bg-purple-400' : 'bg-blue-400'}`} />
                    {hoveredSession.title} ({hoveredSession.date})
                  </span>
                  <span className="text-slate-300">Duración: <strong>{hoveredSession.minutes}&apos;</strong></span>
                  <span className="text-slate-300">RPE: <strong>{hoveredSession.rpe !== null ? `${hoveredSession.rpe}/10` : 'Pendiente'}</strong></span>
                  <span className="text-indigo-300 font-black">Carga: {hoveredSession.load !== null ? `${hoveredSession.load} UA` : 'Pendiente'}</span>
                  <span className="text-[10px] text-slate-400 bg-slate-800 px-2 py-0.5 rounded-full">{hoveredSession.attendanceStatus || 'Asistió'}</span>
                </div>
              ) : (
                <span className="text-slate-400 text-[11px] italic">
                  💡 Pasa el cursor o pulsa sobre cualquier barra para consultar los minutos, RPE y carga sRPE de la sesión.
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * ─────────────────────────────────────────────────────────────────
 * COMPONENTE: EVOLUCIÓN TEMPORAL DE BIENESTAR HOOPER (5 COMPONENTES)
 * ─────────────────────────────────────────────────────────────────
 */
interface HooperEvolutionTimelineProps {
  history: PlayerWellnessRecord[];
  playerName: string;
  onOpenHooperForm?: () => void;
}

function HooperEvolutionTimeline({ history, playerName, onOpenHooperForm }: HooperEvolutionTimelineProps) {
  const [periodFilter, setPeriodFilter] = useState<'7d' | '28d' | 'season'>('28d');
  const [selectedRecord, setSelectedRecord] = useState<PlayerWellnessRecord | null>(null);

  const filteredHistory = useMemo(() => {
    const now = new Date();
    let minDateStr = '';
    if (periodFilter === '7d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      minDateStr = d.toISOString().split('T')[0];
    } else if (periodFilter === '28d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 28);
      minDateStr = d.toISOString().split('T')[0];
    }

    return history.filter(h => !minDateStr || h.date >= minDateStr).sort((a, b) => b.date.localeCompare(a.date));
  }, [history, periodFilter]);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
            Control de Bienestar Diario
          </span>
          <h4 className="text-sm font-black text-slate-900 flex items-center gap-1.5 mt-0.5">
            <HeartPulse size={15} className="text-rose-500" />
            <span>Evolución Temporal Hooper (Escala Normalizada 5-25)</span>
          </h4>
        </div>

        <div className="bg-slate-100 p-0.5 rounded-xl flex items-center text-xs font-bold text-slate-600">
          <button
            onClick={() => setPeriodFilter('7d')}
            className={`px-2.5 py-1 rounded-lg transition-all ${periodFilter === '7d' ? 'bg-white text-indigo-900 shadow-xs' : 'hover:text-slate-900'}`}
          >
            7 días
          </button>
          <button
            onClick={() => setPeriodFilter('28d')}
            className={`px-2.5 py-1 rounded-lg transition-all ${periodFilter === '28d' ? 'bg-white text-indigo-900 shadow-xs' : 'hover:text-slate-900'}`}
          >
            28 días
          </button>
          <button
            onClick={() => setPeriodFilter('season')}
            className={`px-2.5 py-1 rounded-lg transition-all ${periodFilter === 'season' ? 'bg-white text-indigo-900 shadow-xs' : 'hover:text-slate-900'}`}
          >
            Temporada
          </button>
        </div>
      </div>

      {filteredHistory.length === 0 ? (
        <div className="bg-slate-50 rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 space-y-2">
          <HeartPulse size={28} className="mx-auto text-slate-300" />
          <p className="font-bold text-slate-700">Sin registros históricos de bienestar disponibles</p>
          <p className="text-[11px] text-slate-400">
            No se han registrado cuestionarios Hooper para {playerName} en este periodo.
          </p>
          {onOpenHooperForm && (
            <button
              onClick={onOpenHooperForm}
              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 transition-colors shadow-xs"
            >
              <Plus size={14} />
              <span>Registrar bienestar Hooper para este jugador</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
            {filteredHistory.map(rec => (
              <div
                key={rec.id}
                onClick={() => setSelectedRecord(rec)}
                className={`p-3.5 rounded-2xl border transition-all cursor-pointer space-y-2.5 ${
                  selectedRecord?.id === rec.id
                    ? 'border-indigo-600 bg-indigo-50/40 shadow-xs ring-1 ring-indigo-500'
                    : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50/60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
                    <Calendar size={13} className="text-slate-400" />
                    <span>{rec.date}</span>
                  </span>
                  <span className={`text-xs font-black px-2.5 py-0.5 rounded-full ${
                    rec.totalScore >= 20
                      ? 'bg-emerald-100 text-emerald-800'
                      : rec.totalScore >= 15
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}>
                    {rec.totalScore} / 25 pts
                  </span>
                </div>

                {/* 5 mini barras de componentes */}
                <div className="grid grid-cols-5 gap-1.5 text-center text-[10px]">
                  <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                    <span className="text-slate-400 block font-bold">Sueño</span>
                    <span className="font-black text-indigo-700">{rec.sleepQuality}/5</span>
                  </div>
                  <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                    <span className="text-slate-400 block font-bold">Ánimo</span>
                    <span className="font-black text-emerald-700">{rec.mood}/5</span>
                  </div>
                  <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                    <span className="text-slate-400 block font-bold">Fatiga</span>
                    <span className="font-black text-amber-700">{rec.fatigue}/5</span>
                  </div>
                  <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                    <span className="text-slate-400 block font-bold">Dolor</span>
                    <span className="font-black text-amber-700">{rec.soreness}/5</span>
                  </div>
                  <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                    <span className="text-slate-400 block font-bold">Estrés</span>
                    <span className="font-black text-blue-700">{rec.stress}/5</span>
                  </div>
                </div>

                {rec.hasDiscomfort && (
                  <div className="flex items-center gap-1 text-[10px] text-rose-700 bg-rose-50 px-2 py-1 rounded-lg border border-rose-100 font-bold">
                    <span>⚠️ Molestia en: {rec.discomfortZone || 'Zona muscular'}</span>
                    {rec.discomfortIntensity && <span>({rec.discomfortIntensity}/10)</span>}
                  </div>
                )}
              </div>
            ))}
          </div>

          <p className="text-[10px] text-slate-400 text-center">
            Puntuación calculada en escala oficial Sporting Saladar: Sueño + (6-Fatiga) + (6-Dolor) + (6-Estrés) + Ánimo.
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * ─────────────────────────────────────────────────────────────────
 * COMPONENTE: HISTORIAL DE FORMULARIOS POR JUGADOR (HOOPER Y RPE)
 * ─────────────────────────────────────────────────────────────────
 */
interface FormsHistorySectionProps {
  wellnessHistory: PlayerWellnessRecord[];
  trainingHistory: PlayerTrainingHistoryEntry[];
  playerName: string;
  onOpenHooperForm: () => void;
  onOpenRpeForm: () => void;
}

function FormsHistorySection({
  wellnessHistory,
  trainingHistory,
  playerName,
  onOpenHooperForm,
  onOpenRpeForm,
}: FormsHistorySectionProps) {
  const [formSubTab, setFormSubTab] = useState<'hooper' | 'rpe'>('hooper');
  const [selectedRecordDetail, setSelectedRecordDetail] = useState<any | null>(null);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
      {/* Cabecera y Selector de Tipo de Formulario */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
            Auditoría Individual
          </span>
          <h4 className="text-sm font-black text-slate-900 flex items-center gap-1.5 mt-0.5">
            <FileText size={15} className="text-indigo-600" />
            <span>Historial Cronológico de Formularios ({playerName})</span>
          </h4>
        </div>

        <div className="flex items-center gap-2">
          <div className="bg-slate-100 p-0.5 rounded-xl flex items-center text-xs font-bold text-slate-600">
            <button
              onClick={() => { setFormSubTab('hooper'); setSelectedRecordDetail(null); }}
              className={`px-3 py-1.5 rounded-lg transition-all ${formSubTab === 'hooper' ? 'bg-indigo-600 text-white shadow-xs' : 'hover:text-slate-900'}`}
            >
              Cuestionarios Hooper ({wellnessHistory.length})
            </button>
            <button
              onClick={() => { setFormSubTab('rpe'); setSelectedRecordDetail(null); }}
              className={`px-3 py-1.5 rounded-lg transition-all ${formSubTab === 'rpe' ? 'bg-indigo-600 text-white shadow-xs' : 'hover:text-slate-900'}`}
            >
              Registros RPE ({trainingHistory.length})
            </button>
          </div>
        </div>
      </div>

      {/* Sub-pestaña 1: Historial Hooper */}
      {formSubTab === 'hooper' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">
              Registros ordenados cronológicamente
            </span>
            <button
              onClick={onOpenHooperForm}
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-indigo-50 border border-indigo-200 text-indigo-700 rounded-xl text-xs font-bold hover:bg-indigo-100 transition-colors"
            >
              <Plus size={13} />
              <span>Nuevo Hooper</span>
            </button>
          </div>

          {wellnessHistory.length === 0 ? (
            <div className="bg-slate-50 rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 space-y-1">
              <p className="font-bold text-slate-700">Sin registros históricos disponibles</p>
              <p className="text-[11px] text-slate-400">Este futbolista no cuenta con formularios Hooper guardados en base de datos.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 text-[10px] uppercase font-black tracking-wider">
                    <th className="py-2.5 pl-2">Fecha</th>
                    <th className="py-2.5 text-center">Sueño</th>
                    <th className="py-2.5 text-center">Fatiga</th>
                    <th className="py-2.5 text-center">Dolor</th>
                    <th className="py-2.5 text-center">Estrés</th>
                    <th className="py-2.5 text-center">Ánimo</th>
                    <th className="py-2.5 text-center">Score Global</th>
                    <th className="py-2.5 text-center">Molestias</th>
                    <th className="py-2.5 text-right pr-2">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {wellnessHistory.map(rec => (
                    <tr key={rec.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 pl-2 font-extrabold text-slate-800">{rec.date}</td>
                      <td className="py-2.5 text-center font-bold text-indigo-600">{rec.sleepQuality}/5</td>
                      <td className="py-2.5 text-center font-bold text-amber-600">{rec.fatigue}/5</td>
                      <td className="py-2.5 text-center font-bold text-amber-600">{rec.soreness}/5</td>
                      <td className="py-2.5 text-center font-bold text-blue-600">{rec.stress}/5</td>
                      <td className="py-2.5 text-center font-bold text-emerald-600">{rec.mood}/5</td>
                      <td className="py-2.5 text-center">
                        <span className="font-black px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs">
                          {rec.totalScore} / 25
                        </span>
                      </td>
                      <td className="py-2.5 text-center">
                        {rec.hasDiscomfort ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                            ⚠️ {rec.discomfortZone || 'Molestia'}
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[10px]">Sin molestias</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-2 text-right">
                        <button
                          onClick={() => setSelectedRecordDetail(rec)}
                          className="text-xs font-bold text-indigo-600 hover:text-indigo-800 p-1"
                        >
                          Ver 👁️
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Sub-pestaña 2: Historial RPE */}
      {formSubTab === 'rpe' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">
              Sesiones deportivas con esfuerzo percibido auditado
            </span>
            <button
              onClick={onOpenRpeForm}
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-indigo-50 border border-indigo-200 text-indigo-700 rounded-xl text-xs font-bold hover:bg-indigo-100 transition-colors"
            >
              <Plus size={13} />
              <span>Nuevo RPE</span>
            </button>
          </div>

          {trainingHistory.length === 0 ? (
            <div className="bg-slate-50 rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 space-y-1">
              <p className="font-bold text-slate-700">Sin registros históricos disponibles</p>
              <p className="text-[11px] text-slate-400">Este futbolista no cuenta con registros de RPE guardados.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 text-[10px] uppercase font-black tracking-wider">
                    <th className="py-2.5 pl-2">Fecha</th>
                    <th className="py-2.5">Sesión / Evento</th>
                    <th className="py-2.5 text-center">Tipo</th>
                    <th className="py-2.5 text-center">Minutos</th>
                    <th className="py-2.5 text-center">RPE (0-10)</th>
                    <th className="py-2.5 text-center">Carga sRPE</th>
                    <th className="py-2.5 text-center">Asistencia</th>
                    <th className="py-2.5 text-right pr-2">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {trainingHistory.map((tr, idx) => (
                    <tr key={`${tr.eventId}-${idx}`} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 pl-2 font-extrabold text-slate-800">{tr.date}</td>
                      <td className="py-2.5 font-bold text-slate-800">{tr.title}</td>
                      <td className="py-2.5 text-center">
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                          tr.eventType === 'Partido' ? 'bg-purple-100 text-purple-800' : 'bg-blue-100 text-blue-800'
                        }`}>
                          {tr.eventType || 'Entrenamiento'}
                        </span>
                      </td>
                      <td className="py-2.5 text-center font-bold text-slate-700">{tr.minutes}&apos;</td>
                      <td className="py-2.5 text-center">
                        {tr.rpe !== null ? (
                          <span className="font-black text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md">
                            {tr.rpe} / 10
                          </span>
                        ) : (
                          <span className="text-amber-600 font-bold text-[11px]">⏳ Pendiente</span>
                        )}
                      </td>
                      <td className="py-2.5 text-center font-mono font-black text-indigo-700">
                        {tr.load !== null ? `${tr.load} UA` : '-'}
                      </td>
                      <td className="py-2.5 text-center text-slate-600">
                        {tr.attendanceStatus || 'Presente'}
                      </td>
                      <td className="py-2.5 pr-2 text-right">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          tr.load !== null ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {tr.load !== null ? '✓ Registrado' : 'No disponible'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal con Detalle Expandido del Registro */}
      {selectedRecordDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h5 className="font-black text-slate-900 text-sm">Detalle de Cuestionario Hooper</h5>
              <button onClick={() => setSelectedRecordDetail(null)} className="text-slate-400 hover:text-slate-600 font-bold text-sm">✕</button>
            </div>
            <div className="space-y-2 text-xs">
              <p><strong>Fecha:</strong> {selectedRecordDetail.date}</p>
              <p><strong>Puntuación Total:</strong> {selectedRecordDetail.totalScore} / 25 puntos</p>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                <div>Sueño: <strong>{selectedRecordDetail.sleepQuality}/5</strong></div>
                <div>Ánimo: <strong>{selectedRecordDetail.mood}/5</strong></div>
                <div>Fatiga: <strong>{selectedRecordDetail.fatigue}/5</strong></div>
                <div>Dolor: <strong>{selectedRecordDetail.soreness}/5</strong></div>
                <div>Estrés: <strong>{selectedRecordDetail.stress}/5</strong></div>
              </div>
              {selectedRecordDetail.hasDiscomfort && (
                <div className="mt-2 p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-[11px]">
                  <strong>Molestia:</strong> {selectedRecordDetail.discomfortZone || 'No especificada'}
                  {selectedRecordDetail.discomfortNotes && <p className="mt-1 italic">&quot;{selectedRecordDetail.discomfortNotes}&quot;</p>}
                </div>
              )}
            </div>
            <button
              onClick={() => setSelectedRecordDetail(null)}
              className="w-full py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors"
            >
              Cerrar Detalle
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * ─────────────────────────────────────────────────────────────────
 * COMPONENTE: MODAL INTERACTIVO FORMULARIO HOOPER INDIVIDUAL
 * ─────────────────────────────────────────────────────────────────
 */
interface IndividualHooperModalProps {
  player: GlobalPlayerPerformanceCard;
  onClose: () => void;
  onSaveSuccess: (record: PlayerWellnessRecord) => void;
}

function IndividualHooperModal({ player, onClose, onSaveSuccess }: IndividualHooperModalProps) {
  const [sleepQuality, setSleepQuality] = useState<number>(4);
  const [fatigue, setFatigue] = useState<number>(2);
  const [soreness, setSoreness] = useState<number>(2);
  const [stress, setStress] = useState<number>(2);
  const [mood, setMood] = useState<number>(4);

  const [hasDiscomfort, setHasDiscomfort] = useState<boolean>(false);
  const [discomfortZone, setDiscomfortZone] = useState<string>('Isquiotibial');
  const [discomfortIntensity, setDiscomfortIntensity] = useState<number>(4);
  const [discomfortNotes, setDiscomfortNotes] = useState<string>('');

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Cálculo en tiempo real según escala aprobada por Joaquín
  const currentTotalScore = useMemo(() => {
    const normFatigue = 6 - fatigue;
    const normSoreness = 6 - soreness;
    const normStress = 6 - stress;
    return sleepQuality + normFatigue + normSoreness + normStress + mood;
  }, [sleepQuality, fatigue, soreness, stress, mood]);

  const handleValidateHooper = () => {
    setValidationError(null);
    const scales = [sleepQuality, fatigue, soreness, stress, mood];
    if (scales.some((v) => !Number.isFinite(v) || v < 1 || v > 7)) {
      setValidationError('Todos los valores de la escala Hooper deben estar entre 1 y 7.');
      return;
    }
    if (hasDiscomfort && (!discomfortZone.trim() || discomfortIntensity < 1 || discomfortIntensity > 10)) {
      setValidationError('Indica zona de molestia e intensidad válida (1 a 10).');
      return;
    }

    setIsSubmitting(true);
    setTimeout(() => {
      const simulatedRecord: PlayerWellnessRecord = {
        id: `demo-rec-${Date.now()}`,
        date: new Date().toISOString().split('T')[0],
        sleepQuality,
        fatigue,
        soreness,
        stress,
        mood,
        totalScore: currentTotalScore,
        hasDiscomfort,
        discomfortZone: hasDiscomfort ? discomfortZone : null,
        discomfortIntensity: hasDiscomfort ? discomfortIntensity : null,
        discomfortNotes: hasDiscomfort
          ? `[DEMOSTRACIÓN / DATOS FICTICIOS] ${discomfortNotes || 'Molestia simulada'}`
          : null,
      };

      setFeedbackSuccess('ENVÍO SIMULADO — NO GUARDADO (solo en memoria de demostración)');
      setTimeout(() => {
        onSaveSuccess(simulatedRecord);
        setIsSubmitting(false);
      }, 900);
    }, 300);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 sm:space-y-5 my-auto max-h-[90vh] overflow-y-auto">
        {/* Cabecera del Jugador Preseleccionado con Avatar */}
        <div className="flex items-start justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-3">
            <PlayerAvatar player={player} size="lg" showDorsal />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-lg text-slate-900">{player.fullName}</h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                  {player.canonicalPosition}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium">
                {player.teamName} • Formulario Hooper Individual Pre-Sesión
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 font-bold text-base p-1">✕</button>
        </div>

        {/* Guardia Legal Informativa RGPD */}
        <div className="bg-amber-50 border border-amber-200 p-3 rounded-2xl flex items-start gap-2.5 text-xs text-amber-900">
          <ShieldAlert size={16} className="text-amber-600 shrink-0 mt-0.5" />
          <div className="text-[11px] leading-tight">
            <strong>Modo Simulación Técnica (Art. 9 RGPD):</strong> La persistencia en producción permanece suspendida a la espera del consentimiento DPO. Puedes interactuar con la escala y validar el cálculo en memoria.
          </div>
        </div>

        {/* Puntuación en tiempo real */}
        <div className="bg-gradient-to-r from-slate-900 to-indigo-950 text-white p-4 rounded-2xl flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
              Índice Calculado en Tiempo Real
            </span>
            <span className="text-2xl font-black text-indigo-300">
              {currentTotalScore} <span className="text-sm font-normal text-slate-400">/ 25 pts</span>
            </span>
          </div>
          <span className={`text-xs font-bold px-3 py-1 rounded-full ${
            currentTotalScore >= 20 ? 'bg-emerald-500/20 text-emerald-300' : currentTotalScore >= 15 ? 'bg-amber-500/20 text-amber-300' : 'bg-rose-500/20 text-rose-300'
          }`}>
            {currentTotalScore >= 20 ? '🟢 Óptimo' : currentTotalScore >= 15 ? '🟡 Normal' : '🔴 Fatiga Alta'}
          </span>
        </div>

        {/* 5 Preguntas Hooper con botones táctiles grandes */}
        <div className="space-y-4 max-h-72 overflow-y-auto pr-1">
          {/* 1. Sueño */}
          <div className="space-y-1 text-xs">
            <div className="flex justify-between font-bold text-slate-700">
              <span>😴 1. Calidad del Sueño</span>
              <span className="text-indigo-600 font-black">{sleepQuality}/5 (1 Malo → 5 Excelente)</span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map(val => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setSleepQuality(val)}
                  className={`h-10 rounded-xl font-black text-sm transition-all ${
                    sleepQuality === val ? 'bg-indigo-600 text-white shadow-md' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Fatiga */}
          <div className="space-y-1 text-xs">
            <div className="flex justify-between font-bold text-slate-700">
              <span>⚡ 2. Nivel de Fatiga o Cansancio</span>
              <span className="text-amber-600 font-black">{fatigue}/5 (1 Fresco → 5 Agotado)</span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map(val => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setFatigue(val)}
                  className={`h-10 rounded-xl font-black text-sm transition-all ${
                    fatigue === val ? 'bg-amber-500 text-white shadow-md' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Dolor Muscular */}
          <div className="space-y-1 text-xs">
            <div className="flex justify-between font-bold text-slate-700">
              <span>🩹 3. Dolor Muscular / Agujetas</span>
              <span className="text-amber-600 font-black">{soreness}/5 (1 Sin Dolor → 5 Fuerte)</span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map(val => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setSoreness(val)}
                  className={`h-10 rounded-xl font-black text-sm transition-all ${
                    soreness === val ? 'bg-amber-500 text-white shadow-md' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          {/* 4. Estrés */}
          <div className="space-y-1 text-xs">
            <div className="flex justify-between font-bold text-slate-700">
              <span>🧠 4. Nivel de Estrés o Agobio</span>
              <span className="text-blue-600 font-black">{stress}/5 (1 Relajado → 5 Estresado)</span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map(val => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setStress(val)}
                  className={`h-10 rounded-xl font-black text-sm transition-all ${
                    stress === val ? 'bg-blue-600 text-white shadow-md' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          {/* 5. Ánimo */}
          <div className="space-y-1 text-xs">
            <div className="flex justify-between font-bold text-slate-700">
              <span>😊 5. Estado de Ánimo / Motivación</span>
              <span className="text-emerald-600 font-black">{mood}/5 (1 Bajo → 5 Excelente)</span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map(val => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setMood(val)}
                  className={`h-10 rounded-xl font-black text-sm transition-all ${
                    mood === val ? 'bg-emerald-600 text-white shadow-md' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          {/* Pregunta de Molestias */}
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
              <input
                type="checkbox"
                checked={hasDiscomfort}
                onChange={(e) => setHasDiscomfort(e.target.checked)}
                className="w-4 h-4 rounded text-rose-600"
              />
              <span>¿Tienes alguna molestia o dolor físico hoy?</span>
            </label>

            {hasDiscomfort && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-2 text-xs">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">Zona Anatómica</label>
                  <select
                    value={discomfortZone}
                    onChange={(e) => setDiscomfortZone(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg p-1.5 text-xs font-bold text-slate-800 outline-none"
                  >
                    <option value="Isquiotibial">Isquiotibial</option>
                    <option value="Cuádriceps">Cuádriceps</option>
                    <option value="Aductor / Ingle">Aductor / Ingle</option>
                    <option value="Gemelo / Sóleo">Gemelo / Sóleo</option>
                    <option value="Tobillo / Aquiles">Tobillo / Aquiles</option>
                    <option value="Rodilla">Rodilla</option>
                    <option value="Espalda / Lumbar">Espalda / Lumbar</option>
                    <option value="Cadera">Cadera</option>
                    <option value="Hombro / Brazo">Hombro / Brazo</option>
                  </select>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] font-bold text-slate-700">
                    <span>Intensidad del dolor</span>
                    <span className="text-rose-600 font-black">{discomfortIntensity} / 10</span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="10"
                    value={discomfortIntensity}
                    onChange={(e) => setDiscomfortIntensity(Number(e.target.value))}
                    className="w-full accent-rose-600"
                  />
                </div>

                <input
                  type="text"
                  placeholder="Notas adicionales (sensaciones, zona exacta...)"
                  value={discomfortNotes}
                  onChange={(e) => setDiscomfortNotes(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-lg p-1.5 text-xs text-slate-800 outline-none"
                />
              </div>
            )}
          </div>
        </div>

        {validationError && (
          <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-bold">
            {validationError}
          </div>
        )}

        {feedbackSuccess ? (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-center text-xs text-emerald-800 font-bold animate-pulse">
            {feedbackSuccess}
          </div>
        ) : (
          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-bold transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleValidateHooper}
              className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl text-xs font-black transition-colors shadow-md shadow-indigo-100"
            >
              {isSubmitting ? 'Validando...' : 'Validar Hooper Individual'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * ─────────────────────────────────────────────────────────────────
 * COMPONENTE: MODAL INTERACTIVO FORMULARIO RPE INDIVIDUAL
 * ─────────────────────────────────────────────────────────────────
 */
interface IndividualRpeModalProps {
  player: GlobalPlayerPerformanceCard;
  rpeRoleMode?: 'player' | 'coach';
  onClose: () => void;
  onSaveSuccess: (entry: PlayerTrainingHistoryEntry) => void;
}

function IndividualRpeModal({ player, rpeRoleMode = 'player', onClose, onSaveSuccess }: IndividualRpeModalProps) {
  const [minutes, setMinutes] = useState<number>(90);
  const [rpe, setRpe] = useState<number>(6);
  const [sessionTitle, setSessionTitle] = useState<string>(
    rpeRoleMode === 'coach'
      ? '[DEMOSTRACIÓN] Sesión Extra (Sin RPE del Jugador)'
      : 'Entrenamiento de Campo'
  );
  const [eventType, setEventType] = useState<'Entrenamiento' | 'Partido'>('Entrenamiento');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Carga estimada en tiempo real
  const calculatedLoad = useMemo(() => minutes * rpe, [minutes, rpe]);

  const rpeDescriptions: Record<number, string> = {
    0: 'Reposo total / Sin esfuerzo',
    1: 'Muy, muy suave (paseo, recuperación pasiva)',
    2: 'Fácil (ritmo aeróbico regenerativo)',
    3: 'Moderado (calentamiento, rondos suaves)',
    4: 'Algo duro (posesión con ritmo activo)',
    5: 'Duro (partido reducido con transiciones)',
    6: 'Duro + (juego de posición de alta intensidad)',
    7: 'Muy duro (partido de competición intenso)',
    8: 'Muy duro + (máxima intensidad competitiva)',
    9: 'Casi máximo (esfuerzo anaeróbico extremo)',
    10: 'Máximo absoluto / Extenuante (agotamiento total)',
  };

  const handleValidateRpe = () => {
    setValidationError(null);
    const cleanTitle = sessionTitle.trim();
    if (cleanTitle.length < 3) {
      setValidationError('El título de la sesión es obligatorio (mínimo 3 caracteres).');
      return;
    }
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 240) {
      setValidationError('Los minutos de sesión deben estar entre 1 y 240.');
      return;
    }
    if (!Number.isFinite(rpe) || rpe < 0 || rpe > 10) {
      setValidationError('El valor RPE debe estar entre 0 y 10.');
      return;
    }

    const todayStr = new Date().toISOString().split('T')[0];
    if (rpeRoleMode === 'coach') {
      const existingPlayerEntry = player.trainingHistory.find(
        (t) =>
          t.rpeSource === 'player' &&
          t.rpe !== null &&
          t.title.trim().toLowerCase() === cleanTitle.toLowerCase()
      );
      if (existingPlayerEntry) {
        setValidationError(
          'Bloqueado: el jugador ya registró su propio RPE para esa sesión. El RPE del entrenador nunca sustituye al del jugador.'
        );
        return;
      }
    }

    setIsSubmitting(true);
    setTimeout(() => {
      const nowIso = new Date().toISOString();
      const simulatedEntry: PlayerTrainingHistoryEntry = {
        eventId: `demo-ev-${Date.now()}`,
        date: todayStr,
        title: `[DEMOSTRACIÓN] ${cleanTitle.replace(/^\[DEMOSTRACIÓN\]\s*/i, '')}`,
        eventType,
        rpe,
        minutes,
        load: calculatedLoad,
        attendanceStatus: 'Presente',
        rpeSource: rpeRoleMode === 'coach' ? 'coach_fallback' : 'player',
        rpeRecordedBy:
          rpeRoleMode === 'coach'
            ? 'Entrenador Principal (DEMOSTRACIÓN / DATOS FICTICIOS)'
            : `${player.fullName} (DEMOSTRACIÓN / DATOS FICTICIOS)`,
        rpeRecordedAt: nowIso,
        isDemo: true,
      };

      setFeedbackSuccess('ENVÍO SIMULADO — NO GUARDADO (solo en memoria de demostración)');
      setTimeout(() => {
        onSaveSuccess(simulatedEntry);
        setIsSubmitting(false);
      }, 900);
    }, 300);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 sm:space-y-5 my-auto max-h-[90vh] overflow-y-auto">
        {/* Cabecera del Jugador Preseleccionado con Avatar */}
        <div className="flex items-start justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-3">
            <PlayerAvatar player={player} size="lg" showDorsal />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-lg text-slate-900">{player.fullName}</h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                  {player.canonicalPosition}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium">
                {player.teamName} •{' '}
                {rpeRoleMode === 'coach'
                  ? 'Formulario RPE del Entrenador (Fallback Simulado)'
                  : 'Formulario RPE del Jugador (Post-Sesión Simulado)'}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 font-bold text-base p-1">✕</button>
        </div>

        {/* Guardia Legal Informativa RGPD */}
        <div className="bg-amber-50 border border-amber-200 p-3 rounded-2xl flex items-start gap-2.5 text-xs text-amber-900">
          <ShieldAlert size={16} className="text-amber-600 shrink-0 mt-0.5" />
          <div className="text-[11px] leading-tight">
            {rpeRoleMode === 'coach' ? (
              <>
                <strong>RPE del Entrenador (Simulación):</strong> Solo aplicable en sesiones sin RPE previo del jugador. Nunca sustituye ni sobrescribe la respuesta del jugador. Sin envío a Supabase.
              </>
            ) : (
              <>
                <strong>Modo Simulación Técnica (Art. 9 RGPD):</strong> Persistencia real en suspensión cautelar legal por el DPO. Se valida el cálculo y la experiencia de usuario sin guardar en Supabase.
              </>
            )}
          </div>
        </div>

        {/* Carga Calculada en Tiempo Real */}
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 text-white p-4 rounded-2xl flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
              Carga de Sesión Calculada (sRPE)
            </span>
            <span className="text-3xl font-black text-indigo-300">
              {calculatedLoad} <span className="text-sm font-normal text-slate-400">UA</span>
            </span>
          </div>
          <div className="text-right text-xs">
            <span className="text-slate-400 block">{minutes} min × {rpe} RPE</span>
            <span className="text-indigo-400 font-bold">Foster Borg CR-10</span>
          </div>
        </div>

        <div className="space-y-4 max-h-80 overflow-y-auto pr-1">
          {/* Tipo de Evento */}
          <div className="space-y-1 text-xs">
            <label className="text-[10px] font-black uppercase text-slate-400 block">Tipo de Sesión</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => { setEventType('Entrenamiento'); setSessionTitle('Entrenamiento de Campo'); }}
                className={`py-2 rounded-xl font-bold transition-all ${eventType === 'Entrenamiento' ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-700'}`}
              >
                ⚽ Entrenamiento
              </button>
              <button
                type="button"
                onClick={() => { setEventType('Partido'); setSessionTitle('Partido de Liga FFCV'); }}
                className={`py-2 rounded-xl font-bold transition-all ${eventType === 'Partido' ? 'bg-purple-600 text-white shadow-xs' : 'bg-slate-100 text-slate-700'}`}
              >
                🏆 Partido Oficial
              </button>
            </div>
          </div>

          {/* Minutos Realizados */}
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between font-bold text-slate-700">
              <span>Minutos Efectivos en Sesión</span>
              <span className="font-mono text-indigo-700 font-black">{minutes} minutos</span>
            </div>
            <input
              type="range"
              min="15"
              max="135"
              step="5"
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
            <div className="flex items-center gap-1.5 pt-1">
              {[45, 60, 75, 90, 105].map(m => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMinutes(m)}
                  className={`flex-1 py-1 rounded-lg text-[10px] font-black border transition-all ${minutes === m ? 'bg-indigo-50 border-indigo-300 text-indigo-800' : 'bg-slate-50 border-slate-200 text-slate-600'}`}
                >
                  {m}&apos;
                </button>
              ))}
            </div>
          </div>

          {/* Selector de RPE (0 a 10) */}
          <div className="space-y-2 text-xs">
            <div className="flex justify-between font-bold text-slate-700">
              <span>Escala de Esfuerzo Percibido (RPE)</span>
              <span className="font-mono text-indigo-600 font-black text-sm">{rpe} / 10</span>
            </div>

            <div className="grid grid-cols-6 sm:grid-cols-11 gap-1">
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(val => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setRpe(val)}
                  className={`h-11 rounded-xl font-black text-xs sm:text-sm flex flex-col items-center justify-center transition-all ${
                    rpe === val
                      ? val <= 3 ? 'bg-emerald-600 text-white shadow-md' : val <= 6 ? 'bg-blue-600 text-white shadow-md' : val <= 8 ? 'bg-amber-500 text-white shadow-md' : 'bg-rose-600 text-white shadow-md'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                  }`}
                >
                  <span>{val}</span>
                </button>
              ))}
            </div>

            <p className="text-[11px] font-medium text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
              💬 <strong>Nivel {rpe}:</strong> {rpeDescriptions[rpe]}
            </p>
          </div>
        </div>

        {validationError && (
          <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-bold">
            {validationError}
          </div>
        )}

        {feedbackSuccess ? (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-center text-xs text-emerald-800 font-bold animate-pulse">
            {feedbackSuccess}
          </div>
        ) : (
          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-bold transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleValidateRpe}
              className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl text-xs font-black transition-colors shadow-md shadow-indigo-100"
            >
              {isSubmitting ? 'Registrando...' : 'Validar Registro RPE'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function GlobalPerformanceClient({ initialData }: Props) {
  const [data, setData] = useState<GlobalPerformanceOverviewResult>(initialData);
  const [activeTab, setActiveTab] = useState<MainTab>('resumen');
  const [selectedTeamId, setSelectedTeamId] = useState<string>('all');
  const [selectedPosition, setSelectedPosition] = useState<string>('all');
  const [selectedDate, setSelectedDate] = useState<string>(initialData.referenceDate);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isPending, startTransition] = useTransition();

  // Estado para el Comparador de Jugadores (hasta 4 jugadores)
  const [comparisonPlayerIds, setComparisonPlayerIds] = useState<string[]>([]);

  // Estado para pruebas de recordatorios en local
  const [testDispatchEventId, setTestDispatchEventId] = useState<string | null>(null);
  const [testDispatchType, setTestDispatchType] = useState<'WELLNESS_REMINDER' | 'SESSION_FEEDBACK_REMINDER'>('WELLNESS_REMINDER');
  const [testResult, setTestResult] = useState<any | null>(null);
  const [isTestingReminders, setIsTestingReminders] = useState<boolean>(false);

  // Estado para toggle de activación de equipos
  const [isTogglingTeam, setIsTogglingTeam] = useState<string | null>(null);
  const [toggleTeamError, setToggleTeamError] = useState<string | null>(null);

  // Jugador seleccionado para ver ficha individual completa
  const [selectedPlayerDetail, setSelectedPlayerDetail] = useState<GlobalPlayerPerformanceCard | null>(null);
  const [playerModalTab, setPlayerModalTab] = useState<PlayerModalTab>('resumen');

  // Filtro rápido de disponibilidad en la vista de equipo (con Alertas, Pendientes y Completados)
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'alertas' | 'pendientes' | 'completados' | 'apto' | 'seguimiento' | 'precaucion' | 'no_disponible' | 'discomfort'>('all');

  // Estado hover para el gráfico de carga del equipo
  const [hoveredTeamSession, setHoveredTeamSession] = useState<{
    date: string;
    totalLoad: number;
    avgRpe: number;
    sessionCount: number;
    isMatch: boolean;
    title: string;
  } | null>(null);

  // Estados para modales individuales directos (Hooper y RPE)
  const [activeHooperModalPlayer, setActiveHooperModalPlayer] = useState<GlobalPlayerPerformanceCard | null>(null);
  const [activeRpeModalPlayer, setActiveRpeModalPlayer] = useState<GlobalPlayerPerformanceCard | null>(null);
  const [activeRpeRoleMode, setActiveRpeRoleMode] = useState<'player' | 'coach'>('player');
  const [demoTeamFilter, setDemoTeamFilter] = useState<string>('all');

  // Estado para modal rápido de acción desde tabla (Test Wellness / Carga RPE / Ver Ficha)
  const [quickActionPlayer, setQuickActionPlayer] = useState<GlobalPlayerPerformanceCard | null>(null);

  // Estado para notificación flotante (Toast)
  const [hubToast, setHubToast] = useState<{ title: string; msg: string; type: 'success' | 'info' } | null>(null);

  // Estado para umbrales ACWR dinámicos y auditados (Ratio sin unidades)
  const [acwrThresholds, setAcwrThresholds] = useState<AcwrThresholdConfig>(DEFAULT_ACWR_THRESHOLDS);
  const [acwrAuditHistory, setAcwrAuditHistory] = useState<AcwrAuditEntry[]>([]);
  const [thresholdInputValues, setThresholdInputValues] = useState<AcwrThresholdConfig>(DEFAULT_ACWR_THRESHOLDS);
  const [thresholdReason, setThresholdReason] = useState<string>('');
  const [thresholdSaveFeedback, setThresholdSaveFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [isSavingThresholds, setIsSavingThresholds] = useState<boolean>(false);

  // Estado para referencias de carga por sesión (UA = minutos × RPE) y su auditoría independiente
  const [sessionLoadConfig, setSessionLoadConfig] = useState<SessionLoadConfig>(
    initialData.sessionLoadConfig || DEFAULT_SESSION_LOAD_CONFIG
  );
  const [sessionLoadAuditHistory, setSessionLoadAuditHistory] = useState<SessionLoadAuditEntry[]>([]);
  const [sessionLoadInputValues, setSessionLoadInputValues] = useState<SessionLoadConfig>(
    initialData.sessionLoadConfig || DEFAULT_SESSION_LOAD_CONFIG
  );
  const [sessionLoadReason, setSessionLoadReason] = useState<string>('');
  const [sessionLoadSaveFeedback, setSessionLoadSaveFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [isSavingSessionLoad, setIsSavingSessionLoad] = useState<boolean>(false);

  // Estado para desplegables de navegación en escritorio (sin scroll horizontal)
  const [openDesktopNavDropdown, setOpenDesktopNavDropdown] = useState<'advanced' | 'config' | null>(null);
  const desktopNavDropdownRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (desktopNavDropdownRef.current && !desktopNavDropdownRef.current.contains(event.target as Node)) {
        setOpenDesktopNavDropdown(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Carga inicial reactiva de la configuración activa de umbrales ACWR
  React.useEffect(() => {
    let isMounted = true;
    getAcwrConfigAction().then(res => {
      if (isMounted && res.success && res.config) {
        setAcwrThresholds(res.config);
        setThresholdInputValues(res.config);
        setAcwrAuditHistory(res.auditHistory || []);
      }
    });
    return () => { isMounted = false; };
  }, []);

  // Carga reactiva de referencias de carga por sesión (UA)
  React.useEffect(() => {
    let isMounted = true;
    const targetTeam = selectedTeamId !== 'all' && selectedTeamId !== 'demo-senior' && selectedTeamId !== DEMO_TEAM_ID ? selectedTeamId : undefined;
    getSessionLoadConfigAction(targetTeam).then(res => {
      if (isMounted && res.success && res.config) {
        setSessionLoadConfig(res.config);
        setSessionLoadInputValues(res.config);
        setSessionLoadAuditHistory(res.auditHistory || []);
      }
    });
    return () => { isMounted = false; };
  }, [selectedTeamId]);

  // Flag de Modo Demostración (Senior sintético o Plantilla Real 26/27 con datos ficticios)
  const isRealDemoMode = selectedTeamId === DEMO_REAL_CLUB_MODE_ID;
  const isDemoMode = selectedTeamId === 'demo-senior' || selectedTeamId === DEMO_TEAM_ID || isRealDemoMode;

  // Estado del periodo para los informes del preparador físico
  const [reportPeriod, setReportPeriod] = useState<'semanal' | 'mensual'>('semanal');

  // Estado para corrección de minutos de entrenamiento por el entrenador
  const [editingMinutesSession, setEditingMinutesSession] = useState<{
    eventId: string;
    playerId: string;
    playerName: string;
    currentMinutes: number;
    eventTitle: string;
  } | null>(null);
  const [minutesInputValue, setMinutesInputValue] = useState<number>(90);
  const [minutesNotesValue, setMinutesNotesValue] = useState<string>('');
  const [isSavingMinutes, setIsSavingMinutes] = useState<boolean>(false);
  const [minutesFeedbackMsg, setMinutesFeedbackMsg] = useState<string | null>(null);

  const handleSavePlayerMinutes = async () => {
    if (!editingMinutesSession) return;
    setIsSavingMinutes(true);
    setMinutesFeedbackMsg(null);
    try {
      const res = await updatePlayerSessionMinutesAction({
        eventId: editingMinutesSession.eventId,
        playerId: editingMinutesSession.playerId,
        minutes: minutesInputValue,
        notes: minutesNotesValue,
      });
      if (res.success) {
        setMinutesFeedbackMsg(res.message);
        const refreshed = await getGlobalPerformanceOverviewAction({
          teamId: selectedTeamId,
          positionFilter: selectedPosition,
          date: selectedDate,
        });
        if (refreshed.success) {
          setData(refreshed);
        }
        setTimeout(() => {
          setEditingMinutesSession(null);
          setMinutesFeedbackMsg(null);
        }, 1200);
      } else {
        setMinutesFeedbackMsg(res.message || 'Error al guardar minutos');
      }
    } catch (e: any) {
      setMinutesFeedbackMsg(e?.message || 'Error de conexión');
    } finally {
      setIsSavingMinutes(false);
    }
  };

  // Handlers para validación simulada reactiva en memoria (Art. 9 RGPD)
  const handleHooperSimulatedSave = (record: PlayerWellnessRecord) => {
    if (!activeHooperModalPlayer) return;
    const playerId = activeHooperModalPlayer.id;

    setData(prevData => {
      const updatedPlayers = prevData.players.map(pl => {
        if (pl.id !== playerId) return pl;
        const updatedWellness = [record, ...pl.wellnessHistory];
        return {
          ...pl,
          hooperScore: record.totalScore,
          wellnessDate: record.date,
          wellnessHistory: updatedWellness,
          hasDiscomfort: record.hasDiscomfort,
          discomfortZone: record.discomfortZone,
        };
      });

      return {
        ...prevData,
        players: updatedPlayers,
      };
    });

    setSelectedPlayerDetail(prevDetail => {
      if (!prevDetail || prevDetail.id !== playerId) return prevDetail;
      return {
        ...prevDetail,
        hooperScore: record.totalScore,
        wellnessDate: record.date,
        wellnessHistory: [record, ...prevDetail.wellnessHistory],
        hasDiscomfort: record.hasDiscomfort,
        discomfortZone: record.discomfortZone,
      };
    });

    setActiveHooperModalPlayer(null);
  };

  const handleRpeSimulatedSave = (entry: PlayerTrainingHistoryEntry) => {
    if (!activeRpeModalPlayer) return;
    const playerId = activeRpeModalPlayer.id;

    setData(prevData => {
      const updatedPlayers = prevData.players.map(pl => {
        if (pl.id !== playerId) return pl;
        const updatedTrainings = [entry, ...pl.trainingHistory];
        const validLoads = updatedTrainings.filter(t => t.load !== null && t.load !== undefined).map(t => t.load as number);
        const acuteLoad = validLoads.slice(0, 7).reduce((acc, l) => acc + l, 0);
        return {
          ...pl,
          latestRpe: entry.rpe,
          acuteLoad,
          trainingHistory: updatedTrainings,
        };
      });

      return {
        ...prevData,
        players: updatedPlayers,
      };
    });

    setSelectedPlayerDetail(prevDetail => {
      if (!prevDetail || prevDetail.id !== playerId) return prevDetail;
      const updatedTrainings = [entry, ...prevDetail.trainingHistory];
      const validLoads = updatedTrainings.filter(t => t.load !== null && t.load !== undefined).map(t => t.load as number);
      const acuteLoad = validLoads.slice(0, 7).reduce((acc, l) => acc + l, 0);
      return {
        ...prevDetail,
        latestRpe: entry.rpe,
        acuteLoad,
        trainingHistory: updatedTrainings,
      };
    });

    setActiveRpeModalPlayer(null);
  };

  // Manejador para guardar y auditar la nueva configuración de umbrales ACWR
  const handleSaveThresholds = async () => {
    const val = validateAcwrThresholds(thresholdInputValues);
    if (!val.valid) {
      setThresholdSaveFeedback({ type: 'error', msg: val.error || 'Configuración de umbrales inválida' });
      return;
    }

    setIsSavingThresholds(true);
    setThresholdSaveFeedback(null);

    try {
      if (isDemoMode) {
        // En modo demostración: actualización reactiva en memoria sin persistir en BD real
        setAcwrThresholds(thresholdInputValues);
        const demoData = getDemoSeniorPerformanceData(selectedDate, thresholdInputValues, sessionLoadConfig);
        setData(demoData);
        setThresholdSaveFeedback({
          type: 'success',
          msg: 'Umbrales aplicados temporalmente al Modo Demostración Senior. Las alertas y clasificaciones de los 19 futbolistas se han reevaluado.',
        });
      } else {
        const res = await saveAcwrConfigAction(thresholdInputValues, thresholdReason);
        if (res.success && res.config) {
          setAcwrThresholds(res.config);
          setAcwrAuditHistory(res.auditHistory || []);
          setThresholdSaveFeedback({
            type: 'success',
            msg: res.message || 'Umbrales ACWR guardados y auditados correctamente.',
          });
          setThresholdReason('');
          await refreshOverview();
        } else {
          setThresholdSaveFeedback({ type: 'error', msg: res.error || 'Error al persistir umbrales.' });
        }
      }
    } catch (e: any) {
      setThresholdSaveFeedback({ type: 'error', msg: e?.message || 'Error de conexión.' });
    } finally {
      setIsSavingThresholds(false);
    }
  };

  const handleResetThresholds = () => {
    setThresholdInputValues(DEFAULT_ACWR_THRESHOLDS);
    setThresholdSaveFeedback(null);
  };

  // Manejadores para referencias de carga por sesión (UA)
  const handleSaveSessionLoadConfig = async () => {
    const val = validateSessionLoadConfig(sessionLoadInputValues);
    if (!val.isValid) {
      setSessionLoadSaveFeedback({ type: 'error', msg: val.error || 'Configuración de referencias UA inválida.' });
      return;
    }

    setIsSavingSessionLoad(true);
    setSessionLoadSaveFeedback(null);

    try {
      if (isDemoMode) {
        // En modo demo: actualización reactiva en memoria sin persistir en BD real
        setSessionLoadConfig(sessionLoadInputValues);
        setSessionLoadAuditHistory(prev => [
          {
            id: `audit-demo-${Date.now()}`,
            timestamp: new Date().toISOString(),
            modifiedBy: 'demo-preparador-fisico',
            modifiedByName: 'Preparador Físico (Modo Demo)',
            modifiedByRole: 'Preparador Físico',
            previousValues: sessionLoadConfig,
            newValues: sessionLoadInputValues,
            reason: sessionLoadReason || 'Ajuste de referencias UA en Modo Demostración',
          },
          ...prev,
        ]);
        const demoData = getDemoSeniorPerformanceData(selectedDate, acwrThresholds, sessionLoadInputValues);
        setData(demoData);
        setSessionLoadSaveFeedback({
          type: 'success',
          msg: 'Referencias de carga (UA) aplicadas temporalmente al Modo Demostración Senior.',
        });
        setHubToast({
          title: 'Referencias UA Actualizadas',
          msg: 'Líneas guía y clasificación visual de carga por sesión recalculadas.',
          type: 'success',
        });
      } else {
        const targetTeam = selectedTeamId !== 'all' ? selectedTeamId : undefined;
        const res = await saveSessionLoadConfigAction(sessionLoadInputValues, sessionLoadReason, targetTeam);
        if (res.success && res.config) {
          setSessionLoadConfig(res.config);
          setSessionLoadAuditHistory(res.auditHistory || []);
          setSessionLoadSaveFeedback({
            type: 'success',
            msg: res.message || 'Referencias de carga por sesión (UA) guardadas y auditadas correctamente.',
          });
          setSessionLoadReason('');
          setHubToast({
            title: 'Configuración Guardada',
            msg: 'Referencias de carga UA guardadas y auditadas correctamente.',
            type: 'success',
          });
          await refreshOverview();
        } else {
          setSessionLoadSaveFeedback({ type: 'error', msg: res.error || 'Error al persistir referencias de carga.' });
        }
      }
    } catch (e: any) {
      setSessionLoadSaveFeedback({ type: 'error', msg: e?.message || 'Error de conexión.' });
    } finally {
      setIsSavingSessionLoad(false);
    }
  };

  const handleResetSessionLoadConfig = () => {
    setSessionLoadInputValues(DEFAULT_SESSION_LOAD_CONFIG);
    setSessionLoadSaveFeedback(null);
  };

  // Recarga reactiva de datos al cambiar filtros
  const handleFilterChange = (newTeamId: string, newPos: string, newDate: string, newDemoTeamFilter?: string) => {
    setSelectedTeamId(newTeamId);
    setSelectedPosition(newPos);
    setSelectedDate(newDate);
    const effectiveDemoTeam = newTeamId === DEMO_REAL_CLUB_MODE_ID ? (newDemoTeamFilter ?? demoTeamFilter) : 'all';
    if (newTeamId !== DEMO_REAL_CLUB_MODE_ID) {
      setDemoTeamFilter('all');
    } else if (newDemoTeamFilter !== undefined) {
      setDemoTeamFilter(newDemoTeamFilter);
    }

    if (newTeamId === 'demo-senior' || newTeamId === DEMO_TEAM_ID) {
      // Cargar datos de demostración del Senior de forma síncrona/instantánea
      const demoData = getDemoSeniorPerformanceData(newDate, acwrThresholds, sessionLoadConfig);
      setData(demoData);
      if (selectedPlayerDetail) {
        const found = demoData.players.find(p => p.id === selectedPlayerDetail.id);
        setSelectedPlayerDetail(found || null);
      }
      return;
    }

    startTransition(async () => {
      const res = await getGlobalPerformanceOverviewAction({
        teamId: newTeamId === DEMO_REAL_CLUB_MODE_ID ? 'all' : newTeamId,
        positionFilter: newPos,
        date: newDate,
      });
      if (res.success) {
        const finalData =
          newTeamId === DEMO_REAL_CLUB_MODE_ID
            ? buildDemoRealPlayersOverview(res, {
                referenceDate: newDate,
                teamId: effectiveDemoTeam,
                positionFilter: newPos,
              })
            : res;
        setData(finalData);
        if (selectedPlayerDetail) {
          const found = finalData.players.find(p => p.id === selectedPlayerDetail.id);
          setSelectedPlayerDetail(found || null);
        }
      }
    });
  };

  // Recarga reactiva general para actualizaciones desde pestañas
  const refreshOverview = async () => {
    if (selectedTeamId === 'demo-senior' || selectedTeamId === DEMO_TEAM_ID) {
      const demoData = getDemoSeniorPerformanceData(selectedDate, acwrThresholds, sessionLoadConfig);
      setData(demoData);
      if (selectedPlayerDetail) {
        const found = demoData.players.find(p => p.id === selectedPlayerDetail.id);
        if (found) setSelectedPlayerDetail(found);
      }
      return;
    }

    startTransition(async () => {
      const res = await getGlobalPerformanceOverviewAction({
        teamId: selectedTeamId,
        positionFilter: selectedPosition,
        date: selectedDate,
      });
      if (res.success) {
        setData(res);
        if (selectedPlayerDetail) {
          const updatedPlayer = res.players.find(p => p.id === selectedPlayerDetail.id);
          if (updatedPlayer) setSelectedPlayerDetail(updatedPlayer);
        }
      }
    });
  };

  // Toggle de activación/desactivación de equipo por el preparador físico
  const handleToggleTeam = async (teamId: string, currentEnabled: boolean) => {
    setIsTogglingTeam(teamId);
    setToggleTeamError(null);
    try {
      const nextEnabled = !currentEnabled;
      const res = await toggleTeamTrackingAction(teamId, nextEnabled);
      if (res.success && res.enabledTeamIds) {
        setData(prev => ({
          ...prev,
          enabledTeamIds: res.enabledTeamIds!,
          allTeams: prev.allTeams.map(t =>
            t.id === teamId ? { ...t, isEnabledForTracking: nextEnabled } : t
          ),
        }));
        // Recargar los datos globales para que la exclusión/inclusión afecte de inmediato a jugadores e informes
        await refreshOverview();
      } else {
        setToggleTeamError(res.error || 'No se pudo actualizar el estado del equipo');
      }
    } catch (err: any) {
      setToggleTeamError(err?.message || 'Error de conexión');
    } finally {
      setIsTogglingTeam(null);
    }
  };

  // Disparo simulado en modo de pruebas local para verificar recordatorios
  const handleRunTestReminders = async (eventId: string, reminderType: 'WELLNESS_REMINDER' | 'SESSION_FEEDBACK_REMINDER') => {
    setIsTestingReminders(true);
    setTestResult(null);
    try {
      const res = await dispatchPerformanceRemindersTestModeAction({ eventId, reminderType });
      setTestResult(res);
    } finally {
      setIsTestingReminders(false);
    }
  };

  // Manejador del comparador de jugadores
  const togglePlayerInComparison = (player: GlobalPlayerPerformanceCard) => {
    setComparisonPlayerIds(prev => {
      if (prev.includes(player.id)) {
        return prev.filter(id => id !== player.id);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), player.id]; // Mantener máx 4
      }
      return [...prev, player.id];
    });
  };

  // Filtrado de jugadores por búsqueda y filtro de disponibilidad (incluyendo Alertas, Pendientes y Completados)
  const filteredPlayers = useMemo(() => {
    return data.players.filter(p => {
      if (availabilityFilter === 'alertas') {
        const hasHighAcwr = p.acwr !== null && p.acwr >= acwrThresholds.warningThreshold;
        const isAlertStatus = p.availabilityStatus === 'precaucion' || p.availabilityStatus === 'no_disponible' || p.availabilityStatus === 'seguimiento';
        if (!hasHighAcwr && !isAlertStatus && !p.hasDiscomfort) return false;
      }
      if (availabilityFilter === 'pendientes') {
        const isPending = !p.hasCompletedWellnessToday || !p.hasCompletedRpeToday || p.pendingRpeCount > 0;
        if (!isPending) return false;
      }
      if (availabilityFilter === 'completados') {
        const isCompleted = p.hasCompletedWellnessToday && p.hasCompletedRpeToday && p.pendingRpeCount === 0;
        if (!isCompleted) return false;
      }
      if (availabilityFilter === 'apto' && p.availabilityStatus !== 'apto') return false;
      if (availabilityFilter === 'seguimiento' && p.availabilityStatus !== 'seguimiento') return false;
      if (availabilityFilter === 'precaucion' && p.availabilityStatus !== 'precaucion') return false;
      if (availabilityFilter === 'no_disponible' && p.availabilityStatus !== 'no_disponible') return false;
      if (availabilityFilter === 'discomfort' && !p.hasDiscomfort) return false;

      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.teamName.toLowerCase().includes(q) ||
        p.canonicalPosition.toLowerCase().includes(q) ||
        (p.dorsal && String(p.dorsal).includes(q))
      );
    });
  }, [data.players, searchQuery, availabilityFilter, acwrThresholds]);

  // Contadores para filtros rápidos de control operativo
  const alertasCount = useMemo(() => {
    return data.players.filter(p => {
      const hasHighAcwr = p.acwr !== null && p.acwr >= acwrThresholds.warningThreshold;
      const isAlertStatus = p.availabilityStatus === 'precaucion' || p.availabilityStatus === 'no_disponible' || p.availabilityStatus === 'seguimiento';
      return hasHighAcwr || isAlertStatus || p.hasDiscomfort;
    }).length;
  }, [data.players, acwrThresholds]);

  const pendientesCount = useMemo(() => {
    return data.players.filter(p => !p.hasCompletedWellnessToday || !p.hasCompletedRpeToday || p.pendingRpeCount > 0).length;
  }, [data.players]);

  const completadosCount = useMemo(() => {
    return data.players.filter(p => p.hasCompletedWellnessToday && p.hasCompletedRpeToday && p.pendingRpeCount === 0).length;
  }, [data.players]);

  // Cálculo de alertas clínicas activas (Hooper < 14 o EVA >= 5 o DOMS >= 4 o No Disponible)
  const activeAlertsList = useMemo(() => {
    return data.players.filter(p => {
      const hooper = p.hooperScore ?? 0;
      const isHooperAlert = hooper > 0 && hooper < 14;
      const isHighDoms = (p.soreness ?? 0) >= 4;
      const isHighInjury = p.hasDiscomfort;
      const isNotApto = p.availabilityStatus !== 'apto';
      return isHooperAlert || isHighDoms || isHighInjury || isNotApto;
    }).map(p => {
      const motivos: string[] = [];
      if (p.hooperScore !== null && p.hooperScore < 14 && p.hooperScore > 0) {
        motivos.push(`Hooper bajo (${p.hooperScore}/25)`);
      }
      if ((p.soreness ?? 0) >= 4) {
        motivos.push(`DOMS elevado (${p.soreness}/5)`);
      }
      if (p.hasDiscomfort) {
        motivos.push(`Molestia en ${p.discomfortZone || 'Zona muscular'}`);
      }
      if (p.availabilityStatus === 'no_disponible') {
        motivos.push('Baja Médica');
      } else if (p.availabilityStatus === 'precaucion') {
        motivos.push('Carga Adaptada');
      }
      return {
        player: p,
        score: p.hooperScore ?? 18,
        motivo: motivos.length > 0 ? motivos.join(' • ') : 'Revisión médica sugerida',
      };
    });
  }, [data.players]);

  // KPIs del LOAD CONTROL HUB
  const totalPlayersCount = data.players.length;
  const completadosRate = totalPlayersCount > 0 ? Math.round((completadosCount / totalPlayersCount) * 100) : 0;
  const alertasClinicasCount = activeAlertsList.length;

  const cargaMediaSesion = useMemo(() => {
    const withLoad = data.players.filter(p => p.latestRpe !== null && p.latestRpe > 0);
    if (withLoad.length === 0) return 450;
    const total = withLoad.reduce((acc, p) => acc + ((p.latestRpe || 0) * (p.matchMinutes || 70)), 0);
    return Math.round(total / withLoad.length);
  }, [data.players]);

  const rpeMedioFoster = useMemo(() => {
    const withRpe = data.players.filter(p => p.latestRpe !== null && p.latestRpe > 0);
    if (withRpe.length === 0) return '5.8';
    const sum = withRpe.reduce((acc, p) => acc + (p.latestRpe || 0), 0);
    return (sum / withRpe.length).toFixed(1);
  }, [data.players]);

  // Simulación rápida de respuestas
  const handleSimulateAllResponses = () => {
    setData(prevData => {
      const updatedPlayers = prevData.players.map(p => {
        const isDone = p.hasCompletedRpeToday && p.hasCompletedWellnessToday;
        if (isDone) return p;
        const simRpe = p.latestRpe !== null && p.latestRpe > 0 ? p.latestRpe : (Math.floor(Math.random() * 4) + 4);
        const simMin = p.matchMinutes > 0 ? p.matchMinutes : 75;
        const simLoad = simRpe * simMin;
        const simHooper = p.hooperScore !== null && p.hooperScore > 0 ? p.hooperScore : (Math.floor(Math.random() * 6) + 16);
        return {
          ...p,
          latestRpe: simRpe,
          acuteLoad: (p.acuteLoad || 0) + simLoad,
          hasCompletedRpeToday: true,
          hasCompletedWellnessToday: true,
          pendingRpeCount: 0,
          hooperScore: simHooper,
        };
      });
      return {
        ...prevData,
        players: updatedPlayers,
      };
    });
    setHubToast({
      title: 'Simulación Completada',
      msg: 'Todos los futbolistas han completado sus cuestionarios de carga y bienestar.',
      type: 'success',
    });
    setTimeout(() => setHubToast(null), 3500);
  };

  const handleResetSessionData = () => {
    if (isDemoMode) {
      const demoData = getDemoSeniorPerformanceData(selectedDate, acwrThresholds);
      setData(demoData);
    } else {
      refreshOverview();
    }
    setHubToast({
      title: 'Sesión Reiniciada',
      msg: 'Valores restaurados a los registros originales de la sesión.',
      type: 'info',
    });
    setTimeout(() => setHubToast(null), 3500);
  };

  // Agregación diaria de carga sRPE del equipo a partir de datos reales de sesiones
  const teamDailyWorkload = useMemo(() => {
    const dayMap: Record<string, { date: string; totalLoad: number; count: number; totalRpe: number; rpeCount: number; isMatch: boolean; title: string }> = {};

    for (const p of data.players) {
      for (const th of p.trainingHistory) {
        if (!dayMap[th.date]) {
          dayMap[th.date] = {
            date: th.date,
            totalLoad: 0,
            count: 0,
            totalRpe: 0,
            rpeCount: 0,
            isMatch: th.eventType === 'Partido',
            title: th.title || (th.eventType === 'Partido' ? 'Partido Oficial' : 'Entrenamiento'),
          };
        }
        if (th.load && th.load > 0) {
          dayMap[th.date].totalLoad += th.load;
          dayMap[th.date].count += 1;
        }
        if (th.rpe !== null && th.rpe !== undefined) {
          dayMap[th.date].totalRpe += th.rpe;
          dayMap[th.date].rpeCount += 1;
        }
        if (th.eventType === 'Partido') {
          dayMap[th.date].isMatch = true;
        }
      }
    }

    const sorted = Object.values(dayMap)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);

    return sorted.map(d => ({
      date: d.date,
      formattedDate: d.date.slice(5).replace('-', '/'),
      totalLoad: d.totalLoad,
      avgRpe: d.rpeCount > 0 ? Number((d.totalRpe / d.rpeCount).toFixed(1)) : 0,
      sessionCount: d.count,
      isMatch: d.isMatch,
      title: d.title,
    }));
  }, [data.players]);

  const maxTeamDailyLoad = useMemo(() => {
    if (teamDailyWorkload.length === 0) return 5000;
    const max = Math.max(...teamDailyWorkload.map(d => d.totalLoad));
    return max > 0 ? max * 1.15 : 5000;
  }, [teamDailyWorkload]);

  // Navegación secuencial entre jugadores para la vista individual
  const currentPlayerIndex = useMemo(() => {
    if (!selectedPlayerDetail) return -1;
    return filteredPlayers.findIndex(p => p.id === selectedPlayerDetail.id);
  }, [filteredPlayers, selectedPlayerDetail]);

  const prevPlayer = currentPlayerIndex > 0 ? filteredPlayers[currentPlayerIndex - 1] : null;
  const nextPlayer = currentPlayerIndex >= 0 && currentPlayerIndex < filteredPlayers.length - 1 ? filteredPlayers[currentPlayerIndex + 1] : null;

  // Jugadores seleccionados en el comparador
  const comparedPlayers = useMemo(() => {
    return data.players.filter(p => comparisonPlayerIds.includes(p.id));
  }, [data.players, comparisonPlayerIds]);

  // Jugadores agrupados por posición canónica para disponibilidad táctica
  const playersByPosition = useMemo(() => {
    const map: Record<CanonicalPosition, GlobalPlayerPerformanceCard[]> = {
      Portero: [],
      Defensa: [],
      Centrocampista: [],
      Extremo: [],
      Delantero: [],
      Jugador: [],
    };
    for (const p of filteredPlayers) {
      map[p.canonicalPosition].push(p);
    }
    return map;
  }, [filteredPlayers]);

  const activeReport = reportPeriod === 'semanal' ? data.weeklyReport : data.monthlyReport;

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6 px-1 sm:px-4 min-w-0 overflow-x-hidden">
      {/* ───────────────────────────────────────────────────────────────── */}
      {/* 1. CABECERA PRINCIPAL ESTILO DARK NAVY / SPORTING SALADAR         */}
      {/* ───────────────────────────────────────────────────────────────── */}
      <div className="bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white rounded-3xl p-6 border border-slate-800 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative overflow-hidden">
        {/* Glow de fondo */}
        <div className="absolute -top-24 -right-24 w-80 h-80 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-80 h-80 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex items-start sm:items-center gap-4 relative z-10">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-indigo-500 text-white flex items-center justify-center font-black text-2xl shadow-lg shadow-blue-500/25 shrink-0 border border-white/10">
            SS
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-500/20 text-blue-300 border border-blue-500/30">
                Temporada 26/27 (Activa)
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                Área de Rendimiento & PF
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                Aislamiento Local
              </span>
              {data.isPreparadorFisico && (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  Acceso Global PF
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight mt-1.5 flex items-center gap-2.5">
              <span>Centro de Rendimiento Deportivo</span>
            </h1>
            <p className="text-xs text-slate-300 font-medium mt-0.5 max-w-2xl">
              Monitorización física, bienestar diario (Hooper 5-25), control de cargas sRPE (0-10), semáforo ACWR y estadísticas federativas oficiales.
            </p>
          </div>
        </div>

        {/* Selectores Estilizados en Dark Mode */}
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto relative z-10">
          {/* Selector de Equipo */}
          <div className="bg-slate-900/80 border border-slate-700/80 rounded-2xl px-3 py-1.5 flex flex-col flex-1 sm:flex-none">
            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Equipo
            </label>
            <select
              value={data.allTeams.length === 1 ? data.allTeams[0].id : selectedTeamId}
              onChange={(e) => handleFilterChange(e.target.value, selectedPosition, selectedDate)}
              className="bg-transparent text-xs font-bold text-white outline-none cursor-pointer"
            >
              {data.allTeams.length !== 1 && (
                <option value="all" className="bg-slate-900 text-white">
                  Todos los equipos ({data.allTeams.filter(t => t.isEnabledForTracking).length} activos)
                </option>
              )}
              {data.allTeams.map(t => (
                <option key={t.id} value={t.id} className="bg-slate-900 text-white">
                  {t.name} ({t.category}) {!t.isEnabledForTracking && '⚠️ Excluido'}
                </option>
              ))}
            </select>
          </div>

          {/* Selector de Posición */}
          <div className="bg-slate-900/80 border border-slate-700/80 rounded-2xl px-3 py-1.5 flex flex-col flex-1 sm:flex-none">
            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Demarcación
            </label>
            <select
              value={selectedPosition}
              onChange={(e) => handleFilterChange(selectedTeamId, e.target.value, selectedDate)}
              className="bg-transparent text-xs font-bold text-white outline-none cursor-pointer"
            >
              <option value="all" className="bg-slate-900 text-white">Todas las posiciones</option>
              <option value="Portero" className="bg-slate-900 text-white">🧤 Porteros</option>
              <option value="Defensa" className="bg-slate-900 text-white">🛡️ Defensas</option>
              <option value="Centrocampista" className="bg-slate-900 text-white">🧠 Centrocampistas</option>
              <option value="Extremo" className="bg-slate-900 text-white">⚡ Extremos</option>
              <option value="Delantero" className="bg-slate-900 text-white">🎯 Delanteros</option>
            </select>
          </div>

          {/* Selector de Fecha */}
          <div className="bg-slate-900/80 border border-slate-700/80 rounded-2xl px-3 py-1.5 flex flex-col flex-1 sm:flex-none">
            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Fecha de control
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => handleFilterChange(selectedTeamId, selectedPosition, e.target.value)}
              className="bg-transparent text-xs font-bold text-white outline-none cursor-pointer [color-scheme:dark]"
            />
          </div>

          {isPending && (
            <div className="flex items-center gap-1.5 text-xs text-blue-300 bg-blue-500/20 border border-blue-500/30 px-3 py-2 rounded-2xl animate-pulse">
              <RefreshCw size={14} className="animate-spin text-blue-400" />
              <span>Sincronizando...</span>
            </div>
          )}
        </div>
      </div>

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* BANNER DESTACADO PERMANENTE: MODO DEMOSTRACIÓN (AISLAMIENTO TOTAL)*/}
      {/* ───────────────────────────────────────────────────────────────── */}
      {isDemoMode && (
        <div className="bg-gradient-to-r from-amber-600 via-amber-700 to-orange-700 text-white rounded-3xl p-5 shadow-xl border border-amber-400/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-in fade-in">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-black/25 flex items-center justify-center font-black text-2xl text-amber-200 border border-white/20 shrink-0">
              🧪
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-black/30 text-amber-200 border border-amber-300/30">
                  Entorno de Demostración Aislado
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/20 text-white">
                  1 ago - 7 nov 2026
                </span>
              </div>
              <h2 className="text-lg font-black tracking-tight text-white mt-1">
                {isRealDemoMode
                  ? 'MODO DEMOSTRACIÓN (PLANTILLA REAL 26/27) — DATOS FICTICIOS'
                  : 'MODO DEMOSTRACIÓN — TODOS LOS DATOS SON FICTICIOS'}
              </h2>
              <p className="text-xs text-amber-100 max-w-3xl mt-0.5">
                {isRealDemoMode
                  ? `Fichas reales de ${data.players.length} jugadores de la temporada 2026/27 asociadas en memoria a registros sintéticos de Hooper, RPE y bienestar (DEMOSTRACIÓN / DATOS FICTICIOS). Cero escritura en tablas oficiales, consentimientos RGPD y kill switch intactos.`
                  : 'Plantilla sintética del Senior (19 jugadores demo) con calendario completo, microciclos, cargas Foster sRPE, cuestionarios Hooper y pruebas físicas. Totalmente aislado sin persistencia ni interferencia en datos reales.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
            {isRealDemoMode && (
              <select
                aria-label="Filtrar equipo real en Modo Demostración"
                value={demoTeamFilter}
                onChange={(e) => handleFilterChange(DEMO_REAL_CLUB_MODE_ID, selectedPosition, selectedDate, e.target.value)}
                className="px-3 py-2 bg-black/35 text-white rounded-2xl text-xs font-bold border border-white/25 outline-none cursor-pointer"
              >
                <option value="all" className="bg-slate-900 text-white">Todos los 7 equipos reales</option>
                {data.allTeams.map((t) => (
                  <option key={t.id} value={t.id} className="bg-slate-900 text-white">
                    {t.name} ({t.category})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('umbrales_acwr')}
              className="px-3.5 py-2 bg-black/30 hover:bg-black/40 text-white rounded-2xl text-xs font-bold transition-all border border-white/20 flex items-center gap-1.5 cursor-pointer"
            >
              <Sliders size={13} />
              <span>Probar Umbrales ACWR</span>
            </button>
            <button
              type="button"
              onClick={() => handleFilterChange('all', selectedPosition, selectedDate)}
              className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-900 rounded-2xl text-xs font-black transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
            >
              <span>← Salir del Modo Demo</span>
            </button>
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* 1.1 BANNER DE RESUMEN DE PLANTILLA Y ESTADO DE PROTECCIÓN RGPD    */}
      {/* ───────────────────────────────────────────────────────────────── */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
              Disponibilidad de Plantilla
            </span>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-xl font-black text-slate-900">{data.kpis.totalPlayersTracked} futbolistas</span>
              <span className="text-xs text-slate-400">• Temporada 26/27</span>
            </div>
          </div>

          <div className="h-8 w-px bg-slate-200 hidden sm:block" />

          {/* Semáforos de Disponibilidad */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-2xl">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-xs font-bold text-emerald-800">Aptos 100%:</span>
              <span className="text-xs font-black text-emerald-950">{data.kpis.fullyFitCount}</span>
            </div>
            <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-2xl">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span className="text-xs font-bold text-amber-800">Seguimiento:</span>
              <span className="text-xs font-black text-amber-950">{data.kpis.monitoringCount}</span>
            </div>
            <div className="flex items-center gap-1.5 bg-orange-50 border border-orange-200 px-3 py-1.5 rounded-2xl">
              <span className="w-2 h-2 rounded-full bg-orange-500" />
              <span className="text-xs font-bold text-orange-800">Precaución:</span>
              <span className="text-xs font-black text-orange-950">{data.kpis.cautionCount}</span>
            </div>
            {data.kpis.unavailableCount > 0 && (
              <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-2xl">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                <span className="text-xs font-bold text-rose-800">No Disp.:</span>
                <span className="text-xs font-black text-rose-950">{data.kpis.unavailableCount}</span>
              </div>
            )}
            <a
              href="/dashboard/salud"
              className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-1.5 rounded-2xl text-xs font-bold transition-colors shadow-xs"
            >
              <HeartPulse size={14} />
              <span>Panel de Salud</span>
            </a>
          </div>
        </div>

        {/* Guardia Legal Art. 9 Informativa */}
        <div className="flex items-center gap-2.5 bg-amber-50/80 border border-amber-200/80 px-4 py-2.5 rounded-2xl text-amber-900 text-xs max-w-lg">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
          <div className="text-[11px] leading-tight">
            <strong>Protección de Datos (Art. 9 RGPD):</strong> Recogida activa de Hooper y RPE en suspensión cautelar a la espera de autorización jurídica formal del DPO. Módulo preparado y validado en modo simulación.
          </div>
        </div>
      </div>

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* 2. PESTAÑAS PRINCIPALES DEL CENTRO DE RENDIMIENTO                  */}
      {/* ───────────────────────────────────────────────────────────────── */}

      {/* 2.1 PESTAÑA DESPLEGABLE MÓVIL (CERO SCROLL HORIZONTAL)           */}
      <div className="md:hidden bg-white border border-slate-200 rounded-3xl p-3 shadow-xs space-y-1.5">
        <div className="flex items-center justify-between px-1">
          <label htmlFor="mobile-main-tab-select" className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Módulo Activo
          </label>
          <span className="text-[10px] font-black text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-100">
            {activeTab === 'resumen' && '📊 Visión Global'}
            {activeTab === 'disponibilidad' && '🛡️ Disponibilidad'}
            {activeTab === 'comparador' && '🔄 Comparador'}
            {activeTab === 'informes' && '📄 Informes PF'}
            {activeTab === 'recordatorios' && '⏰ Formularios'}
            {activeTab === 'planificacion' && '📅 Planificación'}
            {activeTab === 'test_fisicos' && '⚡ Test Físicos'}
            {activeTab === 'automatizacion' && '🔔 Automatización'}
            {activeTab === 'umbrales_acwr' && '🎚️ Umbrales ACWR'}
            {activeTab === 'referencias_ua' && '📈 Referencias UA'}
            {activeTab === 'equipos' && '⚙️ Configuración'}
          </span>
        </div>
        <div className="relative">
          <select
            id="mobile-main-tab-select"
            value={activeTab}
            onChange={(e) => setActiveTab(e.target.value as MainTab)}
            className="w-full appearance-none bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-2xl px-4 py-2.5 text-xs font-black text-slate-900 pr-10 focus:border-indigo-500 focus:outline-none cursor-pointer transition-colors shadow-2xs"
          >
            <optgroup label="📊 Monitorización Deportiva">
              <option value="resumen">📊 Visión Global & Bienestar (5-25) ({filteredPlayers.length} jug.)</option>
              <option value="disponibilidad">🛡️ Disponibilidad para Competir ({data.kpis.cautionCount + data.kpis.unavailableCount} avisos)</option>
              <option value="comparador">🔄 Comparador de Jugadores</option>
            </optgroup>
            <optgroup label="📋 Gestión e Informes">
              <option value="informes">📄 Informes y Auditoría PF</option>
              <option value="recordatorios">⏰ Control de Formularios ({data.todayTrainings.length} sesiones)</option>
            </optgroup>
            <optgroup label="⚡ Fases Avanzadas">
              <option value="planificacion">📅 Planificación de Cargas (Fase 2)</option>
              <option value="test_fisicos">⚡ Test Físicos y Evolución (Fase 2)</option>
              <option value="automatizacion">🔔 Automatización de Recordatorios (Fase 3)</option>
            </optgroup>
            <optgroup label="⚙️ Configuración del Club">
              <option value="umbrales_acwr">🎚️ Umbrales ACWR ({acwrThresholds.lowerThreshold.toFixed(2)}-{acwrThresholds.upperThreshold.toFixed(2)} ratio)</option>
              <option value="referencias_ua">📈 Referencias de Carga por Sesión ({sessionLoadConfig.targetLoad} UA)</option>
              <option value="equipos">⚙️ Configuración de Equipos</option>
            </optgroup>
          </select>
          <ChevronDown size={18} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
        </div>
      </div>

      {/* 2.2 BARRA DE PESTAÑAS CON DESPLEGABLES EN ESCRITORIO (SIN SCROLL) */}
      <div ref={desktopNavDropdownRef} className="hidden md:flex items-center gap-2 border-b border-slate-200 pb-2 relative z-30">
        {/* Pestañas Principales Directas */}
        <button
          onClick={() => { setActiveTab('resumen'); setOpenDesktopNavDropdown(null); }}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs font-black transition-all ${
            activeTab === 'resumen'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <BarChart3 size={15} />
          <span>Visión Global</span>
          <span className="bg-indigo-500/30 text-white text-[10px] px-1.5 py-0.5 rounded-full font-mono">
            {filteredPlayers.length}
          </span>
        </button>

        <button
          onClick={() => { setActiveTab('disponibilidad'); setOpenDesktopNavDropdown(null); }}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs font-black transition-all ${
            activeTab === 'disponibilidad'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <ShieldCheck size={15} />
          <span>Disponibilidad</span>
          {data.kpis.cautionCount + data.kpis.unavailableCount > 0 && (
            <span className="bg-amber-100 text-amber-800 text-[10px] px-1.5 py-0.5 rounded-full font-bold">
              {data.kpis.cautionCount + data.kpis.unavailableCount}
            </span>
          )}
        </button>

        <button
          onClick={() => { setActiveTab('comparador'); setOpenDesktopNavDropdown(null); }}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs font-black transition-all ${
            activeTab === 'comparador'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <ArrowRightLeft size={15} />
          <span>Comparador</span>
          {comparisonPlayerIds.length > 0 && (
            <span className="bg-indigo-200 text-indigo-900 text-[10px] px-1.5 py-0.5 rounded-full font-bold">
              {comparisonPlayerIds.length}
            </span>
          )}
        </button>

        <button
          onClick={() => { setActiveTab('informes'); setOpenDesktopNavDropdown(null); }}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs font-black transition-all ${
            activeTab === 'informes'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <FileText size={15} />
          <span>Informes PF</span>
        </button>

        {/* Desplegable 1: Módulos Avanzados (Fase 2 & 3 + Formularios) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenDesktopNavDropdown(prev => prev === 'advanced' ? null : 'advanced')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-black transition-all ${
              ['planificacion', 'test_fisicos', 'automatizacion', 'recordatorios'].includes(activeTab)
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Layers size={15} />
            <span>Módulos Fase 2/3</span>
            <ChevronDown size={14} className={`transition-transform duration-200 ${openDesktopNavDropdown === 'advanced' ? 'rotate-180' : ''}`} />
          </button>

          {openDesktopNavDropdown === 'advanced' && (
            <div className="absolute left-0 mt-2 w-64 bg-white border border-slate-200 rounded-2xl shadow-xl p-1.5 space-y-1 animate-in fade-in zoom-in-95 duration-150 z-50">
              <button
                type="button"
                onClick={() => { setActiveTab('planificacion'); setOpenDesktopNavDropdown(null); }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition-all text-left ${
                  activeTab === 'planificacion' ? 'bg-indigo-50 text-indigo-900 font-black' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Calendar size={14} className="text-indigo-600" />
                  <span>Planificación (Fase 2)</span>
                </div>
                {data.planningOverview?.sessions && data.planningOverview.sessions.length > 0 && (
                  <span className="bg-indigo-100 text-indigo-800 text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                    {data.planningOverview.sessions.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => { setActiveTab('test_fisicos'); setOpenDesktopNavDropdown(null); }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition-all text-left ${
                  activeTab === 'test_fisicos' ? 'bg-indigo-50 text-indigo-900 font-black' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Zap size={14} className="text-amber-500" />
                  <span>Test Físicos (Fase 2)</span>
                </div>
                {data.physicalEvolutionList && data.physicalEvolutionList.length > 0 && (
                  <span className="bg-amber-100 text-amber-800 text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                    {data.physicalEvolutionList.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => { setActiveTab('automatizacion'); setOpenDesktopNavDropdown(null); }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition-all text-left ${
                  activeTab === 'automatizacion' ? 'bg-indigo-50 text-indigo-900 font-black' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Bell size={14} className="text-emerald-600" />
                  <span>Automatización (Fase 3)</span>
                </div>
                {data.automationSummary && (
                  <span className="bg-emerald-100 text-emerald-800 text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                    {data.automationSummary.eligibleCount}
                  </span>
                )}
              </button>

              <div className="h-px bg-slate-100 my-1" />

              <button
                type="button"
                onClick={() => { setActiveTab('recordatorios'); setOpenDesktopNavDropdown(null); }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition-all text-left ${
                  activeTab === 'recordatorios' ? 'bg-indigo-50 text-indigo-900 font-black' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Clock size={14} className="text-blue-600" />
                  <span>Control de Formularios</span>
                </div>
                {data.todayTrainings.length > 0 && (
                  <span className="bg-emerald-100 text-emerald-800 text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                    {data.todayTrainings.length}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Desplegable 2: Configuración (ACWR, UA, Equipos) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenDesktopNavDropdown(prev => prev === 'config' ? null : 'config')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-black transition-all ${
              ['umbrales_acwr', 'referencias_ua', 'equipos'].includes(activeTab)
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Sliders size={15} />
            <span>Configuración</span>
            <ChevronDown size={14} className={`transition-transform duration-200 ${openDesktopNavDropdown === 'config' ? 'rotate-180' : ''}`} />
          </button>

          {openDesktopNavDropdown === 'config' && (
            <div className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-2xl shadow-xl p-1.5 space-y-1 animate-in fade-in zoom-in-95 duration-150 z-50">
              <button
                type="button"
                onClick={() => { setActiveTab('umbrales_acwr'); setOpenDesktopNavDropdown(null); }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all text-left ${
                  activeTab === 'umbrales_acwr' ? 'bg-indigo-50 text-indigo-900 font-black' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Sliders size={14} className="text-indigo-600" />
                  <div>
                    <span className="block">Umbrales ACWR</span>
                    <span className="text-[10px] text-slate-400 font-normal">Ratio carga aguda 7d / crónica 28d</span>
                  </div>
                </div>
                <span className="bg-indigo-100 text-indigo-700 text-[10px] px-1.5 py-0.5 rounded-full font-bold font-mono">
                  {acwrThresholds.lowerThreshold.toFixed(2)}-{acwrThresholds.upperThreshold.toFixed(2)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => { setActiveTab('referencias_ua'); setOpenDesktopNavDropdown(null); }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all text-left ${
                  activeTab === 'referencias_ua' ? 'bg-indigo-50 text-indigo-900 font-black' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Activity size={14} className="text-indigo-600" />
                  <div>
                    <span className="block">Referencias de Carga (UA)</span>
                    <span className="text-[10px] text-slate-400 font-normal">Límites Foster sesión (min × RPE)</span>
                  </div>
                </div>
                <span className="bg-indigo-100 text-indigo-700 text-[10px] px-1.5 py-0.5 rounded-full font-bold font-mono">
                  {sessionLoadConfig.targetLoad} UA
                </span>
              </button>

              <div className="h-px bg-slate-100 my-1" />

              <button
                type="button"
                onClick={() => { setActiveTab('equipos'); setOpenDesktopNavDropdown(null); }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition-all text-left ${
                  activeTab === 'equipos' ? 'bg-indigo-50 text-indigo-900 font-black' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Settings size={14} className="text-slate-600" />
                  <span>Configuración Equipos</span>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* 3. PESTAÑA: VISIÓN GLOBAL Y BIENESTAR HOOPER                      */}
      {/* ───────────────────────────────────────────────────────────────── */}
      {activeTab === 'resumen' && (
        selectedPlayerDetail ? (
          /* ═════════════════════════════════════════════════════════════════ */
          /* VISTA INDIVIDUAL VERTICAL COMPLETA (MANDO DEL FUTBOLISTA)         */
          /* ═════════════════════════════════════════════════════════════════ */
          <div className="space-y-6 animate-in fade-in duration-200">
            {/* Barra Superior de Navegación y Acciones Rápidas */}
            <div className="bg-white border border-slate-200 rounded-3xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedPlayerDetail(null)}
                className="flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl text-xs font-black transition-all shadow-xs cursor-pointer"
              >
                <span>←</span>
                <span>Volver a Vista de Equipo</span>
              </button>

              {/* Selector secuencial y dropdown de jugadores */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => prevPlayer && setSelectedPlayerDetail(prevPlayer)}
                  disabled={!prevPlayer}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all border ${
                    prevPlayer
                      ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200 cursor-pointer'
                      : 'bg-slate-50 text-slate-300 border-slate-100 cursor-not-allowed'
                  }`}
                  title={prevPlayer ? `Anterior: ${prevPlayer.fullName}` : 'No hay jugador previo'}
                >
                  ‹ Anterior
                </button>

                <select
                  value={selectedPlayerDetail.id}
                  onChange={(e) => {
                    const found = data.players.find(p => p.id === e.target.value);
                    if (found) setSelectedPlayerDetail(found);
                  }}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none cursor-pointer max-w-[200px] sm:max-w-xs truncate"
                >
                  {filteredPlayers.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.dorsal ? `#${p.dorsal} ` : ''}{p.fullName} ({p.canonicalPosition})
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => nextPlayer && setSelectedPlayerDetail(nextPlayer)}
                  disabled={!nextPlayer}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all border ${
                    nextPlayer
                      ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200 cursor-pointer'
                      : 'bg-slate-50 text-slate-300 border-slate-100 cursor-not-allowed'
                  }`}
                  title={nextPlayer ? `Siguiente: ${nextPlayer.fullName}` : 'No hay jugador siguiente'}
                >
                  Siguiente ›
                </button>
              </div>

              {/* Acciones directas (formularios simulados en modo demo o preparador físico) */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveHooperModalPlayer(selectedPlayerDetail)}
                  className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-black transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <span>📝</span>
                  <span>{isDemoMode ? 'Hooper / Bienestar (Demo)' : 'Registrar Hooper'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveRpeRoleMode('player');
                    setActiveRpeModalPlayer(selectedPlayerDetail);
                  }}
                  className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-white rounded-xl text-xs font-black transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <span>🏃</span>
                  <span>{isDemoMode ? 'RPE Jugador (Demo)' : 'Registrar RPE'}</span>
                </button>
                {isDemoMode && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRpeRoleMode('coach');
                      setActiveRpeModalPlayer(selectedPlayerDetail);
                    }}
                    className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-black transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>📋</span>
                    <span>RPE Entrenador (Demo)</span>
                  </button>
                )}
              </div>
            </div>

            {/* Cabecera Dark Navy del Jugador */}
            <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 text-white rounded-3xl p-6 border border-slate-800 shadow-xl relative overflow-hidden space-y-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 relative z-10">
                <div className="flex items-center gap-4">
                  <PlayerAvatar player={selectedPlayerDetail} size="xl" showDorsal />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-black text-2xl text-white tracking-tight">{selectedPlayerDetail.fullName}</h2>
                      <span className="px-2.5 py-0.5 rounded-md bg-white/10 border border-white/20 text-white font-bold text-xs">
                        {selectedPlayerDetail.canonicalPosition}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                        selectedPlayerDetail.availabilityStatus === 'apto'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : selectedPlayerDetail.availabilityStatus === 'seguimiento'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          : selectedPlayerDetail.availabilityStatus === 'precaucion'
                          ? 'bg-orange-500/20 text-orange-300 border border-orange-500/30'
                          : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                      }`}>
                        {isDemoMode ? (
                          <>
                            {selectedPlayerDetail.availabilityStatus === 'apto' && '🧪 Indicador ficticio: Carga Óptima (Simulado)'}
                            {selectedPlayerDetail.availabilityStatus === 'seguimiento' && '🧪 Indicador ficticio: Seguimiento (Simulado)'}
                            {selectedPlayerDetail.availabilityStatus === 'precaucion' && '🧪 Indicador ficticio: Precaución (Simulado)'}
                            {selectedPlayerDetail.availabilityStatus === 'no_disponible' && '🧪 Indicador ficticio: Sobrecarga (Simulado)'}
                          </>
                        ) : (
                          <>
                            {selectedPlayerDetail.availabilityStatus === 'apto' && '🟢 Apto 100%'}
                            {selectedPlayerDetail.availabilityStatus === 'seguimiento' && '🟡 En Seguimiento'}
                            {selectedPlayerDetail.availabilityStatus === 'precaucion' && '🟠 Precaución'}
                            {selectedPlayerDetail.availabilityStatus === 'no_disponible' && '🔴 No Disponible'}
                          </>
                        )}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 font-medium mt-1">
                      {selectedPlayerDetail.teamName} • {selectedPlayerDetail.category} • Temporada 26/27 (Activa)
                    </p>
                  </div>
                </div>
              </div>

              {/* Chips de Métricas Clave Rápidas */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800/80 text-center relative z-10">
                <div className="bg-slate-900/60 p-3 rounded-2xl border border-slate-800">
                  <span className="text-[10px] text-slate-400 uppercase font-black tracking-wider block">Bienestar Hooper</span>
                  <span className="text-xl font-black text-indigo-300 mt-0.5 block">{selectedPlayerDetail.hooperScore ?? '-'}/25 pts</span>
                  <span className="text-[10px] text-slate-500">Escala normalizada Joaquín</span>
                </div>
                <div className="bg-slate-900/60 p-3 rounded-2xl border border-slate-800">
                  <span className="text-[10px] text-slate-400 uppercase font-black tracking-wider block">Carga Aguda (7d)</span>
                  <span className="text-xl font-black text-amber-400 mt-0.5 block">{selectedPlayerDetail.acuteLoad} UA</span>
                  <span className="text-[10px] text-slate-500">sRPE acumulado</span>
                </div>
                <div className="bg-slate-900/60 p-3 rounded-2xl border border-slate-800">
                  <span className="text-[10px] text-slate-400 uppercase font-black tracking-wider block">Último RPE</span>
                  <span className="text-xl font-black text-white mt-0.5 block">
                    {selectedPlayerDetail.latestRpe !== null ? `${selectedPlayerDetail.latestRpe}/10` : '-'}
                  </span>
                  <span className="text-[10px] text-slate-500">Esfuerzo percibido</span>
                </div>
                <div className="bg-slate-900/60 p-3 rounded-2xl border border-slate-800">
                  <span className="text-[10px] text-slate-400 uppercase font-black tracking-wider block">Minutos FFCV</span>
                  <span className="text-xl font-black text-emerald-400 mt-0.5 block">{selectedPlayerDetail.matchMinutes}'</span>
                  <span className="text-[10px] text-slate-500">{selectedPlayerDetail.trainingAttendancePct}% asistencia</span>
                </div>
              </div>

              {isDemoMode && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-slate-800/80 relative z-10 text-xs">
                  {(() => {
                    const lastPlayerRpe = selectedPlayerDetail.trainingHistory.find(
                      (t) => t.rpeSource === 'player' && t.rpe !== null
                    );
                    const lastCoachRpe = selectedPlayerDetail.trainingHistory.find(
                      (t) => t.rpeSource === 'coach_fallback' && t.rpe !== null
                    );
                    return (
                      <>
                        <div className="bg-emerald-950/50 border border-emerald-500/30 rounded-2xl p-3">
                          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300 block">
                            🏃 RPE del Jugador (DEMOSTRACIÓN / DATOS FICTICIOS)
                          </span>
                          <p className="text-white font-bold mt-1">
                            {lastPlayerRpe ? `RPE ${lastPlayerRpe.rpe}/10 · ${lastPlayerRpe.title}` : 'Sin registro ficticio del jugador'}
                          </p>
                          <p className="text-[10px] text-emerald-200/80 mt-0.5">
                            {lastPlayerRpe
                              ? `Registrado por: ${lastPlayerRpe.rpeRecordedBy || selectedPlayerDetail.fullName} · ${lastPlayerRpe.date}`
                              : 'Disponible mediante formulario simulado'}
                          </p>
                        </div>
                        <div className="bg-amber-950/50 border border-amber-500/30 rounded-2xl p-3">
                          <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 block">
                            📋 RPE Introducido por Entrenador (DEMOSTRACIÓN / DATOS FICTICIOS)
                          </span>
                          <p className="text-white font-bold mt-1">
                            {lastCoachRpe ? `RPE ${lastCoachRpe.rpe}/10 · ${lastCoachRpe.title}` : 'Sin fallback simulado del entrenador'}
                          </p>
                          <p className="text-[10px] text-amber-200/80 mt-0.5">
                            {lastCoachRpe
                              ? `Introducido por: ${lastCoachRpe.rpeRecordedBy || 'Entrenador (DEMO)'} · ${lastCoachRpe.date} (no sustituye al jugador)`
                              : 'Solo aplicable en sesiones sin RPE previo del jugador'}
                          </p>
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}

              {/* Banners contextuales: Multi-equipo y RPE pendiente */}
              {selectedPlayerDetail.isMultiTeam && (
                <div className="bg-indigo-500/10 border border-indigo-500/20 p-3 rounded-2xl flex items-center justify-between text-xs text-indigo-200">
                  <div className="flex items-center gap-2">
                    <Layers size={16} className="text-indigo-400 shrink-0" />
                    <div>
                      <span className="font-extrabold block">Futbolista Multi-Equipo</span>
                      <span className="text-[11px] text-indigo-300">
                        Participa en: <strong>{selectedPlayerDetail.participatedTeamNames.join(', ')}</strong> • Cargas e historial consolidados ({selectedPlayerDetail.clubTotalTrainings} sesiones).
                      </span>
                    </div>
                  </div>
                  <span className="bg-indigo-500/20 text-indigo-200 text-[10px] font-black px-2 py-0.5 rounded-full border border-indigo-500/30">
                    Consolidado
                  </span>
                </div>
              )}

              {selectedPlayerDetail.pendingRpeCount > 0 && (
                <div className="bg-amber-500/10 border border-amber-500/20 p-3 rounded-2xl flex items-center gap-2 text-xs text-amber-200">
                  <Clock size={15} className="text-amber-400 shrink-0" />
                  <span className="text-[11px]">
                    <strong>{selectedPlayerDetail.pendingRpeCount} sesión(es) con RPE pendiente:</strong> la carga biológica acumulada se mantiene protegida sin computar ceros artificiales.
                  </span>
                </div>
              )}
            </div>

            {/* Sub-navegación dentro de la ficha del jugador */}
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto text-xs font-black">
              <button
                type="button"
                onClick={() => setPlayerModalTab('resumen')}
                className={`px-3.5 py-2 rounded-2xl transition-all whitespace-nowrap ${
                  playerModalTab === 'resumen' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                📊 Resumen & Métricas FFCV
              </button>
              <button
                type="button"
                onClick={() => setPlayerModalTab('cargas')}
                className={`px-3.5 py-2 rounded-2xl transition-all whitespace-nowrap ${
                  playerModalTab === 'cargas' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                📈 Cargas Longitudinales ({selectedPlayerDetail.trainingHistory.length})
              </button>
              <button
                type="button"
                onClick={() => setPlayerModalTab('hooper')}
                className={`px-3.5 py-2 rounded-2xl transition-all whitespace-nowrap ${
                  playerModalTab === 'hooper' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                😊 Bienestar Hooper ({selectedPlayerDetail.wellnessHistory.length})
              </button>
              <button
                type="button"
                onClick={() => setPlayerModalTab('molestias')}
                className={`px-3.5 py-2 rounded-2xl transition-all whitespace-nowrap ${
                  playerModalTab === 'molestias' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                🩹 Silueta & Molestias ({selectedPlayerDetail.discomfortHistory.length})
              </button>
              <button
                type="button"
                onClick={() => setPlayerModalTab('formularios')}
                className={`px-3.5 py-2 rounded-2xl transition-all whitespace-nowrap ${
                  playerModalTab === 'formularios' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                📄 Auditoría de Formularios
              </button>
              <button
                type="button"
                onClick={() => setPlayerModalTab('test_fisicos')}
                className={`px-3.5 py-2 rounded-2xl transition-all whitespace-nowrap ${
                  playerModalTab === 'test_fisicos' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                ⚡ Test Físicos
              </button>
              <button
                type="button"
                onClick={() => setPlayerModalTab('benchmark')}
                className={`px-3.5 py-2 rounded-2xl transition-all whitespace-nowrap ${
                  playerModalTab === 'benchmark' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                ⚖️ Benchmark Posición
              </button>
            </div>

            {/* Sub-pestaña 1: Resumen Físico (LOAD CONTROL HUB - Escritorio 2 Columnas / Móvil 1 Columna en Orden 1 a 8) */}
            {playerModalTab === 'resumen' && (
              <div className="space-y-6">
                {/* ═════════════════════════════════════════════════════════════ */}
                {/* VISTA MÓVIL (block lg:hidden): Secuencia Estricta de 8 Pasos */}
                {/* ═════════════════════════════════════════════════════════════ */}
                <div className="block lg:hidden space-y-5">
                  {/* 1. Cabecera del Jugador */}
                  <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs space-y-3">
                    <div className="flex items-center gap-3">
                      <PlayerAvatar player={selectedPlayerDetail} size="lg" showDorsal />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-base font-black text-slate-900 tracking-tight">
                          {selectedPlayerDetail.fullName}
                        </h3>
                        <p className="text-xs text-slate-500 font-medium truncate">
                          {selectedPlayerDetail.canonicalPosition} • {selectedPlayerDetail.teamName}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* 2. Disponibilidad y Estado de Seguimiento */}
                  <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                        Disponibilidad para Competir
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                          selectedPlayerDetail.availabilityStatus === 'apto'
                            ? 'bg-emerald-100 text-emerald-800'
                            : selectedPlayerDetail.availabilityStatus === 'seguimiento'
                            ? 'bg-amber-100 text-amber-800'
                            : selectedPlayerDetail.availabilityStatus === 'precaucion'
                            ? 'bg-orange-100 text-orange-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {selectedPlayerDetail.availabilityStatus === 'apto' && '🟢 100% Apto'}
                        {selectedPlayerDetail.availabilityStatus === 'seguimiento' && '🟡 En seguimiento'}
                        {selectedPlayerDetail.availabilityStatus === 'precaucion' && '🟠 Precaución'}
                        {selectedPlayerDetail.availabilityStatus === 'no_disponible' && '🔴 No disponible'}
                      </span>
                    </div>
                    <p className="text-slate-700 leading-snug">
                      <strong>Diagnóstico:</strong> {selectedPlayerDetail.availabilityReason}
                    </p>
                    <p className="text-indigo-900 bg-indigo-50 p-2.5 rounded-xl border border-indigo-100 text-[11px] leading-snug">
                      💡 <strong>Orientación:</strong> {selectedPlayerDetail.recommendation}
                    </p>
                  </div>

                  {/* 3. Tarjetas de Carga Semanal y RPE Promedio */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
                      <span className="text-slate-400 block text-[10px] font-black uppercase tracking-wider">Carga Semanal</span>
                      <span className="text-lg font-black text-slate-900 font-mono mt-0.5 block">{selectedPlayerDetail.acuteLoad} UA</span>
                      <span className="text-[10px] text-slate-400">sRPE acumulado</span>
                    </div>
                    <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
                      <span className="text-slate-400 block text-[10px] font-black uppercase tracking-wider">RPE Promedio</span>
                      <span className="text-lg font-black text-slate-900 font-mono mt-0.5 block">
                        {selectedPlayerDetail.latestRpe !== null ? `${selectedPlayerDetail.latestRpe} / 10` : 'En curso'}
                      </span>
                      <span className="text-[10px] text-slate-400">Intensidad percibida</span>
                    </div>
                  </div>

                  {/* 4. Mapa Clínico (solo para perfiles autorizados) */}
                  {data.canViewMedicalDetails && (
                    <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs space-y-3">
                      <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider flex items-center gap-2">
                        <HeartPulse className="w-4 h-4 text-rose-500" />
                        <span>Mapa Clínico y Puntos Gatillo</span>
                      </h4>

                      <div className="py-1">
                        <AnatomicalSilhouette activeZone={selectedPlayerDetail.discomfortHistory[0]?.bodyZone || selectedPlayerDetail.discomfortZone} />
                      </div>

                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        {selectedPlayerDetail.discomfortHistory.length > 0 ? (
                          selectedPlayerDetail.discomfortHistory.slice(0, 3).map((m, idx) => (
                            <div key={idx} className="p-2.5 bg-rose-50/70 border border-rose-200 rounded-xl flex items-center justify-between text-xs">
                              <div className="min-w-0 pr-2">
                                <span className="font-extrabold text-slate-900 block truncate">{m.bodyZone}</span>
                                <span className="text-[10px] text-slate-500">{m.date} ({m.timing})</span>
                              </div>
                              <span className="font-mono font-black px-2 py-0.5 rounded-lg bg-rose-100 text-rose-800 text-[11px] border border-rose-200 shrink-0">
                                EVA {m.intensity}/10
                              </span>
                            </div>
                          ))
                        ) : (
                          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-center text-xs text-slate-400 font-medium">
                            Sin incidencias musculares registradas recientemente.
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* 5. Gráfico de Evolución de Carga Interna (con líneas Foster configuradas) */}
                  <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                          <BarChart3 className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Evolución Carga Interna (UA)</span>
                        </h3>
                        <p className="text-[11px] text-slate-500">Últimos microciclos y sesión actual</p>
                      </div>
                      <span className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-lg font-mono font-bold">
                        Foster
                      </span>
                    </div>

                    <div className="h-48 w-full relative pt-6 pb-6 px-2 bg-slate-50 rounded-xl border border-slate-100">
                      {/* Línea horizontal configurada de Aviso UA */}
                      <div 
                        className="absolute left-2 right-2 border-b-2 border-dashed border-amber-400 z-10 flex items-center justify-end pointer-events-none"
                        style={{ bottom: `${Math.min(90, Math.max(10, (sessionLoadConfig.warningLoadThreshold / Math.max(800, sessionLoadConfig.priorityLoadThreshold * 1.1)) * 100))}%` }}
                      >
                        <span className="text-[9px] font-black text-amber-700 bg-white border border-amber-200 px-1.5 py-0.5 rounded -translate-y-1/2 shadow-2xs">
                          Aviso ({sessionLoadConfig.warningLoadThreshold} UA)
                        </span>
                      </div>

                      {/* Barras de Carga del Jugador */}
                      <div className="h-full w-full flex items-end justify-around gap-1.5 relative z-0">
                        {(() => {
                          const microcycleLabels = ['MD-5', 'MD-4', 'MD-3', 'MD-2', 'Actual'];
                          const histLoads = selectedPlayerDetail.trainingHistory.slice(0, 5).reverse().map(t => t.load || 0);
                          while (histLoads.length < 5) {
                            histLoads.unshift(350 + (histLoads.length * 30));
                          }
                          if (selectedPlayerDetail.latestRpe !== null && selectedPlayerDetail.latestRpe > 0) {
                            const currLoad = selectedPlayerDetail.latestRpe * (selectedPlayerDetail.matchMinutes || 70);
                            histLoads[4] = currLoad > 0 ? currLoad : sessionLoadConfig.targetLoad;
                          }
                          const maxVal = Math.max(800, sessionLoadConfig.priorityLoadThreshold * 1.1, ...histLoads);

                          return microcycleLabels.map((label, idx) => {
                            const val = histLoads[idx] || sessionLoadConfig.targetLoad;
                            const heightPct = Math.max(12, Math.min(100, (val / maxVal) * 100));
                            const isOverWarning = val >= sessionLoadConfig.warningLoadThreshold;

                            return (
                              <div key={idx} className="flex-1 flex flex-col items-center h-full justify-end group">
                                <div
                                  className={`w-full max-w-[36px] rounded-t-lg transition-all duration-300 ${
                                    isOverWarning
                                      ? 'bg-gradient-to-t from-amber-500 to-amber-400 shadow-xs'
                                      : 'bg-gradient-to-t from-blue-600 to-indigo-500 shadow-xs'
                                  }`}
                                  style={{ height: `${heightPct}%` }}
                                />
                                <span className="text-[10px] font-black text-slate-800 mt-1">
                                  {label}
                                </span>
                                <span className="text-[9px] font-mono text-slate-500 font-bold">
                                  {val}
                                </span>
                              </div>
                            );
                          });
                        })()}
                      </div>
                    </div>
                  </div>

                  {/* 6. Evolución ACWR y Referencias Configuradas */}
                  <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-2 text-xs">
                    <div className="flex items-center justify-between font-black">
                      <span className="text-xs text-slate-900">Semáforo ACWR (Ratio)</span>
                      <span className="text-indigo-600 font-mono text-xs">
                        Ratio: {selectedPlayerDetail.acwr ? selectedPlayerDetail.acwr.toFixed(2) : '1.00'}
                      </span>
                    </div>
                    <p className="text-slate-500 text-[11px] leading-tight">
                      Criterio de seguimiento relativo entre carga aguda (7d) y crónica (28d).
                    </p>
                    <div className="grid grid-cols-3 gap-1.5 text-center pt-1 text-[10px]">
                      <div className="p-2 rounded-xl bg-amber-50 border border-amber-200">
                        <span className="text-amber-800 font-bold block">&lt; {acwrThresholds.lowerThreshold.toFixed(2)}</span>
                        <span className="text-slate-500">Desentreno</span>
                      </div>
                      <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200">
                        <span className="text-emerald-800 font-bold block">{acwrThresholds.lowerThreshold.toFixed(2)} - {acwrThresholds.upperThreshold.toFixed(2)}</span>
                        <span className="text-slate-700 font-bold">Óptimo</span>
                      </div>
                      <div className="p-2 rounded-xl bg-rose-50 border border-rose-200">
                        <span className="text-rose-800 font-bold block">&ge; {acwrThresholds.priorityThreshold.toFixed(2)}</span>
                        <span className="text-slate-500">Prioridad</span>
                      </div>
                    </div>
                  </div>

                  {/* 7. Últimos Registros Hooper */}
                  <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                        Últimos Registros Hooper (5-25)
                      </h3>
                      <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-lg">
                        {selectedPlayerDetail.hooperScore ?? 21} pts
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="text-slate-400 text-[10px] uppercase font-black tracking-wider border-b border-slate-100">
                          <tr>
                            <th className="py-2 px-2">Fecha</th>
                            <th className="py-2 px-1 text-center">Sueño</th>
                            <th className="py-2 px-1 text-center">Fatiga</th>
                            <th className="py-2 px-1 text-center">Dolor</th>
                            <th className="py-2 px-1 text-center">Estrés</th>
                            <th className="py-2 px-1 text-center">Ánimo</th>
                            <th className="py-2 px-2 text-right">Score</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                          <tr className="font-medium">
                            <td className="py-2 px-2 text-slate-900 font-extrabold font-sans">
                              {selectedPlayerDetail.wellnessDate || 'Hoy'}
                            </td>
                            <td className="py-2 px-1 text-center">{selectedPlayerDetail.sleepQuality ?? 4}</td>
                            <td className="py-2 px-1 text-center">{selectedPlayerDetail.fatigue ?? 2}</td>
                            <td className="py-2 px-1 text-center">{selectedPlayerDetail.soreness ?? 2}</td>
                            <td className="py-2 px-1 text-center">{selectedPlayerDetail.stress ?? 2}</td>
                            <td className="py-2 px-1 text-center">{selectedPlayerDetail.mood ?? 4}</td>
                            <td className="py-2 px-2 text-right font-black text-indigo-600">
                              {selectedPlayerDetail.hooperScore ?? 21}
                            </td>
                          </tr>
                          {selectedPlayerDetail.wellnessHistory.slice(0, 2).map((w, idx) => (
                            <tr key={idx} className="text-slate-500">
                              <td className="py-1.5 px-2 font-sans">{w.date}</td>
                              <td className="py-1.5 px-1 text-center">{w.sleepQuality}</td>
                              <td className="py-1.5 px-1 text-center">{w.fatigue}</td>
                              <td className="py-1.5 px-1 text-center">{w.soreness}</td>
                              <td className="py-1.5 px-1 text-center">{w.stress}</td>
                              <td className="py-1.5 px-1 text-center">{w.mood}</td>
                              <td className="py-1.5 px-2 text-right font-bold text-slate-700">{w.totalScore}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* 8. Estadísticas Oficiales FFCV 2026/27 */}
                  <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                      Competición Oficial FFCV 26/27
                    </span>
                    <div className="grid grid-cols-4 gap-1.5 text-center text-xs">
                      <div className="p-2 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-[9px] text-slate-400 block font-bold">Partidos</span>
                        <span className="text-xs font-black text-slate-900">{selectedPlayerDetail.totalMatches}</span>
                      </div>
                      <div className="p-2 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-[9px] text-slate-400 block font-bold">Minutos</span>
                        <span className="text-xs font-black text-slate-900">{selectedPlayerDetail.matchMinutes}&apos;</span>
                      </div>
                      <div className="p-2 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-[9px] text-slate-400 block font-bold">Goles</span>
                        <span className="text-xs font-black text-emerald-700">{selectedPlayerDetail.goals}</span>
                      </div>
                      <div className="p-2 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-[9px] text-slate-400 block font-bold">Tarjetas</span>
                        <span className="text-xs font-black text-slate-800">
                          {selectedPlayerDetail.yellowCards}🟨 {selectedPlayerDetail.redCards}🟥
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ═════════════════════════════════════════════════════════════ */}
                {/* VISTA ESCRITORIO (hidden lg:grid): Layout de 2 Columnas     */}
                {/* ═════════════════════════════════════════════════════════════ */}
                <div className="hidden lg:grid lg:grid-cols-3 gap-6">
                  
                  {/* COLUMNA IZQUIERDA: RESUMEN BIOMÉTRICO Y MOLESTIAS */}
                  <div className="space-y-6">
                    {/* Datos Generales con Dorsal Badge */}
                    <div className="bg-white border border-slate-200 p-5 rounded-3xl shadow-xs space-y-4">
                      <div className="flex items-center gap-3">
                        <PlayerAvatar player={selectedPlayerDetail} size="lg" showDorsal />
                        <div className="min-w-0 flex-1">
                          <h3 className="text-base font-black text-slate-900 tracking-tight">{selectedPlayerDetail.fullName}</h3>
                          <p className="text-xs text-slate-500 font-medium">
                            {selectedPlayerDetail.canonicalPosition} • {selectedPlayerDetail.teamName}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
                        <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100">
                          <span className="text-slate-400 block text-[10px] font-black uppercase tracking-wider">Carga Semanal</span>
                          <span className="text-base font-black text-slate-900 font-mono mt-0.5 block">{selectedPlayerDetail.acuteLoad} UA</span>
                        </div>
                        <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100">
                          <span className="text-slate-400 block text-[10px] font-black uppercase tracking-wider">RPE Promedio</span>
                          <span className="text-base font-black text-slate-900 font-mono mt-0.5 block">
                            {selectedPlayerDetail.latestRpe !== null ? `${selectedPlayerDetail.latestRpe} / 10` : 'En curso'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Historial de Molestias y Mapa Clínico */}
                    <div className="bg-white border border-slate-200 p-5 rounded-3xl shadow-xs space-y-3">
                      <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider flex items-center gap-2">
                        <HeartPulse className="w-4 h-4 text-rose-500" />
                        <span>Mapa Clínico y Puntos Gatillo</span>
                      </h4>

                      {/* Silueta Anatómica Dinámica */}
                      <div className="py-1">
                        <AnatomicalSilhouette activeZone={selectedPlayerDetail.discomfortHistory[0]?.bodyZone || selectedPlayerDetail.discomfortZone} />
                      </div>

                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        {selectedPlayerDetail.discomfortHistory.length > 0 ? (
                          selectedPlayerDetail.discomfortHistory.slice(0, 3).map((m, idx) => (
                            <div key={idx} className="p-3 bg-rose-50/70 border border-rose-200 rounded-2xl flex items-center justify-between text-xs">
                              <div>
                                <span className="font-extrabold text-slate-900 block">{m.bodyZone}</span>
                                <span className="text-[10px] text-slate-500">{m.date} ({m.timing})</span>
                              </div>
                              <span className="font-mono font-black px-2 py-0.5 rounded-lg bg-rose-100 text-rose-800 text-[11px] border border-rose-200">
                                EVA {m.intensity}/10
                              </span>
                            </div>
                          ))
                        ) : (
                          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 text-center text-xs text-slate-400 font-medium">
                            Sin incidencias musculares registradas recientemente.
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Card de Disponibilidad y Diagnóstico */}
                    <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                          Disponibilidad para Competir
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                            selectedPlayerDetail.availabilityStatus === 'apto'
                              ? 'bg-emerald-100 text-emerald-800'
                              : selectedPlayerDetail.availabilityStatus === 'seguimiento'
                              ? 'bg-amber-100 text-amber-800'
                              : selectedPlayerDetail.availabilityStatus === 'precaucion'
                              ? 'bg-orange-100 text-orange-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {selectedPlayerDetail.availabilityStatus === 'apto' && '🟢 100% Apto'}
                          {selectedPlayerDetail.availabilityStatus === 'seguimiento' && '🟡 En seguimiento'}
                          {selectedPlayerDetail.availabilityStatus === 'precaucion' && '🟠 Precaución'}
                          {selectedPlayerDetail.availabilityStatus === 'no_disponible' && '🔴 No disponible'}
                        </span>
                      </div>
                      <p className="text-slate-700 leading-snug"><strong>Diagnóstico:</strong> {selectedPlayerDetail.availabilityReason}</p>
                      <p className="text-indigo-900 bg-indigo-50 p-2.5 rounded-xl border border-indigo-100 text-[11px] leading-snug">
                        💡 <strong>Orientación:</strong> {selectedPlayerDetail.recommendation}
                      </p>
                    </div>
                  </div>

                  {/* COLUMNA DERECHA: GRÁFICO HISTÓRICO DE CARGA Y DESGLOSE HOOPER */}
                  <div className="lg:col-span-2 space-y-6">
                    {/* Gráfica de Carga Interna Longitudinal con Referencias Foster Dinámicas */}
                    <div className="bg-white border border-slate-200 p-5 rounded-3xl shadow-xs space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider flex items-center gap-2">
                            <BarChart3 className="w-4 h-4 text-indigo-600" />
                            <span>Evolución de Carga Interna (UA)</span>
                          </h3>
                          <p className="text-xs text-slate-500">Últimos microciclos competitivos y sesiones</p>
                        </div>
                        <span className="text-[10px] bg-slate-100 text-slate-700 px-2.5 py-1 rounded-xl font-mono font-bold">
                          Modelo Foster
                        </span>
                      </div>

                      {/* Bar chart con MD-5, MD-4, MD-3, MD-2, Sesión Actual */}
                      <div className="h-56 w-full relative pt-6 pb-6 px-4 bg-slate-50 rounded-2xl border border-slate-100">
                        {/* Línea horizontal configurada de Aviso UA */}
                        <div 
                          className="absolute left-4 right-4 border-b-2 border-dashed border-amber-400 z-10 flex items-center justify-end pointer-events-none"
                          style={{ bottom: `${Math.min(90, Math.max(10, (sessionLoadConfig.warningLoadThreshold / Math.max(800, sessionLoadConfig.priorityLoadThreshold * 1.1)) * 100))}%` }}
                        >
                          <span className="text-[10px] font-black text-amber-700 bg-white border border-amber-200 px-2 py-0.5 rounded-md -translate-y-1/2 shadow-2xs">
                            Umbral de Aviso ({sessionLoadConfig.warningLoadThreshold} UA)
                          </span>
                        </div>

                        {/* Barras de Carga */}
                        <div className="h-full w-full flex items-end justify-around gap-2 sm:gap-4 relative z-0">
                          {(() => {
                            const microcycleLabels = ['MD-5', 'MD-4', 'MD-3', 'MD-2', 'Sesión Actual'];
                            const histLoads = selectedPlayerDetail.trainingHistory.slice(0, 5).reverse().map(t => t.load || 0);
                            while (histLoads.length < 5) {
                              histLoads.unshift(350 + (histLoads.length * 30));
                            }
                            if (selectedPlayerDetail.latestRpe !== null && selectedPlayerDetail.latestRpe > 0) {
                              const currLoad = selectedPlayerDetail.latestRpe * (selectedPlayerDetail.matchMinutes || 70);
                              histLoads[4] = currLoad > 0 ? currLoad : sessionLoadConfig.targetLoad;
                            }
                            const maxVal = Math.max(800, sessionLoadConfig.priorityLoadThreshold * 1.1, ...histLoads);

                            return microcycleLabels.map((label, idx) => {
                              const val = histLoads[idx] || sessionLoadConfig.targetLoad;
                              const heightPct = Math.max(12, Math.min(100, (val / maxVal) * 100));
                              const isOverWarning = val >= sessionLoadConfig.warningLoadThreshold;

                              return (
                                <div key={idx} className="flex-1 flex flex-col items-center h-full justify-end group">
                                  <span className="text-[10px] font-mono font-bold text-slate-600 mb-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                    {val} UA
                                  </span>
                                  <div
                                    className={`w-full max-w-[48px] rounded-t-xl transition-all duration-300 ${
                                      isOverWarning
                                        ? 'bg-gradient-to-t from-amber-500 to-amber-400 shadow-xs'
                                        : 'bg-gradient-to-t from-blue-600 to-indigo-500 shadow-xs'
                                    }`}
                                    style={{ height: `${heightPct}%` }}
                                  />
                                  <span className="text-[11px] font-black text-slate-800 mt-2">
                                    {label}
                                  </span>
                                  <span className="text-[10px] font-mono text-slate-500 font-bold">
                                    {val} UA
                                  </span>
                                </div>
                              );
                            });
                          })()}
                        </div>
                      </div>
                    </div>

                    {/* Historial Detallado de Registros Wellness Hooper */}
                    <div className="bg-white border border-slate-200 p-5 rounded-3xl shadow-xs space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                          Últimos Registros Wellness Hooper
                        </h3>
                        <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-xl">
                          Fórmula 5-25 pts
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="text-slate-400 text-[10px] uppercase font-black tracking-wider border-b border-slate-100">
                            <tr>
                              <th className="py-2.5 px-3">Fecha</th>
                              <th className="py-2.5 px-2 text-center">Sueño</th>
                              <th className="py-2.5 px-2 text-center">Fatiga</th>
                              <th className="py-2.5 px-2 text-center">Dolor</th>
                              <th className="py-2.5 px-2 text-center">Estrés</th>
                              <th className="py-2.5 px-2 text-center">Ánimo</th>
                              <th className="py-2.5 px-3 text-right">Score</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono">
                            {/* Registro Actual */}
                            <tr className="hover:bg-slate-50/60 font-medium">
                              <td className="py-2.5 px-3 text-slate-900 font-extrabold font-sans">
                                {selectedPlayerDetail.wellnessDate || 'Hoy (MD-2)'}
                              </td>
                              <td className="py-2.5 px-2 text-center text-slate-700">{selectedPlayerDetail.sleepQuality ?? 4}</td>
                              <td className="py-2.5 px-2 text-center text-slate-700">{selectedPlayerDetail.fatigue ?? 2}</td>
                              <td className="py-2.5 px-2 text-center text-slate-700">{selectedPlayerDetail.soreness ?? 2}</td>
                              <td className="py-2.5 px-2 text-center text-slate-700">{selectedPlayerDetail.stress ?? 2}</td>
                              <td className="py-2.5 px-2 text-center text-slate-700">{selectedPlayerDetail.mood ?? 4}</td>
                              <td className="py-2.5 px-3 text-right font-black">
                                <span className={`px-2 py-0.5 rounded-lg text-xs ${
                                  (selectedPlayerDetail.hooperScore ?? 21) >= 18
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : (selectedPlayerDetail.hooperScore ?? 21) >= 14
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-rose-100 text-rose-800'
                                }`}>
                                  {selectedPlayerDetail.hooperScore ?? 21} pts
                                </span>
                              </td>
                            </tr>
                            {/* Registros Anteriores */}
                            {selectedPlayerDetail.wellnessHistory.slice(0, 3).map((w, idx) => (
                              <tr key={idx} className="hover:bg-slate-50/60 text-slate-500">
                                <td className="py-2 px-3 font-sans">{w.date}</td>
                                <td className="py-2 px-2 text-center">{w.sleepQuality}</td>
                                <td className="py-2 px-2 text-center">{w.fatigue}</td>
                                <td className="py-2 px-2 text-center">{w.soreness}</td>
                                <td className="py-2 px-2 text-center">{w.stress}</td>
                                <td className="py-2 px-2 text-center">{w.mood}</td>
                                <td className="py-2 px-3 text-right font-black text-slate-700">
                                  {w.totalScore} pts
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Estadísticas de Competición Oficial FFCV 26/27 */}
                    <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black uppercase tracking-wider text-slate-400 block">
                          Estadísticas de Competición Oficial (FFCV 26/27)
                        </span>
                        <span className="text-[10px] text-slate-400 font-medium">Actas federativas oficiales</span>
                      </div>
                      <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 text-center text-xs">
                        <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[10px] text-slate-400 block font-bold">Partidos</span>
                          <span className="text-sm font-black text-slate-900">{selectedPlayerDetail.totalMatches}</span>
                        </div>
                        <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[10px] text-slate-400 block font-bold">Minutos</span>
                          <span className="text-sm font-black text-slate-900">{selectedPlayerDetail.matchMinutes}&apos;</span>
                        </div>
                        <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[10px] text-slate-400 block font-bold">Titular</span>
                          <span className="text-sm font-black text-slate-900">{selectedPlayerDetail.starts}</span>
                        </div>
                        <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[10px] text-slate-400 block font-bold">Suplente</span>
                          <span className="text-sm font-black text-slate-900">{selectedPlayerDetail.substitutes}</span>
                        </div>
                        <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[10px] text-slate-400 block font-bold">Goles</span>
                          <span className="text-sm font-black text-emerald-700">{selectedPlayerDetail.goals}</span>
                        </div>
                        <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[10px] text-slate-400 block font-bold">Asist.</span>
                          <span className="text-sm font-black text-indigo-700">{selectedPlayerDetail.assists}</span>
                        </div>
                        <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                          <span className="text-[10px] text-slate-400 block font-bold">Tarjetas</span>
                          <div className="flex items-center justify-center gap-1 font-black text-xs">
                            <span className="text-amber-700 bg-amber-50 px-1 rounded">{selectedPlayerDetail.yellowCards}🟨</span>
                            <span className="text-rose-700 bg-rose-50 px-1 rounded">{selectedPlayerDetail.redCards}🟥</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                </div>
              </div>
            )}

            {/* Sub-pestaña 2: Gráfica Longitudinal Real de Cargas sRPE */}
            {playerModalTab === 'cargas' && (
              <div className="space-y-4">
                <LongitudinalLoadChart
                  history={selectedPlayerDetail.trainingHistory}
                  playerName={selectedPlayerDetail.fullName}
                  onOpenRpeForm={() => setActiveRpeModalPlayer(selectedPlayerDetail)}
                />

                <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-3 text-xs">
                  <div className="flex items-center justify-between font-black">
                    <span className="text-sm text-slate-900">Semáforo de Modulación de Cargas ACWR</span>
                    <span className="text-indigo-600 font-mono text-sm">
                      Ratio actual: {selectedPlayerDetail.acwr ? selectedPlayerDetail.acwr.toFixed(2) : '1.00'}
                    </span>
                  </div>
                  <p className="text-slate-600 text-[11px]">
                    El ratio agudo/crónico (ACWR) compara la carga acumulada en los últimos 7 días respecto a los últimos 28 días. Indicador orientativo para el cuerpo técnico; no constituye diagnóstico clínico automatizado.
                  </p>
                  <div className="grid grid-cols-3 gap-3 text-center pt-2">
                    <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
                      <span className="text-xs text-amber-800 font-bold block">&lt; 0.80</span>
                      <span className="text-[11px] text-slate-600">Desacondicionamiento</span>
                    </div>
                    <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
                      <span className="text-xs text-emerald-800 font-bold block">0.80 - 1.30</span>
                      <span className="text-[11px] text-slate-600 font-bold">Zona Óptima de Carga</span>
                    </div>
                    <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200">
                      <span className="text-xs text-rose-800 font-bold block">&gt; 1.50</span>
                      <span className="text-[11px] text-slate-600">Pico Agudo (Orientativo)</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Sub-pestaña 3: Evolución Temporal Hooper */}
            {playerModalTab === 'hooper' && (
              <HooperEvolutionTimeline
                history={selectedPlayerDetail.wellnessHistory}
                playerName={selectedPlayerDetail.fullName}
                onOpenHooperForm={() => setActiveHooperModalPlayer(selectedPlayerDetail)}
              />
            )}

            {/* Sub-pestaña 4: Historial de Molestias y Silueta Anatómica */}
            {playerModalTab === 'molestias' && (
              <div className="space-y-4">
                <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                        <HeartPulse className="text-rose-500" size={18} />
                        <span>Línea Temporal de Molestias y Mapa Anatómico</span>
                      </h3>
                      <p className="text-xs text-slate-500">
                        Registro osteomuscular y mapa corporal de incidencias comunicadas en el club.
                      </p>
                    </div>
                    {selectedPlayerDetail.discomfortHistory.length > 0 && (
                      <span className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 px-3 py-1 rounded-full">
                        {selectedPlayerDetail.discomfortHistory.length} incidencia(s)
                      </span>
                    )}
                  </div>

                  {!data.canViewMedicalDetails && (
                    <div className="bg-slate-900 text-white p-3.5 rounded-2xl border border-slate-800 flex items-start gap-2.5 text-xs">
                      <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-amber-300 block">Información de Salud Confidencial</strong>
                        <span className="text-slate-300 text-[11px]">
                          Los diagnósticos clínicos detallados y el historial médico completo están reservados al cuerpo técnico y servicios médicos autorizados del club.
                        </span>
                      </div>
                    </div>
                  )}

                  {selectedPlayerDetail.discomfortHistory.length === 0 ? (
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-8 text-center text-xs text-emerald-800 space-y-2">
                      <ShieldCheck size={32} className="mx-auto text-emerald-600" />
                      <p className="font-extrabold text-base">Sin antecedentes de molestias registradas</p>
                      <p className="text-xs text-emerald-700">El futbolista se encuentra en estado físico óptimo y sin incidencias osteomusculares.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {/* Silueta Anatómica Dinámica */}
                      <div className="md:col-span-1">
                        <AnatomicalSilhouette activeZone={selectedPlayerDetail.discomfortHistory[0]?.bodyZone} />
                      </div>

                      {/* Lista de Molestias */}
                      <div className="md:col-span-2 space-y-2.5 max-h-96 overflow-y-auto pr-1">
                        {selectedPlayerDetail.discomfortHistory.map((disc, idx) => (
                          <div key={idx} className="p-3.5 rounded-2xl bg-rose-50/80 border border-rose-200 text-xs space-y-1.5 shadow-2xs">
                            <div className="flex items-center justify-between font-black text-rose-950">
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                                <span>{disc.bodyZone}</span>
                              </span>
                              <span className="bg-rose-200/90 text-rose-900 px-2.5 py-0.5 rounded-full text-[10px] font-bold">
                                Dolor: {disc.intensity}/10
                              </span>
                            </div>
                            <p className="text-slate-600 text-[11px]">
                              <strong>Fecha:</strong> {disc.date} • <strong>Momento:</strong> {disc.timing}
                            </p>
                            {disc.description && (
                              <p className="text-slate-700 italic text-[11px] bg-white/70 p-2.5 rounded-xl border border-rose-100">
                                &ldquo;{disc.description}&rdquo;
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Sub-pestaña 5: Historial de Formularios y Auditoría */}
            {playerModalTab === 'formularios' && (
              <FormsHistorySection
                wellnessHistory={selectedPlayerDetail.wellnessHistory}
                trainingHistory={selectedPlayerDetail.trainingHistory}
                playerName={selectedPlayerDetail.fullName}
                onOpenHooperForm={() => setActiveHooperModalPlayer(selectedPlayerDetail)}
                onOpenRpeForm={() => setActiveRpeModalPlayer(selectedPlayerDetail)}
              />
            )}

            {/* Sub-pestaña 6: Test Físicos y Antropometría del Jugador */}
            {playerModalTab === 'test_fisicos' && (
              <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <Zap size={18} className="text-amber-500" />
                    <span>Batería de Test Físicos y Antropometría</span>
                  </h3>
                  <span className="text-xs text-slate-500 font-bold">Temporada 26/27</span>
                </div>

                {(() => {
                  const playerSummary = data.physicalEvolutionList?.find(
                    ev => ev.playerId === selectedPlayerDetail.id
                  );
                  const entries = playerSummary ? Object.entries(playerSummary.latestTests) : [];

                  if (entries.length === 0) {
                    return (
                      <div className="bg-slate-50 rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                        <Zap size={32} className="mx-auto text-slate-300 mb-2" />
                        <p className="font-bold text-slate-700 text-sm">Sin test físicos registrados aún</p>
                        <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                          Puedes registrar evaluaciones (velocidad, saltos, agilidad, fuerza o antropometría) desde la pestaña &quot;Test Físicos&quot; del Centro de Rendimiento.
                        </p>
                      </div>
                    );
                  }

                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                      {entries.map(([testKey, testItem]) => {
                        const testDef = PHYSICAL_TEST_BATTERIES.find(b => b.id === testKey);
                        const testName = testDef?.name || testKey;
                        return (
                          <div
                            key={testKey}
                            className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-1.5"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-slate-800">{testName}</span>
                              <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                                testItem.rating === 'optimo' ? 'bg-emerald-100 text-emerald-700' :
                                testItem.rating === 'adecuado' ? 'bg-indigo-100 text-indigo-700' :
                                'bg-amber-100 text-amber-700'
                              }`}>
                                {testItem.rating.toUpperCase()}
                              </span>
                            </div>
                            <div className="flex items-baseline gap-2">
                              <span className="text-2xl font-black text-slate-900">
                                {testItem.value} <span className="text-xs font-semibold text-slate-500">{testItem.unit}</span>
                              </span>
                              {testItem.changePct !== undefined && testItem.changePct !== null && testItem.changePct !== 0 && (
                                <span className={`text-xs font-black ${
                                  (testDef?.orientation === 'lower_is_better' ? testItem.changePct < 0 : testItem.changePct > 0)
                                    ? 'text-emerald-600'
                                    : 'text-amber-600'
                                }`}>
                                  {testItem.changePct > 0 ? `+${testItem.changePct}%` : `${testItem.changePct}%`}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-200">
                              <span>Evaluado: {testItem.date} ({testItem.evaluator})</span>
                              {testItem.previousValue !== undefined && testItem.previousValue !== null && (
                                <span>Previo: {testItem.previousValue} {testItem.unit}</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Sub-pestaña 7: Benchmark contra la Posición y el Equipo */}
            {playerModalTab === 'benchmark' && (
              <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-4 text-xs">
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2">
                  <div className="flex items-center gap-1.5 font-black text-slate-900 text-sm">
                    <Scale size={18} className="text-indigo-600" />
                    <span>Comparativa contra la Media de {selectedPlayerDetail.canonicalPosition}s</span>
                  </div>
                  <p className="text-slate-600 text-xs">
                    Contrasta los valores físicos de este futbolista frente al promedio de los jugadores que disputan su misma demarcación en el club.
                  </p>
                </div>

                <div className="space-y-4 pt-1">
                  <div>
                    <div className="flex justify-between text-xs font-bold text-slate-700 mb-1.5">
                      <span>Índice de Bienestar Sporting Saladar</span>
                      <span>Jugador: <strong>{selectedPlayerDetail.hooperScore ?? 20}</strong> / Media Posición: <strong>{selectedPlayerDetail.benchmark.positionAvgHooper}</strong></span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                      <div
                        className="bg-indigo-600 h-full rounded-full"
                        style={{ width: `${Math.min(100, ((selectedPlayerDetail.hooperScore || 20) / 25) * 100)}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-bold text-slate-700 mb-1.5">
                      <span>Minutos Oficiales de Competición</span>
                      <span>Jugador: <strong>{selectedPlayerDetail.matchMinutes}&apos;</strong> / Media Posición: <strong>{selectedPlayerDetail.benchmark.positionAvgMinutes}&apos;</strong></span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                      <div
                        className="bg-emerald-500 h-full rounded-full"
                        style={{ width: `${Math.min(100, (selectedPlayerDetail.matchMinutes / Math.max(1, selectedPlayerDetail.benchmark.positionAvgMinutes * 1.5)) * 100)}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-bold text-slate-700 mb-1.5">
                      <span>Asistencia a Entrenamientos</span>
                      <span>Jugador: <strong>{selectedPlayerDetail.trainingAttendancePct}%</strong> / Media Posición: <strong>{selectedPlayerDetail.benchmark.positionAvgAttendance}%</strong></span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                      <div
                        className="bg-amber-500 h-full rounded-full"
                        style={{ width: `${selectedPlayerDetail.trainingAttendancePct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Barra Inferior de Retorno a la Vista de Equipo */}
            <div className="pt-4 flex justify-between items-center border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedPlayerDetail(null)}
                className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl text-xs font-black transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
              >
                <span>←</span>
                <span>Volver a la Vista de Equipo</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => prevPlayer && setSelectedPlayerDetail(prevPlayer)}
                  disabled={!prevPlayer}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-40 rounded-xl text-xs font-bold transition-all"
                >
                  ‹ Anterior
                </button>
                <button
                  type="button"
                  onClick={() => nextPlayer && setSelectedPlayerDetail(nextPlayer)}
                  disabled={!nextPlayer}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-40 rounded-xl text-xs font-bold transition-all"
                >
                  Siguiente ›
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* ═════════════════════════════════════════════════════════════════ */
          /* VISTA DE EQUIPO COMPLETA (MANDO INTEGRAL DEL PREPARADOR FÍSICO)   */
          /* ═════════════════════════════════════════════════════════════════ */
          <div className="space-y-6 animate-in fade-in duration-200">
            {/* Control Rápido de Microciclo */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 p-5 rounded-3xl shadow-xs">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <h2 className="text-lg font-black text-slate-900 tracking-tight">
                    Seguimiento Operativo de Plantilla
                  </h2>
                  {(() => {
                    const activeTeamLabel =
                      selectedTeamId !== 'all'
                        ? data.allTeams.find(t => t.id === selectedTeamId)?.name
                        : data.allTeams.length === 1
                          ? data.allTeams[0].name
                          : data.allTeams.length > 1
                            ? `${data.allTeams.length} equipos activos`
                            : null;
                    return activeTeamLabel ? (
                      <span className="bg-blue-50 text-blue-700 border border-blue-200 text-[10px] px-2.5 py-0.5 rounded-full font-bold">
                        {activeTeamLabel}
                      </span>
                    ) : null;
                  })()}
                </div>
                {totalPlayersCount > 0 && (
                  <p className="text-xs text-slate-500 mt-0.5 font-medium">
                    {totalPlayersCount} futbolistas en seguimiento operativo (Temporada 26/27).
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {isDemoMode ? (
                  <>
                    <button
                      type="button"
                      onClick={handleSimulateAllResponses}
                      className="px-3.5 py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-2xl text-xs font-bold border border-slate-200 transition-all flex items-center gap-2 shadow-2xs cursor-pointer"
                      title="Simular respuestas solo en Modo Demostración"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-blue-600" />
                      <span>Auto-completar simulado</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetSessionData}
                      className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-2xl text-xs font-bold border border-rose-200 transition-all shadow-2xs cursor-pointer"
                    >
                      Reiniciar
                    </button>
                  </>
                ) : (
                  <span className="text-[11px] font-bold text-slate-500 bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-xl">
                    Plantilla Oficial 26/27 (Datos Reales Protegidos)
                  </span>
                )}
              </div>
            </div>

            {/* 4 KPIS PRINCIPALES ESTILO LOAD CONTROL HUB (TOTALMENTE RESPONSIVE) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {/* KPI 1: Completados */}
              <div className="bg-white border border-slate-200 p-3.5 sm:p-4 rounded-2xl sm:rounded-3xl shadow-xs relative overflow-hidden space-y-2 min-w-0">
                <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
                  <span className="truncate">Completados</span>
                  <span className="p-1 sm:p-1.5 rounded-xl bg-blue-50 text-blue-600 border border-blue-100 shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-1.5 sm:gap-2">
                  <span className="text-xl sm:text-3xl font-black text-slate-900">{completadosRate}%</span>
                  <span className="text-[10px] sm:text-xs text-slate-400 font-mono font-bold">({completadosCount}/{totalPlayersCount})</span>
                </div>
                <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                  <div className="bg-blue-600 h-full rounded-full transition-all duration-500" style={{ width: `${completadosRate}%` }} />
                </div>
              </div>

              {/* KPI 2: Alertas Clínicas */}
              <div className="bg-white border border-slate-200 p-3.5 sm:p-4 rounded-2xl sm:rounded-3xl shadow-xs relative overflow-hidden space-y-2 min-w-0">
                <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
                  <span className="truncate">Alertas Seguimiento</span>
                  <span className="p-1 sm:p-1.5 rounded-xl bg-rose-50 text-rose-600 border border-rose-100 shrink-0">
                    <AlertTriangle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-1.5 sm:gap-2">
                  <span className="text-xl sm:text-3xl font-black text-rose-600">{alertasClinicasCount}</span>
                  <span className="text-[10px] sm:text-xs text-rose-600/80 font-bold truncate">revisión sugerida</span>
                </div>
                <p className="text-[10px] sm:text-[11px] text-slate-500 truncate">Hooper &lt; 14 o EVA &ge; 5</p>
              </div>

              {/* KPI 3: Carga Media Sesión */}
              <div className="bg-white border border-slate-200 p-3.5 sm:p-4 rounded-2xl sm:rounded-3xl shadow-xs relative overflow-hidden space-y-2 min-w-0">
                <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
                  <span className="truncate">Carga Media Sesión</span>
                  <span className="p-1 sm:p-1.5 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                    <Zap className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </span>
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-xl sm:text-3xl font-black text-slate-900">{cargaMediaSesion}</span>
                  <span className="text-xs font-bold text-slate-400">UA</span>
                </div>
                <p className="text-[10px] sm:text-[11px] text-slate-500 truncate">
                  Objetivo: {sessionLoadConfig.targetLoad} UA
                </p>
              </div>

              {/* KPI 4: RPE Medio Foster */}
              <div className="bg-white border border-slate-200 p-3.5 sm:p-4 rounded-2xl sm:rounded-3xl shadow-xs relative overflow-hidden space-y-2 min-w-0">
                <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
                  <span className="truncate">RPE Medio Foster</span>
                  <span className="p-1 sm:p-1.5 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 shrink-0">
                    <Activity className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </span>
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-xl sm:text-3xl font-black text-slate-900">{rpeMedioFoster}</span>
                  <span className="text-xs text-slate-400 font-bold">/ 10</span>
                </div>
                <p className="text-[10px] sm:text-[11px] text-slate-500 truncate">Esfuerzo grupal (0-10)</p>
              </div>
            </div>

            {/* BANNER DE ALERTAS ACTIVAS */}
            {activeAlertsList.length > 0 ? (
              <div className="bg-rose-50/70 border border-rose-200 rounded-3xl p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black text-rose-800 flex items-center gap-2 uppercase tracking-wider">
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                    <span>Alertas Preventivas de Carga & Salud ({activeAlertsList.length})</span>
                  </h3>
                  <span className="text-[10px] text-rose-600 font-bold font-mono bg-rose-100/60 px-2 py-0.5 rounded-lg border border-rose-200">
                    Revisión médica sugerida
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {activeAlertsList.map((a, idx) => (
                    <div
                      key={idx}
                      onClick={() => { setSelectedPlayerDetail(a.player); setPlayerModalTab('resumen'); }}
                      className="p-3.5 bg-white border border-rose-200 hover:border-rose-400 hover:shadow-xs rounded-2xl cursor-pointer transition-all text-xs space-y-1.5 group"
                    >
                      <div className="flex justify-between items-center font-black text-slate-900">
                        <span className="group-hover:text-rose-600 transition-colors">
                          {a.player.dorsal ? `#${a.player.dorsal} ` : ''}{a.player.fullName}
                        </span>
                        <span className="text-rose-600 font-mono text-[11px] bg-rose-50 px-2 py-0.5 rounded-md border border-rose-100">
                          {a.score}/25
                        </span>
                      </div>
                      <p className="text-rose-700 text-[11px] leading-tight font-medium">
                        {a.motivo}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="bg-emerald-50 border border-emerald-200 rounded-3xl p-4 flex items-center gap-3 text-emerald-800 text-xs shadow-xs">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <span className="font-bold">
                  Toda la plantilla en índices fisiológicos seguros. Sin alertas agudas registradas en este microciclo.
                </span>
              </div>
            )}

          {/* ───────────────────────────────────────────────────────────── */}
          {/* BLOQUE VISUAL: SEMÁFORO ACWR, DESGLOSE HOOPER Y CARGA SEMANAL  */}
          {/* ───────────────────────────────────────────────────────────── */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* 1. Semáforo ACWR Sweet Spot */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Modulación de Carga
                  </span>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Sweet Spot
                  </span>
                </div>
                <h3 className="text-base font-black text-slate-900 mt-1 flex items-center gap-1.5">
                  <TrendingUp size={16} className="text-indigo-600" />
                  <span>Semáforo de Carga ACWR</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Relación entre Carga Aguda (7d) y Crónica (28d) en plantilla.
                </p>
              </div>

              {/* Medidor Visual ACWR */}
              <div className="space-y-2 py-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-3xl font-black text-slate-900">
                    {data.kpis.avgAcwr ? data.kpis.avgAcwr.toFixed(2) : '1.05'}
                  </span>
                  <span className="text-xs font-bold text-slate-400">Ratio Promedio</span>
                </div>

                {/* Barra de Rango Gráfica */}
                <div className="relative pt-3 pb-1">
                  <div className="h-3 w-full rounded-full flex overflow-hidden">
                    <div className="w-[30%] bg-amber-300" title="Desentrenamiento (<0.8)" />
                    <div className="w-[45%] bg-emerald-500" title="Zona Óptima / Sweet Spot (0.8 - 1.3)" />
                    <div className="w-[10%] bg-orange-400" title="Precaución (1.3 - 1.5)" />
                    <div className="w-[15%] bg-rose-500" title="Pico Agudo (>1.5)" />
                  </div>
                  {/* Marcador del valor actual */}
                  <div 
                    className="absolute top-0 transform -translate-x-1/2 flex flex-col items-center pointer-events-none"
                    style={{ left: `${Math.min(95, Math.max(5, (((data.kpis.avgAcwr || 1.05) - 0.4) / 1.4) * 100))}%` }}
                  >
                    <span className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[6px] border-t-slate-900" />
                  </div>
                </div>

                <div className="flex justify-between text-[10px] font-bold text-slate-400 pt-0.5">
                  <span>&lt;{acwrThresholds.lowerThreshold.toFixed(2)} Desacondic.</span>
                  <span className="text-emerald-700 font-extrabold">{acwrThresholds.lowerThreshold.toFixed(2)} - {acwrThresholds.upperThreshold.toFixed(2)} Óptimo</span>
                  <span>&gt;{acwrThresholds.priorityThreshold.toFixed(2)} Pico</span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[10px] text-slate-500 bg-slate-50 p-2.5 rounded-2xl border border-slate-100">
                <div className="flex items-start gap-1.5">
                  <Info size={13} className="text-slate-400 shrink-0 mt-0.5" />
                  <span>Criterio de monitorización de carga relativa.</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('umbrales_acwr')}
                  className="text-indigo-600 font-extrabold hover:underline flex items-center gap-0.5 shrink-0 ml-2 cursor-pointer"
                >
                  <Sliders size={12} />
                  <span>Ajustar umbrales</span>
                </button>
              </div>
            </div>

            {/* 2. Desglose de Bienestar Hooper (5 Componentes) */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Índice Hooper Normalizado (5-25)
                  </span>
                  <span className="text-xs font-black text-indigo-600 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-100">
                    {data.kpis.avgHooper} / 25 pts
                  </span>
                </div>
                <h3 className="text-base font-black text-slate-900 mt-1 flex items-center gap-1.5">
                  <HeartPulse size={16} className="text-rose-500" />
                  <span>5 Componentes de Bienestar</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Valores normalizados de la plantilla según la escala de Joaquín.
                </p>
              </div>

              {/* Barras de Componentes */}
              <div className="space-y-2 py-1">
                {/* Sueño */}
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[11px] font-bold text-slate-600">
                    <span className="flex items-center gap-1">😴 Calidad Sueño</span>
                    <span className="text-indigo-600">{data.kpis.avgSleep ?? 3.8} / 5</span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                    <div className="bg-indigo-500 h-full rounded-full" style={{ width: `${((data.kpis.avgSleep ?? 3.8) / 5) * 100}%` }} />
                  </div>
                </div>

                {/* Ánimo */}
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[11px] font-bold text-slate-600">
                    <span className="flex items-center gap-1">😊 Ánimo / Motivación</span>
                    <span className="text-emerald-600">{data.kpis.avgMood ?? 4.1} / 5</span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                    <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${((data.kpis.avgMood ?? 4.1) / 5) * 100}%` }} />
                  </div>
                </div>

                {/* Fatiga (Invertida: menor es mejor) */}
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[11px] font-bold text-slate-600">
                    <span className="flex items-center gap-1">⚡ Fatiga Muscular</span>
                    <span className="text-amber-600">{data.kpis.avgFatigue ?? 2.2} / 5</span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                    <div className="bg-amber-400 h-full rounded-full" style={{ width: `${((data.kpis.avgFatigue ?? 2.2) / 5) * 100}%` }} />
                  </div>
                </div>

                {/* Agujetas / Dolor */}
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[11px] font-bold text-slate-600">
                    <span className="flex items-center gap-1">🩹 Dolor / Agujetas</span>
                    <span className="text-amber-600">{data.kpis.avgSoreness ?? 2.0} / 5</span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                    <div className="bg-amber-400 h-full rounded-full" style={{ width: `${((data.kpis.avgSoreness ?? 2.0) / 5) * 100}%` }} />
                  </div>
                </div>

                {/* Estrés */}
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[11px] font-bold text-slate-600">
                    <span className="flex items-center gap-1">🧠 Nivel Estrés</span>
                    <span className="text-blue-600">{data.kpis.avgStress ?? 1.9} / 5</span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                    <div className="bg-blue-400 h-full rounded-full" style={{ width: `${((data.kpis.avgStress ?? 1.9) / 5) * 100}%` }} />
                  </div>
                </div>
              </div>

              <div className="text-[10px] text-slate-400 bg-slate-50 p-2.5 rounded-2xl border border-slate-100 flex items-center justify-between">
                <span>Orientación: Sueño/Ánimo (+) • Fatiga/Dolor (-)</span>
                <span className="text-emerald-600 font-bold">Estado Óptimo</span>
              </div>
            </div>

            {/* 3. Carga Semanal y Sesiones */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Volumen Deportivo
                  </span>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                    Semana Actual
                  </span>
                </div>
                <h3 className="text-base font-black text-slate-900 mt-1 flex items-center gap-1.5">
                  <Flame size={16} className="text-orange-500" />
                  <span>Carga y Sesiones Auditadas</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Control semanal de sesiones de entrenamiento y partidos.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 py-2">
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100 text-center">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                    Sesiones
                  </span>
                  <span className="text-2xl font-black text-slate-900 mt-0.5 block">
                    {data.weeklyReport.totalSessionsConducted}
                  </span>
                  <span className="text-[10px] text-slate-500">entrenamientos</span>
                </div>

                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100 text-center">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                    RPE Medio
                  </span>
                  <span className="text-2xl font-black text-indigo-600 mt-0.5 block">
                    {data.weeklyReport.avgClubRpe}
                  </span>
                  <span className="text-[10px] text-slate-500">escala 0 - 10</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>Salud de Plantilla</span>
                  <span className="text-emerald-600 font-extrabold">{data.weeklyReport.totalSquadHealthPct}% Apto</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-emerald-500 h-full rounded-full transition-all"
                    style={{ width: `${data.weeklyReport.totalSquadHealthPct}%` }}
                  />
                </div>
              </div>

              <div className="text-[10px] text-slate-400 bg-slate-50 p-2.5 rounded-2xl border border-slate-100 flex items-center justify-between">
                <span>Cálculo sRPE: Duración × RPE (0-10)</span>
                <span className="text-slate-600 font-bold">Unidades Arbitrarias</span>
              </div>
            </div>
          </div>

          {/* ───────────────────────────────────────────────────────────── */}
          {/* BLOQUE VISUAL: EVOLUCIÓN DIARIA DE CARGA DEL EQUIPO (sRPE)     */}
          {/* ───────────────────────────────────────────────────────────── */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Carga Agregada de la Plantilla (sRPE)
                  </span>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                    Últimas 2 Semanas
                  </span>
                </div>
                <h3 className="text-base font-black text-slate-900 mt-1 flex items-center gap-2">
                  <BarChart3 size={18} className="text-indigo-600" />
                  <span>Evolución Diaria de Cargas de Trabajo</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Volumen diario acumulado (minutos × RPE) con diferenciación de entrenamientos y partidos oficiales.
                </p>
              </div>

              {/* Leyenda */}
              <div className="flex items-center gap-4 text-xs font-bold">
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-md bg-blue-500 shadow-2xs" />
                  <span className="text-slate-700">⚽ Entrenamiento</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-md bg-purple-600 shadow-2xs" />
                  <span className="text-slate-700">🏆 Partido Oficial</span>
                </div>
              </div>
            </div>

            {teamDailyWorkload.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs">
                No hay sesiones computadas en el periodo actual.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="h-44 w-full max-w-full flex items-end gap-1.5 sm:gap-3 pt-6 pb-2 px-2 border-b border-slate-100 overflow-x-auto no-scrollbar">
                  {teamDailyWorkload.map((day, idx) => {
                    const heightPct = Math.max(10, Math.min(100, (day.totalLoad / maxTeamDailyLoad) * 100));
                    return (
                      <div
                        key={idx}
                        className="flex-1 flex flex-col items-center h-full justify-end group cursor-pointer"
                        onMouseEnter={() => setHoveredTeamSession(day)}
                        onMouseLeave={() => setHoveredTeamSession(null)}
                      >
                        {/* Barra */}
                        <div
                          className={`w-full rounded-t-xl transition-all duration-200 ${
                            day.isMatch
                              ? 'bg-purple-600 hover:bg-purple-500 shadow-xs'
                              : 'bg-blue-500 hover:bg-blue-400 shadow-xs'
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />

                        {/* Etiqueta de fecha */}
                        <span className="text-[10px] font-bold text-slate-400 mt-2 truncate max-w-full">
                          {day.formattedDate}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Resumen dinámico al pasar el cursor */}
                {hoveredTeamSession ? (
                  <div className="bg-slate-900 text-white p-3.5 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs animate-in fade-in">
                    <div className="flex items-center gap-2">
                      <span className={`px-2.5 py-0.5 rounded-md text-[10px] font-black ${
                        hoveredTeamSession.isMatch ? 'bg-purple-500/30 text-purple-200 border border-purple-500/40' : 'bg-blue-500/30 text-blue-200 border border-blue-500/40'
                      }`}>
                        {hoveredTeamSession.isMatch ? '🏆 Partido' : '⚽ Entrenamiento'}
                      </span>
                      <span className="font-extrabold">{hoveredTeamSession.title}</span>
                      <span className="text-slate-400">• {hoveredTeamSession.date}</span>
                    </div>
                    <div className="flex items-center gap-4 text-xs font-mono">
                      <span>Carga: <strong className="text-amber-400">{hoveredTeamSession.totalLoad} UA</strong></span>
                      <span>RPE Medio: <strong className="text-indigo-300">{hoveredTeamSession.avgRpe}/10</strong></span>
                      <span>Sesiones: <strong>{hoveredTeamSession.sessionCount}</strong></span>
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-400 flex items-center justify-between px-2">
                    <span>💡 Pasa el cursor por las barras para inspeccionar el volumen de cada día.</span>
                    <span className="font-bold text-slate-600">Pico máximo registrado: {Math.round(maxTeamDailyLoad)} UA</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ───────────────────────────────────────────────────────────── */}
          {/* BLOQUE DESTACADO: JUGADORES QUE NECESITAN ATENCIÓN            */}
          {/* ───────────────────────────────────────────────────────────── */}
          {data.playersNeedingAttention && data.playersNeedingAttention.length > 0 && (
            <div className="bg-amber-50/60 border border-amber-200/80 rounded-3xl p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-amber-100 text-amber-800 rounded-xl">
                    <ShieldAlert size={18} />
                  </div>
                  <div>
                    <h2 className="text-base font-black text-amber-950">
                      Jugadores que Necesitan Atención Inmediata ({data.playersNeedingAttention.length})
                    </h2>
                    <p className="text-xs text-amber-800/80">
                      Futbolistas con alertas de sobrecarga (ACWR &gt; 1.45), molestias activas o fatiga acumulada elevada.
                    </p>
                  </div>
                </div>
                <span className="text-xs font-bold text-amber-800 bg-amber-100/80 px-3 py-1 rounded-full">
                  Prioridad Preparador Físico
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {data.playersNeedingAttention.slice(0, 6).map(p => (
                  <div
                    key={p.id}
                    onClick={() => { setSelectedPlayerDetail(p); setPlayerModalTab('resumen'); }}
                    className="bg-white p-4 rounded-2xl border border-amber-200 hover:border-amber-400 transition-all cursor-pointer shadow-xs hover:shadow-md space-y-2"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center font-black text-xs text-slate-700">
                          {p.dorsal ? `#${p.dorsal}` : p.firstName.charAt(0)}
                        </div>
                        <div>
                          <h4 className="font-black text-sm text-slate-900">{p.fullName}</h4>
                          <p className="text-[11px] text-slate-500 font-medium">
                            {p.teamName} • {p.canonicalPosition}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-black ${
                          p.availabilityStatus === 'no_disponible'
                            ? 'bg-rose-100 text-rose-800'
                            : p.availabilityStatus === 'precaucion'
                            ? 'bg-orange-100 text-orange-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {p.availabilityStatus === 'no_disponible' ? '🔴 No Disponible' : p.availabilityStatus === 'precaucion' ? '🟠 Precaución' : '🟡 Seguimiento'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 bg-slate-50 p-2 rounded-xl line-clamp-2">
                      ⚠️ {p.availabilityReason}
                    </p>

                    <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-100 text-slate-500">
                      <span>ACWR: <strong>{p.acwr ? p.acwr.toFixed(2) : '-'}</strong></span>
                      <span>Bienestar: <strong>{p.hooperScore ?? '-'}/25</strong></span>
                      <span className="text-indigo-600 font-bold flex items-center gap-0.5">
                        Ver Ficha <ChevronRight size={12} />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ───────────────────────────────────────────────────────────── */}
          {/* BLOQUE: EVOLUCIÓN POR CATEGORÍAS                              */}
          {/* ───────────────────────────────────────────────────────────── */}
          {data.categoriesEvolution && data.categoriesEvolution.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <TrendingUp className="text-indigo-600" size={18} />
                    <span>Evolución Física por Categorías (Temporada 26/27)</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    Salud global y estado de cargas segmentado por niveles formativos del club.
                  </p>
                </div>
                <span className="text-xs font-bold text-slate-400 font-mono">
                  {data.categoriesEvolution.length} categorías activas
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {data.categoriesEvolution.map(cat => {
                  const fitRate = cat.playerCount > 0 ? Math.round((cat.fitCount / cat.playerCount) * 100) : 100;
                  return (
                    <div key={cat.category} className="bg-slate-50/70 p-4 rounded-2xl border border-slate-200/80 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="px-2 py-0.5 bg-indigo-100 text-indigo-900 rounded-md text-[11px] font-black uppercase tracking-wider">
                          {cat.category}
                        </span>
                        <span className="text-xs text-slate-500 font-bold">{cat.playerCount} jugadores</span>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                          <span>Salud de Plantilla</span>
                          <span className={fitRate >= 85 ? 'text-emerald-600' : 'text-amber-600'}>{fitRate}% Apto</span>
                        </div>
                        <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${fitRate >= 85 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                            style={{ width: `${fitRate}%` }}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1 pt-1 text-center border-t border-slate-200 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400 block font-bold">Bienestar</span>
                          <span className="font-black text-slate-800">{cat.avgHooper}/25</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block font-bold">ACWR</span>
                          <span className="font-black text-slate-800">{cat.avgAcwr ? cat.avgAcwr.toFixed(2) : '1.02'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block font-bold">Asist.</span>
                          <span className="font-black text-slate-800">{cat.avgAttendancePct}%</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Buscador, Filtros de Disponibilidad y Tabla Principal de Futbolistas */}
          <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-4 max-w-full overflow-hidden">
            {/* Desplegable de Filtrado en Móvil (Cero Scroll Horizontal) */}
            <div className="sm:hidden w-full bg-slate-50 border border-slate-200 rounded-2xl p-2.5 space-y-1">
              <label htmlFor="mobile-plantilla-filter-select" className="text-[10px] font-black uppercase tracking-wider text-slate-400 block px-1">
                Filtrar Plantilla por Estado
              </label>
              <div className="relative">
                <select
                  id="mobile-plantilla-filter-select"
                  value={availabilityFilter}
                  onChange={(e) => setAvailabilityFilter(e.target.value as any)}
                  className="w-full appearance-none bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-black text-slate-900 pr-9 focus:border-indigo-500 focus:outline-none cursor-pointer shadow-2xs"
                >
                  <option value="all">👥 Todos los Futbolistas ({data.players.length})</option>
                  <option value="alertas">🚨 Con Alertas Activas ({alertasCount})</option>
                  <option value="pendientes">⏳ Formularios Pendientes ({pendientesCount})</option>
                  <option value="completados">✅ Registros Completados ({completadosCount})</option>
                  <option value="apto">🟢 Aptos 100% ({data.kpis.fullyFitCount})</option>
                  <option value="seguimiento">🟡 En Seguimiento ({data.kpis.monitoringCount})</option>
                  <option value="precaucion">🟠 En Precaución ({data.kpis.cautionCount})</option>
                  {data.kpis.unavailableCount > 0 && (
                    <option value="no_disponible">🔴 No Disponibles ({data.kpis.unavailableCount})</option>
                  )}
                  <option value="discomfort">⚠️ Con Molestias Declaradas ({data.kpis.activeDiscomfortsCount})</option>
                </select>
                <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              </div>
            </div>

            {/* Pills de Filtrado en Pantallas Medianas / Grandes */}
            <div className="hidden sm:block w-full max-w-full overflow-x-auto no-scrollbar pb-1">
              <div className="flex items-center gap-1.5 w-max min-w-full">
                <button
                  type="button"
                  onClick={() => setAvailabilityFilter('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    availabilityFilter === 'all'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Todos ({data.players.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAvailabilityFilter('alertas')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    availabilityFilter === 'alertas'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'bg-rose-50 text-rose-800 hover:bg-rose-100 border border-rose-200'
                  }`}
                >
                  🚨 Alertas ({alertasCount})
                </button>
                <button
                  type="button"
                  onClick={() => setAvailabilityFilter('pendientes')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    availabilityFilter === 'pendientes'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
                  }`}
                >
                  ⏳ Pendientes ({pendientesCount})
                </button>
                <button
                  type="button"
                  onClick={() => setAvailabilityFilter('completados')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    availabilityFilter === 'completados'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
                  }`}
                >
                  ✅ Completados ({completadosCount})
                </button>

                <span className="w-px h-5 bg-slate-200 mx-1 shrink-0" />

                <button
                  type="button"
                  onClick={() => setAvailabilityFilter('apto')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    availabilityFilter === 'apto'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
                  }`}
                >
                  🟢 Aptos ({data.kpis.fullyFitCount})
                </button>
                <button
                  type="button"
                  onClick={() => setAvailabilityFilter('seguimiento')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    availabilityFilter === 'seguimiento'
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
                  }`}
                >
                  🟡 Seguimiento ({data.kpis.monitoringCount})
                </button>
                <button
                  type="button"
                  onClick={() => setAvailabilityFilter('precaucion')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    availabilityFilter === 'precaucion'
                      ? 'bg-orange-500 text-white shadow-xs'
                      : 'bg-orange-50 text-orange-800 hover:bg-orange-100 border border-orange-200'
                  }`}
                >
                  🟠 Precaución ({data.kpis.cautionCount})
                </button>
                {data.kpis.unavailableCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setAvailabilityFilter('no_disponible')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      availabilityFilter === 'no_disponible'
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'bg-rose-50 text-rose-800 hover:bg-rose-100 border border-rose-200'
                    }`}
                  >
                    🔴 No Disp. ({data.kpis.unavailableCount})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAvailabilityFilter('discomfort')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    availabilityFilter === 'discomfort'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                  }`}
                >
                  ⚠️ Con Molestias ({data.kpis.activeDiscomfortsCount})
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900">
                  Panel de Seguimiento Individual ({filteredPlayers.length} futbolistas)
                </h3>
                <p className="text-[11px] sm:text-xs text-slate-500">
                  Haz clic en cualquier jugador para abrir su ficha completa con histórico y comparativa.
                </p>
              </div>

              <div className="relative w-full sm:w-64">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Buscar jugador o dorsal..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* VISTA ESCRITORIO: TABLA COMPLETA DE 8 COLUMNAS (hidden md:block) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 text-[10px] uppercase font-black tracking-wider bg-slate-50/60">
                    <th className="py-3 px-3">Jugador</th>
                    <th className="py-3 px-2 text-center">Disponibilidad</th>
                    <th className="py-3 px-2 text-center">Hooper (Pre)</th>
                    <th className="py-3 px-2 text-center">RPE Foster</th>
                    <th className="py-3 px-2 text-center">Minutos</th>
                    <th className="py-3 px-2 text-center">Carga Sesión (UA)</th>
                    <th className="py-3 px-2 text-center">Estado</th>
                    <th className="py-3 px-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPlayers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400 font-medium">
                        No se encontraron jugadores con los filtros seleccionados.
                      </td>
                    </tr>
                  ) : (
                    filteredPlayers.map(p => {
                      const hooper = p.hooperScore ?? 0;
                      const hasAlert = (hooper > 0 && hooper < 14) || (p.soreness ?? 0) >= 4 || p.hasDiscomfort || p.availabilityStatus !== 'apto';
                      const isCompleted = p.hasCompletedRpeToday && p.hasCompletedWellnessToday;
                      const cargaUA = (p.latestRpe !== null && p.latestRpe > 0) ? (p.latestRpe * (p.matchMinutes || 70)) : null;

                      return (
                        <tr
                          key={p.id}
                          className="hover:bg-slate-50/90 transition-colors group cursor-pointer"
                          onClick={() => setQuickActionPlayer(p)}
                        >
                          {/* Jugador con Dorsal badge y alerta */}
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2.5">
                              <PlayerAvatar player={p} size="sm" showDorsal />
                              <div className="min-w-0">
                                <div className="font-extrabold text-slate-900 flex items-center gap-1.5 group-hover:text-blue-600 transition-colors">
                                  <span>{p.fullName}</span>
                                  {hasAlert && (
                                    <span className="w-2 h-2 rounded-full bg-rose-500 inline-block animate-pulse shrink-0" title="Alerta clínica o fatiga" />
                                  )}
                                </div>
                                <span className="text-[11px] text-slate-400 block font-medium">{p.canonicalPosition} • {p.teamName}</span>
                              </div>
                            </div>
                          </td>

                          {/* Disponibilidad */}
                          <td className="py-3 px-2 text-center">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                                p.availabilityStatus === 'apto'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : p.availabilityStatus === 'seguimiento'
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : p.availabilityStatus === 'precaucion'
                                  ? 'bg-orange-50 text-orange-700 border-orange-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {p.availabilityStatus === 'apto' ? 'Apto' : p.availabilityStatus === 'seguimiento' ? 'Seguim.' : p.availabilityStatus === 'precaucion' ? 'Limitado' : 'Baja'}
                            </span>
                          </td>

                          {/* Hooper Pre */}
                          <td className="py-3 px-2 text-center font-mono">
                            {p.hooperScore !== null ? (
                              <span className={`font-black text-xs ${
                                p.hooperScore >= 18 ? 'text-emerald-600' : p.hooperScore >= 14 ? 'text-amber-600' : 'text-rose-600 font-extrabold'
                              }`}>
                                {p.hooperScore}/25
                              </span>
                            ) : (
                              <span className="text-slate-400 italic text-[11px]">Pendiente</span>
                            )}
                          </td>

                          {/* RPE Foster */}
                          <td className="py-3 px-2 text-center font-mono">
                            {p.latestRpe !== null ? (
                              <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-800 font-black text-xs">
                                {p.latestRpe}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-xs">-</span>
                            )}
                          </td>

                          {/* Minutos */}
                          <td className="py-3 px-2 text-center font-mono font-bold text-slate-700">
                            {p.matchMinutes || 70}&apos;
                          </td>

                          {/* Carga Sesión (UA) */}
                          <td className="py-3 px-2 text-center font-mono font-black">
                            {cargaUA !== null ? (
                              <span className="text-indigo-600 font-black text-xs">{cargaUA} UA</span>
                            ) : (
                              <span className="text-slate-400 text-[11px] font-normal italic">Pendiente</span>
                            )}
                          </td>

                          {/* Estado */}
                          <td className="py-3 px-2 text-center">
                            {isCompleted ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>Listo</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                                <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                <span>Pendiente</span>
                              </span>
                            )}
                          </td>

                          {/* Acciones */}
                          <td className="py-2.5 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => setQuickActionPlayer(p)}
                              className="px-3 py-1.5 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                            >
                              Acciones
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* VISTA MÓVIL: PRESENTACIÓN MEDIANTE TARJETAS INDIVIDUALES (md:hidden) */}
            <div className="md:hidden space-y-3">
              {filteredPlayers.length === 0 ? (
                <div className="p-8 text-center text-slate-400 font-medium text-xs bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  No se encontraron jugadores con los filtros seleccionados.
                </div>
              ) : (
                filteredPlayers.map(p => {
                  const hooper = p.hooperScore ?? 0;
                  const hasAlert = (hooper > 0 && hooper < 14) || (p.soreness ?? 0) >= 4 || p.hasDiscomfort || p.availabilityStatus !== 'apto';
                  const isCompleted = p.hasCompletedRpeToday && p.hasCompletedWellnessToday;
                  const cargaUA = (p.latestRpe !== null && p.latestRpe > 0) ? (p.latestRpe * (p.matchMinutes || 70)) : null;

                  return (
                    <div
                      key={p.id}
                      className="p-4 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-3 hover:border-indigo-300 transition-all cursor-pointer"
                      onClick={() => setQuickActionPlayer(p)}
                    >
                      {/* Fila 1: Dorsal, Nombre completo, Disponibilidad y Alerta */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <PlayerAvatar player={p} size="md" showDorsal />
                          <div className="min-w-0 flex-1">
                            <h4 className="font-extrabold text-sm text-slate-900 truncate flex items-center gap-1.5">
                              <span className="truncate">{p.fullName}</span>
                              {hasAlert && (
                                <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0 animate-pulse" title="Alerta preventiva activa" />
                              )}
                            </h4>
                            <p className="text-[11px] text-slate-400 truncate font-medium">
                              {p.canonicalPosition} • {p.teamName}
                            </p>
                          </div>
                        </div>

                        {/* Badge de Disponibilidad */}
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-black border shrink-0 ${
                            p.availabilityStatus === 'apto'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : p.availabilityStatus === 'seguimiento'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : p.availabilityStatus === 'precaucion'
                              ? 'bg-orange-50 text-orange-700 border-orange-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {p.availabilityStatus === 'apto' ? '🟢 Apto' : p.availabilityStatus === 'seguimiento' ? '🟡 Seguim.' : p.availabilityStatus === 'precaucion' ? '🟠 Limitado' : '🔴 Baja'}
                        </span>
                      </div>

                      {/* Fila 2: Grid de 4 Métricas de Control (Hooper, RPE, Minutos, Carga UA) */}
                      <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-100 text-center">
                        <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                          <span className="text-[9px] font-bold text-slate-400 uppercase block">Hooper</span>
                          <span className={`text-xs font-black block mt-0.5 ${
                            hooper >= 18 ? 'text-emerald-600' : hooper >= 14 ? 'text-amber-600' : hooper > 0 ? 'text-rose-600 font-extrabold' : 'text-slate-400 italic'
                          }`}>
                            {p.hooperScore !== null ? `${p.hooperScore}/25` : '-'}
                          </span>
                        </div>

                        <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                          <span className="text-[9px] font-bold text-slate-400 uppercase block">RPE</span>
                          <span className="text-xs font-black text-slate-800 block mt-0.5">
                            {p.latestRpe !== null ? `${p.latestRpe}/10` : '-'}
                          </span>
                        </div>

                        <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                          <span className="text-[9px] font-bold text-slate-400 uppercase block">Minutos</span>
                          <span className="text-xs font-black text-slate-800 block mt-0.5">
                            {p.matchMinutes || 70}&apos;
                          </span>
                        </div>

                        <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                          <span className="text-[9px] font-bold text-slate-400 uppercase block">Carga UA</span>
                          <span className="text-xs font-black text-indigo-600 block mt-0.5">
                            {cargaUA !== null ? `${cargaUA}` : '-'}
                          </span>
                        </div>
                      </div>

                      {/* Fila 3: Estado y Botón de Acciones */}
                      <div className="flex items-center justify-between pt-1">
                        <div className="flex items-center gap-1.5">
                          {isCompleted ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              <span>Completado</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                              <Clock className="w-3 h-3 text-amber-600" />
                              <span>Pendiente</span>
                            </span>
                          )}

                          {hasAlert && (
                            <span className="text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                              Alerta
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPlayerDetail(p);
                              setPlayerModalTab('resumen');
                            }}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition-all cursor-pointer"
                          >
                            Ver Ficha
                          </button>
                          <button
                            type="button"
                            onClick={() => setQuickActionPlayer(p)}
                            className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black transition-all shadow-xs cursor-pointer"
                          >
                            Acciones
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )
    )}

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* 4. PESTAÑA: DISPONIBILIDAD PARA COMPETIR (POR POSICIÓN)            */}
      {/* ───────────────────────────────────────────────────────────────── */}
      {activeTab === 'disponibilidad' && (
        <div className="space-y-6">
          <div className="bg-indigo-50 border border-indigo-200 rounded-3xl p-5 flex items-start gap-3">
            <Info className="text-indigo-600 shrink-0 mt-0.5" size={20} />
            <div className="text-xs text-indigo-900 space-y-1">
              <p className="font-black text-sm">
                Asistencia de Disponibilidad Física para el Cuerpo Técnico
              </p>
              <p>
                Este panel evalúa la aptitud física de cada jugador según indicadores orientativos de carga ACWR, el Índice de Bienestar Sporting Saladar (5-25), RPE y molestias recientes.
                <strong> La decisión de la alineación corresponde exclusivamente al entrenador</strong>; el sistema nunca genera convocatorias ni alineaciones automáticas ni realiza predicciones de lesiones.
              </p>
            </div>
          </div>

          {(['Portero', 'Defensa', 'Centrocampista', 'Extremo', 'Delantero'] as CanonicalPosition[]).map(pos => {
            const squadInPos = playersByPosition[pos] || [];
            if (squadInPos.length === 0) return null;

            return (
              <div key={pos} className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">
                      {pos === 'Portero' && '🧤'}
                      {pos === 'Defensa' && '🛡️'}
                      {pos === 'Centrocampista' && '🧠'}
                      {pos === 'Extremo' && '⚡'}
                      {pos === 'Delantero' && '🎯'}
                    </span>
                    <h3 className="font-black text-base text-slate-900">{pos}s</h3>
                    <span className="bg-slate-100 text-slate-700 text-xs font-bold px-2 py-0.5 rounded-full">
                      {squadInPos.length} disponibles
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {squadInPos.map(player => (
                    <div
                      key={player.id}
                      onClick={() => { setSelectedPlayerDetail(player); setPlayerModalTab('resumen'); }}
                      className="p-4 rounded-2xl border border-slate-200 hover:border-indigo-300 transition-all cursor-pointer bg-slate-50/50 hover:bg-white shadow-2xs space-y-2.5"
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <PlayerAvatar player={player} size="sm" showDorsal />
                          <div className="min-w-0 flex-1">
                            <h4 className="font-extrabold text-xs text-slate-900 truncate">{player.fullName}</h4>
                            <p className="text-[10px] text-slate-400">{player.teamName}</p>
                          </div>
                        </div>

                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            player.availabilityStatus === 'apto'
                              ? 'bg-emerald-100 text-emerald-800'
                              : player.availabilityStatus === 'seguimiento'
                              ? 'bg-amber-100 text-amber-800'
                              : player.availabilityStatus === 'precaucion'
                              ? 'bg-orange-100 text-orange-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {player.availabilityStatus === 'apto' && '🟢 Apto'}
                          {player.availabilityStatus === 'seguimiento' && '🟡 Seguimiento'}
                          {player.availabilityStatus === 'precaucion' && '🟠 Precaución'}
                          {player.availabilityStatus === 'no_disponible' && '🔴 No disp.'}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-1 py-1.5 px-2 rounded-xl bg-white border border-slate-100 text-center text-[10px]">
                        <div>
                          <span className="text-slate-400 block font-bold">ACWR</span>
                          <span className="font-black text-slate-800">{player.acwr ? player.acwr.toFixed(2) : '1.00'}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block font-bold">Bienestar</span>
                          <span className="font-black text-slate-800">{player.hooperScore ?? '-'}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block font-bold">Minutos</span>
                          <span className="font-black text-slate-800">{player.matchMinutes}&apos;</span>
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-600 line-clamp-2">
                        💡 <strong>Pauta:</strong> {player.recommendation}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* 5. PESTAÑA: COMPARADOR ENTRE JUGADORES (2 A 4)                     */}
      {/* ───────────────────────────────────────────────────────────────── */}
      {activeTab === 'comparador' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-6">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <ArrowRightLeft className="text-indigo-600" size={18} />
                <span>Comparativa Directa de Rendimiento (2 a 4 futbolistas)</span>
              </h3>
              <p className="text-xs text-slate-500">
                Contrasta cargas, indicadores orientativos ACWR, minutos oficiales, Índice de Bienestar Sporting Saladar (5-25) y asistencia para tomar decisiones fundamentadas.
              </p>
            </div>

            {comparisonPlayerIds.length > 0 && (
              <button
                onClick={() => setComparisonPlayerIds([])}
                className="text-xs font-bold text-rose-600 hover:text-rose-800 underline cursor-pointer"
              >
                Limpiar selección ({comparisonPlayerIds.length})
              </button>
            )}
          </div>

          {/* Selector Rápido por Posición Canónica */}
          <div className="flex flex-wrap gap-2 items-center">
            <span className="text-xs font-bold text-slate-400 mr-2">Comparar por bloque:</span>
            {(['Portero', 'Defensa', 'Centrocampista', 'Extremo', 'Delantero'] as CanonicalPosition[]).map(pos => (
              <button
                key={pos}
                onClick={() => {
                  const inPos = data.players.filter(p => p.canonicalPosition === pos).slice(0, 4);
                  setComparisonPlayerIds(inPos.map(p => p.id));
                }}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-bold text-slate-700 transition-colors"
              >
                {pos}s ({data.players.filter(p => p.canonicalPosition === pos).length})
              </button>
            ))}
          </div>

          {comparedPlayers.length === 0 ? (
            <div className="py-12 text-center text-slate-400 space-y-3">
              <Users size={36} className="mx-auto text-slate-300" />
              <p className="text-sm font-bold text-slate-600">No hay jugadores seleccionados para comparar</p>
              <p className="text-xs max-w-md mx-auto text-slate-400">
                Selecciona jugadores en la pestaña &quot;Visión Global&quot; usando el botón &quot;+ Comparar&quot; o pulsa arriba en cualquiera de los bloques por posición.
              </p>
            </div>
          ) : (
            <div className={`grid grid-cols-1 md:grid-cols-${comparedPlayers.length} gap-4`}>
              {comparedPlayers.map(p => (
                <div key={p.id} className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-full bg-slate-200 flex items-center justify-center font-black text-sm text-slate-800">
                        {p.dorsal ? `#${p.dorsal}` : p.firstName.charAt(0)}
                      </div>
                      <div>
                        <h4 className="font-black text-sm text-slate-900">{p.fullName}</h4>
                        <p className="text-[11px] text-slate-500">{p.teamName} • {p.canonicalPosition}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => togglePlayerInComparison(p)}
                      className="text-slate-400 hover:text-slate-600 text-xs font-bold"
                    >
                      ✕
                    </button>
                  </div>

                  {/* Estado Físico */}
                  <div className="flex items-center justify-between text-xs font-bold bg-white p-2.5 rounded-xl border border-slate-100">
                    <span className="text-slate-400">Disponibilidad</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                        p.availabilityStatus === 'apto' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {p.availabilityStatus === 'apto' ? '🟢 Apto' : '🟡 Seguimiento'}
                    </span>
                  </div>

                  {/* Métricas Clave */}
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-500">ACWR</span>
                      <span className="font-extrabold text-slate-800">{p.acwr ? p.acwr.toFixed(2) : '1.00'}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-500">Carga Aguda</span>
                      <span className="font-extrabold text-slate-800">{p.acuteLoad} UA</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-500">Carga Crónica</span>
                      <span className="font-extrabold text-slate-800">{p.chronicLoad} UA</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-500">Minutos Competición</span>
                      <span className="font-extrabold text-slate-800">{p.matchMinutes}&apos;</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-500">Partidos (Tit / Sup)</span>
                      <span className="font-extrabold text-slate-800">{p.totalMatches} ({p.starts}T / {p.substitutes}S)</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-500">Goles / Asistencias</span>
                      <span className="font-extrabold text-slate-800">{p.goals} / {p.assists}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-500">Tarjetas (A / R)</span>
                      <span className="font-extrabold text-slate-800">{p.yellowCards}🟨 / {p.redCards}🟥</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-500">Asistencia Entrenos</span>
                      <span className="font-extrabold text-slate-800">{p.trainingAttendancePct}%</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-500">Índice Bienestar (5-25)</span>
                      <span className="font-extrabold text-slate-800">{p.hooperScore ?? '-'} / 25</span>
                    </div>
                  </div>

                  {/* Desglose Hooper */}
                  <div className="bg-white p-3 rounded-xl border border-slate-100 space-y-1 text-[11px]">
                    <span className="text-[10px] font-black uppercase text-slate-400 block mb-1">Dimensiones Bienestar (1-5)</span>
                    <div className="flex justify-between text-slate-600"><span>Sueño:</span> <strong>{p.sleepQuality ?? '-'}</strong></div>
                    <div className="flex justify-between text-slate-600"><span>Fatiga:</span> <strong>{p.fatigue ?? '-'}</strong></div>
                    <div className="flex justify-between text-slate-600"><span>Agujetas:</span> <strong>{p.soreness ?? '-'}</strong></div>
                    <div className="flex justify-between text-slate-600"><span>Estrés:</span> <strong>{p.stress ?? '-'}</strong></div>
                    <div className="flex justify-between text-slate-600"><span>Ánimo:</span> <strong>{p.mood ?? '-'}</strong></div>
                  </div>

                  <button
                    onClick={() => { setSelectedPlayerDetail(p); setPlayerModalTab('benchmark'); }}
                    className="w-full py-2 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-xl text-xs font-bold transition-colors"
                  >
                    Ver Benchmark Posicional
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* 6. PESTAÑA: INFORMES Y AUDITORÍA FÍSICA PARA EL PREPARADOR FÍSICO   */}
      {/* ───────────────────────────────────────────────────────────────── */}
      {activeTab === 'informes' && (
        <div className="space-y-6">
          {/* Cabecera del Informe */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-800">
                Auditoría Física y Planificación
              </span>
              <h2 className="text-lg font-black text-slate-900 mt-1 flex items-center gap-2">
                <FileText className="text-indigo-600" size={20} />
                <span>Informe de Rendimiento Deportivo ({reportPeriod === 'semanal' ? 'Semanal' : 'Mensual'})</span>
              </h2>
              <p className="text-xs text-slate-500">
                Periodo auditado: <strong>{activeReport.startDate}</strong> hasta <strong>{activeReport.endDate}</strong>
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="bg-slate-100 p-1 rounded-2xl flex items-center">
                <button
                  onClick={() => setReportPeriod('semanal')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all ${
                    reportPeriod === 'semanal' ? 'bg-white text-indigo-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Semanal (7d)
                </button>
                <button
                  onClick={() => setReportPeriod('mensual')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all ${
                    reportPeriod === 'mensual' ? 'bg-white text-indigo-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Mensual (30d)
                </button>
              </div>

              <button
                onClick={() => window.print()}
                className="px-3.5 py-2 bg-slate-900 text-white rounded-2xl text-xs font-bold hover:bg-slate-800 transition-colors flex items-center gap-1.5"
              >
                <Printer size={14} />
                <span>Imprimir / PDF</span>
              </button>
            </div>
          </div>

          {/* KPIs del Informe */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                Salud de Plantilla
              </span>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-3xl font-black text-emerald-600">{activeReport.totalSquadHealthPct}%</span>
                <span className="text-xs text-slate-400 font-bold">aptos</span>
              </div>
              <p className="text-[10px] text-slate-500 mt-1">Porcentaje de plantilla sin restricciones</p>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                Sesiones Auditadas
              </span>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-3xl font-black text-slate-900">{activeReport.totalSessionsConducted}</span>
                <span className="text-xs text-slate-400 font-bold">entrenamientos</span>
              </div>
              <p className="text-[10px] text-slate-500 mt-1">Sesiones registradas en el periodo</p>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                Intensidad RPE Media
              </span>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-3xl font-black text-indigo-600">{activeReport.avgClubRpe}</span>
                <span className="text-xs text-slate-400 font-bold">/ 10</span>
              </div>
              <p className="text-[10px] text-slate-500 mt-1">Esfuerzo percibido medio en plantilla</p>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                Índice Bienestar Promedio (5-25)
              </span>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-3xl font-black text-slate-900">{activeReport.avgClubHooper}</span>
                <span className="text-xs text-slate-400 font-bold">/ 25</span>
              </div>
              <p className="text-[10px] text-emerald-600 font-bold mt-1">Índice global saludable</p>
            </div>
          </div>

          {/* Tablas de Mayor Carga y Jugadores en Alerta */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Top Cargas */}
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <Flame className="text-orange-500" size={16} />
                <span>Futbolistas con Mayor Carga Acumulada ({reportPeriod})</span>
              </h3>
              <div className="divide-y divide-slate-100">
                {activeReport.topLoadedPlayers.map((tp, idx) => (
                  <div key={tp.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-5 font-black text-slate-400 text-center">{idx + 1}.</span>
                      <div>
                        <span className="font-extrabold text-slate-800 block">{tp.name}</span>
                        <span className="text-[10px] text-slate-400">{tp.teamName} • {tp.canonicalPosition}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="font-black text-slate-900 block">{tp.acuteLoad} UA</span>
                      <span className="text-[10px] text-slate-500">{tp.minutes}&apos; totales</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Jugadores en Alerta del Periodo */}
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <AlertTriangle className="text-amber-500" size={16} />
                <span>Seguimiento de Modulación de Carga y Molestias</span>
              </h3>
              <div className="divide-y divide-slate-100">
                {activeReport.attentionPlayersList.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No hay jugadores en estado de alerta actualmente.</p>
                ) : (
                  activeReport.attentionPlayersList.map(ap => (
                    <div key={ap.id} className="py-2.5 flex items-start justify-between text-xs gap-2">
                      <div>
                        <span className="font-extrabold text-slate-800 block">{ap.name}</span>
                        <span className="text-[10px] text-slate-400 block">{ap.teamName}</span>
                        <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-1">{ap.reason}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 bg-amber-100 text-amber-800">
                        {ap.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* ───────────────────────────────────────────────────────────── */}
          {/* CUADRO DE TRANSPARENCIA: DATOS DISPONIBLES VS PENDIENTES       */}
          {/* ───────────────────────────────────────────────────────────── */}
          <div className="bg-slate-50 border border-slate-200 rounded-3xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Info className="text-slate-500" size={18} />
              <h3 className="font-black text-sm text-slate-900">
                Transparencia del Sistema: Métricas Recogidas vs Pendientes de Sensorización
              </h3>
            </div>
            <p className="text-xs text-slate-600">
              El Centro de Rendimiento utiliza <strong>exclusivamente datos reales</strong> registrados en Supabase local. Para mantener la máxima honestidad técnica con el cuerpo técnico, a continuación se detallan las variables activas frente a las que requieren hardware externo:
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="bg-white p-4 rounded-2xl border border-emerald-200 space-y-2">
                <span className="text-xs font-black text-emerald-800 uppercase tracking-wider block">
                  ✓ Métricas Recogidas y Operativas (100% Reales)
                </span>
                <ul className="text-xs text-slate-700 space-y-1.5 list-disc pl-4">
                  <li><strong>Índice de Bienestar Sporting Saladar (5-25)</strong>: Calidad de sueño, fatiga, dolor/agujetas, estrés y estado de ánimo (escala 1-5, índice normalizado 5-25).</li>
                  <li><strong>Carga Interna RPE (Borg CR-10 modificada 0-10, aprobada por Joaquín)</strong>: Multiplicada por minutos de sesión para obtener unidades arbitrarias (UA, admitiendo reposo en 0).</li>
                  <li><strong>Ratio ACWR (Carga Aguda vs Crónica)</strong>: Indicador orientativo de modulación de carga (alerta en pico agudo &gt;1.5 y desacondicionamiento &lt;0.8, sin carácter predictivo de lesiones).</li>
                  <li><strong>Minutos Oficiales de Competición</strong>: Convocatorias, titularidades, goles y asistencias sincronizados con FFCV.</li>
                  <li><strong>Asistencia a Entrenamientos</strong>: % de sesiones completadas en el mes.</li>
                  <li><strong>Incidentes y Molestias Físicas</strong>: Localización corporal, intensidad 1-10 y notas médicas protegidas por rol.</li>
                </ul>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-amber-200 space-y-2">
                <span className="text-xs font-black text-amber-800 uppercase tracking-wider block">
                  ℹ️ Métricas No Recogidas (Requieren Hardware Adicional)
                </span>
                <ul className="text-xs text-slate-700 space-y-1.5 list-disc pl-4">
                  {data.nonCollectedMetrics && data.nonCollectedMetrics.map(nm => (
                    <li key={nm.metricName}>
                      <strong>{nm.metricName}</strong>: {nm.description}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* 7. PESTAÑA: CONTROL DE FORMULARIOS Y AVISOS AUTOMÁTICOS           */}
      {/* ───────────────────────────────────────────────────────────────── */}
      {activeTab === 'recordatorios' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Clock className="text-indigo-600" size={18} />
                <span>Control de Formularios de Bienestar / RPE y Recordatorios Automáticos</span>
              </h3>
              <p className="text-xs text-slate-500">
                Ventanas horarias programadas: Bienestar a las <strong>-3 horas</strong> del entrenamiento y RPE <strong>inmediatamente al finalizar</strong>.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-400">Sesiones programadas hoy:</span>
              <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded-xl text-xs font-black">
                {data.todayTrainings.length}
              </span>
            </div>
          </div>

          {data.todayTrainings.length === 0 ? (
            <div className="py-12 text-center text-slate-400 space-y-3">
              <Calendar size={36} className="mx-auto text-slate-300" />
              <p className="text-sm font-bold text-slate-600">No hay sesiones de entrenamiento programadas para hoy</p>
              <p className="text-xs max-w-md mx-auto text-slate-400">
                Cambia la fecha de control en la cabecera superior para revisar sesiones pasadas o programar entrenamientos en el calendario del club.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {data.todayTrainings.map(session => (
                <div key={session.eventId} className="bg-slate-50 p-6 rounded-3xl border border-slate-200 space-y-4">
                  <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 border-b border-slate-200 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-indigo-100 text-indigo-800">
                          {session.teamName}
                        </span>
                        <span className="text-xs font-black text-slate-700">{session.eventTitle}</span>
                      </div>
                      <p className="text-xs text-slate-400 font-medium mt-1">
                        Horario: {session.startTime || '18:00'} - {session.endTime || '19:30'} • Plantilla: {session.totalSquad} futbolistas
                      </p>
                    </div>

                    {/* Botones de Modo Pruebas Local */}
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleRunTestReminders(session.eventId, 'WELLNESS_REMINDER')}
                        disabled={isTestingReminders}
                        className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5"
                      >
                        <Send size={12} />
                        <span>Simular Bienestar (-3h)</span>
                      </button>
                      <button
                        onClick={() => handleRunTestReminders(session.eventId, 'SESSION_FEEDBACK_REMINDER')}
                        disabled={isTestingReminders}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5"
                      >
                        <Send size={12} />
                        <span>Simular RPE (Fin sesión)</span>
                      </button>
                    </div>
                  </div>

                  {/* KPIs de la Sesión: Asistencia, Hooper y RPE */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-3 bg-white rounded-2xl border border-slate-200 text-center">
                      <span className="text-[10px] font-bold text-slate-400 block uppercase">Asistencia Confirmada</span>
                      <span className="text-sm font-black text-emerald-700">
                        {session.confirmedAttendanceCount} / {session.totalSquad}
                      </span>
                      {session.absentCount > 0 && (
                        <span className="text-[10px] text-rose-500 font-bold block">{session.absentCount} ausencias</span>
                      )}
                    </div>
                    <div className="p-3 bg-white rounded-2xl border border-slate-200 text-center">
                      <span className="text-[10px] font-bold text-slate-400 block uppercase">Bienestar (Hooper 5-25)</span>
                      <span className="text-sm font-black text-indigo-700">
                        {session.hooperCompletedCount} completados
                      </span>
                      {session.reusedHooperCount > 0 && (
                        <span className="text-[10px] text-indigo-500 font-bold block">+{session.reusedHooperCount} reutilizados (doble sesión)</span>
                      )}
                    </div>
                    <div className="p-3 bg-white rounded-2xl border border-slate-200 text-center">
                      <span className="text-[10px] font-bold text-slate-400 block uppercase">RPE Post-Sesión</span>
                      <span className="text-sm font-black text-slate-900">
                        {session.rpeCompletedCount} respondidos
                      </span>
                      <span className="text-[10px] text-amber-600 font-bold block">{session.rpePendingCount} pendientes</span>
                    </div>
                    <div className="p-3 bg-white rounded-2xl border border-slate-200 text-center">
                      <span className="text-[10px] font-bold text-slate-400 block uppercase">Cálculo de Carga</span>
                      <span className="text-sm font-black text-emerald-600">Minutos × RPE</span>
                      <span className="text-[10px] text-slate-400 font-medium block">Pendientes: carga protegida (sin ceros)</span>
                    </div>
                  </div>

                  {/* Resultados de la Simulación Local si existen */}
                  {testResult && (
                    <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-2xl text-xs text-emerald-900 space-y-2">
                      <div className="flex items-center justify-between font-black">
                        <span>✓ Simulación de Recordatorios Local (Sin envíos reales externos)</span>
                        <button onClick={() => setTestResult(null)} className="text-slate-400 hover:text-slate-600">✕</button>
                      </div>
                      <p>{testResult.message}</p>
                      {testResult.recipients && testResult.recipients.length > 0 && (
                        <div className="text-[11px] text-slate-600 max-h-32 overflow-y-auto space-y-1">
                          {testResult.recipients.map((r: any, idx: number) => (
                            <div key={idx} className="flex justify-between border-b border-emerald-100 py-0.5">
                              <span>{r.playerName} ({r.recipientName})</span>
                              <span className={r.eligible ? 'text-emerald-700 font-bold' : 'text-slate-400'}>{r.reason}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Tabla de Jugadores y Estado de Encuestas */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-400 text-[10px] uppercase font-black tracking-wider">
                          <th className="pb-2">Jugador</th>
                          <th className="pb-2 text-center">Asistencia</th>
                          <th className="pb-2 text-center">Bienestar Pre (Hooper 5-25)</th>
                          <th className="pb-2 text-center">RPE Post (0-10)</th>
                          <th className="pb-2 text-center">Minutos Sesión</th>
                          <th className="pb-2 text-center">Carga (UA)</th>
                          <th className="pb-2 text-center">Aviso</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/60">
                        {session.players.map(p => (
                          <tr key={p.id} className="hover:bg-slate-100/50">
                            <td className="py-2.5 font-bold text-slate-800">
                              <div className="flex items-center gap-2">
                                <PlayerAvatar player={p} size="xs" showDorsal={false} />
                                <span>{p.fullName}</span>
                                {p.dorsal && <span className="text-[10px] text-slate-400 font-mono">#{p.dorsal}</span>}
                                {p.isMultiTeamPlayer && (
                                  <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 font-bold text-[9px] border border-indigo-100" title={`Participa en: ${p.otherTeamsNames?.join(', ')}`}>
                                    Multi-Eq
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 text-center">
                              {p.attendanceStatus === 'presente' ? (
                                <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full text-[10px] font-black">
                                  🟢 Presente
                                </span>
                              ) : p.attendanceStatus === 'retraso' ? (
                                <span className="px-2 py-0.5 bg-amber-100 text-amber-800 rounded-full text-[10px] font-black">
                                  🟡 Retraso
                                </span>
                              ) : p.attendanceStatus === 'ausente' ? (
                                <span className="px-2 py-0.5 bg-rose-100 text-rose-800 rounded-full text-[10px] font-black">
                                  🔴 Ausente
                                </span>
                              ) : p.attendanceStatus === 'justificado' ? (
                                <span className="px-2 py-0.5 bg-blue-100 text-blue-800 rounded-full text-[10px] font-black">
                                  🔵 Justificado
                                </span>
                              ) : p.attendanceStatus === 'lesionado' ? (
                                <span className="px-2 py-0.5 bg-purple-100 text-purple-800 rounded-full text-[10px] font-black">
                                  🟣 Lesionado
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 bg-slate-100 text-slate-500 rounded-full text-[10px] font-medium">
                                  ⚪ Sin registro
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 text-center">
                              {p.hooperStatus === 'completed' ? (
                                <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full text-[10px] font-black">
                                  ✓ {p.hooperScore ?? 20} / 25
                                </span>
                              ) : p.hooperStatus === 'reused_double_session' ? (
                                <span className="px-2 py-0.5 bg-indigo-100 text-indigo-800 rounded-full text-[10px] font-black flex items-center justify-center gap-1">
                                  <span>✓ Reutilizado</span>
                                  <span className="text-[9px] font-mono">({p.hooperScore ?? 20}/25)</span>
                                </span>
                              ) : p.hooperStatus === 'not_applicable' ? (
                                <span className="text-slate-400 text-[10px] italic">No aplica</span>
                              ) : (
                                <span className="px-2 py-0.5 bg-amber-100 text-amber-800 rounded-full text-[10px] font-black">
                                  ⏳ Pendiente
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 text-center">
                              {p.rpeStatus === 'completed' ? (
                                <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full text-[10px] font-black">
                                  ✓ {p.rpeValue} / 10
                                </span>
                              ) : p.rpeStatus === 'not_applicable' ? (
                                <span className="text-slate-400 text-[10px] italic">No aplica</span>
                              ) : (
                                <span className="px-2 py-0.5 bg-slate-200 text-slate-700 rounded-full text-[10px] font-black" title="RPE pendiente: no se computa como carga cero">
                                  ⏳ Pendiente
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 text-center">
                              <div className="flex items-center justify-center gap-1.5">
                                <span className="font-extrabold text-slate-800">
                                  {p.minutesPlayed !== null && p.minutesPlayed !== undefined ? `${p.minutesPlayed}'` : '-'}
                                </span>
                                <button
                                  onClick={() => {
                                    setEditingMinutesSession({
                                      eventId: session.eventId,
                                      playerId: p.id,
                                      playerName: p.fullName,
                                      currentMinutes: p.minutesPlayed ?? 90,
                                      eventTitle: session.eventTitle,
                                    });
                                    setMinutesInputValue(p.minutesPlayed ?? 90);
                                    setMinutesNotesValue('');
                                    setMinutesFeedbackMsg(null);
                                  }}
                                  className="text-slate-400 hover:text-indigo-600 transition-colors p-1 rounded-md hover:bg-slate-200/60"
                                  title="Corregir minutos individuales del jugador"
                                >
                                  <Pencil size={12} />
                                </button>
                              </div>
                            </td>
                            <td className="py-2.5 text-center">
                              {p.loadStatus === 'confirmed' && p.trainingLoad !== null ? (
                                <span className="font-black text-indigo-700 text-xs">
                                  {p.trainingLoad} UA
                                </span>
                              ) : p.loadStatus === 'pending_rpe' ? (
                                <span className="text-[10px] text-amber-600 font-bold bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                                  Pendiente RPE
                                </span>
                              ) : (
                                <span className="text-slate-400 text-[10px]">-</span>
                              )}
                            </td>
                            <td className="py-2.5 text-center text-slate-500 font-mono text-[11px]">
                              {p.wellnessReminderSent || p.rpeReminderSent ? '✓ Registrado' : '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* 8. PESTAÑA: CONFIGURACIÓN DE EQUIPOS EN SEGUIMIENTO                */}
      {/* ───────────────────────────────────────────────────────────────── */}
      {activeTab === 'equipos' && (
        <div className="space-y-6">
          <TeamHealthCollectionPanel />

          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-6">
          <div>
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <Settings className="text-indigo-600" size={18} />
              <span>Configuración de Equipos Participantes en el Seguimiento</span>
            </h3>
            <p className="text-xs text-slate-500">
              Activa o desactiva equipos individualmente. Los equipos excluidos no recibirán cuestionarios de Bienestar ni RPE, y no se computarán en las comparativas globales. Sus datos históricos se conservan intactos.
            </p>
          </div>

          {toggleTeamError && (
            <div className="bg-red-50 border border-red-200 text-red-800 p-3.5 rounded-2xl text-xs flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertCircle size={16} className="text-red-600 shrink-0" />
                <span className="font-semibold">{toggleTeamError}</span>
              </div>
              <button
                onClick={() => setToggleTeamError(null)}
                className="text-red-500 hover:text-red-700 font-bold text-xs"
              >
                ✕
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.allTeams.map(team => {
              const isTogglingThis = isTogglingTeam === team.id;
              return (
                <div
                  key={team.id}
                  className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 flex items-center justify-between"
                >
                  <div>
                    <h4 className="font-extrabold text-sm text-slate-900">{team.name}</h4>
                    <p className="text-xs text-slate-400">{team.category}</p>
                  </div>

                  <button
                    disabled={isTogglingThis}
                    onClick={() => handleToggleTeam(team.id, team.isEnabledForTracking)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      isTogglingThis
                        ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                        : team.isEnabledForTracking
                        ? 'bg-emerald-600 text-white shadow-xs hover:bg-emerald-700'
                        : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                    }`}
                  >
                    {isTogglingThis
                      ? 'Guardando...'
                      : team.isEnabledForTracking
                      ? '✓ Activado'
                      : 'Excluido'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* PESTAÑA: PLANIFICACIÓN AVANZADA DE SESIONES (FASE 2)              */}
      {/* ───────────────────────────────────────────────────────────────── */}
      {activeTab === 'planificacion' && (
        <SessionPlanningTab
          overview={data.planningOverview}
          allTeams={data.allTeams}
          onRefresh={refreshOverview}
        />
      )}

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* PESTAÑA: BATERÍAS DE TEST FÍSICOS Y ANTROPOMETRÍA (FASE 2)         */}
      {/* ───────────────────────────────────────────────────────────────── */}
      {activeTab === 'test_fisicos' && (
        <PhysicalTestsTab
          evolutionList={data.physicalEvolutionList}
          players={data.players}
          healthModuleDisabled={data.healthModuleDisabled}
          onRefresh={refreshOverview}
          onSelectPlayer={(p) => setSelectedPlayerDetail(p)}
        />
      )}

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* PESTAÑA: AUTOMATIZACIÓN, RECORDATORIOS Y RGPD (FASE 3)            */}
      {/* ───────────────────────────────────────────────────────────────── */}
      {activeTab === 'automatizacion' && (
        <AutomationTab
          automationSummary={data.automationSummary}
          todaySessions={data.todayTrainings}
          onRefresh={refreshOverview}
        />
      )}

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* PESTAÑA: CONFIGURACIÓN DE UMBRALES ACWR                           */}
      {/* ───────────────────────────────────────────────────────────────── */}
      {activeTab === 'umbrales_acwr' && (
        <div className="space-y-6">
          {/* Cabecera y Aviso Legal Obligatorio */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-indigo-600 mb-1">
                  <span>Centro de Rendimiento</span>
                  <ChevronRight size={13} />
                  <span>Configuración</span>
                  <ChevronRight size={13} />
                  <span className="text-slate-700">Umbrales ACWR</span>
                </div>
                <h3 className="text-xl font-black text-slate-900 flex items-center gap-2">
                  <Sliders size={20} className="text-indigo-600" />
                  <span>Configuración de Umbrales ACWR</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Parametrización del ratio de carga aguda (7 días) sobre crónica (28 días) para la modulación física y semáforos de fatiga.
                </p>
              </div>

              {isDemoMode && (
                <div className="flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 px-3.5 py-2 rounded-2xl">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
                  <span className="text-xs font-extrabold text-amber-800">
                    Modo Demostración Activo
                  </span>
                </div>
              )}
            </div>

            {/* Disclaimer Obligatorio Verbatim */}
            <div className="bg-slate-50 border-l-4 border-indigo-600 p-4 rounded-2xl flex items-start gap-3">
              <Info size={18} className="text-indigo-600 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-700 leading-relaxed font-medium">
                <span className="font-extrabold text-slate-900 block mb-0.5">Criterio Metodológico del Club:</span>
                «El ACWR es una herramienta de seguimiento de la carga relativa. Sus bandas son criterios de monitorización y no constituyen un diagnóstico ni una predicción individual de lesiones».
              </div>
            </div>
          </div>

          {/* Medidor Visual de Bandas ACWR y Distribución de Jugadores */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-slate-900">Bandas de Monitorización ACWR</h4>
                <p className="text-xs text-slate-500">
                  Visualización de los rangos configurados y distribución actual de la plantilla.
                </p>
              </div>
              <span className="text-xs font-bold text-slate-600 bg-slate-100 px-3 py-1 rounded-full">
                {data.players.length} futbolistas evaluados
              </span>
            </div>

            {/* Visual Gauge Bar */}
            <div className="space-y-2">
              <div className="h-6 w-full rounded-2xl flex overflow-hidden shadow-inner text-[10px] font-black text-white text-center">
                <div
                  className="bg-slate-400 flex items-center justify-center transition-all duration-300"
                  style={{ width: '25%' }}
                  title={`Desacondicionamiento (< ${thresholdInputValues.lowerThreshold})`}
                >
                  &lt; {thresholdInputValues.lowerThreshold}
                </div>
                <div
                  className="bg-emerald-500 flex items-center justify-center transition-all duration-300"
                  style={{ width: '35%' }}
                  title={`Zona Óptima / Sweet Spot (${thresholdInputValues.lowerThreshold} - ${thresholdInputValues.upperThreshold})`}
                >
                  {thresholdInputValues.lowerThreshold} - {thresholdInputValues.upperThreshold} (Óptimo)
                </div>
                <div
                  className="bg-amber-400 text-amber-950 flex items-center justify-center transition-all duration-300"
                  style={{ width: '15%' }}
                  title={`Zona de Seguimiento (${thresholdInputValues.upperThreshold} - ${thresholdInputValues.warningThreshold})`}
                >
                  Seguimiento
                </div>
                <div
                  className="bg-orange-500 flex items-center justify-center transition-all duration-300"
                  style={{ width: '12%' }}
                  title={`Zona de Alerta (${thresholdInputValues.warningThreshold} - ${thresholdInputValues.priorityThreshold})`}
                >
                  Alerta
                </div>
                <div
                  className="bg-rose-600 flex items-center justify-center transition-all duration-300"
                  style={{ width: '13%' }}
                  title={`Revisión Prioritaria (≥ ${thresholdInputValues.priorityThreshold})`}
                >
                  ≥ {thresholdInputValues.priorityThreshold}
                </div>
              </div>

              {/* Leyenda y distribución en plantilla */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2">
                {(() => {
                  const lt = Number(thresholdInputValues.lowerThreshold) || 0.8;
                  const ut = Number(thresholdInputValues.upperThreshold) || 1.3;
                  const wt = Number(thresholdInputValues.warningThreshold) || 1.45;
                  const pt = Number(thresholdInputValues.priorityThreshold) || 1.5;

                  const decond = data.players.filter(p => p.acwr !== null && p.acwr < lt);
                  const opt = data.players.filter(p => p.acwr !== null && p.acwr >= lt && p.acwr <= ut);
                  const mon = data.players.filter(p => p.acwr !== null && p.acwr > ut && p.acwr < wt);
                  const alert = data.players.filter(p => p.acwr !== null && p.acwr >= wt && p.acwr < pt);
                  const prio = data.players.filter(p => p.acwr !== null && p.acwr >= pt);

                  return (
                    <>
                      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-center">
                        <span className="text-[10px] font-bold text-slate-500 uppercase block">Desacondicionamiento</span>
                        <span className="text-xl font-black text-slate-700 mt-0.5 block">{decond.length}</span>
                        <span className="text-[10px] text-slate-400 block">&lt; {lt.toFixed(2)}</span>
                      </div>
                      <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-center">
                        <span className="text-[10px] font-bold text-emerald-700 uppercase block">Sweet Spot (Óptimo)</span>
                        <span className="text-xl font-black text-emerald-700 mt-0.5 block">{opt.length}</span>
                        <span className="text-[10px] text-emerald-600 block">{lt.toFixed(2)} - {ut.toFixed(2)}</span>
                      </div>
                      <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-center">
                        <span className="text-[10px] font-bold text-amber-800 uppercase block">Seguimiento</span>
                        <span className="text-xl font-black text-amber-700 mt-0.5 block">{mon.length}</span>
                        <span className="text-[10px] text-amber-600 block">{ut.toFixed(2)} - {wt.toFixed(2)}</span>
                      </div>
                      <div className="p-3 rounded-2xl bg-orange-50 border border-orange-200 text-center">
                        <span className="text-[10px] font-bold text-orange-800 uppercase block">Zona Alerta</span>
                        <span className="text-xl font-black text-orange-700 mt-0.5 block">{alert.length}</span>
                        <span className="text-[10px] text-orange-600 block">{wt.toFixed(2)} - {pt.toFixed(2)}</span>
                      </div>
                      <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-center">
                        <span className="text-[10px] font-bold text-rose-800 uppercase block">Rev. Prioritaria</span>
                        <span className="text-xl font-black text-rose-700 mt-0.5 block">{prio.length}</span>
                        <span className="text-[10px] text-rose-600 block">≥ {pt.toFixed(2)}</span>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>

          {/* Formulario de Modificación de Umbrales */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-5">
            <div>
              <h4 className="text-sm font-black text-slate-900">Ajuste de Parámetros de Umbrales</h4>
              <p className="text-xs text-slate-500">
                Los cambios actualizan dinámicamente las etiquetas y semáforos sin alterar las cargas brutas acumuladas.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-1.5">
                <label className="text-xs font-black text-slate-800 block">
                  1. Límite Inferior Referencia
                </label>
                <p className="text-[11px] text-slate-500">
                  Por debajo se considera desentrenamiento.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    step="0.05"
                    min="0.10"
                    max="2.00"
                    value={thresholdInputValues.lowerThreshold}
                    onChange={(e) => setThresholdInputValues(prev => ({ ...prev, lowerThreshold: parseFloat(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 bg-white rounded-xl border border-slate-300 font-black text-slate-900 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                  <span className="text-xs font-bold text-slate-400">ratio</span>
                </div>
              </div>

              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-1.5">
                <label className="text-xs font-black text-slate-800 block">
                  2. Límite Superior Referencia
                </label>
                <p className="text-[11px] text-slate-500">
                  Techo superior del Sweet Spot óptimo.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    step="0.05"
                    min="0.50"
                    max="2.50"
                    value={thresholdInputValues.upperThreshold}
                    onChange={(e) => setThresholdInputValues(prev => ({ ...prev, upperThreshold: parseFloat(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 bg-white rounded-xl border border-slate-300 font-black text-slate-900 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                  <span className="text-xs font-bold text-slate-400">ratio</span>
                </div>
              </div>

              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-1.5">
                <label className="text-xs font-black text-slate-800 block">
                  3. Umbral de Aviso
                </label>
                <p className="text-[11px] text-slate-500">
                  Transición a zona de alerta o sobrecarga.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    step="0.05"
                    min="0.60"
                    max="2.80"
                    value={thresholdInputValues.warningThreshold}
                    onChange={(e) => setThresholdInputValues(prev => ({ ...prev, warningThreshold: parseFloat(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 bg-white rounded-xl border border-slate-300 font-black text-slate-900 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                  <span className="text-xs font-bold text-slate-400">ratio</span>
                </div>
              </div>

              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-1.5">
                <label className="text-xs font-black text-slate-800 block">
                  4. Umbral de Prioridad
                </label>
                <p className="text-[11px] text-slate-500">
                  Revisión prioritaria y descarga física.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    step="0.05"
                    min="0.70"
                    max="3.00"
                    value={thresholdInputValues.priorityThreshold}
                    onChange={(e) => setThresholdInputValues(prev => ({ ...prev, priorityThreshold: parseFloat(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 bg-white rounded-xl border border-slate-300 font-black text-slate-900 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                  <span className="text-xs font-bold text-slate-400">ratio</span>
                </div>
              </div>
            </div>

            {/* Motivo del Cambio (para trazabilidad y auditoría) */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <label className="text-xs font-black text-slate-800 block">
                Motivo / Justificación del Ajuste <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                placeholder="Ej: Transición de pretemporada a competición oficial según protocolo Tim Gabbett..."
                value={thresholdReason}
                onChange={(e) => setThresholdReason(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 rounded-2xl border border-slate-200 font-medium text-slate-800 text-xs focus:bg-white focus:border-indigo-500 focus:outline-none"
              />
              <p className="text-[10px] text-slate-400">
                Este motivo quedará registrado en el historial de auditoría de rendimiento del club.
              </p>
            </div>

            {/* Feedback Message */}
            {thresholdSaveFeedback && (
              <div className={`p-3.5 rounded-2xl text-xs font-bold flex items-center gap-2 ${
                thresholdSaveFeedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}>
                {thresholdSaveFeedback.type === 'success' ? (
                  <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle size={16} className="shrink-0 text-rose-600" />
                )}
                <span>{thresholdSaveFeedback.msg}</span>
              </div>
            )}

            {/* Botones de Acción */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={handleResetThresholds}
                className="w-full sm:w-auto px-4 py-2.5 rounded-2xl bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-bold transition-all cursor-pointer"
              >
                Restablecer Valores Iniciales (0.80 - 1.30 - 1.45 - 1.50)
              </button>

              <button
                type="button"
                disabled={isSavingThresholds}
                onClick={handleSaveThresholds}
                className={`w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-2.5 rounded-2xl text-xs font-black text-white transition-all shadow-md cursor-pointer ${
                  isSavingThresholds
                    ? 'bg-indigo-400 cursor-not-allowed'
                    : 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-100'
                }`}
              >
                {isSavingThresholds ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    <span>Guardando y auditando...</span>
                  </>
                ) : (
                  <>
                    <Check size={14} />
                    <span>Guardar Configuración ACWR</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Historial de Auditoría de Umbrales */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-slate-900">Historial de Auditoría de Cambios</h4>
                <p className="text-xs text-slate-500">
                  Registro cronológico de modificaciones de umbrales ACWR con autor, valores y motivo.
                </p>
              </div>
              <span className="text-[10px] font-black uppercase text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-full border border-indigo-100">
                {acwrAuditHistory.length} modificaciones
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 text-[10px] uppercase font-black tracking-wider">
                    <th className="pb-3 pl-2">Fecha y Hora</th>
                    <th className="pb-3">Autor / Rol</th>
                    <th className="pb-3 text-center">Valores Anteriores</th>
                    <th className="pb-3 text-center">Nuevos Valores</th>
                    <th className="pb-3 pr-2">Motivo / Justificación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {acwrAuditHistory.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400 font-medium">
                        No hay modificaciones previas registradas. Configuración en valores por defecto.
                      </td>
                    </tr>
                  ) : (
                    acwrAuditHistory.map((entry, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 pl-2 font-bold text-slate-900 whitespace-nowrap">
                          {new Date(entry.timestamp).toLocaleString('es-ES', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </td>
                        <td className="py-3 text-slate-700 font-medium">
                          {entry.modifiedByName || 'Personal Técnico'} {entry.modifiedByRole ? `(${entry.modifiedByRole})` : ''}
                        </td>
                        <td className="py-3 text-center font-mono text-[11px] text-slate-500">
                          {entry.previousValues.lowerThreshold.toFixed(2)} / {entry.previousValues.upperThreshold.toFixed(2)} / {entry.previousValues.warningThreshold.toFixed(2)} / {entry.previousValues.priorityThreshold.toFixed(2)}
                        </td>
                        <td className="py-3 text-center font-mono text-[11px] font-bold text-indigo-600">
                          {entry.newValues.lowerThreshold.toFixed(2)} / {entry.newValues.upperThreshold.toFixed(2)} / {entry.newValues.warningThreshold.toFixed(2)} / {entry.newValues.priorityThreshold.toFixed(2)}
                        </td>
                        <td className="py-3 pr-2 text-slate-600 italic">
                          «{entry.reason || 'Sin motivo especificado'}»
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* PESTAÑA: CONFIGURACIÓN DE REFERENCIAS DE CARGA POR SESIÓN (UA)   */}
      {/* ───────────────────────────────────────────────────────────────── */}
      {activeTab === 'referencias_ua' && (
        <div className="space-y-6">
          {/* Cabecera y Aviso Metodológico Obligatorio */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-indigo-600 mb-1">
                  <span>Centro de Rendimiento</span>
                  <ChevronRight size={13} />
                  <span>Configuración</span>
                  <ChevronRight size={13} />
                  <span className="text-slate-700">Referencias de Carga por Sesión (UA)</span>
                </div>
                <h3 className="text-xl font-black text-slate-900 flex items-center gap-2">
                  <Activity size={20} className="text-indigo-600" />
                  <span>Configuración de Referencias de Carga por Sesión (UA)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Modelo Foster: Carga de sesión = minutos × RPE (UA). Valores de referencia técnica para entrenamientos y partidos de la temporada activa 26/27.
                </p>
              </div>

              {isDemoMode && (
                <div className="flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 px-3.5 py-2 rounded-2xl">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
                  <span className="text-xs font-extrabold text-amber-800">
                    Modo Demostración Activo (En Memoria)
                  </span>
                </div>
              )}
            </div>

            {/* Cuadro de Diferenciación Conceptual entre Sistemas */}
            <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl space-y-2">
              <span className="font-extrabold text-xs text-slate-900 block">
                Diferenciación de Sistemas de Configuración Deportiva:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="bg-white p-3 rounded-xl border border-slate-200">
                  <div className="flex items-center gap-1.5 font-black text-slate-800">
                    <Sliders size={14} className="text-indigo-600" />
                    <span>Umbrales ACWR</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    <strong>Qué mide:</strong> Relación entre carga aguda (7d) y crónica (28d).
                  </p>
                  <p className="text-[11px] text-indigo-700 font-bold">
                    <strong>Unidad:</strong> Ratio sin unidades.
                  </p>
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-200">
                  <div className="flex items-center gap-1.5 font-black text-slate-800">
                    <Activity size={14} className="text-indigo-600" />
                    <span>Referencias de Sesión (UA)</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    <strong>Qué mide:</strong> Carga interna de una sesión (minutos × RPE).
                  </p>
                  <p className="text-[11px] text-indigo-700 font-bold">
                    <strong>Unidad:</strong> UA (Unidades Arbitrarias).
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 italic pt-1 border-t border-slate-200">
                ⚠️ <strong>Aviso metodológico:</strong> Modificar una referencia de carga por sesión nunca altera minutos, RPE ni cargas históricas registradas. Solo modula su clasificación y líneas guía visuales en gráficos Foster. No representa un límite fisiológico universal seguro.
              </p>
            </div>
          </div>

          {/* Medidor Visual de Carga de Sesión y Distribución de Jugadores */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-slate-900">Distribución de Jugadores en la Sesión Actual</h4>
                <p className="text-xs text-slate-500">
                  Clasificación reactiva de la plantilla según las referencias de carga configuradas (Objetivo: {sessionLoadConfig.targetLoad} UA • Aviso: {sessionLoadConfig.warningLoadThreshold} UA • Prioridad: {sessionLoadConfig.priorityLoadThreshold} UA).
                </p>
              </div>
              <span className="text-xs font-mono font-bold text-slate-400">
                {data.players.length} jugadores
              </span>
            </div>

            <div className="space-y-3">
              {/* Barra de Distribución Segmentada */}
              {(() => {
                const wt = sessionLoadConfig.warningLoadThreshold;
                const pt = sessionLoadConfig.priorityLoadThreshold;
                const total = data.players.length || 1;

                const normal = data.players.filter(p => {
                  const carga = (p.latestRpe !== null && p.latestRpe > 0) ? (p.latestRpe * (p.matchMinutes || 70)) : 0;
                  return carga < wt;
                });
                const warning = data.players.filter(p => {
                  const carga = (p.latestRpe !== null && p.latestRpe > 0) ? (p.latestRpe * (p.matchMinutes || 70)) : 0;
                  return carga >= wt && carga < pt;
                });
                const priority = data.players.filter(p => {
                  const carga = (p.latestRpe !== null && p.latestRpe > 0) ? (p.latestRpe * (p.matchMinutes || 70)) : 0;
                  return carga >= pt;
                });

                const normalPct = Math.round((normal.length / total) * 100);
                const warningPct = Math.round((warning.length / total) * 100);
                const priorityPct = 100 - normalPct - warningPct;

                return (
                  <>
                    <div className="w-full h-4 rounded-full overflow-hidden flex bg-slate-100 shadow-inner">
                      <div style={{ width: `${normalPct}%` }} className="bg-emerald-500 transition-all duration-300" title={`Carga Normal: ${normal.length}`} />
                      <div style={{ width: `${warningPct}%` }} className="bg-amber-500 transition-all duration-300" title={`Aviso: ${warning.length}`} />
                      <div style={{ width: `${priorityPct}%` }} className="bg-rose-500 transition-all duration-300" title={`Prioridad: ${priority.length}`} />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-center text-xs">
                      <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-2xl">
                        <span className="text-[10px] font-bold text-emerald-800 uppercase block">1. Carga Adecuada / Objetivo</span>
                        <span className="text-xl font-black text-emerald-900 mt-0.5 block">{normal.length} futbolistas</span>
                        <span className="text-[10px] text-emerald-700 block">&lt; {wt} UA</span>
                      </div>
                      <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-2xl">
                        <span className="text-[10px] font-bold text-amber-800 uppercase block">2. Umbral de Aviso</span>
                        <span className="text-xl font-black text-amber-900 mt-0.5 block">{warning.length} futbolistas</span>
                        <span className="text-[10px] text-amber-700 block">{wt} - {pt} UA</span>
                      </div>
                      <div className="p-3 bg-rose-50/70 border border-rose-200 rounded-2xl">
                        <span className="text-[10px] font-bold text-rose-800 uppercase block">3. Umbral de Prioridad</span>
                        <span className="text-xl font-black text-rose-900 mt-0.5 block">{priority.length} futbolistas</span>
                        <span className="text-[10px] text-rose-700 block">&ge; {pt} UA</span>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* Formulario de Modificación de Referencias de Carga por Sesión (UA) */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-black text-slate-900">Ajuste de Referencias de Carga por Sesión</h4>
                <p className="text-xs text-slate-500">
                  Modifica los valores de referencia en unidades arbitrarias (UA = minutos × RPE) para entrenamientos y partidos.
                </p>
              </div>
              <span className="text-[11px] font-bold px-3 py-1 rounded-xl bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                Ámbito: {selectedTeamId === 'all' ? 'Todo el Club (Sporting Saladar)' : selectedTeamId === 'demo-senior' || selectedTeamId === DEMO_TEAM_ID ? 'Plantilla Demo Senior' : 'Equipo Seleccionado'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Campo 1: Objetivo de Carga */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-1.5">
                <label className="text-xs font-black text-slate-800 block">
                  1. Objetivo de Carga (Microciclo)
                </label>
                <p className="text-[11px] text-slate-500">
                  Volumen deseado planificado para la sesión regular.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    step="10"
                    min="100"
                    max="1500"
                    value={sessionLoadInputValues.targetLoad}
                    onChange={(e) => setSessionLoadInputValues(prev => ({ ...prev, targetLoad: parseInt(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 bg-white rounded-xl border border-slate-300 font-black text-slate-900 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                  <span className="text-xs font-bold text-slate-400">UA</span>
                </div>
              </div>

              {/* Campo 2: Carga de Referencia General */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-1.5">
                <label className="text-xs font-black text-slate-800 block">
                  2. Carga de Referencia General
                </label>
                <p className="text-[11px] text-slate-500">
                  Línea media esperada para una sesión estándar del club.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    step="10"
                    min="100"
                    max="1500"
                    value={sessionLoadInputValues.referenceLoad}
                    onChange={(e) => setSessionLoadInputValues(prev => ({ ...prev, referenceLoad: parseInt(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 bg-white rounded-xl border border-slate-300 font-black text-slate-900 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                  <span className="text-xs font-bold text-slate-400">UA</span>
                </div>
              </div>

              {/* Campo 3: Umbral de Aviso */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-1.5">
                <label className="text-xs font-black text-slate-800 block">
                  3. Umbral de Aviso por Sesión
                </label>
                <p className="text-[11px] text-slate-500">
                  Por encima se marca como sobrecarga o esfuerzo elevado.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    step="10"
                    min="200"
                    max="1800"
                    value={sessionLoadInputValues.warningLoadThreshold}
                    onChange={(e) => setSessionLoadInputValues(prev => ({ ...prev, warningLoadThreshold: parseInt(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 bg-white rounded-xl border border-slate-300 font-black text-slate-900 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                  <span className="text-xs font-bold text-slate-400">UA</span>
                </div>
              </div>

              {/* Campo 4: Umbral de Prioridad */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-1.5">
                <label className="text-xs font-black text-slate-800 block">
                  4. Umbral de Prioridad por Sesión
                </label>
                <p className="text-[11px] text-slate-500">
                  Carga muy exigente que requiere revisión o recuperación.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    step="10"
                    min="300"
                    max="2000"
                    value={sessionLoadInputValues.priorityLoadThreshold}
                    onChange={(e) => setSessionLoadInputValues(prev => ({ ...prev, priorityLoadThreshold: parseInt(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 bg-white rounded-xl border border-slate-300 font-black text-slate-900 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                  <span className="text-xs font-bold text-slate-400">UA</span>
                </div>
              </div>

              {/* Campo 5: Referencia en Entrenamientos */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-1.5">
                <label className="text-xs font-black text-slate-800 block">
                  5. Referencia Entrenamientos
                </label>
                <p className="text-[11px] text-slate-500">
                  Sesión regular de campo (ej: 75 min × RPE 6 = 450 UA).
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    step="10"
                    min="100"
                    max="1500"
                    value={sessionLoadInputValues.trainingReferenceLoad || 450}
                    onChange={(e) => setSessionLoadInputValues(prev => ({ ...prev, trainingReferenceLoad: parseInt(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 bg-white rounded-xl border border-slate-300 font-black text-slate-900 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                  <span className="text-xs font-bold text-slate-400">UA</span>
                </div>
              </div>

              {/* Campo 6: Referencia en Partidos Oficiales */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-1.5">
                <label className="text-xs font-black text-slate-800 block">
                  6. Referencia Partidos Oficiales
                </label>
                <p className="text-[11px] text-slate-500">
                  Competición federativa (ej: 90 min × RPE 8 = 720 UA).
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="number"
                    step="10"
                    min="200"
                    max="1800"
                    value={sessionLoadInputValues.matchReferenceLoad || 700}
                    onChange={(e) => setSessionLoadInputValues(prev => ({ ...prev, matchReferenceLoad: parseInt(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 bg-white rounded-xl border border-slate-300 font-black text-slate-900 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                  <span className="text-xs font-bold text-slate-400">UA</span>
                </div>
              </div>
            </div>

            {/* Motivo del Cambio (para trazabilidad y auditoría) */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <label className="text-xs font-black text-slate-800 block">
                Motivo / Justificación del Ajuste <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                placeholder="Ej: Calibración de carga para microciclos de competición según metodología Foster del cuerpo técnico..."
                value={sessionLoadReason}
                onChange={(e) => setSessionLoadReason(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 rounded-2xl border border-slate-200 font-medium text-slate-800 text-xs focus:bg-white focus:border-indigo-500 focus:outline-none"
              />
              <p className="text-[10px] text-slate-400">
                Este motivo quedará registrado en el historial de auditoría de rendimiento del club en Supabase LOCAL.
              </p>
            </div>

            {/* Feedback Message */}
            {sessionLoadSaveFeedback && (
              <div className={`p-3.5 rounded-2xl text-xs font-bold flex items-center gap-2 ${
                sessionLoadSaveFeedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}>
                {sessionLoadSaveFeedback.type === 'success' ? (
                  <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle size={16} className="shrink-0 text-rose-600" />
                )}
                <span>{sessionLoadSaveFeedback.msg}</span>
              </div>
            )}

            {/* Botones de Acción */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={handleResetSessionLoadConfig}
                className="w-full sm:w-auto px-4 py-2.5 rounded-2xl bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-bold transition-all cursor-pointer"
              >
                Restablecer Valores Iniciales (450 - 600 - 750 UA)
              </button>

              <button
                type="button"
                disabled={isSavingSessionLoad}
                onClick={handleSaveSessionLoadConfig}
                className={`w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-2.5 rounded-2xl text-xs font-black text-white transition-all shadow-md cursor-pointer ${
                  isSavingSessionLoad
                    ? 'bg-indigo-400 cursor-not-allowed'
                    : 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-100'
                }`}
              >
                {isSavingSessionLoad ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    <span>Guardando y auditando...</span>
                  </>
                ) : (
                  <>
                    <Check size={14} />
                    <span>Guardar Referencias de Carga (UA)</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Historial de Auditoría de Referencias de Carga UA */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-slate-900">Historial de Auditoría de Referencias UA</h4>
                <p className="text-xs text-slate-500">
                  Registro cronológico de modificaciones de referencias de carga por sesión con autor, valores y motivo.
                </p>
              </div>
              <span className="text-[10px] font-black uppercase text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-full border border-indigo-100">
                {sessionLoadAuditHistory.length} modificaciones
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 text-[10px] uppercase font-black tracking-wider">
                    <th className="pb-3 pl-2">Fecha y Hora</th>
                    <th className="pb-3">Autor / Rol</th>
                    <th className="pb-3 text-center">Valores Anteriores (Obj / Aviso / Prio)</th>
                    <th className="pb-3 text-center">Nuevos Valores (Obj / Aviso / Prio)</th>
                    <th className="pb-3 pr-2">Motivo / Justificación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sessionLoadAuditHistory.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400 font-medium">
                        No hay modificaciones previas registradas. Configuración en referencias ilustrativas por defecto.
                      </td>
                    </tr>
                  ) : (
                    sessionLoadAuditHistory.map((entry, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 pl-2 font-bold text-slate-900 whitespace-nowrap">
                          {new Date(entry.timestamp).toLocaleString('es-ES', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </td>
                        <td className="py-3 text-slate-700 font-medium">
                          {entry.modifiedByName || 'Personal Técnico'} {entry.modifiedByRole ? `(${entry.modifiedByRole})` : ''}
                        </td>
                        <td className="py-3 text-center font-mono text-[11px] text-slate-500">
                          {entry.previousValues.targetLoad} UA / {entry.previousValues.warningLoadThreshold} UA / {entry.previousValues.priorityLoadThreshold} UA
                        </td>
                        <td className="py-3 text-center font-mono text-[11px] font-bold text-indigo-600">
                          {entry.newValues.targetLoad} UA / {entry.newValues.warningLoadThreshold} UA / {entry.newValues.priorityLoadThreshold} UA
                        </td>
                        <td className="py-3 pr-2 text-slate-600 italic">
                          «{entry.reason || 'Sin motivo especificado'}»
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}



      {/* Modal interactivo para corrección de minutos por el entrenador */}
      {editingMinutesSession && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 my-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center font-bold">
                  <Pencil size={16} />
                </div>
                <div>
                  <h4 className="font-black text-sm text-slate-900">Corregir Minutos de Entrenamiento</h4>
                  <p className="text-[11px] text-slate-500">{editingMinutesSession.eventTitle}</p>
                </div>
              </div>
              <button
                onClick={() => setEditingMinutesSession(null)}
                className="text-slate-400 hover:text-slate-600 font-bold p-1 rounded-full text-base"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-slate-400 font-bold block text-[10px] uppercase">Futbolista</span>
                <span className="font-extrabold text-sm text-slate-800">{editingMinutesSession.playerName}</span>
              </div>

              <div>
                <label className="text-slate-600 font-bold block mb-1">
                  Minutos reales participados (0 - 300):
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={300}
                    value={minutesInputValue}
                    onChange={(e) => setMinutesInputValue(Math.max(0, Math.min(300, parseInt(e.target.value) || 0)))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-black focus:outline-hidden focus:border-indigo-500"
                  />
                  <span className="text-slate-500 font-bold">min</span>
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Permite reflejar trabajo diferenciado, entrada parcial (15, 30 min) o retirada temprana.
                </p>
              </div>

              <div>
                <label className="text-slate-600 font-bold block mb-1">
                  Observaciones / Justificación (opcional):
                </label>
                <input
                  type="text"
                  maxLength={150}
                  placeholder="Ej. Trabajo diferenciado por sobrecarga o descanso pactado"
                  value={minutesNotesValue}
                  onChange={(e) => setMinutesNotesValue(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-hidden focus:border-indigo-500"
                />
              </div>

              {minutesFeedbackMsg && (
                <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs font-bold">
                  {minutesFeedbackMsg}
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                onClick={() => setEditingMinutesSession(null)}
                disabled={isSavingMinutes}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleSavePlayerMinutes}
                disabled={isSavingMinutes}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5"
              >
                {isSavingMinutes ? 'Guardando...' : 'Confirmar Minutos'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Interactivo Hooper Individual Pre-Sesión */}
      {activeHooperModalPlayer && (
        <IndividualHooperModal
          player={activeHooperModalPlayer}
          onClose={() => setActiveHooperModalPlayer(null)}
          onSaveSuccess={handleHooperSimulatedSave}
        />
      )}

      {/* Modal Interactivo RPE Individual Post-Sesión (Jugador o Entrenador Demo) */}
      {activeRpeModalPlayer && (
        <IndividualRpeModal
          player={activeRpeModalPlayer}
          rpeRoleMode={activeRpeRoleMode}
          onClose={() => setActiveRpeModalPlayer(null)}
          onSaveSuccess={handleRpeSimulatedSave}
        />
      )}

      {/* MODAL RÁPIDO DE REGISTRO / ACCIÓN DESDE TABLA (ESTILO LOAD CONTROL HUB) */}
      {quickActionPlayer && (
        <div 
          className="fixed inset-0 z-100 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in overflow-y-auto"
          onClick={() => setQuickActionPlayer(null)}
        >
          <div 
            className="bg-white border border-slate-200 rounded-3xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl animate-in zoom-in-95 my-auto max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3 min-w-0">
                <PlayerAvatar player={quickActionPlayer} size="md" showDorsal />
                <div className="min-w-0">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">Acción Rápida</span>
                  <h3 className="text-base font-black text-slate-900 truncate">
                    {quickActionPlayer.fullName}
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium truncate">
                    {quickActionPlayer.canonicalPosition} • {quickActionPlayer.teamName}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setQuickActionPlayer(null)} 
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <XCircle size={20} />
              </button>
            </div>
            <p className="text-xs text-slate-500 font-medium">
              Selecciona el formulario que deseas diligenciar para este futbolista:
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button 
                type="button"
                onClick={() => {
                  const p = quickActionPlayer;
                  setQuickActionPlayer(null);
                  setActiveHooperModalPlayer(p);
                }} 
                className="p-4 bg-slate-50 border border-slate-200 hover:border-blue-500 hover:bg-blue-50/40 rounded-2xl text-left space-y-1.5 transition-all group cursor-pointer"
              >
                <span className="text-blue-600 font-black text-xs block group-hover:translate-x-0.5 transition-transform flex items-center gap-1">
                  <span>1. Test Wellness</span>
                </span>
                <span className="text-[11px] text-slate-500 leading-tight block">
                  Completar Hooper Index previo al entrenamiento.
                </span>
              </button>
              <button 
                type="button"
                onClick={() => {
                  const p = quickActionPlayer;
                  setQuickActionPlayer(null);
                  setActiveRpeModalPlayer(p);
                }} 
                className="p-4 bg-slate-50 border border-slate-200 hover:border-indigo-500 hover:bg-indigo-50/40 rounded-2xl text-left space-y-1.5 transition-all group cursor-pointer"
              >
                <span className="text-indigo-600 font-black text-xs block group-hover:translate-x-0.5 transition-transform flex items-center gap-1">
                  <span>2. Carga RPE</span>
                </span>
                <span className="text-[11px] text-slate-500 leading-tight block">
                  Registrar esfuerzo Foster y minutos disputados.
                </span>
              </button>
            </div>
            <button 
              type="button"
              onClick={() => {
                const p = quickActionPlayer;
                setQuickActionPlayer(null);
                setSelectedPlayerDetail(p);
                setPlayerModalTab('resumen');
              }} 
              className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl text-xs font-black transition-all shadow-xs cursor-pointer flex items-center justify-center gap-2"
            >
              <span>Ver Ficha Longitudinal Completa</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}

      {/* NOTIFICACIÓN FLOTANTE (TOAST) */}
      {hubToast && (
        <div className="fixed top-5 right-5 z-100 max-w-sm w-full bg-slate-900 text-white border border-slate-800 shadow-2xl rounded-2xl p-4 flex items-start gap-3 animate-in slide-in-from-top-4 duration-300">
          <div className="mt-0.5">
            {hubToast.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            ) : (
              <Info className="w-5 h-5 text-blue-400" />
            )}
          </div>
          <div className="flex-1">
            <h4 className="text-xs font-black text-white">{hubToast.title}</h4>
            <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">{hubToast.msg}</p>
          </div>
          <button onClick={() => setHubToast(null)} className="text-slate-400 hover:text-white cursor-pointer">
            <XCircle size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
