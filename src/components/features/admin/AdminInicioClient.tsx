"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Users, Shield, Trophy, Wallet, FileText, CalendarDays,
  ArrowRight, AlertTriangle, Clock, Landmark,
  RefreshCw, MapPin, BarChart3, ClipboardCheck,
  Building2, ChevronRight, ChevronDown, ChevronUp, Activity, ArrowUpRight, CheckCircle2,
  MessageSquare, Sparkles, TrendingUp, Radio, AlertCircle,
  LayoutGrid, Table as TableIcon, X, ExternalLink, Calendar,
  HeartPulse, Stethoscope
} from "lucide-react";
import {
  getExecutiveDashboardAction,
  ExecutiveDashboardData,
} from "@/app/actions/club-actions";
import toast from "react-hot-toast";
import { useSeason } from "@/components/providers/SeasonProvider";
import { MatchKitBadge } from "@/components/features/matches/MatchKitBadge";

function formatMadridMatchDate(isoStr: string) {
  try {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return { dateStr: isoStr, timeStr: "", dayName: "" };
    const parts = new Intl.DateTimeFormat("es-ES", {
      timeZone: "Europe/Madrid",
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(d);
    const weekday = parts.find((p) => p.type === "weekday")?.value || "";
    const day = parts.find((p) => p.type === "day")?.value || "00";
    const month = parts.find((p) => p.type === "month")?.value || "00";
    const year = parts.find((p) => p.type === "year")?.value || "0000";
    const hour = parts.find((p) => p.type === "hour")?.value || "00";
    const min = parts.find((p) => p.type === "minute")?.value || "00";
    const dayCapitalized = weekday ? weekday.charAt(0).toUpperCase() + weekday.slice(1).replace(".", "") : "";
    return {
      dateStr: `${day}-${month}-${year}`,
      timeStr: `${hour}:${min}`,
      dayName: dayCapitalized,
    };
  } catch {
    return { dateStr: isoStr, timeStr: "", dayName: "" };
  }
}

function getMadridDateInfo(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = Number(parts.find((p) => p.type === "year")?.value || "1970");
  const month = Number(parts.find((p) => p.type === "month")?.value || "1");
  const day = Number(parts.find((p) => p.type === "day")?.value || "1");
  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const weekday = utcDay === 0 ? 7 : utcDay;
  const ymd = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, weekday, ymd };
}

function shiftYmd(year: number, month: number, day: number, deltaDays: number): string {
  const utc = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatWeekendLabel(satYmd: string, sunYmd: string): string {
  const [, sM, sD] = satYmd.split("-");
  const [, eM, eD] = sunYmd.split("-");
  if (sM === eM) return `${sD}-${eD}/${eM}`;
  return `${sD}/${sM}-${eD}/${eM}`;
}

interface AdminInicioClientProps {
  initialResult: {
    success: boolean;
    data?: ExecutiveDashboardData;
    error?: string;
  };
}

export function AdminInicioClient({ initialResult }: AdminInicioClientProps) {
  const router = useRouter();
  const { selectedSeasonId } = useSeason();
  const [data, setData] = useState<ExecutiveDashboardData | null>(initialResult.data || null);
  const [error, setError] = useState<string | null>(initialResult.error || (initialResult.success ? null : "Error de acceso"));
  const [refreshing, setRefreshing] = useState(false);
  const [agendaTab, setAgendaTab] = useState<"partidos" | "entrenamientos">("partidos");
  const [showAllAgendaMatches, setShowAllAgendaMatches] = useState(false);
  const [teamViewMode, setTeamViewMode] = useState<"table" | "cards">("table");
  const [showInjuriesModal, setShowInjuriesModal] = useState(false);

  const isSeasonMismatch = Boolean(selectedSeasonId && data?.activeSeason?.id && selectedSeasonId !== data.activeSeason.id);

  React.useEffect(() => {
    if (selectedSeasonId) {
      if (!data || data.activeSeason?.id !== selectedSeasonId) {
        handleRefresh(selectedSeasonId);
      }
    }
  }, [selectedSeasonId]);

  const handleRefresh = async (overrideSeasonId?: string | React.SyntheticEvent) => {
    setRefreshing(true);
    try {
      const targetId = typeof overrideSeasonId === "string" ? overrideSeasonId : selectedSeasonId || undefined;
      const res = await getExecutiveDashboardAction(targetId);
      if (res.success && res.data) {
        setData(res.data);
        setError(null);
      } else {
        setError(res.error || "No se pudieron actualizar los datos");
      }
    } catch {
      toast.error("Error de conexión");
    } finally {
      setRefreshing(false);
    }
  };

  // Equipos organizados por posición en su liga (1º, 2º, 3º...)
  const sortedTeamStats = useMemo(() => {
    const stats = data?.sports?.teamStats;
    if (!stats) return [];
    return [...stats].sort((a, b) => {
      const posA = a.currentPosition && a.currentPosition > 0 ? a.currentPosition : null;
      const posB = b.currentPosition && b.currentPosition > 0 ? b.currentPosition : null;

      // 1. Equipos con posición oficial en su liga primero (1º, 2º, 3º...)
      if (posA !== null && posB !== null) {
        if (posA !== posB) return posA - posB;
        if (b.points !== a.points) return b.points - a.points;
        if (b.goalDiff !== a.goalDiff) return b.goalDiff - a.goalDiff;
        return b.goalsFor - a.goalsFor;
      }
      if (posA !== null) return -1;
      if (posB !== null) return 1;

      // 2. Desempate secundario para formativos / pendientes
      if (b.points !== a.points) return b.points - a.points;
      if (b.goalDiff !== a.goalDiff) return b.goalDiff - a.goalDiff;
      return b.goalsFor - a.goalsFor;
    });
  }, [data?.sports?.teamStats]);

  if (isSeasonMismatch && refreshing) {
    return (
      <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto flex flex-col items-center justify-center min-h-[400px] space-y-4">
        <RefreshCw className="w-8 h-8 text-indigo-600 animate-spin" />
        <p className="text-sm font-bold text-slate-600">Cargando información de la temporada seleccionada...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto space-y-6">
        <div className="p-6 bg-red-50 border border-red-200 rounded-2xl text-red-800 space-y-3">
          <div className="flex items-center gap-2 font-bold text-base">
            <AlertTriangle className="w-5 h-5 text-red-600" />
            Acceso no disponible
          </div>
          <p className="text-sm text-red-700">{error || "No se pudo acceder a la información ejecutiva."}</p>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-xl text-xs font-bold hover:bg-red-700 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  const { club, kpis, alerts, sports, economy, agenda, communications, upcomingMatches } = data;

  const quickLinks = [
    {
      title: "Secretaría y Documentación",
      desc: "Expedientes de jugadores, DNI, SIP y autorizaciones",
      href: "/admin/secretaria",
      icon: FileText,
      color: "bg-blue-50 text-blue-600 border-blue-100",
      badge: alerts.pendingInscriptionsCount > 0 ? `${alerts.pendingInscriptionsCount} pdtes` : undefined,
      badgeColor: "bg-amber-100 text-amber-800",
    },
    {
      title: "Tesorería y Remesas SEPA",
      desc: "Cuotas, balances, cobros domiciliados y recibos",
      href: "/dashboard/treasury",
      icon: Wallet,
      color: "bg-emerald-50 text-emerald-600 border-emerald-100",
      badge: alerts.pendingSepaCount > 0 ? `${alerts.pendingSepaCount} SEPA` : undefined,
      badgeColor: "bg-emerald-100 text-emerald-800",
    },
    {
      title: "Gestión de Equipos",
      desc: "Plantillas, entrenadores y categorías deportivas",
      href: "/dashboard/equipos",
      icon: Shield,
      color: "bg-indigo-50 text-indigo-600 border-indigo-100",
    },
    {
      title: "Calendario de Competición",
      desc: "Jornadas, actas, resultados y señalamientos",
      href: "/dashboard/matches", // Agenda alternativa: href: "/dashboard/events"
      icon: CalendarDays,
      color: "bg-purple-50 text-purple-600 border-purple-100",
    },
    {
      title: "Estadísticas del Club",
      desc: "Métricas de rendimiento, minutos y goles",
      href: "/dashboard/club/estadisticas",
      icon: BarChart3,
      color: "bg-cyan-50 text-cyan-600 border-cyan-100",
    },
    {
      title: "Directorio de Jugadores",
      desc: "Base de datos completa de miembros y técnicos",
      href: "/dashboard/club/miembros",
      icon: Users,
      color: "bg-teal-50 text-teal-600 border-teal-100",
    },
    {
      title: "Laboratorio de IA y Datos",
      desc: "Scouting de rivales, evolución y análisis táctico",
      href: "/admin/informes-ia",
      icon: Sparkles,
      color: "bg-violet-50 text-violet-600 border-violet-100",
    },
    {
      title: "Seguimiento en Directo",
      desc: "Marcadores y partidos en tiempo real",
      href: "/live",
      icon: Radio,
      color: "bg-rose-50 text-rose-600 border-rose-100",
    },
  ];

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto space-y-6 md:space-y-8 animate-in fade-in duration-300 overflow-x-hidden">
      
      {/* ── Encabezado Ejecutivo ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 sm:w-14 sm:h-14 bg-indigo-50 border border-indigo-100 text-indigo-600 rounded-2xl flex items-center justify-center font-black text-xl shadow-xs shrink-0">
            {club.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={club.logoUrl} alt={club.name} className="w-10 h-10 object-contain rounded-xl" />
            ) : (
              <Building2 className="w-6 h-6 text-indigo-600" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                {club.name}
              </h1>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 uppercase tracking-wider">
                Centro de Control
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                {data.activeSeason?.name ? `Temporada Oficial ${data.activeSeason.name.replace(/^TEMPORADA\s+/i, '')}` : "Temporada Oficial 2025/26"} · {kpis.activeTeams} Equipos en Competición
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Panel ejecutivo de dirección y mando operativo
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center">
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors disabled:opacity-50"
            title="Actualizar datos"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>{refreshing ? "Actualizando..." : "Actualizar"}</span>
          </button>

          <Link
            href="/live"
            target="_blank"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors shadow-xs"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />
            <span>En Directo</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* ── 1. BLOQUE: REQUIERE ATENCIÓN (Prioridad Máxima) ── */}
      {(() => {
        const hasInscriptions = alerts.pendingInscriptionsCount > 0;
        const hasUnassignedFormalized = (alerts.unassignedFormalizedPlayersCount ?? 0) > 0;
        const hasFees = alerts.pendingFeesCount > 0;
        const hasMatches = upcomingMatches.length > 0;
        const hasApercibidos = (alerts.apercibidosCount ?? 0) > 0;
        const hasUnreported = (alerts.unreportedMatchesCount ?? 0) > 0;
        const hasInjuries = (alerts.activeInjuriesCount ?? 0) > 0;
        const hasPendingItems = hasInscriptions || hasUnassignedFormalized || hasFees || hasMatches || hasApercibidos || hasUnreported || hasInjuries;

        return (
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-rose-50 text-rose-600 rounded-lg">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h2 className="font-black text-slate-900 text-sm sm:text-base tracking-tight uppercase">
                  REQUIERE ATENCIÓN
                </h2>
              </div>
              {hasPendingItems ? (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                  Acción requerida
                </span>
              ) : (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  ✓ Todo al día
                </span>
              )}
            </div>

            {!hasPendingItems ? (
              <div className="py-4 px-4 bg-emerald-50/60 border border-emerald-100 rounded-xl text-emerald-800 text-xs sm:text-sm font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>✓ No hay elementos pendientes.</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {/* Alerta 1: Inscripciones pendientes */}
                {hasInscriptions && (
                  <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200 flex flex-col justify-between gap-3 shadow-xs">
                    <div className="flex items-start gap-2.5">
                      <span className="text-base shrink-0 select-none mt-0.5" role="img" aria-label="Alerta inscripciones">🔴</span>
                      <div className="min-w-0">
                        <p className="font-bold text-amber-950 text-xs sm:text-sm">
                          {alerts.pendingInscriptionsCount} {alerts.pendingInscriptionsCount === 1 ? "inscripción pendiente" : "inscripciones pendientes"} de validación o firma
                        </p>
                        <p className="text-[11px] text-amber-800/80 mt-0.5">
                          Expedientes en Secretaría del club
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 self-end">
                      <Link
                        href="/admin/secretaria?status=pending_revision"
                        className="text-xs font-bold text-amber-900 bg-amber-200/80 hover:bg-amber-200 px-3 py-1.5 rounded-lg transition-colors inline-flex items-center gap-1 shrink-0"
                      >
                        <span>Ir a secretaría</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                )}

                {/* Alerta: Jugadores validados sin equipo asignado */}
                {hasUnassignedFormalized && (
                  <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-300 flex flex-col justify-between gap-3 shadow-xs">
                    <div className="flex items-start gap-2.5">
                      <span className="text-base shrink-0 select-none mt-0.5" role="img" aria-label="Alerta sin equipo">⚠️</span>
                      <div className="min-w-0">
                        <p className="font-bold text-amber-950 text-xs sm:text-sm">
                          {alerts.unassignedFormalizedPlayersCount === 1
                            ? "Jugador validado sin equipo asignado"
                            : `${alerts.unassignedFormalizedPlayersCount} jugadores validados sin equipo asignado`}
                        </p>
                        <p className="text-[11px] text-amber-800/80 mt-0.5">
                          {alerts.unassignedFormalizedPlayersCount === 1
                            ? "Inscripción formalizada pendiente de asignación de plantilla"
                            : "Inscripciones formalizadas pendientes de asignación de plantilla"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 self-end">
                      {alerts.unassignedFormalizedPlayersCount === 1 && alerts.singleUnassignedPlayerId ? (
                        <Link
                          href={`/dashboard/club/jugador/${alerts.singleUnassignedPlayerId}`}
                          className="text-xs font-bold text-amber-900 bg-amber-200/80 hover:bg-amber-200 px-3 py-1.5 rounded-lg transition-colors inline-flex items-center gap-1 shrink-0"
                        >
                          <span>Ver jugador / Asignar equipo</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                      ) : (
                        <Link
                          href="/dashboard/club/miembros?team=unassigned"
                          className="text-xs font-bold text-amber-900 bg-amber-200/80 hover:bg-amber-200 px-3 py-1.5 rounded-lg transition-colors inline-flex items-center gap-1 shrink-0"
                        >
                          <span>Ver jugadores sin equipo</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                )}

                {/* Alerta 2: Cuotas pendientes */}
                {hasFees && (
                  <div className="p-4 rounded-xl bg-orange-50/60 border border-orange-200 flex flex-col justify-between gap-3 shadow-xs">
                    <div className="flex items-start gap-2.5">
                      <span className="text-base shrink-0 select-none mt-0.5" role="img" aria-label="Alerta cuotas">🟠</span>
                      <div className="min-w-0">
                        <p className="font-bold text-orange-950 text-xs sm:text-sm">
                          {alerts.pendingFeesCount} {alerts.pendingFeesCount === 1 ? "cuota pendiente" : "cuotas pendientes"} de cobro ({alerts.pendingFeesAmount.toFixed(2)} €)
                        </p>
                        <p className="text-[11px] text-orange-800/80 mt-0.5">
                          {alerts.hasPendingSepaRemittances
                            ? `${alerts.pendingSepaCount} domiciliadas listas para remesa SEPA`
                            : "Recibos pendientes en Tesorería"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 self-end">
                      <Link
                        href="/dashboard/treasury"
                        className="text-xs font-bold text-orange-900 bg-orange-200/80 hover:bg-orange-200 px-3 py-1.5 rounded-lg transition-colors inline-flex items-center gap-1 shrink-0"
                      >
                        <span>Ver Tesorería</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                )}

                {/* Alerta 3: Próximos partidos */}
                {hasMatches && (
                  <div className="p-4 rounded-xl bg-purple-50/60 border border-purple-200 flex flex-col justify-between gap-3 shadow-xs">
                    <div className="flex items-start gap-2.5">
                      <span className="text-base shrink-0 select-none mt-0.5" role="img" aria-label="Alerta partidos">🟡</span>
                      <div className="min-w-0">
                        <p className="font-bold text-purple-950 text-xs sm:text-sm">
                          {upcomingMatches.length} {upcomingMatches.length === 1 ? "partido próximo programado" : "partidos próximos programados"} en competición
                        </p>
                        <p className="text-[11px] text-purple-800/80 mt-0.5">
                          Jornadas federativas oficiales
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 self-end">
                      <Link
                        href="/dashboard/matches"
                        className="text-xs font-bold text-purple-900 bg-purple-200/80 hover:bg-purple-200 px-3 py-1.5 rounded-lg transition-colors inline-flex items-center gap-1 shrink-0"
                      >
                        <span>Ver calendario</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                )}

                {/* Alerta 4: Apercibidos por tarjetas */}
                {hasApercibidos && (
                  <div className="p-4 rounded-xl bg-rose-50/60 border border-rose-200 flex flex-col justify-between gap-3 shadow-xs">
                    <div className="flex items-start gap-2.5">
                      <span className="text-base shrink-0 select-none mt-0.5" role="img" aria-label="Alerta tarjetas">⚠️</span>
                      <div className="min-w-0">
                        <p className="font-bold text-rose-950 text-xs sm:text-sm">
                          {alerts.apercibidosCount} {alerts.apercibidosCount === 1 ? "jugador apercibido" : "jugadores apercibidos"} (a 1 amarilla de sanción)
                        </p>
                        <p className="text-[11px] text-rose-800/80 mt-0.5">
                          Riesgo de sanción federativa en la próxima jornada
                        </p>
                      </div>
                    </div>
                    <Link
                      href="/dashboard/matches?view=disciplina"
                      className="self-end text-xs font-bold text-rose-900 bg-rose-200/80 hover:bg-rose-200 px-3 py-1.5 rounded-lg transition-colors inline-flex items-center gap-1 shrink-0"
                    >
                      <span>Ver disciplina</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                )}

                {/* Alerta 5: Partidos sin resultado */}
                {hasUnreported && (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-300 flex flex-col justify-between gap-3 shadow-xs">
                    <div className="flex items-start gap-2.5">
                      <span className="text-base shrink-0 select-none mt-0.5" role="img" aria-label="Alerta actas">📋</span>
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 text-xs sm:text-sm">
                          {alerts.unreportedMatchesCount} {alerts.unreportedMatchesCount === 1 ? "partido finalizado" : "partidos finalizados"} sin marcador
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Pendiente de registrar resultado en acta oficial
                        </p>
                      </div>
                    </div>
                    <Link
                      href="/dashboard/matches?view=actas"
                      className="self-end text-xs font-bold text-slate-800 bg-slate-200 hover:bg-slate-300 px-3 py-1.5 rounded-lg transition-colors inline-flex items-center gap-1 shrink-0"
                    >
                      <span>Cargar actas</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                )}

                {/* Alerta 6: Bajas médicas y enfermería */}
                {hasInjuries && (
                  <div className="p-4 rounded-xl bg-rose-50/60 border border-rose-200 flex flex-col justify-between gap-3 shadow-xs">
                    <div className="flex items-start gap-2.5">
                      <span className="text-base shrink-0 select-none mt-0.5" role="img" aria-label="Alerta enfermería">🩺</span>
                      <div className="min-w-0">
                        <p className="font-bold text-rose-950 text-xs sm:text-sm">
                          {alerts.activeInjuriesCount} {alerts.activeInjuriesCount === 1 ? "jugador de baja médica" : "jugadores de baja médica"} en enfermería
                        </p>
                        <p className="text-[11px] text-rose-800/80 mt-0.5">
                          Seguimiento clínico y proceso de recuperación RTS
                        </p>
                      </div>
                    </div>
                    <Link
                      href="/dashboard/club/miembros"
                      className="self-end text-xs font-bold text-rose-900 bg-rose-200/80 hover:bg-rose-200 px-3 py-1.5 rounded-lg transition-colors inline-flex items-center gap-1 shrink-0"
                    >
                      <span>Ver miembros</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })()}

      {/* ── 2. BLOQUE: AGENDA Y COMUNICACIONES ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* AGENDA (2 columnas en desktop) */}
        <section className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
          {/* Cálculo de partidos de la jornada del fin de semana en curso + descanso para equipos sin partido */}
          {(() => {
            type AgendaMatchItem = (typeof upcomingMatches)[number] & {
              isByeWeek?: boolean;
              isClubBreak?: boolean;
              breakWeekendLabel?: string;
            };

            // 1. Delimitar la semana ISO actual en Europe/Madrid (Lunes a Domingo) usando snapshot del servidor para hidratación determinista
            const fallbackMadrid = agenda?.weekBounds ? null : getMadridDateInfo(new Date());
            const currentWeekStartYmd =
              agenda?.weekBounds?.weekStartYmd ||
              shiftYmd(fallbackMadrid!.year, fallbackMadrid!.month, fallbackMadrid!.day, -(fallbackMadrid!.weekday - 1));
            const currentWeekEndYmd =
              agenda?.weekBounds?.weekEndYmd ||
              shiftYmd(fallbackMadrid!.year, fallbackMadrid!.month, fallbackMadrid!.day, 7 - fallbackMadrid!.weekday);
            const currentSatYmd =
              agenda?.weekBounds?.satYmd ||
              shiftYmd(fallbackMadrid!.year, fallbackMadrid!.month, fallbackMadrid!.day, 6 - fallbackMadrid!.weekday);

            // 2. Determinar la semana objetivo de la próxima jornada del club:
            //    - Si hay partidos esta semana (Lunes-Domingo), usamos esta semana.
            //    - Si esta semana hay parón/puente (0 partidos en todo el club), usamos la semana del próximo partido del club.
            const hasMatchesCurrentWeek = upcomingMatches.some((m) => {
              if (!m.fechaHora) return false;
              const d = new Date(m.fechaHora);
              if (isNaN(d.getTime())) return false;
              const matchYmd = getMadridDateInfo(d).ymd;
              return matchYmd >= currentWeekStartYmd && matchYmd <= currentWeekEndYmd;
            });

            let weekStartYmd = currentWeekStartYmd;
            let weekEndYmd = currentWeekEndYmd;
            let satYmd = currentSatYmd;

            if (!hasMatchesCurrentWeek && upcomingMatches.length > 0) {
              const firstValid = upcomingMatches.find((m) => m.fechaHora && !isNaN(new Date(m.fechaHora).getTime()));
              if (firstValid) {
                const fm = getMadridDateInfo(new Date(firstValid.fechaHora));
                weekStartYmd = shiftYmd(fm.year, fm.month, fm.day, -(fm.weekday - 1));
                weekEndYmd = shiftYmd(fm.year, fm.month, fm.day, 7 - fm.weekday);
                satYmd = shiftYmd(fm.year, fm.month, fm.day, 6 - fm.weekday);
              }
            }

            const currentWeekendDateRange = formatWeekendLabel(currentSatYmd, currentWeekEndYmd);
            const weekendDateRange = formatWeekendLabel(satYmd, weekEndYmd);
            const isClubWideBreakThisWeek = !hasMatchesCurrentWeek && upcomingMatches.length > 0;

            // 3. Filtrar únicamente los partidos de esa jornada objetivo (NO adelantar partidos del fin de semana siguiente)
            const thisWeekMatches: AgendaMatchItem[] = upcomingMatches
              .filter((m) => {
                if (!m.fechaHora) return false;
                const d = new Date(m.fechaHora);
                if (isNaN(d.getTime())) return false;
                const matchYmd = getMadridDateInfo(d).ymd;
                return matchYmd >= weekStartYmd && matchYmd <= weekEndYmd;
              })
              .sort((a, b) => {
                const dateA = a.fechaHora ? new Date(a.fechaHora).getTime() : 0;
                const dateB = b.fechaHora ? new Date(b.fechaHora).getTime() : 0;
                return dateA - dateB;
              });

            // 3. Lista completa de equipos activos de la temporada vigente
            const activeTeamsList =
              agenda?.activeTeams && agenda.activeTeams.length > 0
                ? agenda.activeTeams
                : (sports?.teamStats || []).map((t) => ({
                    id: t.teamId,
                    name: t.teamName,
                    category: t.teamCategory || "",
                    color: "#4F46E5",
                  }));

            // 4. Detectar equipos que descansan este fin de semana (sin partido en la semana actual)
            const teamsWithMatchIds = new Set<string>();
            const teamsWithMatchNames = new Set<string>();
            for (const m of thisWeekMatches) {
              if (m.teamId) teamsWithMatchIds.add(m.teamId);
              if (m.teamName) teamsWithMatchNames.add(m.teamName.toLowerCase().trim());
            }

            const byeWeekItems: AgendaMatchItem[] =
              upcomingMatches.length > 0
                ? activeTeamsList
                    .filter((t) => {
                      const normName = t.name.toLowerCase().trim();
                      return !teamsWithMatchIds.has(t.id) && !teamsWithMatchNames.has(normName);
                    })
                    .sort((a, b) => a.name.localeCompare(b.name, "es"))
                    .map((t) => ({
                      id: `descanso-${t.id}-${weekEndYmd}`,
                      teamId: t.id,
                      fechaHora: `${weekEndYmd}T12:00:00+01:00`,
                      rivalNombre: "",
                      lugar: "",
                      esLocal: true,
                      estado: "Descanso",
                      tipoPartido: "liga",
                      resultadoPropio: null,
                      resultadoRival: null,
                      teamName: t.name,
                      teamCategory: t.category || "",
                      teamColor: t.color || "#4F46E5",
                      isByeWeek: true,
                    }))
                : [];

            // 5. Jornada primaria: partidos de esta semana + tarjetas de descanso de los equipos sin partido
            const primaryMatches: AgendaMatchItem[] = [...thisWeekMatches, ...byeWeekItems];
            const thisWeekMatchIds = new Set(thisWeekMatches.map((m) => m.id));
            const remainingMatches = upcomingMatches.filter((m) => !thisWeekMatchIds.has(m.id));

            // 6. En vista completa desplegada, intercalar tarjetas de "Parón de Liga / Jornada de descanso"
            //    para cualquier fin de semana vacío entre jornadas (ej. 26-27/12 y 02-03/01 en Navidad)
            const fullCalendarWithBreaks: AgendaMatchItem[] = [];
            if (showAllAgendaMatches) {
              let prevSunYmd: string | null = null;
              for (const m of upcomingMatches) {
                if (m.fechaHora) {
                  const d = new Date(m.fechaHora);
                  if (!isNaN(d.getTime())) {
                    const info = getMadridDateInfo(d);
                    const mWeekStart = shiftYmd(info.year, info.month, info.day, -(info.weekday - 1));
                    const mWeekEnd = shiftYmd(info.year, info.month, info.day, 7 - info.weekday);
                    if (prevSunYmd) {
                      let [py, pm, pd] = prevSunYmd.split("-").map(Number);
                      let guard = 0;
                      while (guard < 8) {
                        guard++;
                        const nextSun = shiftYmd(py, pm, pd, 7);
                        if (nextSun >= mWeekStart) break;
                        const [ny, nm, nd] = nextSun.split("-").map(Number);
                        const nextSat = shiftYmd(ny, nm, nd, -1);
                        fullCalendarWithBreaks.push({
                          id: `paron-liga-${nextSun}`,
                          fechaHora: `${nextSun}T12:00:00+01:00`,
                          rivalNombre: "",
                          lugar: "",
                          esLocal: true,
                          estado: "Descanso",
                          tipoPartido: "liga",
                          resultadoPropio: null,
                          resultadoRival: null,
                          teamName: "Todos los equipos del club",
                          teamCategory: "",
                          teamColor: "#D97706",
                          isByeWeek: true,
                          isClubBreak: true,
                          breakWeekendLabel: formatWeekendLabel(nextSat, nextSun),
                        });
                        py = ny;
                        pm = nm;
                        pd = nd;
                      }
                    }
                    prevSunYmd = mWeekEnd;
                  }
                }
                fullCalendarWithBreaks.push(m);
              }
            }

            const displayedMatches: AgendaMatchItem[] = showAllAgendaMatches ? fullCalendarWithBreaks : primaryMatches;

            const isMatchRest = (m: AgendaMatchItem) =>
              Boolean(m.isByeWeek) ||
              m.estado === "Descanso" ||
              /\bdescans(a|o)\b/i.test(m.rivalNombre || "");
            const restCount = primaryMatches.filter(isMatchRest).length;
            const playingCount = primaryMatches.length - restCount;
            const totalClubTeamsCount = activeTeamsList.length || kpis.activeTeams || 7;

            return (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 bg-purple-50 text-purple-600 rounded-lg">
                      <CalendarDays className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="font-bold text-slate-900 text-base">Agenda del Club</h2>
                      <p className="text-[11px] text-slate-400 font-medium">
                        Jornada del fin de semana ({weekendDateRange}) · {totalClubTeamsCount} equipos del club
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
                      <button
                        onClick={() => setAgendaTab("partidos")}
                        className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg transition-all text-center cursor-pointer ${agendaTab === "partidos" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"}`}
                      >
                        {showAllAgendaMatches
                          ? `Partidos de la Jornada (${upcomingMatches.length})`
                          : `Partidos de la Jornada (${playingCount}${restCount > 0 ? ` · ${restCount} desc.` : ""})`}
                      </button>
                      <button
                        onClick={() => setAgendaTab("entrenamientos")}
                        className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg transition-all text-center cursor-pointer ${agendaTab === "entrenamientos" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"}`}
                      >
                        Entrenamientos ({agenda?.upcomingTrainings?.length || 0})
                      </button>
                    </div>
                    <Link
                      href="/dashboard/events"
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-800 hidden sm:inline-flex items-center gap-0.5 ml-1 shrink-0"
                    >
                      <span>Ver calendario completo</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>

                {agendaTab === "partidos" ? (
                  upcomingMatches.length === 0 ? (
                    <div className="py-10 text-center text-slate-400 space-y-2">
                      <CalendarDays className="w-8 h-8 mx-auto text-slate-300" />
                      <p className="text-sm font-medium text-slate-600">No hay partidos inmediatos programados</p>
                      <p className="text-xs text-slate-400">Consulta el calendario de competición para ver todas las jornadas.</p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {isClubWideBreakThisWeek && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-amber-50/90 border border-amber-300 ring-1 ring-amber-200/80">
                          <div className="flex items-start sm:items-center gap-2.5">
                            <span className="mt-1 sm:mt-0 w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
                            <div>
                              <p className="text-xs font-black text-amber-950 uppercase tracking-wider">
                                Jornada de descanso · Fin de semana {currentWeekendDateRange}
                              </p>
                              <p className="text-[11px] font-medium text-amber-800 mt-0.5">
                                Todos los equipos del club descansan este fin de semana. Próxima jornada oficial:{" "}
                                <span className="font-bold">{weekendDateRange}</span>.
                              </p>
                            </div>
                          </div>
                          <span className="self-start sm:self-center text-[10px] font-black uppercase tracking-wider text-amber-900 bg-amber-200/90 border border-amber-400 px-2.5 py-1 rounded-lg shrink-0">
                            Parón de Liga
                          </span>
                        </div>
                      )}
                      <div className="space-y-2.5 sm:space-y-0 sm:divide-y sm:divide-slate-100">
                        {displayedMatches.map((m) => {
                          if (m.isClubBreak) {
                            return (
                              <div
                                key={m.id}
                                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 my-1.5 rounded-2xl bg-amber-50/90 border border-amber-300 ring-1 ring-amber-200/80"
                              >
                                <div className="flex items-start sm:items-center gap-2.5">
                                  <span className="mt-1 sm:mt-0 w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                                  <div>
                                    <p className="text-xs font-black text-amber-950 uppercase tracking-wider">
                                      Jornada de descanso · Fin de semana {m.breakWeekendLabel}
                                    </p>
                                    <p className="text-[11px] font-medium text-amber-800 mt-0.5">
                                      Todos los equipos del club descansan este fin de semana (sin partidos programados).
                                    </p>
                                  </div>
                                </div>
                                <span className="self-start sm:self-center text-[10px] font-black uppercase tracking-wider text-amber-900 bg-amber-200/90 border border-amber-400 px-2.5 py-1 rounded-lg shrink-0">
                                  Parón de Liga
                                </span>
                              </div>
                            );
                          }
                          const { dateStr, timeStr, dayName } = formatMadridMatchDate(m.fechaHora);
                          const isLive = m.estado === "En curso";
                          const hasScores = m.resultadoPropio !== null && m.resultadoRival !== null;
                          const isFinished = m.estado === "Finalizado" && hasScores;
                          const isSuspended = m.estado === "Suspendido";
                          const isPostponed = m.estado === "Aplazado";
                          const isRivalDescansaText = /\bdescans(a|o)\b/i.test(m.rivalNombre || "");
                          const isCalendarBye = Boolean(m.isByeWeek) || isRivalDescansaText;
                          const isDescanso = m.estado === "Descanso" || isCalendarBye;
                          const isRivalRetirado = isDescanso && !isCalendarBye;
                          const homeScore = m.esLocal ? (m.resultadoPropio ?? 0) : (m.resultadoRival ?? 0);
                          const awayScore = m.esLocal ? (m.resultadoRival ?? 0) : (m.resultadoPropio ?? 0);

                          return (
                            <React.Fragment key={m.id}>
                              {/* ── Vista Móvil (< sm): Centrado, legible y con nombres completos ── */}
                              <div className={`sm:hidden p-3.5 border rounded-2xl space-y-2.5 text-center transition-all shadow-2xs ${
                                isDescanso
                                  ? "bg-amber-50/70 hover:bg-amber-50/90 border-amber-300 ring-1 ring-amber-200"
                                  : "bg-slate-50/70 hover:bg-slate-50 border-slate-200/80"
                              }`}>
                                {/* Fila superior centrada: Fecha/Hora y Badges */}
                                <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs">
                                  {isCalendarBye ? (
                                    <span className="inline-flex items-center gap-1.5 font-bold text-amber-900 bg-white px-2.5 py-1 rounded-lg border border-amber-200 shadow-2xs">
                                      <Calendar className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                      <span className="uppercase text-[11px] font-black">Fin de semana · {weekendDateRange}</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 font-bold text-slate-700 bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-2xs">
                                      <Calendar className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                      <span className="uppercase text-[11px] font-black">{dayName ? `${dayName}, ` : ""}{dateStr}</span>
                                      <span className="text-slate-300">·</span>
                                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                      <span className="font-black text-slate-900 text-xs">{timeStr}</span>
                                    </span>
                                  )}

                                  {m.tipoPartido === 'amistoso' && !isDescanso && (
                                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-lg bg-purple-100 text-purple-700 border border-purple-200">
                                      Amistoso
                                    </span>
                                  )}

                                  {isLive ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-700 bg-emerald-100 border border-emerald-200 px-2.5 py-0.5 rounded-full animate-pulse">
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                      EN DIRECTO {homeScore} - {awayScore}
                                    </span>
                                  ) : isFinished ? (
                                    <span className="text-[11px] font-bold text-slate-700 bg-slate-200 px-2 py-0.5 rounded-lg">
                                      Finalizado {homeScore} - {awayScore}
                                    </span>
                                  ) : isSuspended ? (
                                    <span className="text-[11px] font-black text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-lg uppercase">
                                      Suspendido
                                    </span>
                                  ) : isPostponed ? (
                                    <span className="text-[11px] font-black text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg uppercase">
                                      Aplazado
                                    </span>
                                  ) : isDescanso ? (
                                    <span className="text-xs font-black text-amber-900 bg-amber-200/90 border border-amber-400 px-3 py-1 rounded-lg uppercase tracking-wider shadow-2xs inline-flex items-center gap-1.5">
                                      <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                                      JORNADA DE DESCANSO
                                    </span>
                                  ) : (
                                    <>
                                      <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${
                                        m.esLocal
                                          ? "text-emerald-700 bg-emerald-50 border-emerald-200"
                                          : "text-amber-700 bg-amber-50 border-amber-200"
                                      }`}>
                                        {m.esLocal ? "Local" : "Visitante"}
                                      </span>
                                      <MatchKitBadge
                                        equipacionAsignada={m.equipacionAsignada}
                                        equipacionPreparada={m.equipacionPreparada}
                                        conflictoEquipacion={m.conflictoEquipacion}
                                        rivalCamisetaColor={m.rivalCamisetaColor}
                                        esLocal={m.esLocal}
                                        size="xs"
                                      />
                                    </>
                                  )}
                                </div>

                                {/* Enfrentamiento centrado con nombres completos sin recortar */}
                                {isCalendarBye ? (
                                  <div className="py-1.5 px-1 space-y-2">
                                    <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                      <span
                                        className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                                        style={{ backgroundColor: m.teamColor || "#4F46E5" }}
                                        title={m.teamName}
                                      />
                                      <span className="text-sm font-black text-indigo-950 leading-snug break-words">
                                        {m.teamName}
                                      </span>
                                    </div>
                                    <div className="flex flex-col items-center gap-1">
                                      <span className="text-[11px] font-bold text-amber-800 bg-amber-100/90 px-3 py-0.5 rounded-full border border-amber-300">
                                        Sin partido este fin de semana
                                      </span>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="py-1 px-1 space-y-1.5">
                                    {/* Equipo Local */}
                                    <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                      {m.esLocal && (
                                        <span
                                          className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                                          style={{ backgroundColor: m.teamColor || "#4F46E5" }}
                                          title={m.teamName}
                                        />
                                      )}
                                      <span className={`text-sm font-extrabold leading-snug break-words ${m.esLocal ? "text-indigo-950 font-black" : "text-slate-800"}`}>
                                        {m.esLocal ? m.teamName : m.rivalNombre}
                                      </span>
                                      {m.homePosition && (
                                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200/70 shadow-2xs">
                                          {m.homePosition}º
                                        </span>
                                      )}
                                    </div>

                                    {/* Divisor central con VS o Marcador */}
                                    <div className="flex items-center justify-center gap-2 py-0.5">
                                      <div className="h-px bg-slate-200 w-10" />
                                      {isLive || isFinished ? (
                                        <span className="text-sm font-black px-3 py-0.5 bg-slate-900 text-white rounded-lg shadow-2xs tracking-wide">
                                          {homeScore} - {awayScore}
                                        </span>
                                      ) : isSuspended ? (
                                        <span className="text-[10px] font-black uppercase text-rose-600 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">
                                          SUSPENDIDO
                                        </span>
                                      ) : isPostponed ? (
                                        <span className="text-[10px] font-black uppercase text-amber-600 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                                          APLAZADO
                                        </span>
                                      ) : isRivalRetirado ? (
                                        <div className="flex flex-col items-center gap-1 my-1">
                                          <span className="text-xs font-black uppercase text-amber-950 bg-amber-200/90 border-2 border-amber-400 px-4 py-1 rounded-xl shadow-xs tracking-wider">
                                            DESCANSO
                                          </span>
                                          <span className="text-[10px] font-black uppercase text-amber-800 tracking-widest bg-amber-100/90 px-2.5 py-0.5 rounded-full border border-amber-300">
                                            Rival Retirado de Competición
                                          </span>
                                        </div>
                                      ) : (
                                        <span className="text-[10px] font-black uppercase text-indigo-600 bg-indigo-50 px-2.5 py-0.5 rounded-md border border-indigo-100 tracking-wider">
                                          VS
                                        </span>
                                      )}
                                      <div className="h-px bg-slate-200 w-10" />
                                    </div>

                                    {/* Equipo Visitante */}
                                    <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                      {!m.esLocal && (
                                        <span
                                          className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                                          style={{ backgroundColor: m.teamColor || "#4F46E5" }}
                                          title={m.teamName}
                                        />
                                      )}
                                      <span className={`text-sm font-extrabold leading-snug break-words ${!m.esLocal ? "text-indigo-950 font-black" : "text-slate-800"}`}>
                                        {m.esLocal ? m.rivalNombre : m.teamName}
                                      </span>
                                      {m.awayPosition && (
                                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200/70 shadow-2xs">
                                          {m.awayPosition}º
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                )}

                                {/* Pie de detalles centrados: Categoría y Campo/Lugar */}
                                {(m.teamCategory || (!isCalendarBye && m.lugar && !['local', 'visitante'].includes(m.lugar.toLowerCase()))) && (
                                  <div className="pt-2 border-t border-slate-200/60 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[11px] text-slate-500 font-medium">
                                    {m.teamCategory && (
                                      <span className="text-indigo-700 bg-indigo-50/80 px-2 py-0.5 rounded-md font-semibold text-[10px]">
                                        {m.teamCategory}
                                      </span>
                                    )}
                                    {!isCalendarBye && m.lugar && !['local', 'visitante'].includes(m.lugar.toLowerCase()) && (
                                      <span className="inline-flex items-center gap-1 text-slate-500 text-[10px]">
                                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                                        <span className="break-words">{m.lugar}</span>
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* ── Vista Desktop (sm: en adelante): Formato fila horizontal ── */}
                              <div className={`hidden sm:flex py-3 first:pt-1 last:pb-1 sm:items-center justify-between gap-3 rounded-xl px-2.5 -mx-2 transition-all ${
                                isDescanso
                                  ? "bg-amber-50/70 hover:bg-amber-100/60 border border-amber-300 ring-1 ring-amber-200"
                                  : "hover:bg-slate-50/70"
                              }`}>
                                <div className="flex items-center gap-3 min-w-0 flex-1">
                                  <div className="w-24 min-w-[90px] text-center shrink-0">
                                    {isCalendarBye ? (
                                      <>
                                        <div className="text-[10px] font-bold text-amber-700 uppercase whitespace-nowrap">
                                          Fin de semana
                                        </div>
                                        <div className="text-xs font-black text-amber-950">
                                          {weekendDateRange}
                                        </div>
                                      </>
                                    ) : (
                                      <>
                                        <div className="text-[11px] font-bold text-slate-500 uppercase whitespace-nowrap">
                                          {dayName ? `${dayName} ` : ""}{dateStr}
                                        </div>
                                        <div className="text-xs font-black text-slate-800 flex items-center justify-center gap-1">
                                          <Clock className="w-3 h-3 text-slate-400" />
                                          {timeStr}
                                        </div>
                                      </>
                                    )}
                                  </div>

                                  <div className="space-y-0.5 min-w-0 flex-1">
                                    {isCalendarBye ? (
                                      <>
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span
                                            className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                                            style={{ backgroundColor: m.teamColor || "#4F46E5" }}
                                          />
                                          <span className="text-xs font-black text-indigo-950">
                                            {m.teamName}
                                          </span>
                                          <span className="text-[11px] font-semibold text-amber-800">
                                            · Descansa esta jornada
                                          </span>
                                        </div>
                                        {m.teamCategory && (
                                          <div className="flex items-center gap-2 text-[11px] text-slate-500 flex-wrap">
                                            <span className="text-slate-500 shrink-0">{m.teamCategory}</span>
                                          </div>
                                        )}
                                      </>
                                    ) : (
                                      <>
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span className="inline-flex items-center gap-1.5">
                                            <span className={`text-xs font-extrabold ${m.esLocal ? "text-indigo-950 font-black" : "text-slate-800"}`}>
                                              {m.esLocal ? m.teamName : m.rivalNombre}
                                            </span>
                                            {m.homePosition && (
                                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200/70 shadow-2xs">
                                                {m.homePosition}º
                                              </span>
                                            )}
                                          </span>
                                          <span className="text-[10px] text-slate-400 font-bold shrink-0">
                                            {isDescanso ? "·" : "vs"}
                                          </span>
                                          <span className="inline-flex items-center gap-1.5">
                                            <span className={`text-xs font-extrabold ${!m.esLocal ? "text-indigo-950 font-black" : "text-slate-800"}`}>
                                              {m.esLocal ? m.rivalNombre : m.teamName}
                                            </span>
                                            {isRivalRetirado && (
                                              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.2 rounded">
                                                Rival Retirado
                                              </span>
                                            )}
                                            {m.awayPosition && (
                                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200/70 shadow-2xs">
                                                {m.awayPosition}º
                                              </span>
                                            )}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-2 text-[11px] text-slate-500 flex-wrap">
                                          <span
                                            className="inline-block w-2 h-2 rounded-full shrink-0"
                                            style={{ backgroundColor: m.teamColor || "#4F46E5" }}
                                          />
                                          <span className="font-semibold text-slate-700">{m.teamName}</span>
                                          {m.teamCategory && (
                                            <span className="text-slate-400 shrink-0">· {m.teamCategory}</span>
                                          )}
                                          {m.lugar && !['local', 'visitante'].includes(m.lugar.toLowerCase()) && (
                                            <span className="inline-flex items-center gap-0.5 text-slate-400">
                                              · <MapPin className="w-2.5 h-2.5 text-slate-400 inline shrink-0" /> {m.lugar}
                                            </span>
                                          )}
                                        </div>
                                      </>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  {isLive ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-700 bg-emerald-100 border border-emerald-200 px-2.5 py-0.5 rounded-full animate-pulse">
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                      EN DIRECTO {homeScore} - {awayScore}
                                    </span>
                                  ) : isFinished ? (
                                    <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200">
                                      {homeScore} - {awayScore}
                                    </span>
                                  ) : isSuspended ? (
                                    <span className="text-[11px] font-black text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-lg uppercase">
                                      Suspendido
                                    </span>
                                  ) : isPostponed ? (
                                    <span className="text-[11px] font-black text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-lg uppercase">
                                      Aplazado
                                    </span>
                                  ) : isDescanso ? (
                                    <div className="flex flex-col items-end gap-1">
                                      <span className="text-xs font-black text-amber-950 bg-amber-200/90 border border-amber-400 px-3 py-1 rounded-lg uppercase tracking-wider shadow-2xs inline-flex items-center gap-1.5">
                                        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                                        JORNADA DE DESCANSO
                                      </span>
                                      <span className="text-[10px] font-bold text-amber-800 uppercase tracking-tight bg-amber-100/90 px-2 py-0.5 rounded border border-amber-300">
                                        {isRivalRetirado ? "Rival Retirado" : "Sin partido este fin de semana"}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-1.5">
                                      {m.tipoPartido === 'amistoso' && (
                                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-lg bg-purple-100 text-purple-700 border border-purple-200">
                                          Amistoso
                                        </span>
                                      )}
                                      <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${
                                        m.esLocal
                                          ? "text-emerald-700 bg-emerald-50 border-emerald-200"
                                          : "text-amber-700 bg-amber-50 border-amber-200"
                                      }`}>
                                        {m.esLocal ? "Local" : "Visitante"}
                                      </span>
                                      <MatchKitBadge
                                        equipacionAsignada={m.equipacionAsignada}
                                        equipacionPreparada={m.equipacionPreparada}
                                        conflictoEquipacion={m.conflictoEquipacion}
                                        rivalCamisetaColor={m.rivalCamisetaColor}
                                        esLocal={m.esLocal}
                                        size="xs"
                                      />
                                    </div>
                                  )}
                                </div>
                              </div>
                            </React.Fragment>
                          );
                        })}
                      </div>

                      {/* Desplegable para ver el resto de partidos del calendario */}
                      {remainingMatches.length > 0 && (
                        <div className="pt-3 border-t border-slate-100 flex items-center justify-center">
                          <button
                            type="button"
                            onClick={() => setShowAllAgendaMatches(!showAllAgendaMatches)}
                            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 text-indigo-700 text-xs font-bold rounded-xl transition-all shadow-2xs group cursor-pointer text-center"
                          >
                            {showAllAgendaMatches ? (
                              <>
                                <ChevronUp className="w-4 h-4 text-indigo-500 group-hover:-translate-y-0.5 transition-transform" />
                                <span>Ver solo la jornada de este fin de semana</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-4 h-4 text-indigo-500 group-hover:translate-y-0.5 transition-transform" />
                                <span>Ver resto de partidos del calendario (+{remainingMatches.length} más)</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  )
                ) : (
                  agenda?.upcomingTrainings && agenda.upcomingTrainings.length > 0 ? (
                    <div className="space-y-2.5 sm:space-y-0 sm:divide-y sm:divide-slate-100">
                      {agenda.upcomingTrainings.map((t) => {
                        const [tYear, tMonth, tDay] = (t.date || '').split('-');
                        const tDateStr = tYear && tMonth && tDay ? `${tDay}-${tMonth}-${tYear}` : t.date;
                        const tTimeStr = (t.startTime || "18:00").slice(0, 5);

                        return (
                          <React.Fragment key={t.id}>
                            {/* Vista Móvil Entrenamientos */}
                            <div className="sm:hidden p-3.5 bg-slate-50/70 hover:bg-slate-50 border border-slate-200/80 rounded-2xl space-y-2 text-center transition-all shadow-2xs">
                              <div className="flex items-center justify-center gap-2 text-xs">
                                <span className="inline-flex items-center gap-1.5 font-bold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-100">
                                  <Calendar className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                  <span className="text-[11px] uppercase font-bold">{tDateStr}</span>
                                  <span className="text-indigo-300">·</span>
                                  <Clock className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                  <span className="text-xs font-black">{tTimeStr}</span>
                                </span>
                                <span className="text-[11px] font-bold text-slate-700 bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-2xs">
                                  {t.eventType}
                                </span>
                              </div>
                              <div className="py-0.5">
                                <p className="text-sm font-extrabold text-slate-900 leading-snug">{t.title}</p>
                                <p className="text-xs text-slate-500 font-medium mt-0.5">
                                  {t.teamName} · {t.location || "Campo de fútbol"}
                                </p>
                              </div>
                            </div>

                            {/* Vista Desktop Entrenamientos */}
                            <div className="hidden sm:flex py-3 first:pt-1 last:pb-1 sm:items-center justify-between gap-3 hover:bg-slate-50/70 rounded-xl px-2.5 -mx-2 transition-colors">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-24 min-w-[90px] text-center shrink-0">
                                  <div className="text-[11px] font-bold text-indigo-600 uppercase whitespace-nowrap">{tDateStr}</div>
                                  <div className="text-xs font-black text-slate-800 flex items-center justify-center gap-1">
                                    <Clock className="w-3 h-3 text-indigo-400" />
                                    {tTimeStr}
                                  </div>
                                </div>
                                <div className="space-y-0.5 min-w-0">
                                  <p className="text-xs font-bold text-slate-900">{t.title}</p>
                                  <p className="text-[11px] text-slate-500">
                                    {t.teamName} · {t.location || "Campo de fútbol"}
                                  </p>
                                </div>
                              </div>
                              <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-0.5 rounded-lg shrink-0">
                                {t.eventType}
                              </span>
                            </div>
                          </React.Fragment>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="py-10 text-center text-slate-400 space-y-2">
                      <ClipboardCheck className="w-8 h-8 mx-auto text-slate-300" />
                      <p className="text-sm font-medium text-slate-600">No hay sesiones inmediatas en agenda</p>
                      <p className="text-xs text-slate-400">Las sesiones de entrenamiento se planifican en el calendario oficial.</p>
                    </div>
                  )
                )}
              </>
            );
          })()}

          <div className="pt-2 border-t border-slate-100 sm:hidden">
            <Link
              href="/dashboard/events"
              className="w-full text-center py-2 text-xs font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center justify-center gap-1"
            >
              <span>Ver calendario completo</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </section>

        {/* COMUNICACIONES (1 columna en desktop) */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-sky-50 text-sky-600 rounded-lg">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <h2 className="font-bold text-slate-900 text-base">Comunicaciones</h2>
              </div>
              <span className="text-[11px] font-bold px-2 py-0.5 bg-sky-50 text-sky-700 rounded-full border border-sky-200">
                {communications?.activeChannelsCount ?? 9} canales
              </span>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Radio className="w-3.5 h-3.5 text-sky-600" />
                <span>Canal Oficial de Anuncios</span>
              </div>
              {communications?.latestAnnouncement ? (
                <div className="space-y-1">
                  <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
                    &ldquo;{communications.latestAnnouncement.content}&rdquo;
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {new Date(communications.latestAnnouncement.createdAt).toLocaleDateString("es-ES", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-500 leading-relaxed">
                  Canales de equipo y anuncios institucionales operativos. Avisos automáticos por correo activos.
                </p>
              )}
            </div>
          </div>

          <Link
            href="/dashboard/mensajes"
            className="w-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold py-2.5 px-4 rounded-xl transition-colors flex items-center justify-center gap-2 shadow-xs mt-4"
          >
            <MessageSquare className="w-3.5 h-3.5 text-sky-300" />
            <span>Abrir Mensajería del Club</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </section>

      </div>

      {/* ── 3. BLOQUE: SITUACIÓN DEPORTIVA ── */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-blue-50 text-blue-600 rounded-lg">
              <Trophy className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-base">Situación Deportiva</h2>
              <p className="text-[11px] text-slate-400">Datos consolidados de competición oficial y rendimiento del club</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard/club/estadisticas"
              className="text-xs font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1"
            >
              <span>Ver estadísticas completas</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* 4 KPIs Principales */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          {/* Jugadores */}
          <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Jugadores</span>
              <Users className="w-4 h-4 text-blue-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl sm:text-3xl font-black text-slate-900">{kpis.activePlayers}</span>
              <span className="text-[11px] font-medium text-slate-400">federados</span>
            </div>
            <Link
              href="/dashboard/club/miembros"
              className="text-[11px] font-bold text-blue-600 hover:text-blue-800 mt-2 inline-flex items-center gap-1"
            >
              <span>Ver directorio</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          {/* Equipos */}
          <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Equipos</span>
              <Shield className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl sm:text-3xl font-black text-slate-900">{kpis.activeTeams}</span>
              <span className="text-[11px] font-medium text-slate-400">en competición</span>
            </div>
            <p className="text-[10px] text-slate-500 mt-0.5 font-medium">
              {(() => {
                const stats = sports?.teamStats || [];
                const ffcvCount = stats.filter(t => t.competitionName && t.competitionName !== 'No federado' && t.competitionName !== 'Liga Brave').length;
                const braveCount = stats.filter(t => t.competitionName === 'Liga Brave' || t.teamCategory === 'Liga Brave').length;
                return `${ffcvCount} FFCV Oficiales · ${braveCount} Liga Brave`;
              })()}
            </p>
            <Link
              href="/dashboard/equipos"
              className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 mt-2 inline-flex items-center gap-1"
            >
              <span>Ver equipos</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          {/* Efectividad Global Auditada */}
          <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Efectividad</span>
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl sm:text-3xl font-black text-slate-900">
                {typeof sports?.globalWinRate === "number" ? sports.globalWinRate.toFixed(1) : "0.0"}%
              </span>
              <span className="text-[11px] font-medium text-emerald-600 font-bold">victorias</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1 truncate">
              {sports?.wins ?? 0}V · {sports?.draws ?? 0}E · {sports?.losses ?? 0}D ({sports?.totalPlayedMatches ?? 0} oficiales)
            </div>
            <div className="text-[10px] text-indigo-600 font-semibold mt-0.5">
              {sports?.points ?? 0} pts · {typeof sports?.pointsPercentage === "number" ? sports.pointsPercentage.toFixed(1) : "0.0"}% puntos
            </div>
          </div>

          {/* Asistencia Semanal */}
          <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Asistencia</span>
              <ClipboardCheck className="w-4 h-4 text-amber-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl sm:text-3xl font-black text-slate-900">{sports?.attendanceRate ?? 92}%</span>
              <span className="text-[11px] font-medium text-amber-600 font-bold">presencia</span>
            </div>
            <Link
              href="/admin/asistencia"
              className="text-[11px] font-bold text-amber-600 hover:text-amber-800 mt-2 inline-flex items-center gap-1"
            >
              <span>Control asistencia</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        {/* Micro-panel de Referentes y Enfermería */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          {/* Máximo Goleador */}
          <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Máximo Goleador</span>
              <p className="text-xs font-black text-slate-900 truncate mt-0.5">
                {sports?.topScorer ? sports.topScorer.playerName : "Sin registros"}
              </p>
              <p className="text-[11px] text-emerald-600 font-bold">
                {sports?.topScorer ? `${sports.topScorer.goals} goles · ${sports.topScorer.teamName}` : "-"}
              </p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Trophy className="w-4 h-4" />
            </div>
          </div>

          {/* Más Minutos */}
          <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Más Minutos Disputados</span>
              <p className="text-xs font-black text-slate-900 truncate mt-0.5">
                {sports?.topMinutes ? sports.topMinutes.playerName : "Sin registros"}
              </p>
              <p className="text-[11px] text-blue-600 font-bold">
                {sports?.topMinutes ? `${sports.topMinutes.minutesPlayed} min · ${sports.topMinutes.teamName}` : "-"}
              </p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
          </div>

          {/* Estado de Enfermería */}
          <button
            type="button"
            onClick={() => setShowInjuriesModal(true)}
            className="p-3 bg-slate-50/70 hover:bg-rose-50/40 border border-slate-100 hover:border-rose-200 rounded-xl flex items-center justify-between gap-3 text-left transition-all group cursor-pointer active:scale-[0.99] shadow-2xs hover:shadow-xs"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Estado de Enfermería</span>
                <span className="text-[9px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.2 rounded border border-rose-100 opacity-0 group-hover:opacity-100 transition-opacity">
                  Ver bajas →
                </span>
              </div>
              <p className="text-xs font-black text-slate-900 truncate mt-0.5 group-hover:text-rose-700 transition-colors">
                {(data.injuries?.activeInjuriesCount ?? 0) === 0 ? "Sin bajas activas" : `${data.injuries.activeInjuriesCount} en recuperación`}
              </p>
              <p className="text-[11px] text-slate-500">
                {(data.injuries?.activeInjuriesCount ?? 0) === 0 ? "Plantilla médica disponible al 100%" : "Seguimiento médico en curso · Clic para ver"}
              </p>
            </div>
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${(data.injuries?.activeInjuriesCount ?? 0) === 0 ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600 group-hover:bg-rose-600 group-hover:text-white"}`}>
              <Activity className="w-4 h-4" />
            </div>
          </button>
        </div>

        {/* Sub-bloque: Situación por Equipos / Cuadrante Global */}
        {sports?.teamStats && sports.teamStats.length > 0 && (
          <div className="pt-4 border-t border-slate-100 space-y-3.5">
            {/* Cabecera del bloque */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-slate-900 tracking-tight uppercase flex items-center gap-2">
                  <span>Situación por Equipos</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                    Cuadrante Global Oficial
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Resumen consolidado y clasificación oficial ordenado por posición en liga (1º → último)
                </p>
              </div>

              {/* Selector de vista (en Desktop/Tablet) */}
              <div className="hidden md:flex items-center gap-2">
                <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200">
                  {sports.teamStats.length} Equipos ({(() => {
                    const ffcvCount = sports.teamStats.filter(t => t.competitionName && t.competitionName !== 'No federado' && t.competitionName !== 'Liga Brave').length;
                    const braveCount = sports.teamStats.filter(t => t.competitionName === 'Liga Brave' || t.teamCategory === 'Liga Brave').length;
                    return `${ffcvCount} FFCV · ${braveCount} Liga Brave`;
                  })()})
                </span>

                <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-bold border border-slate-200">
                  <button
                    onClick={() => setTeamViewMode("table")}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg transition-all ${
                      teamViewMode === "table"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                    title="Ver Cuadrante Global en Tabla"
                  >
                    <TableIcon className="w-3.5 h-3.5" />
                    <span>Tabla Global</span>
                  </button>
                  <button
                    onClick={() => setTeamViewMode("cards")}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg transition-all ${
                      teamViewMode === "cards"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                    title="Ver Tarjetas de Equipos"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Tarjetas</span>
                  </button>
                </div>
              </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                1. DESKTOP / TABLET: CUADRANTE GLOBAL (TABLA O TARJETAS)
               ══════════════════════════════════════════════════════════════════ */}
            <div className="hidden md:block">
              {teamViewMode === "table" ? (
                <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-500 text-[10px] lg:text-[11px] font-bold uppercase tracking-wider">
                        <th className="py-3 px-2 sm:px-3 text-left">Equipo</th>
                        <th className="py-3 px-2 text-left">Competición / Grupo</th>
                        <th className="py-3 px-1 text-center bg-indigo-50/60" title="Posición oficial en la liga (ordenado de 1º a último)">
                          <span className="hidden xl:inline text-indigo-950 font-black">Posición ↑</span>
                          <span className="xl:hidden text-indigo-950 font-black">Pos. ↑</span>
                        </th>
                        <th className="py-3 px-1 text-center" title="Partidos Jugados">
                          <span className="hidden xl:inline">Partidos</span>
                          <span className="xl:hidden">PJ</span>
                        </th>
                        <th className="py-3 px-1 text-center text-emerald-800" title="Victorias">
                          <span className="hidden xl:inline">Victorias</span>
                          <span className="xl:hidden">V</span>
                        </th>
                        <th className="py-3 px-1 text-center" title="Empates">
                          <span className="hidden xl:inline">Empates</span>
                          <span className="xl:hidden">E</span>
                        </th>
                        <th className="py-3 px-1 text-center text-rose-800" title="Derrotas">
                          <span className="hidden xl:inline">Derrotas</span>
                          <span className="xl:hidden">D</span>
                        </th>
                        <th className="py-3 px-1 text-center text-blue-800" title="Goles a favor">
                          <span className="hidden xl:inline">G. Favor</span>
                          <span className="xl:hidden">GF</span>
                        </th>
                        <th className="py-3 px-1 text-center text-rose-700" title="Goles en contra">
                          <span className="hidden xl:inline">G. Contra</span>
                          <span className="xl:hidden">GC</span>
                        </th>
                        <th className="py-3 px-1 text-center" title="Diferencia de goles">
                          <span className="hidden xl:inline">Diferencia</span>
                          <span className="xl:hidden">Dif.</span>
                        </th>
                        <th className="py-3 px-1.5 text-center text-indigo-900" title="Puntos">
                          <span className="hidden xl:inline">Puntos</span>
                          <span className="xl:hidden">Pts</span>
                        </th>
                        <th className="py-3 px-1.5 text-center" title="Porcentaje de Victorias">
                          <span className="hidden xl:inline">% Victorias</span>
                          <span className="xl:hidden">% Vic.</span>
                        </th>
                        <th className="py-3 px-2 sm:px-3 text-right">Ver</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sortedTeamStats.map((team) => {
                        const isPositiveGD = team.goalDiff > 0;
                        const isNeutralGD = team.goalDiff === 0;

                        return (
                          <tr
                            key={team.teamId}
                            onClick={() => router.push(`/dashboard/equipos/${team.teamId}/analisis`)}
                            className="hover:bg-indigo-50/40 transition-colors cursor-pointer group text-xs"
                          >
                            {/* 1. Equipo */}
                            <td className="py-2.5 px-2 sm:px-3 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span className="font-black text-slate-900 text-xs sm:text-[13px] group-hover:text-indigo-600 transition-colors">
                                  {team.teamName}
                                </span>
                                {team.teamCategory && team.teamCategory !== 'General' && team.teamCategory !== 'Federado' && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                    {team.teamCategory}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* 2. Competición / Grupo */}
                            <td className="py-2.5 px-2">
                              <span className="text-[11px] sm:text-xs text-slate-600 font-medium truncate block max-w-[150px] xl:max-w-[200px]" title={team.competitionName && team.competitionName !== 'No federado' ? `${team.competitionName}${team.groupName ? ` · ${team.groupName}` : ''}` : (team.groupName ? `Liga Brave · ${team.groupName}` : "Liga Brave")}>
                                {team.competitionName && team.competitionName !== 'No federado'
                                  ? `${team.competitionName}${team.groupName ? ` · ${team.groupName}` : ''}`
                                  : (team.groupName ? `Liga Brave · ${team.groupName}` : "Liga Brave")}
                              </span>
                            </td>

                            {/* 3. Posición */}
                            <td className="py-2.5 px-1 text-center whitespace-nowrap">
                              {team.currentPosition ? (
                                <span
                                  className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded-full text-[11px] font-black border ${
                                    team.currentPosition <= 3
                                      ? "bg-amber-50 text-amber-800 border-amber-200"
                                      : team.currentPosition <= 8
                                      ? "bg-blue-50 text-blue-700 border-blue-200"
                                      : "bg-slate-100 text-slate-700 border-slate-200"
                                  }`}
                                >
                                  {team.currentPosition}º
                                </span>
                              ) : (
                                <span className="text-slate-400 text-xs">—</span>
                              )}
                            </td>

                            {/* 4. Partidos */}
                            <td className="py-2.5 px-1 text-center font-bold text-slate-800 text-xs">
                              {team.matchesPlayed}
                            </td>

                            {/* 5. Victorias */}
                            <td className="py-2.5 px-1 text-center font-bold text-emerald-700 text-xs">
                              {team.wins}
                            </td>

                            {/* 6. Empates */}
                            <td className="py-2.5 px-1 text-center font-semibold text-slate-600 text-xs">
                              {team.draws}
                            </td>

                            {/* 7. Derrotas */}
                            <td className="py-2.5 px-1 text-center font-semibold text-rose-700 text-xs">
                              {team.losses}
                            </td>

                            {/* 8. Goles a favor */}
                            <td className="py-2.5 px-1 text-center font-bold text-blue-700 text-xs">
                              {team.goalsFor}
                            </td>

                            {/* 9. Goles en contra */}
                            <td className="py-2.5 px-1 text-center font-bold text-rose-600 text-xs">
                              {team.goalsAgainst}
                            </td>

                            {/* 10. Diferencia */}
                            <td className="py-2.5 px-1 text-center">
                              <span
                                className={`font-black text-xs ${
                                  isPositiveGD
                                    ? "text-emerald-600"
                                    : isNeutralGD
                                    ? "text-slate-500"
                                    : "text-rose-600"
                                }`}
                              >
                                {team.goalDiff > 0 ? `+${team.goalDiff}` : team.goalDiff}
                              </span>
                            </td>

                            {/* 11. Puntos */}
                            <td className="py-2.5 px-1.5 text-center whitespace-nowrap">
                              <span className="font-black text-xs text-indigo-700">
                                {team.points} <span className="hidden xl:inline text-[10px]">pts</span>
                              </span>
                            </td>

                            {/* 12. % Victorias */}
                            <td className="py-2.5 px-1.5 text-center font-bold text-xs text-slate-800 whitespace-nowrap">
                              {((team.wins / (team.matchesPlayed || 1)) * 100).toFixed(1).replace(".", ",")}%
                            </td>

                            {/* 13. Ver equipo */}
                            <td className="py-2.5 px-2 sm:px-3 text-right whitespace-nowrap">
                              <span className="text-xs font-bold text-indigo-600 group-hover:text-indigo-800 inline-flex items-center gap-0.5 group-hover:translate-x-0.5 transition-all">
                                <span className="hidden xl:inline">Ver equipo</span>
                                <span className="xl:hidden">Ver</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                  {sortedTeamStats.map((team) => {
                    const isPositiveGD = team.goalDiff > 0;
                    const isNeutralGD = team.goalDiff === 0;

                    return (
                      <div
                        key={team.teamId}
                        className="p-4 rounded-xl border border-slate-200 bg-white hover:border-indigo-200 hover:shadow-xs transition-all flex flex-col justify-between gap-3 group"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <h4 className="font-black text-slate-900 text-sm truncate group-hover:text-indigo-600 transition-colors">
                                  {team.teamName}
                                </h4>
                                {team.teamCategory && team.teamCategory !== 'General' && team.teamCategory !== 'Federado' && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                                    {team.teamCategory}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 truncate mt-0.5 font-medium">
                                {team.competitionName && team.competitionName !== 'No federado'
                                  ? `${team.competitionName}${team.groupName ? ` · ${team.groupName}` : ''}`
                                  : (team.groupName ? `Liga Brave · ${team.groupName}` : "Liga Brave")}
                              </p>
                            </div>
                            {team.currentPosition ? (
                              <span className={`text-[11px] font-black px-2 py-0.5 rounded-full shrink-0 border ${
                                team.currentPosition <= 3
                                  ? "bg-amber-50 text-amber-800 border-amber-200"
                                  : team.currentPosition <= 8
                                  ? "bg-blue-50 text-blue-700 border-blue-200"
                                  : "bg-slate-100 text-slate-700 border-slate-200"
                              }`}>
                                {team.currentPosition}º {team.totalTeamsInGroup ? `/ ${team.totalTeamsInGroup}` : ""}
                              </span>
                            ) : null}
                          </div>

                          <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-slate-100 text-center">
                            <div className="p-1.5 rounded-lg bg-slate-50">
                              <span className="text-[9px] font-bold text-slate-400 uppercase block">Puntos</span>
                              <span className="text-xs sm:text-sm font-black text-indigo-700">{team.points} pts</span>
                            </div>
                            <div className="p-1.5 rounded-lg bg-slate-50">
                              <span className="text-[9px] font-bold text-slate-400 uppercase block">Partidos</span>
                              <span className="text-xs sm:text-sm font-bold text-slate-800">{team.matchesPlayed}</span>
                            </div>
                            <div className="p-1.5 rounded-lg bg-slate-50">
                              <span className="text-[9px] font-bold text-slate-400 uppercase block">% Victorias</span>
                              <span className="text-xs sm:text-sm font-bold text-emerald-700">
                                {((team.wins / (team.matchesPlayed || 1)) * 100).toFixed(1).replace(".", ",")}%
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-slate-500 mt-2 px-0.5">
                            <span className="font-semibold text-slate-700">
                              {team.wins}V · {team.draws}E · {team.losses}D
                            </span>
                            <span className="font-medium text-slate-600">
                              {team.goalsFor} favor / {team.goalsAgainst} contra (
                              <span className={isPositiveGD ? "text-emerald-600 font-bold" : isNeutralGD ? "text-slate-500" : "text-rose-600 font-bold"}>
                                {team.goalDiff > 0 ? `+${team.goalDiff}` : team.goalDiff}
                              </span>)
                            </span>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-end">
                          <Link
                            href={`/dashboard/equipos/${team.teamId}/analisis`}
                            className="text-xs font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-all"
                          >
                            <span>Ver equipo</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* ══════════════════════════════════════════════════════════════════
                2. MÓVIL: PRESENTACIÓN ESPECÍFICA EN TARJETAS (Sin scroll horizontal)
               ══════════════════════════════════════════════════════════════════ */}
            <div className="block md:hidden space-y-4">
              {sortedTeamStats.map((team) => {
                const isPositiveGD = team.goalDiff > 0;
                const isNeutralGD = team.goalDiff === 0;

                return (
                  <div
                    key={`mobile-${team.teamId}`}
                    className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3.5"
                  >
                    {/* 1. Equipo & 2. Competición / Grupo */}
                    <div className="border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-base select-none" role="img" aria-label="balón">⚽</span>
                        <h4 className="text-base font-black text-slate-900 tracking-tight">
                          {team.teamName}
                        </h4>
                        {team.teamCategory && team.teamCategory !== 'General' && team.teamCategory !== 'Federado' && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                            {team.teamCategory}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 font-medium">
                        {team.competitionName && team.competitionName !== 'No federado'
                          ? `${team.competitionName}${team.groupName ? ` · ${team.groupName}` : ''}`
                          : (team.groupName ? `Liga Brave · ${team.groupName}` : "Liga Brave")}
                      </p>
                    </div>

                    {/* 3. Posición Actual */}
                    <div className="bg-slate-50 rounded-xl p-3 text-center border border-slate-100">
                      <span className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight block">
                        {team.currentPosition ? `${team.currentPosition}º` : "—"}
                      </span>
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mt-0.5">
                        Posición actual {team.totalTeamsInGroup ? `(de ${team.totalTeamsInGroup} equipos)` : ""}
                      </span>
                    </div>

                    {/* 4. Estadísticas Principales: Grid 1 (3 columnas: Partidos / Victorias / Empates) */}
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2 rounded-xl bg-slate-50/80 border border-slate-100">
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">Partidos</span>
                        <span className="text-sm sm:text-base font-black text-slate-800">{team.matchesPlayed}</span>
                      </div>
                      <div className="p-2 rounded-xl bg-slate-50/80 border border-slate-100">
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">Victorias</span>
                        <span className="text-sm sm:text-base font-black text-emerald-700">{team.wins}</span>
                      </div>
                      <div className="p-2 rounded-xl bg-slate-50/80 border border-slate-100">
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">Empates</span>
                        <span className="text-sm sm:text-base font-black text-slate-700">{team.draws}</span>
                      </div>
                    </div>

                    {/* 4. Estadísticas Principales: Grid 2 (3 columnas: Derrotas / Goles favor / Goles contra) */}
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2 rounded-xl bg-slate-50/80 border border-slate-100">
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">Derrotas</span>
                        <span className="text-sm sm:text-base font-black text-rose-700">{team.losses}</span>
                      </div>
                      <div className="p-2 rounded-xl bg-slate-50/80 border border-slate-100">
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">Goles a favor</span>
                        <span className="text-sm sm:text-base font-black text-blue-700">{team.goalsFor}</span>
                      </div>
                      <div className="p-2 rounded-xl bg-slate-50/80 border border-slate-100">
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">Goles en contra</span>
                        <span className="text-sm sm:text-base font-black text-rose-600">{team.goalsAgainst}</span>
                      </div>
                    </div>

                    {/* 5. Diferencia de goles */}
                    <div className="flex items-center justify-between text-xs px-3 py-2 bg-slate-50/50 rounded-xl border border-slate-100">
                      <span className="text-slate-500 font-medium">Diferencia de goles</span>
                      <span className={`font-black text-xs sm:text-sm ${isPositiveGD ? "text-emerald-600" : isNeutralGD ? "text-slate-600" : "text-rose-600"}`}>
                        {team.goalDiff > 0 ? `+${team.goalDiff}` : team.goalDiff}
                      </span>
                    </div>

                    {/* 6. Puntos y 7. Porcentaje de victorias */}
                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-100 text-center">
                        <span className="text-[10px] font-bold text-indigo-700 uppercase block">Puntos</span>
                        <span className="text-sm sm:text-base font-black text-indigo-950">{team.points} puntos</span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-100 text-center">
                        <span className="text-[10px] font-bold text-emerald-700 uppercase block">% Victorias</span>
                        <span className="text-sm sm:text-base font-black text-emerald-950">
                          {((team.wins / (team.matchesPlayed || 1)) * 100).toFixed(1).replace(".", ",")}%
                        </span>
                      </div>
                    </div>

                    {/* 8. Navegación: Botón ancho */}
                    <div className="pt-1.5">
                      <Link
                        href={`/dashboard/equipos/${team.teamId}/analisis`}
                        className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 shadow-xs"
                      >
                        <span>Ver análisis del equipo</span>
                        <ChevronRight className="w-4 h-4" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* ── 4. BLOQUE: SITUACIÓN ECONÓMICA ── */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg">
              <Wallet className="w-4 h-4" />
            </div>
            <h2 className="font-bold text-slate-900 text-base">Situación Económica</h2>
          </div>
          <Link
            href="/dashboard/treasury"
            className="text-xs font-bold text-emerald-600 hover:text-emerald-800 inline-flex items-center gap-1"
          >
            <span>Abrir tesorería</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          {/* Cuotas Pendientes */}
          <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Pendiente</span>
              <Wallet className="w-4 h-4 text-orange-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-1 truncate">
              <span className="text-xl sm:text-2xl font-black text-slate-900">{kpis.pendingFeesAmount.toFixed(2)} €</span>
            </div>
            <div className="text-[11px] font-medium text-slate-500 mt-0.5">
              {kpis.pendingFeesCount} recibos adeudados
            </div>
          </div>

          {/* Total Cobrado */}
          <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Cobrado</span>
              <Landmark className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-1 truncate">
              <span className="text-xl sm:text-2xl font-black text-emerald-700">
                {economy?.totalPaidAmount ? `${economy.totalPaidAmount.toFixed(2)} €` : "Cobros al día"}
              </span>
            </div>
            <div className="text-[11px] font-medium text-slate-500 mt-0.5">
              Ingresos de la temporada
            </div>
          </div>

          {/* Remesas SEPA */}
          <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Remesas SEPA</span>
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${alerts.isSepaConfigured ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                {alerts.isSepaConfigured ? "ISO 20022" : "Pdte"}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-1 truncate">
              <span className="text-xl sm:text-2xl font-black text-slate-900">{kpis.pendingSepaCount} cuotas</span>
            </div>
            <div className="text-[11px] font-medium text-slate-500 mt-0.5 truncate">
              {kpis.pendingSepaAmount.toFixed(2)} € domiciliados
            </div>
          </div>

          {/* Inscripciones / Altas */}
          <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Inscripciones</span>
              <FileText className="w-4 h-4 text-amber-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl sm:text-3xl font-black text-slate-900">{kpis.pendingInscriptions}</span>
              <span className="text-[11px] font-medium text-amber-600 font-bold">pendientes</span>
            </div>
            <Link
              href="/admin/secretaria"
              className="text-[11px] font-bold text-amber-600 hover:text-amber-800 mt-2 inline-flex items-center gap-1"
            >
              <span>Gestionar altas</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>
      </section>

      {/* ── 5. BLOQUE: ACCESOS RÁPIDOS CANÓNICOS ── */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <div className="p-1.5 bg-indigo-50 text-indigo-600 rounded-lg">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-bold text-slate-900 text-base">Accesos Operativos</h2>
            <p className="text-xs text-slate-400">Accesos directos canónicos a los módulos de gestión del club</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
          {quickLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="group flex flex-col justify-between p-3.5 rounded-xl border border-slate-100 hover:border-indigo-200 hover:bg-indigo-50/20 transition-all shadow-2xs"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className={`p-2 rounded-xl border shrink-0 ${item.color}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    {item.badge && (
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${item.badgeColor}`}>
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 group-hover:text-indigo-600 transition-colors">
                      {item.title}
                    </h3>
                    <p className="text-[11px] text-slate-400 line-clamp-2 mt-0.5 leading-snug">
                      {item.desc}
                    </p>
                  </div>
                </div>
                <div className="pt-2 mt-2 border-t border-slate-50 flex items-center justify-between text-[11px] font-semibold text-indigo-600 opacity-80 group-hover:opacity-100">
                  <span>Acceder</span>
                  <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* ── MODAL: ESTADO DE ENFERMERÍA Y JUGADORES LESIONADOS ── */}
      {showInjuriesModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowInjuriesModal(false);
          }}
        >
          <div className="relative w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] overflow-hidden my-auto animate-in zoom-in-95 duration-150">
            {/* Cabecera del Modal */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 border border-rose-100 flex items-center justify-center shrink-0 shadow-2xs">
                  <HeartPulse className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
                    <span>Estado de Enfermería</span>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                      {data.injuries?.activeInjuriesCount || 0} Bajas Activas
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Seguimiento clínico, tiempo de recuperación y evolución médica por jugador
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInjuriesModal(false)}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Listado de Jugadores Lesionados */}
            <div className="p-4 sm:p-6 overflow-y-auto space-y-4 divide-y divide-slate-100">
              {(!data.injuries?.activeInjuriesList || data.injuries.activeInjuriesList.length === 0) ? (
                <div className="text-center py-10 space-y-2">
                  <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-100">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-bold text-slate-900">¡Plantilla 100% disponible!</h4>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    No hay jugadores con bajas médicas o lesiones activas registradas en el club en este momento.
                  </p>
                </div>
              ) : (
                data.injuries.activeInjuriesList.map((inj) => {
                  const sev = (inj.severity || "").toLowerCase();
                  const sevBadge = sev.includes("grave")
                    ? { label: "Grave", cls: "bg-rose-50 text-rose-700 border-rose-200" }
                    : sev.includes("modera")
                    ? { label: "Moderada", cls: "bg-amber-50 text-amber-700 border-amber-200" }
                    : { label: "Leve", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };

                  const rtsPhaseLabel = inj.rtsPhase?.toLowerCase().includes("aguda") || inj.rtsPhase?.includes("1")
                    ? "Fase 1: Aguda / Tratamiento"
                    : inj.rtsPhase?.toLowerCase().includes("readaptacion") || inj.rtsPhase?.includes("2")
                    ? "Fase 2: Readaptación física"
                    : inj.rtsPhase?.toLowerCase().includes("grupo") || inj.rtsPhase?.includes("3")
                    ? "Fase 3: Vuelta parcial al grupo"
                    : "Fase 1: En tratamiento";

                  const injuryDateFormatted = inj.injuryDate
                    ? new Date(inj.injuryDate).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" })
                    : null;

                  return (
                    <div key={inj.id} className="pt-4 first:pt-0 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        {/* Jugador y Equipo */}
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <Link
                            href={`/dashboard/club/jugador/${inj.playerId}#seccion-lesiones`}
                            className="font-black text-sm sm:text-base text-slate-900 hover:text-indigo-600 transition-colors flex items-center gap-1.5 group/link"
                            title="Ir a la ficha y módulo de lesiones del jugador"
                          >
                            <span>{inj.playerName}</span>
                            <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover/link:text-indigo-600 transition-colors shrink-0" />
                          </Link>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 uppercase">
                            {inj.teamName}
                          </span>
                        </div>

                        {/* Gravedad */}
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${sevBadge.cls}`}>
                            {sevBadge.label}
                          </span>
                        </div>
                      </div>

                      {/* Detalles de la Lesión */}
                      <div className="p-3 bg-slate-50/80 rounded-2xl border border-slate-100 space-y-2 text-xs">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                          <div className="text-slate-800 font-semibold flex items-center gap-1.5 flex-wrap">
                            <span className="text-slate-500 font-normal">Diagnóstico:</span>
                            <span className="font-bold text-slate-900">{inj.injuryType}</span>
                            {(inj.bodyStructure || inj.bodyRegion) && (
                              <span className="text-slate-600 font-medium">
                                · {inj.bodyStructure || inj.bodyRegion}
                              </span>
                            )}
                            {inj.laterality && (
                              <span className="text-slate-400 capitalize">({inj.laterality})</span>
                            )}
                          </div>
                          <span className="text-[10px] font-bold text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200 shrink-0">
                            {rtsPhaseLabel}
                          </span>
                        </div>

                        {/* Tiempos de Recuperación */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-slate-200/60 text-[11px]">
                          <div className="flex items-center gap-3 text-slate-500">
                            {injuryDateFormatted && (
                              <span className="flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                                <span>Baja: {injuryDateFormatted} {typeof inj.daysInjured === "number" ? `(${inj.daysInjured} días)` : ""}</span>
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 font-bold text-indigo-700 bg-indigo-50/80 px-2 py-0.5 rounded-lg border border-indigo-100">
                            <Clock className="w-3.5 h-3.5 text-indigo-600" />
                            <span>{inj.formattedRecoveryTime}</span>
                          </div>
                        </div>
                      </div>

                      {/* Botón de acceso directo al módulo de lesiones */}
                      <div className="flex justify-end pt-0.5">
                        <Link
                          href={`/dashboard/club/jugador/${inj.playerId}#seccion-lesiones`}
                          className="text-xs font-bold text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 px-3 py-1.5 rounded-xl border border-indigo-200 transition-all inline-flex items-center gap-1.5"
                        >
                          <span>Ver módulo de lesiones completo</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Pie del Modal */}
            <div className="p-3.5 sm:p-4 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 shrink-0">
              <p className="text-[11px] text-slate-400 text-center sm:text-left">
                Haz clic en el nombre de cualquier jugador para abrir su módulo de lesiones y ficha médica completa.
              </p>
              <button
                type="button"
                onClick={() => setShowInjuriesModal(false)}
                className="w-full sm:w-auto px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
