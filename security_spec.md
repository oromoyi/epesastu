# ASTU EPES Security Specification (Phase 0 TDD)

## 1. Core Data & Confidentiality Invariants
1. **Role Integrity & No Self-Elevation**: Only verified institutional Administrators may create or modify another user's `role` or `status`. A newly registering user may only register with `role == 'employee'` (unless matching the verified bootstrapped admin email).
2. **PII Isolation**: `/users/{userId}` holds private PII (`email`, `phone`) and is readable strictly by `isOwner(userId)` or `isAdmin()`. Non-PII institutional lookups use `/userDirectory/{userId}`.
3. **Evaluator Anonymity (Confidentiality Boundary)**:
   - `/evaluations/{evaluationId}` contains `evaluatorId` and is readable ONLY by `isAdmin()` or `resource.data.evaluatorId == request.auth.uid`. A candidate employee can NEVER read peer or superior evaluation documents.
   - `/evaluatorAssignments/{assignmentId}` is readable ONLY by `isAdmin()`, the assigned `evaluatorId`, or the `candidateId` strictly when `evaluationType == 'self'`.
   - Candidates view their scores and anonymized comments strictly through `/evaluationResults/{resultId}`, which never stores `evaluatorId` or evaluator names.
4. **Assignment-Bound Evaluation Submission**: An evaluator may only create an evaluation if an assignment exists in `/evaluatorAssignments/{assignmentId}` matching their `request.auth.uid`, the `candidateId`, `periodId`, and `evaluationType`.
5. **Terminal State Locking**: Once an evaluation reaches `status == 'submitted'`, the evaluator cannot alter scores or comments unless an Administrator reopens the evaluation (`status == 'reopened'`).
6. **Weighted Scoring Integrity**: `systemSettings` weights (`self + peer + superior`) must equal `100`, with each weight between `0` and `100`, and thresholds strictly descending (`outstanding > veryGood > good > satisfactory >= 0`).
7. **Immutable Audit Trail**: `/auditLogs/{logId}` is strictly append-only (`update` and `delete` denied for all users including admins) and readable only by Admins.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Self-Assigned Admin Escalation** (`POST /users/emp_01`):
   `{ "uid": "emp_01", "role": "admin", "status": "active", ... }` as non-admin -> **DENY**
2. **Shadow Field Injection on Profile Update** (`PATCH /users/emp_01`):
   `{ "phone": "+251911000000", "isAdmin": true, "updatedAt": "<serverTime>" }` -> **DENY**
3. **Unverified Email Admin Spoofing** (any Admin route):
   Token `{ email: "deressafufa54@gmail.com", email_verified: false }` -> **DENY**
4. **PII Blanket Access** (`GET /users/emp_02` as `emp_01`):
   Cross-user read on `/users/{otherUid}` -> **DENY**
5. **Candidate Breaching Peer Evaluator Identity** (`GET /evaluations/per1_peer_emp01_peer01` as `emp_01`):
   Candidate attempts to read peer evaluation document -> **DENY**
6. **Candidate Listing Peer Assignments** (`LIST /evaluatorAssignments` where `candidateId == 'emp_01'` and `evaluationType == 'peer'` as `emp_01`):
   Candidate attempts to discover assigned peer evaluators -> **DENY**
7. **Unassigned Peer Evaluation Forgery** (`CREATE /evaluations/fake_eval` as `emp_03`):
   `{ "assignmentId": "nonexistent_assignment", "evaluatorId": "emp_03", "candidateId": "emp_01", "evaluationType": "peer", ... }` -> **DENY**
8. **Terminal State Tampering** (`UPDATE /evaluations/per1_self_emp01_emp01` when `existing.status == 'submitted'` as `emp_01`):
   `{ "totalScore": 100, "comments": "Altered after submit", "updatedAt": "<serverTime>" }` -> **DENY**
9. **Resource Poisoning via Oversized ID** (`CREATE /departments/<200-char-id>` as Admin):
   Document ID fails `isValidId()` (`size() <= 128` + regex `^[a-zA-Z0-9_\-]+$`) -> **DENY**
10. **Invalid Scoring Weights Sum** (`UPDATE /systemSettings/default` as Admin):
    `{ "weights": { "self": 20, "peer": 20, "superior": 80 }, ... }` (sum = 120 != 100) -> **DENY**
11. **Value Poisoning on Whitelisted Key** (`UPDATE /evaluations/draft_1` as evaluator):
    `{ "totalScore": "one hundred", "status": "draft", "updatedAt": "<serverTime>" }` -> **DENY**
12. **Audit Log Deletion / Tampering** (`DELETE /auditLogs/log_1` or `UPDATE /auditLogs/log_1` as Admin):
    Attempt to erase or rewrite institutional audit history -> **DENY**
