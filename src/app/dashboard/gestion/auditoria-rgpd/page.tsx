"use client";

import { useEffect, useMemo, useState } from "react";
import { Shield, Download, FileText, Search, Lock, X, ChevronRight, ChevronLeft } from "lucide-react";
import toast from "react-hot-toast";
import {
  getRgpdAuditDashboardAction,
  logRgpdAuditExportAction,
} from "@/app/actions/audit-rgpd-actions";
import {
  AUDIT_RGPD_PURPOSES,
  buildPlayerRgpdSummaryRows,
  filterPlayerRgpdSummaries,
  buildAuditRgpdCsv,
  buildIndividualDossierPrintableHtml,
  type AuditRgpdEventRow,
  type AuditRgpdKpis,
  type AuditRgpdPlayerInfo,
  type PurposeSummaryStatus,
} from "@/lib/rgpd/audit-rgpd-service";

const PAGE_SIZE = 20;

const PURPOSE_LABELS: Record<string, string> = {
  seguimiento_rpe_entrenamiento: "RPE",
  seguimiento_hooper_15_plus: "Hooper 15+",
  tratamiento_salud_clinica: "Salud clínica",
  tratamiento_antropometria: "Antropometría",
  difusion_web: "Difusión Web",
  difusion_redes: "Difusión Redes",
};

function StatusBadge({ status }: { status: PurposeSummaryStatus | "REGISTRADA" | "PENDIENTE" }) {
  const styles: Record<string, string> = {
    OTORGADO: "bg-emerald-50 text-emerald-800 border-emerald-200",
    REGISTRADA: "bg-emerald-50 text-emerald-800 border-emerald-200",
    DENEGADO: "bg-rose-50 text-rose-800 border-rose-200",
    REVOCADO: "bg-amber-50 text-amber-900 border-amber-200",
    NO_APLICABLE: "bg-slate-100 text-slate-500 border-slate-200",
    SIN_DECISION: "bg-slate-50 text-slate-600 border-slate-200",
    PENDIENTE: "bg-amber-50 text-amber-800 border-amber-200",
  };
  const labels: Record<string, string> = {
    OTORGADO: "Aceptado",
    REGISTRADA: "Registrada",
    DENEGADO: "Rechazado",
    REVOCADO: "Revocado",
    NO_APLICABLE: "No aplicable",
    SIN_DECISION: "Sin decisión",
    PENDIENTE: "Pendiente",
  };
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${styles[status] || styles.SIN_DECISION}`}>
      {labels[status] || status}
    </span>
  );
}

export default function AuditoriaRgpdPage() {
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [kpis, setKpis] = useState<AuditRgpdKpis | null>(null);
  const [events, setEvents] = useState<AuditRgpdEventRow[]>([]);
  const [teams, setTeams] = useState<Array<{ id: string; name: string; category: string }>>([]);
  const [players, setPlayers] = useState<AuditRgpdPlayerInfo[]>([]);

  // Filtros
  const [searchName, setSearchName] = useState("");
  const [teamId, setTeamId] = useState("");
  const [category, setCategory] = useState("");
  const [privacyStatus, setPrivacyStatus] = useState<"" | "REGISTRADA" | "PENDIENTE">("");
  const [purpose, setPurpose] = useState("");
  const [purposeDecision, setPurposeDecision] = useState("");
  const [ageGroup, setAgeGroup] = useState<"" | "minor" | "adult">("");
  const [onlyPending, setOnlyPending] = useState(false);
  const [page, setPage] = useState(1);

  // Expediente individual seleccionado (conserva filtros al volver)
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getRgpdAuditDashboardAction().then((res) => {
      if (!active) return;
      setLoading(false);
      if (!res.authorized) {
        setAuthorized(false);
        setErrorMsg(res.error || "Acceso denegado");
        return;
      }
      if (!res.success) {
        setErrorMsg(res.error || "Error cargando auditoría RGPD");
        return;
      }
      setKpis(res.kpis || null);
      setEvents(res.events || []);
      setTeams(res.teams || []);
      setPlayers(res.players || []);
    });
    return () => {
      active = false;
    };
  }, []);

  const categories = useMemo(
    () => Array.from(new Set(teams.map((t) => t.category).filter(Boolean))).sort(),
    [teams]
  );

  const playerSummaries = useMemo(() => buildPlayerRgpdSummaryRows(players, events), [players, events]);

  const hasDemoData = useMemo(
    () => players.some((p) => p.name.includes("[DEMO]")),
    [players]
  );

  const filteredRows = useMemo(
    () =>
      filterPlayerRgpdSummaries(playerSummaries, {
        searchName,
        teamId,
        category,
        privacyStatus,
        purpose,
        purposeDecision,
        ageGroup,
        onlyPending,
      }),
    [playerSummaries, searchName, teamId, category, privacyStatus, purpose, purposeDecision, ageGroup, onlyPending]
  );

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => filteredRows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [filteredRows, currentPage]
  );

  const filteredPlayerIds = useMemo(() => new Set(filteredRows.map((r) => r.playerId)), [filteredRows]);
  const filteredEvents = useMemo(
    () => events.filter((e) => filteredPlayerIds.has(e.playerId)),
    [events, filteredPlayerIds]
  );

  const selectedPlayer = useMemo(
    () => playerSummaries.find((r) => r.playerId === selectedPlayerId) ?? null,
    [playerSummaries, selectedPlayerId]
  );
  const selectedPlayerEvents = useMemo(
    () => (selectedPlayerId ? events.filter((e) => e.playerId === selectedPlayerId) : []),
    [events, selectedPlayerId]
  );

  const handleExportCsv = async () => {
    const csv = buildAuditRgpdCsv(filteredEvents);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `auditoria_rgpd_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    await logRgpdAuditExportAction({ exportType: "CSV", recordCount: filteredEvents.length });
    toast.success(`CSV exportado (${filteredEvents.length} registros)`);
  };

  const handlePrintPdf = async (mode: "PDF_GENERAL" | "PDF_INDIVIDUAL", targetEvents: AuditRgpdEventRow[]) => {
    const dossierNumber =
      mode === "PDF_INDIVIDUAL"
        ? `EXP-RGPD-${(selectedPlayer?.playerId || "0000").slice(0, 8).toUpperCase()}`
        : `INF-RGPD-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}`;
    const html = buildIndividualDossierPrintableHtml({
      dossierNumber,
      playerName: mode === "PDF_INDIVIDUAL" ? selectedPlayer?.playerName || "Jugador" : "INFORME GENERAL DEL CLUB",
      teamName: mode === "PDF_INDIVIDUAL" ? selectedPlayer?.teamName || "-" : "Jugadores filtrados",
      category: mode === "PDF_INDIVIDUAL" ? selectedPlayer?.category || "-" : "Todas las categorías",
      generatedAtIso: new Date().toISOString(),
      events: targetEvents,
    });
    const w = window.open("", "_blank", "width=960,height=720");
    if (w) {
      w.document.write(html);
      w.document.close();
      w.focus();
      w.print();
    }
    await logRgpdAuditExportAction({
      exportType: mode,
      targetPlayerId: mode === "PDF_INDIVIDUAL" ? selectedPlayer?.playerId ?? null : null,
      recordCount: targetEvents.length,
    });
  };

  if (loading) {
    return <div className="p-6 text-sm text-slate-500">Cargando Auditoría RGPD...</div>;
  }

  if (!authorized) {
    return (
      <div className="max-w-2xl mx-auto p-6">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900 space-y-2">
          <p className="font-bold flex items-center gap-2">
            <Lock className="w-5 h-5" />
            Acceso restringido
          </p>
          <p className="text-sm">{errorMsg}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      {/* Cabecera */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Gestión · Auditoría RGPD</h1>
            <p className="text-sm text-slate-600">
              Listado general por jugador (solo lectura). Pulsa cualquier fila para abrir su
              expediente RGPD completo. Sin exposición de datos clínicos ni mediciones corporales.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => handlePrintPdf("PDF_GENERAL", filteredEvents)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            Informe General PDF
          </button>
        </div>
      </div>

      {hasDemoData && (
        <div className="rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-xs sm:text-sm font-bold text-amber-950 flex items-center justify-between gap-2">
          <span>⚠️ DATOS DE DEMOSTRACIÓN — NO REALES (entorno local sintético de pruebas)</span>
          <span className="text-[11px] font-normal text-amber-800">
            Limpiables con scripts/cleanup_demo_rgpd_audit_local.sql
          </span>
        </div>
      )}

      {/* KPIs */}
      {kpis && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Lecturas de privacidad</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{kpis.policyReadsConfirmed}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Revocaciones registradas</p>
            <p className="text-2xl font-bold text-rose-700 mt-1">{kpis.totalRevocations}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Sin decisión registrada</p>
            <p className="text-2xl font-bold text-amber-700 mt-1">{kpis.playersWithoutDecision}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Representantes acreditados</p>
            <p className="text-2xl font-bold text-emerald-700 mt-1">{kpis.accreditedMinorRepresentations}</p>
          </div>
        </div>
      )}

      {/* Desglose por finalidad */}
      {kpis && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {AUDIT_RGPD_PURPOSES.map((p) => (
            <div key={p} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <p className="font-bold text-slate-800 truncate">{PURPOSE_LABELS[p] || p}</p>
              <p className="text-emerald-700 mt-1">Aceptadas: {kpis.grantsByPurpose[p] || 0}</p>
              <p className="text-rose-700">Rechazadas: {kpis.denialsByPurpose[p] || 0}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filtros y búsqueda */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={searchName}
            onChange={(e) => { setSearchName(e.target.value); setPage(1); }}
            placeholder="Buscar por nombre y apellidos..."
            className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300"
          />
        </div>
        <select value={teamId} onChange={(e) => { setTeamId(e.target.value); setPage(1); }} className="px-3 py-2 rounded-lg border border-slate-300 bg-white">
          <option value="">Todos los equipos</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
        <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} className="px-3 py-2 rounded-lg border border-slate-300 bg-white">
          <option value="">Todas las categorías</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select value={privacyStatus} onChange={(e) => { setPrivacyStatus(e.target.value as "" | "REGISTRADA" | "PENDIENTE"); setPage(1); }} className="px-3 py-2 rounded-lg border border-slate-300 bg-white">
          <option value="">Privacidad (todos)</option>
          <option value="REGISTRADA">Lectura registrada</option>
          <option value="PENDIENTE">Lectura pendiente</option>
        </select>
        <select value={purpose} onChange={(e) => { setPurpose(e.target.value); setPage(1); }} className="px-3 py-2 rounded-lg border border-slate-300 bg-white">
          <option value="">Finalidad (todas)</option>
          <option value="seguimiento_rpe_entrenamiento">RPE</option>
          <option value="seguimiento_hooper_15_plus">Hooper 15+</option>
          <option value="tratamiento_salud_clinica">Salud clínica</option>
          <option value="tratamiento_antropometria">Antropometría</option>
          <option value="imagenes">Imágenes</option>
        </select>
        <select value={purposeDecision} onChange={(e) => { setPurposeDecision(e.target.value); setPage(1); }} className="px-3 py-2 rounded-lg border border-slate-300 bg-white">
          <option value="">Estado finalidad (todos)</option>
          <option value="OTORGADO">Aceptado</option>
          <option value="DENEGADO">Rechazado</option>
          <option value="REVOCADO">Revocado</option>
          <option value="SIN_DECISION">Sin decisión</option>
          <option value="NO_APLICABLE">No aplicable</option>
        </select>
        <select value={ageGroup} onChange={(e) => { setAgeGroup(e.target.value as "" | "minor" | "adult"); setPage(1); }} className="px-3 py-2 rounded-lg border border-slate-300 bg-white">
          <option value="">Menores y adultos</option>
          <option value="minor">Solo menores (&lt;18)</option>
          <option value="adult">Solo adultos (18+)</option>
        </select>
        <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={onlyPending}
            onChange={(e) => { setOnlyPending(e.target.checked); setPage(1); }}
            className="h-4 w-4 rounded border-slate-300 text-emerald-700"
          />
          <span className="font-medium text-slate-700">Solo decisiones pendientes</span>
        </label>
      </div>

      {/* Tabla principal: 1 fila por jugador */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto shadow-sm">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
            <tr>
              <th className="px-3 py-2.5">Jugador</th>
              <th className="px-3 py-2.5">Equipo</th>
              <th className="px-3 py-2.5">Categoría</th>
              <th className="px-3 py-2.5">Privacidad</th>
              <th className="px-3 py-2.5">RPE</th>
              <th className="px-3 py-2.5">Hooper 15+</th>
              <th className="px-3 py-2.5">Salud clínica</th>
              <th className="px-3 py-2.5">Antropometría</th>
              <th className="px-3 py-2.5">Imágenes</th>
              <th className="px-3 py-2.5">Última actividad</th>
              <th className="px-2 py-2.5" aria-label="Abrir expediente" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pagedRows.map((row) => (
              <tr
                key={row.playerId}
                onClick={() => setSelectedPlayerId(row.playerId)}
                className="hover:bg-emerald-50/50 cursor-pointer transition-colors"
              >
                <td className="px-3 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                  {row.playerName}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">{row.teamName}</td>
                <td className="px-3 py-2.5 whitespace-nowrap">{row.category}</td>
                <td className="px-3 py-2.5"><StatusBadge status={row.privacyStatus} /></td>
                <td className="px-3 py-2.5"><StatusBadge status={row.rpeStatus} /></td>
                <td className="px-3 py-2.5"><StatusBadge status={row.hooperStatus} /></td>
                <td className="px-3 py-2.5"><StatusBadge status={row.saludStatus} /></td>
                <td className="px-3 py-2.5"><StatusBadge status={row.antropometriaStatus} /></td>
                <td className="px-3 py-2.5"><StatusBadge status={row.imagenesStatus} /></td>
                <td className="px-3 py-2.5 whitespace-nowrap text-slate-500">
                  {row.lastActivityAt ? new Date(row.lastActivityAt).toLocaleString("es-ES") : "Sin actividad"}
                </td>
                <td className="px-2 py-2.5 text-slate-400">
                  <ChevronRight className="w-4 h-4" />
                </td>
              </tr>
            ))}
            {pagedRows.length === 0 && (
              <tr>
                <td colSpan={11} className="px-4 py-8 text-center text-slate-500">
                  No hay jugadores que coincidan con los filtros seleccionados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Paginación */}
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span>
          Mostrando {pagedRows.length} de {filteredRows.length} jugadores (Página {currentPage} de {totalPages})
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Anterior
          </button>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
          >
            Siguiente
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Modal Expediente Individual (conserva filtros del listado al cerrar) */}
      {selectedPlayer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Expediente RGPD — {selectedPlayer.playerName}
                </h2>
                <p className="text-xs text-slate-500">
                  Equipo: <strong>{selectedPlayer.teamName}</strong> · Categoría:{" "}
                  <strong>{selectedPlayer.category}</strong> ·{" "}
                  {selectedPlayer.isMinor ? "Menor de 18 años" : "Adulto (18+)"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlayerId(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-xs">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap justify-between items-center gap-1.5 min-w-0">
                <span className="font-medium text-slate-700">Privacidad</span><StatusBadge status={selectedPlayer.privacyStatus} />
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap justify-between items-center gap-1.5 min-w-0">
                <span className="font-medium text-slate-700">RPE</span><StatusBadge status={selectedPlayer.rpeStatus} />
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap justify-between items-center gap-1.5 min-w-0">
                <span className="font-medium text-slate-700">Hooper 15+</span><StatusBadge status={selectedPlayer.hooperStatus} />
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap justify-between items-center gap-1.5 min-w-0">
                <span className="font-medium text-slate-700">Salud clínica</span><StatusBadge status={selectedPlayer.saludStatus} />
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap justify-between items-center gap-1.5 min-w-0">
                <span className="font-medium text-slate-700">Antropometría</span><StatusBadge status={selectedPlayer.antropometriaStatus} />
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap justify-between items-center gap-1.5 min-w-0">
                <span className="font-medium text-slate-700">Imágenes</span><StatusBadge status={selectedPlayer.imagenesStatus} />
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase text-slate-500">
                Historial cronológico inmutable ({selectedPlayerEvents.length} registros)
              </h3>
              {selectedPlayerEvents.map((ev) => (
                <div key={`${ev.sourceTable}-${ev.id}`} className="rounded-xl border border-slate-200 p-3 text-xs space-y-1">
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>
                      {ev.eventKind === "POLICY_READ" ? "Lectura Política RGPD" : PURPOSE_LABELS[ev.purpose || ""] || ev.purpose} — {ev.decision}
                    </span>
                    <span className="text-slate-500 font-normal">
                      {new Date(ev.decidedAt).toLocaleString("es-ES")}
                    </span>
                  </div>
                  <p className="text-slate-600">
                    Firmante: {ev.operatorRole}
                    {ev.representativeName ? ` · Representante: ${ev.representativeName} (${ev.accreditationStatus || "Sin acreditar"})` : ""}
                    {" · "}Versión: {ev.documentVersion || "2026.1"}
                    {" · "}Origen: <code>{ev.sourceTable}</code>
                  </p>
                  {ev.documentSha256 && (
                    <p className="font-mono text-[11px] text-slate-500 break-all">
                      SHA-256: {ev.documentSha256}
                    </p>
                  )}
                </div>
              ))}
              {selectedPlayerEvents.length === 0 && (
                <p className="text-xs text-slate-500 py-4 text-center">
                  Sin registros históricos para este jugador.
                </p>
              )}
            </div>

            <div className="flex justify-between items-center pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedPlayerId(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Volver al listado
              </button>
              <button
                type="button"
                onClick={() => handlePrintPdf("PDF_INDIVIDUAL", selectedPlayerEvents)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                Descargar Expediente PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
