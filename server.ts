import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { getApps, getApp, initializeApp } from 'firebase-admin/app';
import { getAuth, DecodedIdToken } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Firebase projectId safely for stateless ID token verification (no IAM required)
let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { projectId?: string };
    if (raw.projectId && raw.projectId !== 'remixed-project-id') {
      firebaseProjectId = raw.projectId;
    }
  }
} catch (err) {
  console.warn('Could not read firebase-applet-config.json:', err);
}

const adminApp =
  firebaseProjectId
    ? getApps().length
      ? getApp()
      : initializeApp({ projectId: firebaseProjectId })
    : null;

const adminAuth = adminApp ? getAuth(adminApp) : null;

interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Security headers (iframe-compatible)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Verify Firebase ID token on protected /api routes
async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!adminAuth) {
    res.status(503).json({ error: 'Authentication service is not configured.' });
    return;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Bearer authentication token.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length > 8192) {
    res.status(401).json({ error: 'Invalid authentication token format.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Verified institutional email is required.' });
      return;
    }
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

// Validation Schemas
const scoringRequestSchema = z.object({
  selfScore: z.number().min(0).max(100).nullable(),
  peerScores: z.array(z.number().min(0).max(100)).max(20),
  superiorScore: z.number().min(0).max(100).nullable(),
  studentScores: z.array(z.number().min(0).max(100)).max(50).optional().default([]),
  weights: z
    .object({
      self: z.number().min(0).max(100),
      peer: z.number().min(0).max(100),
      superior: z.number().min(0).max(100),
      student: z.number().min(0).max(100).optional().default(0),
    })
    .refine((w) => Math.round((w.self + w.peer + w.superior + (w.student ?? 0)) * 100) === 10000, {
      message: 'Scoring weights must sum to exactly 100%.',
    }),
  thresholds: z
    .object({
      outstanding: z.number().min(1).max(100),
      veryGood: z.number().min(1).max(99),
      good: z.number().min(1).max(98),
      satisfactory: z.number().min(0).max(97),
    })
    .refine(
      (t) =>
        t.outstanding > t.veryGood &&
        t.veryGood > t.good &&
        t.good > t.satisfactory,
      { message: 'Thresholds must be strictly descending.' }
    ),
  requiredTypes: z.array(z.enum(['self', 'peer', 'superior', 'student'])).min(1).max(4).default(['self', 'peer', 'superior']),
  configStatus: z.enum(['provisional', 'approved']).default('provisional'),
});

const emailNotificationSchema = z.object({
  to: z.string().email().max(160),
  subject: z.string().min(2).max(160),
  message: z.string().min(2).max(2000),
  recipientName: z.string().min(1).max(120).optional(),
  category: z.enum(['assignment', 'period', 'deadline', 'submission', 'result', 'announcement']).default('announcement'),
});

const csvExportSchema = z.object({
  filename: z.string().min(1).max(80).regex(/^[a-zA-Z0-9_\-]+$/),
  headers: z.array(z.string().max(80)).min(1).max(20),
  rows: z.array(z.array(z.union([z.string().max(300), z.number(), z.boolean(), z.null()]))).max(500),
});

function sanitizeCsvCell(val: string | number | boolean | null): string {
  const str = val === null || val === undefined ? '' : String(val);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function isConfiguredEnvValue(value?: string): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return !/^(MY_|YOUR_|CHANGE_ME|REPLACE_|EXAMPLE|PLACEHOLDER)/i.test(trimmed);
}

let smtpUnavailableUntil = 0;

function getSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure =
    process.env.SMTP_SECURE !== undefined && process.env.SMTP_SECURE.trim() !== ''
      ? process.env.SMTP_SECURE.trim().toLowerCase() === 'true'
      : port === 465;
  const from = process.env.SMTP_FROM?.trim() || 'ASTU EPES <epes-noreply@astu.edu.et>';
  const configured =
    isConfiguredEnvValue(host) && isConfiguredEnvValue(user) && isConfiguredEnvValue(pass);
  return { host, user, pass, port, secure, from, configured };
}

// Public health check
app.get('/api/health', (_req, res) => {
  const { configured } = getSmtpConfig();
  res.json({
    ok: true,
    service: 'astu-epes-api',
    smtpConfigured: configured,
    authVerifierReady: Boolean(adminAuth),
  });
});

// Weighted Performance Scoring Calculation Engine
app.post('/api/scoring/calculate', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const parsed = scoringRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid scoring input.',
      issues: parsed.error.issues.map((i) => i.message),
    });
    return;
  }

  const {
    selfScore,
    peerScores,
    superiorScore,
    studentScores,
    weights,
    thresholds,
    requiredTypes,
    configStatus,
  } = parsed.data;

  const studentWeight = weights.student ?? 0;

  const avgPeerScore =
    peerScores.length > 0
      ? Number((peerScores.reduce((acc, s) => acc + s, 0) / peerScores.length).toFixed(2))
      : null;

  const avgStudentScore =
    studentScores.length > 0
      ? Number((studentScores.reduce((acc, s) => acc + s, 0) / studentScores.length).toFixed(2))
      : null;

  const missingComponents: Array<'self' | 'peer' | 'superior' | 'student'> = [];
  if (requiredTypes.includes('self') && weights.self > 0 && selfScore === null) {
    missingComponents.push('self');
  }
  if (requiredTypes.includes('peer') && weights.peer > 0 && avgPeerScore === null) {
    missingComponents.push('peer');
  }
  if (requiredTypes.includes('superior') && weights.superior > 0 && superiorScore === null) {
    missingComponents.push('superior');
  }
  if (requiredTypes.includes('student') && studentWeight > 0 && avgStudentScore === null) {
    missingComponents.push('student');
  }

  if (missingComponents.length > 0) {
    res.json({
      status: 'incomplete',
      missingComponents,
      selfScore: selfScore ?? -1,
      peerScore: avgPeerScore ?? -1,
      superiorScore: superiorScore ?? -1,
      studentScore: avgStudentScore ?? -1,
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
    });
    return;
  }

  const selfContrib = Number((((selfScore ?? 0) * weights.self) / 100).toFixed(2));
  const peerContrib = Number((((avgPeerScore ?? 0) * weights.peer) / 100).toFixed(2));
  const superiorContrib = Number((((superiorScore ?? 0) * weights.superior) / 100).toFixed(2));
  const studentContrib = Number((((avgStudentScore ?? 0) * studentWeight) / 100).toFixed(2));
  const finalScore = Number(
    Math.min(100, Math.max(0, selfContrib + peerContrib + superiorContrib + studentContrib)).toFixed(2)
  );

  let category: 'Outstanding' | 'Very Good' | 'Good' | 'Satisfactory' | 'Needs Improvement' =
    'Needs Improvement';
  if (finalScore >= thresholds.outstanding) category = 'Outstanding';
  else if (finalScore >= thresholds.veryGood) category = 'Very Good';
  else if (finalScore >= thresholds.good) category = 'Good';
  else if (finalScore >= thresholds.satisfactory) category = 'Satisfactory';

  res.json({
    status: 'finalized',
    missingComponents: [],
    selfScore: selfScore ?? 0,
    peerScore: avgPeerScore ?? 0,
    superiorScore: superiorScore ?? 0,
    studentScore: avgStudentScore ?? -1,
    finalScore,
    category,
    configStatus,
    breakdown: {
      selfContribution: selfContrib,
      peerContribution: peerContrib,
      superiorContribution: superiorContrib,
      studentContribution: studentContrib,
    },
    calculatedAt: new Date().toISOString(),
  });
});

// Email Notification Dispatch (Nodemailer)
app.post('/api/notifications/email', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = emailNotificationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid email notification payload.' });
    return;
  }

  const { to, subject, message, recipientName, category } = parsed.data;
  const { host, user, pass, port, secure, from, configured } = getSmtpConfig();

  if (!configured || !host || !user || !pass) {
    res.json({
      ok: true,
      dispatched: false,
      mode: 'smtp_unconfigured',
      message: 'In-app notification stored. Configure SMTP_HOST, SMTP_USER, and SMTP_PASS in server secrets to enable outbound email delivery.',
    });
    return;
  }

  if (Date.now() < smtpUnavailableUntil) {
    res.json({
      ok: true,
      dispatched: false,
      mode: 'smtp_cooldown',
      message: 'In-app notification stored. Outbound SMTP server is temporarily unreachable; email delivery skipped.',
    });
    return;
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
      connectionTimeout: 4000,
      greetingTimeout: 4000,
      socketTimeout: 5000,
    });

    const safeGreeting = recipientName ? `Dear ${escapeHtml(recipientName)},` : 'Dear ASTU Colleague,';
    const safeMessage = escapeHtml(message).replace(/\n/g, '<br />');

    await transporter.sendMail({
      from,
      to,
      subject: `[ASTU EPES] ${subject.replace(/[\r\n]/g, ' ')}`,
      text: `${recipientName ? `Dear ${recipientName},\n\n` : ''}${message}\n\n— Adama Science and Technology University EPES`,
      html: `
        <div style="font-family: Arial, sans-serif; color: #0f172a; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0;">
          <div style="background: #0b1f3a; color: #ffffff; padding: 20px 24px;">
            <div style="font-size: 16px; font-weight: 700;">Adama Science and Technology University</div>
            <div style="font-size: 12px; color: #cbd5e1; margin-top: 4px;">Employee Performance Evaluation System (${escapeHtml(category)})</div>
          </div>
          <div style="padding: 24px; line-height: 1.6;">
            <p style="margin-top: 0;">${safeGreeting}</p>
            <p>${safeMessage}</p>
            <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
            <p style="font-size: 12px; color: #64748b; margin-bottom: 0;">
              This is an automated institutional message from ASTU EPES. Please sign in to the portal to take action.
            </p>
          </div>
        </div>
      `,
    });

    res.json({ ok: true, dispatched: true, mode: 'smtp_sent' });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'SMTP unreachable';
    smtpUnavailableUntil = Date.now() + 5 * 60 * 1000;
    console.warn(`SMTP email dispatch skipped (${reason}). In-app notification remains active.`);
    res.json({
      ok: true,
      dispatched: false,
      mode: 'smtp_unavailable',
      message: 'In-app notification stored. Outbound SMTP server could not be reached.',
    });
  }
});

// Sanitized CSV Report Export
app.post('/api/reports/export-csv', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const parsed = csvExportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid report export payload.' });
    return;
  }
  const { filename, headers, rows } = parsed.data;
  const csvLines = [
    headers.map((h) => sanitizeCsvCell(h)).join(','),
    ...rows.map((r) => r.map((cell) => sanitizeCsvCell(cell)).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
  res.send(csvLines.join('\r\n'));
});

async function startServer() {
  const PORT = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ASTU EPES server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
