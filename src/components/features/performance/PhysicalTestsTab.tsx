"use client";

import React, { useState } from 'react';
import {
  Activity,
  Zap,
  ArrowUpRight,
  TrendingUp,
  TrendingDown,
  Minus,
  Scale,
  Award,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  X,
  Loader2,
  Info,
  Calendar,
  User,
} from 'lucide-react';
import {
  PHYSICAL_TEST_BATTERIES,
  type PhysicalTestCategory,
  type PhysicalTestDefinition,
  type PlayerPhysicalEvolutionSummary,
  type PlayerPhysicalTestRecord,
} from '@/lib/performance/physical-tests-config';
import type { GlobalPlayerPerformanceCard } from '@/lib/performance/performance-types';
import { recordPlayerPhysicalTestAction } from '@/app/actions/global-performance-actions';

interface PhysicalTestsTabProps {
  evolutionList?: PlayerPhysicalEvolutionSummary[];
  players: GlobalPlayerPerformanceCard[];
  healthModuleDisabled?: boolean;
  onRefresh: () => void;
  onSelectPlayer: (player: GlobalPlayerPerformanceCard) => void;
}

export function PhysicalTestsTab({
  evolutionList = [],
  players,
  healthModuleDisabled = true,
  onRefresh,
  onSelectPlayer,
}: PhysicalTestsTabProps) {
  const availableBatteries = healthModuleDisabled
    ? PHYSICAL_TEST_BATTERIES.filter((t) => t.category !== 'antropometria')
    : PHYSICAL_TEST_BATTERIES;

  const [selectedCategory, setSelectedCategory] = useState<PhysicalTestCategory | 'all'>('all');
  const [searchPlayer, setSearchPlayer] = useState('');
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);

  // Form states for new test record
  const [selectedPlayerId, setSelectedPlayerId] = useState(players[0]?.id || '');
  const [selectedTestId, setSelectedTestId] = useState(availableBatteries[0].id);
  const [testValue, setTestValue] = useState<number>(1.72);
  const [testDate, setTestDate] = useState(new Date().toISOString().split('T')[0]);
  const [evaluator, setEvaluator] = useState('Joaquín (Preparador Físico)');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const currentTestDef = availableBatteries.find(t => t.id === selectedTestId) || availableBatteries[0];

  const handleTestIdChange = (id: string) => {
    setSelectedTestId(id);
    const def = availableBatteries.find(t => t.id === id);
    if (def) {
      if (def.optimalMin && def.optimalMax) {
        setTestValue(Number(((def.optimalMin + def.optimalMax) / 2).toFixed(2)));
      } else if (def.optimalMin) {
        setTestValue(def.optimalMin);
      } else {
        setTestValue(70);
      }
    }
  };

  const handleOpenRecordModal = (playerId?: string, defaultTestId?: string) => {
    if (playerId) {
      setSelectedPlayerId(playerId);
    } else if (!selectedPlayerId && players[0]?.id) {
      setSelectedPlayerId(players[0].id);
    }
    if (defaultTestId) handleTestIdChange(defaultTestId);
    setTestDate(new Date().toISOString().split('T')[0]);
    setNotes('');
    setFeedbackMsg(null);
    setIsRecordModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFeedbackMsg(null);

    const res = await recordPlayerPhysicalTestAction({
      playerId: selectedPlayerId,
      testId: currentTestDef.id,
      testName: currentTestDef.name,
      category: currentTestDef.category,
      value: Number(testValue),
      unit: currentTestDef.unit,
      protocol: currentTestDef.protocol,
      evaluator,
      date: testDate,
      notes,
    });

    setIsSubmitting(false);
    if (res.success) {
      setFeedbackMsg({ type: 'success', text: res.message });
      setTimeout(() => {
        setIsRecordModalOpen(false);
        onRefresh();
      }, 1000);
    } else {
      setFeedbackMsg({ type: 'error', text: res.message });
    }
  };

  const filteredEvolutions = evolutionList.filter(item => {
    if (searchPlayer.trim() && !item.playerName.toLowerCase().includes(searchPlayer.toLowerCase())) return false;
    if (selectedCategory !== 'all') {
      const testsInCat = PHYSICAL_TEST_BATTERIES.filter(t => t.category === selectedCategory).map(t => t.id);
      const hasAnyTest = testsInCat.some(id => Boolean(item.latestTests[id]));
      if (!hasAnyTest) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* 1. CABECERA Y RESUMEN DE BATERÍAS VALIDADAS */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-800">
                Fase 2 de Rendimiento
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800">
                Baterías Aprobadas por Joaquín
              </span>
            </div>
            <h2 className="text-xl font-black text-slate-900 tracking-tight mt-1 flex items-center gap-2">
              <Zap className="text-amber-500" size={22} />
              <span>{healthModuleDisabled ? 'Baterías de Test Físicos de Rendimiento' : 'Baterías de Test Físicos y Antropometría'}</span>
            </h2>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              {healthModuleDisabled
                ? 'Protocolos homologados de velocidad, saltos, agilidad y fuerza con histórico evolutivo. La antropometría permanece separada en el módulo de salud (bloqueado).'
                : 'Protocolos homologados de velocidad, saltos, agilidad, fuerza y composición corporal con histórico evolutivo y benchmarks por posición.'}
            </p>
          </div>

          <button
            onClick={() => handleOpenRecordModal()}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-100 transition-all active:scale-95"
          >
            <Plus size={16} />
            <span>Registrar Test Físico</span>
          </button>
        </div>

        {/* Tarjetas rápidas de Baterías de Test */}
        <div className={`grid grid-cols-2 sm:grid-cols-3 ${healthModuleDisabled ? 'lg:grid-cols-4' : 'lg:grid-cols-5'} gap-3 pt-2`}>
          {[
            { id: 'velocidad', label: 'Velocidad (10m / 30m)', icon: Zap, color: 'text-amber-600 bg-amber-50 border-amber-200' },
            { id: 'saltos', label: 'Saltos (CMJ / Abalakov)', icon: ArrowUpRight, color: 'text-indigo-600 bg-indigo-50 border-indigo-200' },
            { id: 'agilidad', label: 'Agilidad (Illinois / 5-10-5)', icon: Activity, color: 'text-emerald-600 bg-emerald-50 border-emerald-200' },
            { id: 'fuerza', label: 'Fuerza (Dinamometría / 1RM)', icon: Award, color: 'text-purple-600 bg-purple-50 border-purple-200' },
            ...(!healthModuleDisabled
              ? [{ id: 'antropometria', label: 'Antropometría (Talla / % Grasa)', icon: Scale, color: 'text-blue-600 bg-blue-50 border-blue-200' }]
              : []),
          ].map(cat => {
            const Icon = cat.icon;
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(isSelected ? 'all' : cat.id as PhysicalTestCategory)}
                className={`p-3 rounded-2xl border text-left transition-all flex flex-col justify-between ${
                  isSelected
                    ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-500/20 shadow-sm'
                    : 'border-slate-200 bg-slate-50 hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold ${cat.color}`}>
                    <Icon size={16} />
                  </span>
                  {isSelected && <span className="text-[9px] font-black uppercase text-indigo-700">Filtro</span>}
                </div>
                <span className="text-xs font-bold text-slate-800 line-clamp-1">{cat.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. BARRA DE BÚSQUEDA Y PROTOCOLOS DE REFERENCIA */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchPlayer}
            onChange={(e) => setSearchPlayer(e.target.value)}
            placeholder="Buscar futbolista por nombre..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
          <span className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-700">
            {filteredEvolutions.length} futbolistas con seguimiento
          </span>
          {selectedCategory !== 'all' && (
            <button
              onClick={() => setSelectedCategory('all')}
              className="text-indigo-600 hover:underline text-xs"
            >
              Quitar filtro categoría
            </button>
          )}
        </div>
      </div>

      {/* 3. TABLA DE RESULTADOS, EVOLUCIÓN Y COMPARACIÓN */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase font-black tracking-wider text-slate-400">
                <th className="py-3 px-4">Futbolista</th>
                <th className="py-3 px-4">Equipo / Posición</th>
                <th className="py-3 px-4 text-center">Velocidad 10m</th>
                <th className="py-3 px-4 text-center">Salto CMJ</th>
                <th className="py-3 px-4 text-center">Agilidad Illinois</th>
                <th className="py-3 px-4 text-center">Fuerza Isométrica</th>
                {!healthModuleDisabled && <th className="py-3 px-4 text-center">Talla / IMC</th>}
                <th className="py-3 px-4 text-center">Última Fecha</th>
                <th className="py-3 px-4 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
              {filteredEvolutions.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    No se encontraron futbolistas con evaluaciones en este filtro.
                  </td>
                </tr>
              ) : (
                filteredEvolutions.map(item => {
                  const s10 = item.latestTests['sprint_10m'];
                  const cmj = item.latestTests['jump_cmj'];
                  const illinois = item.latestTests['agility_illinois'];
                  const force = item.latestTests['strength_isometric'];
                  const height = item.latestTests['anthropometry_height'];
                  const bmi = item.latestTests['anthropometry_bmi'];

                  const matchedCard = players.find(p => p.id === item.playerId);

                  return (
                    <tr key={item.playerId} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-bold text-slate-900">
                        <button
                          onClick={() => matchedCard && onSelectPlayer(matchedCard)}
                          className="hover:text-indigo-600 transition-colors text-left flex items-center gap-2"
                        >
                          <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center font-bold text-[10px] text-slate-700">
                            {item.playerName.charAt(0)}
                          </div>
                          <span>{item.playerName}</span>
                        </button>
                      </td>

                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-800 block text-[11px]">{item.teamName}</span>
                        <span className="text-[10px] text-slate-400">{item.canonicalPosition}</span>
                      </td>

                      {/* Sprint 10m */}
                      <td className="py-3 px-4 text-center">
                        {s10 ? (
                          <div>
                            <span className="font-black text-slate-900 block">{s10.value}s</span>
                            {s10.changePct !== null && s10.changePct !== undefined && (
                              <span className={`text-[9px] font-bold ${s10.changePct < 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                {s10.changePct > 0 ? `+${s10.changePct}%` : `${s10.changePct}%`}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>

                      {/* Salto CMJ */}
                      <td className="py-3 px-4 text-center">
                        {cmj ? (
                          <div>
                            <span className="font-black text-indigo-700 block">{cmj.value} cm</span>
                            {cmj.changePct !== null && cmj.changePct !== undefined && (
                              <span className={`text-[9px] font-bold ${cmj.changePct > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                {cmj.changePct > 0 ? `+${cmj.changePct}%` : `${cmj.changePct}%`}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>

                      {/* Agilidad Illinois */}
                      <td className="py-3 px-4 text-center">
                        {illinois ? (
                          <div>
                            <span className="font-black text-slate-900 block">{illinois.value}s</span>
                            <span className="text-[9px] text-slate-400 block">{illinois.rating}</span>
                          </div>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>

                      {/* Fuerza */}
                      <td className="py-3 px-4 text-center">
                        {force ? (
                          <div>
                            <span className="font-black text-slate-900 block">{force.value} kg</span>
                            <span className="text-[9px] text-slate-400 block">{force.evaluator.split(' ')[0]}</span>
                          </div>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>

                      {/* Antropometría */}
                      {!healthModuleDisabled && (
                        <td className="py-3 px-4 text-center">
                          {height || bmi ? (
                            <div>
                              <span className="font-black text-slate-900 block">
                                {height ? `${height.value} cm` : '-'}
                              </span>
                              <span className="text-[9px] text-slate-400 block">
                                {bmi ? `IMC: ${bmi.value}` : '-'}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>
                      )}

                      {/* Fecha */}
                      <td className="py-3 px-4 text-center text-slate-500 font-mono text-[11px]">
                        {item.lastEvaluationDate || 'Sin registro'}
                      </td>

                      {/* Acción */}
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => handleOpenRecordModal(item.playerId)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 text-[11px] font-bold text-slate-700 transition-all"
                        >
                          + Añadir
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. MODAL PARA REGISTRAR UN NUEVO TEST FÍSICO */}
      {isRecordModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                  <Zap size={18} className="text-amber-500" />
                  <span>Registrar Resultado de Test Físico</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Protocolo y unidad aprobados por Joaquín (Preparador Físico).
                </p>
              </div>
              <button
                onClick={() => setIsRecordModalOpen(false)}
                className="p-1 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs font-bold text-slate-700">
              {/* Seleccionar Futbolista */}
              <div>
                <label className="block mb-1">Futbolista</label>
                <select
                  value={selectedPlayerId}
                  onChange={(e) => setSelectedPlayerId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                  required
                >
                  {players.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.teamName} - {p.canonicalPosition})
                    </option>
                  ))}
                </select>
              </div>

              {/* Seleccionar Batería de Test */}
              <div>
                <label className="block mb-1">Batería de Test</label>
                <select
                  value={selectedTestId}
                  onChange={(e) => handleTestIdChange(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                >
                  {availableBatteries.map(t => (
                    <option key={t.id} value={t.id}>
                      [{t.categoryLabel}] {t.name} ({t.unit})
                    </option>
                  ))}
                </select>
              </div>

              {/* Tarjeta del Protocolo Oficial */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-indigo-700 block">
                  Protocolo Homologado
                </span>
                <p className="text-[11px] text-slate-600 font-normal">
                  {currentTestDef.protocol}
                </p>
                <div className="flex items-center gap-3 pt-1 text-[10px] text-slate-400">
                  <span>Equipamiento: {currentTestDef.equipment}</span>
                  {currentTestDef.optimalMin && (
                    <span className="text-emerald-700 font-bold">
                      Rango Óptimo: {currentTestDef.optimalMin} - {currentTestDef.optimalMax || '+'} {currentTestDef.unit}
                    </span>
                  )}
                </div>
              </div>

              {/* Valor numérico y fecha */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1">
                    Valor ({currentTestDef.unit})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={testValue}
                    onChange={(e) => setTestValue(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 font-black text-indigo-700 text-lg"
                    required
                  />
                </div>

                <div>
                  <label className="block mb-1">Fecha de Evaluación</label>
                  <input
                    type="date"
                    value={testDate}
                    onChange={(e) => setTestDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                    required
                  />
                </div>
              </div>

              {/* Evaluador */}
              <div>
                <label className="block mb-1">Evaluador Responsable</label>
                <input
                  type="text"
                  value={evaluator}
                  onChange={(e) => setEvaluator(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                  required
                />
              </div>

              {/* Notas del evaluador */}
              <div>
                <label className="block mb-1">Observaciones / Condiciones del test (Opcional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej: Calzado multitaco, césped húmedo, 2º intento óptimo"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800"
                />
              </div>

              {feedbackMsg && (
                <div
                  className={`p-3 rounded-xl text-xs font-bold ${
                    feedbackMsg.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {feedbackMsg.text}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsRecordModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-md shadow-indigo-100 flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Guardando...</span>
                    </>
                  ) : (
                    <span>Guardar Resultado</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
