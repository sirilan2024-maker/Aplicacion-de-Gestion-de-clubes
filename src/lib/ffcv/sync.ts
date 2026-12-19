import { createAdminClient } from '../supabase/admin';
import {
  fetchGroupMatchdays,
  fetchGroupStandings,
  fetchMatchdayResults
} from './client';
import {
  normalizeStandingItem,
  normalizeMatchItem,
  formatSpainDateTimeToIso
} from './parser';
import {
  FFCVSyncOptions,
  FFCVSyncResult,
  FFCVBatchSyncResult,
  FFCVGroupRecord,
  FFCVStandingRecord,
  FFCVMatchRecord
} from './types';
import { syncFFCVActaToConvocatorias } from './acta-sync';
import { getOfficialMatchDuration } from '../utils';
import { NotificationService } from '../notifications/notification-service';
import { isApuntameloTeam } from '../apuntamelo/sync';

/**
 * Synchronizes FFCV group data (calendar, standings, matches) into Supabase
 */
export async function syncGroupFFCV(
  options: FFCVSyncOptions,
  customSupabaseClient?: any
): Promise<FFCVSyncResult> {
  const supabase = customSupabaseClient || createAdminClient();
  const errors: string[] = [];
  let standingsCount = 0;
  let matchesCount = 0;
  const matchdaysSynced: number[] = [];

  const {
    seasonId,
    competitionId,
    groupId,
    competitionName,
    groupName,
    syncAllMatchdays = true,
    specificMatchday
  } = options;

  // 1. Fetch matchdays list to know total matchdays and group structure
  let totalMatchdays = 0;
  let allMatchdays: number[] = [];
  try {
    const matchdaysRes = await fetchGroupMatchdays({ groupId });
    if (matchdaysRes && matchdaysRes.jornadas && Array.isArray(matchdaysRes.jornadas)) {
      allMatchdays = matchdaysRes.jornadas.map(j => parseInt(j.codjornada, 10)).filter(n => !isNaN(n)).sort((a, b) => a - b);
      totalMatchdays = allMatchdays.length;
    }
  } catch (err: any) {
    errors.push(`Failed to fetch matchdays: ${err.message}`);
  }

  // 2. Standings sync (Fetch J1 / active standing) to determine total teams
  let detectedTotalTeams = 0;
  const standingsMatchday = specificMatchday !== undefined && specificMatchday !== null ? specificMatchday : 1;
  try {
    const standingsRes = await fetchGroupStandings({ groupId, matchday: standingsMatchday });
    if (standingsRes && standingsRes.clasificacion && Array.isArray(standingsRes.clasificacion)) {
      detectedTotalTeams = standingsRes.clasificacion.length;

      const standingRecords: FFCVStandingRecord[] = standingsRes.clasificacion.map(item =>
        normalizeStandingItem(item, {
          seasonId,
          competitionId,
          groupId,
          matchday: standingsMatchday
        })
      );

      if (standingRecords.length > 0) {
        const { error: standErr } = await supabase
          .from('ffcv_standings')
          .upsert(standingRecords, { onConflict: 'ffcv_group_id,matchday,team_ffcv_id' });

        if (standErr) {
          errors.push(`Error upserting standings: ${standErr.message}`);
        } else {
          standingsCount += standingRecords.length;
        }
      }
    }
  } catch (err: any) {
    errors.push(`Error fetching standings for J${standingsMatchday}: ${err.message}`);
  }

  // 3. Upsert FFCV Group Record
  const groupRecord: FFCVGroupRecord = {
    ffcv_season_id: seasonId,
    ffcv_competition_id: competitionId,
    ffcv_group_id: groupId,
    season_name: null,
    competition_name: competitionName || null,
    group_name: groupName || null,
    total_matchdays: totalMatchdays || 0,
    total_teams: detectedTotalTeams || 0,
    last_synced_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  const { error: groupErr } = await supabase
    .from('ffcv_groups')
    .upsert(groupRecord, { onConflict: 'ffcv_season_id,ffcv_competition_id,ffcv_group_id' });

  if (groupErr) {
    errors.push(`Error saving group: ${groupErr.message}`);
  }

  // 4. Determine which matchdays to process
  let targetMatchdays: number[] = [];
  if (specificMatchday !== undefined && specificMatchday !== null) {
    targetMatchdays = [specificMatchday];
  } else if (syncAllMatchdays && allMatchdays.length > 0) {
    targetMatchdays = allMatchdays;
  } else {
    // Smart routine sync: only process the active matchdays around current date
    // PLUS any matchdays with suspended or postponed matches to detect rescheduling
    const { data: existingGroupMatches } = await supabase
      .from('ffcv_matches')
      .select('matchday, match_date, status')
      .eq('ffcv_group_id', groupId);

    if (!existingGroupMatches || existingGroupMatches.length === 0) {
      // First-time sync for this group: populate full calendar
      targetMatchdays = allMatchdays.length > 0 ? allMatchdays : [1];
    } else {
      const today = new Date();
      const relevantMatchdaySet = new Set<number>();
      let closestMatchday = 1;
      let minDiff = Infinity;

      for (const m of existingGroupMatches) {
        if (!m.matchday) continue;

        // Si el partido está suspendido o aplazado, incluir SIEMPRE su jornada
        // para capturar en cuanto la FFCV publique la nueva fecha oficial
        if (m.status === 'suspended' || m.status === 'postponed') {
          relevantMatchdaySet.add(Number(m.matchday));
        }

        if (m.match_date) {
          const mDate = new Date(m.match_date);
          const diffMs = Math.abs(mDate.getTime() - today.getTime());
          const diffDays = diffMs / (1000 * 60 * 60 * 24);

          if (diffDays <= 7) {
            relevantMatchdaySet.add(Number(m.matchday));
          }
          if (diffMs < minDiff) {
            minDiff = diffMs;
            closestMatchday = Number(m.matchday);
          }
        }
      }

      if (relevantMatchdaySet.size === 0) {
        relevantMatchdaySet.add(closestMatchday);
      }

      targetMatchdays = Array.from(relevantMatchdaySet).sort((a: number, b: number) => a - b);
    }
  }

  // 5. Process matches and standings for each target matchday
  for (const matchday of targetMatchdays) {
    try {
      // 5.1 Matches for this matchday
      const matchesRes = await fetchMatchdayResults({
        seasonId,
        competitionId,
        groupId,
        matchday,
        competitionName,
        groupName
      });

      if (matchesRes && matchesRes.partidos && Array.isArray(matchesRes.partidos)) {
        const matchRecords: FFCVMatchRecord[] = matchesRes.partidos.map(item =>
          normalizeMatchItem(item, {
            seasonId,
            competitionId,
            groupId,
            matchday
          })
        );

        if (matchRecords.length > 0) {
          const { error: matchErr } = await supabase
            .from('ffcv_matches')
            .upsert(matchRecords, { onConflict: 'ffcv_match_id' });

          if (matchErr) {
            errors.push(`Error upserting matches for matchday ${matchday}: ${matchErr.message}`);
          } else {
            matchesCount += matchRecords.length;
          }
        }
      }

      // 5.2 Standings for this matchday
      try {
        const standingsRes = await fetchGroupStandings({ groupId, matchday });
        if (standingsRes && standingsRes.clasificacion && Array.isArray(standingsRes.clasificacion) && standingsRes.clasificacion.length > 0) {
          if (standingsRes.clasificacion.length > detectedTotalTeams) {
            detectedTotalTeams = standingsRes.clasificacion.length;
          }

          const standingRecords: FFCVStandingRecord[] = standingsRes.clasificacion.map(item =>
            normalizeStandingItem(item, {
              seasonId,
              competitionId,
              groupId,
              matchday
            })
          );

          if (standingRecords.length > 0) {
            const { error: standErr } = await supabase
              .from('ffcv_standings')
              .upsert(standingRecords, { onConflict: 'ffcv_group_id,matchday,team_ffcv_id' });

            if (standErr) {
              errors.push(`Error upserting standings for matchday ${matchday}: ${standErr.message}`);
            } else {
              standingsCount += standingRecords.length;
            }
          }
        }
      } catch (standErr: any) {
        // Standings might not exist for future unscheduled matchdays
        console.warn(`[syncGroupFFCV] Standings for matchday ${matchday} not available or error: ${standErr.message}`);
      }

      matchdaysSynced.push(matchday);
      // Small throttle between matchdays
      await new Promise(r => setTimeout(r, 60));
    } catch (err: any) {
      errors.push(`Error processing matchday ${matchday}: ${err.message}`);
    }
  }

  return {
    success: errors.length === 0,
    group: {
      seasonId,
      competitionId,
      groupId,
      totalMatchdays,
      totalTeams: detectedTotalTeams
    },
    standingsInsertedOrUpdated: standingsCount,
    matchesInsertedOrUpdated: matchesCount,
    matchdaysSynced,
    errors: errors.length > 0 ? errors : undefined
  };
}

/**
 * Synchronizes FFCV data for a specific team configured in our application
 */
export async function syncTeamFFCV(
  teamId: string,
  options: { syncAllMatchdays?: boolean; specificMatchday?: number; skipPropagation?: boolean } = {},
  customSupabaseClient?: any
): Promise<FFCVSyncResult> {
  const supabase = customSupabaseClient || createAdminClient();

  // 1. Fetch team's FFCV configuration
  const { data: team, error: teamErr } = await supabase
    .from('teams')
    .select('id, name, ffcv_season_id, ffcv_competition_id, ffcv_group_id, ffcv_team_id, ffcv_url')
    .eq('id', teamId)
    .single();

  if (teamErr || !team) {
    throw new Error(`Team not found: ${teamErr?.message || teamId}`);
  }

  // Check if this is a Liga Brave / Apuntamelo team (Infantil B, Cadete B)
  const { isApuntameloTeam, syncApuntameloTeam } = await import('../apuntamelo/sync');
  if (isApuntameloTeam(team)) {
    return await syncApuntameloTeam(teamId, supabase);
  }

  if (!team.ffcv_season_id || !team.ffcv_competition_id || !team.ffcv_group_id) {
    throw new Error(`Team ${team.name} (${teamId}) does not have complete FFCV configuration (season, competition, group).`);
  }

  // 2. Perform Group Sync
  const result = await syncGroupFFCV({
    seasonId: team.ffcv_season_id,
    competitionId: team.ffcv_competition_id,
    groupId: team.ffcv_group_id,
    teamFfcvId: team.ffcv_team_id || undefined,
    syncAllMatchdays: options.syncAllMatchdays,
    specificMatchday: options.specificMatchday
  }, supabase);

  // 3. Update team's last synced timestamp
  if (result.success) {
    await supabase
      .from('teams')
      .update({ ffcv_last_synced_at: new Date().toISOString() })
      .eq('id', teamId);

    // Propagar solo si no se ha solicitado posponerla al final del lote
    if (!options.skipPropagation) {
      try {
        await propagateFfcvMatchesToClubPartidos(supabase);
      } catch (e: any) {
        console.warn('[syncTeamFFCV] Error propagating to club partidos:', e);
      }
    }
  }

  return result;
}

/**
 * Batch synchronization for all configured FFCV teams in the application.
 * Groups by unique FFCV group (season + competition + group) to avoid redundant requests.
 */
export async function syncAllConfiguredFFCVTeams(
  options: { syncAllMatchdays?: boolean; specificMatchday?: number; braveOnly?: boolean } = {},
  customSupabaseClient?: any
): Promise<FFCVBatchSyncResult> {
  const supabase = customSupabaseClient || createAdminClient();

  // 1. Query all teams with FFCV configuration belonging to active seasons
  const { data: teams, error: teamsErr } = await supabase
    .from('teams')
    .select(`
      id, name, ffcv_season_id, ffcv_competition_id, ffcv_group_id, ffcv_team_id, ffcv_url, season_id,
      season:seasons!inner ( id, is_active )
    `)
    .not('ffcv_group_id', 'is', null)
    .not('ffcv_season_id', 'is', null)
    .not('ffcv_competition_id', 'is', null)
    .eq('season.is_active', true);

  if (teamsErr) {
    throw new Error(`Failed to query configured FFCV teams: ${teamsErr.message}`);
  }

  const configuredTeams = teams || [];
  const groupMap = new Map<string, { seasonId: string; competitionId: string; groupId: string; teamIds: string[] }>();

  for (const t of configuredTeams) {
    if (!t.ffcv_season_id || !t.ffcv_competition_id || !t.ffcv_group_id) continue;
    const key = `${t.ffcv_season_id}_${t.ffcv_competition_id}_${t.ffcv_group_id}`;
    if (!groupMap.has(key)) {
      groupMap.set(key, {
        seasonId: t.ffcv_season_id,
        competitionId: t.ffcv_competition_id,
        groupId: t.ffcv_group_id,
        teamIds: [t.id]
      });
    } else {
      groupMap.get(key)!.teamIds.push(t.id);
    }
  }

  const groupResults: FFCVBatchSyncResult['groupResults'] = [];
  let totalStandings = 0;
  let totalMatches = 0;
  let groupsSuccess = 0;
  let groupsFailed = 0;

  // 2. Process each unique group once (prioritizing ultra-fast Apúntamelo groups first)
  const { isApuntameloTeam, syncApuntameloTeam } = await import('../apuntamelo/sync');
  const sortedGroupEntries = Array.from(groupMap.entries())
    .filter(([, groupInfo]) => {
      if (!options.braveOnly) return true;
      const sampleTeam = configuredTeams.find((t: any) => t.id === groupInfo.teamIds[0]);
      return Boolean(sampleTeam && isApuntameloTeam(sampleTeam));
    })
    .sort((a, b) => {
      const teamA = configuredTeams.find((t: any) => t.id === a[1].teamIds[0]);
      const teamB = configuredTeams.find((t: any) => t.id === b[1].teamIds[0]);
      const aIsAp = teamA && isApuntameloTeam(teamA) ? 1 : 0;
      const bIsAp = teamB && isApuntameloTeam(teamB) ? 1 : 0;
      return bIsAp - aIsAp;
    });

  for (const [key, groupInfo] of sortedGroupEntries) {
    try {
      let syncRes: FFCVSyncResult;
      const sampleTeam = configuredTeams.find((t: any) => t.id === groupInfo.teamIds[0]);
      
      if (sampleTeam && isApuntameloTeam(sampleTeam)) {
        syncRes = await syncApuntameloTeam(groupInfo.teamIds[0], supabase);
      } else {
        syncRes = await syncGroupFFCV({
          seasonId: groupInfo.seasonId,
          competitionId: groupInfo.competitionId,
          groupId: groupInfo.groupId,
          syncAllMatchdays: options.syncAllMatchdays,
          specificMatchday: options.specificMatchday
        }, supabase);
      }

      if (syncRes.success) {
        groupsSuccess++;
        totalStandings += syncRes.standingsInsertedOrUpdated;
        totalMatches += syncRes.matchesInsertedOrUpdated;

        // Update last synced at for all teams in this group
        const nowIso = new Date().toISOString();
        await supabase
          .from('teams')
          .update({ ffcv_last_synced_at: nowIso })
          .in('id', groupInfo.teamIds);

        groupResults.push({
          groupKey: key,
          seasonId: groupInfo.seasonId,
          competitionId: groupInfo.competitionId,
          groupId: groupInfo.groupId,
          teamIds: groupInfo.teamIds,
          result: syncRes
        });
      } else {
        groupsFailed++;
        groupResults.push({
          groupKey: key,
          seasonId: groupInfo.seasonId,
          competitionId: groupInfo.competitionId,
          groupId: groupInfo.groupId,
          teamIds: groupInfo.teamIds,
          result: syncRes,
          error: (syncRes.errors || []).join('; ')
        });
      }
    } catch (err: any) {
      groupsFailed++;
      groupResults.push({
        groupKey: key,
        seasonId: groupInfo.seasonId,
        competitionId: groupInfo.competitionId,
        groupId: groupInfo.groupId,
        teamIds: groupInfo.teamIds,
        error: err.message || 'Unexpected sync error'
      });
    }
  }

  // 3. Propagate updated scores, statuses, dates, and times to the application's 'partidos' table
  try {
    await propagateFfcvMatchesToClubPartidos(supabase);
  } catch (bridgeErr: any) {
    console.error('[syncAllConfiguredFFCVTeams] Error propagating to club partidos:', bridgeErr);
  }

  return {
    success: groupsFailed === 0,
    timestamp: new Date().toISOString(),
    totalTeamsConfigured: configuredTeams.length,
    uniqueGroupsCount: groupMap.size,
    groupsProcessed: groupMap.size,
    groupsSuccess,
    groupsFailed,
    totalStandingsUpdated: totalStandings,
    totalMatchesUpdated: totalMatches,
    groupResults
  };
}


function normalizeMatchRivalName(name: string): string {
  return (name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(c\.?d\.?|c\.?f\.?|u\.?d\.?|f\.?c\.?|a\.?d\.?|club|deportivo|deportiva|futbol|sad|s\.a\.d\.|at\.?|atletico|atletic)\b/gi, '')
    .replace(/['"“”‘’]/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Propagates updated matches from ffcv_matches into the internal partidos table
 * for the active season. This keeps family portals, calendar views, and match reports
 * synchronized with official FFCV scores, statuses, dates, and kick-off times.
 */
export async function propagateFfcvMatchesToClubPartidos(customSupabaseClient?: any): Promise<number> {
  const supabase = customSupabaseClient || createAdminClient();

  // 1. Get active season
  const { data: activeSeason, error: seasonErr } = await supabase
    .from('seasons')
    .select('id, name')
    .eq('is_active', true)
    .single();

  if (seasonErr || !activeSeason) {
    console.warn('[propagateFfcvMatchesToClubPartidos] No active season found.');
    return 0;
  }

  // 2. Fetch matches from 'partidos' for this active season
  const { data: clubPartidos, error: cpErr } = await supabase
    .from('partidos')
    .select('id, rival_nombre, fecha_hora, hora_citacion, lugar, estado, resultado_propio, resultado_rival, acta_oficial_url, equipo_id, teams(name, ffcv_team_id, ffcv_group_id)')
    .eq('season_id', activeSeason.id);

  if (cpErr || !clubPartidos || clubPartidos.length === 0) {
    return 0;
  }

  // 3. Fetch corresponding FFCV matches for active season 26/27 (excluding historical season 21)
  // Query per club group to prevent Supabase PostgREST default 1000-row limit truncation (>1200 matches across club groups)
  const clubGroupIds = Array.from(new Set(
    clubPartidos
      .map((cp: any) => (cp.teams as any)?.ffcv_group_id)
      .filter(Boolean)
  ));

  let ffcvMatches: any[] = [];
  if (clubGroupIds.length > 0) {
    const groupResponses = await Promise.all(
      clubGroupIds.map(gid =>
        supabase
          .from('ffcv_matches')
          .select('ffcv_match_id, ffcv_group_id, matchday, match_date, match_time, home_team_name, away_team_name, home_team_ffcv_id, away_team_ffcv_id, home_score, away_score, status, pitch_name, raw_data')
          .eq('ffcv_group_id', gid)
          .neq('ffcv_season_id', '21')
          .eq('ffcv_season_id', '22')
          .limit(1000)
      )
    );

    for (const res of groupResponses) {
      if (!res.error && res.data) {
        ffcvMatches.push(...res.data);
      }
    }
  }

  if (ffcvMatches.length === 0) {
    return 0;
  }

  let updatedCount = 0;

  for (const pm of clubPartidos) {
    const team = pm.teams as any;
    const teamGroupId = team?.ffcv_group_id;
    const teamFfcvId = team?.ffcv_team_id;

    // Helper: verify that an FFCV match belongs to Sporting Saladar / our team
    const isOurMatch = (f: any) => {
      const h = (f.home_team_name || '').toLowerCase();
      const a = (f.away_team_name || '').toLowerCase();
      const isHome = (teamFfcvId && String(f.home_team_ffcv_id) === String(teamFfcvId)) || h.includes('saladar');
      const isAway = (teamFfcvId && String(f.away_team_ffcv_id) === String(teamFfcvId)) || a.includes('saladar');
      return isHome || isAway;
    };

    // A. Match by acta_oficial_url containing ffcv_match_id (STRICT: must involve our club and group)
    let fm = ffcvMatches.find((f: any) => {
      if (!isOurMatch(f)) return false;
      if (teamGroupId && f.ffcv_group_id && f.ffcv_group_id !== teamGroupId) return false;
      return pm.acta_oficial_url && (
        pm.acta_oficial_url.includes(String(f.ffcv_match_id)) ||
        pm.acta_oficial_url.includes(`CodPartido=${f.ffcv_match_id}`)
      );
    });

    // A2. DETECCIÓN DE PARTIDO REPROGRAMADO / NUEVO ACTA:
    // Si el partido emparejado por URL está suspendido o aplazado en FFCV, o si no se encontró por URL,
    // buscar si la FFCV ha generado un nuevo registro de partido (nuevo CodPartido) para este encuentro reprogramado.
    // (Novanet genera un nuevo CodPartido cuando un partido suspendido se disputa oficialmente).
    const isOldSuspendedFfcvMatch = fm && (fm.status === 'suspended' || fm.status === 'postponed');
    if (!fm || isOldSuspendedFfcvMatch) {
      const pRivalNorm = normalizeMatchRivalName(pm.rival_nombre || '');
      const pDate = pm.fecha_hora ? new Date(pm.fecha_hora) : null;

      const replacementFm = ffcvMatches.find((f: any) => {
        if (!isOurMatch(f)) return false;
        if (teamGroupId && f.ffcv_group_id && f.ffcv_group_id !== teamGroupId) return false;
        if (fm && String(f.ffcv_match_id) === String(fm.ffcv_match_id)) return false;

        const isSaladarHome = (teamFfcvId && String(f.home_team_ffcv_id) === String(teamFfcvId)) || (f.home_team_name || '').toLowerCase().includes('saladar');
        const fRival = isSaladarHome ? f.away_team_name : f.home_team_name;
        const fRivalNorm = normalizeMatchRivalName(fRival || '');
        if (!pRivalNorm || !fRivalNorm) return false;

        const rivalsMatch = pRivalNorm === fRivalNorm || pRivalNorm.includes(fRivalNorm) || fRivalNorm.includes(pRivalNorm);
        if (!rivalsMatch) return false;

        // Condición 1: Fecha coincide estrechamente con la fecha programada en el club (+/- 2 días)
        if (pDate && f.match_date) {
          const fDate = new Date(f.match_date);
          const diffDays = Math.abs((pDate.getTime() - fDate.getTime()) / (1000 * 60 * 60 * 24));
          if (diffDays <= 2) return true;
        }

        // Condición 2: Misma jornada oficial y el partido sustituto ya ha sido disputado (played)
        if (fm && fm.matchday && f.matchday && Number(fm.matchday) === Number(f.matchday) && f.status === 'played') {
          return true;
        }

        return false;
      });

      if (replacementFm) {
        fm = replacementFm;
      }
    }

    // B. Fallback: match by team group and rival name similarity with strict date proximity
    if (!fm && team?.name) {
      const pRivalNorm = normalizeMatchRivalName(pm.rival_nombre || '');
      const pDate = pm.fecha_hora ? new Date(pm.fecha_hora) : null;

      fm = ffcvMatches.find((f: any) => {
        // CRITICAL GUARD: Never match a match between third-party clubs
        if (!isOurMatch(f)) return false;

        // Must belong to same group if group configured
        if (teamGroupId && f.ffcv_group_id && f.ffcv_group_id !== teamGroupId) return false;

        // Strict date guard: never match matches further than 7 days apart
        if (pDate && f.match_date) {
          const fDate = new Date(f.match_date);
          const diffDays = Math.abs((pDate.getTime() - fDate.getTime()) / (1000 * 60 * 60 * 24));
          if (diffDays > 7) return false;
        }

        const isSaladarHome = (teamFfcvId && String(f.home_team_ffcv_id) === String(teamFfcvId)) || (f.home_team_name || '').toLowerCase().includes('saladar');
        const fRival = isSaladarHome ? f.away_team_name : f.home_team_name;
        const fRivalNorm = normalizeMatchRivalName(fRival || '');
        if (!pRivalNorm || !fRivalNorm) return false;

        if (pRivalNorm === fRivalNorm) return true;
        if (pRivalNorm.includes(fRivalNorm) || fRivalNorm.includes(pRivalNorm)) return true;

        const GENERIC_RIVAL_WORDS = [
          'del', 'los', 'las', 'san', 'orihuela', 'torrevieja', 'almoradi', 'elche',
          'alicante', 'vega', 'baja', 'playas', 'racing', 'atletic', 'union', 'promesas', 'sporting'
        ];
        const wordsA = pRivalNorm.split(' ').filter((w: string) => w.length > 2 && !GENERIC_RIVAL_WORDS.includes(w));
        const wordsB = fRivalNorm.split(' ').filter((w: string) => w.length > 2 && !GENERIC_RIVAL_WORDS.includes(w));
        return wordsA.length > 0 && wordsA.some((w: string) => wordsB.includes(w));
      });
    }

    if (!fm) continue;

    const isSaladarHome = (teamFfcvId && String(fm.home_team_ffcv_id) === String(teamFfcvId)) || (fm.home_team_name || '').toLowerCase().includes('saladar');
    const isOpponentRetired = fm.raw_data && (
      (isSaladarHome && (String(fm.raw_data.retirado_visitante) === '1' || fm.raw_data.retirado_visitante === 1)) ||
      (!isSaladarHome && (String(fm.raw_data.retirado_local) === '1' || fm.raw_data.retirado_local === 1))
    );
    const isPlayed = fm.status === 'played' || (fm.home_score !== null && fm.away_score !== null);
    const isSuspended = fm.status === 'suspended';
    const isPostponed = fm.status === 'postponed';
    const sportingScore = isSaladarHome ? fm.home_score : fm.away_score;
    const rivalScore = isSaladarHome ? fm.away_score : fm.home_score;

    const clubDateStr = pm.fecha_hora ? new Date(pm.fecha_hora).toISOString().split('T')[0] : '';
    const ffcvDateStr = fm.match_date ? new Date(fm.match_date).toISOString().split('T')[0] : '';
    const isRescheduledByClub = Boolean(clubDateStr && ffcvDateStr && clubDateStr !== ffcvDateStr);

    const updates: Record<string, any> = {};

    // 0. Caso RIVAL RETIRADO DE LA COMPETICIÓN (Jornada de descanso)
    if (isOpponentRetired && !isPlayed) {
      if (pm.estado !== 'Descanso' || pm.resultado_propio !== null || pm.resultado_rival !== null) {
        updates.estado = 'Descanso';
        updates.resultado_propio = null;
        updates.resultado_rival = null;
      }
    }
    // 1. Caso PARTIDO JUGADO / FINALIZADO (o EN CURSO si el acta no está cerrada y sigue en franja horaria)
    else if (isPlayed) {
      const matchStartMs = pm.fecha_hora ? new Date(pm.fecha_hora).getTime() : NaN;
      const isWithinLiveWindow =
        !Number.isNaN(matchStartMs) &&
        now.getTime() >= matchStartMs - 15 * 60 * 1000 &&
        now.getTime() <= matchStartMs + 135 * 60 * 1000;
      const targetEstado = !fm.is_closed && isWithinLiveWindow ? 'En Curso' : 'Finalizado';

      if (pm.estado !== targetEstado || pm.resultado_propio !== sportingScore || pm.resultado_rival !== rivalScore) {
        updates.estado = targetEstado;
        updates.resultado_propio = sportingScore;
        updates.resultado_rival = rivalScore;
      }
    } 
    // 2. Caso PARTIDO SUSPENDIDO
    else if (isSuspended) {
      if (isRescheduledByClub) {
        // El club ya ha reprogramado el partido a una fecha distinta (ej. suspendido que se juega hoy).
        // No forzamos 'Suspendido' en la nueva fecha programada.
        if (pm.estado === 'Suspendido') {
          updates.estado = 'Programado';
        }
      } else {
        if (pm.estado !== 'Suspendido' || pm.resultado_propio !== null || pm.resultado_rival !== null) {
          updates.estado = 'Suspendido';
          updates.resultado_propio = null;
          updates.resultado_rival = null;
        }
      }
    } 
    // 3. Caso PARTIDO APLAZADO
    else if (isPostponed) {
      if (isRescheduledByClub) {
        // El club ya ha reprogramado el partido a una fecha distinta.
        if (pm.estado === 'Aplazado') {
          updates.estado = 'Programado';
        }
      } else {
        if (pm.estado !== 'Aplazado' || pm.resultado_propio !== null || pm.resultado_rival !== null) {
          updates.estado = 'Aplazado';
          updates.resultado_propio = null;
          updates.resultado_rival = null;
        }
      }
    } 
    // 4. Caso PARTIDO NO DISPUTADO / PROGRAMADO (si en FFCV está programado o no se ha jugado aún)
    else if (!isPlayed && !isSuspended && !isPostponed) {
      const matchDateMs = pm.fecha_hora ? new Date(pm.fecha_hora).getTime() : 0;
      const isFutureMatch = matchDateMs > Date.now();
      const hasNoScores = pm.resultado_propio === null && pm.resultado_rival === null;

      // Si el partido estaba erróneamente en Finalizado (sin resultados o con fecha futura), o reprogramado tras suspensión/aplazamiento
      if (pm.estado === 'Suspendido' || pm.estado === 'Aplazado' || (pm.estado === 'Finalizado' && (isFutureMatch || hasNoScores))) {
        updates.estado = 'Programado';
        updates.resultado_propio = null;
        updates.resultado_rival = null;
      }
    }

    // Check date and time updates if published by FFCV
    if (fm.match_date && fm.match_time) {
      // Si el partido está suspendido o aplazado en FFCV y el club ya lo reprogramó a una fecha diferente,
      // no sobreescribir la nueva fecha con la fecha antigua de la suspensión federativa.
      if (!isRescheduledByClub || (!isSuspended && !isPostponed)) {
        const ffcvIso = formatSpainDateTimeToIso(fm.match_date, fm.match_time);
        if (ffcvIso) {
          const currentMs = new Date(pm.fecha_hora).getTime();
          const ffcvMs = new Date(ffcvIso).getTime();
          if (!isNaN(ffcvMs) && Math.abs(currentMs - ffcvMs) > 60000) {
            updates.fecha_hora = ffcvIso;
            // Recalcular hora de citación automáticamente (60 minutos antes del inicio oficial)
            updates.hora_citacion = new Date(ffcvMs - 60 * 60 * 1000).toISOString();
          }
        }
      }
    }

    // Si falta la hora de citación y tenemos fecha_hora, asignarla por defecto a 1h antes
    if (!pm.hora_citacion && (updates.fecha_hora || pm.fecha_hora) && !updates.hora_citacion) {
      const baseIso = updates.fecha_hora || pm.fecha_hora;
      const baseMs = new Date(baseIso).getTime();
      if (!isNaN(baseMs)) {
        updates.hora_citacion = new Date(baseMs - 60 * 60 * 1000).toISOString();
      }
    }

    // Set or update acta_oficial_url if missing OR if a replacement match has a newer ffcv_match_id
    const isNewCodPartido = Boolean(fm.ffcv_match_id && pm.acta_oficial_url && !pm.acta_oficial_url.includes(String(fm.ffcv_match_id)));
    if ((!pm.acta_oficial_url || isNewCodPartido) && fm.ffcv_match_id) {
      const isBraveMatch =
        isApuntameloTeam(team) ||
        teamGroupId === '4623' ||
        teamGroupId === '4624' ||
        (pm.acta_oficial_url && pm.acta_oficial_url.includes('apuntamelo.com'));
      updates.acta_oficial_url = isBraveMatch
        ? `https://apuntamelo.com/partido/${fm.ffcv_match_id}`
        : `https://ffcv.es/dep/actas?CodPartido=${fm.ffcv_match_id}`;
    }

    if (Object.keys(updates).length > 0) {
      const { error: upErr } = await supabase
        .from('partidos')
        .update(updates)
        .eq('id', pm.id);

      if (!upErr) {
        updatedCount++;

        // Si el estado ha cambiado a Suspendido o Aplazado, notificar a las familias y jugadores del equipo
        if ((updates.estado === 'Suspendido' || updates.estado === 'Aplazado') && pm.estado !== updates.estado) {
          try {
            const { data: teamPlayers } = await supabase
              .from('players')
              .select('id, user_id, first_name, last_name, player_tutors(tutor_id)')
              .eq('team_id', pm.equipo_id)
              .eq('is_active', true);

            const targetUserIds = new Set<string>();
            (teamPlayers || []).forEach((p: any) => {
              if (p.user_id) targetUserIds.add(p.user_id);
              (p.player_tutors || []).forEach((pt: any) => {
                if (pt.tutor_id) targetUserIds.add(pt.tutor_id);
              });
            });

            const matchDateObj = new Date(updates.fecha_hora || pm.fecha_hora);
            const formattedDate = !isNaN(matchDateObj.getTime())
              ? matchDateObj.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
              : 'próximamente';
            const teamName = (pm.teams as any)?.name || 'Sporting Saladar';
            const statusLabel = updates.estado;
            const reasonText = fm.status_reason ? ` por motivo: "${fm.status_reason}"` : '';
            const title = `⚠️ Partido ${statusLabel}: ${teamName} vs ${pm.rival_nombre}`;
            const content = `El partido programado para el ${formattedDate} contra ${pm.rival_nombre} ha sido ${statusLabel.toLowerCase()}${reasonText}. Consulta la app para más detalles.`;

            for (const uId of targetUserIds) {
              await NotificationService.dispatch({
                userId: uId,
                type: 'GENERAL_ALERT',
                title,
                content,
                link: `/dashboard/matches/${pm.id}`,
                channels: ['PUSH', 'IN_APP', 'EMAIL'],
                idempotencyKey: `match_status_change:${pm.id}:${statusLabel}:${uId}`,
              }).catch((notifErr) => {
                console.warn('[propagateFfcvMatchesToClubPartidos] Error enviando notificación:', notifErr);
              });
            }
          } catch (notifErr) {
            console.warn('[propagateFfcvMatchesToClubPartidos] Error al preparar aviso de suspensión:', notifErr);
          }
        }

        // Keep linked team_events synchronized if date or time changed
        if (updates.fecha_hora && fm.match_date && fm.match_time) {
          const normTime = fm.match_time.length === 5 ? `${fm.match_time}:00` : fm.match_time;
          await supabase
            .from('team_events')
            .update({
              date: fm.match_date,
              start_time: normTime
            })
            .eq('team_id', pm.equipo_id)
            .eq('event_type', 'Partido')
            .ilike('title', `%${pm.rival_nombre}%`);
        }
      } else {
        console.warn(`[propagateFfcvMatchesToClubPartidos] Error updating partido ${pm.id}:`, upErr.message);
      }
    }

    // Auto-sync acta details (cards, minutes, goals, lineup, match_events) if FFCV match is played
    const isBraveTeamMatch =
      isApuntameloTeam(team) ||
      teamGroupId === '4623' ||
      teamGroupId === '4624' ||
      (pm.acta_oficial_url && pm.acta_oficial_url.includes('apuntamelo.com'));

    if (isPlayed && fm.ffcv_match_id && !isBraveTeamMatch) {
      try {
        const [{ data: existingConvs }, { count: officialEventsCount }] = await Promise.all([
          supabase
            .from('convocatorias')
            .select('id, goals, goles, minutes_played, minutos_jugados')
            .eq('partido_id', pm.id),
          supabase
            .from('match_events')
            .select('id', { count: 'exact', head: true })
            .eq('partido_id', pm.id)
            .or('notas.ilike.[LOCAL]%,notas.ilike.[VISITANTE]%')
        ]);

        const convList = existingConvs || [];
        const hasAnyMinutes = convList.some(
          (c: any) => (Number(c.minutes_played) || Number(c.minutos_jugados) || 0) > 0
        );
        const totalConvGoals = convList.reduce(
          (sum: number, c: any) => sum + (Number(c.goals ?? c.goles) || 0),
          0
        );
        const expectedOwnGoals = Number(sportingScore) || 0;
        const expectedTotalGoals = expectedOwnGoals + (Number(rivalScore) || 0);

        const justFinalized = updates.estado === 'Finalizado';
        const missingMinutes = convList.length === 0 || !hasAnyMinutes;
        const missingOwnGoals = expectedOwnGoals > 0 && totalConvGoals === 0;
        const missingOfficialEvents = expectedTotalGoals > 0 && (!officialEventsCount || officialEventsCount === 0);

        if (justFinalized || missingMinutes || missingOwnGoals || missingOfficialEvents) {
          await syncFFCVActaToConvocatorias(String(fm.ffcv_match_id), undefined, supabase);
        }
      } catch (actaErr) {
        console.warn(`[propagateFfcvMatchesToClubPartidos] Error auto-syncing acta for ${fm.ffcv_match_id}:`, actaErr);
      }
    }
  }

  return updatedCount;
}


/**
 * Detects matches in the active season that finished within the post-match window
 * (between ~45 minutes and 14 hours after kick-off) and synchronizes them
 * with official FFCV / Apúntamelo scoreboards, electronic match reports (actas),
 * player minutes, and events.
 */
export async function syncRecentlyFinishedMatches(
  customSupabaseClient?: any,
  options?: { skipPropagation?: boolean }
): Promise<{
  success: boolean;
  checkedCount: number;
  matchesToSyncCount: number;
  teamsSynced: string[];
  errors?: string[];
}> {
  const supabase = customSupabaseClient || createAdminClient();
  const errors: string[] = [];
  const teamsSynced: string[] = [];

  // 1. Get active season
  const { data: activeSeason, error: seasonErr } = await supabase
    .from('seasons')
    .select('id, name')
    .eq('is_active', true)
    .single();

  if (seasonErr || !activeSeason) {
    return {
      success: false,
      checkedCount: 0,
      matchesToSyncCount: 0,
      teamsSynced: [],
      errors: ['No active season found']
    };
  }

  // 2. Fetch matches from 'partidos' scheduled within the last 24 hours
  const now = new Date();
  const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const nowIso = now.toISOString();

  const { data: recentPartidos, error: pErr } = await supabase
    .from('partidos')
    .select(`
      id, rival_nombre, fecha_hora, estado, resultado_propio, resultado_rival, acta_oficial_url,
      equipo_id,
      team:teams!inner ( id, name, ffcv_last_synced_at, ffcv_group_id, ffcv_season_id, ffcv_competition_id, ffcv_url )
    `)
    .eq('season_id', activeSeason.id)
    .gte('fecha_hora', twentyFourHoursAgo)
    .lte('fecha_hora', nowIso);

  if (pErr) {
    return {
      success: false,
      checkedCount: 0,
      matchesToSyncCount: 0,
      teamsSynced: [],
      errors: [pErr.message]
    };
  }

  const partidosList = recentPartidos || [];
  const { isApuntameloTeam, syncApuntameloTeam } = await import('../apuntamelo/sync');

  const teamsToSync = new Map<string, { team: any }>();

  for (const partido of partidosList) {
    const team = (partido as any).team;
    if (!partido.fecha_hora || !team) continue;

    const matchStart = new Date(partido.fecha_hora);
    const durationMinutes = getOfficialMatchDuration(team.name);
    const breakMinutes = 15;
    const matchEndMs = matchStart.getTime() + (durationMinutes + breakMinutes) * 60 * 1000;
    
    // Post-match sync threshold: 45 minutes after match regulation end (~1 hour after whistle)
    const postMatchSyncThresholdMs = matchEndMs + 45 * 60 * 1000;

    // Check if we have passed the 45-60 min post-match threshold
    if (now.getTime() >= postMatchSyncThresholdMs) {
      const lastSyncedMs = team.ffcv_last_synced_at
        ? new Date(team.ffcv_last_synced_at).getTime()
        : 0;

      const matchNotFinalized = partido.estado !== 'Finalizado';
      const notSyncedAfterMatch = lastSyncedMs < postMatchSyncThresholdMs;

      if (matchNotFinalized || notSyncedAfterMatch) {
        teamsToSync.set(team.id, { team });
      }
    }
  }

  const matchesToSyncCount = teamsToSync.size;

  for (const [teamId, { team }] of Array.from(teamsToSync.entries())) {
    try {
      if (isApuntameloTeam(team)) {
        await syncApuntameloTeam(teamId, supabase);
      } else {
        await syncTeamFFCV(teamId, { syncAllMatchdays: false, skipPropagation: true }, supabase);
      }
      teamsSynced.push(team.name);
    } catch (err: any) {
      errors.push(`Error syncing team ${team.name} (${teamId}): ${err.message}`);
    }
  }

  // Si no se especificó skipPropagation, propagar a 'partidos' los cambios detectados
  if (teamsSynced.length > 0 && !options?.skipPropagation) {
    try {
      await propagateFfcvMatchesToClubPartidos(supabase);
    } catch (e: any) {
      errors.push(`Error in propagateFfcvMatchesToClubPartidos: ${e.message}`);
    }
  }

  return {
    success: errors.length === 0,
    checkedCount: partidosList.length,
    matchesToSyncCount,
    teamsSynced,
    errors: errors.length > 0 ? errors : undefined
  };
}
