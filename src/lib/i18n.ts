import { Language } from '../types/epes';

const en = {
  // Brand & Header
  appShort: 'ASTU EPES',
  institutionName: 'Adama Science and Technology University',
  systemTitle: 'Employee Performance Evaluation System',
  signOut: 'Sign Out',
  language: 'Language',
  english: 'English',
  amharic: 'አማርኛ',
  roleView: 'Workspace View',
  productionMode: 'Production',
  demoBadge: 'Demo Record',

  // Auth Pages
  loginHeading: 'Institutional Performance Portal',
  loginSubtitle: 'Sign in with your verified university account to access role-based evaluations, scoring, and reports.',
  signInWithGoogle: 'Continue with Google Account',
  orDivider: 'or sign in with university credentials',
  emailLabel: 'Institutional Email',
  passwordLabel: 'Password',
  signInButton: 'Sign In',
  forgotPasswordLink: 'Forgot Password?',
  forgotHeading: 'Reset Institutional Password',
  forgotSubtitle: 'Enter your registered ASTU email address and we will send a secure password reset link.',
  sendResetLink: 'Send Reset Link',
  backToLogin: 'Back to Sign In',
  resetSentSuccess: 'Password reset email sent. Please check your inbox and spam folder.',

  // Navigation (All 21 Pages covered)
  navDashboard: 'Dashboard',
  navAdminDashboard: 'Admin Overview',
  navEmployeeDashboard: 'Employee Overview',
  navPeerDashboard: 'Peer Tasks',
  navSuperiorDashboard: 'Superior Overview',
  navStudentDashboard: 'Student Evaluation Portal',
  navEmployees: 'Employees',
  navDepartments: 'Departments',
  navPeriods: 'Evaluation Periods',
  navCriteria: 'Criteria & KPIs',
  navForms: 'Form Builder',
  navAssignments: 'Evaluator Assignments',
  navSelfEval: 'Self-Evaluation',
  navPeerEval: 'Peer Evaluation',
  navSuperiorEval: 'Superior Assessment',
  navStudentEval: 'Student Evaluation',
  navResults: 'Evaluation Results',
  navAnalytics: 'Analytics & Reports',
  navNotifications: 'Notifications',
  navProfile: 'My Profile',
  navSettings: 'System Settings',
  navAuditLogs: 'Audit Logs',

  // Section Groups
  groupOverview: 'Overview',
  groupAdministration: 'Administration',
  groupEvaluations: 'Evaluations',
  groupInsights: 'Insights & Governance',

  // Roles
  role_admin: 'Administrator',
  role_employee: 'Employee',
  role_peer: 'Peer Evaluator',
  role_superior: 'Superior',
  role_student: 'Student',

  // Common Actions
  save: 'Save',
  saveDraft: 'Save Draft',
  submitFinal: 'Submit Final Evaluation',
  cancel: 'Cancel',
  create: 'Create',
  edit: 'Edit',
  delete: 'Delete',
  deactivate: 'Deactivate',
  activate: 'Activate',
  reopen: 'Reopen Evaluation',
  calculateScores: 'Calculate Weighted Scores',
  exportPdf: 'Export PDF',
  exportExcel: 'Export Excel',
  search: 'Search',
  filter: 'Filter',
  all: 'All',
  refresh: 'Refresh',
  markAllRead: 'Mark All Read',
  sendAnnouncement: 'Send Announcement',
  loadDemoData: 'Load ASTU Demo Dataset',
  purgeDemoData: 'Clear Demo Records',

  // KPI & Metrics
  totalEmployees: 'Total Employees',
  activePeriods: 'Active Periods',
  completedEvaluations: 'Completed Evaluations',
  pendingEvaluations: 'Pending Evaluations',
  completionRate: 'Completion Rate',
  averageScore: 'Institutional Average',
  selfWeight: 'Self-Evaluation',
  peerWeight: 'Peer Evaluation',
  superiorWeight: 'Superior Assessment',
  studentWeight: 'Student Evaluation',
  finalScore: 'Final Weighted Score',

  // Statuses
  status_active: 'Active',
  status_inactive: 'Inactive',
  status_upcoming: 'Upcoming',
  status_closed: 'Closed',
  status_draft: 'Draft',
  status_published: 'Published',
  status_archived: 'Archived',
  status_pending: 'Pending',
  status_in_progress: 'In Progress',
  status_completed: 'Completed',
  status_submitted: 'Submitted',
  status_reopened: 'Reopened',
  status_finalized: 'Finalized',
  status_incomplete: 'Incomplete',
  config_provisional: 'Provisional Configuration',
  config_approved: 'Institutionally Approved',

  // Performance Categories
  cat_Outstanding: 'Outstanding',
  cat_VeryGood: 'Very Good',
  cat_Good: 'Good',
  cat_Satisfactory: 'Satisfactory',
  cat_NeedsImprovement: 'Needs Improvement',
  cat_Incomplete: 'Incomplete',

  // Confidentiality Notice
  confidentialityTitle: 'Confidential Feedback Protection',
  confidentialityDesc: 'Evaluator identities for peer and superior assessments are strictly withheld from candidates. Only anonymized comments and verified weighted scores are displayed in candidate results.',

  // Empty & Loading states
  loading: 'Loading institutional records...',
  noRecords: 'No records match your current view.',
  noAssignments: 'You have no assigned evaluations at this time.',
  noNotifications: 'You are all caught up. No notifications found.',
} as const;

const am: Record<keyof typeof en, string> = {
  // Brand & Header
  appShort: 'አሳቴዩ EPES',
  institutionName: 'አዳማ ሳይንስና ቴክኖሎጂ ዩኒቨርሲቲ',
  systemTitle: 'የሰራተኞች የስራ አፈጻጸም ምዘና ስርዓት',
  signOut: 'ውጣ',
  language: 'ቋንቋ',
  english: 'English',
  amharic: 'አማርኛ',
  roleView: 'የስራ ሚና እይታ',
  productionMode: 'ዋና መረጃ',
  demoBadge: 'የሙከራ መረጃ',

  // Auth Pages
  loginHeading: 'የተቋም የአፈጻጸም ምዘና መግቢያ',
  loginSubtitle: 'የስራ አፈጻጸም ምዘናዎችን፣ ነጥቦችን እና ሪፖርቶችን ለማግኘት በተረጋገጠ የዩኒቨርሲቲ መለያዎ ይግቡ።',
  signInWithGoogle: 'በGoogle መለያ ይቀጥሉ',
  orDivider: 'ወይም በዩኒቨርሲቲ ኢሜይል ይግቡ',
  emailLabel: 'የዩኒቨርሲቲ ኢሜይል',
  passwordLabel: 'የይለፍ ቃል',
  signInButton: 'ግባ',
  forgotPasswordLink: 'የይለፍ ቃል ረሱ?',
  forgotHeading: 'የይለፍ ቃል ዳግም ማስጀመር',
  forgotSubtitle: 'የተመዘገበ የአሳቴዩ ኢሜይልዎን ያስገቡና የይለፍ ቃል መቀየሪያ ሊንክ እንልክልዎታለን።',
  sendResetLink: 'የዳግም ማስጀመሪያ ሊንክ ላክ',
  backToLogin: 'ወደ መግቢያ ተመለስ',
  resetSentSuccess: 'የይለፍ ቃል መቀየሪያ ኢሜይል ተልኳል። እባክዎ ኢሜይልዎን ያረጋግጡ።',

  // Navigation
  navDashboard: 'ዳሽቦርድ',
  navAdminDashboard: 'የአስተዳዳሪ ዳሽቦርድ',
  navEmployeeDashboard: 'የሰራተኛ ዳሽቦርድ',
  navPeerDashboard: 'የአቻ ገምጋሚ ተግባራት',
  navSuperiorDashboard: 'የቅርብ ኃላፊ ዳሽቦርድ',
  navStudentDashboard: 'የተማሪ ምዘና ዳሽቦርድ',
  navEmployees: 'የሰራተኞች አስተዳደር',
  navDepartments: 'የትምህርት ክፍሎች',
  navPeriods: 'የምዘና ጊዜያት',
  navCriteria: 'የምዘና መስፈርቶች',
  navForms: 'የቅጽ ማዘጋጃ',
  navAssignments: 'የገምጋሚ ምደባ',
  navSelfEval: 'የግል ምዘና',
  navPeerEval: 'የአቻ ምዘና',
  navSuperiorEval: 'የቅርብ ኃላፊ ምዘና',
  navStudentEval: 'የተማሪ ምዘና',
  navResults: 'የምዘና ውጤቶች',
  navAnalytics: 'ትንታኔ እና ሪፖርቶች',
  navNotifications: 'ማሳወቂያዎች',
  navProfile: 'የግል መገለጫ',
  navSettings: 'የስርዓት ቅንብሮች',
  navAuditLogs: 'የስርዓት እንቅስቃሴ መዝገብ',

  // Section Groups
  groupOverview: 'አጠቃላይ እይታ',
  groupAdministration: 'አስተዳደር',
  groupEvaluations: 'ምዘናዎች',
  groupInsights: 'ትንታኔ እና ቁጥጥር',

  // Roles
  role_admin: 'አስተዳዳሪ',
  role_employee: 'ሰራተኛ',
  role_peer: 'የአቻ ገምጋሚ',
  role_superior: 'የቅርብ ኃላፊ',
  role_student: 'ተማሪ',

  // Common Actions
  save: 'አስቀምጥ',
  saveDraft: 'ረቂቅ አስቀምጥ',
  submitFinal: 'የመጨረሻ ምዘና አስረክብ',
  cancel: 'ሰርዝ',
  create: 'ፍጠር',
  edit: 'አስተካክል',
  delete: 'ሰርዝ',
  deactivate: 'አግድ',
  activate: 'አንቃ',
  reopen: 'ምዘና ዳግም ክፈት',
  calculateScores: 'የተመጣጠነ ውጤት አስላ',
  exportPdf: 'PDF አውርድ',
  exportExcel: 'Excel አውርድ',
  search: 'ፈልግ',
  filter: 'አጣራ',
  all: 'ሁሉም',
  refresh: 'አድስ',
  markAllRead: 'ሁሉንም የተነበበ አድርግ',
  sendAnnouncement: 'ማስታወቂያ ላክ',
  loadDemoData: 'የአሳቴዩ ናሙና መረጃ ጫን',
  purgeDemoData: 'የናሙና መረጃ አጽዳ',

  // KPI & Metrics
  totalEmployees: 'ጠቅላላ ሰራተኞች',
  activePeriods: 'ንቁ የምዘና ጊዜያት',
  completedEvaluations: 'የተጠናቀቁ ምዘናዎች',
  pendingEvaluations: 'በመጠባበቅ ላይ ያሉ',
  completionRate: 'የመጠናቀቅ መጠን',
  averageScore: 'የተቋም አማካይ ውጤት',
  selfWeight: 'የግል ምዘና',
  peerWeight: 'የአቻ ምዘና',
  superiorWeight: 'የቅርብ ኃላፊ ምዘና',
  studentWeight: 'የተማሪ ምዘና',
  finalScore: 'የመጨረሻ የተመጣጠነ ውጤት',

  // Statuses
  status_active: 'ንቁ',
  status_inactive: 'የቆመ',
  status_upcoming: 'የሚመጣ',
  status_closed: 'የተዘጋ',
  status_draft: 'ረቂቅ',
  status_published: 'የታተመ',
  status_archived: 'የተቀመጠ',
  status_pending: 'በመጠባበቅ ላይ',
  status_in_progress: 'በሂደት ላይ',
  status_completed: 'የተጠናቀቀ',
  status_submitted: 'የቀረበ',
  status_reopened: 'ዳግም የተከፈተ',
  status_finalized: 'የተረጋገጠ',
  status_incomplete: 'ያልተሟላ',
  config_provisional: 'ጊዜያዊ ቅንብር',
  config_approved: 'በተቋም የጸደቀ',

  // Performance Categories
  cat_Outstanding: 'እጅግ በጣም ጥሩ',
  cat_VeryGood: 'በጣም ጥሩ',
  cat_Good: 'ጥሩ',
  cat_Satisfactory: 'አጥጋቢ',
  cat_NeedsImprovement: 'ማሻሻያ የሚያስፈልገው',
  cat_Incomplete: 'ያልተሟላ',

  // Confidentiality Notice
  confidentialityTitle: 'የሚስጥራዊ ግብረመልስ ጥበቃ',
  confidentialityDesc: 'የአቻ እና የቅርብ ኃላፊ ገምጋሚዎች ማንነት ለተመዛኙ ሰራተኛ በጥብቅ ይጠበቃል። በውጤት ገጹ ላይ ስም-አልባ አስተያየቶች እና የተረጋገጡ ነጥቦች ብቻ ይታያሉ።',

  // Empty & Loading states
  loading: 'የተቋም መረጃዎች በመጫን ላይ...',
  noRecords: 'ለአሁኑ እይታ ምንም መረጃ አልተገኘም።',
  noAssignments: 'በአሁኑ ጊዜ የተመደበልዎት ምዘና የለም።',
  noNotifications: 'ምንም አዲስ ማሳወቂያ የለም።',
};

export type TranslationKey = keyof typeof en;

export const translations: Record<Language, Record<TranslationKey, string>> = {
  en,
  am,
};

export function translate(lang: Language, key: TranslationKey): string {
  return translations[lang][key] ?? translations.en[key];
}

export function translateCategory(lang: Language, category: string): string {
  switch (category) {
    case 'Outstanding':
      return translate(lang, 'cat_Outstanding');
    case 'Very Good':
      return translate(lang, 'cat_VeryGood');
    case 'Good':
      return translate(lang, 'cat_Good');
    case 'Satisfactory':
      return translate(lang, 'cat_Satisfactory');
    case 'Needs Improvement':
      return translate(lang, 'cat_NeedsImprovement');
    default:
      return translate(lang, 'cat_Incomplete');
  }
}
