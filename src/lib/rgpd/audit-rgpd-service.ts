/**
 * Servicio de Auditoría RGPD (Solo Lectura) — Gestión -> Auditoría RGPD
 *
 * Garantías de seguridad:
 * - Acceso exclusivo a Presidencia y perfiles administrativos expresamente autorizados.
 * - Denegación explícita a entrenadores, familias, jugadores, personal clínico y usuarios ordinarios.
 * - Aislamiento estricto por club_id.
 * - Solo lectura del historial (cero mutaciones ni borrados).
 * - Cero exposición de respuestas clínicas, Hooper, RPE ni mediciones antropométricas.
 */

export const AUDIT_RGPD_ALLOWED_ROLES = new Set([
  'admin',
  'administrador',
  'presidente',
  'presidencia',
  'secretaria',
  'secretario',
  'directiva',
  'superadmin',
]);

export const AUDIT_RGPD_PURPOSES = [
  'seguimiento_rpe_entrenamiento',
  'seguimiento_hooper_15_plus',
  'tratamiento_salud_clinica',
  'tratamiento_antropometria',
  'difusion_web',
  'difusion_redes',
] as const;

export type AuditRgpdPurpose = (typeof AUDIT_RGPD_PURPOSES)[number];

export interface AuditRgpdEventRow {
  id: string;
  clubId: string;
  playerId: string;
  playerName: string;
  teamId: string | null;
  teamName: string;
  category: string;
  seasonId: string;
  sourceTable: 'rgpd_administrative_dossier_events' | 'rgpd_consent_decisions' | 'rgpd_privacy_policy_reads';
  eventKind: 'POLICY_READ' | 'CONSENT_DECISION';
  purpose: string | null;
  decision: 'OTORGADO' | 'DENEGADO' | 'REVOCADO' | 'LEIDO';
  decidedAt: string;
  operatorUserId: string | null;
  operatorRole: string;
  documentVersion: string | null;
  documentSha256: string | null;
  accreditationId: string | null;
  representativeName: string | null;
  accreditationStatus: string | null;
  moduleEnabled: boolean | null;
}

export interface AuditRgpdFilter {
  searchName?: string;
  teamId?: string;
  category?: string;
  seasonId?: string;
  purpose?: string;
  decision?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface AuditRgpdKpis {
  totalPlayers: number;
  policyReadsConfirmed: number;
  grantsByPurpose: Record<string, number>;
  denialsByPurpose: Record<string, number>;
  totalRevocations: number;
  playersWithoutDecision: number;
  accreditedMinorRepresentations: number;
}

export interface AuditRgpdPlayerInfo {
  id: string;
  name: string;
  birthDate: string | null;
  teamId: string | null;
  teamName: string;
  category: string;
  seasonId?: string;
}

export type PurposeSummaryStatus =
  | 'OTORGADO'
  | 'DENEGADO'
  | 'REVOCADO'
  | 'NO_APLICABLE'
  | 'SIN_DECISION';

export interface PlayerRgpdSummaryRow {
  playerId: string;
  playerName: string;
  teamId: string | null;
  teamName: string;
  category: string;
  seasonId: string;
  isMinor: boolean;
  isEligibleHooper15: boolean;
  privacyStatus: 'REGISTRADA' | 'PENDIENTE';
  rpeStatus: PurposeSummaryStatus;
  hooperStatus: PurposeSummaryStatus;
  saludStatus: PurposeSummaryStatus;
  antropometriaStatus: PurposeSummaryStatus;
  imagenesStatus: PurposeSummaryStatus;
  hasPendingDecision: boolean;
  lastActivityAt: string | null;
}

export interface PlayerSummaryFilter {
  searchName?: string;
  teamId?: string;
  category?: string;
  privacyStatus?: '' | 'REGISTRADA' | 'PENDIENTE';
  purpose?: string;
  purposeDecision?: string;
  ageGroup?: '' | 'minor' | 'adult';
  onlyPending?: boolean;
}

function evalAgeFlags(birthDate: string | null, now: Date) {
  if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
    return { isMinor: true, isEligibleHooper15: false };
  }
  const [y, m, d] = birthDate.split('-').map(Number);
  const dob = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dob.getTime())) return { isMinor: true, isEligibleHooper15: false };
  const cutoff15 = new Date(Date.UTC(now.getUTCFullYear() - 15, now.getUTCMonth(), now.getUTCDate()));
  const cutoff18 = new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));
  return {
    isMinor: dob.getTime() > cutoff18.getTime(),
    isEligibleHooper15: dob.getTime() <= cutoff15.getTime(),
  };
}

export function buildPlayerRgpdSummaryRows(
  players: AuditRgpdPlayerInfo[],
  events: AuditRgpdEventRow[],
  now: Date = new Date()
): PlayerRgpdSummaryRow[] {
  const sorted = [...events].sort(
    (a, b) => new Date(b.decidedAt).getTime() - new Date(a.decidedAt).getTime()
  );

  const byPlayer = new Map<
    string,
    {
      privacyRead: boolean;
      latestByPurpose: Map<string, 'OTORGADO' | 'DENEGADO' | 'REVOCADO'>;
      lastActivityAt: string | null;
    }
  >();

  for (const ev of sorted) {
    let entry = byPlayer.get(ev.playerId);
    if (!entry) {
      entry = { privacyRead: false, latestByPurpose: new Map(), lastActivityAt: ev.decidedAt };
      byPlayer.set(ev.playerId, entry);
    }
    if (ev.eventKind === 'POLICY_READ') {
      entry.privacyRead = true;
    } else if (ev.purpose && !entry.latestByPurpose.has(ev.purpose) && ev.decision !== 'LEIDO') {
      entry.latestByPurpose.set(ev.purpose, ev.decision);
    }
  }

  return players.map((pl) => {
    const { isMinor, isEligibleHooper15 } = evalAgeFlags(pl.birthDate, now);
    const data = byPlayer.get(pl.id);
    const getStatus = (purpose: string): PurposeSummaryStatus =>
      data?.latestByPurpose.get(purpose) ?? 'SIN_DECISION';

    const rpeStatus = getStatus('seguimiento_rpe_entrenamiento');
    const hooperStatus: PurposeSummaryStatus = isEligibleHooper15
      ? getStatus('seguimiento_hooper_15_plus')
      : 'NO_APLICABLE';
    const saludStatus = getStatus('tratamiento_salud_clinica');
    const antropometriaStatus = getStatus('tratamiento_antropometria');
    const webStatus = data?.latestByPurpose.get('difusion_web');
    const redesStatus = data?.latestByPurpose.get('difusion_redes');
    const imagenesStatus: PurposeSummaryStatus = webStatus ?? redesStatus ?? 'SIN_DECISION';
    const privacyStatus: 'REGISTRADA' | 'PENDIENTE' = data?.privacyRead ? 'REGISTRADA' : 'PENDIENTE';

    const hasPendingDecision =
      privacyStatus === 'PENDIENTE' ||
      rpeStatus === 'SIN_DECISION' ||
      (isEligibleHooper15 && hooperStatus === 'SIN_DECISION') ||
      saludStatus === 'SIN_DECISION' ||
      antropometriaStatus === 'SIN_DECISION' ||
      imagenesStatus === 'SIN_DECISION';

    return {
      playerId: pl.id,
      playerName: pl.name,
      teamId: pl.teamId,
      teamName: pl.teamName,
      category: pl.category,
      seasonId: pl.seasonId || '',
      isMinor,
      isEligibleHooper15,
      privacyStatus,
      rpeStatus,
      hooperStatus,
      saludStatus,
      antropometriaStatus,
      imagenesStatus,
      hasPendingDecision,
      lastActivityAt: data?.lastActivityAt ?? null,
    };
  });
}

export function filterPlayerRgpdSummaries(
  rows: PlayerRgpdSummaryRow[],
  filter: PlayerSummaryFilter
): PlayerRgpdSummaryRow[] {
  const q = (filter.searchName || '').trim().toLowerCase();
  return rows.filter((r) => {
    if (q && !r.playerName.toLowerCase().includes(q)) return false;
    if (filter.teamId && r.teamId !== filter.teamId) return false;
    if (filter.category && r.category.toLowerCase() !== filter.category.toLowerCase()) return false;
    if (filter.privacyStatus && r.privacyStatus !== filter.privacyStatus) return false;
    if (filter.ageGroup === 'minor' && !r.isMinor) return false;
    if (filter.ageGroup === 'adult' && r.isMinor) return false;
    if (filter.onlyPending && !r.hasPendingDecision) return false;
    if (filter.purpose && filter.purposeDecision) {
      const map: Record<string, PurposeSummaryStatus> = {
        seguimiento_rpe_entrenamiento: r.rpeStatus,
        seguimiento_hooper_15_plus: r.hooperStatus,
        tratamiento_salud_clinica: r.saludStatus,
        tratamiento_antropometria: r.antropometriaStatus,
        imagenes: r.imagenesStatus,
      };
      if (map[filter.purpose] !== filter.purposeDecision) return false;
    }
    return true;
  });
}

export function isAuthorizedForRgpdAudit(input: {
  role?: string | null;
  rol?: string | null;
  isActive?: boolean | null;
}): boolean {
  if (input.isActive === false) return false;
  const r1 = (input.role || '').trim().toLowerCase();
  const r2 = (input.rol || '').trim().toLowerCase();
  return AUDIT_RGPD_ALLOWED_ROLES.has(r1) || AUDIT_RGPD_ALLOWED_ROLES.has(r2);
}

export function filterAuditRgpdEvents(
  events: AuditRgpdEventRow[],
  clubId: string,
  filter: AuditRgpdFilter
): AuditRgpdEventRow[] {
  const q = (filter.searchName || '').trim().toLowerCase();
  const fromTs = filter.dateFrom ? new Date(`${filter.dateFrom}T00:00:00Z`).getTime() : null;
  const toTs = filter.dateTo ? new Date(`${filter.dateTo}T23:59:59Z`).getTime() : null;

  return events.filter((ev) => {
    if (ev.clubId !== clubId) return false;
    if (q && !ev.playerName.toLowerCase().includes(q)) return false;
    if (filter.teamId && ev.teamId !== filter.teamId) return false;
    if (filter.category && ev.category.toLowerCase() !== filter.category.toLowerCase()) return false;
    if (filter.seasonId && ev.seasonId !== filter.seasonId) return false;
    if (filter.purpose && ev.purpose !== filter.purpose) return false;
    if (filter.decision && ev.decision !== filter.decision) return false;
    const evTs = new Date(ev.decidedAt).getTime();
    if (fromTs !== null && !Number.isNaN(fromTs) && evTs < fromTs) return false;
    if (toTs !== null && !Number.isNaN(toTs) && evTs > toTs) return false;
    return true;
  });
}

export function computeAuditRgpdKpis(
  allClubPlayerIds: string[],
  events: AuditRgpdEventRow[],
  accreditedMinorCount: number
): AuditRgpdKpis {
  const readPlayers = new Set<string>();
  const playersWithAnyDecision = new Set<string>();
  const grantsByPurpose: Record<string, number> = {};
  const denialsByPurpose: Record<string, number> = {};
  let totalRevocations = 0;

  // Latest decision per (playerId, purpose)
  const latestDecision = new Map<string, AuditRgpdEventRow>();
  const sorted = [...events].sort(
    (a, b) => new Date(b.decidedAt).getTime() - new Date(a.decidedAt).getTime()
  );

  for (const ev of sorted) {
    if (ev.eventKind === 'POLICY_READ') {
      readPlayers.add(ev.playerId);
      continue;
    }
    if (!ev.purpose) continue;
    playersWithAnyDecision.add(ev.playerId);
    if (ev.decision === 'REVOCADO') totalRevocations += 1;
    const key = `${ev.playerId}::${ev.purpose}`;
    if (!latestDecision.has(key)) {
      latestDecision.set(key, ev);
    }
  }

  for (const ev of latestDecision.values()) {
    if (!ev.purpose) continue;
    if (ev.decision === 'OTORGADO') {
      grantsByPurpose[ev.purpose] = (grantsByPurpose[ev.purpose] || 0) + 1;
    } else if (ev.decision === 'DENEGADO') {
      denialsByPurpose[ev.purpose] = (denialsByPurpose[ev.purpose] || 0) + 1;
    }
  }

  const playersWithoutDecision = allClubPlayerIds.filter(
    (pid) => !playersWithAnyDecision.has(pid)
  ).length;

  return {
    totalPlayers: allClubPlayerIds.length,
    policyReadsConfirmed: readPlayers.size,
    grantsByPurpose,
    denialsByPurpose,
    totalRevocations,
    playersWithoutDecision,
    accreditedMinorRepresentations: accreditedMinorCount,
  };
}

function escapeCsvCell(val: string | null | undefined): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function buildAuditRgpdCsv(events: AuditRgpdEventRow[]): string {
  const headers = [
    'Fecha_Hora_UTC',
    'Jugador',
    'Equipo',
    'Categoria',
    'Tipo_Evento',
    'Finalidad',
    'Decision',
    'Rol_Firmante',
    'Version_Documento',
    'SHA256',
    'Representante_Legal',
    'Estado_Acreditacion',
    'Tabla_Origen',
  ];
  const lines = [headers.join(',')];
  for (const ev of events) {
    lines.push(
      [
        ev.decidedAt,
        ev.playerName,
        ev.teamName,
        ev.category,
        ev.eventKind,
        ev.purpose ?? 'POLITICA_PRIVACIDAD',
        ev.decision,
        ev.operatorRole,
        ev.documentVersion ?? '2026.1',
        ev.documentSha256 ?? '',
        ev.representativeName ?? '',
        ev.accreditationStatus ?? '',
        ev.sourceTable,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return lines.join('\n');
}

export function buildIndividualDossierPrintableHtml(input: {
  dossierNumber: string;
  playerName: string;
  teamName: string;
  category: string;
  generatedAtIso: string;
  events: AuditRgpdEventRow[];
}): string {
  const rowsHtml = input.events
    .map(
      (ev) => `<tr>
        <td>${new Date(ev.decidedAt).toLocaleString('es-ES')}</td>
        <td>${ev.eventKind === 'POLICY_READ' ? 'Lectura Política' : ev.purpose || '-'}</td>
        <td><strong>${ev.decision}</strong></td>
        <td>${ev.operatorRole}${ev.representativeName ? ` (${ev.representativeName})` : ''}</td>
        <td>${ev.documentVersion || '2026.1'}</td>
        <td style="font-family:monospace;font-size:10px;word-break:break-all;">${ev.documentSha256 || '-'}</td>
        <td>${ev.sourceTable}</td>
      </tr>`
    )
    .join('');

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Expediente RGPD ${input.dossierNumber} - ${input.playerName}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #0f172a; margin: 28px; font-size: 12px; }
    .header { border-bottom: 2px solid #047857; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; }
    h1 { margin: 0; font-size: 18px; color: #065f46; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #f1f5f9; font-weight: bold; }
    .meta { background: #f8fafc; border: 1px solid #e2e8f0; padding: 10px; border-radius: 6px; margin-bottom: 14px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>CLUB SPORTING SALADAR — EXPEDIENTE DE AUDITORÍA RGPD</h1>
      <div>CIF: G03671971 · C/ La Cruz, 7, Saladar, 03160 Almoradí (Alicante)</div>
    </div>
    <div style="text-align:right;">
      <div><strong>N.º Expediente:</strong> ${input.dossierNumber}</div>
      <div><strong>Generado:</strong> ${new Date(input.generatedAtIso).toLocaleString('es-ES')}</div>
    </div>
  </div>
  <div class="meta">
    <strong>Jugador:</strong> ${input.playerName} &nbsp;|&nbsp;
    <strong>Equipo:</strong> ${input.teamName} &nbsp;|&nbsp;
    <strong>Categoría:</strong> ${input.category}
  </div>
  <p><em>Documento de solo lectura. No contiene datos clínicos, respuestas Hooper/RPE ni mediciones antropométricas.</em></p>
  <table>
    <thead>
      <tr>
        <th>Fecha y hora</th>
        <th>Finalidad / Tipo</th>
        <th>Decisión</th>
        <th>Firmante / Representante</th>
        <th>Versión</th>
        <th>Huella SHA-256</th>
        <th>Origen</th>
      </tr>
    </thead>
    <tbody>${rowsHtml || '<tr><td colspan="7">Sin registros en el expediente.</td></tr>'}</tbody>
  </table>
</body>
</html>`;
}
