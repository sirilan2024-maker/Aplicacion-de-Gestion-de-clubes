'use client';

const DEFAULT_PROXY_URL = 'https://apuntamelo-proxy.sirilan2024.workers.dev';
const MAX_PAYLOAD_BYTES = 850_000; // Seguro bajo el límite de 1 MB de Next.js Server Actions
const RECENT_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
const AUTO_SYNC_COOLDOWN_MS = 30 * 60 * 1000; // Cooldown global de 30 minutos

interface BraveTeamUrls {
  teamId: string;
  ligaId: number;
  orgId: number;
  grupoId: number;
  teamApuntameloId: number;
}

const BRAVE_TEAMS: BraveTeamUrls[] = [
  {
    teamId: '7123c91a-69c1-4b94-9f85-0914dee8bbdc', // INFANTIL B
    ligaId: 4660,
    orgId: 29,
    grupoId: 4624,
    teamApuntameloId: 33431,
  },
  {
    teamId: '5633f710-7707-40d7-b812-c51a44b90d9e', // CADETE B
    ligaId: 4659,
    orgId: 29,
    grupoId: 4623,
    teamApuntameloId: 33383,
  },
];

export function getBraveTeamIdFromGroup(ffcvGroupId?: string | null): string | null {
  if (!ffcvGroupId) return null;
  const match = BRAVE_TEAMS.find((t) => String(t.grupoId) === String(ffcvGroupId));
  return match ? match.teamId : null;
}

/**
 * Comprueba si procede lanzar una auto-sincronización silenciosa en segundo plano
 * respetando un cooldown global de 30 minutos (según updated_at en BD) y un bloqueo
 * en sessionStorage para evitar ejecuciones duplicadas en la misma pestaña.
 */
export function shouldAutoSyncBrave(
  lastUpdatedIso?: string | null,
  teamId?: string | null
): boolean {
  if (!teamId || typeof window === 'undefined') return false;
  const isBrave = BRAVE_TEAMS.some((t) => t.teamId === teamId);
  if (!isBrave) return false;

  const now = Date.now();
  if (lastUpdatedIso) {
    const lastMs = new Date(lastUpdatedIso).getTime();
    if (!Number.isNaN(lastMs) && now - lastMs < AUTO_SYNC_COOLDOWN_MS) {
      return false;
    }
  }

  const lockKey = `brave_autosync_ts_${teamId}`;
  try {
    const lastLocal = Number(window.sessionStorage.getItem(lockKey) || '0');
    if (lastLocal > 0 && now - lastLocal < AUTO_SYNC_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(lockKey, String(now));
  } catch {
    // Ignore storage errors in private mode
  }

  return true;
}

async function fetchProxyJson(targetUrl: string): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const proxyUrl = `${DEFAULT_PROXY_URL}?url=${encodeURIComponent(targetUrl)}`;
    const res = await fetch(proxyUrl, {
      headers: { Accept: 'application/json, text/plain, */*' },
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const text = (await res.text()).trim();
    if (!text || text.startsWith('<')) return null;
    return JSON.parse(text);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pre-descarga en el navegador del usuario (IP en España) los JSON de Liga Brave
 * a través del Cloudflare Worker Proxy para enviarlos a la Server Action de sincronización.
 * Si el equipo no es de Liga Brave, devuelve {} inmediatamente sin hacer peticiones.
 */
export async function prefetchApuntameloCacheClient(
  teamId?: string | null
): Promise<Record<string, any>> {
  const targets =
    teamId && teamId !== 'all'
      ? BRAVE_TEAMS.filter((t) => t.teamId === teamId)
      : BRAVE_TEAMS;

  if (targets.length === 0) return {};

  const cache: Record<string, any> = {};
  let approxBytes = 64;

  const tryAdd = (url: string, data: any): boolean => {
    if (data === null || data === undefined) return false;
    const bytes = url.length + JSON.stringify(data).length + 16;
    if (approxBytes + bytes > MAX_PAYLOAD_BYTES) return false;
    cache[url] = data;
    approxBytes += bytes;
    return true;
  };

  // 1. Prioridad máxima: clasificación y partidos por jornada de cada equipo
  const recentSaladarMatchIds: string[] = [];
  const nowMs = Date.now();

  await Promise.all(
    targets.map(async (t) => {
      const clasUrl = `https://apuntamelo.com/obtenerClasificacion?id=${t.ligaId}`;
      const matchesUrl = `https://apuntamelo.com/obtenerPartidosPorJornada?organizacion=${t.orgId}&grupo=${t.grupoId}`;
      const infoUrl = `https://apuntamelo.com/obtenerInfoEquipo?equipo=${t.teamApuntameloId}`;

      const [clasData, matchesData, infoData] = await Promise.all([
        fetchProxyJson(clasUrl),
        fetchProxyJson(matchesUrl),
        fetchProxyJson(infoUrl),
      ]);

      tryAdd(clasUrl, clasData);
      if (tryAdd(matchesUrl, matchesData) && Array.isArray(matchesData)) {
        for (const m of matchesData) {
          if (m.Goles_A !== null && m.Goles_B !== null && m.Goles_A !== undefined && m.Goles_B !== undefined) {
            const mDateMs = m.Fecha ? new Date(m.Fecha).getTime() : 0;
            const fkA = Number(m.FK_EquipoLiga_A || 0);
            const fkB = Number(m.FK_EquipoLiga_B || 0);
            if (
              mDateMs > 0 &&
              nowMs - mDateMs <= RECENT_DAYS_MS &&
              (fkA === t.teamApuntameloId || fkB === t.teamApuntameloId)
            ) {
              recentSaladarMatchIds.push(String(m.Id));
            }
          }
        }
      }
      tryAdd(infoUrl, infoData);
    })
  );

  // 2. Si queda margen bajo 850 KB, incluir detalles de partidos recientes del Saladar
  for (const mid of recentSaladarMatchIds) {
    if (approxBytes > MAX_PAYLOAD_BYTES - 50_000) break;
    const u = `https://apuntamelo.com/obtenerInfoPartido?id=${mid}`;
    const d = await fetchProxyJson(u);
    tryAdd(u, d);
  }

  return cache;
}

/**
 * Pre-descarga en el navegador del usuario (IP en España) los datos en directo
 * de un partido concreto de Liga Brave (solo si está dentro de la ventana live: -2h a +14h).
 */
export async function prefetchApuntameloLiveMatchClient(
  actaOficialUrl?: string | null,
  fechaHora?: string | null
): Promise<Record<string, any> | undefined> {
  if (!actaOficialUrl || typeof actaOficialUrl !== 'string') return undefined;
  const idMatch = actaOficialUrl.match(/apuntamelo\.com\/partido\/(\d+)/i);
  if (!idMatch) return undefined;

  if (fechaHora) {
    const matchMs = new Date(fechaHora).getTime();
    if (!Number.isNaN(matchMs)) {
      const diffHours = (Date.now() - matchMs) / (1000 * 60 * 60);
      if (diffHours < -2 || diffHours > 14) return undefined;
    }
  }

  const mid = idMatch[1];
  const urls = [
    `https://apuntamelo.com/obtenerInfoPartido?id=${mid}`,
    `https://apuntamelo.com/obtenerNoticiasPartido?id=${mid}`,
    `https://apuntamelo.com/obtenerGolesPartidoA?id=${mid}`,
    `https://apuntamelo.com/obtenerGolesPartidoB?id=${mid}`,
  ];

  const results = await Promise.all(urls.map((u) => fetchProxyJson(u)));
  const cache: Record<string, any> = {};
  urls.forEach((u, i) => {
    if (results[i] !== null && results[i] !== undefined) {
      cache[u] = results[i];
    }
  });

  return Object.keys(cache).length > 0 ? cache : undefined;
}
