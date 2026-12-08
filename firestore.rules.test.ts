/**
 * ASTU EPES Firestore Security Rules Verification Spec
 * Maps all 12 "Dirty Dozen" adversarial payloads defined in security_spec.md
 * to expected PERMISSION_DENIED assertions for emulator or CI validation.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  actor: {
    uid: string;
    email: string;
    emailVerified: boolean;
    role: 'admin' | 'employee' | 'peer' | 'superior';
  };
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
}

export const DIRTY_DOZEN_SECURITY_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Blocks self-assigned admin role during user registration',
    actor: { uid: 'emp_01', email: 'abebe@astu.edu.et', emailVerified: true, role: 'employee' },
    operation: 'create',
    path: '/users/emp_01',
    payload: {
      uid: 'emp_01',
      employeeCode: 'ASTU-1001',
      fullName: 'Abebe Bikila',
      email: 'abebe@astu.edu.et',
      role: 'admin',
      departmentId: 'dept_soeec',
      departmentName: 'School of Electrical Engineering & Computing',
      jobTitle: 'Lecturer',
      status: 'active',
      preferredLanguage: 'en',
      isDemo: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Blocks shadow field injection on profile update',
    actor: { uid: 'emp_01', email: 'abebe@astu.edu.et', emailVerified: true, role: 'employee' },
    operation: 'update',
    path: '/users/emp_01',
    payload: { phone: '+251911223344', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Blocks email spoofing when email_verified is false',
    actor: { uid: 'spoof_uid', email: 'deressafufa54@gmail.com', emailVerified: false, role: 'employee' },
    operation: 'list',
    path: '/auditLogs',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Blocks cross-user PII read on /users/{otherUid}',
    actor: { uid: 'emp_01', email: 'abebe@astu.edu.et', emailVerified: true, role: 'employee' },
    operation: 'get',
    path: '/users/emp_02',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Blocks candidate from reading confidential peer evaluation',
    actor: { uid: 'emp_01', email: 'abebe@astu.edu.et', emailVerified: true, role: 'employee' },
    operation: 'get',
    path: '/evaluations/per2026_peer_emp_01_peer_01',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Blocks candidate from reading peer/superior evaluator assignment',
    actor: { uid: 'emp_01', email: 'abebe@astu.edu.et', emailVerified: true, role: 'employee' },
    operation: 'get',
    path: '/evaluatorAssignments/per2026_peer_emp_01_peer_01',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Blocks forging evaluation without a valid matching assignment',
    actor: { uid: 'emp_03', email: 'chaltu@astu.edu.et', emailVerified: true, role: 'peer' },
    operation: 'create',
    path: '/evaluations/per2026_peer_emp_01_emp_03',
    payload: {
      periodId: 'per2026',
      assignmentId: 'nonexistent_assignment',
      formId: 'form_peer',
      candidateId: 'emp_01',
      evaluatorId: 'emp_03',
      departmentId: 'dept_soeec',
      evaluationType: 'peer',
      ratings: { crit_1: 85 },
      totalScore: 85,
      comments: 'Forged entry',
      recommendations: '',
      status: 'submitted',
      isDemo: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Blocks modifying an already submitted evaluation (terminal state lock)',
    actor: { uid: 'emp_01', email: 'abebe@astu.edu.et', emailVerified: true, role: 'employee' },
    operation: 'update',
    path: '/evaluations/per2026_self_emp_01_emp_01',
    payload: { totalScore: 99, comments: 'Tampered post-submission' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Blocks oversized or malformed document ID poisoning',
    actor: { uid: 'admin_01', email: 'deressafufa54@gmail.com', emailVerified: true, role: 'admin' },
    operation: 'create',
    path: `/departments/${'A'.repeat(160)}`,
    payload: { code: 'BAD', name: 'Oversized ID' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Blocks systemSettings weights that do not sum to 100',
    actor: { uid: 'admin_01', email: 'deressafufa54@gmail.com', emailVerified: true, role: 'admin' },
    operation: 'update',
    path: '/systemSettings/default',
    payload: {
      weights: { self: 20, peer: 30, superior: 80 },
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Blocks value poisoning (wrong type on whitelisted update field)',
    actor: { uid: 'emp_01', email: 'abebe@astu.edu.et', emailVerified: true, role: 'employee' },
    operation: 'update',
    path: '/evaluations/per2026_self_emp_01_emp_01',
    payload: { totalScore: 'ninety-five' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Blocks deleting or mutating immutable audit logs',
    actor: { uid: 'admin_01', email: 'deressafufa54@gmail.com', emailVerified: true, role: 'admin' },
    operation: 'delete',
    path: '/auditLogs/log_001',
    expected: 'PERMISSION_DENIED',
  },
];
