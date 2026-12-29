'use server';

import {
  evaluateArt17ErasureRequestCore,
  executePlayerPerformancePurgeCore,
  getClubRetentionPolicyCore,
  markPlayerDefinitiveOffboardingCore,
  type ClubRetentionPolicy,
  type ErasureEvaluationResult,
  type LegalHoldReasonCode,
  type PurgePerformanceResult,
} from '@/lib/performance/retention-service';

export async function getClubRetentionPolicyAction(): Promise<{
  success: boolean;
  policy?: ClubRetentionPolicy;
  error?: string;
}> {
  return getClubRetentionPolicyCore();
}

export async function markPlayerDefinitiveOffboardingAction(
  playerId: string
): Promise<{ success: boolean; offboardedAt?: string; error?: string }> {
  return markPlayerDefinitiveOffboardingCore(playerId);
}

export async function evaluateArt17ErasureRequestAction(
  playerId: string,
  hasActiveClaim: boolean = false
): Promise<ErasureEvaluationResult> {
  return evaluateArt17ErasureRequestCore({ playerId, hasActiveClaim });
}

export async function executePlayerPerformancePurgeAction(params: {
  playerId: string;
  mode: 'manual_erasure' | 'scheduled_purge' | 'erasure_art17';
  erasureRequestId?: string | null;
  reasonCode?: LegalHoldReasonCode;
  legalRef?: string | null;
  dryRun?: boolean;
}): Promise<PurgePerformanceResult> {
  return executePlayerPerformancePurgeCore(params);
}
