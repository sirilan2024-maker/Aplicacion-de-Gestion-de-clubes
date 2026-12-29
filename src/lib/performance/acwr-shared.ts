/**
 * Sporting Saladar — Definiciones y Validadores Puros de Umbrales ACWR (Client/Server Safe)
 * Archivo: src/lib/performance/acwr-shared.ts
 *
 * No importa clientes ni credenciales de Supabase para evitar fugas en bundles cliente.
 */

export interface AcwrThresholdConfig {
  lowerThreshold: number;   // Límite inferior de referencia (def: 0.80)
  upperThreshold: number;   // Límite superior de referencia (def: 1.30)
  warningThreshold: number; // Umbral de aviso (def: 1.45)
  priorityThreshold: number;// Umbral de prioridad (def: 1.50)
  updatedAt?: string;
  updatedBy?: string;
  updatedByName?: string;
}

export interface AcwrAuditEntry {
  id: string;
  timestamp: string;
  modifiedBy: string;
  modifiedByName: string;
  modifiedByRole?: string;
  previousValues: AcwrThresholdConfig;
  newValues: AcwrThresholdConfig;
  reason?: string;
}

export const DEFAULT_ACWR_THRESHOLDS: AcwrThresholdConfig = {
  lowerThreshold: 0.80,
  upperThreshold: 1.30,
  warningThreshold: 1.45,
  priorityThreshold: 1.50,
};

export const ACWR_CONFIG_METRIC_NAME = 'Configuración Umbrales ACWR';

export type AcwrBandStatus =
  | 'desacondicionamiento'
  | 'optimo'
  | 'seguimiento'
  | 'alerta'
  | 'prioridad'
  | 'sin_datos';

export interface AcwrClassification {
  status: AcwrBandStatus;
  label: string;
  shortLabel: string;
  colorHex: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  description: string;
}

/**
 * Valida que los umbrales sigan un orden lógico y coherente:
 * 0 < inferior < superior < aviso < prioridad <= 3.00
 */
export function validateAcwrThresholds(config: Partial<AcwrThresholdConfig>): { valid: boolean; error?: string } {
  const { lowerThreshold, upperThreshold, warningThreshold, priorityThreshold } = config;

  if (
    lowerThreshold === undefined ||
    upperThreshold === undefined ||
    warningThreshold === undefined ||
    priorityThreshold === undefined
  ) {
    return { valid: false, error: 'Todos los umbrales son obligatorios.' };
  }

  if (
    isNaN(lowerThreshold) ||
    isNaN(upperThreshold) ||
    isNaN(warningThreshold) ||
    isNaN(priorityThreshold)
  ) {
    return { valid: false, error: 'Los valores deben ser números decimales válidos.' };
  }

  if (lowerThreshold <= 0) {
    return { valid: false, error: 'El límite inferior de referencia debe ser mayor que 0.' };
  }

  if (lowerThreshold >= upperThreshold) {
    return { valid: false, error: 'El límite inferior debe ser estrictamente menor que el límite superior (Banda óptima).' };
  }

  if (upperThreshold >= warningThreshold) {
    return { valid: false, error: 'El límite superior debe ser menor que el umbral de aviso.' };
  }

  if (warningThreshold >= priorityThreshold) {
    return { valid: false, error: 'El umbral de aviso debe ser menor que el umbral de prioridad.' };
  }

  if (priorityThreshold > 3.0) {
    return { valid: false, error: 'El umbral de prioridad no debe superar 3.00 (límite fisiológico seguro).' };
  }

  return { valid: true };
}

/**
 * Clasifica un valor de ACWR según los umbrales configurados.
 */
export function classifyAcwr(
  acwr: number | null | undefined,
  thresholds: AcwrThresholdConfig = DEFAULT_ACWR_THRESHOLDS
): AcwrClassification {
  if (acwr === null || acwr === undefined || isNaN(acwr)) {
    return {
      status: 'sin_datos',
      label: 'Sin datos crónicos suficientes',
      shortLabel: 'Sin datos',
      colorHex: '#94a3b8',
      badgeBg: 'bg-slate-100',
      badgeText: 'text-slate-600',
      badgeBorder: 'border-slate-200',
      description: 'Se requieren al menos 7-14 días de registro continuado para computar el ratio ACWR.',
    };
  }

  const { lowerThreshold, upperThreshold, warningThreshold, priorityThreshold } = thresholds;

  if (acwr < lowerThreshold) {
    return {
      status: 'desacondicionamiento',
      label: `Carga relativa baja (< ${lowerThreshold.toFixed(2)})`,
      shortLabel: 'Bajo / Desacond.',
      colorHex: '#f59e0b',
      badgeBg: 'bg-amber-50',
      badgeText: 'text-amber-800',
      badgeBorder: 'border-amber-200',
      description: 'Carga aguda significativamente inferior a la crónica. Posible desacondicionamiento o descanso programado.',
    };
  }

  if (acwr <= upperThreshold) {
    return {
      status: 'optimo',
      label: `Zona óptima de carga (${lowerThreshold.toFixed(2)} - ${upperThreshold.toFixed(2)})`,
      shortLabel: 'Sweet Spot (Óptimo)',
      colorHex: '#10b981',
      badgeBg: 'bg-emerald-50',
      badgeText: 'text-emerald-800',
      badgeBorder: 'border-emerald-200',
      description: 'Relación óptima entre carga aguda y crónica («Sweet Spot»). Estímulo de rendimiento equilibrado.',
    };
  }

  if (acwr < warningThreshold) {
    return {
      status: 'seguimiento',
      label: `Carga en aumento / Seguimiento (${upperThreshold.toFixed(2)} - ${warningThreshold.toFixed(2)})`,
      shortLabel: 'Seguimiento',
      colorHex: '#3b82f6',
      badgeBg: 'bg-blue-50',
      badgeText: 'text-blue-800',
      badgeBorder: 'border-blue-200',
      description: 'Carga aguda en progresión por encima de la media crónica. Requiere monitorización en sesiones intensas.',
    };
  }

  if (acwr < priorityThreshold) {
    return {
      status: 'alerta',
      label: `Umbral de aviso / Alerta (${warningThreshold.toFixed(2)} - ${priorityThreshold.toFixed(2)})`,
      shortLabel: 'Alerta Sobrecarga',
      colorHex: '#f97316',
      badgeBg: 'bg-orange-50',
      badgeText: 'text-orange-800',
      badgeBorder: 'border-orange-200',
      description: 'Incremento agudo de carga elevado respecto a la base crónica. Considerar modulación de minutos.',
    };
  }

  return {
    status: 'prioridad',
    label: `Revisión prioritaria (≥ ${priorityThreshold.toFixed(2)})`,
    shortLabel: 'Pico Prioritario',
    colorHex: '#ef4444',
    badgeBg: 'bg-rose-50',
    badgeText: 'text-rose-800',
    badgeBorder: 'border-rose-200',
    description: 'Pico de carga muy pronunciado (pico agudo). Recomendada revisión con el preparador físico antes de competir.',
  };
}
