/**
 * Sporting Saladar — Tipos y Constantes de Control Independiente Hooper/RPE por Equipo
 * Archivo: src/lib/performance/team-health-shared.ts
 */

export const SENIOR_PILOT_TEAM_ID = 'c29af0ae-55aa-4bd2-87f0-7697189d5293';

export type HealthMetricChannel = 'hooper' | 'rpe';

export interface TeamHealthCollectionConfigItem {
  teamId: string;
  teamName: string;
  category: string;
  hooperEnabled: boolean;
  rpeEnabled: boolean;
  isInitiallyEnableable: boolean;
  dpoAuthorizedAt?: string | null;
  dpoAuthorizationRef?: string | null;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export const INVALID_DPO_PLACEHOLDERS = new Set<string>([
  'PENDIENTE_DE_DOCUMENTAR',
  'PENDIENTE',
  'SIN_DOCUMENTAR',
  'TODO',
  'TBD',
  'N/A',
  'NA',
  'NULL',
  'NONE',
]);

/**
 * Comprueba si la referencia de aprobación institucional / validación jurídica EIPD del tratamiento
 * (`dpo_authorization_ref`) es formalmente válida (no nula, no vacía y distinta de placeholders).
 *
 * NOTA SEMÁNTICA (Art. 9 y Art. 35 RGPD):
 * - El campo `dpo_authorization_ref` representa la referencia formal de aprobación institucional
 *   del Responsable del Tratamiento (acuerdo de Junta Directiva / validación jurídica EIPD / dictamen DPD)
 *   que habilita el canal Hooper/RPE a nivel de equipo.
 * - Esta aprobación institucional a nivel de equipo es INDEPENDIENTE y NO sustituye al consentimiento
 *   explícito individual de cada jugador o de su representante legal acreditado (Art. 9.2.a RGPD),
 *   el cual se verifica individualmente por separado en `verifyPlayerHealthCollectionConsent`.
 */
export function isValidDpoAuthorizationRef(ref: string | null | undefined): boolean {
  if (typeof ref !== 'string') return false;
  const trimmed = ref.trim();
  if (trimmed.length < 5) return false;
  if (INVALID_DPO_PLACEHOLDERS.has(trimmed.toUpperCase())) return false;
  return true;
}

export interface TeamHealthCollectionAuditEntry {
  id: string;
  timestamp: string;
  teamId: string;
  teamName?: string;
  modifiedBy: string;
  modifiedByName: string;
  modifiedByRole: string;
  previousValues: {
    hooperEnabled: boolean;
    rpeEnabled: boolean;
    dpoAuthorizationRef?: string | null;
  };
  newValues: {
    hooperEnabled: boolean;
    rpeEnabled: boolean;
    dpoAuthorizationRef?: string | null;
  };
  reason: string;
  dpoAuthorizationRef?: string | null;
}
