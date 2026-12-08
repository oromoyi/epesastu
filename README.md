# ASTU Employee Performance Evaluation System (EPES)

Web-based Employee Performance Evaluation System engineered for **Adama Science and Technology University (ASTU)**, replacing paper evaluation forms, manual spreadsheets, and ad-hoc scoring with automated workflows, role-based access control, configurable weighted scoring, confidential feedback protection, and bilingual English / Amharic (አማርኛ) support.

## Architecture & Stack
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide React, React Hook Form + Zod, jsPDF (`jspdf-autotable`), SheetJS (`xlsx`).
- **Backend**: Node.js & Express (`server.ts`) with stateless Firebase Admin SDK ID token verification (`verifyIdToken`), weighted scoring calculation endpoint (`/api/scoring/calculate`), Nodemailer SMTP dispatch (`/api/notifications/email`), and formula-safe CSV export (`/api/reports/export-csv`).
- **Database & Auth**: Firebase Cloud Firestore (Enterprise) and Firebase Authentication with hardened role-based Firestore security rules (`firestore.rules`).

## Database Collections (`firebase-blueprint.json`)
| Collection | Purpose & Access Control |
| --- | --- |
| `users/{userId}` | Private employee profile, RBAC role, and PII. Readable only by owner or Admin. |
| `userDirectory/{userId}` | Non-PII institutional directory for evaluator lookups without exposing email/phone. |
| `departments/{departmentId}` | ASTU academic schools, colleges, and administrative directorates. |
| `evaluationPeriods/{periodId}` | Evaluation cycles, dates, enabled evaluation types, and approval status. |
| `evaluationCriteria/{criterionId}` | Bilingual performance indicators and criterion weights. |
| `evaluationForms/{formId}` | Customizable Self, Peer, and Superior forms linked to periods and criteria. |
| `evaluatorAssignments/{assignmentId}` | Deterministic evaluator-to-candidate assignments preventing duplicates; peer/superior pairs are hidden from candidates. |
| `evaluations/{evaluationId}` | Individual draft/submitted evaluations. Readable only by the authoring evaluator or Admin; locked once submitted unless reopened by Admin. |
| `evaluationResults/{resultId}` | Weighted final scores and strictly anonymized feedback comments (zero evaluator IDs or names). |
| `notifications/{notificationId}` | Per-user in-app notifications with SMTP dispatch tracking. |
| `auditLogs/{logId}` | Append-only immutable institutional activity log (Admin read-only; updates and deletes denied). |
| `systemSettings/{settingId}` | Configurable weights (default provisional 10% Self / 20% Peer / 70% Superior), category thresholds (90/80/70/60), and notification preferences. |

## Security & Confidentiality Verification (`security_spec.md` & `firestore.rules.test.ts`)
- Run security rules linter: `npm run lint:rules`
- Review the 12 adversarial payloads ("Dirty Dozen") in `security_spec.md` and `firestore.rules.test.ts` covering role self-escalation, shadow fields, unverified email spoofing, cross-user PII reads, peer evaluator anonymity breaches, terminal state tampering, invalid weight sums, and audit log deletion.
- Before wide institutional rollout, review and harden `firestore.rules` in the Firebase Console against ASTU IT governance standards.

## Deployment & Configuration
1. **Install dependencies**: `npm install`
2. **Configure environment variables** (copy `.env.example`):
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` — enables outbound Nodemailer emails.
   - `VITE_FIREBASE_VAPID_KEY` — optional Web Push public key for Firebase Cloud Messaging browser tokens.
3. **Firebase Authentication Providers**:
   - Google Sign-In is enabled automatically.
   - To enable Email/Password sign-in and password reset links, enable **Email/Password** in Firebase Console -> Authentication -> Sign-in method.
4. **Build & Run**:
   - Development: `npm run dev`
   - Type check: `npm run lint`
   - Production build: `npm run build`
   - Production start: `NODE_ENV=production npm start`
