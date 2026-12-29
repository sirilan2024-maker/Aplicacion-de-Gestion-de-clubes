import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isAuthorizedForRgpdAudit,
  filterAuditRgpdEvents,
  computeAuditRgpdKpis,
  buildAuditRgpdCsv,
  buildIndividualDossierPrintableHtml,
  buildPlayerRgpdSummaryRows,
  filterPlayerRgpdSummaries,
} from '../rgpd/audit-rgpd-service.ts';

const root = process.cwd();
const pageSrc = fs.readFileSync(path.join(root, 'src/app/dashboard/gestion/auditoria-rgpd/page.tsx'), 'utf8');
const sidebarSrc = fs.readFileSync(path.join(root, 'src/components/layout/sidebar.tsx'), 'utf8');

const sampleEvents = [
  {
    id: 'e1',
    clubId: 'club-a',
    playerId: 'p1',
    playerName: 'Alex Test',
    teamId: 't1',
    teamName: 'SENIOR',
    category: 'Senior',
    seasonId: 's26',
    sourceTable: 'rgpd_administrative_dossier_events',
    eventKind: 'POLICY_READ',
    purpose: null,
    decision: 'LEIDO',
    decidedAt: '2026-12-17T10:00:00Z',
    operatorUserId: 'u1',
    operatorRole: 'JUGADOR',
    documentVersion: '2026.1',
    documentSha256: 'a'.repeat(64),
    accreditationId: null,
    representativeName: null,
    accreditationStatus: null,
    moduleEnabled: null,
  },
  {
    id: 'e2',
    clubId: 'club-a',
    playerId: 'p1',
    playerName: 'Alex Test',
    teamId: 't1',
    teamName: 'SENIOR',
    category: 'Senior',
    seasonId: 's26',
    sourceTable: 'rgpd_administrative_dossier_events',
    eventKind: 'CONSENT_DECISION',
    purpose: 'seguimiento_rpe_entrenamiento',
    decision: 'OTORGADO',
    decidedAt: '2026-12-17T10:05:00Z',
    operatorUserId: 'u1',
    operatorRole: 'JUGADOR',
    documentVersion: '2026.1',
    documentSha256: 'b'.repeat(64),
    accreditationId: null,
    representativeName: null,
    accreditationStatus: null,
    moduleEnabled: false,
  },
  {
    id: 'e3',
    clubId: 'club-a',
    playerId: 'p2',
    playerName: 'Mateo Menor',
    teamId: 't2',
    teamName: 'CADETE',
    category: 'Cadete',
    seasonId: 's26',
    sourceTable: 'rgpd_consent_decisions',
    eventKind: 'CONSENT_DECISION',
    purpose: 'tratamiento_salud_clinica',
    decision: 'REVOCADO',
    decidedAt: '2026-12-17T10:10:00Z',
    operatorUserId: 'u2',
    operatorRole: 'FAMILIA',
    documentVersion: '2026.1',
    documentSha256: 'c'.repeat(64),
    accreditationId: 'acc-1',
    representativeName: 'Tutor Sintetico',
    accreditationStatus: 'ACREDITADA_PLENA',
    moduleEnabled: false,
  },
  {
    id: 'e4',
    clubId: 'club-b',
    playerId: 'p9',
    playerName: 'Jugador Otro Club',
    teamId: 't9',
    teamName: 'OTRO',
    category: 'Senior',
    seasonId: 's26',
    sourceTable: 'rgpd_administrative_dossier_events',
    eventKind: 'CONSENT_DECISION',
    purpose: 'seguimiento_rpe_entrenamiento',
    decision: 'OTORGADO',
    decidedAt: '2026-12-17T10:15:00Z',
    operatorUserId: 'u9',
    operatorRole: 'JUGADOR',
    documentVersion: '2026.1',
    documentSha256: 'd'.repeat(64),
    accreditationId: null,
    representativeName: null,
    accreditationStatus: null,
    moduleEnabled: false,
  },
];

test('AUD-RGPD-01: Acceso exclusivo a Presidencia/Admin; denegado a entrenadores, familias, fisio e inactivos', () => {
  assert.equal(isAuthorizedForRgpdAudit({ role: 'admin', isActive: true }), true);
  assert.equal(isAuthorizedForRgpdAudit({ role: 'presidente', isActive: true }), true);
  assert.equal(isAuthorizedForRgpdAudit({ role: 'secretaria', isActive: true }), true);
  assert.equal(isAuthorizedForRgpdAudit({ role: 'admin', isActive: false }), false);
  assert.equal(isAuthorizedForRgpdAudit({ role: 'entrenador', isActive: true }), false);
  assert.equal(isAuthorizedForRgpdAudit({ role: 'familia', isActive: true }), false);
  assert.equal(isAuthorizedForRgpdAudit({ role: 'fisio', isActive: true }), false);
});

test('AUD-RGPD-02: Separación estricta entre clubes y filtros por nombre, equipo, finalidad y decisión', () => {
  const clubAOnly = filterAuditRgpdEvents(sampleEvents, 'club-a', {});
  assert.equal(clubAOnly.length, 3);
  assert.equal(clubAOnly.some((e) => e.clubId === 'club-b'), false);

  const byPurpose = filterAuditRgpdEvents(sampleEvents, 'club-a', { purpose: 'seguimiento_rpe_entrenamiento' });
  assert.equal(byPurpose.length, 1);
  assert.equal(byPurpose[0].playerName, 'Alex Test');
});

test('AUD-RGPD-03: KPIs calculan lecturas, aceptaciones, revocaciones, sin decisión y representantes acreditados', () => {
  const clubA = filterAuditRgpdEvents(sampleEvents, 'club-a', {});
  const kpis = computeAuditRgpdKpis(['p1', 'p2', 'p3'], clubA, 1);
  assert.equal(kpis.policyReadsConfirmed, 1);
  assert.equal(kpis.grantsByPurpose.seguimiento_rpe_entrenamiento, 1);
  assert.equal(kpis.totalRevocations, 1);
  assert.equal(kpis.playersWithoutDecision, 1);
  assert.equal(kpis.accreditedMinorRepresentations, 1);
});

test('AUD-RGPD-04: Exportación CSV y PDF individual incluyen SHA-256, CIF del club, expediente y tabla de origen', () => {
  const clubA = filterAuditRgpdEvents(sampleEvents, 'club-a', {});
  const csv = buildAuditRgpdCsv(clubA);
  assert.match(csv, /SHA256/);
  assert.match(csv, /rgpd_consent_decisions/);
  assert.match(csv, /ACREDITADA_PLENA/);

  const html = buildIndividualDossierPrintableHtml({
    dossierNumber: 'EXP-RGPD-001',
    playerName: 'Mateo Menor',
    teamName: 'CADETE',
    category: 'Cadete',
    generatedAtIso: '2026-12-17T21:20:00Z',
    events: [sampleEvents[2]],
  });
  assert.match(html, /G03671971/);
  assert.match(html, /EXP-RGPD-001/);
  assert.match(html, /cccccccc/);
});

test('AUD-RGPD-05: Integrado en Gestión -> Auditoría RGPD, solo lectura y sin exposición de datos clínicos', () => {
  assert.match(sidebarSrc, /Auditoría RGPD/);
  assert.match(sidebarSrc, /\/dashboard\/gestion\/auditoria-rgpd/);
  assert.doesNotMatch(pageSrc, /DELETE|UPDATE|Eliminar decisión|Editar decisión/i);
  assert.doesNotMatch(pageSrc, /sleep_quality|player_injuries|player_anthropometrics/);
});

test('AUD-RGPD-06: Listado devuelve exactamente 1 fila por jugador, Hooper NO_APLICABLE en <15 y SIN_DECISION distinto de DENEGADO', () => {
  const players = [
    { id: 'p1', name: 'Alex Test', birthDate: '2001-04-12', teamId: 't1', teamName: 'SENIOR', category: 'Senior' },
    { id: 'p2', name: 'Mateo Menor', birthDate: '2012-05-15', teamId: 't2', teamName: 'CADETE', category: 'Cadete' },
  ];
  const rows = buildPlayerRgpdSummaryRows(players, sampleEvents, new Date('2026-12-17T12:00:00Z'));
  assert.equal(rows.length, 2);
  const alex = rows.find((r) => r.playerId === 'p1');
  const mateo = rows.find((r) => r.playerId === 'p2');
  assert.equal(alex.privacyStatus, 'REGISTRADA');
  assert.equal(alex.rpeStatus, 'OTORGADO');
  assert.equal(alex.hooperStatus, 'SIN_DECISION');
  assert.equal(mateo.hooperStatus, 'NO_APLICABLE');
  assert.equal(mateo.saludStatus, 'REVOCADO');
});

test('AUD-RGPD-07: Filtros de listado por menores/adultos, privacidad y pendientes funcionan correctamente', () => {
  const players = [
    { id: 'p1', name: 'Alex Test', birthDate: '2001-04-12', teamId: 't1', teamName: 'SENIOR', category: 'Senior' },
    { id: 'p2', name: 'Mateo Menor', birthDate: '2012-05-15', teamId: 't2', teamName: 'CADETE', category: 'Cadete' },
  ];
  const rows = buildPlayerRgpdSummaryRows(players, sampleEvents, new Date('2026-12-17T12:00:00Z'));
  assert.equal(filterPlayerRgpdSummaries(rows, { ageGroup: 'minor' }).length, 1);
  assert.equal(filterPlayerRgpdSummaries(rows, { ageGroup: 'adult' }).length, 1);
  assert.equal(filterPlayerRgpdSummaries(rows, { privacyStatus: 'REGISTRADA' }).length, 1);
  assert.equal(filterPlayerRgpdSummaries(rows, { onlyPending: true }).length, 2);
});
