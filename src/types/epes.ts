export type UserRole = 'admin' | 'employee' | 'peer' | 'superior' | 'student';
export type EvaluationType = 'self' | 'peer' | 'superior' | 'student';
export type Language = 'en' | 'am';
export type ScoringConfigStatus = 'provisional' | 'approved';
export type PerformanceCategory =
  | 'Outstanding'
  | 'Very Good'
  | 'Good'
  | 'Satisfactory'
  | 'Needs Improvement'
  | 'Incomplete';

export type PageRoute =
  | 'login'
  | 'forgot-password'
  | 'admin-dashboard'
  | 'employee-dashboard'
  | 'peer-dashboard'
  | 'superior-dashboard'
  | 'student-dashboard'
  | 'employees'
  | 'departments'
  | 'periods'
  | 'criteria'
  | 'forms'
  | 'assignments'
  | 'self-evaluation'
  | 'peer-evaluation'
  | 'superior-assessment'
  | 'student-evaluation'
  | 'results'
  | 'analytics'
  | 'notifications'
  | 'profile'
  | 'settings'
  | 'audit-logs';

/**
 * Verbatim validation constants synchronized with firebase-blueprint.json and firestore.rules
 */
export const VALIDATION_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  CODE_PATTERN: /^[A-Z0-9-]+$/,
  MAX_ID_LENGTH: 128,
  MAX_NAME_LENGTH: 120,
  MAX_TITLE_LENGTH: 140,
  MAX_TITLE_AM_LENGTH: 180,
  MAX_DESC_LENGTH: 500,
  MAX_CRITERION_DESC_LENGTH: 600,
  MAX_INSTRUCTIONS_LENGTH: 1000,
  MAX_COMMENTS_LENGTH: 3000,
  MAX_RECOMMENDATIONS_LENGTH: 2000,
  MAX_CRITERIA_PER_FORM: 30,
  MAX_FEEDBACK_ITEMS: 20,
  MAX_AUDIT_DETAILS_LENGTH: 600,
} as const;

export interface UserProfile {
  id: string;
  uid: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone?: string;
  role: UserRole;
  departmentId: string;
  departmentName: string;
  jobTitle: string;
  employmentDate?: string;
  status: 'active' | 'inactive';
  preferredLanguage: Language;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserDirectoryEntry {
  id: string;
  uid: string;
  employeeCode: string;
  fullName: string;
  role: UserRole;
  departmentId: string;
  departmentName: string;
  jobTitle: string;
  status: 'active' | 'inactive';
  isDemo: boolean;
  updatedAt?: unknown;
}

export interface Department {
  id: string;
  code: string;
  name: string;
  nameAm: string;
  headId: string;
  headName: string;
  description: string;
  status: 'active' | 'inactive';
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EvaluationPeriod {
  id: string;
  title: string;
  titleAm: string;
  academicYear: string;
  startDate: string;
  endDate: string;
  status: 'upcoming' | 'active' | 'closed';
  enabledTypes: EvaluationType[];
  scoringConfigStatus: ScoringConfigStatus;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EvaluationCriterion {
  id: string;
  title: string;
  titleAm: string;
  description: string;
  descriptionAm: string;
  category: string;
  maxScore: number;
  weight: number;
  applicableTypes: EvaluationType[];
  isActive: boolean;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EvaluationForm {
  id: string;
  title: string;
  titleAm: string;
  evaluationType: EvaluationType;
  periodId: string;
  criteriaIds: string[];
  instructions: string;
  instructionsAm: string;
  status: 'draft' | 'published' | 'archived';
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EvaluatorAssignment {
  id: string;
  periodId: string;
  formId: string;
  candidateId: string;
  candidateName: string;
  candidateDepartmentId: string;
  candidateDepartmentName: string;
  evaluatorId: string;
  evaluatorName: string;
  evaluationType: EvaluationType;
  status: 'pending' | 'in_progress' | 'completed' | 'reopened';
  dueDate: string;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EvaluationSubmission {
  id: string;
  periodId: string;
  assignmentId: string;
  formId: string;
  candidateId: string;
  evaluatorId: string;
  departmentId: string;
  evaluationType: EvaluationType;
  ratings: Record<string, number>;
  totalScore: number;
  comments: string;
  recommendations: string;
  status: 'draft' | 'submitted' | 'reopened';
  isDemo: boolean;
  submittedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AnonymizedFeedbackItem {
  type: 'peer' | 'superior' | 'student';
  comment: string;
  recommendation?: string;
}

export interface ScoringWeights {
  self: number;
  peer: number;
  superior: number;
  student?: number;
}

export interface CategoryThresholds {
  outstanding: number;
  veryGood: number;
  good: number;
  satisfactory: number;
}

export interface EvaluationResult {
  id: string;
  periodId: string;
  periodTitle: string;
  candidateId: string;
  candidateName: string;
  departmentId: string;
  departmentName: string;
  selfScore: number;
  peerScore: number;
  superiorScore: number;
  studentScore?: number;
  finalScore: number;
  category: PerformanceCategory;
  weightsSnapshot: ScoringWeights;
  configStatus: ScoringConfigStatus;
  anonymizedFeedback: AnonymizedFeedbackItem[];
  missingComponents: EvaluationType[];
  status: 'incomplete' | 'finalized';
  calculationCount: number;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  title: string;
  titleAm: string;
  message: string;
  messageAm: string;
  type: 'assignment' | 'period' | 'deadline' | 'submission' | 'result' | 'announcement';
  isRead: boolean;
  emailDispatched: boolean;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  resourceType: string;
  resourceId: string;
  details: string;
  createdAt?: unknown;
}

export interface SystemSettings {
  id: string;
  institutionName: string;
  institutionNameAm: string;
  scoringStatus: ScoringConfigStatus;
  weights: ScoringWeights;
  thresholds: CategoryThresholds;
  emailNotificationsEnabled: boolean;
  pushNotificationsEnabled: boolean;
  updatedBy: string;
  updatedAt?: unknown;
}
