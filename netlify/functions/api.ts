import nodemailer from 'nodemailer';
import { z } from 'zod';
import firebaseConfig from '../../firebase-applet-config.json';

// Netlify Function serving the ASTU EPES API (mirrors the Express routes in server.ts).

const firebaseProjectId =
  firebaseConfig.projectId && firebaseConfig.projectId !== 'remixed-project-id'
    ? firebaseConfig.projectId
    : '';

interface DecodedIdToken {
  uid: string;
  email?: string;
  email_verified?: boolean;
  [key: string]: unknown;
}

// Firebase ID token verification using Google's published JWKs (RS256).
const JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let jwksCache: { keys: Map<string, CryptoKey>; expiresAt: number } | null = null;

async function getSigningKey(kid: string): Promise<CryptoKey | undefined> {
  if (!jwksCache || Date.now() > jwksCache.expiresAt || !jwksCache.keys.has(kid)) {
    const res = await fetch(JWKS_URL);
    if (!res.ok) throw new Error('Unable to fetch Firebase signing keys');
    const { keys } = (await res.json()) as { keys: Array<JsonWebKey & { kid: string }> };
    const map = new Map<string, CryptoKey>();
    for (const jwk of keys) {
      map.set(
        jwk.kid,
        await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
      );
    }
    const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '')?.[1] ?? 3600);
    jwksCache = { keys: map, expiresAt: Date.now() + maxAge * 1000 };
  }
  return jwksCache.keys.get(kid);
}

function b64urlDecode(input: string): Uint8Array<ArrayBuffer> {
  const buf = Buffer.from(input, 'base64url');
  const out = new Uint8Array(new ArrayBuffer(buf.length));
  out.set(buf);
  return out;
}

async function verifyIdToken(token: string): Promise<DecodedIdToken> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed token');
  const [h, p, sig] = parts;
  const header = JSON.parse(Buffer.from(h, 'base64url').toString('utf8')) as { alg?: string; kid?: string };
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Unsupported token header');
  const key = await getSigningKey(header.kid);
  if (!key) throw new Error('Unknown signing key');
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    b64urlDecode(sig),
    new TextEncoder().encode(`${h}.${p}`)
  );
  if (!valid) throw new Error('Invalid signature');
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')) as DecodedIdToken & {
    aud?: string;
    iss?: string;
    exp?: number;
    iat?: number;
    sub?: string;
  };
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== firebaseProjectId) throw new Error('Invalid audience');
  if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) throw new Error('Invalid issuer');
  if (!payload.exp || payload.exp <= now - 5) throw new Error('Token expired');
  if (!payload.iat || payload.iat > now + 300) throw new Error('Invalid issued-at');
  if (!payload.sub) throw new Error('Missing subject');
  return { ...payload, uid: payload.sub };
}

const adminAuth = firebaseProjectId ? { verifyIdToken } : null;

const baseHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...baseHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function verifyRequest(req: Request): Promise<DecodedIdToken | Response> {
  if (!adminAuth) {
    return json({ error: 'Authentication service is not configured.' }, 503);
  }
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return json({ error: 'Missing Bearer authentication token.' }, 401);
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length > 8192) {
    return json({ error: 'Invalid authentication token format.' }, 401);
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      return json({ error: 'Verified institutional email is required.' }, 403);
    }
    return decoded;
  } catch {
    return json({ error: 'Invalid or expired authentication token.' }, 401);
  }
}

async function readJson(req: Request): Promise<unknown> {
  const text = await req.text();
  if (text.length > 1024 * 1024) throw new Error('Payload too large');
  return text ? JSON.parse(text) : {};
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

function handleHealth(): Response {
  const { configured } = getSmtpConfig();
  return json({
    ok: true,
    service: 'astu-epes-api',
    smtpConfigured: configured,
    authVerifierReady: Boolean(adminAuth),
  });
}

function handleScoring(body: unknown): Response {
  const parsed = scoringRequestSchema.safeParse(body);
  if (!parsed.success) {
    return json(
      { error: 'Invalid scoring input.', issues: parsed.error.issues.map((i) => i.message) },
      400
    );
  }

  const { selfScore, peerScores, superiorScore, studentScores, weights, thresholds, requiredTypes, configStatus } =
    parsed.data;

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
  if (requiredTypes.includes('self') && weights.self > 0 && selfScore === null) missingComponents.push('self');
  if (requiredTypes.includes('peer') && weights.peer > 0 && avgPeerScore === null) missingComponents.push('peer');
  if (requiredTypes.includes('superior') && weights.superior > 0 && superiorScore === null)
    missingComponents.push('superior');
  if (requiredTypes.includes('student') && studentWeight > 0 && avgStudentScore === null)
    missingComponents.push('student');

  if (missingComponents.length > 0) {
    return json({
      status: 'incomplete',
      missingComponents,
      selfScore: selfScore ?? -1,
      peerScore: avgPeerScore ?? -1,
      superiorScore: superiorScore ?? -1,
      studentScore: avgStudentScore ?? -1,
      finalScore: 0,
      category: 'Incomplete',
      configStatus,
      breakdown: { selfContribution: 0, peerContribution: 0, superiorContribution: 0, studentContribution: 0 },
      calculatedAt: new Date().toISOString(),
    });
  }

  const selfContrib = Number((((selfScore ?? 0) * weights.self) / 100).toFixed(2));
  const peerContrib = Number((((avgPeerScore ?? 0) * weights.peer) / 100).toFixed(2));
  const superiorContrib = Number((((superiorScore ?? 0) * weights.superior) / 100).toFixed(2));
  const studentContrib = Number((((avgStudentScore ?? 0) * studentWeight) / 100).toFixed(2));
  const finalScore = Number(
    Math.min(100, Math.max(0, selfContrib + peerContrib + superiorContrib + studentContrib)).toFixed(2)
  );

  let category: 'Outstanding' | 'Very Good' | 'Good' | 'Satisfactory' | 'Needs Improvement' = 'Needs Improvement';
  if (finalScore >= thresholds.outstanding) category = 'Outstanding';
  else if (finalScore >= thresholds.veryGood) category = 'Very Good';
  else if (finalScore >= thresholds.good) category = 'Good';
  else if (finalScore >= thresholds.satisfactory) category = 'Satisfactory';

  return json({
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
}

async function handleEmail(body: unknown): Promise<Response> {
  const parsed = emailNotificationSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: 'Invalid email notification payload.' }, 400);
  }

  const { to, subject, message, recipientName, category } = parsed.data;
  const { host, user, pass, port, secure, from, configured } = getSmtpConfig();

  if (!configured || !host || !user || !pass) {
    return json({
      ok: true,
      dispatched: false,
      mode: 'smtp_unconfigured',
      message:
        'In-app notification stored. Configure SMTP_HOST, SMTP_USER, and SMTP_PASS environment variables to enable outbound email delivery.',
    });
  }

  if (Date.now() < smtpUnavailableUntil) {
    return json({
      ok: true,
      dispatched: false,
      mode: 'smtp_cooldown',
      message: 'In-app notification stored. Outbound SMTP server is temporarily unreachable; email delivery skipped.',
    });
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

    return json({ ok: true, dispatched: true, mode: 'smtp_sent' });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'SMTP unreachable';
    smtpUnavailableUntil = Date.now() + 5 * 60 * 1000;
    console.warn(`SMTP email dispatch skipped (${reason}). In-app notification remains active.`);
    return json({
      ok: true,
      dispatched: false,
      mode: 'smtp_unavailable',
      message: 'In-app notification stored. Outbound SMTP server could not be reached.',
    });
  }
}

function handleCsv(body: unknown): Response {
  const parsed = csvExportSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: 'Invalid report export payload.' }, 400);
  }
  const { filename, headers, rows } = parsed.data;
  const csvLines = [
    headers.map((h) => sanitizeCsvCell(h)).join(','),
    ...rows.map((r) => r.map((cell) => sanitizeCsvCell(cell)).join(',')),
  ];
  return new Response(csvLines.join('\r\n'), {
    status: 200,
    headers: {
      ...baseHeaders,
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}.csv"`,
    },
  });
}

const protectedRoutes: Record<string, (body: unknown) => Response | Promise<Response>> = {
  '/api/scoring/calculate': handleScoring,
  '/api/notifications/email': handleEmail,
  '/api/reports/export-csv': handleCsv,
};

export default async (req: Request): Promise<Response> => {
  const pathname = new URL(req.url).pathname.replace(/\/+$/, '');

  if (pathname === '/api/health') {
    if (req.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
    return handleHealth();
  }

  const handler = protectedRoutes[pathname];
  if (!handler) {
    return json({ error: 'Not found.' }, 404);
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed.' }, 405);
  }

  const auth = await verifyRequest(req);
  if (auth instanceof Response) return auth;

  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    return json({ error: 'Invalid JSON body.' }, 400);
  }

  return handler(body);
};

export const config = {
  path: '/api/*',
};
