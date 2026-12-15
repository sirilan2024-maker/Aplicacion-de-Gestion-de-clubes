"use client"

import { useState, useEffect, useMemo } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { FFCVStandings } from "@/components/features/matches/FFCVStandings"
import { FFCVMatchesSection } from "@/components/features/matches/FFCVMatchesSection"
import { GlobalMatchesView } from "@/components/features/matches/GlobalMatchesView"
import { TeamDisciplineView } from "@/components/features/matches/TeamDisciplineView"
import { ActasView } from "@/components/features/matches/ActasView"
import { TeamPostMatchReportsView } from "@/components/features/matches/TeamPostMatchReportsView"
import { AlertCircle, FileText, Trophy, Calendar, RefreshCw, ClipboardList } from "lucide-react"
import { ManageMatchModal } from "@/components/features/matches/ManageMatchModal"
import { useExport } from "@/components/providers/ExportContext"
import { createClient } from "@/lib/supabase/client"
import { syncTeamFFCVAction } from "@/app/actions/ffcv-actions"
import { prefetchApuntameloCacheClient, shouldAutoSyncBrave } from "@/lib/apuntamelo/client-prefetch"

interface TeamMatchesViewProps {
  teamId: string;
  serverTeamData?: {
    id: string;
    name: string;
    ffcv_url?: string | null;
    ffcv_season_id?: string | null;
    ffcv_competition_id?: string | null;
    ffcv_group_id?: string | null;
    ffcv_team_id?: string | null;
    color?: string;
    category?: string;
  } | null;
  serverMatches?: any[];
  serverTeams?: any[];
  serverPlayers?: any[];
  serverConvocatorias?: any[];
  serverGroupInfo?: any;
  isReadOnly?: boolean;
  userRole?: string;
}

export function TeamMatchesView({
  teamId,
  serverTeamData,
  serverMatches = [],
  serverTeams = [],
  serverPlayers = [],
  serverConvocatorias = [],
  serverGroupInfo = null,
  isReadOnly = false,
  userRole = '',
}: TeamMatchesViewProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const rawInitialView = (searchParams.get('view') as any) || 'partidos'
  const initialView = (isReadOnly && (rawInitialView === 'disciplina' || rawInitialView === 'informes')) ? 'partidos' : rawInitialView
  const [viewMode, setViewMode] = useState<'partidos' | 'clasificacion' | 'disciplina' | 'actas' | 'informes'>(initialView)
  const [matchesSubTab, setMatchesSubTab] = useState<'club' | 'ffcv'>(searchParams.get('sub') === 'ffcv' ? 'ffcv' : 'club')

  useEffect(() => {
    const v = searchParams.get('view')
    if (v === 'actas' || v === 'clasificacion' || (!isReadOnly && (v === 'disciplina' || v === 'informes')) || v === 'partidos') {
      setViewMode(v as any)
    } else {
      setViewMode('partidos')
    }
    const sub = searchParams.get('sub')
    if (sub === 'ffcv' || sub === 'club') {
      setMatchesSubTab(sub)
    } else if (!sub) {
      setMatchesSubTab('club')
    }
  }, [searchParams, isReadOnly])

  const handleViewChange = (newView: 'partidos' | 'clasificacion' | 'disciplina' | 'actas' | 'informes') => {
    if (isReadOnly && (newView === 'disciplina' || newView === 'informes')) {
      return
    }
    setViewMode(newView)
    if (newView === 'partidos') {
      setMatchesSubTab('club')
      router.replace(`/dashboard/equipos/${teamId}/partidos`)
    } else {
      router.replace(`/dashboard/equipos/${teamId}/partidos?view=${newView}`)
    }
  }

  const handleSubTabChange = (newSub: 'club' | 'ffcv') => {
    setMatchesSubTab(newSub)
    if (newSub === 'club') {
      router.replace(`/dashboard/equipos/${teamId}/partidos`)
    } else {
      router.replace(`/dashboard/equipos/${teamId}/partidos?sub=ffcv`)
    }
  }

  
  const [ffcvUrl, setFfcvUrl] = useState<string | null>(serverTeamData?.ffcv_url || null)
  const [ffcvGroupId, setFfcvGroupId] = useState<string | null>(serverTeamData?.ffcv_group_id || null)
  const [ffcvTeamId, setFfcvTeamId] = useState<string | null>(serverTeamData?.ffcv_team_id || null)
  const [teamName, setTeamName] = useState<string>(serverTeamData?.name || "")
  const [editingMatch, setEditingMatch] = useState<any>(null)

  const [data, setData] = useState({
    matches: serverMatches,
    teams: serverTeams,
    players: serverPlayers,
    convocatorias: serverConvocatorias,
  })

  useEffect(() => {
    setFfcvUrl(serverTeamData?.ffcv_url || null);
    setFfcvGroupId(serverTeamData?.ffcv_group_id || null);
    setFfcvTeamId(serverTeamData?.ffcv_team_id || null);
    setTeamName(serverTeamData?.name || "");
    setData({
      matches: serverMatches,
      teams: serverTeams,
      players: serverPlayers,
      convocatorias: serverConvocatorias,
    });
  }, [serverTeamData, serverMatches, serverTeams, serverPlayers, serverConvocatorias]);

  const { setExportData } = useExport()

  const [isSyncing, setIsSyncing] = useState(false)
  const [syncMessage, setSyncMessage] = useState<string | null>(null)
  const [syncRefreshTrigger, setSyncRefreshTrigger] = useState(0)

  const isLigaBrave = Boolean(
    ffcvUrl?.includes('apuntamelo') || 
    ffcvGroupId === '4624' || 
    ffcvGroupId === '4623' || 
    teamId === '7123c91a-69c1-4b94-9f85-0914dee8bbdc' || 
    teamId === '5633f710-7707-40d7-b812-c51a44b90d9e' ||
    serverTeamData?.category?.toLowerCase().includes('brave') ||
    teamName?.toLowerCase().includes('infantil b') ||
    teamName?.toLowerCase().includes('cadete b')
  );

  // Auto-sincronización silenciosa al entrar en Partidos de Liga Brave (cooldown global 30 min)
  useEffect(() => {
    if (!teamId || !isLigaBrave) return;
    if (!shouldAutoSyncBrave(serverTeamData?.ffcv_last_synced_at, teamId)) return;

    let cancelled = false;
    (async () => {
      try {
        const apuntameloCache = await prefetchApuntameloCacheClient(teamId);
        if (cancelled || Object.keys(apuntameloCache).length === 0) return;
        const res = await syncTeamFFCVAction(teamId, { apuntameloCache });
        if (!cancelled && res.success) {
          setSyncRefreshTrigger((prev) => prev + 1);
          const supabase = createClient();
          const { data: updatedMatches } = await supabase
            .from("partidos")
            .select("*, equipo:teams(name, category, color)")
            .eq("equipo_id", teamId)
            .neq("season_id", "584f508a-fc1a-4339-b5b2-4296ffde2f4c")
            .order("fecha_hora", { ascending: true });
          if (!cancelled && updatedMatches) {
            setData((prev) => ({ ...prev, matches: updatedMatches }));
          }
        }
      } catch {
        // Silencioso en segundo plano
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [teamId, isLigaBrave, serverTeamData?.ffcv_last_synced_at]);

  const handleSyncFFCV = async () => {
    if (!teamId || isSyncing) return
    setIsSyncing(true)
    setSyncMessage(null)
    try {
      const apuntameloCache = isLigaBrave ? await prefetchApuntameloCacheClient(teamId) : undefined
      const res = await syncTeamFFCVAction(teamId, apuntameloCache ? { apuntameloCache } : undefined)
      if (res.success) {
        setSyncMessage(isLigaBrave ? "¡Sincronizado con éxito con la Liga Brave!" : "¡Sincronizado con éxito con la FFCV!")
        setSyncRefreshTrigger(prev => prev + 1)
        const supabase = createClient()
        const { data: updatedMatches } = await supabase
          .from("partidos")
          .select("*, equipo:teams(name, category, color)")
          .eq("equipo_id", teamId)
          .neq("season_id", "584f508a-fc1a-4339-b5b2-4296ffde2f4c")
          .order("fecha_hora", { ascending: true })
        if (updatedMatches) {
          setData(prev => ({ ...prev, matches: updatedMatches }))
        }
      } else {
        setSyncMessage(`Error: ${res.error || "No se pudo sincronizar"}`)
      }
    } catch (err: any) {
      setSyncMessage(`Error: ${err?.message || "Error de conexión"}`)
    } finally {
      setIsSyncing(false)
      setTimeout(() => setSyncMessage(null), 5000)
    }
  }

  // Calculate apercibidos from server data
  const apercibidosCount = useMemo(() => {
    const validPlayers = data.players.filter(
      (p: any) =>
        p.team_id === teamId &&
        !(p.posicion || '').toLowerCase().includes('entrenador') &&
        !(p.posicion || '').toLowerCase().includes('delegado')
    )
    let count = 0
    validPlayers.forEach((player: any) => {
      const playerConvs = data.convocatorias.filter((c: any) => c.player_id === player.id)
      const rawEvents: any[] = []
      playerConvs.forEach((conv: any) => {
        const match = data.matches.find((m: any) => m.id === conv.partido_id)
        if (match && (conv.yellow_cards > 0 || conv.red_cards > 0)) {
          rawEvents.push({ match, yellow: conv.yellow_cards || 0 })
        }
      })
      const chrono = [...rawEvents].sort(
        (a, b) => new Date(a.match.fecha_hora).getTime() - new Date(b.match.fecha_hora).getTime()
      )
      let cycleCards = 0
      chrono.forEach(evt => {
        if (evt.yellow === 1) {
          cycleCards += 1
          if (cycleCards === 5) cycleCards = 0
        }
      })
      if (cycleCards === 4) count++
    })
    return count
  }, [data.players, data.convocatorias, data.matches, teamId])

  // Export data
  useEffect(() => {
    const formattedMatches = data.matches
      .filter(m => m.equipo_id === teamId)
      .map(m => ({
        Fecha: new Date(m.fecha_hora).toLocaleDateString('es-ES'),
        Hora: new Date(m.fecha_hora).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        Jornada: m.jornada || '-',
        Rival: m.rival_nombre || m.rival || 'Por definir',
        Lugar: m.lugar || 'Desconocido',
        Estado: m.estado || 'Pendiente',
        Resultado: m.estado === 'Finalizado' 
          ? (m.lugar === 'Local' || !/\b(fuera|visitante)\b/i.test(m.lugar || '') 
              ? `${m.resultado_propio} - ${m.resultado_rival}` 
              : `${m.resultado_rival} - ${m.resultado_propio}`)
          : (m.estado === 'Suspendido' ? 'Suspendido' : (m.estado === 'Aplazado' ? 'Aplazado' : '-'))
      }))
    setExportData(formattedMatches, `Partidos_Equipo_${teamId}`)
  }, [data.matches, setExportData, teamId])

  // Open new match modal from URL param
  useEffect(() => {
    if (searchParams.get('newMatch') === 'true') {
      setEditingMatch({ id: 'new', equipo_id: teamId, fecha_hora: new Date().toISOString() })
      window.history.replaceState({}, '', `/dashboard/equipos/${teamId}/partidos`)
    }
  }, [searchParams, teamId])

  return (
    <div className="w-full max-w-7xl mx-auto p-4 sm:p-6 space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Toggle View Principal */}
      <div className="flex justify-center mb-6">
        <div className="flex flex-col sm:flex-row bg-slate-100 p-1.5 rounded-2xl sm:rounded-full w-full sm:w-auto gap-1 sm:gap-0">
          <button
            onClick={() => handleViewChange('partidos')}
            className={`flex-1 sm:flex-none px-6 py-2.5 rounded-xl sm:rounded-full text-sm font-bold transition-all ${
              viewMode === 'partidos'
                ? 'bg-white text-blue-600 shadow-sm ring-1 ring-slate-200/50'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            Partidos
          </button>
          <button
            onClick={() => handleViewChange('clasificacion')}
            className={`flex-1 sm:flex-none px-6 py-2.5 rounded-xl sm:rounded-full text-sm font-bold transition-all ${
              viewMode === 'clasificacion'
                ? 'bg-white text-blue-600 shadow-sm ring-1 ring-slate-200/50'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            Clasificación
          </button>
          <button
            onClick={() => handleViewChange('actas')}
            className={`flex-1 sm:flex-none px-6 py-2.5 rounded-xl sm:rounded-full text-sm font-bold transition-all flex items-center justify-center gap-2 relative ${
              viewMode === 'actas'
                ? 'bg-white text-blue-600 shadow-sm ring-1 ring-slate-200/50'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <FileText size={16} /> Actas
          </button>
          {!isReadOnly && (
            <>
              <button
                onClick={() => handleViewChange('informes')}
                className={`flex-1 sm:flex-none px-6 py-2.5 rounded-xl sm:rounded-full text-sm font-bold transition-all flex items-center justify-center gap-2 relative ${
                  viewMode === 'informes'
                    ? 'bg-white text-blue-600 shadow-sm ring-1 ring-slate-200/50'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <ClipboardList size={16} /> Informes
              </button>
              <button
                onClick={() => handleViewChange('disciplina')}
                className={`flex-1 sm:flex-none px-6 py-2.5 rounded-xl sm:rounded-full text-sm font-bold transition-all flex items-center justify-center gap-2 relative ${
                  viewMode === 'disciplina'
                    ? 'bg-white text-red-600 shadow-sm ring-1 ring-slate-200/50'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <AlertCircle size={16} /> Disciplina
                {apercibidosCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-orange-500 text-[10px] font-bold text-white shadow-sm ring-2 ring-white">
                    {apercibidosCount}
                  </span>
                )}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Banner de Apercibidos */}
      {!isReadOnly && viewMode === 'partidos' && apercibidosCount > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between bg-orange-50 border border-orange-200 rounded-2xl p-4 gap-4 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-3">
            <div className="bg-orange-100 p-2 rounded-full">
              <AlertCircle className="w-6 h-6 text-orange-600" />
            </div>
            <div>
              <h4 className="font-bold text-orange-900 text-sm sm:text-base">Jugadores Apercibidos</h4>
              <p className="text-xs sm:text-sm text-orange-700">
                Tienes {apercibidosCount} jugador{apercibidosCount > 1 ? 'es' : ''} a punto de cumplir ciclo de tarjetas amarillas.
              </p>
            </div>
          </div>
          <button
            onClick={() => handleViewChange('disciplina')}
            className="w-full sm:w-auto px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold rounded-xl transition-colors shadow-sm"
          >
            Ver Detalles
          </button>
        </div>
      )}

      {/* Renderizado de Vistas */}
      {viewMode === 'actas' ? (
        <ActasView
          matches={data.matches}
          teams={data.teams}
          players={data.players}
          convocatorias={data.convocatorias}
          isReadOnly={isReadOnly}
          userRole={userRole}
          userTeamIds={[teamId]}
        />
      ) : viewMode === 'informes' && !isReadOnly ? (
        <TeamPostMatchReportsView
          teamId={teamId}
          teamName={teamName}
          matches={data.matches}
          players={data.players}
          convocatorias={data.convocatorias}
        />
      ) : viewMode === 'clasificacion' ? (
        <FFCVStandings
          ffcvGroupId={ffcvGroupId}
          ffcvTeamId={ffcvTeamId}
          ffcvUrl={ffcvUrl}
          teamName={teamName}
        />
      ) : viewMode === 'disciplina' && !isReadOnly ? (
        <div className="pt-2">
          <TeamDisciplineView
            matches={(data.matches || []).filter(m => m.season_id !== '584f508a-fc1a-4339-b5b2-4296ffde2f4c' && (!m.season_id || m.season_id === '663ed6ef-1dab-4350-9489-ed50f9e9ac15'))}
            players={data.players}
            convocatorias={data.convocatorias}
            teamId={teamId}
            teams={data.teams}
          />
        </div>
      ) : (
        /* VISTA "PARTIDOS" (Doble Sección: Partidos del Club vs Calendario FFCV) */
        <div className="space-y-6 pt-2">
          {ffcvGroupId && (
            <div className="flex flex-wrap items-center justify-between border-b border-slate-200 pb-3 gap-2.5">
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  onClick={() => handleSubTabChange('club')}
                  className={`flex-1 sm:flex-initial px-3.5 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                    matchesSubTab === 'club'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span>Partidos del Club</span>
                </button>

                <button
                  onClick={() => handleSubTabChange('ffcv')}
                  className={`flex-1 sm:flex-initial px-3.5 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                    matchesSubTab === 'ffcv'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200/60'
                  }`}
                >
                  <Trophy className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{isLigaBrave ? 'Calendario Oficial Liga Brave' : 'Calendario Oficial FFCV'}</span>
                </button>
              </div>

              {!isReadOnly && (
                <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                  {syncMessage && (
                    <span className={`text-xs font-bold ${syncMessage.startsWith('Error') ? 'text-rose-600' : 'text-emerald-600'} animate-in fade-in`}>
                      {syncMessage}
                    </span>
                  )}
                  <button
                    onClick={handleSyncFFCV}
                    disabled={isSyncing}
                    className="w-full sm:w-auto px-3.5 py-2 rounded-xl text-xs font-bold bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 shadow-2xs hover:shadow-xs transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                    title={isLigaBrave ? "Sincronizar horarios y resultados con la Liga Brave" : "Sincronizar horarios y resultados oficiales con la FFCV"}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-blue-600 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>{isSyncing ? 'Sincronizando...' : (isLigaBrave ? 'Sincronizar Liga Brave' : 'Sincronizar FFCV')}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {matchesSubTab === 'club' || !ffcvGroupId ? (
            <GlobalMatchesView
              initialMatches={data.matches}
              teams={data.teams}
              players={data.players}
              convocatorias={data.convocatorias}
              fixedTeamId={teamId}
              isReadOnly={isReadOnly}
              userRole={userRole}
            />
          ) : (
            <FFCVMatchesSection
              teamId={teamId}
              ffcvGroupId={ffcvGroupId}
              ffcvTeamId={ffcvTeamId}
              teamName={teamName}
              groupInfo={serverGroupInfo}
              ffcvSeasonId={serverTeamData?.ffcv_season_id || '22'}
              refreshTrigger={syncRefreshTrigger}
              isReadOnly={isReadOnly}
            />
          )}
        </div>
      )}

      {/* Modal for adding new internal match */}
      {editingMatch && (
        <ManageMatchModal
          match={editingMatch}
          teamId={teamId}
          teams={data.teams}
          onClose={() => setEditingMatch(null)}
          onSave={(updatedMatch) => {
            if (editingMatch.id === 'new') {
              const fullMatch = { ...updatedMatch, equipo: data.teams.find(t => t.id === updatedMatch.equipo_id) }
              setData(prev => ({
                ...prev,
                matches: [fullMatch, ...prev.matches].sort(
                  (a, b) => new Date(a.fecha_hora).getTime() - new Date(b.fecha_hora).getTime()
                )
              }))
            } else {
              setData(prev => ({
                ...prev,
                matches: prev.matches.map(m => m.id === updatedMatch.id ? { ...m, ...updatedMatch } : m)
              }))
            }
            setEditingMatch(null)
          }}
        />
      )}
    </div>
  )
}
