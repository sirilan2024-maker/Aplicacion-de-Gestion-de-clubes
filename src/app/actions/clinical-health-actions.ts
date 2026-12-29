'use server';

import {
  getClubHealthOverviewCore,
  getPlayerClinicalFileCore,
  recordClinicalInjuryCore,
  updateClinicalInjuryCore,
  updateInjuryStatusCore,
  recordRehabSessionCore,
  recordDiscomfortIncidentCore,
  recordClinicalReviewCore,
  recordRtsMilestoneCore,
  toggleRtsMilestoneCore,
  recordPlayerValuationCore,
  recordInjuryTreatmentCore,
  updateInjuryTreatmentCore,
} from '@/lib/clinical/health-module-core';

export async function getClubHealthOverviewAction(params?: { teamId?: string }) {
  return getClubHealthOverviewCore(params);
}

export async function getPlayerClinicalFileAction(playerId: string) {
  return getPlayerClinicalFileCore(playerId);
}

export async function recordClinicalInjuryAction(params: {
  playerId: string;
  injuryDate: string;
  injuryType: string;
  rtsPhase?: string;
  expectedReturnDate?: string | null;
  notes?: string;
}) {
  return recordClinicalInjuryCore(params);
}

export async function updateInjuryStatusAction(params: {
  playerId: string;
  injuryId: string;
  newStatus: 'activa' | 'recuperado';
  rtsPhase?: string;
  reason?: string;
}) {
  return updateInjuryStatusCore(params);
}

export async function recordRehabSessionAction(params: {
  playerId: string;
  injuryId: string;
  sessionDate: string;
  rtsPhase: string;
  exercisesSummary: string;
  painExperienced?: number | null;
  notes?: string;
}) {
  return recordRehabSessionCore(params);
}

export async function recordDiscomfortIncidentAction(params: {
  playerId: string;
  bodyZone: string;
  intensity: number;
  timing: string;
  description?: string;
  eventId?: string;
}) {
  return recordDiscomfortIncidentCore(params);
}

export async function recordClinicalReviewAction(params: {
  playerId: string;
  injuryId?: string | null;
  examinationDate: string;
  findings: string;
  clinicalNotes?: string;
}) {
  return recordClinicalReviewCore(params);
}

export async function recordRtsMilestoneAction(params: {
  playerId: string;
  injuryId: string;
  phase: string;
  title: string;
  completed: boolean;
  notes?: string;
}) {
  return recordRtsMilestoneCore(params);
}

export async function recordPlayerValuationAction(params: {
  playerId: string;
  injuryId?: string | null;
  assessmentDate: string;
  testName: string;
  score?: number | null;
  notes?: string;
}) {
  return recordPlayerValuationCore(params);
}

export async function updateClinicalInjuryAction(params: {
  playerId: string;
  injuryId: string;
  injuryType: string;
  rtsPhase?: string;
  expectedReturnDate?: string | null;
  notes?: string;
}) {
  return updateClinicalInjuryCore(params);
}

export async function toggleRtsMilestoneAction(params: {
  playerId: string;
  milestoneId: string;
  completed: boolean;
}) {
  return toggleRtsMilestoneCore(params);
}

export async function recordInjuryTreatmentAction(params: {
  playerId: string;
  injuryId: string;
  startDate: string;
  treatmentName: string;
  treatmentCategory?: string;
  notes?: string;
}) {
  return recordInjuryTreatmentCore(params);
}

export async function updateInjuryTreatmentAction(params: {
  playerId: string;
  treatmentId: string;
  treatmentName: string;
  notes?: string;
  status?: 'activo' | 'completado';
}) {
  return updateInjuryTreatmentCore(params);
}
