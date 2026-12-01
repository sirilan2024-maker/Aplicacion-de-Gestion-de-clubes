"use client"

import { useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Loader2, Activity, Calendar, FileText, AlertTriangle, Target, Trophy, Clock, Flame, CreditCard, ShieldAlert, CheckCircle, MapPin, CheckCircle2, XCircle, History, Plus, Goal, Zap, UserX, ChevronRight } from "lucide-react"
import dynamic from "next/dynamic"
import { differenceInDays, parseISO } from "date-fns"
import Subscriptions from "@/components/features/treasury/Subscriptions"
import { AddPlayerRequestModal } from "@/components/features/family/AddPlayerRequestModal"
import { PlayerPerformanceDrawer } from "@/components/features/performance/PlayerPerformanceDrawer"
import type { PlayerStatsData } from "@/components/features/estadisticas/PlayerStatsModal"

const PlayerStatsModal = dynamic(
  () => import("@/components/features/estadisticas/PlayerStatsModal").then(mod => mod.PlayerStatsModal),
  { ssr: false }
)
import { DisciplineModal } from "@/components/features/matches/DisciplineModal"
import { AttendanceModal } from "@/components/features/events/AttendanceModal"
import { ApparelModal } from "@/components/features/club/ApparelModal"
import { GoalsModal } from "@/components/features/matches/GoalsModal"
import { FfcvPlayerModal } from "@/components/features/players/FfcvPlayerModal"
import { FamilyMatchdayList } from "@/components/features/family/FamilyMatchdayList"
import { getApparelForPlayerAction } from "@/app/actions/apparel-actions"
import { Shirt, Shield } from "lucide-react"
import { useEphemeralFfcvAvatar } from "@/hooks/useEphemeralFfcvAvatar"
import { getOfficialMatchDuration, isLigaBraveCompetition } from "@/lib/utils"
import {
  getIsoWeekBoundsForDate,
  formatWeekendLabel,
  isMatchDateInWeek,
  shiftYmd,
} from "@/lib/agenda-week-helpers"

export default function PlayerDashboardPage() {
  const router = useRouter()
  const params = useParams()
  const playerId = typeof params.playerId === 'string' ? params.playerId : ''
  
  const [loading, setLoading] = useState(true)
  const [player, setPlayer] = useState<any>(null)
  const [siblings, setSiblings] = useState<any[]>([])
  const [pendingRequests, setPendingRequests] = useState<any[]>([])
  const [showAddModal, setShowAddModal] = useState(false)
  const [showFfcvModal, setShowFfcvModal] = useState(false)

  // Foto oficial FFCV en vivo (efímera en memoria, sin almacenar en BD)
  const ephemeralAvatar = useEphemeralFfcvAvatar(player?.id, Boolean(player?.avatar_url))
  const effectiveAvatar = player?.avatar_url || ephemeralAvatar
  const isLigaBrave = isLigaBraveCompetition({
    teamId: player?.team_id || player?.teams?.id,
    teamName: player?.teams?.name,
    category: player?.teams?.category
  });

  const [stats, setStats] = useState({
    asistencia: 0,
    faltas: 0,
    justificadas: 0,
    retrasos: 0,
    total: 0,
    ratio: 0,
    yellowCards: 0,
    redCards: 0,
    goals: 0,
    minutes: 0,
    matchesPlayed: 0
  })
  
  const [nextMatch, setNextMatch] = useState<any>(null)
  const [nextMatchCallup, setNextMatchCallup] = useState<any>(null)
  const [nextEvent, setNextEvent] = useState<any>(null)
  const [nextEventAttendance, setNextEventAttendance] = useState<any>(null)
  const [matchHistory, setMatchHistory] = useState<any[]>([])
  const [acwrData, setAcwrData] = useState<{ acute: number, chronic: number, acwr: number } | null>(null);
  
  const [showPerformanceDrawer, setShowPerformanceDrawer] = useState(false);
  const [perfStats, setPerfStats] = useState<{ average: number | null, trends: any[] }>({ average: null, trends: [] });
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [showDisciplineModal, setShowDisciplineModal] = useState(false);
  const [showAttendanceModal, setShowAttendanceModal] = useState(false);
  const [showApparelModal, setShowApparelModal] = useState(false);
  const [showGoalsModal, setShowGoalsModal] = useState(false);
  const [attendanceRecords, setAttendanceRecords] = useState<any[]>([]);
  const [disciplineCardEvents, setDisciplineCardEvents] = useState<any[]>([]);

  // Filtro por equipo / categoría (Todos, Juvenil, Senior)
  const [rawConvData, setRawConvData] = useState<any[]>([]);
  const [rawMatchEvents, setRawMatchEvents] = useState<any[]>([]);
  const [selectedTeamFilter, setSelectedTeamFilter] = useState<string>('all');
  const [availableTeams, setAvailableTeams] = useState<{ id: string, name: string }[]>([]);
  const [apparelStats, setApparelStats] = useState({ total: 12, delivered: 0 });
  const [apparelData, setApparelData] = useState<{ [key: string]: any }>({});

  // Recalcular estadísticas e historial cuando cambia el filtro de equipo seleccionado
  useEffect(() => {
    if (!rawConvData || rawConvData.length === 0) return;

    const filteredConv = selectedTeamFilter === 'all'
      ? rawConvData
      : rawConvData.filter(c => c.partidos?.equipo_id === selectedTeamFilter);

    let yellowCards = 0;
    let redCards = 0;
    let goals = 0;
    let minutes = 0;
    let matchesPlayed = 0;

    filteredConv.forEach((c: any) => {
      // REGLA ESTRICTA: Solo contabilizar estadísticas deportivas de partidos Finalizados.
      // Un partido Programado/futuro no ha comenzado y jamás debe sumar minutos, goles ni tarjetas.
      if (!c.partidos || c.partidos.estado !== 'Finalizado') {
        return;
      }

      const mEvs = (rawMatchEvents || []).filter((e: any) => e.partido_id === c.partido_id);
      const isLegitGoal = (e: any) => {
        const ev = (e.tipo_evento || '').toLowerCase();
        return ev.includes('gol') && !ev.includes('propia') && !ev.includes('pp');
      };
      const rawG = c.goals ?? c.goles;
      const g = (rawG !== null && rawG !== undefined) ? Number(rawG) : mEvs.filter(isLegitGoal).length;

      const rawY = c.yellow_cards ?? c.tarjetas_amarillas;
      const y = (rawY !== null && rawY !== undefined) ? Number(rawY) : mEvs.filter((e: any) => (e.tipo_evento || '').toLowerCase().includes('amarilla')).length;

      const rawR = c.red_cards ?? c.tarjetas_rojas;
      const r = (rawR !== null && rawR !== undefined) ? Number(rawR) : mEvs.filter((e: any) => (e.tipo_evento || '').toLowerCase().includes('roja')).length;

      const teamCat = `${c.partidos?.equipo?.category || ''} ${c.partidos?.equipo?.name || ''}`;
      const defaultStarterMins = getOfficialMatchDuration(teamCat);
      const rawM = c.minutes_played ?? c.minutos_jugados;
      const m = (rawM !== null && rawM !== undefined)
        ? Number(rawM)
        : (c.titular ? defaultStarterMins : 0);

      goals += g;
      yellowCards += y;
      redCards += r;
      minutes += m;
      if (m > 0 || c.titular) {
        matchesPlayed++;
      }
    });

    setStats(prev => ({
      ...prev,
      goals,
      yellowCards,
      redCards,
      minutes,
      matchesPlayed
    }));

    const allCardEvents = filteredConv
      .filter((h: any) => ((h.yellow_cards ?? h.tarjetas_amarillas) || 0) > 0 || ((h.red_cards ?? h.tarjetas_rojas) || 0) > 0)
      .map((h: any) => ({
        match: h.partidos,
        yellow: (h.yellow_cards ?? h.tarjetas_amarillas) || 0,
        red: (h.red_cards ?? h.tarjetas_rojas) || 0
      }));
    setDisciplineCardEvents(allCardEvents);

    const finalizedHistory = filteredConv
      .filter(h => h.partidos && (h.partidos as any).estado === 'Finalizado')
      .map((h: any) => ({
        ...h,
        goles: h.goals ?? h.goles ?? 0,
        minutos_jugados: h.minutes_played ?? h.minutos_jugados ?? 0,
        tarjetas_amarillas: h.yellow_cards ?? h.tarjetas_amarillas ?? 0,
        tarjetas_rojas: h.red_cards ?? h.tarjetas_rojas ?? 0
      }))
      // Orden ascendente: del más antiguo al más reciente
      .sort((a, b) => new Date((a.partidos as any).fecha_hora).getTime() - new Date((b.partidos as any).fecha_hora).getTime())
      .slice(-10);
    setMatchHistory(finalizedHistory);
  }, [selectedTeamFilter, rawConvData, rawMatchEvents]);

  useEffect(() => {
    if (!playerId) return
    
    const fetchDashboardData = async () => {
      const supabase = createClient()
      
      try {
        // Fetch player info
        const { data: playerData } = await supabase
          .from("players")
          .select('*, teams(name, category, color)')
          .eq("id", playerId)
          .single()
          
        if (playerData) {
          setPlayer(playerData)
        }

        // Fetch siblings (for the child switcher - both direct and linked through player_tutors)
        const { data: userAuth } = await supabase.auth.getUser();
        if (userAuth.user) {
          const { data: directChildren } = await supabase
            .from("players")
            .select('id, first_name, last_name, status')
            .eq("tutor_id", userAuth.user.id)
            .neq("status", "inactive");

          const { data: linkedChildren } = await supabase
            .from("player_tutors")
            .select('player_id, players!inner(id, first_name, last_name, status)')
            .eq("tutor_id", userAuth.user.id);

          const allChildrenMap = new Map<string, { id: string; first_name: string; last_name: string }>();

          (directChildren || []).forEach(c => {
            allChildrenMap.set(c.id, { id: c.id, first_name: c.first_name, last_name: c.last_name });
          });

          (linkedChildren || []).forEach((lc: any) => {
            const p = lc.players;
            if (p && p.status !== "inactive") {
              allChildrenMap.set(p.id, { id: p.id, first_name: p.first_name, last_name: p.last_name });
            }
          });

          setSiblings(Array.from(allChildrenMap.values()));

          // Fetch Pending Requests
          const { data: requestsData } = await supabase
            .from("player_requests")
            .select('id, first_name, last_name, status, teams(name)')
            .eq("tutor_id", userAuth.user.id)
            .eq("status", "pending")
            
          if (requestsData) {
            setPendingRequests(requestsData)
          }
        }

        // Fetch Attendance
        const { data: attendanceData } = await supabase
          .from("attendance")
          .select('status, notes, team_events(title, date, event_type)')
          .eq("player_id", playerId)
          .order('created_at', { ascending: false });

        // Fetch Discipline and Match Stats from convocatorias and match_events (from federative actas)
        const { data: convData } = await supabase
          .from("convocatorias")
          .select('id, partido_id, titular, minutes_played, minutos_jugados, goals, goles, yellow_cards, tarjetas_amarillas, red_cards, tarjetas_rojas, status, asistencia_confirmada_familia, estado_asistencia, partidos(id, rival_nombre, fecha_hora, hora_citacion, lugar, resultado_propio, resultado_rival, estado, season_id, equipo_id, equipo:teams(id, name, category))')
          .eq("player_id", playerId);

        const allAttRecords: any[] = [...(attendanceData || [])];
        const nowIso = new Date().toISOString();

        if (convData) {
          convData.forEach((conv: any) => {
            if (!conv.partidos || conv.partidos.season_id === '584f508a-fc1a-4339-b5b2-4296ffde2f4c') return;
            if (conv.partidos.fecha_hora > nowIso && conv.partidos.estado !== 'Finalizado') return;

            const isNotCalled = conv.status === 'no_convocado' || conv.status === 'desconvocado';
            if (isNotCalled) return;

            const matchDate = conv.partidos.fecha_hora;
            const matchDateStr = matchDate ? matchDate.split('T')[0] : '';
            const alreadyLogged = allAttRecords.some(r => r.team_events?.date?.startsWith(matchDateStr));
            if (alreadyLogged) return;

            const isAbsent = conv.estado_asistencia === 'Ausente' || conv.status === 'ausente';
            const isInjured = conv.status === 'lesionado' || conv.estado_asistencia === 'Justificado' || conv.estado_asistencia === 'Justificada';
            const minPlayed = Number(conv.minutes_played || conv.minutos_jugados || 0);
            const isConfirmed = conv.estado_asistencia === 'Confirmado' || conv.estado_asistencia === 'Presente';

            let matchStatus: string | null = null;
            if (isAbsent) {
              matchStatus = 'Ausente';
            } else if (isInjured) {
              matchStatus = 'Justificada';
            } else if (minPlayed > 0 || conv.titular || isConfirmed || conv.status === 'convocado') {
              matchStatus = 'Presente';
            }

            if (matchStatus) {
              allAttRecords.push({
                status: matchStatus,
                notes: 'Partido Oficial',
                team_events: {
                  title: `Partido vs ${conv.partidos.rival_nombre || 'Rival'}`,
                  date: conv.partidos.fecha_hora,
                  event_type: 'Partido'
                }
              });
            }
          });
        }

        allAttRecords.sort((a, b) => new Date(b.team_events?.date || 0).getTime() - new Date(a.team_events?.date || 0).getTime());
        setAttendanceRecords(allAttRecords);

        let asisteCount = allAttRecords.filter(a => ['presente', 'present'].includes(a.status?.toLowerCase())).length;
        let faltasCount = allAttRecords.filter(a => ['ausente', 'absent', 'falta'].includes(a.status?.toLowerCase())).length;
        let justificadasCount = allAttRecords.filter(a => ['justificado', 'justificada', 'justified', 'excused', 'lesionado', 'permiso', 'enfermedad'].includes(a.status?.toLowerCase() || '')).length;
        let retrasosCount = allAttRecords.filter(a => ['retraso', 'late'].includes(a.status?.toLowerCase())).length;

        const { data: matchEventsData } = await supabase
          .from("match_events")
          .select('id, partido_id, tipo_evento')
          .eq("player_id", playerId);

        let yellowCards = 0;
        let redCards = 0;
        let goals = 0;
        let minutes = 0;
        let matchesPlayed = 0;

        let mergedConvData: any[] = [...(convData || [])];
        if (playerData.team_id) {
          const { data: teamFinalizedMatches } = await supabase
            .from("partidos")
            .select('id, rival_nombre, fecha_hora, hora_citacion, lugar, resultado_propio, resultado_rival, estado, season_id, equipo_id, equipo:teams(id, name, category)')
            .eq("equipo_id", playerData.team_id)
            .eq("estado", "Finalizado")
            .neq("season_id", "584f508a-fc1a-4339-b5b2-4296ffde2f4c");

          if (teamFinalizedMatches && teamFinalizedMatches.length > 0) {
            const existingMatchIds = new Set(mergedConvData.map((c: any) => c.partido_id));
            teamFinalizedMatches.forEach((tm: any) => {
              if (!existingMatchIds.has(tm.id)) {
                mergedConvData.push({
                  id: `team-${tm.id}`,
                  partido_id: tm.id,
                  titular: false,
                  minutes_played: 0,
                  minutos_jugados: 0,
                  goals: 0,
                  goles: 0,
                  yellow_cards: 0,
                  tarjetas_amarillas: 0,
                  red_cards: 0,
                  tarjetas_rojas: 0,
                  status: 'no_convocado',
                  asistencia_confirmada_familia: null,
                  estado_asistencia: null,
                  partidos: tm
                });
              }
            });
          }
        }

        if (mergedConvData.length > 0) {
          setRawConvData(mergedConvData);
        }
        if (matchEventsData) {
          setRawMatchEvents(matchEventsData);
        }

        // Detectar los diferentes equipos en los que ha jugado o sido convocado
        const teamsMap = new Map<string, string>();
        if (playerData.teams?.name) {
          teamsMap.set(playerData.team_id, playerData.teams.name);
        }
        (convData || []).forEach((c: any) => {
          const tId = c.partidos?.equipo_id;
          const tName = c.partidos?.equipo?.name;
          if (tId && tName && !teamsMap.has(tId)) {
            teamsMap.set(tId, tName);
          }
        });
        const detectedTeams = Array.from(teamsMap.entries()).map(([id, name]) => ({ id, name }));
        setAvailableTeams(detectedTeams);

        const isLegitGoal = (e: any) => {
          const ev = (e.tipo_evento || '').toLowerCase();
          return ev.includes('gol') && !ev.includes('propia') && !ev.includes('pp');
        };

        if (convData && convData.length > 0) {
          convData.forEach((c: any) => {
            const mEvs = (matchEventsData || []).filter((e: any) => e.partido_id === c.partido_id);
            const rawG = c.goals ?? c.goles;
            const g = (rawG !== null && rawG !== undefined) ? Number(rawG) : mEvs.filter(isLegitGoal).length;

            const rawY = c.yellow_cards ?? c.tarjetas_amarillas;
            const y = (rawY !== null && rawY !== undefined) ? Number(rawY) : mEvs.filter((e: any) => (e.tipo_evento || '').toLowerCase().includes('amarilla')).length;

            const rawR = c.red_cards ?? c.tarjetas_rojas;
            const r = (rawR !== null && rawR !== undefined) ? Number(rawR) : mEvs.filter((e: any) => (e.tipo_evento || '').toLowerCase().includes('roja')).length;

            const teamCat = `${c.partidos?.equipo?.category || ''} ${c.partidos?.equipo?.name || ''}`;
            const defaultStarterMins = getOfficialMatchDuration(teamCat);
            const rawM = c.minutes_played ?? c.minutos_jugados;
            const m = (rawM !== null && rawM !== undefined)
              ? Number(rawM)
              : (c.titular ? defaultStarterMins : 0);

            goals += g;
            yellowCards += y;
            redCards += r;
            minutes += m;
            if (m > 0 || c.titular) {
              matchesPlayed++;
            }
          });
        } else if (matchEventsData && matchEventsData.length > 0) {
          goals = matchEventsData.filter(isLegitGoal).length;
          yellowCards = matchEventsData.filter((e: any) => (e.tipo_evento || '').toLowerCase().includes('amarilla')).length;
          redCards = matchEventsData.filter((e: any) => (e.tipo_evento || '').toLowerCase().includes('roja')).length;
        }

        let ratio = 0;
        const totalAttendance = asisteCount + retrasosCount + faltasCount + justificadasCount;
        if (totalAttendance > 0) {
          ratio = Math.round(((asisteCount + retrasosCount + justificadasCount) / totalAttendance) * 100);
        }

        setStats({
          asistencia: asisteCount,
          faltas: faltasCount,
          justificadas: justificadasCount,
          retrasos: retrasosCount,
          total: asisteCount + faltasCount + justificadasCount + retrasosCount,
          ratio,
          yellowCards,
          redCards,
          goals,
          minutes,
          matchesPlayed
        })

        // Fetch Next Match & Match History
        // Prioritize upcoming matches where player is specifically convened (e.g. Senior or Juvenil)
        // or next match of player's base team
        
        // 1. Check if convened to ANY upcoming match (including Senior)
        const upcomingConv = (convData || [])
          .filter((c: any) => c.partidos && c.partidos.fecha_hora > nowIso && c.status === 'convocado')
          .sort((a: any, b: any) => new Date(a.partidos.fecha_hora).getTime() - new Date(b.partidos.fecha_hora).getTime())[0];

        if (upcomingConv && upcomingConv.partidos) {
          setNextMatch(upcomingConv.partidos);
          setNextMatchCallup(upcomingConv);
        } else if (playerData.team_id) {
          // Fallback to base team next match
          const { data: nextMData } = await supabase
            .from("partidos")
            .select('*, equipo:teams(id, name, category)')
            .eq("equipo_id", playerData.team_id)
            .gt("fecha_hora", nowIso)
            .order("fecha_hora", { ascending: true })
            .limit(1)
            .maybeSingle();

          if (nextMData) {
            setNextMatch(nextMData);
            const { data: callupData } = await supabase
              .from("convocatorias")
              .select('*')
              .eq("partido_id", nextMData.id)
              .eq("player_id", playerId)
              .maybeSingle();
            setNextMatchCallup(callupData);
          }
        }

        if (playerData.team_id) {
          // Fetch Next Team Event (training, meeting, etc., excluding matches which are already shown above)
          const todayStr = new Date().toISOString().split('T')[0]
          const { data: nextEvData } = await supabase
            .from("team_events")
            .select('id, title, date, start_time, event_type, location')
            .eq("team_id", playerData.team_id)
            .neq("event_type", "Partido")
            .gte("date", todayStr)
            .order("date", { ascending: true })
            .limit(1)
            .maybeSingle()

          if (nextEvData) {
            setNextEvent(nextEvData)
            // Check if player already has attendance for this event
            const { data: attData } = await supabase
              .from("attendance")
              .select('status')
              .eq("session_id", nextEvData.id)
              .eq("player_id", playerId)
              .maybeSingle()
            setNextEventAttendance(attData)
          }

          if (mergedConvData) {
            const allCardEvents = mergedConvData
              .filter((h: any) => ((h.yellow_cards ?? h.tarjetas_amarillas) || 0) > 0 || ((h.red_cards ?? h.tarjetas_rojas) || 0) > 0)
              .map((h: any) => ({
                match: h.partidos,
                yellow: (h.yellow_cards ?? h.tarjetas_amarillas) || 0,
                red: (h.red_cards ?? h.tarjetas_rojas) || 0
              }));
            setDisciplineCardEvents(allCardEvents);

            const finalizedHistory = mergedConvData
              .filter(h => h.partidos && (h.partidos as any).estado === 'Finalizado')
              .map((h: any) => ({
                ...h,
                goles: h.goals ?? h.goles ?? 0,
                minutos_jugados: h.minutes_played ?? h.minutos_jugados ?? 0,
                tarjetas_amarillas: h.yellow_cards ?? h.tarjetas_amarillas ?? 0,
                tarjetas_rojas: h.red_cards ?? h.tarjetas_rojas ?? 0
              }))
              // Orden ascendente: del más antiguo al más reciente
              .sort((a, b) => new Date((a.partidos as any).fecha_hora).getTime() - new Date((b.partidos as any).fecha_hora).getTime())
              .slice(-10);
            setMatchHistory(finalizedHistory);
          }

          // Fetch Apparel Data
          const apparelRes = await getApparelForPlayerAction(playerId);
          if (apparelRes.success && apparelRes.data) {
            setApparelData(apparelRes.data);
            const items = Object.values(apparelRes.data);
            const deliveredCount = items.filter((i: any) => i.delivered).length;
            setApparelStats({ total: 12, delivered: deliveredCount });
          }
        } // Closes if(playerData.team_id)

        if (playerData.team_id && playerData.club_id) {
          // ACWR Calculation
          try {
            const { data: metrics } = await supabase.from('club_metrics').select('id, name').eq('club_id', playerData.club_id);
            const rpeMetricId = metrics?.find(m => m.name.toLowerCase().includes('rpe'))?.id;
            const minMetricId = metrics?.find(m => m.name.toLowerCase().includes('minutos'))?.id;

            if (rpeMetricId && minMetricId) {
              const { data: evData } = await supabase.from('team_events')
                .select('id, date')
                .eq('team_id', playerData.team_id)
                .eq('event_type', 'Entrenamiento')
                .gte('date', new Date(Date.now() - 28 * 24 * 60 * 60 * 1000).toISOString());
                
              if (evData && evData.length > 0) {
                const eventIds = evData.map(e => e.id);
                const { data: ptData } = await supabase.from('player_training_metrics')
                  .select('event_id, metric_id, value_number')
                  .eq('player_id', playerId)
                  .in('event_id', eventIds)
                  .in('metric_id', [rpeMetricId, minMetricId]);

                if (ptData) {
                  const dailyLoads: Record<string, number> = {};
                  evData.forEach(ev => {
                    const rpe = ptData.find(m => m.event_id === ev.id && m.metric_id === rpeMetricId)?.value_number;
                    const min = ptData.find(m => m.event_id === ev.id && m.metric_id === minMetricId)?.value_number;
                    if (rpe !== undefined && min !== undefined) {
                      dailyLoads[ev.date] = (dailyLoads[ev.date] || 0) + (rpe * min);
                    }
                  });

                  let acuteSum = 0; let acuteDays = 0;
                  let chronicSum = 0; let chronicDays = 0;
                  const today = new Date();

                  Object.entries(dailyLoads).forEach(([dateStr, load]) => {
                    const diff = Math.abs(differenceInDays(today, parseISO(dateStr)));
                    if (diff <= 7) { acuteSum += load; acuteDays++; }
                    if (diff <= 28) { chronicSum += load; chronicDays++; }
                  });

                  const acuteLoad = acuteDays > 0 ? acuteSum / 7 : 0;
                  const chronicLoad = chronicDays > 0 ? chronicSum / 28 : 0;
                  const acwr = chronicLoad > 0 ? acuteLoad / chronicLoad : 0;

                  if (chronicLoad > 0 || acuteLoad > 0) {
                    setAcwrData({ acute: acuteLoad, chronic: chronicLoad, acwr });
                  }
                }
              }
            }
          } catch(e) {
            console.error("Error fetching ACWR:", e);
          }

          // Fetch Performance Trends (Valoracion 1-10)
          try {
            const { data: allEvData } = await supabase.from('team_events')
              .select('id, date, event_type')
              .eq('team_id', playerData.team_id)
              .order('date', { ascending: true });
            
            if (allEvData && allEvData.length > 0) {
              const allEventIds = allEvData.map(e => e.id);
              const { data: allPtData } = await supabase.from('player_training_metrics')
                .select('event_id, metric_id, value_number')
                .eq('player_id', playerId)
                .in('event_id', allEventIds);
                
              const { data: metrics } = await supabase.from('club_metrics').select('id, name').eq('club_id', playerData.club_id);
              if (allPtData && metrics) {
                // Find 'valoracion' or similar metric, otherwise 'rpe'
                let perfMetricId = metrics.find(m => m.name.toLowerCase().includes('valoraci'))?.id;
                if (!perfMetricId) perfMetricId = metrics.find(m => m.name.toLowerCase().includes('rpe'))?.id;

                if (perfMetricId) {
                  const perfEvents = allPtData.filter(p => p.metric_id === perfMetricId);
                  
                  const avg = perfEvents.length > 0 
                    ? Math.round((perfEvents.reduce((acc, p) => acc + p.value_number, 0) / perfEvents.length) * 10) / 10
                    : null;
                  
                  const trends = perfEvents.map((p, i) => ({
                    name: `S${i + 1}`,
                    value: p.value_number
                  }));
                  
                  setPerfStats({ average: avg, trends });
                }
              }
            }
          } catch(e) {
            console.error("Error fetching perf trends:", e);
          }
        }
      } catch (err) {
        console.error("Error fetching dashboard data", err)
      } finally {
        setLoading(false)
      }
    }

    fetchDashboardData()
  }, [playerId])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
      </div>
    )
  }

  if (!player) {
    return (
      <div className="p-8 text-center text-gray-500">
        No se ha encontrado la información del jugador.
      </div>
    )
  }

  // Solo mostramos un aviso informativo, no bloqueamos el acceso
  const isPendingRevision = player?.registration_status === 'pending_revision';

  return (
    <div className="max-w-6xl mx-auto space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Sibling Switcher */}
      {siblings.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-2">
          {siblings.map((sibling) => (
            <button
              key={sibling.id}
              onClick={() => router.push(`/dashboard/family/e/${sibling.id}/perfil`)}
              className={`px-4 py-2 rounded-xl text-sm font-bold border transition-colors whitespace-nowrap ${sibling.id === playerId ? 'bg-blue-600 text-white border-blue-600 shadow-md' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50 hover:shadow-sm'}`}
            >
              Panel de {sibling.first_name}
            </button>
          ))}
        </div>
      )}

      {/* ── Aviso informativo (NO bloquea el panel) ── */}
      {isPendingRevision && (
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 md:p-5 shadow-sm animate-in fade-in duration-500">
          <div className="flex flex-col sm:flex-row items-start gap-3">
            <div className="p-2 bg-blue-100 rounded-xl text-blue-600 shrink-0">
              <CheckCircle size={22} />
            </div>
            <div className="flex-1">
              <h2 className="text-base font-bold text-blue-900">¡Solicitud recibida correctamente!</h2>
              <p className="text-sm text-blue-800 mt-0.5 leading-relaxed">
                La inscripción de <strong>{player.first_name}</strong> está siendo revisada por Secretaría. Mientras tanto, ya tienes acceso completo a la plataforma.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="mb-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6 md:gap-8">
        <div className="flex flex-col md:flex-row items-center md:items-start gap-5 md:gap-6 w-full text-center md:text-left">
          {effectiveAvatar ? (
            <div className="relative min-w-28 w-28 h-28 sm:min-w-32 sm:w-32 sm:h-32 bg-white rounded-3xl shadow-xl border-4 border-white flex items-center justify-center overflow-hidden flex-shrink-0">
              <img 
                src={effectiveAvatar} 
                alt={`Foto de ${player.first_name}`} 
                className="w-full h-full object-cover object-[center_25%]"
              />
            </div>
          ) : (
            <div className="relative min-w-28 w-28 h-28 sm:min-w-32 sm:w-32 sm:h-32 bg-white rounded-3xl shadow-xl border-4 border-white flex items-center justify-center overflow-hidden flex-shrink-0">
              <div className="w-full h-full bg-slate-100 flex items-center justify-center text-slate-300">
                <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
              </div>
            </div>
          )}
          
          <div className="flex flex-col justify-center flex-1">
            <h1 className="text-3xl md:text-4xl font-black text-slate-900 tracking-tight mb-4 md:mb-5">
              {player.first_name} {player.last_name}
            </h1>

            <div className="flex items-center justify-center md:justify-start bg-white border border-slate-200/60 shadow-sm rounded-2xl p-4 w-full md:w-auto md:inline-flex gap-4 md:gap-8">
              {player.dorsal && (
                <div className="flex flex-col items-center md:items-start">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Dorsal</span>
                  <span className="text-2xl font-black text-slate-800 leading-none">{player.dorsal}</span>
                </div>
              )}
              
              {player.dorsal && player.teams?.name && (
                <div className="w-px h-10 bg-slate-200" />
              )}
              
              {player.teams?.name && (
                <div className="flex flex-col items-center md:items-start">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Equipo</span>
                  <span className="text-lg font-bold text-blue-700 leading-none">{player.teams.name}</span>
                </div>
              )}

              {player.teams?.name && player.posicion_principal && (
                <div className="w-px h-10 bg-slate-200" />
              )}

              {player.posicion_principal && (
                <div className="flex flex-col items-center md:items-start">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Posición</span>
                  <span className="text-lg font-bold text-slate-800 leading-none capitalize">{player.posicion_principal}</span>
                </div>
              )}
            </div>
          </div>
        </div>
        
        <div className="flex flex-col sm:flex-row justify-center md:justify-end shrink-0 w-full md:w-auto px-4 sm:px-0 gap-2">
          <button
            type="button"
            onClick={() => setShowFfcvModal(true)}
            className={`flex items-center justify-center gap-2 text-white px-5 py-3 rounded-xl font-bold transition-all shadow-sm text-sm group active:scale-95 ${
              isLigaBrave
                ? "bg-gradient-to-r from-emerald-700 via-teal-700 to-slate-900 hover:from-emerald-800 hover:to-slate-950 border border-emerald-500/30"
                : "bg-gradient-to-r from-blue-700 via-indigo-700 to-slate-900 hover:from-blue-800 hover:to-slate-950 border border-blue-500/30"
            }`}
            title={isLigaBrave ? "Consultar ficha y estadísticas oficiales en la Liga Brave" : "Consultar datos oficiales e historial en la FFCV"}
          >
            <Shield size={18} className={`${isLigaBrave ? "text-emerald-300" : "text-blue-300"} group-hover:rotate-12 transition-transform`} />
            <span>{isLigaBrave ? "FICHA LIGA BRAVE" : "FICHA FFCV"}</span>
          </button>
          <button 
            onClick={() => router.push(`/dashboard/family/e/${playerId}/ficha?tab=documentos`)}
            className="flex items-center justify-center gap-2 bg-white text-blue-700 border border-blue-200 px-5 py-3 rounded-xl font-bold hover:bg-blue-50 transition-colors shadow-xs text-sm"
          >
            <ShieldAlert size={18} className="text-blue-600" />
            DOCUMENTACIÓN
          </button>
          <button 
            onClick={() => router.push(`/dashboard/family/e/${playerId}/ficha`)}
            className="flex items-center justify-center gap-2 bg-blue-600 text-white px-6 py-3 rounded-xl font-bold hover:bg-blue-700 transition-colors shadow-sm text-sm"
          >
            <FileText size={20} />
            VER FICHA TÉCNICA
          </button>
        </div>
      </div>

      {/* Alertas de Solicitudes Pendientes */}
      {pendingRequests.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 md:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-amber-100 rounded-lg text-amber-600 mt-0.5">
              <Clock size={20} />
            </div>
            <div>
              <h3 className="font-bold text-amber-900">Solicitudes Pendientes</h3>
              <p className="text-sm text-amber-700 mt-1">
                Tienes {pendingRequests.length} jugador{pendingRequests.length > 1 ? 'es' : ''} esperando validación del club: 
                {pendingRequests.map(req => ` ${req.first_name} ${req.last_name}`).join(', ')}.
              </p>
            </div>
          </div>
        </div>
      )}


      {/* WIDGETS DESTACADOS: PRÓXIMO PARTIDO Y PRÓXIMO EVENTO (CALENDARIO) */}
      <div className="grid grid-cols-1 gap-6">
        {/* AVISO JORNADA DE DESCANSO (si el equipo del jugador no juega este fin de semana) */}
        {nextMatch && (() => {
          const currentBounds = getIsoWeekBoundsForDate(new Date());
          if (isMatchDateInWeek(nextMatch.fecha_hora, currentBounds)) return null;
          const currentLabel = formatWeekendLabel(currentBounds.satYmd, currentBounds.weekEndYmd);

          const [ey, em, ed] = currentBounds.weekEndYmd.split("-").map(Number);
          const nextWeekBounds = {
            weekStartYmd: shiftYmd(ey, em, ed, 1),
            weekEndYmd: shiftYmd(ey, em, ed, 7),
            satYmd: shiftYmd(ey, em, ed, 6),
          };
          const alsoRestsNextWeek = !isMatchDateInWeek(nextMatch.fecha_hora, nextWeekBounds);
          const nextWeekLabel = formatWeekendLabel(nextWeekBounds.satYmd, nextWeekBounds.weekEndYmd);

          return (
            <div className="rounded-2xl bg-amber-50/90 border-2 border-amber-300 shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-200/90 border border-amber-400 text-amber-900 flex items-center justify-center shrink-0">
                  <Calendar size={20} />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-black text-amber-950 uppercase tracking-wider">
                      Jornada de descanso · Fin de semana {currentLabel}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm font-medium text-amber-900 mt-0.5">
                    El <span className="font-bold">{player?.teams?.name || "equipo"}</span> no tiene partido programado este fin de semana.
                    {alsoRestsNextWeek ? (
                      <> También descansa el fin de semana del <span className="font-bold">{nextWeekLabel}</span>.</>
                    ) : null}
                  </p>
                </div>
              </div>
              <span className="self-start sm:self-center text-xs font-black text-amber-950 bg-amber-200/90 border border-amber-400 px-3 py-1 rounded-lg uppercase tracking-wider shrink-0 inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                DESCANSO
              </span>
            </div>
          );
        })()}

        {/* WIDGET: PRÓXIMO PARTIDO */}
        {nextMatch && (
          <div 
            onClick={() => router.push(`/dashboard/family/e/${playerId}/partidos/${nextMatch.id}`)}
            className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden hover:shadow-md transition-shadow cursor-pointer"
          >
            <div className="bg-gradient-to-r from-blue-700 to-blue-900 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-white font-bold text-xl flex items-center gap-2">
                  <Calendar className="text-blue-200" />
                  Próximo Partido
                </h2>
                <div className="flex items-center gap-2 flex-wrap mt-1 text-sm text-blue-100 font-medium">
                  <span className="capitalize">
                    {new Date(nextMatch.fecha_hora).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}
                  </span>
                  <span>•</span>
                  <span>⏱️ Inicio: {new Date(nextMatch.fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} h</span>
                  {(() => {
                    const citDate = nextMatch.hora_citacion
                      ? new Date(nextMatch.hora_citacion)
                      : new Date(new Date(nextMatch.fecha_hora).getTime() - 60 * 60 * 1000);
                    const citStr = !isNaN(citDate.getTime()) ? citDate.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : null;
                    return citStr ? (
                      <span className="bg-amber-400 text-slate-950 font-black text-xs px-2 py-0.5 rounded shadow-2xs">
                        📍 Citación: {citStr} h
                      </span>
                    ) : null;
                  })()}
                </div>
              </div>
              <div className="bg-white/10 px-4 py-2 rounded-xl backdrop-blur-sm border border-white/20">
                <p className="text-white font-bold text-lg">
                  {(nextMatch.lugar === 'Local' || (nextMatch.lugar !== 'Visitante' && !/\b(fuera|visitante)\b/i.test(nextMatch.lugar || '')))
                    ? `${nextMatch.equipo?.name || player.teams?.name} vs ${nextMatch.rival_nombre}`
                    : `${nextMatch.rival_nombre} vs ${nextMatch.equipo?.name || player.teams?.name}`}
                </p>
                <div className="flex items-center gap-2 mt-0.5">
                  <p className="text-blue-200 text-sm flex items-center gap-1">
                    <MapPin size={14} /> {(nextMatch.lugar === 'Local' || (nextMatch.lugar !== 'Visitante' && !/\b(fuera|visitante)\b/i.test(nextMatch.lugar || ''))) ? 'En casa (Local)' : 'Fuera de casa (Visitante)'}
                  </p>
                  {nextMatch.equipo_id && nextMatch.equipo_id !== player.team_id && (
                    <span className="px-2 py-0.5 bg-amber-400 text-slate-950 font-black text-[10px] rounded uppercase tracking-wider">
                      {nextMatch.equipo?.name || 'SENIOR'}
                    </span>
                  )}
                </div>
              </div>
            </div>
            {(() => {
              const isConvoked = nextMatchCallup && ['convocado', 'titular', 'suplente'].includes(nextMatchCallup.status);
              const isUnconvoked = nextMatchCallup && nextMatchCallup.status === 'no_convocado';

              return (
                <div className="p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    {isConvoked ? (
                      <>
                        <div className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${
                          nextMatch.equipo_id && nextMatch.equipo_id !== player.team_id 
                            ? 'bg-amber-100 text-amber-600' 
                            : 'bg-emerald-100 text-emerald-600'
                        }`}>
                          <CheckCircle2 size={24} />
                        </div>
                        <div>
                          {nextMatch.equipo_id && nextMatch.equipo_id !== player.team_id ? (
                            <>
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="font-black text-amber-700 text-lg">¡Estás convocado con el {nextMatch.equipo?.name || 'Senior'}!</p>
                                <span className="px-2 py-0.5 bg-amber-500 text-white text-[10px] font-black rounded-full uppercase">Categoría Superior</span>
                              </div>
                              <p className="text-sm text-gray-500">El entrenador del primer equipo te ha convocado para jugar este partido.</p>
                            </>
                          ) : (
                            <>
                              <p className="font-bold text-emerald-700 text-lg">¡Estás convocado!</p>
                              <p className="text-sm text-gray-500">El entrenador cuenta contigo para este partido.</p>
                            </>
                          )}
                        </div>
                      </>
                    ) : isUnconvoked ? (
                      <>
                        <div className="w-12 h-12 bg-slate-100 text-slate-500 rounded-full flex items-center justify-center shrink-0">
                          <UserX size={24} />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-slate-800 text-lg">No convocado para este partido</p>
                            <span className="px-2 py-0.5 bg-slate-200 text-slate-700 text-[10px] font-black rounded-full uppercase">Convocatoria oficial</span>
                          </div>
                          <p className="text-sm text-slate-500">El cuerpo técnico ha actualizado la lista y no estás convocado para este encuentro. ¡Mucho ánimo para el próximo partido!</p>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="w-12 h-12 bg-gray-100 text-gray-400 rounded-full flex items-center justify-center shrink-0">
                          <Clock size={24} />
                        </div>
                        <div>
                          <p className="font-bold text-gray-700 text-lg">Convocatoria pendiente</p>
                          <p className="text-sm text-gray-500">El cuerpo técnico aún no ha publicado la lista oficial de convocados.</p>
                        </div>
                      </>
                    )}
                  </div>

                  {isConvoked && (
                    <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto">
                      <button 
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (nextMatchCallup.estado_asistencia === 'Confirmado') return;
                          const res = await fetch(`/api/matches/${nextMatch.id}/attendance`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ playerId, status: true })
                          });
                          if (res.ok) window.location.reload();
                        }}
                        className={`flex-1 sm:flex-none font-bold py-2.5 px-5 rounded-xl shadow-sm transition-colors text-sm flex items-center justify-center gap-2
                          ${nextMatchCallup.estado_asistencia === 'Confirmado' 
                            ? 'bg-emerald-600 text-white cursor-default' 
                            : 'bg-white text-emerald-600 border border-emerald-200 hover:bg-emerald-50'
                          }`}
                      >
                        {nextMatchCallup.estado_asistencia === 'Confirmado' && <CheckCircle2 className="w-4 h-4" />}
                        Sí, asistiré
                      </button>
                      <button 
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (nextMatchCallup.estado_asistencia === 'Ausente') return;
                          const res = await fetch(`/api/matches/${nextMatch.id}/attendance`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ playerId, status: false })
                          });
                          if (res.ok) window.location.reload();
                        }}
                        className={`flex-1 sm:flex-none font-bold py-2.5 px-5 rounded-xl shadow-sm transition-colors text-sm flex items-center justify-center gap-2
                          ${nextMatchCallup.estado_asistencia === 'Ausente'
                            ? 'bg-rose-600 text-white cursor-default'
                            : 'bg-white text-rose-600 border border-rose-200 hover:bg-rose-50'
                          }`}
                      >
                        {nextMatchCallup.estado_asistencia === 'Ausente' && <span className="text-sm leading-none">❌</span>}
                        No podré
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {/* WIDGET: PRÓXIMO EVENTO DEL CALENDARIO (Entrenamiento / Reunión / Actividad) */}
        {nextEvent && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden hover:shadow-md transition-shadow">
            <div 
              onClick={() => router.push(`/dashboard/family/e/${playerId}/eventos`)}
              className="bg-gradient-to-r from-teal-700 to-emerald-900 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer group hover:from-teal-800 hover:to-emerald-950 transition-all"
              title="Haz clic para ver el calendario completo de entrenamientos y eventos"
            >
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-white font-bold text-xl flex items-center gap-2 group-hover:text-teal-200 transition-colors">
                    <Calendar className="text-teal-200 shrink-0" />
                    Próximo Evento: {nextEvent.event_type || 'Evento'}
                  </h2>
                  <span className="inline-flex items-center gap-1 bg-white/20 hover:bg-white/30 text-white font-bold text-xs px-2.5 py-1 rounded-full backdrop-blur-xs transition-colors shadow-2xs">
                    <span>Ver calendario completo</span>
                    <ChevronRight size={14} />
                  </span>
                </div>
                <p className="text-teal-100 text-sm mt-1">
                  {new Date(nextEvent.date).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })} {nextEvent.start_time ? `• ${nextEvent.start_time} hs` : ''}
                </p>
              </div>
              <div className="bg-white/10 px-4 py-2 rounded-xl backdrop-blur-sm border border-white/20 group-hover:bg-white/20 transition-colors">
                <p className="text-white font-bold text-lg">{nextEvent.title}</p>
                {nextEvent.location && (
                  <p className="text-teal-200 text-sm flex items-center gap-1 mt-0.5">
                    <MapPin size={14} /> {nextEvent.location}
                  </p>
                )}
              </div>
            </div>
            <div className="p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div 
                onClick={() => router.push(`/dashboard/family/e/${playerId}/eventos`)}
                className="flex items-center gap-3 cursor-pointer group"
                title="Ver calendario completo"
              >
                {nextEventAttendance?.status === 'Presente' || nextEventAttendance?.status === 'Asistirá' ? (
                  <>
                    <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center">
                      <CheckCircle2 size={24} />
                    </div>
                    <div>
                      <p className="font-bold text-emerald-700 text-lg group-hover:underline">Asistencia Confirmada</p>
                      <p className="text-sm text-gray-500">Has confirmado asistencia a este evento.</p>
                    </div>
                  </>
                ) : nextEventAttendance?.status === 'Ausente' || nextEventAttendance?.status === 'No Asistirá' ? (
                  <>
                    <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center">
                      <span className="text-xl">❌</span>
                    </div>
                    <div>
                      <p className="font-bold text-rose-700 text-lg group-hover:underline">No Asistiré</p>
                      <p className="text-sm text-gray-500">Has notificado que no podrás acudir.</p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-12 h-12 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center">
                      <Clock size={24} />
                    </div>
                    <div>
                      <p className="font-bold text-amber-700 text-lg group-hover:underline">Asistencia Pendiente</p>
                      <p className="text-sm text-gray-500">Por favor, confirma tu asistencia para el cuerpo técnico.</p>
                    </div>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  onClick={async (e) => {
                    e.stopPropagation();
                    const res = await fetch(`/api/events/${nextEvent.id}/attendance`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ playerId, status: 'Presente' })
                    });
                    if (res.ok) window.location.reload();
                  }}
                  className={`flex-1 sm:flex-none font-bold py-2.5 px-5 rounded-xl shadow-sm transition-colors text-sm flex items-center justify-center gap-2 ${
                    nextEventAttendance?.status === 'Presente' || nextEventAttendance?.status === 'Asistirá'
                      ? 'bg-emerald-600 text-white cursor-default'
                      : 'bg-white text-emerald-600 border border-emerald-200 hover:bg-emerald-50 cursor-pointer'
                  }`}
                >
                  Sí, asistiré
                </button>
                <button
                  onClick={async (e) => {
                    e.stopPropagation();
                    const res = await fetch(`/api/events/${nextEvent.id}/attendance`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ playerId, status: 'Ausente' })
                    });
                    if (res.ok) window.location.reload();
                  }}
                  className={`flex-1 sm:flex-none font-bold py-2.5 px-5 rounded-xl shadow-sm transition-colors text-sm flex items-center justify-center gap-2 ${
                    nextEventAttendance?.status === 'Ausente' || nextEventAttendance?.status === 'No Asistirá'
                      ? 'bg-rose-600 text-white cursor-default'
                      : 'bg-white text-rose-600 border border-rose-200 hover:bg-rose-50 cursor-pointer'
                  }`}
                >
                  No podré
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Acceso directo al calendario cuando no hay evento próximo inmediato */}
        {!nextEvent && (
          <div 
            onClick={() => router.push(`/dashboard/family/e/${playerId}/eventos`)}
            className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5 flex items-center justify-between gap-4 cursor-pointer hover:border-teal-400 hover:shadow-md transition-all group"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-teal-50 border border-teal-100 text-teal-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <Calendar size={24} />
              </div>
              <div>
                <h3 className="text-slate-900 font-bold text-base group-hover:text-teal-700 transition-colors">
                  Calendario de Entrenamientos y Eventos
                </h3>
                <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
                  Consulta todas las sesiones programadas y la agenda completa de tu equipo.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 text-xs font-bold text-teal-700 bg-teal-50 px-3 py-1.5 rounded-xl border border-teal-200 group-hover:bg-teal-100 transition-colors shrink-0">
              <span>Abrir calendario</span>
              <ChevronRight size={16} />
            </div>
          </div>
        )}
      </div>

      {/* LISTADO DE RESULTADOS Y PARTIDOS DE LA JORNADA DEL CLUB (EN DIRECTO, HORARIOS & FICHA DE PARTIDO) */}
      <FamilyMatchdayList 
        playerTeamId={player?.team_id || player?.teams?.id} 
        clubLogoUrl="/logo.png" 
      />

      {/* SELECTOR DE EQUIPO / CATEGORÍA (Para ver estadísticas globales o de categoría superior Senior) */}
      {availableTeams.length > 1 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-slate-500">Filtrar estadísticas por equipo:</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setSelectedTeamFilter('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                selectedTeamFilter === 'all'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Todos (Global)
            </button>
            {availableTeams.map(t => (
              <button
                key={t.id}
                onClick={() => setSelectedTeamFilter(t.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                  selectedTeamFilter === t.id
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {t.name}
                {t.id !== player?.team_id && (
                  <span className="px-1 py-0.2 bg-amber-400 text-slate-900 text-[9px] font-black rounded">Senior</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* WIDGETS DE ESTADÍSTICAS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* WIDGET 1: ESTADÍSTICAS GENERALES */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col hover:shadow-md transition-shadow">
          <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-4">
            <h2 className="text-white font-bold text-lg flex items-center gap-2">
              <Activity className="text-blue-200" />
              Estadísticas
            </h2>
          </div>
          <div className="p-5 flex-1 flex flex-col h-full bg-white">


            <div className="grid grid-cols-2 gap-3 mb-4">
              <div className="bg-slate-50 rounded-xl p-3">
                <div className="flex items-center gap-1.5 text-slate-500 mb-1">
                  <Clock size={14} />
                  <span className="text-[10px] font-bold uppercase tracking-wider">Minutos</span>
                </div>
                <p className="text-lg font-black text-slate-800">{stats.minutes}</p>
              </div>
              <div className="bg-slate-50 rounded-xl p-3">
                <div className="flex items-center gap-1.5 text-slate-500 mb-1">
                  <Activity size={14} />
                  <span className="text-[10px] font-bold uppercase tracking-wider">Asistencia</span>
                </div>
                <p className="text-lg font-black text-slate-800">{stats.ratio}%</p>
              </div>
              <div className="bg-slate-50 rounded-xl p-3">
                <div className="flex items-center gap-1.5 text-slate-500 mb-1">
                  <Goal size={14} />
                  <span className="text-[10px] font-bold uppercase tracking-wider">Goles</span>
                </div>
                <p className="text-lg font-black text-slate-800">{stats.goals}</p>
              </div>
              <div className="bg-slate-50 rounded-xl p-3 flex flex-col justify-center">
                <div className="flex gap-2">
                  <div className="flex items-center gap-1">
                    <div className="w-3 h-4 bg-yellow-400 rounded-sm shadow-sm" />
                    <span className="font-bold text-slate-700 text-sm">{stats.yellowCards}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <div className="w-3 h-4 bg-red-500 rounded-sm shadow-sm" />
                    <span className="font-bold text-slate-700 text-sm">{stats.redCards}</span>
                  </div>
                </div>
              </div>
            </div>

            <button onClick={() => setShowStatsModal(true)} className="w-full mt-auto py-2.5 bg-white border border-gray-200 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-50 hover:border-gray-300 hover:text-blue-600 transition-all">
              Ver Informe Detallado
            </button>
          </div>
        </div>

        {/* WIDGET 2: GOLES */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col hover:shadow-md transition-shadow">
          <div className="bg-gradient-to-r from-emerald-500 to-teal-600 p-4">
            <h2 className="text-white font-bold text-lg flex items-center gap-2">
              <Trophy className="text-emerald-100" />
              Goles
            </h2>
          </div>
          <div className="p-6 flex-1 flex flex-col items-center justify-center">
            <div className="w-24 h-24 rounded-full bg-emerald-50 border-4 border-emerald-100 flex items-center justify-center mb-4">
              <span className="text-5xl font-black text-emerald-600">{stats.goals}</span>
            </div>
            <p className="text-gray-500 font-medium mb-4">Goles esta temporada</p>
            {stats.goals > 0 && (
              <div className="flex items-center gap-1 text-sm font-bold text-emerald-600 bg-emerald-50 px-3 py-1 rounded-full mb-4">
                <Flame size={16} /> ¡En racha!
              </div>
            )}
            <button onClick={() => setShowGoalsModal(true)} className="w-full mt-auto py-2.5 bg-white border border-gray-200 rounded-lg text-sm font-bold text-gray-600 hover:bg-gray-50 hover:border-gray-300 hover:text-emerald-600 transition-all">
              Ver Informe de Goles
            </button>
          </div>
        </div>

        {/* WIDGET 3: RENDIMIENTO ACWR */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col hover:shadow-md transition-shadow">
          <div className="bg-gradient-to-r from-amber-700 to-yellow-900 p-4">
            <h2 className="text-white font-bold text-lg flex items-center gap-2">
              <Activity className="text-amber-200" />
              Rendimiento
            </h2>
          </div>
          <div className="p-5 flex-1 flex flex-col w-full h-full text-left">
          <div className="flex-1 space-y-3 w-full mb-4">
            <div className={`flex items-center justify-between p-3 rounded-xl border ${!acwrData || typeof acwrData?.acwr !== 'number' ? 'bg-gray-50 border-gray-200 text-gray-700' :
              acwrData?.acwr >= 0.8 && acwrData?.acwr <= 1.3 ? 'bg-green-50 border-green-200 text-green-700' :
              acwrData?.acwr > 1.3 && acwrData?.acwr <= 1.5 ? 'bg-yellow-50 border-yellow-200 text-yellow-700' :
              acwrData?.acwr > 1.5 || acwrData?.acwr < 0.8 ? 'bg-red-50 border-red-200 text-red-700' :
              'bg-gray-50 border-gray-200 text-gray-700'
            }`}>
              <div className="flex items-center gap-2">
                <Activity size={16} />
                <span className="text-xs font-bold uppercase">ACWR</span>
              </div>
              <div className="font-black">
                {acwrData?.acwr && typeof acwrData.acwr === 'number' && acwrData.acwr > 0 ? acwrData.acwr.toFixed(2) : '-'}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="flex items-center gap-1 mb-1">
                  <Calendar size={14} className="text-slate-400" />
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Asist.</span>
                </div>
                <span className="font-black text-slate-900">{stats.ratio}%</span>
              </div>
              
              <div className="flex flex-col p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="flex items-center gap-1 mb-1">
                  <Clock size={14} className="text-slate-400" />
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Mins.</span>
                </div>
                <span className="font-black text-slate-900">{stats.minutes}</span>
              </div>
            </div>

            {/* LEYENDA ACWR COMPACTA */}
            <div className="grid grid-cols-4 gap-1 mt-2">
              <div className="bg-slate-50 border-t-2 border-slate-400 p-1.5 rounded-b-md text-center shadow-sm">
                <div className="text-[8px] font-bold text-slate-500 uppercase tracking-tighter">Bajo</div>
                <div className="text-[9px] font-black text-slate-700">{'<0.8'}</div>
              </div>
              <div className="bg-emerald-50 border-t-2 border-emerald-500 p-1.5 rounded-b-md text-center shadow-sm">
                <div className="text-[8px] font-bold text-emerald-700 uppercase tracking-tighter">Óptimo</div>
                <div className="text-[9px] font-black text-emerald-800">0.8-1.3</div>
              </div>
              <div className="bg-amber-50 border-t-2 border-amber-500 p-1.5 rounded-b-md text-center shadow-sm">
                <div className="text-[8px] font-bold text-amber-700 uppercase tracking-tighter">Precau.</div>
                <div className="text-[9px] font-black text-amber-800">1.3-1.5</div>
              </div>
              <div className="bg-red-50 border-t-2 border-red-500 p-1.5 rounded-b-md text-center shadow-sm">
                <div className="text-[8px] font-bold text-red-700 uppercase tracking-tighter">Peligro</div>
                <div className="text-[9px] font-black text-red-800">{'>1.5'}</div>
              </div>
            </div>
          </div>
          <button onClick={() => setShowPerformanceDrawer(true)} className="w-full mt-auto py-2.5 bg-white border border-gray-200 rounded-lg text-sm font-bold text-gray-600 hover:bg-gray-50 hover:border-gray-300 hover:text-amber-700 transition-all">
            Ver Informe
          </button>
        </div>
      </div>

        {/* WIDGET 3: ASISTENCIA Y ENTRENAMIENTOS */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col hover:shadow-md transition-shadow">
          <div className="bg-gradient-to-r from-purple-600 to-fuchsia-600 p-4">
            <h2 className="text-white font-bold text-lg flex items-center gap-2">
              <Target className="text-purple-200" />
              Asistencia y Entrenamientos
            </h2>
          </div>
          <div className="p-6 flex-1 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div>
                  <p className="text-4xl font-black text-gray-900">{stats.ratio}%</p>
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Ratio de Asistencia</p>
                </div>
                <div className="w-12 h-12 bg-purple-50 rounded-xl flex items-center justify-center">
                  <Calendar className="text-purple-600 w-6 h-6" />
                </div>
              </div>
              
              {/* Progress bar */}
              <div className="w-full bg-gray-100 h-2.5 rounded-full overflow-hidden mb-5">
                <div 
                  className="bg-purple-600 h-full rounded-full transition-all duration-500" 
                  style={{ width: `${stats.ratio}%` }} 
                />
              </div>

              <div className="grid grid-cols-3 gap-3 mb-4">
                <div className="bg-emerald-50/50 border border-emerald-100 rounded-lg p-2.5 text-center">
                  <span className="block text-xs font-bold text-emerald-600 uppercase tracking-wider mb-0.5">Asiste</span>
                  <span className="text-lg font-black text-emerald-700">{stats.asistencia}</span>
                </div>
                <div className="bg-orange-50/50 border border-orange-100 rounded-lg p-2.5 text-center">
                  <span className="block text-[10px] font-bold text-orange-600 uppercase tracking-wider mb-0.5">Retraso</span>
                  <span className="text-lg font-black text-orange-700">{stats.retrasos}</span>
                </div>
                <div className="bg-red-50/50 border border-red-100 rounded-lg p-2.5 text-center">
                  <span className="block text-xs font-bold text-red-600 uppercase tracking-wider mb-0.5">Falta</span>
                  <span className="text-lg font-black text-red-700">{stats.faltas}</span>
                </div>
              </div>
            </div>

            <button 
              onClick={() => setShowAttendanceModal(true)} 
              className="w-full py-2.5 bg-white border border-gray-200 rounded-lg text-sm font-bold text-gray-600 hover:bg-gray-50 transition-colors shadow-sm mt-auto"
            >
              Ver Detalle de Asistencia
            </button>
          </div>
        </div>

        {/* WIDGET 4: DISCIPLINA */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col hover:shadow-md transition-shadow">
          <div className="bg-gradient-to-r from-orange-500 to-red-600 p-4">
            <h2 className="text-white font-bold text-lg flex items-center gap-2">
              <AlertTriangle className="text-orange-100" />
              Disciplina
            </h2>
          </div>
          <div className="p-6 flex-1 flex flex-col justify-center">
            <div className="flex justify-around items-end h-24 mb-6">
              <div className="flex flex-col items-center">
                <div className="w-12 h-16 bg-yellow-400 rounded-md shadow-md border border-yellow-500 flex items-center justify-center transform -rotate-6">
                  <span className="text-2xl font-black text-yellow-900">{stats.yellowCards}</span>
                </div>
                <p className="text-sm font-bold text-gray-600 mt-3">Amarillas</p>
              </div>
              <div className="flex flex-col items-center">
                <div className="w-12 h-16 bg-red-600 rounded-md shadow-md border border-red-700 flex items-center justify-center transform rotate-6">
                  <span className="text-2xl font-black text-white">{stats.redCards}</span>
                </div>
                <p className="text-sm font-bold text-gray-600 mt-3">Rojas</p>
              </div>
            </div>
            <button onClick={() => setShowDisciplineModal(true)} className="w-full mt-auto py-2.5 bg-white border border-gray-200 rounded-lg text-sm font-bold text-gray-600 hover:bg-gray-50 hover:border-gray-300 hover:text-red-600 transition-all">
              Ver Historial Sanciones
            </button>
          </div>
        </div>

        {/* WIDGET 6: ROPA */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col hover:shadow-md transition-shadow">
          <div className="bg-gradient-to-r from-yellow-400 to-yellow-500 p-4">
            <h2 className="text-white font-bold text-lg flex items-center gap-2">
              <Shirt className="text-yellow-100" />
              Equipación
            </h2>
          </div>
          <div className="p-6 flex-1 flex flex-col justify-between items-center text-center">
            <div className="mb-4">
              <div className="w-20 h-20 bg-yellow-50 text-yellow-600 rounded-full flex items-center justify-center mx-auto mb-4 border-4 border-yellow-100">
                 <Shirt size={40} />
              </div>
              <p className="font-extrabold text-3xl text-gray-900">{apparelStats.delivered}/{apparelStats.total}</p>
              <p className="text-sm font-bold text-gray-500 uppercase tracking-wider mt-1">Prendas Entregadas</p>
            </div>
            
            <button onClick={() => setShowApparelModal(true)} className="w-full mt-auto py-2.5 bg-white border border-gray-200 rounded-lg text-sm font-bold text-gray-600 hover:bg-gray-50 hover:border-gray-300 hover:text-yellow-600 transition-all">
              Ver Tallas y Estado
            </button>
          </div>
        </div>

      </div>

      {/* WIDGET: HISTORIAL DE CONVOCATORIAS */}
      {matchHistory && matchHistory.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden mt-6">
          <div className="p-6 border-b border-gray-100">
            <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <History size={20} className="text-blue-600" />
              Últimos Partidos
            </h2>
          </div>
          {/* VISTA MÓVIL (Sin scroll lateral: tarjetas apiladas 100% responsivas) */}
          <div className="block md:hidden p-3.5 space-y-2.5">
            {matchHistory.map((h, i) => {
              const p = h.partidos;
              const isLocal = p.lugar === 'Local';
              const teamName = isLocal ? (p.equipo?.name || player.teams?.name) : p.rival_nombre;
              const rivalName = isLocal ? p.rival_nombre : (p.equipo?.name || player.teams?.name);
              const homeScore = isLocal ? p.resultado_propio : p.resultado_rival;
              const awayScore = isLocal ? p.resultado_rival : p.resultado_propio;
              const formattedDate = new Date(p.fecha_hora).toLocaleDateString('es-ES', { 
                weekday: 'short', 
                day: '2-digit', 
                month: 'short' 
              });

              return (
                <div 
                  key={i} 
                  onClick={() => router.push(`/dashboard/family/e/${playerId}/partidos/${p.id}`)}
                  className="p-3.5 bg-slate-50/70 hover:bg-slate-100/80 active:bg-slate-200/60 border border-slate-200/80 rounded-2xl transition-all cursor-pointer flex flex-col gap-2 shadow-2xs"
                >
                  {/* Fila 1: Fecha, condición y marcador oficial Local - Visitante */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <span className="text-xs font-semibold text-slate-500 capitalize">
                        {formattedDate}
                      </span>
                      {p.equipo_id && p.equipo_id !== player.team_id && (
                        <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 text-[9px] font-black rounded border border-amber-200 uppercase">
                          {p.equipo?.name || 'Senior'}
                        </span>
                      )}
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${
                        isLocal ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'
                      }`}>
                        {isLocal ? 'Local' : 'Visitante'}
                      </span>
                    </div>

                    {/* Marcador del partido (Local - Visitante coincidiendo con el orden de los equipos) */}
                    <span className="px-2.5 py-1 bg-slate-900 text-white font-black text-xs rounded-xl shadow-2xs tabular-nums shrink-0">
                      {homeScore ?? 0} - {awayScore ?? 0}
                    </span>
                  </div>

                  {/* Fila 2: Enfrentamiento */}
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                      {teamName}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      vs {rivalName}
                    </p>
                  </div>

                  {/* Fila 3: Minutos jugados, Goles y enlace */}
                  <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-xs text-slate-600">
                    <div className="flex items-center gap-3">
                      <span className="flex items-center gap-1">
                        <Clock size={12} className="text-slate-400" />
                        <span className="text-slate-500 font-medium">Minutos:</span>
                        <strong className="text-slate-800 font-bold">{h.minutos_jugados > 0 ? `${h.minutos_jugados}'` : '-'}</strong>
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="text-xs">⚽</span>
                        <span className="text-slate-500 font-medium">Goles:</span>
                        <strong className={h.goles > 0 ? "text-emerald-600 font-black" : "text-slate-700 font-bold"}>
                          {h.goles > 0 ? h.goles : '-'}
                        </strong>
                      </span>
                    </div>

                    <div className="flex items-center gap-0.5 text-blue-600 font-bold text-[11px] shrink-0">
                      <span>Ver</span>
                      <ChevronRight size={13} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* VISTA ESCRITORIO (Tabla completa en pantallas medianas y grandes) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-500 uppercase">Fecha</th>
                  <th className="px-4 py-3 text-left text-xs font-bold text-gray-500 uppercase">Partido</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-500 uppercase">Resultado</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-500 uppercase">Minutos</th>
                  <th className="px-4 py-3 text-center text-xs font-bold text-gray-500 uppercase">Goles</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {matchHistory.map((h, i) => {
                  const p = h.partidos;
                  const isLocal = p.lugar === 'Local';
                  const homeScore = isLocal ? p.resultado_propio : p.resultado_rival;
                  const awayScore = isLocal ? p.resultado_rival : p.resultado_propio;
                  return (
                    <tr 
                      key={i} 
                      onClick={() => router.push(`/dashboard/family/e/${playerId}/partidos/${p.id}`)}
                      className="hover:bg-gray-50 transition-colors cursor-pointer"
                    >
                      <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-500">
                        {new Date(p.fecha_hora).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-gray-900">
                            {isLocal ? (p.equipo?.name || player.teams?.name) : p.rival_nombre}
                          </span>
                          {p.equipo_id && p.equipo_id !== player.team_id && (
                            <span className="px-1.5 py-0.2 bg-amber-100 text-amber-800 text-[9px] font-black rounded border border-amber-200 uppercase">
                              {p.equipo?.name || 'Senior'}
                            </span>
                          )}
                        </div>
                        <div className="text-sm text-gray-500">vs {isLocal ? p.rival_nombre : (p.equipo?.name || player.teams?.name)}</div>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-center">
                        <span className="px-3 py-1 bg-gray-100 text-gray-800 rounded-full font-bold text-sm">
                          {homeScore ?? 0} - {awayScore ?? 0}
                        </span>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-center text-sm font-medium text-gray-900">
                        {h.minutos_jugados > 0 ? `${h.minutos_jugados}'` : '-'}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-center text-sm font-bold text-emerald-600">
                        {h.goles > 0 ? h.goles : '-'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* WIDGET: CUOTAS (SUBSCRIPTIONS) */}
      {!Boolean((player as any)?.is_senior || player?.teams?.name?.toUpperCase().includes('SENIOR') || player?.teams?.category?.toUpperCase().includes('SENIOR')) && (
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden mt-6">
        <div className="p-6 border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <CreditCard size={20} className="text-emerald-600" />
            Facturación y Pagos
          </h2>
          <div className="flex items-center gap-3">
            <span className="px-3 py-1 bg-gray-100 border border-gray-200 text-gray-700 text-sm font-bold rounded-lg">
              Pago: {player.payment_method || 'No definido'}
            </span>
            <span className="px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-bold rounded-lg">
              Plan: {player.payment_plan || 'No definido'}
            </span>
          </div>
        </div>
        <div className="p-6 bg-gray-50/50">
          <Subscriptions playerId={playerId} />
        </div>
      </div>
      )}

      {showPerformanceDrawer && (
        <PlayerPerformanceDrawer 
          playerId={playerId} 
          teamId={player?.team_id}
          initialTab={'entrenamientos'}
          onClose={() => setShowPerformanceDrawer(false)} 
          globalTrainingStats={{
            first_name: player?.first_name,
            last_name: player?.last_name,
            dorsal: player?.dorsal,
            acwr: acwrData?.acwr || 0,
            trainingMinutes: stats.minutes
          }}
          globalMatchStats={{
            goals: stats.goals,
            assists: null
          }}
        />
      )}

      {showStatsModal && player && (
        <PlayerStatsModal 
          player={{
            ...player,
            minutes_played: stats.minutes,
            matches_called: stats.matchesPlayed,
            attendance_percentage: stats.ratio,
            goals: stats.goals,
            average_performance: perfStats.average,
            yellow_cards: stats.yellowCards,
            red_cards: stats.redCards,
            perf_trends: perfStats.trends
          } as PlayerStatsData} 
          onClose={() => setShowStatsModal(false)} 
        />
      )}

      {showDisciplineModal && player && (
        <DisciplineModal 
          player={player}
          cardEvents={disciplineCardEvents}
          onClose={() => setShowDisciplineModal(false)}
          readOnly={true}
        />
      )}

      {showAttendanceModal && player && (
        <AttendanceModal
          player={player}
          attendanceRecords={attendanceRecords}
          stats={{
            present: stats.asistencia,
            absent: stats.faltas,
            excused: stats.justificadas,
            late: stats.retrasos,
            total: stats.total,
            ratio: stats.ratio
          }}
          onClose={() => setShowAttendanceModal(false)}
        />
      )}

      {showApparelModal && player && (
        <ApparelModal
          player={player}
          apparelData={apparelData}
          apparelStats={apparelStats}
          onClose={() => setShowApparelModal(false)}
        />
      )}

      {showGoalsModal && player && (
        <GoalsModal
          player={player}
          matchHistory={matchHistory}
          totalGoals={stats.goals}
          onClose={() => setShowGoalsModal(false)}
        />
      )}

      {/* MODAL FICHA FFCV */}
      {player && (
        <FfcvPlayerModal
          playerId={player.id}
          playerName={`${player.first_name || ''} ${player.last_name || ''}`.trim()}
          isOpen={showFfcvModal}
          onClose={() => setShowFfcvModal(false)}
          isLigaBrave={isLigaBrave}
        />
      )}
    </div>
  )
}
