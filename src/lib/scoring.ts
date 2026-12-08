import { auth } from './firebase';
import {
  CategoryThresholds,
  EvaluationType,
  PerformanceCategory,
  ScoringConfigStatus,
  ScoringWeights,
  SystemSettings,
} from '../types/epes';

export const DEFAULT_SYSTEM_SETTINGS: Omit<SystemSettings, 'id' | 'updatedAt'> = {
  institutionName: 'Adama Science and Technology University (ASTU)',
  institutionNameAm: 'አዳማ ሳይንስና ቴክኖሎጂ ዩኒቨርሲቲ (አሳቴዩ)',
  scoringStatus: 'provisional',
  weights: {
    self: 10,
    peer: 20,
    superior: 70,
    student: 0,
  },
  thresholds: {
    outstanding: 90,
    veryGood: 80,
    good: 70,
    satisfactory: 60,
  },
  emailNotificationsEnabled: true,
  pushNotificationsEnabled: true,
  updatedBy: 'system',
};

export interface WeightedCalculationResponse {
  status: 'incomplete' | 'finalized';
  missingComponents: EvaluationType[];
  selfScore: number;
  peerScore: number;
  superiorScore: number;
  studentScore: number;
  finalScore: number;
  category: PerformanceCategory;
  configStatus: ScoringConfigStatus;
  breakdown: {
    selfContribution: number;
    peerContribution: number;
    superiorContribution: number;
    studentContribution: number;
  };
  calculatedAt: string;
}

export function classifyPerformance(
  score: number,
  thresholds: CategoryThresholds
): PerformanceCategory {
  if (score >= thresholds.outstanding) return 'Outstanding';
  if (score >= thresholds.veryGood) return 'Very Good';
  if (score >= thresholds.good) return 'Good';
  if (score >= thresholds.satisfactory) return 'Satisfactory';
  return 'Needs Improvement';
}

export function computeLocalWeightedScore(params: {
  selfScore: number | null;
  peerScores: number[];
  superiorScore: number | null;
  studentScores?: number[];
  weights: ScoringWeights;
  thresholds: CategoryThresholds;
  requiredTypes: EvaluationType[];
  configStatus: ScoringConfigStatus;
}): WeightedCalculationResponse {
  const {
    selfScore,
    peerScores,
    superiorScore,
    studentScores = [],
    weights,
    thresholds,
    requiredTypes,
    configStatus,
  } = params;

  const studentWeight = weights.student ?? 0;

  const avgPeer =
    peerScores.length > 0
      ? Number((peerScores.reduce((sum, s) => sum + s, 0) / peerScores.length).toFixed(2))
      : null;

  const avgStudent =
    studentScores.length > 0
      ? Number((studentScores.reduce((sum, s) => sum + s, 0) / studentScores.length).toFixed(2))
      : null;

  const missing: EvaluationType[] = [];
  if (requiredTypes.includes('self') && weights.self > 0 && selfScore === null) missing.push('self');
  if (requiredTypes.includes('peer') && weights.peer > 0 && avgPeer === null) missing.push('peer');
  if (requiredTypes.includes('superior') && weights.superior > 0 && superiorScore === null) {
    missing.push('superior');
  }
  if (requiredTypes.includes('student') && studentWeight > 0 && avgStudent === null) {
    missing.push('student');
  }

  if (missing.length > 0) {
    return {
      status: 'incomplete',
      missingComponents: missing,
      selfScore: selfScore ?? -1,
      peerScore: avgPeer ?? -1,
      superiorScore: superiorScore ?? -1,
      studentScore: avgStudent ?? -1,
      finalScore: 0,
      category: 'Incomplete',
      configStatus,
      breakdown: {
        selfContribution: 0,
        peerContribution: 0,
        superiorContribution: 0,
        studentContribution: 0,
      },
      calculatedAt: new Date().toISOString(),
    };
  }

  const selfContribution = Number((((selfScore ?? 0) * weights.self) / 100).toFixed(2));
  const peerContribution = Number((((avgPeer ?? 0) * weights.peer) / 100).toFixed(2));
  const superiorContribution = Number((((superiorScore ?? 0) * weights.superior) / 100).toFixed(2));
  const studentContribution = Number((((avgStudent ?? 0) * studentWeight) / 100).toFixed(2));
  const finalScore = Number(
    Math.min(
      100,
      Math.max(0, selfContribution + peerContribution + superiorContribution + studentContribution)
    ).toFixed(2)
  );

  return {
    status: 'finalized',
    missingComponents: [],
    selfScore: selfScore ?? 0,
    peerScore: avgPeer ?? 0,
    superiorScore: superiorScore ?? 0,
    studentScore: avgStudent ?? -1,
    finalScore,
    category: classifyPerformance(finalScore, thresholds),
    configStatus,
    breakdown: {
      selfContribution,
      peerContribution,
      superiorContribution,
      studentContribution,
    },
    calculatedAt: new Date().toISOString(),
  };
}

export async function calculateScoreViaApi(params: {
  selfScore: number | null;
  peerScores: number[];
  superiorScore: number | null;
  studentScores?: number[];
  weights: ScoringWeights;
  thresholds: CategoryThresholds;
  requiredTypes: EvaluationType[];
  configStatus: ScoringConfigStatus;
}): Promise<WeightedCalculationResponse> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return computeLocalWeightedScore(params);
  }
  try {
    const res = await fetch('/api/scoring/calculate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      return computeLocalWeightedScore(params);
    }
    return (await res.json()) as WeightedCalculationResponse;
  } catch {
    return computeLocalWeightedScore(params);
  }
}

export async function dispatchEmailNotificationApi(payload: {
  to: string;
  subject: string;
  message: string;
  recipientName?: string;
  category: 'assignment' | 'period' | 'deadline' | 'submission' | 'result' | 'announcement';
}): Promise<{ ok: boolean; dispatched: boolean; mode?: string; message?: string }> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return { ok: false, dispatched: false, message: 'Not authenticated.' };
  }
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch('/api/notifications/email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    return (await res.json()) as { ok: boolean; dispatched: boolean; mode?: string; message?: string };
  } catch {
    return { ok: true, dispatched: false, mode: 'smtp_timeout', message: 'In-app notification stored; email delivery skipped.' };
  } finally {
    window.clearTimeout(timeoutId);
  }
}
