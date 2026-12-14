"use client";

import { useEffect, useState, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { 
  ArrowLeft, User as UserIcon, Activity, FileText, 
  Calendar, CheckCircle, Clock, HeartPulse, Edit3, 
  Save, AlertCircle, Camera, UploadCloud, Loader2, X, TrendingUp, AlertTriangle, FolderOpen, Shield, Trash2, ChevronRight, BrainCircuit, ShieldCheck, KeyRound
} from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DocumentManager } from "@/components/features/admin/DocumentManager";
import { UtileriaTab } from "@/components/features/club/UtileriaTab";
import { PhotoAdjustModal } from "@/components/ui/PhotoAdjustModal";
import { PlayerProgressView } from "@/components/features/formative/PlayerProgressView";
import { PlayerInjuriesSection } from "@/components/features/players/PlayerInjuriesSection";
import { FfcvPlayerModal } from "@/components/features/players/FfcvPlayerModal";
import { ManagePlayerPinModal } from "@/components/features/players/ManagePlayerPinModal";
import { DeletePlayerModal } from "@/components/features/players/DeletePlayerModal";
import { isFormativeCategory, getFirstNameAndFirstSurname, isLigaBraveCompetition } from "@/lib/utils";
import { isTrainingApplicableForPlayer } from "@/lib/attendance-utils";
import { useEphemeralFfcvAvatar } from "@/hooks/useEphemeralFfcvAvatar";
import { PlayerHeaderBadges } from "@/components/features/performance/PlayerHeaderBadges";
import {
  CLOSED_SEASON_ID_25_26,
  computeConfirmedAttendancePercentage,
  isConfirmedAttendanceStatus,
  isTrainingSessionEligible,
  reconcilePlayerClubTrainingHistory,
  resolveOfficialMatchMinutes,
  resolveVerifiedActiveSeasonTeamIds,
  RawTrainingAttendanceSource,
  RawTrainingEventSource,
  RawTrainingMetricSource,
} from "@/lib/performance/minutes-service";

interface PlayerData {
  id: string;
  team_id?: string | null;
  club_id: string;
  first_name: string;
  last_name: string;
  posicion: string;
  dorsal: number | null;
  birth_date: string | null;
  email: string | null;
  phone: string | null;
  height: number | null;
  weight: number | null;
  medical_notes: string | null;
  accumulated_minutes: number;
  technical_rating: number | null;
  status: string;
  avatar_url: string | null;
  
  // Campos Extendidos
  nickname: string | null;
  join_year: number | null;
  license_number: string | null;
  parent_contact: string | null;
  parent1_name: string | null;
  parent1_last_name: string | null;
  parent1_email: string | null;
  parent1_phone: string | null;
  parent2_name: string | null;
  parent2_last_name: string | null;
  parent2_email: string | null;
  parent2_phone: string | null;
  
  // Nuevos campos Médicos / Físicos
  altura: number | null;
  peso: number | null;
  talla_pie: string | null;
  allergies: string | null;
  enfermedades: string | null;
  medicacion: string | null;
  lesiones: string | null;
  operaciones: string | null;
  medical_info: string | null;
  observaciones_medicas: string | null;
  sip: string | null;

  // Perfil Deportivo
  posicion_principal: string | null;
  posicion_secundaria: string | null;
  posicion_gustaria: string | null;
  pie_dominante: string | null;
  anos_jugando: string | null;
  objetivo_temporada: string | null;
  clubes_anteriores: string | null;
  is_foreign: boolean;
  never_federated: boolean;

  // Facturación e Inscripción
  payment_method: string | null;
  payment_plan: string | null;
  registration_status: string | null;

  // SEPA
  iban: string | null;
  sepa_mandate_id: string | null;
  sepa_mandate_date: string | null;
  is_senior: boolean | null;

  // Consentimientos RGPD
  consent_rgpd_at: string | null;
  consent_tutela_at: string | null;
  consent_medical_at: string | null;
  consent_image_at: string | null;
  consent_ip: string | null;
  consent_user_agent: string | null;

  // Identificación
  dni: string | null;
  parent1_dni: string | null;
  nationality: string | null;
  address: string | null;

  // Relaciones
  tutor_id: string | null;
  user_auth_id: string | null;
  family_id: string | null;
}

export default function GlobalPlayerProfilePage() {
  const params = useParams();
  const router = useRouter();
  const playerId = typeof params.id === 'string' ? params.id : '';

  const [player, setPlayer] = useState<PlayerData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'info' | 'medico' | 'formativo' | 'stats' | 'asistencia' | 'disciplina' | 'documentos' | 'utileria'>('info');

  // Edit states
  const [isEditing, setIsEditing] = useState(false);
  const [editData, setEditData] = useState<Partial<PlayerData>>({});
  const [saving, setSaving] = useState(false);

  // Attendance states for the individual player
  const [playerEvents, setPlayerEvents] = useState<any[]>([]);
  const [playerAttendance, setPlayerAttendance] = useState<any[]>([]);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [measurementsHistory, setMeasurementsHistory] = useState<any[]>([]);

  // ACWR & History State
  const [acwrData, setAcwrData] = useState<{ acute: number, chronic: number, acwr: number } | null>(null);
  const [trainingMinutesSummary, setTrainingMinutesSummary] = useState<{
    contextTeamMinutes: number;
    totalClubMinutes: number;
  }>({ contextTeamMinutes: 0, totalClubMinutes: 0 });
  const [trainingHistory, setTrainingHistory] = useState<any[]>([]);
  const [matchHistory, setMatchHistory] = useState<any[]>([]);
  const [statsViewMode, setStatsViewMode] = useState<'entrenamientos' | 'partidos'>('entrenamientos');
  const [showAllTrainings, setShowAllTrainings] = useState(false);
  const [showAllMatches, setShowAllMatches] = useState(false);
  const [attendanceFilter, setAttendanceFilter] = useState<'todos' | 'entrenamientos' | 'partidos'>('todos');
  const [hasActiveInjury, setHasActiveInjury] = useState<boolean>(false);
  const [openInjuryModal, setOpenInjuryModal] = useState<boolean>(false);
  const [showFfcvModal, setShowFfcvModal] = useState<boolean>(false);
  const [showPinModal, setShowPinModal] = useState<boolean>(false);
  const [showDeleteModal, setShowDeleteModal] = useState<boolean>(false);

  // Foto oficial FFCV en vivo (efímera en memoria, sin almacenar en BD)
  const ephemeralAvatar = useEphemeralFfcvAvatar(player?.id, Boolean(player?.avatar_url));
  const effectiveAvatar = player?.avatar_url || ephemeralAvatar;

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      if (tab === 'info' || tab === 'medico' || tab === 'stats' || tab === 'asistencia' || tab === 'disciplina') {
        setActiveTab(tab);
      }
      const view = params.get('view');
      if (view === 'entrenamientos' || view === 'partidos') {
        setStatsViewMode(view);
      }
    }
  }, []);

  useEffect(() => {
    fetchPlayer();
  }, [playerId]);

  useEffect(() => {
    if (activeTab === 'asistencia') {
      fetchPlayerAttendance();
    } else if (activeTab === 'stats') {
      fetchPlayerACWR();
    } else if (activeTab === 'medico') {
      fetchPlayerMeasurements();
    }
  }, [activeTab, playerId]);

  const [playerDocs, setPlayerDocs] = useState<any[]>([]);
  const [teamCategory, setTeamCategory] = useState<string>('');
  const [teamName, setTeamName] = useState<string>('');

  const isFormativeEligible = (): boolean => {
    return isFormativeCategory(teamCategory, teamName, player?.birth_date);
  };

  // Los jugadores Senior no pagan cuotas: se oculta toda la información financiera
  const isLigaBrave = isLigaBraveCompetition({
    teamId: player?.team_id || (player as any)?.teams?.id,
    teamName: teamName || (player as any)?.teams?.name,
    category: teamCategory || (player as any)?.teams?.category
  });

  const isSeniorPlayer = Boolean(
    (player as any)?.is_senior ||
    teamName.toUpperCase().includes('SENIOR') ||
    teamCategory.toUpperCase().includes('SENIOR')
  );

  const fetchPlayer = async () => {
    setLoading(true);
    const supabase = createClient();
    try {
      const { data, error } = await supabase
        .from('players')
        .select('*')
        .eq('id', playerId)
        .single();
        
      if (error) throw error;
      setPlayer(data);
      setEditData(data);

      if (data?.team_id) {
        const { data: tData } = await supabase.from('teams').select('category, name').eq('id', data.team_id).single();
        if (tData) {
          setTeamCategory(tData.category || '');
          setTeamName(tData.name || '');
        }
      } else {
        const { data: histData } = await supabase
          .from('player_season_history')
          .select('teams(category, name)')
          .eq('player_id', playerId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (histData && (histData as any).teams) {
          const t = (histData as any).teams;
          setTeamCategory(t.category || '');
          setTeamName(t.name || '');
        }
      }

      const { data: docs } = await supabase
        .from('player_documents')
        .select('*')
        .eq('player_id', playerId);
      
      if (docs) setPlayerDocs(docs);

      // Comprobar disponibilidad deportiva desde player_injuries
      const { count: activeInjuriesCount } = await supabase
        .from('player_injuries')
        .select('id', { count: 'exact', head: true })
        .eq('player_id', playerId)
        .eq('status', 'activa');
      setHasActiveInjury((activeInjuriesCount || 0) > 0);
    } catch (err: any) {
      toast.error("Error al cargar jugador: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchPlayerACWR = async () => {
    const supabase = createClient();
    try {
      const { data: pData } = await supabase
        .from('players')
        .select('team_id, club_id')
        .eq('id', playerId)
        .single();
      const teamId = pData?.team_id || null;
      const clubId = pData?.club_id || null;

      // 0. Resolver temporada activa del club y equipos activos (excluyendo siempre la temporada cerrada 25/26)
      let activeSeasonId: string | null = null;
      let seasonStartDate: string | null = null;
      let activeSeasonTeamIds = new Set<string>();
      let verifiedContextTeamId: string | null = null;

      if (clubId) {
        const { data: activeSeason } = await supabase
          .from('seasons')
          .select('id, start_date')
          .eq('club_id', clubId)
          .eq('is_active', true)
          .neq('id', CLOSED_SEASON_ID_25_26)
          .maybeSingle();

        if (activeSeason) {
          activeSeasonId = activeSeason.id;
          seasonStartDate = activeSeason.start_date || null;
        }

        let teamsQuery = supabase
          .from('teams')
          .select('id, club_id, season_id')
          .eq('club_id', clubId)
          .neq('season_id', CLOSED_SEASON_ID_25_26);

        if (activeSeasonId) {
          teamsQuery = teamsQuery.eq('season_id', activeSeasonId);
        }

        const { data: activeTeams } = await teamsQuery;
        const resolved = resolveVerifiedActiveSeasonTeamIds({
          clubId,
          activeSeasonId,
          candidateTeams: activeTeams || [],
          playerTeamId: teamId,
        });
        activeSeasonTeamIds = resolved.activeSeasonTeamIds;
        verifiedContextTeamId = resolved.verifiedContextTeamId;
      }

      // 1. Obtener métricas de entrenamiento (RPE y Minutos) del jugador
      const { data: pMetrics } = await supabase
        .from('player_training_metrics')
        .select('event_id, value_number, metric:club_metrics(name), event:team_events(*, teams(club_id, season_id))')
        .eq('player_id', playerId);

      // 2. Partidos, Convocatorias y Eventos de Acta (NUNCA de la temporada cerrada 25/26)
      let convsQuery = supabase
        .from('convocatorias')
        .select('*, partidos:partido_id!inner(*)')
        .eq('player_id', playerId)
        .neq('partidos.season_id', CLOSED_SEASON_ID_25_26);

      if (activeSeasonId) {
        convsQuery = convsQuery.eq('partidos.season_id', activeSeasonId);
      }

      const { data: convocatoriasData } = await convsQuery;

      const { data: pMatchEvents } = await supabase
        .from('match_events')
        .select('*')
        .eq('player_id', playerId);

      let teamMatches: any[] = [];
      if (verifiedContextTeamId) {
        let tmQuery = supabase
          .from('partidos')
          .select('*')
          .eq('equipo_id', verifiedContextTeamId)
          .neq('season_id', CLOSED_SEASON_ID_25_26);

        if (activeSeasonId) {
          tmQuery = tmQuery.eq('season_id', activeSeasonId);
        }

        const { data: tm } = await tmQuery;
        if (tm) teamMatches = tm;
      }

      const mHistory: any[] = [];
      const processedMatches = new Set();
      let totalMatchMinutes = 0;
      let totalGoalsCount = 0;
      let totalYellowsCount = 0;
      let totalRedsCount = 0;
      
      if (convocatoriasData) {
        convocatoriasData.forEach(c => {
          if (c.partidos) {
            if (c.partidos.season_id === CLOSED_SEASON_ID_25_26) return;
            if (activeSeasonId && c.partidos.season_id && c.partidos.season_id !== activeSeasonId) return;

            const isPlayed = c.partidos.estado === 'Finalizado';
            const mEvs = (pMatchEvents || []).filter((e: any) => e.partido_id === c.partido_id);
            const rawG = c.goals ?? c.goles;
            const gCount = !isPlayed ? 0 : ((rawG !== null && rawG !== undefined) ? Number(rawG) : mEvs.filter((e: any) => e.tipo_evento === 'Gol').length);
            const rawY = c.yellow_cards ?? c.tarjetas_amarillas;
            const yCount = !isPlayed ? 0 : ((rawY !== null && rawY !== undefined) ? Number(rawY) : mEvs.filter((e: any) => e.tipo_evento === 'Tarjeta Amarilla').length);
            const rawR = c.red_cards ?? c.tarjetas_rojas;
            const rCount = !isPlayed ? 0 : ((rawR !== null && rawR !== undefined) ? Number(rawR) : mEvs.filter((e: any) => e.tipo_evento === 'Tarjeta Roja').length);

            const mins = resolveOfficialMatchMinutes({
              matchEstado: c.partidos.estado,
              minutosJugados: c.minutos_jugados,
              minutesPlayed: c.minutes_played,
              titular: c.titular,
              convocatoriaStatus: c.status,
            });

            if (mins !== null) {
              totalMatchMinutes += mins;
            }
            totalGoalsCount += gCount;
            totalYellowsCount += yCount;
            totalRedsCount += rCount;

            mHistory.push({
              id: c.partido_id,
              date: c.partidos.fecha_hora,
              title: `vs ${c.partidos.rival_nombre} (${c.partidos.lugar})`,
              attendance: c.status === 'convocado' ? 'Convocado' : (c.estado_asistencia || 'Convocado'),
              minutes: mins,
              goles: gCount,
              goals: gCount,
              asistencias: c.assists || 0,
              coach_rating: c.coach_rating || 0,
              actitud: c.actitud || 0,
              amarillas: yCount,
              yellow_cards: yCount,
              rojas: rCount,
              red_cards: rCount
            });
            processedMatches.add(c.partido_id);
          }
        });
      }

      teamMatches.forEach(m => {
        if (!processedMatches.has(m.id)) {
          const mEvs = (pMatchEvents || []).filter((e: any) => e.partido_id === m.id);
          if (mEvs.length > 0) {
            const gCount = mEvs.filter((e: any) => e.tipo_evento === 'Gol').length;
            const yCount = mEvs.filter((e: any) => e.tipo_evento === 'Tarjeta Amarilla').length;
            const rCount = mEvs.filter((e: any) => e.tipo_evento === 'Tarjeta Roja').length;
            // Sin convocatoria/acta no hay minutos oficiales: permanecen pendientes (null)
            const mins: number | null = null;

            totalGoalsCount += gCount;
            totalYellowsCount += yCount;
            totalRedsCount += rCount;

            mHistory.push({
              id: m.id,
              date: m.fecha_hora,
              title: `vs ${m.rival_nombre} (${m.lugar})`,
              attendance: 'Convocado',
              minutes: mins,
              goles: gCount,
              goals: gCount,
              asistencias: 0,
              coach_rating: 0,
              actitud: 0,
              amarillas: yCount,
              yellow_cards: yCount,
              rojas: rCount,
              red_cards: rCount
            });
            processedMatches.add(m.id);
          } else {
            const isPlayed = m.estado === 'Finalizado';
            mHistory.push({
              id: m.id,
              date: m.fecha_hora,
              title: `vs ${m.rival_nombre} (${m.lugar})`,
              attendance: 'No convocado',
              minutes: isPlayed ? 0 : null,
              goles: 0,
              goals: 0,
              asistencias: 0,
              coach_rating: 0,
              actitud: 0,
              amarillas: 0,
              yellow_cards: 0,
              rojas: 0,
              red_cards: 0
            });
            processedMatches.add(m.id);
          }
        }
      });
      // Orden del más reciente al más antiguo (los entrenamientos y partidos actuales arriba)
      mHistory.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

      // 3. Entrenamientos, Asistencia y ACWR (unificado con Europe/Madrid, pre-fusión por eventId y separación equipo vs club)
      const { data: attData } = await supabase
        .from('attendance')
        .select('*, events:event_id(*, teams(club_id, season_id))')
        .eq('player_id', playerId);

      let teamEvents: any[] = [];
      if (verifiedContextTeamId) {
        let teQuery = supabase
          .from('team_events')
          .select('*')
          .eq('team_id', verifiedContextTeamId)
          .eq('event_type', 'Entrenamiento');

        if (seasonStartDate) {
          teQuery = teQuery.gte('date', seasonStartDate);
        }

        const { data: te } = await teQuery;
        if (te) teamEvents = te;
      }

      const now = new Date();

      const formatAttendanceLabel = (rawStatus: string | null | undefined): string => {
        if (!rawStatus) return 'Pendiente';
        const s = rawStatus.trim().toLowerCase();
        if (isConfirmedAttendanceStatus(s)) return 'Presente';
        if (['ausente', 'absent', 'no_asiste'].includes(s)) return 'Ausente';
        if (['justificado', 'justified', 'excused', 'lesionado', 'injured', 'enfermo', 'sick'].includes(s)) return 'Justificado';
        return 'Pendiente';
      };

      const rawTeamEventSources: RawTrainingEventSource[] = teamEvents.map((e: any) => ({
        id: e.id,
        team_id: e.team_id || verifiedContextTeamId,
        season_id: activeSeasonId,
        date: e.date || e.start_time,
        start_time: e.start_time,
        end_time: e.end_time,
        event_type: e.event_type,
        title: e.title,
        status: e.status,
        estado: e.estado,
        is_cancelled: e.is_cancelled,
        cancelled: e.cancelled,
      }));

      const rawAttendanceSources: RawTrainingAttendanceSource[] = (attData || []).map((a: any) => {
        const ev = a.events as any;
        const evTeam = ev?.teams as any;
        return {
          event_id: a.event_id || ev?.id,
          player_id: playerId,
          status: a.status,
          event: ev
            ? {
                id: a.event_id || ev.id,
                team_id: ev.team_id,
                season_id: evTeam?.season_id ?? null,
                date: ev.date || ev.start_time,
                start_time: ev.start_time,
                end_time: ev.end_time,
                event_type: ev.event_type,
                title: ev.title,
                status: ev.status,
                estado: ev.estado,
                is_cancelled: ev.is_cancelled,
                cancelled: ev.cancelled,
              }
            : null,
        };
      });

      const rawMetricSources: RawTrainingMetricSource[] = (pMetrics || []).map((m: any) => {
        const ev = m.event as any;
        const evTeam = ev?.teams as any;
        return {
          event_id: m.event_id || ev?.id,
          player_id: playerId,
          metric_name: (m.metric as any)?.name ?? null,
          value: m.value_number,
          event: ev
            ? {
                id: m.event_id || ev.id,
                team_id: ev.team_id,
                season_id: evTeam?.season_id ?? null,
                date: ev.date || ev.start_time,
                start_time: ev.start_time,
                end_time: ev.end_time,
                event_type: ev.event_type,
                title: ev.title,
                status: ev.status,
                estado: ev.estado,
                is_cancelled: ev.is_cancelled,
                cancelled: ev.cancelled,
              }
            : null,
        };
      });

      const reconciled = reconcilePlayerClubTrainingHistory({
        contextTeamId: verifiedContextTeamId,
        activeSeasonTeamIds,
        seasonStartDate,
        teamEvents: rawTeamEventSources,
        attendanceEntries: rawAttendanceSources,
        metricEntries: rawMetricSources,
        now,
      });

      const tHistory = reconciled.contextTeamHistory.map(item => ({
        id: item.id,
        team_id: item.teamId,
        date: item.date,
        title: item.title,
        attendance: formatAttendanceLabel(item.status),
        rpe: item.rpe,
        minutes: item.minutes,
      }));

      const workloadSummary = reconciled.workload;

      setTrainingMinutesSummary({
        contextTeamMinutes: workloadSummary.contextTeamTrainingMinutes,
        totalClubMinutes: workloadSummary.totalClubTrainingMinutes,
      });

      if (workloadSummary.acwr !== null) {
        setAcwrData({
          acute: Math.round(workloadSummary.acuteLoad),
          chronic: Math.round(workloadSummary.chronicLoad),
          acwr: workloadSummary.acwr
        });
      } else {
        setAcwrData(null);
      }

      // Actualizar minutos acumulados del jugador en estado local
      setPlayer(prev => prev ? ({
        ...prev,
        accumulated_minutes: totalMatchMinutes
      }) : prev);

      setTrainingHistory(tHistory);
      setMatchHistory(mHistory);

    } catch (err) {
      console.error("Error fetching ACWR/Stats:", err);
    }
  };

  const fetchPlayerAttendance = async () => {
    setAttendanceLoading(true);
    const supabase = createClient();
    try {
      const { data: pData } = await supabase
        .from('players')
        .select('team_id, club_id')
        .eq('id', playerId)
        .single();
      const teamId = pData?.team_id || null;
      const clubId = pData?.club_id || null;

      let activeSeasonId: string | null = null;
      let seasonStartDate: string | null = null;
      let verifiedTeamId: string | null = null;

      if (clubId) {
        const { data: activeSeason } = await supabase
          .from('seasons')
          .select('id, start_date')
          .eq('club_id', clubId)
          .eq('is_active', true)
          .neq('id', CLOSED_SEASON_ID_25_26)
          .maybeSingle();

        if (activeSeason) {
          activeSeasonId = activeSeason.id;
          seasonStartDate = activeSeason.start_date || null;
        }

        if (teamId) {
          let teamCheckQuery = supabase
            .from('teams')
            .select('id, club_id, season_id')
            .eq('id', teamId)
            .eq('club_id', clubId)
            .neq('season_id', CLOSED_SEASON_ID_25_26);

          if (activeSeasonId) {
            teamCheckQuery = teamCheckQuery.eq('season_id', activeSeasonId);
          }

          const { data: validTeam } = await teamCheckQuery.maybeSingle();
          const resolved = resolveVerifiedActiveSeasonTeamIds({
            clubId,
            activeSeasonId,
            candidateTeams: validTeam ? [validTeam] : [],
            playerTeamId: teamId,
          });
          verifiedTeamId = resolved.verifiedContextTeamId;
        }
      }

      let allEvents: any[] = [];
      if (verifiedTeamId) {
        let tEventsQuery = supabase.from('team_events').select('*').eq('team_id', verifiedTeamId);
        if (seasonStartDate) {
          tEventsQuery = tEventsQuery.gte('date', seasonStartDate);
        }
        const { data: tEvents } = await tEventsQuery;
        if (tEvents) allEvents = [...tEvents];
      }

      const { data: atts } = await supabase
        .from('attendance')
        .select('*, events:event_id(*, teams(club_id, season_id))')
        .eq('player_id', playerId);

      // Filtrar estrictamente a los eventos del equipo principal verificado en la temporada activa (sin mezclar otros equipos ni temporadas pasadas)
      const validAtts = (atts || []).filter((a: any) => {
        if (!verifiedTeamId) return false;
        const ev = a.events as any;
        if (!ev) return true;
        const evTeam = ev.teams as any;
        if (evTeam?.season_id === CLOSED_SEASON_ID_25_26) return false;
        if (activeSeasonId && evTeam?.season_id && evTeam.season_id !== activeSeasonId) return false;
        if (ev.team_id && ev.team_id !== verifiedTeamId) return false;
        if (seasonStartDate && ev.date && String(ev.date).slice(0, 10) < String(seasonStartDate).slice(0, 10)) {
          return false;
        }
        return true;
      });

      setPlayerAttendance(validAtts);

      validAtts.forEach((a: any) => {
        const ev = a.events as any;
        if (ev && verifiedTeamId && ev.team_id === verifiedTeamId && !allEvents.find(e => e.id === a.event_id)) {
          allEvents.push(ev);
        }
      });

      const now = new Date();
      const eligibleEvents = allEvents.filter(ev => {
        if (ev.event_type === 'Entrenamiento') {
          const attRec = validAtts.find((a: any) => a.event_id === ev.id);
          return isTrainingSessionEligible({
            eventDate: ev.date || ev.start_time,
            eventStartTime: ev.start_time,
            attendanceStatus: attRec?.status ?? null,
            event: ev,
            now,
          });
        }
        return true;
      });
      
      // Orden del más reciente al más antiguo (sesiones actuales arriba)
      eligibleEvents.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setPlayerEvents(eligibleEvents);
    } catch (err) {
      console.error(err);
    } finally {
      setAttendanceLoading(false);
    }
  };

  const fetchPlayerMeasurements = async () => {
    const supabase = createClient();
    try {
      const { data, error } = await supabase
        .from('player_measurements')
        .select('*')
        .eq('player_id', playerId)
        .order('date', { ascending: false });
      
      if (!error && data) {
        setMeasurementsHistory(data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSave = async () => {
    if (!player) return;
    setSaving(true);
    const supabase = createClient();
    try {
      const payload: any = { ...editData };

      // Si el jugador estaba pendiente de revisión y se le acaba de asignar equipo, activamos la ficha automáticamente
      if (player.registration_status === 'pending_revision' && payload.team_id) {
        payload.registration_status = 'pending_payment';
        if (!payload.status || payload.status === 'inactive') {
          payload.status = 'active';
        }
      }

      const { error } = await supabase
        .from('players')
        .update(payload)
        .eq('id', player.id);
        
      if (error) throw error;

      // Si cambió el peso o la altura, guardamos en el historial
      if (
        (editData.weight && editData.weight !== player.weight) ||
        (editData.height && editData.height !== player.height)
      ) {
        const h = editData.height || player.height;
        const w = editData.weight || player.weight;
        let bmi = null;
        if (h && w && h > 0) {
          bmi = parseFloat((w / (h * h)).toFixed(1));
        }

        const today = new Date().toISOString().split('T')[0];
        
        // Comprobar si ya hay un registro hoy
        const { data: existing } = await supabase
          .from('player_measurements')
          .select('id')
          .eq('player_id', player.id)
          .eq('date', today)
          .maybeSingle();

        if (existing) {
          await supabase.from('player_measurements').update({
            weight: w, height: h, bmi
          }).eq('id', existing.id);
        } else {
          await supabase.from('player_measurements').insert({
            player_id: player.id,
            date: today,
            weight: w, height: h, bmi
          });
        }
        
        // Refrescar historial
        if (activeTab === 'medico') {
          fetchPlayerMeasurements();
        }
      }

      toast.success("Información guardada correctamente");
      setPlayer({ ...player, ...payload });
      setIsEditing(false);
      toast.success("Perfil actualizado");
    } catch (err: any) {
      toast.error("Error al guardar: " + err.message);
    } finally {
      setSaving(false);
    }
  };

  const [tempImageSrc, setTempImageSrc] = useState<string | null>(null);
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const file = files[0];

    if (!player) {
      toast.error("Datos del jugador no cargados");
      return;
    }

    const toastId = toast.loading("Subiendo y guardando foto...");

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('playerId', player.id);

      const res = await fetch('/api/upload-avatar', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();

      if (!res.ok || !data.publicUrl) {
        throw new Error(data.error || "No se pudo subir la foto");
      }

      setPlayer(prev => prev ? ({ ...prev, avatar_url: data.publicUrl }) : null);
      toast.success("¡Foto añadida correctamente!", { id: toastId });
    } catch (err: any) {
      console.error("Error al subir foto:", err);
      toast.error("Error al guardar la foto: " + (err.message || "error de conexión"), { id: toastId });
    } finally {
      e.target.value = '';
    }
  };

  const deletePhoto = async () => {
    if (!player || !player.avatar_url) return;
    if (!confirm("¿Seguro que deseas eliminar la foto de perfil de este jugador?")) return;

    const toastId = toast.loading("Eliminando foto...");
    const supabase = createClient();
    try {
      const { error } = await supabase
        .from('players')
        .update({ avatar_url: null })
        .eq('id', player.id);

      if (error) throw error;
      setPlayer({ ...player, avatar_url: null });
      toast.success("Foto eliminada correctamente", { id: toastId });
    } catch (err: any) {
      toast.error("Error al eliminar la foto: " + err.message, { id: toastId });
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!player) {
    return (
      <div className="text-center p-12">
        <AlertCircle className="mx-auto h-12 w-12 text-gray-400 mb-4" />
        <h2 className="text-xl font-bold text-gray-900">Jugador no encontrado</h2>
        <button onClick={() => router.back()} className="mt-4 text-blue-600 hover:underline">
          Volver al equipo
        </button>
      </div>
    );
  }

  const esEntrenador = (player.posicion_principal || player.posicion)?.toLowerCase().includes('entrenador') || (player.posicion_principal || player.posicion)?.toLowerCase().includes('delegado') || (player.posicion_principal || player.posicion)?.toLowerCase().includes('técnico');

  const calcularEdad = (fechaNacimiento: string | null) => {
    if (!fechaNacimiento) return null;
    const hoy = new Date();
    const nacimiento = new Date(fechaNacimiento);
    let edad = hoy.getFullYear() - nacimiento.getFullYear();
    const m = hoy.getMonth() - nacimiento.getMonth();
    if (m < 0 || (m === 0 && hoy.getDate() < nacimiento.getDate())) {
      edad--;
    }
    return edad;
  };

  const edadJugador = calcularEdad(player.birth_date);

  return (
    <div className="max-w-5xl mx-auto px-2.5 sm:px-4 py-4 sm:py-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <Toaster position="top-right" />
      
      {/* Navegación */}
      <button 
        onClick={() => router.back()}
        className="flex items-center text-xs sm:text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors mb-4 sm:mb-6 group"
      >
        <ArrowLeft size={16} className="mr-1 group-hover:-translate-x-1 transition-transform" />
        Volver a la plantilla
      </button>

      {/* Cabecera del Perfil */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden mb-5 sm:mb-6 relative">
        {player.status === 'inactive' && (
          <div className="bg-orange-50 border-b border-orange-200 p-3 sm:p-4 text-center">
            <div className="flex items-center justify-center gap-2 text-orange-800 font-medium text-xs sm:text-sm">
              <AlertCircle size={18} className="shrink-0" />
              <span>Este jugador está en el Archivo Histórico. Sus datos son de solo lectura. Para editarlo, debes restaurarlo primero.</span>
            </div>
          </div>
        )}
        <div className="min-h-16 sm:h-20 bg-gradient-to-r from-blue-700 via-indigo-700 to-indigo-900 px-3 sm:px-8 py-2.5 sm:py-0 flex items-center justify-end relative overflow-hidden">
          <div className="absolute inset-0 bg-radial from-white/10 via-transparent to-transparent opacity-50 pointer-events-none" />
          <div className="flex items-center gap-2 sm:gap-3 text-white z-10 max-w-full">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-white/15 border border-white/20 backdrop-blur-xs flex items-center justify-center shadow-xs shrink-0">
              <Shield className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" />
            </div>
            <div className="text-right min-w-0">
              <div className="flex flex-wrap items-center justify-end gap-1 sm:gap-2">
                <span className="text-xs sm:text-sm font-black tracking-wide text-white drop-shadow-xs truncate max-w-[220px] sm:max-w-none">
                  {teamName || 'Sin Equipo Asignado'}
                </span>
                {teamCategory && !teamCategory.toLowerCase().includes('general') && teamCategory.toLowerCase() !== (teamName || '').toLowerCase() && (
                  <span className="px-2 py-0.5 rounded-full bg-white/20 border border-white/30 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-white shrink-0">
                    {teamCategory}
                  </span>
                )}
              </div>
              <span className="text-[10px] text-blue-100/80 font-medium block">
                Equipo actual
              </span>
            </div>
          </div>
        </div>
        <div className="px-3 sm:px-8 pb-4 sm:pb-6">
          <div className="relative flex flex-col sm:flex-row sm:justify-between items-start sm:items-center mb-3 sm:mb-4 gap-3 sm:gap-4">
            <div className="flex items-center gap-3 sm:gap-6 w-full">
              <div className="relative min-w-20 w-20 h-20 sm:min-w-28 sm:w-28 sm:h-28 md:min-w-32 md:w-32 md:h-32 bg-white rounded-2xl sm:rounded-3xl shadow-xl border-2 sm:border-4 border-white flex items-center justify-center overflow-hidden -mt-7 sm:-mt-12 group flex-shrink-0">
                <label className="w-full h-full cursor-pointer flex items-center justify-center" title="Toca para cambiar foto">
                  {effectiveAvatar ? (
                    <img
                      src={effectiveAvatar}
                      alt={player.first_name}
                      className="w-full h-full object-cover object-[center_25%]"
                    />
                  ) : (
                    <div className="w-full h-full bg-slate-100 flex items-center justify-center text-slate-300">
                      <UserIcon className="w-10 h-10 sm:w-16 sm:h-16" />
                    </div>
                  )}

                  <input
                    type="file"
                    className="hidden"
                    accept="image/*"
                    onChange={uploadPhoto}
                  />
                </label>

                {/* Botón papelera que SOLO aparece al hacer hover con el ratón en PC */}
                {player.avatar_url && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      deletePhoto();
                    }}
                    title="Eliminar foto"
                    className="absolute top-1.5 right-1.5 w-6 h-6 bg-slate-900/80 hover:bg-rose-600 text-white rounded-full flex items-center justify-center shadow-md cursor-pointer transition-all opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto active:scale-90 z-30"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
              <div className="flex-1 min-w-0 pt-1 pl-1 sm:pl-3">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-3">
                  <h1 className="text-base sm:text-2xl md:text-3xl font-black text-gray-900 tracking-tight break-words leading-tight" title={`${player.first_name} ${player.last_name}`}>
                    {getFirstNameAndFirstSurname(player.first_name, player.last_name)}
                  </h1>
                  {player.dorsal && (
                    <span className="bg-gray-900 text-white font-bold px-2 py-0.5 rounded text-xs sm:text-sm md:text-base shrink-0">
                      {player.dorsal}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mt-1 text-gray-600 font-medium text-xs sm:text-sm">
                  <span className="capitalize">{player.posicion_principal || player.posicion || 'Sin posición'}</span>
                  {edadJugador !== null && (
                    <span className="text-gray-400">• {edadJugador} años</span>
                  )}
                  <span className={`px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-bold ${
                    player.status === 'inactive' ? 'bg-gray-100 text-gray-700' :
                    player.status === 'Sancionado' ? 'bg-orange-100 text-orange-700' :
                    'bg-green-100 text-green-700'
                  }`}>
                    {player.status === 'active' || player.status === 'Activo' ? 'Activo' : player.status || 'Activo'}
                  </span>
                  {hasActiveInjury && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('medico')}
                      title="Ver lesiones del jugador"
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] sm:text-xs font-black uppercase bg-red-600 hover:bg-red-700 text-white shadow-xs animate-pulse cursor-pointer transition-all"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                      🔴 BAJA POR LESIÓN
                    </button>
                  )}
                </div>
                <div className="mt-2">
                  <PlayerHeaderBadges playerId={player.id} />
                </div>
              </div>
            </div>
            {!isEditing ? (
              <div className="flex flex-wrap items-center gap-2 mt-2 sm:mt-0">
                <button
                  type="button"
                  onClick={() => setShowPinModal(true)}
                  className="flex items-center justify-center w-full sm:w-auto gap-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3.5 py-2 rounded-lg font-bold transition-all shadow-xs text-xs sm:text-sm cursor-pointer"
                  title="Gestionar el PIN de acceso para tutores o segundo progenitor (padres separados)"
                >
                  <KeyRound size={16} className="text-indigo-600" />
                  <span>Gestionar PIN Familiar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowFfcvModal(true)}
                  className={`flex items-center justify-center w-full sm:w-auto gap-2 text-white px-3.5 py-2 rounded-lg font-bold transition-all shadow-sm text-xs sm:text-sm cursor-pointer ${
                    isLigaBrave
                      ? "bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800"
                      : "bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700"
                  }`}
                  title={isLigaBrave ? "Consultar ficha y estadísticas oficiales en la Liga Brave" : "Consultar datos federativos oficiales en tiempo real de la FFCV"}
                >
                  <ShieldCheck size={16} className={isLigaBrave ? "text-emerald-100" : "text-blue-100"} />
                  <span>{isLigaBrave ? "FICHA LIGA BRAVE" : "FICHA FFCV"}</span>
                </button>
                <button 
                  onClick={() => setIsEditing(true)}
                  disabled={player.status === 'inactive'}
                  className="flex items-center justify-center w-full sm:w-auto gap-2 bg-gray-100 hover:bg-gray-200 text-gray-700 px-4 py-2 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-xs sm:text-sm"
                  title={player.status === 'inactive' ? 'Jugador archivado (solo lectura)' : ''}
                >
                  <Edit3 size={16} /> Editar Perfil
                </button>
                {player.status !== 'inactive' && (
                  <button 
                    type="button"
                    onClick={() => setShowDeleteModal(true)}
                    className="flex items-center justify-center w-full sm:w-auto gap-2 bg-rose-50 hover:bg-rose-100 text-rose-700 px-3.5 py-2 rounded-lg font-medium transition-colors border border-rose-200/60 text-xs sm:text-sm active:scale-95"
                    title="Dar de baja o eliminar jugador"
                  >
                    <Trash2 size={16} /> Dar de baja
                  </button>
                )}
              </div>
            ) : (
              <div className="flex w-full sm:w-auto gap-2 mt-2 sm:mt-0">
                <button 
                  onClick={() => setIsEditing(false)}
                  className="flex-1 sm:flex-none px-4 py-2 text-gray-600 font-medium hover:bg-gray-100 rounded-lg transition-colors text-center text-xs sm:text-sm"
                >
                  Cancelar
                </button>
                <button 
                  onClick={handleSave}
                  disabled={saving}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium transition-colors text-xs sm:text-sm"
                >
                  <Save size={16} /> {saving ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Navegación por pestañas */}
      <div className="mb-6">
        {/* Selector en móvil con fondo blanco y línea/borde exterior azul */}
        <div className="md:hidden">
          <label htmlFor="tabs" className="sr-only">Seleccionar pestaña</label>
          <div className="relative">
            <select
              id="tabs"
              name="tabs"
              className="block w-full rounded-2xl border-2 border-blue-600 py-3.5 pl-4 pr-10 text-sm bg-white text-slate-900 font-bold shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer appearance-none"
              value={activeTab}
              onChange={(e) => setActiveTab(e.target.value as any)}
            >
              <option value="info" className="bg-white text-slate-900">📋 Info Personal</option>
              <option value="medico" className="bg-white text-slate-900">🩺 Físico & Lesiones</option>
              {isFormativeEligible() && (
                <option value="formativo" className="bg-white text-slate-900">🧠 Formativo & Aprendizaje</option>
              )}
              {!esEntrenador && <option value="stats" className="bg-white text-slate-900">📊 Estadísticas</option>}
              {!esEntrenador && <option value="asistencia" className="bg-white text-slate-900">📅 Asistencia</option>}
              {!esEntrenador && <option value="disciplina" className="bg-white text-slate-900">⚠️ Disciplina</option>}
              {!esEntrenador && <option value="utileria" className="bg-white text-slate-900">👕 Utillería</option>}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-4 text-blue-600">
              <ChevronRight size={18} className="rotate-90" />
            </div>
          </div>
        </div>

        {/* Botones en desktop (estilo unificado como los demás) */}
        <div className="hidden md:flex items-center overflow-x-auto no-scrollbar border-b border-gray-200 gap-6 pb-2">
          <button 
            onClick={() => setActiveTab('info')}
            className={`pb-2.5 text-sm font-bold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'info' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <FileText size={18} /> Info Personal
          </button>
          <button 
            onClick={() => setActiveTab('medico')}
            className={`pb-2.5 text-sm font-bold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'medico' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <HeartPulse size={18} /> Físico & Lesiones
          </button>

          {/* Pestaña Formativo (solo visible en categorías hasta infantil 2º año) */}
          {isFormativeEligible() && (
            <button 
              onClick={() => setActiveTab('formativo' as any)}
              className={`pb-2.5 text-sm font-bold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
                activeTab === 'formativo' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <BrainCircuit size={18} /> Formativo & Aprendizaje
            </button>
          )}

          {!esEntrenador && (
            <>
              <button 
                onClick={() => setActiveTab('stats')}
                className={`pb-2.5 text-sm font-bold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
                  activeTab === 'stats' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                <Activity size={18} /> Estadísticas
              </button>
              <button 
                onClick={() => setActiveTab('asistencia')}
                className={`pb-2.5 text-sm font-bold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
                  activeTab === 'asistencia' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                <Calendar size={18} /> Asistencia
              </button>
              <button 
                onClick={() => setActiveTab('disciplina')}
                className={`pb-2.5 text-sm font-bold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
                  activeTab === 'disciplina' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                <AlertTriangle size={18} /> Disciplina
              </button>
              <button 
                onClick={() => setActiveTab('utileria')}
                className={`pb-2.5 text-sm font-bold border-b-2 transition-colors whitespace-nowrap flex items-center gap-2 ${
                  activeTab === 'utileria' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                <FolderOpen size={18} /> Utilería
              </button>
            </>
          )}
        </div>
      </div>

      {/* Contenido de las pestañas */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-3.5 sm:p-6 md:p-8 overflow-hidden">
        
        {/* PESTAÑA: INFO PERSONAL */}
        {activeTab === 'info' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
            <div className="space-y-6">
              <h3 className="text-base sm:text-lg font-bold text-gray-900 border-b pb-2">Datos del Jugador</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Nombre</label>
                  {isEditing ? (
                    <input type="text" value={editData.first_name || ''} onChange={e => setEditData({...editData, first_name: e.target.value})} className="w-full border rounded p-2 bg-gray-50 text-sm text-slate-900" />
                  ) : <div className="text-gray-900 font-medium">{player.first_name}</div>}
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Apellidos</label>
                  {isEditing ? (
                    <input type="text" value={editData.last_name || ''} onChange={e => setEditData({...editData, last_name: e.target.value})} className="w-full border rounded p-2 bg-gray-50 text-sm text-slate-900" />
                  ) : <div className="text-gray-900 font-medium">{player.last_name || '-'}</div>}
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Apodo</label>
                  {isEditing ? (
                    <input type="text" value={editData.nickname || ''} onChange={e => setEditData({...editData, nickname: e.target.value})} className="w-full border rounded p-2 bg-gray-50 text-sm text-slate-900" />
                  ) : <div className="text-gray-900 font-medium">{player.nickname || '-'}</div>}
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">N° de licencia</label>
                  {isEditing ? (
                    <input type="text" value={editData.license_number || ''} onChange={e => setEditData({...editData, license_number: e.target.value})} className="w-full border rounded p-2 bg-gray-50 text-sm text-slate-900" />
                  ) : <div className="text-gray-900 font-medium">{player.license_number || '-'}</div>}
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Fecha Nacimiento</label>
                  {isEditing ? (
                    <input type="date" value={editData.birth_date || ''} onChange={e => setEditData({...editData, birth_date: e.target.value})} className="w-full border rounded p-2 bg-gray-50 text-sm text-slate-900" />
                  ) : <div className="text-gray-900 font-medium">{player.birth_date ? new Date(player.birth_date).toLocaleDateString('es-ES') : '-'}</div>}
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Año de llegada</label>
                  {isEditing ? (
                    <input type="number" value={editData.join_year || ''} onChange={e => setEditData({...editData, join_year: Number(e.target.value)})} className="w-full border rounded p-2 bg-gray-50 text-sm text-slate-900" />
                  ) : <div className="text-gray-900 font-medium">{player.join_year || '-'}</div>}
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Dorsal / Camiseta</label>
                  {isEditing ? (
                    <input type="number" value={editData.dorsal || ''} onChange={e => setEditData({...editData, dorsal: Number(e.target.value)})} className="w-full border rounded p-2 bg-gray-50 text-sm text-slate-900" />
                  ) : <div className="text-gray-900 font-medium">{player.dorsal || '-'}</div>}
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Posición Principal</label>
                  {isEditing ? (
                    <input type="text" value={editData.posicion_principal || ''} onChange={e => setEditData({...editData, posicion_principal: e.target.value})} className="w-full border rounded p-2 bg-gray-50 text-sm text-slate-900" />
                  ) : <div className="text-gray-900 font-medium">{player.posicion_principal || '-'}</div>}
                </div>
                <div className="col-span-1 sm:col-span-2">
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Clubes Anteriores</label>
                  {isEditing ? (
                    <input type="text" value={editData.clubes_anteriores || ''} onChange={e => setEditData({...editData, clubes_anteriores: e.target.value})} className="w-full border rounded p-2 bg-gray-50 text-sm text-slate-900" />
                  ) : <div className="text-gray-900 font-medium">{player.clubes_anteriores || '-'}</div>}
                </div>
              </div>
            </div>

            <div className="space-y-6">
              <details className="group">
                <summary className="text-lg font-bold text-gray-900 border-b pb-2 cursor-pointer list-none flex items-center justify-between hover:text-blue-600 transition-colors">
                  Información de Contacto
                  <span className="text-gray-400 group-open:rotate-180 transition-transform">▼</span>
                </summary>
                <div className="mt-4">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Teléfono</label>
                  {isEditing ? (
                    <input type="text" value={editData.phone || ''} onChange={e => setEditData({...editData, phone: e.target.value})} className="w-full border rounded p-2 bg-gray-50 text-sm text-slate-900" />
                  ) : <div className="text-gray-900 font-medium">{player.phone || 'No especificado'}</div>}
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Correo Electrónico</label>
                  {isEditing ? (
                    <input type="email" value={editData.email || ''} onChange={e => setEditData({...editData, email: e.target.value})} className="w-full border rounded p-2 bg-gray-50 text-sm text-slate-900" />
                  ) : <div className="text-gray-900 font-medium">{player.email || 'No especificado'}</div>}
                </div>
                {!esEntrenador && (
                  <div className="bg-blue-50 p-5 rounded-xl border border-blue-100 mt-6 space-y-6">
                    <h4 className="font-bold text-blue-900 border-b border-blue-200 pb-2">Información de Padres / Tutores</h4>
                    
                    {/* PADRE 1 */}
                    <div>
                      <h5 className="text-sm font-bold text-blue-800 mb-3">Padre/Tutor 1</h5>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-blue-700 uppercase mb-1">Nombre</label>
                          {isEditing ? <input type="text" value={editData.parent1_name || ''} onChange={e => setEditData({...editData, parent1_name: e.target.value})} className="w-full border rounded p-2 text-sm text-slate-900" /> : <div className="text-gray-900 font-medium">{player.parent1_name || '-'}</div>}
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-blue-700 uppercase mb-1">Apellidos</label>
                          {isEditing ? <input type="text" value={editData.parent1_last_name || ''} onChange={e => setEditData({...editData, parent1_last_name: e.target.value})} className="w-full border rounded p-2 text-sm text-slate-900" /> : <div className="text-gray-900 font-medium">{player.parent1_last_name || '-'}</div>}
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-blue-700 uppercase mb-1">Teléfono</label>
                          {isEditing ? <input type="text" value={editData.parent1_phone || ''} onChange={e => setEditData({...editData, parent1_phone: e.target.value})} className="w-full border rounded p-2 text-sm text-slate-900" /> : <div className="text-gray-900 font-medium">{player.parent1_phone || '-'}</div>}
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-blue-700 uppercase mb-1">Email</label>
                          {isEditing ? <input type="email" value={editData.parent1_email || ''} onChange={e => setEditData({...editData, parent1_email: e.target.value})} className="w-full border rounded p-2 text-sm text-slate-900" /> : <div className="text-gray-900 font-medium">{player.parent1_email || '-'}</div>}
                        </div>
                      </div>
                    </div>

                    {/* PADRE 2 */}
                    <div className="pt-4 border-t border-blue-200">
                      <h5 className="text-sm font-bold text-blue-800 mb-3">Padre/Tutor 2</h5>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-blue-700 uppercase mb-1">Nombre</label>
                          {isEditing ? <input type="text" value={editData.parent2_name || ''} onChange={e => setEditData({...editData, parent2_name: e.target.value})} className="w-full border rounded p-2 text-sm text-slate-900" /> : <div className="text-gray-900 font-medium">{player.parent2_name || '-'}</div>}
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-blue-700 uppercase mb-1">Apellidos</label>
                          {isEditing ? <input type="text" value={editData.parent2_last_name || ''} onChange={e => setEditData({...editData, parent2_last_name: e.target.value})} className="w-full border rounded p-2 text-sm text-slate-900" /> : <div className="text-gray-900 font-medium">{player.parent2_last_name || '-'}</div>}
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-blue-700 uppercase mb-1">Teléfono</label>
                          {isEditing ? <input type="text" value={editData.parent2_phone || ''} onChange={e => setEditData({...editData, parent2_phone: e.target.value})} className="w-full border rounded p-2 text-sm text-slate-900" /> : <div className="text-gray-900 font-medium">{player.parent2_phone || '-'}</div>}
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-blue-700 uppercase mb-1">Email</label>
                          {isEditing ? <input type="email" value={editData.parent2_email || ''} onChange={e => setEditData({...editData, parent2_email: e.target.value})} className="w-full border rounded p-2 text-sm text-slate-900" /> : <div className="text-gray-900 font-medium">{player.parent2_email || '-'}</div>}
                        </div>
                      </div>
                    </div>

                    {/* Nota antigua (Tutor Legal / Contacto genérico) - Solo si tiene datos históricos o está editando de forma rápida */}
                    {(player.parent_contact && !player.parent1_name && !player.parent2_name) && (
                      <div className="pt-4 border-t border-blue-200">
                        <label className="block text-xs font-bold text-blue-800 uppercase tracking-wider mb-1">Notas / Tutor Legal Genérico (Histórico)</label>
                        {isEditing ? (
                          <textarea value={editData.parent_contact || ''} onChange={e => setEditData({...editData, parent_contact: e.target.value})} className="w-full border-blue-200 rounded p-2 bg-white text-sm min-h-[80px] outline-none focus:ring-2 focus:ring-blue-500 text-slate-900" />
                        ) : <div className="text-blue-900 font-medium whitespace-pre-wrap">{player.parent_contact}</div>}
                      </div>
                    )}
                  </div>
                )}
              </div>
                </div>
              </details>
            </div>

            {/* COMPONENTE DE EDICIÓN DE HISTORIAL DE EQUIPOS */}
            <div className="md:col-span-2 border-t pt-8 mt-4">
              <HistoricalTeamsEditor playerId={player.id} clubId={player.club_id} />
            </div>

            {/* ── FASE 5: Bloque Datos Médicos (resumen) ── */}
            <div className="md:col-span-2 border-t pt-6 mt-4">
              <details className="group">
                <summary className="text-lg font-bold text-gray-900 border-b pb-2 flex items-center justify-between cursor-pointer list-none hover:text-blue-600 transition-colors">
                  <div className="flex items-center gap-2">
                    <HeartPulse size={18} className="text-red-500" />
                    Datos Médicos
                  </div>
                  <span className="text-gray-400 group-open:rotate-180 transition-transform">▼</span>
                </summary>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 mt-4">
                {[
                  { label: 'SIP / Tarjeta Sanitaria', value: (player as any).sip },
                  { label: 'Alergias', value: (player as any).allergies, highlight: true },
                  { label: 'Enfermedades Crónicas', value: (player as any).enfermedades, highlight: true },
                  { label: 'Medicación Habitual', value: (player as any).medicacion },
                  { label: 'Lesiones Previas', value: (player as any).lesiones },
                  { label: 'Operaciones', value: (player as any).operaciones },
                  { label: 'Info Médica Relevante', value: (player as any).medical_info },
                  { label: 'Observaciones Médicas', value: (player as any).observaciones_medicas },
                ].map(({ label, value, highlight }) => (
                  <div key={label} className={`p-3 rounded-lg border ${highlight && value ? 'bg-red-50 border-red-200' : 'bg-gray-50 border-gray-100'}`}>
                    <span className={`block text-xs font-bold uppercase tracking-wider mb-1 ${highlight && value ? 'text-red-600' : 'text-gray-500'}`}>{label}</span>
                    <span className={`text-sm font-medium ${value ? 'text-gray-900' : 'text-gray-400 italic'}`}>{value || 'No indicado'}</span>
                  </div>
                ))}
              </div>
              </details>
            </div>

            {/* ── FASE 5: Bloque Consentimientos y Legal ── */}
            <div className="md:col-span-2 border-t pt-6 mt-4">
              <details className="group">
                <summary className="text-lg font-bold text-gray-900 border-b pb-2 flex items-center justify-between cursor-pointer list-none hover:text-blue-600 transition-colors">
                  <div className="flex items-center gap-2">
                    <CheckCircle size={18} className="text-emerald-500" />
                    Consentimientos y Legal (RGPD)
                  </div>
                  <span className="text-gray-400 group-open:rotate-180 transition-transform">▼</span>
                </summary>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                {[
                  { label: 'Política de Privacidad (RGPD)', field: 'consent_rgpd_at' },
                  { label: 'Declaración de Tutela', field: 'consent_tutela_at' },
                  { label: 'Tratamiento Médico Especial', field: 'consent_medical_at' },
                  { label: 'Derechos de Imagen', field: 'consent_image_at' },
                ].map(({ label, field }) => {
                  const timestamp = (player as any)[field];
                  return (
                    <div key={field} className={`flex items-start gap-3 p-3 rounded-lg border ${timestamp ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
                      <div className={`mt-0.5 shrink-0 ${timestamp ? 'text-emerald-600' : 'text-red-500'}`}>
                        {timestamp ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
                      </div>
                      <div>
                        <p className={`text-sm font-semibold ${timestamp ? 'text-emerald-900' : 'text-red-800'}`}>{label}</p>
                        {timestamp ? (
                          <p className="text-xs text-emerald-700 mt-0.5">
                            Aceptado: {new Date(timestamp).toLocaleString('es-ES')}
                          </p>
                        ) : (
                          <p className="text-xs text-red-600 mt-0.5">No aceptado</p>
                        )}
                      </div>
                    </div>
                  );
                })}
                {(player as any).consent_ip && (
                  <div className="sm:col-span-2 flex items-center gap-2 p-3 bg-gray-50 border border-gray-200 rounded-lg text-xs text-gray-500">
                    <span className="font-bold text-gray-600">IP de firma:</span>
                    <code className="font-mono">{(player as any).consent_ip}</code>
                    <span className="text-gray-400">·</span>
                    <span className="truncate">{(player as any).consent_user_agent}</span>
                  </div>
                )}
              </div>
              </details>
            </div>

            {/* ── FASE 5: Bloque de Facturación y Datos SEPA ── */}
            <div className="md:col-span-2 border-t pt-6 mt-4">
              <details className="group" open>
                <summary className="text-lg font-bold text-gray-900 border-b pb-2 flex items-center justify-between cursor-pointer list-none hover:text-blue-600 transition-colors">
                  <div className="flex items-center gap-2">
                    <FileText size={18} className="text-blue-500" />
                    {isSeniorPlayer ? 'Inscripción y Documentación' : 'Facturación y Datos Bancarios SEPA'}
                  </div>
                  <span className="text-gray-400 group-open:rotate-180 transition-transform">▼</span>
                </summary>

                {/* Sub-bloque SEPA (no aplica a Senior: no pagan cuotas) */}
                {!isSeniorPlayer && (
                <div className="mt-4 p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Datos de Mandato Bancario SEPA
                    </span>
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 font-semibold w-fit">
                      {(player as any).is_senior ? 'Pagador: Propio Jugador (Senior)' : `Pagador: Tutor (${(player as any).parent1_name || 'parent1_*'})`}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="p-3 bg-white border border-slate-200 rounded-lg">
                      <span className="block text-xs font-semibold text-slate-500 mb-1">IBAN</span>
                      {isEditing ? (
                        <input
                          type="text"
                          value={editData.iban || ''}
                          onChange={e => setEditData({ ...editData, iban: e.target.value })}
                          placeholder="ES00 0000 0000 0000 0000 0000"
                          className="w-full border rounded p-1.5 text-xs font-mono uppercase bg-white text-slate-900 focus:ring-1 focus:ring-blue-500 outline-none"
                        />
                      ) : (
                        <span className="text-xs font-bold font-mono text-slate-900">
                          {player.iban ? `${player.iban.slice(0, 4)} **** **** **** **${player.iban.slice(-4)}` : '—'}
                        </span>
                      )}
                    </div>

                    <div className="p-3 bg-white border border-slate-200 rounded-lg">
                      <span className="block text-xs font-semibold text-slate-500 mb-1">Referencia Mandato SEPA</span>
                      {isEditing ? (
                        <input
                          type="text"
                          value={editData.sepa_mandate_id || ''}
                          onChange={e => setEditData({ ...editData, sepa_mandate_id: e.target.value })}
                          placeholder="MANDATO-..."
                          className="w-full border rounded p-1.5 text-xs font-mono bg-white text-slate-900 focus:ring-1 focus:ring-blue-500 outline-none"
                        />
                      ) : (
                        <span className="text-xs font-bold font-mono text-slate-900">
                          {player.sepa_mandate_id || '—'}
                        </span>
                      )}
                    </div>

                    <div className="p-3 bg-white border border-slate-200 rounded-lg">
                      <span className="block text-xs font-semibold text-slate-500 mb-1">Fecha Mandato SEPA</span>
                      {isEditing ? (
                        <input
                          type="date"
                          value={editData.sepa_mandate_date || ''}
                          onChange={e => setEditData({ ...editData, sepa_mandate_date: e.target.value })}
                          className="w-full border rounded p-1.5 text-xs bg-white text-slate-900 focus:ring-1 focus:ring-blue-500 outline-none"
                        />
                      ) : (
                        <span className="text-xs font-bold text-slate-900">
                          {player.sepa_mandate_date ? new Date(player.sepa_mandate_date).toLocaleDateString('es-ES') : '—'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                )}

              <div className={`grid grid-cols-1 ${isSeniorPlayer ? '' : 'sm:grid-cols-3'} gap-4 mt-4`}>
                {!isSeniorPlayer && (
                <>
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl">
                  <span className="block text-xs font-bold text-blue-600 uppercase tracking-wider mb-2">Método de Pago</span>
                  <span className="text-lg font-bold text-blue-900">{(player as any).payment_method || '—'}</span>
                </div>
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl">
                  <span className="block text-xs font-bold text-blue-600 uppercase tracking-wider mb-2">Plan de Pago</span>
                  <span className="text-lg font-bold text-blue-900">
                    {(player as any).payment_plan === 'Fraccionado' ? '2 cuotas de 125€' : (player as any).payment_plan === 'Total' ? 'Pago total de 250€' : (player as any).payment_plan || '—'}
                  </span>
                </div>
                </>
                )}
                <div className="p-4 bg-gray-50 border border-gray-200 rounded-xl">
                  <span className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Estado Inscripción</span>
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-sm font-bold ${
                    (player as any).registration_status === 'formalized' ? 'bg-emerald-100 text-emerald-800' :
                    (player as any).registration_status === 'pending_revision' ? 'bg-amber-100 text-amber-800' :
                    (player as any).registration_status === 'pending_payment' ? 'bg-blue-100 text-blue-800' :
                    'bg-gray-100 text-gray-700'
                  }`}>
                    {(player as any).registration_status === 'formalized' ? '✅ Formalizado' :
                     (player as any).registration_status === 'pending_revision' ? '⏳ Pendiente revisión' :
                     (player as any).registration_status === 'pending_payment' ? '💳 Pendiente de pago' :
                     (player as any).registration_status || 'Sin estado'}
                  </span>
                  
                  {(player as any).registration_status === 'pending_revision' && (
                    <button
                      onClick={async () => {
                        try {
                          const { validatePlayerRegistrationAction } = await import('@/app/actions/secretaria-actions');
                          const res = await validatePlayerRegistrationAction(playerId);
                          if (res.success) {
                            toast.success("Inscripción validada. Cuotas generadas en Tesorería.");
                            fetchPlayer();
                          } else {
                            toast.error("Error al validar: " + res.error);
                          }
                        } catch (err) {
                          toast.error("Error de conexión");
                        }
                      }}
                      className="mt-3 w-full bg-blue-600 text-white font-bold py-2 rounded-lg hover:bg-blue-700 transition-colors shadow-sm flex items-center justify-center gap-2"
                    >
                      <CheckCircle size={16} />
                      Validar Inscripción
                    </button>
                  )}
                </div>
              </div>

              {/* Documentos Subidos */}
              {playerDocs.length > 0 && (
                <div className="mt-6">
                  <h4 className="text-sm font-bold text-gray-700 mb-3 uppercase tracking-wider">Documentos Aportados</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {playerDocs.map((doc, i) => (
                      <div key={i} className="flex items-center gap-3 p-3 bg-white border border-gray-200 rounded-xl">
                        <FileText size={18} className="text-blue-500 flex-shrink-0" />
                        <span className="text-sm font-medium text-gray-800">{doc.document_type.toUpperCase()}</span>
                        <CheckCircle size={16} className="text-emerald-500 ml-auto flex-shrink-0" />
                      </div>
                    ))}
                  </div>
                </div>
              )}
              </details>
            </div>
          </div>
        )}

        {/* PESTAÑA: FÍSICO & MÉDICO */}
        {activeTab === 'medico' && (
          <div className="space-y-8">
            {/* SECCIÓN M1: MÓDULO PROFESIONAL DE LESIONES DEPORTIVAS Y AVATAR */}
            <div id="seccion-lesiones" className="bg-white border border-gray-200 rounded-3xl p-4 sm:p-6 shadow-xs">
              <PlayerInjuriesSection 
                playerId={player.id} 
                playerName={`${player.first_name} ${player.last_name}`}
                playerNumber={player.dorsal || undefined}
                playerPosition={player.posicion || undefined}
                playerStatus={player.status === "active" ? "Disponible" : player.status}
                playerAvatarUrl={effectiveAvatar || undefined}
                isOpenDirectly={openInjuryModal}
                onCloseDirect={() => setOpenInjuryModal(false)}
                onInjuriesChange={(hasActive) => setHasActiveInjury(hasActive)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
              <div className="md:col-span-1 space-y-6">
                <h3 className="text-base sm:text-lg font-bold text-gray-900 border-b pb-2">Antropometría</h3>
              <div className="flex flex-col gap-3.5 bg-gray-50 p-3 sm:p-4 rounded-xl border border-gray-100">
                <div className="flex items-center gap-3 sm:gap-4">
                  <div className="flex-1">
                    <span className="block text-xs font-bold text-gray-500 uppercase">Altura (m)</span>
                    {isEditing ? (
                      <input type="number" step="0.01" value={editData.altura || ''} onChange={e => setEditData({...editData, altura: Number(e.target.value)})} className="w-full border rounded p-1 text-base sm:text-lg font-bold bg-white w-24 text-slate-900" />
                    ) : <span className="text-xl sm:text-2xl font-bold text-gray-900">{player.altura ? `${player.altura}m` : '-'}</span>}
                  </div>
                  <div className="w-px h-10 sm:h-12 bg-gray-200"></div>
                  <div className="flex-1 pl-2">
                    <span className="block text-xs font-bold text-gray-500 uppercase">Peso (kg)</span>
                    {isEditing ? (
                      <input type="number" step="0.1" value={editData.peso || ''} onChange={e => setEditData({...editData, peso: Number(e.target.value)})} className="w-full border rounded p-1 text-base sm:text-lg font-bold bg-white w-24 text-slate-900" />
                    ) : <span className="text-xl sm:text-2xl font-bold text-gray-900">{player.peso ? `${player.peso}kg` : '-'}</span>}
                  </div>
                </div>
                
                {/* IMC Calculado automáticamente */}
                {(!isEditing && player.altura && player.peso && player.altura > 0) && (
                  <div className="pt-3 border-t border-gray-200">
                    <span className="block text-xs font-bold text-gray-500 uppercase mb-1">IMC (Índice de Masa Corporal)</span>
                    <div className="flex items-center gap-2.5">
                      <span className="text-lg sm:text-xl font-bold text-gray-900">
                        {(() => {
                          const alt = player.altura > 3 ? player.altura / 100 : player.altura;
                          return (player.peso / (alt * alt)).toFixed(1);
                        })()}
                      </span>
                      {(() => {
                        const alt = player.altura > 3 ? player.altura / 100 : player.altura;
                        const imc = player.peso / (alt * alt);
                        if (imc < 18.5) return <span className="px-2 py-0.5 rounded text-xs font-bold bg-yellow-100 text-yellow-800">Infrapeso</span>;
                        if (imc < 25) return <span className="px-2 py-0.5 rounded text-xs font-bold bg-green-100 text-green-800">Normal</span>;
                        if (imc < 30) return <span className="px-2 py-0.5 rounded text-xs font-bold bg-orange-100 text-orange-800">Sobrepeso</span>;
                        return <span className="px-2 py-0.5 rounded text-xs font-bold bg-red-100 text-red-800">Obesidad</span>;
                      })()}
                    </div>
                  </div>
                )}
              </div>
              
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Estado Actual</label>
                {isEditing ? (
                  <select value={editData.status || ''} onChange={e => setEditData({...editData, status: e.target.value})} className="w-full border rounded p-2 bg-gray-50 text-slate-900 text-xs sm:text-sm">
                    <option value="Activo">Activo</option>
                    <option value="Lesionado">Lesionado</option>
                    <option value="Sancionado">Sancionado</option>
                  </select>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold ${
                      player.status === 'Lesionado' ? 'bg-red-50 text-red-700 border border-red-200' :
                      player.status === 'Sancionado' ? 'bg-orange-50 text-orange-700 border border-orange-200' :
                      'bg-green-50 text-green-700 border border-green-200'
                    }`}>
                      <CheckCircle size={16} /> {player.status || 'Activo'}
                    </span>
                    {hasActiveInjury ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-black uppercase bg-red-600 text-white shadow-xs animate-pulse">
                        <span className="w-1.5 h-1.5 rounded-full bg-white" />
                        🔴 BAJA POR LESIÓN
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold uppercase bg-emerald-100 text-emerald-800 border border-emerald-200">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                        🟢 SIN LESIONES ACTIVAS
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="md:col-span-2 space-y-6">
              <h3 className="text-base sm:text-lg font-bold text-gray-900 border-b pb-2 flex items-center gap-2">
                <FileText size={18} className="text-gray-400" />
                Historial y Notas Médicas
              </h3>
              {isEditing ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">SIP</label>
                      <input className="w-full border border-gray-300 rounded p-2 text-sm text-slate-900" value={editData.sip || ''} onChange={e => setEditData({...editData, sip: e.target.value})} />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Talla de Pie</label>
                      <input className="w-full border border-gray-300 rounded p-2 text-sm text-slate-900" value={editData.talla_pie || ''} onChange={e => setEditData({...editData, talla_pie: e.target.value})} />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Alergias</label>
                      <input className="w-full border border-gray-300 rounded p-2 text-sm text-slate-900" value={editData.allergies || ''} onChange={e => setEditData({...editData, allergies: e.target.value})} />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Enfermedades</label>
                      <input className="w-full border border-gray-300 rounded p-2 text-sm text-slate-900" value={editData.enfermedades || ''} onChange={e => setEditData({...editData, enfermedades: e.target.value})} />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Medicación</label>
                      <input className="w-full border border-gray-300 rounded p-2 text-sm text-slate-900" value={editData.medicacion || ''} onChange={e => setEditData({...editData, medicacion: e.target.value})} />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Lesiones</label>
                      <input className="w-full border border-gray-300 rounded p-2 text-sm text-slate-900" value={editData.lesiones || ''} onChange={e => setEditData({...editData, lesiones: e.target.value})} />
                    </div>
                    <div className="col-span-1 sm:col-span-2">
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Operaciones</label>
                      <input className="w-full border border-gray-300 rounded p-2 text-sm text-slate-900" value={editData.operaciones || ''} onChange={e => setEditData({...editData, operaciones: e.target.value})} />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Notas Médicas / Observaciones</label>
                    <textarea 
                      value={editData.medical_notes || ''} 
                      onChange={e => setEditData({...editData, medical_notes: e.target.value})} 
                      className="w-full border border-gray-300 rounded-lg p-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none resize-none text-slate-900"
                      rows={4}
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4 bg-white border border-gray-100 rounded-xl p-3.5 sm:p-4 shadow-sm">
                    <div>
                      <span className="block text-xs text-gray-500 mb-1">SIP</span>
                      <span className="font-medium text-gray-900">{player.sip || '-'}</span>
                    </div>
                    <div>
                      <span className="block text-xs text-gray-500 mb-1">Talla de Pie</span>
                      <span className="font-medium text-gray-900">{player.talla_pie || '-'}</span>
                    </div>
                    <div>
                      <span className="block text-xs text-gray-500 mb-1 text-red-500 font-semibold">Alergias</span>
                      <span className="font-medium text-gray-900">{player.allergies || 'Ninguna'}</span>
                    </div>
                    <div>
                      <span className="block text-xs text-gray-500 mb-1 text-red-500 font-semibold">Enfermedades</span>
                      <span className="font-medium text-gray-900">{player.enfermedades || 'Ninguna'}</span>
                    </div>
                    <div>
                      <span className="block text-xs text-gray-500 mb-1">Medicación</span>
                      <span className="font-medium text-gray-900">{player.medicacion || 'Ninguna'}</span>
                    </div>
                    <div className="col-span-1 sm:col-span-2">
                      <span className="block text-xs text-gray-500 mb-1">Lesiones / Operaciones</span>
                      <span className="font-medium text-gray-900">
                        {player.lesiones || player.operaciones ? `${player.lesiones || ''} ${player.operaciones ? `(${player.operaciones})` : ''}` : 'Ninguna'}
                      </span>
                    </div>
                  </div>
                  {player.medical_notes ? (
                    <div className="bg-yellow-50/50 border border-yellow-200 rounded-xl p-3 sm:p-4">
                      <p className="text-gray-800 whitespace-pre-wrap text-xs sm:text-sm leading-relaxed">{player.medical_notes}</p>
                    </div>
                  ) : (
                    <p className="text-gray-400 italic text-xs sm:text-sm">Sin notas médicas adicionales.</p>
                  )}
                </div>
              )}

              {/* TABLA HISTORIAL DE PROGRESIÓN (IMC / Peso) */}
              <h3 className="text-base sm:text-lg font-bold text-gray-900 border-b pb-2 mt-8 flex items-center gap-2">
                <TrendingUp size={18} className="text-blue-500" />
                Historial de Progresión (Peso / IMC)
              </h3>
              <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                {measurementsHistory.length === 0 ? (
                  <div className="p-6 sm:p-8 text-center text-gray-400 text-xs sm:text-sm">
                    No hay mediciones históricas. Modifica el peso o la altura para crear el primer registro.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm min-w-[320px]">
                    <thead className="bg-gray-50 border-b border-gray-100 text-gray-500 font-bold uppercase text-xs">
                      <tr>
                        <th className="px-4 py-3">Fecha</th>
                        <th className="px-4 py-3 text-center">Peso</th>
                        <th className="px-4 py-3 text-center">Altura</th>
                        <th className="px-4 py-3 text-center">IMC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {measurementsHistory.map((m, idx) => (
                        <tr key={m.id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 font-medium text-gray-900">{new Date(m.date).toLocaleDateString('es-ES')}</td>
                          <td className="px-4 py-3 text-center text-gray-700">{m.weight ? `${m.weight} kg` : '-'}</td>
                          <td className="px-4 py-3 text-center text-gray-700">{m.height ? `${m.height} m` : '-'}</td>
                          <td className="px-4 py-3 text-center font-bold text-blue-700">{m.bmi ? m.bmi : '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        )}

        {/* PESTAÑA: ESTADÍSTICAS */}
        {activeTab === 'stats' && (
          <div className="space-y-8">
            {/* Toggle Switch */}
            <div className="flex flex-row bg-gray-100 p-1 rounded-full border border-gray-200 shadow-inner w-full sm:w-fit mx-auto mb-6 gap-1">
              <button
                onClick={() => setStatsViewMode('entrenamientos')}
                className={`flex-1 sm:flex-none flex justify-center items-center gap-1 sm:gap-2 px-2 sm:px-6 py-2 rounded-full text-xs sm:text-sm font-bold transition-all ${
                  statsViewMode === 'entrenamientos' 
                    ? 'bg-white text-emerald-700 shadow-sm border border-gray-200/50' 
                    : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                <TrendingUp size={14} className="hidden sm:block" /> Entrenamientos
              </button>
              <button
                onClick={() => setStatsViewMode('partidos')}
                className={`flex-1 sm:flex-none flex justify-center items-center gap-1 sm:gap-2 px-2 sm:px-6 py-2 rounded-full text-xs sm:text-sm font-bold transition-all ${
                  statsViewMode === 'partidos' 
                    ? 'bg-white text-indigo-700 shadow-sm border border-gray-200/50' 
                    : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                <Activity size={14} className="hidden sm:block" /> Partidos
              </button>
            </div>

            {/* VISTA ENTRENAMIENTOS */}
            {statsViewMode === 'entrenamientos' && (
              <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
                {/* ACWR FATIGA SECTION */}
                <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden mt-8">
                  <div className="p-5 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
                    <TrendingUp className="text-emerald-500" />
                    <h3 className="text-lg font-bold text-slate-900">Estado Físico y Fatiga (ACWR)</h3>
                  </div>
                  <div className="p-6">
                    {!acwrData ? (
                      <div className="text-center text-slate-500 py-8">
                        Aún no hay suficientes datos de RPE y Minutos para este jugador para calcular el ratio ACWR.
                      </div>
                    ) : (
                      <div className="flex flex-col md:flex-row items-center justify-between gap-8">
                        <div className="flex-1 w-full space-y-4">
                          <div className="flex justify-between items-center bg-blue-50/50 p-4 rounded-xl border border-blue-100">
                            <span className="text-sm font-bold text-slate-600 uppercase">Carga Aguda (7 días)</span>
                            <span className="text-2xl font-black text-slate-900">{Math.round(acwrData.acute)}</span>
                          </div>
                          <div className="flex justify-between items-center bg-slate-50 p-4 rounded-xl border border-slate-200">
                            <span className="text-sm font-bold text-slate-600 uppercase">Carga Crónica (28 días)</span>
                            <span className="text-2xl font-black text-slate-900">{Math.round(acwrData.chronic)}</span>
                          </div>
                          <div className="flex justify-between items-center bg-emerald-50/50 p-4 rounded-xl border border-emerald-100">
                            <span className="text-sm font-bold text-slate-600 uppercase">Minutos Entreno (Equipo)</span>
                            <div className="text-right">
                              <span className="text-2xl font-black text-slate-900">{trainingMinutesSummary.contextTeamMinutes}&apos;</span>
                              {trainingMinutesSummary.totalClubMinutes > trainingMinutesSummary.contextTeamMinutes && (
                                <span className="block text-xs font-bold text-emerald-700">
                                  Total Club: {trainingMinutesSummary.totalClubMinutes}&apos;
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        
                        <div className="flex-1 w-full flex flex-col items-center justify-center border-l-0 md:border-l border-slate-200 py-4">
                          <span className="text-sm font-bold text-slate-500 uppercase tracking-widest mb-2">Ratio de Lesión</span>
                          <span className="text-6xl font-black text-slate-900 mb-4">{acwrData.acwr.toFixed(2)}</span>
                          <span className={`px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-widest ${
                            acwrData.acwr >= 0.8 && acwrData.acwr <= 1.3 ? 'bg-green-100 text-green-700' :
                            acwrData.acwr > 1.3 && acwrData.acwr <= 1.5 ? 'bg-yellow-100 text-yellow-700' :
                            acwrData.acwr > 1.5 ? 'bg-red-100 text-red-700' :
                            'bg-slate-100 text-slate-700'
                          }`}>
                            {acwrData.acwr >= 0.8 && acwrData.acwr <= 1.3 ? 'Zona Óptima' :
                             acwrData.acwr > 1.3 && acwrData.acwr <= 1.5 ? 'Peligro (Precaución)' :
                             acwrData.acwr > 1.5 ? 'Riesgo Alto de Lesión' :
                             'Infradesarrollado'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

            {/* HISTORIAL ENTRENAMIENTOS */}
            <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden mt-8">
              <div className="p-5 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
                <Calendar className="text-emerald-500" />
                <h3 className="text-lg font-bold text-slate-900">Historial de Sesiones</h3>
              </div>
              <div className="p-0 overflow-x-auto">
                {trainingHistory.length === 0 ? (
                  <div className="text-center text-slate-500 py-8">No hay entrenamientos registrados.</div>
                ) : (
                  <>
                    {/* Vista Desktop (Tabla) */}
                    <div className="hidden md:block">
                      <table className="w-full min-w-max text-left text-sm text-slate-600 whitespace-nowrap">
                        <thead className="bg-slate-50 border-b border-slate-100 text-xs uppercase font-bold text-slate-500">
                          <tr>
                            <th className="px-6 py-3">Fecha</th>
                            <th className="px-6 py-3">Sesión</th>
                            <th className="px-6 py-3 text-center">Asistencia</th>
                            <th className="px-6 py-3 text-center">Minutos</th>
                            <th className="px-6 py-3 text-center">RPE</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(showAllTrainings ? trainingHistory : trainingHistory.slice(0, 10)).map((t, idx) => (
                            <tr key={t.id ? `${t.id}-${idx}` : idx} className="hover:bg-slate-50 transition-colors">
                              <td className="px-6 py-4 font-medium text-slate-900">{new Date(t.date).toLocaleDateString('es-ES')}</td>
                              <td className="px-6 py-4">{t.title}</td>
                              <td className="px-6 py-4 text-center">
                                {t.attendance === 'Presente' ? <span className="px-2 py-1 bg-green-100 text-green-700 rounded-full text-xs font-bold">Presente</span> : 
                                 t.attendance === 'Ausente' ? <span className="px-2 py-1 bg-red-100 text-red-700 rounded-full text-xs font-bold">Ausente</span> : 
                                 <span className="px-2 py-1 bg-slate-100 text-slate-500 rounded-full text-xs font-bold">-</span>}
                              </td>
                              <td className="px-6 py-4 text-center font-bold">{t.minutes ?? '-'}</td>
                              <td className="px-6 py-4 text-center font-bold text-emerald-600">{t.rpe ?? '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Vista Móvil (Tarjetas) */}
                    <div className="block md:hidden divide-y divide-slate-100">
                      {(showAllTrainings ? trainingHistory : trainingHistory.slice(0, 10)).map((t, idx) => (
                        <div key={t.id ? `m-${t.id}-${idx}` : idx} className="p-4 hover:bg-slate-50 transition-colors">
                          <div className="flex justify-between items-start mb-2">
                            <div>
                              <div className="font-bold text-slate-900">{t.title}</div>
                              <div className="text-xs text-slate-500">{new Date(t.date).toLocaleDateString('es-ES')}</div>
                            </div>
                            <div>
                              {t.attendance === 'Presente' ? <span className="px-2 py-1 bg-green-100 text-green-700 rounded-full text-xs font-bold">Presente</span> : 
                               t.attendance === 'Ausente' ? <span className="px-2 py-1 bg-red-100 text-red-700 rounded-full text-xs font-bold">Ausente</span> : 
                               <span className="px-2 py-1 bg-slate-100 text-slate-500 rounded-full text-xs font-bold">-</span>}
                            </div>
                          </div>
                          <div className="flex gap-4 mt-3">
                            <div className="bg-slate-50 p-2 rounded flex-1 text-center border border-slate-100">
                              <div className="text-[10px] font-bold text-slate-400 uppercase">Minutos</div>
                              <div className="font-bold text-slate-700">{t.minutes ?? '-'}</div>
                            </div>
                            <div className="bg-emerald-50 p-2 rounded flex-1 text-center border border-emerald-100">
                              <div className="text-[10px] font-bold text-emerald-600 uppercase">RPE</div>
                              <div className="font-bold text-emerald-700">{t.rpe ?? '-'}</div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    {trainingHistory.length > 10 && (
                      <div className="p-4 border-t border-slate-100 bg-slate-50 text-center">
                        <button 
                          onClick={() => setShowAllTrainings(!showAllTrainings)}
                          className="text-sm font-bold text-blue-600 hover:text-blue-800"
                        >
                          {showAllTrainings ? "Mostrar menos" : `Cargar historial completo (${trainingHistory.length})`}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
            </div>
            )}

            {/* VISTA PARTIDOS */}
            {statsViewMode === 'partidos' && (
              <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 text-center">
                    <Clock className="w-8 h-8 text-blue-500 mx-auto mb-2" />
                    <div className="text-3xl font-black text-slate-900">{player.accumulated_minutes || 0}</div>
                    <div className="text-xs font-bold text-slate-500 uppercase mt-1">Minutos Jugados</div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 text-center">
                    <Activity className="w-8 h-8 text-indigo-500 mx-auto mb-2" />
                    <div className="text-3xl font-black text-slate-900">{player.technical_rating ? `${player.technical_rating}/10` : '-'}</div>
                    <div className="text-xs font-bold text-slate-500 uppercase mt-1">Valoración Técnica</div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 text-center">
                    <div className="text-3xl font-black text-slate-900">{matchHistory.reduce((acc, curr) => acc + (curr.goles || 0), 0)}</div>
                    <div className="text-xs font-bold text-slate-500 uppercase mt-1">Goles Totales</div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 text-center">
                    <div className="text-3xl font-black text-slate-900">{matchHistory.reduce((acc, curr) => acc + (curr.asistencias || 0), 0)}</div>
                    <div className="text-xs font-bold text-slate-500 uppercase mt-1">Asistencias</div>
                  </div>
                </div>

                {isEditing && (
                  <div className="bg-blue-50 p-6 rounded-xl border border-blue-100 grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label className="block text-sm font-bold text-blue-900 mb-2">Ajustar Minutos Acumulados</label>
                      <input type="number" value={editData.accumulated_minutes || 0} onChange={e => setEditData({...editData, accumulated_minutes: Number(e.target.value)})} className="w-full border-blue-200 rounded-lg p-2 text-slate-900" />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-blue-900 mb-2">Valoración Técnica (1-10)</label>
                      <input type="number" step="0.1" min="1" max="10" value={editData.technical_rating || ''} onChange={e => setEditData({...editData, technical_rating: Number(e.target.value)})} className="w-full border-blue-200 rounded-lg p-2 text-slate-900" />
                    </div>
                  </div>
                )}

                {/* HISTORIAL PARTIDOS */}
                <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden mt-8">
                  <div className="p-5 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
                    <Calendar className="text-indigo-500" />
                    <h3 className="text-lg font-bold text-slate-900">Historial de Partidos</h3>
                  </div>
                  <div className="p-0 overflow-x-auto">
                    {matchHistory.length === 0 ? (
                      <div className="text-center text-slate-500 py-8">No hay partidos registrados.</div>
                    ) : (
                      <>
                        {/* Vista Desktop (Tabla) */}
                        <div className="hidden md:block">
                          <table className="w-full min-w-max text-left text-sm text-slate-600 whitespace-nowrap">
                            <thead className="bg-slate-50 border-b border-slate-100 text-xs uppercase font-bold text-slate-500">
                              <tr>
                                <th className="px-6 py-3">Fecha</th>
                                <th className="px-6 py-3">Partido</th>
                                <th className="px-6 py-3 text-center">Asistencia</th>
                                <th className="px-6 py-3 text-center">Nota (1-10)</th>
                                <th className="px-6 py-3 text-center">Actitud (1-10)</th>
                                <th className="px-6 py-3 text-center">Minutos</th>
                                <th className="px-6 py-3 text-center">Goles</th>
                                <th className="px-6 py-3 text-center">Asistencias</th>
                                <th className="px-6 py-3 text-center">Amarillas</th>
                                <th className="px-6 py-3 text-center">Rojas</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {(showAllMatches ? matchHistory : matchHistory.slice(0, 10)).map((m, idx) => (
                                <tr key={m.id ? `${m.id}-${idx}` : idx} className="hover:bg-slate-50 transition-colors">
                                  <td className="px-6 py-4 font-medium text-slate-900">{new Date(m.date).toLocaleDateString('es-ES')}</td>
                                  <td className="px-6 py-4">{m.title}</td>
                                  <td className="px-6 py-4 text-center">
                                    {m.attendance === 'Presente' ? <span className="px-2 py-1 bg-green-100 text-green-700 rounded-full text-xs font-bold">Asiste</span> : 
                                     m.attendance === 'Ausente' ? <span className="px-2 py-1 bg-red-100 text-red-700 rounded-full text-xs font-bold">No Asiste</span> : 
                                     m.attendance === 'Justificado' ? <span className="px-2 py-1 bg-amber-100 text-amber-700 rounded-full text-xs font-bold">Justificado</span> : 
                                     <span className="px-2 py-1 bg-slate-100 text-slate-500 rounded-full text-xs font-bold">-</span>}
                                  </td>
                                  <td className="px-6 py-4 text-center font-bold text-blue-600">{m.coach_rating || '0'}</td>
                                  <td className="px-6 py-4 text-center font-bold text-purple-600">{m.actitud || '0'}</td>
                                  <td className="px-6 py-4 text-center font-bold text-indigo-600">{typeof m.minutes === 'number' ? `${m.minutes}'` : '-'}</td>
                                  <td className="px-6 py-4 text-center font-bold text-slate-700">{m.goles || '0'}</td>
                                  <td className="px-6 py-4 text-center font-bold text-slate-700">{m.asistencias || '0'}</td>
                                  <td className="px-6 py-4 text-center font-bold text-amber-500">{m.amarillas || '0'}</td>
                                  <td className="px-6 py-4 text-center font-bold text-red-500">{m.rojas || '0'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Vista Móvil (Tarjetas) */}
                        <div className="block md:hidden divide-y divide-slate-100">
                          {(showAllMatches ? matchHistory : matchHistory.slice(0, 10)).map((m, idx) => (
                            <div key={m.id ? `m-${m.id}-${idx}` : idx} className="p-4 hover:bg-slate-50 transition-colors">
                              <div className="flex justify-between items-start mb-2">
                                <div>
                                  <div className="font-bold text-slate-900">{m.title}</div>
                                  <div className="text-xs text-slate-500">{new Date(m.date).toLocaleDateString('es-ES')}</div>
                                </div>
                                <div>
                                  {m.attendance === 'Presente' ? <span className="px-2 py-1 bg-green-100 text-green-700 rounded-full text-xs font-bold">Asiste</span> : 
                                   m.attendance === 'Ausente' ? <span className="px-2 py-1 bg-red-100 text-red-700 rounded-full text-xs font-bold">No Asiste</span> : 
                                   m.attendance === 'Justificado' ? <span className="px-2 py-1 bg-amber-100 text-amber-700 rounded-full text-xs font-bold">Justificado</span> : 
                                   <span className="px-2 py-1 bg-slate-100 text-slate-500 rounded-full text-xs font-bold">-</span>}
                                </div>
                              </div>
                              <div className="grid grid-cols-4 gap-2 mt-3">
                                <div className="bg-slate-50 p-2 rounded flex flex-col items-center justify-center border border-slate-100">
                                  <div className="text-[10px] font-bold text-slate-400 uppercase">Min</div>
                                  <div className="font-bold text-indigo-600">{typeof m.minutes === 'number' ? `${m.minutes}'` : '-'}</div>
                                </div>
                                <div className="bg-slate-50 p-2 rounded flex flex-col items-center justify-center border border-slate-100">
                                  <div className="text-[10px] font-bold text-slate-400 uppercase">Nota</div>
                                  <div className="font-bold text-blue-600">{m.coach_rating || '0'}</div>
                                </div>
                                <div className="bg-slate-50 p-2 rounded flex flex-col items-center justify-center border border-slate-100">
                                  <div className="text-[10px] font-bold text-slate-400 uppercase">Goles</div>
                                  <div className="font-bold text-slate-700">{m.goles || '0'}</div>
                                </div>
                                <div className="bg-slate-50 p-2 rounded flex flex-col items-center justify-center border border-slate-100">
                                  <div className="text-[10px] font-bold text-slate-400 uppercase">Asis</div>
                                  <div className="font-bold text-slate-700">{m.asistencias || '0'}</div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                        {matchHistory.length > 10 && (
                          <div className="p-4 border-t border-slate-100 bg-slate-50 text-center">
                            <button 
                              onClick={() => setShowAllMatches(!showAllMatches)}
                              className="text-sm font-bold text-blue-600 hover:text-blue-800"
                            >
                              {showAllMatches ? "Mostrar menos" : `Cargar historial completo (${matchHistory.length})`}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* PESTAÑA: FORMATIVO & APRENDIZAJE */}
        {activeTab === ('formativo' as any) && (
          <PlayerProgressView 
            playerId={player.id} 
            playerName={`${player.first_name} ${player.last_name}`} 
          />
        )}

        {/* PESTAÑA: ASISTENCIA */}
        {activeTab === 'asistencia' && (
          <div className="space-y-6">
            {attendanceLoading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
              </div>
            ) : playerEvents.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="w-20 h-20 bg-gray-50 rounded-full flex items-center justify-center mb-4">
                  <Calendar className="w-10 h-10 text-gray-400" />
                </div>
                <h3 className="text-xl font-bold text-gray-900 mb-2">No hay eventos registrados</h3>
                <p className="text-gray-500 max-w-md mx-auto">
                  Aún no se ha realizado ningún entrenamiento ni partido en este equipo.
                </p>
              </div>
            ) : (() => {
              const playerCreatedAt = (player as any)?.created_at || null;
              const filteredEvents = (attendanceFilter === 'todos' 
                ? playerEvents 
                : playerEvents.filter(ev => ev.event_type === (attendanceFilter === 'entrenamientos' ? 'Entrenamiento' : 'Partido'))
              ).filter(ev => {
                if (ev.event_type === 'Partido') return true;
                const rec = playerAttendance.find(a => a.event_id === ev.id || a.date === ev.date);
                return isTrainingApplicableForPlayer(ev.date || ev.start_time, playerCreatedAt, Boolean(rec));
              });
                
              const todayStr = new Date().toISOString().split('T')[0];

              // Eventos que realmente computan para el % de asistencia:
              // 1. Excluir eventos futuros (date > todayStr): quedan como "Pendiente" y no restan.
              // 2. Para partidos pasados: si el jugador no fue convocado (no_convocado / not_called o sin acta para este jugador), se excluyen para no penalizarlo.
              const evaluatedEvents = filteredEvents.filter(ev => {
                const evDate = (ev.date || ev.start_time || '').slice(0, 10);
                if (evDate > todayStr) return false;
                if (ev.event_type === 'Partido') {
                  const rec = playerAttendance.find(a => a.event_id === ev.id || a.date === ev.date);
                  if (!rec || rec.status === 'not_called' || rec.status === 'no_convocado') return false;
                }
                return true;
              });

              const totalEvents = evaluatedEvents.length;
              
              // We must only count attendance for the evaluated events
              const evaluatedEventIds = evaluatedEvents.map(e => e.id);
              const filteredAttendance = playerAttendance.filter(a => evaluatedEventIds.includes(a.event_id));

              const retrasos = filteredAttendance.filter(a => ['retraso', 'late'].includes(a.status?.toLowerCase())).length;
              const absents = filteredAttendance.filter(a => ['ausente', 'absent'].includes(a.status?.toLowerCase())).length;
              const excused = filteredAttendance.filter(a => ['lesionado', 'excused', 'justificado', 'justificada', 'justified', 'permiso', 'enfermedad'].includes(a.status?.toLowerCase() || '')).length;
              const { pct } = evaluatedEvents.length > 0 
                ? computeConfirmedAttendancePercentage(evaluatedEvents, filteredAttendance)
                : { pct: 100 };

              const faltasDetalle = evaluatedEvents.filter(ev => {
                const rec = filteredAttendance.find(a => a.event_id === ev.id || a.date === ev.date);
                return rec && (rec.status?.toLowerCase() === 'ausente' || rec.status?.toLowerCase() === 'absent');
              });

              return (
                <div className="space-y-8">
                  {/* Selector de Asistencia */}
                  <div className="flex flex-row overflow-x-auto no-scrollbar justify-start sm:justify-center bg-gray-100 p-1 rounded-xl sm:rounded-full border border-gray-200 shadow-inner w-full sm:w-fit mx-auto mb-4 gap-1">
                    <button
                      onClick={() => setAttendanceFilter('todos')}
                      className={`flex-none sm:flex-none flex justify-center items-center gap-2 px-4 sm:px-6 py-2 rounded-lg sm:rounded-full text-xs sm:text-sm font-bold transition-all ${
                        attendanceFilter === 'todos' 
                          ? 'bg-white text-slate-800 shadow-sm border border-gray-200/50' 
                          : 'text-gray-500 hover:text-gray-700'
                      }`}
                    >
                      Todos
                    </button>
                    <button
                      onClick={() => setAttendanceFilter('entrenamientos')}
                      className={`flex-none sm:flex-none flex justify-center items-center gap-2 px-4 sm:px-6 py-2 rounded-lg sm:rounded-full text-xs sm:text-sm font-bold transition-all ${
                        attendanceFilter === 'entrenamientos' 
                          ? 'bg-white text-emerald-700 shadow-sm border border-gray-200/50' 
                          : 'text-gray-500 hover:text-gray-700'
                      }`}
                    >
                      Entrenamientos
                    </button>
                    <button
                      onClick={() => setAttendanceFilter('partidos')}
                      className={`flex-none sm:flex-none flex justify-center items-center gap-2 px-4 sm:px-6 py-2 rounded-lg sm:rounded-full text-xs sm:text-sm font-bold transition-all ${
                        attendanceFilter === 'partidos' 
                          ? 'bg-white text-indigo-700 shadow-sm border border-gray-200/50' 
                          : 'text-gray-500 hover:text-gray-700'
                      }`}
                    >
                      Partidos
                    </button>
                  </div>

                  {/* Resumen General */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 text-center">
                      <div className="text-4xl font-black text-slate-900">{totalEvents}</div>
                      <div className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase mt-1">Evaluadas</div>
                    </div>
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 text-center">
                      <div className="text-4xl font-black text-emerald-700">{pct}%</div>
                      <div className="text-[10px] sm:text-xs font-bold text-emerald-600 uppercase mt-1">Asistencia</div>
                    </div>
                    <div className="bg-orange-50 border border-orange-200 rounded-xl p-5 text-center">
                      <div className="text-4xl font-black text-orange-600">{retrasos}</div>
                      <div className="text-[10px] sm:text-xs font-bold text-orange-600 uppercase mt-1">Retrasos</div>
                    </div>
                    <div className="bg-red-50 border border-red-200 rounded-xl p-5 text-center">
                      <div className="text-4xl font-black text-red-600">{absents}</div>
                      <div className="text-[10px] sm:text-xs font-bold text-red-600 uppercase mt-1">Faltas</div>
                    </div>
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 text-center">
                      <div className="text-4xl font-black text-amber-600">{excused}</div>
                      <div className="text-[10px] sm:text-xs font-bold text-amber-600 uppercase mt-1">Justificadas</div>
                    </div>
                  </div>

                  {/* Listado de Faltas */}
                  {faltasDetalle.length > 0 && (
                    <div className="bg-red-50/50 border border-red-100 rounded-xl p-6">
                      <h4 className="font-bold text-red-900 mb-4 flex items-center gap-2">
                        <AlertCircle size={18} /> Historial de Ausencias
                      </h4>
                      <ul className="space-y-3">
                        {faltasDetalle.map(ev => (
                          <li key={ev.id} className="flex items-center gap-3 bg-white p-3 rounded-lg border border-red-100 shadow-sm">
                            <div className="w-10 h-10 bg-red-100 text-red-600 rounded-full flex items-center justify-center font-bold">
                              <X size={18} />
                            </div>
                            <div>
                              <div className="font-bold text-slate-900">{ev.title}</div>
                              <div className="text-xs font-medium text-slate-500">{new Date(ev.date).toLocaleDateString('es-ES')} {ev.start_time ? `a las ${ev.start_time.substring(0,5)}` : ''}</div>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Historial Completo */}
                  <div>
                    <h4 className="font-bold text-slate-900 mb-4">Últimos Eventos y Sesiones</h4>
                    {filteredEvents.length === 0 ? (
                      <div className="text-center text-slate-500 py-8 bg-slate-50 rounded-xl">No hay eventos para esta categoría.</div>
                    ) : (
                    <div className="space-y-2">
                      {filteredEvents.slice(0, 15).map(ev => {
                        const rec = playerAttendance.find(a => a.event_id === ev.id || a.date === ev.date);
                        const status = rec?.status?.toLowerCase();
                        const isFuture = (ev.date || '').slice(0, 10) > todayStr;
                        
                        return (
                          <div key={ev.id} className="flex items-center justify-between p-3 bg-white border border-gray-100 rounded-lg shadow-sm hover:shadow-md transition-shadow">
                            <div className="flex items-center gap-3">
                              <div className={`w-2 h-8 rounded-full ${ev.event_type === 'Partido' ? 'bg-indigo-500' : 'bg-emerald-500'}`}></div>
                              <div>
                                <div className="font-bold text-slate-800 text-sm flex items-center gap-1.5">
                                  <span>{ev.title}</span>
                                  {ev.event_type === 'Partido' && (
                                    <span className="text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">Partido</span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-500">{new Date(ev.date).toLocaleDateString('es-ES')} {ev.start_time ? `• ${ev.start_time.substring(0, 5)}` : ''}</div>
                              </div>
                            </div>
                            <div className="flex flex-col sm:flex-row items-end gap-2 shrink-0">
                              {isFuture ? (
                                <span className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-md">Pendiente</span>
                              ) : status === 'not_called' || status === 'no_convocado' ? (
                                <span className="text-xs font-bold text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-md">No convocado</span>
                              ) : !status ? (
                                <span className="text-xs font-bold text-gray-400 bg-gray-100 px-2.5 py-1 rounded-md">Sin registrar</span>
                              ) : status === 'presente' || status === 'present' ? (
                                <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-md">Presente</span>
                              ) : status === 'retraso' || status === 'late' ? (
                                <span className="text-xs font-bold text-orange-700 bg-orange-100 px-2.5 py-1 rounded-md">Retraso</span>
                              ) : status === 'ausente' || status === 'absent' ? (
                                <span className="text-xs font-bold text-red-700 bg-red-100 px-2.5 py-1 rounded-md">Ausente</span>
                              ) : ['justificado', 'justificada', 'justified', 'excused', 'permiso', 'enfermedad'].includes(status || '') ? (
                                <span className="text-xs font-bold text-amber-700 bg-amber-100 px-2.5 py-1 rounded-md">Justificado</span>
                              ) : (
                                <span className="text-xs font-bold text-amber-700 bg-amber-100 px-2.5 py-1 rounded-md">Lesionado</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* PESTAÑA: DISCIPLINA */}
        {activeTab === 'disciplina' && (
          <DisciplineTab playerId={playerId} />
        )}

        {/* PESTAÑA: UTILERIA */}
        {activeTab === 'utileria' && (
          <UtileriaTab playerId={player.id} />
        )}

      </div>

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

      {/* MODAL GESTIÓN DE PIN FAMILIAR (PADRES SEPARADOS / TUTORES) */}
      {player && (
        <ManagePlayerPinModal
          isOpen={showPinModal}
          onClose={() => setShowPinModal(false)}
          playerId={player.id}
          playerName={`${player.first_name || ''} ${player.last_name || ''}`.trim()}
        />
      )}

      {/* MODAL GESTIÓN DE BAJA / ELIMINACIÓN */}
      {player && (
        <DeletePlayerModal
          isOpen={showDeleteModal}
          onClose={() => setShowDeleteModal(false)}
          player={{
            id: player.id,
            first_name: player.first_name,
            last_name: player.last_name,
            team_name: teamName || "Este equipo",
          }}
          onSuccess={() => {
            router.push('/dashboard/club/miembros');
          }}
        />
      )}
    </div>
  );
}

// ----------------------------------------------------
// NUEVO COMPONENTE: Pestaña de Disciplina
// ----------------------------------------------------
function DisciplineTab({ playerId }: { playerId: string }) {
  const [data, setData] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [totals, setTotals] = useState({ yellows: 0, reds: 0, cycleCards: 0, cyclesCompleted: 0 })

  useEffect(() => {
    const fetchDiscipline = async () => {
      const supabase = createClient()
      
      const { data: convs, error } = await supabase
        .from('convocatorias')
        .select(`
          yellow_cards, red_cards, tarjetas_amarillas, tarjetas_rojas,
          partidos:partido_id (
            id, fecha_hora, rival_nombre, lugar, season_id
          )
        `)
        .eq('player_id', playerId)

      if (!error && convs) {
        const filtered = convs
          .filter((c: any) => {
            const p = Array.isArray(c.partidos) ? c.partidos[0] : c.partidos;
            if (!p) return false;
            if (p.season_id === '584f508a-fc1a-4339-b5b2-4296ffde2f4c') return false;
            if (p.season_id && p.season_id !== '663ed6ef-1dab-4350-9489-ed50f9e9ac15') return false;
            if (p.fecha_hora && new Date(p.fecha_hora) < new Date('2026-07-01')) return false;
            const y = c.yellow_cards ?? c.tarjetas_amarillas ?? 0;
            const r = c.red_cards ?? c.tarjetas_rojas ?? 0;
            return y > 0 || r > 0;
          })
          .map((c: any) => {
            const p = Array.isArray(c.partidos) ? c.partidos[0] : c.partidos;
            const y = c.yellow_cards ?? c.tarjetas_amarillas ?? 0;
            const r = c.red_cards ?? c.tarjetas_rojas ?? 0;
            return {
              title: `vs ${p.rival_nombre}`,
              type: p.lugar || 'Partido Oficial',
              date: p.fecha_hora,
              yellows: y,
              reds: r
            };
          })
          .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

        setData(filtered)
        
        // Ordenar cronológicamente para calcular ciclo oficial FFCV:
        // - 1 amarilla (con o sin roja directa) -> suma +1 al ciclo de 5
        // - 2 amarillas mismo partido (doble amarilla) -> 1 partido sanción y NO suma al ciclo de 5
        const chrono = [...filtered].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
        let y = 0, r = 0, cycleC = 0, cyclesComp = 0
        chrono.forEach(c => {
          y += c.yellows
          r += c.reds
          if (c.yellows === 1) {
            cycleC += 1
            if (cycleC === 5) {
              cyclesComp += 1
              cycleC = 0
            }
          }
        })
        
        setTotals({ yellows: y, reds: r, cycleCards: cycleC, cyclesCompleted: cyclesComp })
      }
      setLoading(false)
    }

    fetchDiscipline()
  }, [playerId])
  if (loading) {
    return <div className="p-8 text-center text-slate-500 flex flex-col items-center gap-2">Cargando historial disciplinario...</div>
  }

  return (
    <div className="space-y-6">
      {/* Resumen de Ciclos Disciplinarios FFCV */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Amarillas Totales</span>
            <div className="w-3.5 h-5 bg-yellow-400 rounded-sm shadow-sm" />
          </div>
          <div className="text-3xl font-black text-slate-900">{totals.yellows}</div>
          <p className="text-xs text-slate-500 mt-1">En todas las actas de la temporada</p>
        </div>

        <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">Ciclo Actual</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-amber-900">{totals.cycleCards}</span>
            <span className="text-sm font-bold text-amber-700">/ 5 tarjetas</span>
          </div>
          <p className="text-xs text-amber-700 mt-1 font-medium">
            {5 - totals.cycleCards === 1
              ? '🚨 ¡A 1 tarjeta de sanción!'
              : `Faltan ${5 - totals.cycleCards} tarjetas para cumplir sanción`}
          </p>
        </div>

        <div className="bg-indigo-50/60 border border-indigo-200 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-indigo-800 uppercase tracking-wider">Ciclos Cumplidos</span>
            <Shield className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-3xl font-black text-indigo-900">{totals.cyclesCompleted}</div>
          <p className="text-xs text-indigo-700 mt-1">Sanciones por 5 amarillas ({totals.cyclesCompleted} partidos)</p>
        </div>

        <div className="bg-red-50/60 border border-red-200 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-red-800 uppercase tracking-wider">Tarjetas Rojas</span>
            <div className="w-3.5 h-5 bg-red-500 rounded-sm shadow-sm" />
          </div>
          <div className="text-3xl font-black text-red-900">{totals.reds}</div>
          <p className="text-xs text-red-700 mt-1">Expulsiones directas o doble amarilla</p>
        </div>
      </div>

      {/* Barra de progreso de ciclo actual */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
        <h4 className="font-bold text-slate-800 text-sm mb-3 flex items-center gap-2">
          <span>Estado del Ciclo Disciplinario Activo</span>
          <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-semibold">
            Ciclo #{totals.cyclesCompleted + 1}
          </span>
        </h4>
        <div className="flex gap-2">
          {[1, 2, 3, 4, 5].map((slot) => {
            const isFilled = slot <= totals.cycleCards;
            return (
              <div
                key={slot}
                className={`flex-1 h-3 rounded-full transition-all ${
                  isFilled ? (totals.cycleCards === 4 ? 'bg-amber-500 animate-pulse' : 'bg-yellow-400') : 'bg-slate-100 border border-slate-200'
                }`}
                title={`Tarjeta ${slot} del ciclo`}
              />
            );
          })}
        </div>
      </div>

      <div className="bg-slate-50 rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-white">
          <h3 className="font-bold text-slate-800">Registro de Partidos con Amonestación</h3>
        </div>
        {data.length === 0 ? (
          <div className="p-8 text-center text-slate-500 bg-white flex flex-col items-center">
            <CheckCircle className="mb-2 text-emerald-500" size={32} />
            El jugador no ha recibido ninguna tarjeta en los partidos registrados.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 bg-white">
            {data.map((item, idx) => (
              <div key={idx} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between hover:bg-slate-50 transition-colors gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-slate-800">{item.title}</span>
                    <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full">{item.type}</span>
                    {item.yellows >= 2 ? (
                      <span className="text-[10px] font-bold text-red-700 bg-red-100 border border-red-200 px-2 py-0.5 rounded">
                        Doble Amarilla (No suma a ciclo • 1 partido sanción)
                      </span>
                    ) : item.yellows === 1 && item.reds >= 1 ? (
                      <span className="text-[10px] font-bold text-red-700 bg-red-100 border border-red-200 px-2 py-0.5 rounded">
                        1 Amarilla (+1 ciclo) + Roja Directa (1 partido sanción)
                      </span>
                    ) : item.reds >= 1 ? (
                      <span className="text-[10px] font-bold text-red-700 bg-red-100 border border-red-200 px-2 py-0.5 rounded">
                        Roja Directa (1 partido sanción)
                      </span>
                    ) : item.yellows === 1 ? (
                      <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                        +1 al ciclo de 5 amarillas
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm text-slate-500 mt-1">
                    {new Date(item.date).toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  {item.yellows > 0 && (
                    <div className="w-6 h-8 bg-yellow-400 rounded-sm shadow-sm border border-yellow-500 flex items-center justify-center font-bold text-yellow-900 text-sm" title={`${item.yellows} Amarillas`}>
                      {item.yellows}
                    </div>
                  )}
                  {item.reds > 0 && (
                    <div className="w-6 h-8 bg-red-500 rounded-sm shadow-sm border border-red-600 flex items-center justify-center font-bold text-white text-sm" title={`${item.reds} Rojas`}>
                      {item.reds}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ----------------------------------------------------
// NUEVO COMPONENTE: Edición de Equipos Históricos
// ----------------------------------------------------
function HistoricalTeamsEditor({ playerId, clubId }: { playerId: string, clubId: string }) {
  const [history, setHistory] = useState<any[]>([])
  const [seasons, setSeasons] = useState<any[]>([])
  const [teams, setTeams] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchData()
  }, [playerId])

  const fetchData = async () => {
    setLoading(true)
    const supabase = createClient()
    
    // Fetch seasons
    const { data: sData } = await supabase.from('seasons').select('*').eq('club_id', clubId).order('start_date', { ascending: false })
    setSeasons(sData || [])

    // Fetch teams
    const { data: tData } = await supabase.from('teams').select('id, name, season_id').eq('club_id', clubId).order('name')
    setTeams(tData || [])

    // Fetch player history
    const { data: hData } = await supabase.from('player_season_history').select('*').eq('player_id', playerId)
    setHistory(hData || [])
    
    setLoading(false)
  }

  const updateTeam = async (seasonId: string, teamId: string | null) => {
    const supabase = createClient()
    const { error } = await supabase.from('player_season_history')
      .update({ team_id: teamId })
      .eq('player_id', playerId)
      .eq('season_id', seasonId)
      
    if (error) {
      toast.error("Error al actualizar el equipo histórico")
    } else {
      toast.success("Equipo histórico actualizado")
      
      // Si estamos actualizando la temporada actual (la más reciente), actualizamos también la ficha activa
      if (seasons.length > 0 && seasons[0].id === seasonId) {
         const { error: pError } = await supabase.from('players').update({ team_id: teamId }).eq('id', playerId);
         if (!pError) {
           toast.success("Equipo actual actualizado");
           setTimeout(() => window.location.reload(), 1000);
           return;
         }
      }
      
      fetchData()
    }
  }

  if (loading) return <div className="text-slate-500 text-sm">Cargando historial de equipos...</div>

  if (history.length === 0) return null

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-bold text-gray-900 border-b pb-2 flex items-center gap-2">
        <Activity size={18} className="text-blue-500" />
        Historial de Equipos por Temporada
      </h3>
      <p className="text-sm text-slate-500 mb-4">Puedes reasignar manualmente el equipo al que perteneció el jugador en cada temporada para corregir su ficha.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {history.map(h => {
          const season = seasons.find(s => s.id === h.season_id)
          const seasonTeams = teams.filter(t => t.season_id === h.season_id)
          
          return (
            <div key={h.id} className="bg-slate-50 p-4 rounded-xl border border-slate-200">
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                Temporada {season?.name || 'Desconocida'}
              </label>
              <select 
                className="w-full border border-slate-300 rounded-lg p-2 text-sm bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 outline-none"
                value={h.team_id || ''}
                onChange={(e) => updateTeam(h.season_id, e.target.value === '' ? null : e.target.value)}
              >
                <option value="">Sin equipo asignado</option>
                {seasonTeams.map(t => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
          )
        })}
      </div>
    </div>
  )
}
