'use server';

import {
  acceptOwnHooperRpeConsentCore,
  getActiveHooperRpeLegalDocumentCore,
  getAdminHooperRpeConsentAuditPanelCore,
  getOwnHooperRpeConsentStatusCore,
  revokeOwnHooperRpeConsentCore,
  type ActiveHooperRpeDocument,
  type AdminHooperRpeConsentPanelResult,
  type ConsentDecisionActionResult,
  type OwnHooperRpeConsentStatus,
} from '@/lib/performance/hooper-rpe-consent-service';

export async function getActiveHooperRpeLegalDocumentAction(): Promise<{
  success: boolean;
  document: ActiveHooperRpeDocument | null;
  error?: string;
}> {
  return getActiveHooperRpeLegalDocumentCore();
}

export async function getOwnHooperRpeConsentStatusAction(): Promise<OwnHooperRpeConsentStatus> {
  return getOwnHooperRpeConsentStatusCore();
}

export async function acceptOwnHooperRpeConsentAction(params: {
  hasReadInformation: boolean;
  grantsExplicitConsent: boolean;
}): Promise<ConsentDecisionActionResult> {
  return acceptOwnHooperRpeConsentCore(params);
}

export async function revokeOwnHooperRpeConsentAction(): Promise<ConsentDecisionActionResult> {
  return revokeOwnHooperRpeConsentCore();
}

export async function getAdminHooperRpeConsentAuditPanelAction(params?: {
  includeTechnicalEvidence?: boolean;
}): Promise<AdminHooperRpeConsentPanelResult> {
  return getAdminHooperRpeConsentAuditPanelCore(params);
}
