/**
 * Sporting Saladar — Definiciones y Validadores Puros de Referencias de Carga UA (Client/Server Safe)
 * Archivo: src/lib/performance/session-load-shared.ts
 *
 * No importa clientes ni credenciales de Supabase para evitar fugas en bundles cliente.
 */

export interface SessionLoadConfig {
  targetLoad: number;               // Objetivo de carga de sesión / microciclo (def: 450 UA)
  referenceLoad: number;            // Carga de referencia estándar por sesión (def: 450 UA)
  warningLoadThreshold: number;     // Umbral de aviso de carga por sesión (def: 600 UA)
  priorityLoadThreshold: number;    // Umbral de prioridad / sobrecarga de sesión (def: 750 UA)
  trainingReferenceLoad: number;    // Referencia para entrenamientos estándar (def: 450 UA)
  matchReferenceLoad: number;       // Referencia para partidos oficiales (def: 700 UA)
  teamId?: string;                  // Opcional: personalización por equipo del club
  teamName?: string;                // Nombre descriptivo del equipo si aplica
  updatedAt?: string;
  updatedBy?: string;
  updatedByName?: string;
}

export interface SessionLoadAuditEntry {
  id: string;
  timestamp: string;
  modifiedBy: string;
  modifiedByName: string;
  modifiedByRole?: string;
  previousValues: SessionLoadConfig;
  newValues: SessionLoadConfig;
  reason?: string;
  teamId?: string;
}

export const DEFAULT_SESSION_LOAD_CONFIG: SessionLoadConfig = {
  targetLoad: 450,
  referenceLoad: 450,
  warningLoadThreshold: 600,
  priorityLoadThreshold: 750,
  trainingReferenceLoad: 450,
  matchReferenceLoad: 700,
};

export const SESSION_LOAD_CONFIG_METRIC_NAME = 'Configuración Referencias Carga UA';

export type SessionLoadClassificationStatus =
  | 'baja'
  | 'optima'
  | 'aviso'
  | 'alta'
  | 'sin_datos';

export interface SessionLoadClassification {
  status: SessionLoadClassificationStatus;
  label: string;
  shortLabel: string;
  colorHex: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  description: string;
}

/**
 * Valida la coherencia de los parámetros de carga de sesión en UA:
 * 0 < referenceLoad <= warningLoadThreshold < priorityLoadThreshold <= 2000
 */
export function validateSessionLoadConfig(config: Partial<SessionLoadConfig>): { valid: boolean; isValid: boolean; error?: string } {
  const {
    targetLoad,
    referenceLoad,
    warningLoadThreshold,
    priorityLoadThreshold,
    trainingReferenceLoad,
    matchReferenceLoad,
  } = config;

  if (
    targetLoad === undefined ||
    referenceLoad === undefined ||
    warningLoadThreshold === undefined ||
    priorityLoadThreshold === undefined
  ) {
    return { valid: false, isValid: false, error: 'Todos los parámetros obligatorios de carga por sesión deben estar definidos.' };
  }

  if (
    isNaN(targetLoad) ||
    isNaN(referenceLoad) ||
    isNaN(warningLoadThreshold) ||
    isNaN(priorityLoadThreshold)
  ) {
    return { valid: false, isValid: false, error: 'Los valores de carga por sesión deben ser números enteros o decimales válidos en UA.' };
  }

  if (targetLoad <= 0 || referenceLoad <= 0) {
    return { valid: false, isValid: false, error: 'El objetivo y la referencia de carga deben ser superiores a 0 UA.' };
  }

  if (referenceLoad > warningLoadThreshold) {
    return { valid: false, isValid: false, error: 'La carga de referencia no puede superar el umbral de aviso.' };
  }

  if (warningLoadThreshold >= priorityLoadThreshold) {
    return { valid: false, isValid: false, error: 'El umbral de aviso debe ser estrictamente menor que el umbral de prioridad de carga.' };
  }

  if (priorityLoadThreshold > 2000) {
    return { valid: false, isValid: false, error: 'El umbral de prioridad no debe superar 2.000 UA (límite fisiológico seguro para fútbol formativo).' };
  }

  if (trainingReferenceLoad !== undefined && trainingReferenceLoad <= 0) {
    return { valid: false, isValid: false, error: 'La referencia de entrenamiento debe ser mayor que 0 UA.' };
  }

  if (matchReferenceLoad !== undefined && matchReferenceLoad <= 0) {
    return { valid: false, isValid: false, error: 'La referencia de partido debe ser mayor que 0 UA.' };
  }

  return { valid: true, isValid: true };
}

/**
 * Clasifica una carga individual de sesión (UA) según la configuración activa.
 */
export function classifySessionLoad(
  load: number | null | undefined,
  config: SessionLoadConfig = DEFAULT_SESSION_LOAD_CONFIG,
  isMatch: boolean = false
): SessionLoadClassification {
  if (load === null || load === undefined || isNaN(load) || load < 0) {
    return {
      status: 'sin_datos',
      label: 'Sin carga computada',
      shortLabel: 'Pendiente',
      colorHex: '#94a3b8',
      badgeBg: 'bg-slate-100',
      badgeText: 'text-slate-600',
      badgeBorder: 'border-slate-200',
      description: 'Sesión pendiente de reporte de esfuerzo percibido (RPE) o minutos disputados.',
    };
  }

  const effectiveRef = isMatch ? (config.matchReferenceLoad || 700) : (config.trainingReferenceLoad || config.referenceLoad);
  const effectiveWarning = isMatch ? Math.max(config.warningLoadThreshold, 750) : config.warningLoadThreshold;
  const effectivePriority = isMatch ? Math.max(config.priorityLoadThreshold, 900) : config.priorityLoadThreshold;

  if (load < effectiveRef * 0.65) {
    return {
      status: 'baja',
      label: `Carga regenerativa / reducida (${load} UA)`,
      shortLabel: 'Baja / Reg.',
      colorHex: '#3b82f6',
      badgeBg: 'bg-blue-50',
      badgeText: 'text-blue-700',
      badgeBorder: 'border-blue-200',
      description: 'Estímulo de descarga, sesión compensatoria o participación parcial en el microciclo.',
    };
  }

  if (load <= effectiveWarning) {
    return {
      status: 'optima',
      label: `Carga en rango objetivo (${load} UA)`,
      shortLabel: 'Objetivo',
      colorHex: '#10b981',
      badgeBg: 'bg-emerald-50',
      badgeText: 'text-emerald-700',
      badgeBorder: 'border-emerald-200',
      description: 'Sesión completada dentro de los parámetros esperados de planificación deportiva.',
    };
  }

  if (load <= effectivePriority) {
    return {
      status: 'aviso',
      label: `Umbral de aviso superado (${load} UA)`,
      shortLabel: 'Carga Elevada',
      colorHex: '#f59e0b',
      badgeBg: 'bg-amber-50',
      badgeText: 'text-amber-800',
      badgeBorder: 'border-amber-200',
      description: 'Volumen e intensidad elevados. Indicador de seguimiento para modular la sesión posterior.',
    };
  }

  return {
    status: 'alta',
    label: `Umbral de prioridad superado (${load} UA)`,
    shortLabel: 'Sobrecarga',
    colorHex: '#ef4444',
    badgeBg: 'bg-rose-50',
    badgeText: 'text-rose-700',
    badgeBorder: 'border-rose-200',
    description: 'Pico de carga muy exigente. Sugerida evaluación de recuperación y fatiga residual.',
  };
}
