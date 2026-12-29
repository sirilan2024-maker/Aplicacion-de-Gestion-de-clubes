"use client";

import { useState } from "react";
import { Sparkles, ShieldCheck, Moon, BatteryCharging, Brain, Activity, CheckCircle2 } from "lucide-react";

const HOOPER_DIMENSIONS = [
  { key: "sleep_quality", label: "Calidad del sueño", desc: "1 = Muy bueno · 5 = Muy malo", icon: Moon },
  { key: "fatigue", label: "Fatiga", desc: "1 = Muy descansado · 5 = Muy fatigado", icon: BatteryCharging },
  { key: "stress", label: "Estrés", desc: "1 = Muy relajado · 5 = Muy estresado", icon: Brain },
  { key: "doms", label: "Dolor muscular (DOMS)", desc: "1 = Sin dolor muscular · 5 = Dolor muy alto", icon: Activity },
] as const;

type HooperKey = (typeof HOOPER_DIMENSIONS)[number]["key"];

export default function WellnessDemoPage() {
  const [values, setValues] = useState<Record<HooperKey, number>>({
    sleep_quality: 0,
    fatigue: 0,
    stress: 0,
    doms: 0,
  });
  const [submitted, setSubmitted] = useState(false);

  const allSelected = Object.values(values).every((v) => v >= 1 && v <= 5);
  const hooperIndex = allSelected
    ? values.sleep_quality + values.fatigue + values.stress + values.doms
    : null;

  const handleSelect = (key: HooperKey, val: number) => {
    setSubmitted(false);
    setValues((prev) => ({ ...prev, [key]: val }));
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 py-8">
      <div className="w-full max-w-lg mb-5 bg-amber-500/10 border border-amber-500/25 rounded-2xl p-4 text-amber-900 shadow-sm">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 font-black text-xs uppercase tracking-wider text-amber-800">
            <Sparkles className="w-4 h-4 text-amber-600" />
            <span>Modo Demostración Aislado — Hooper 15+</span>
          </div>
          <span className="text-[10px] font-bold bg-amber-200/80 text-amber-900 px-2 py-0.5 rounded-full flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 text-amber-800" /> 4 Variables Autorizadas
          </span>
        </div>
        <p className="text-xs text-amber-800/90 leading-relaxed">
          Previsualización estricta del <strong>Cuestionario Hooper 15+</strong> con exclusivamente las{" "}
          <strong>4 variables autorizadas</strong> (sueño, fatiga, estrés y dolor muscular/DOMS). Sin estado de ánimo,
          sin molestias clínicas y sin campos de texto libre.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (allSelected) setSubmitted(true);
        }}
        className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-5"
      >
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">Cuestionario Hooper 15+</h1>
          <p className="text-xs text-slate-500">Valora cada una de las 4 dimensiones del 1 al 5.</p>
        </div>

        <div className="space-y-4">
          {HOOPER_DIMENSIONS.map(({ key, label, desc, icon: Icon }) => (
            <div key={key} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center gap-2">
                <Icon className="w-4 h-4 text-indigo-600 shrink-0" />
                <span className="font-bold text-sm text-slate-900">{label}</span>
              </div>
              <p className="text-[11px] text-slate-500">{desc}</p>
              <div className="grid grid-cols-5 gap-2 pt-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => handleSelect(key, n)}
                    className={`py-2 rounded-lg text-sm font-bold border transition-all ${
                      values[key] === n
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                        : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        {submitted && hooperIndex !== null && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Respuesta Hooper 15+ validada en demostración (Índice Hooper: <strong>{hooperIndex}/20</strong>).
            </span>
          </div>
        )}

        <button
          type="submit"
          disabled={!allSelected}
          className="w-full py-2.5 rounded-xl font-bold text-sm bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
        >
          Confirmar valoración Hooper (4 variables)
        </button>
      </form>
    </div>
  );
}
