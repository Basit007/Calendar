import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';

dotenv.config();

interface FirebaseAppletConfig {
  projectId?: string;
}

interface VerifiedUserRequest extends Request {
  firebaseUid?: string;
}

interface NotifyPayload {
  showName: string;
  groupName: string;
  groupTargetId: string;
  notifyPhone: string;
  title: string;
  dateLabel: string;
  timeLabel: string;
  location: string;
  bookedBy: string;
  message: string;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpireAtMs = 0;

function loadProjectId(): string {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) return '';
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    return typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
  } catch {
    return '';
  }
}

const FIREBASE_PROJECT_ID = loadProjectId();

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    const json = Buffer.from(padded, 'base64').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpireAtMs && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }

  const res = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) {
    throw new Error('Failed to fetch Firebase token signing certificates.');
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  const certs = (await res.json()) as Record<string, string>;
  cachedCerts = certs;
  certsExpireAtMs = now + Math.max(60, maxAgeSec) * 1000;
  return certs;
}

async function verifyFirebaseIdToken(token: string): Promise<string> {
  if (!FIREBASE_PROJECT_ID) {
    throw new Error('Firebase project configuration is missing on server.');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed bearer token.');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
  }>(payloadB64);

  if (!header || !payload || header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid token header.');
  }

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Unknown signing key.');
  }

  const sigNormalized = sigB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigPadded = sigNormalized.padEnd(Math.ceil(sigNormalized.length / 4) * 4, '=');
  const signature = Buffer.from(sigPadded, 'base64');

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signatureValid = verifier.verify(certPem, signature);
  if (!signatureValid) {
    throw new Error('Invalid token signature.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;

  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Token audience mismatch.');
  }
  if (payload.iss !== expectedIssuer) {
    throw new Error('Token issuer mismatch.');
  }
  if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
    throw new Error('Token subject missing.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Token expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Token issued-at invalid.');
  }

  return payload.sub;
}

async function requireFirebaseAuth(
  req: VerifiedUserRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    const uid = await verifyFirebaseIdToken(match[1]);
    req.firebaseUid = uid;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function getValidatedWebhookUrl(): string | null {
  const raw = (process.env.WHATSAPP_WEBHOOK_URL || '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function parseNotifyBody(body: unknown): NotifyPayload | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as Record<string, unknown>;
  const showName = sanitizeString(record.showName, 80);
  const groupName = sanitizeString(record.groupName, 80);
  const groupTargetId = sanitizeString(record.groupTargetId, 120);
  const notifyPhone = sanitizeString(record.notifyPhone, 32);
  const title = sanitizeString(record.title, 140);
  const dateLabel = sanitizeString(record.dateLabel, 60);
  const timeLabel = sanitizeString(record.timeLabel, 60);
  const location = sanitizeString(record.location, 160);
  const bookedBy = sanitizeString(record.bookedBy, 80);
  const message = sanitizeString(record.message, 1500);

  if (!showName || !title || !message) {
    return null;
  }

  return {
    showName,
    groupName,
    groupTargetId,
    notifyPhone,
    title,
    dateLabel,
    timeLabel,
    location,
    bookedBy,
    message,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/whatsapp/status', requireFirebaseAuth, (_req: VerifiedUserRequest, res: Response) => {
    const webhookUrl = getValidatedWebhookUrl();
    res.json({
      webhookConfigured: Boolean(webhookUrl),
    });
  });

  app.post('/api/whatsapp/notify', requireFirebaseAuth, async (req: VerifiedUserRequest, res: Response) => {
    const payload = parseNotifyBody(req.body);
    if (!payload) {
      res.status(400).json({ error: 'Invalid booking notification payload.' });
      return;
    }

    const webhookUrl = getValidatedWebhookUrl();
    if (!webhookUrl) {
      res.json({
        dispatched: false,
        mode: 'manual_only',
        detail: 'WHATSAPP_WEBHOOK_URL is not configured in Secrets. Use 1-click WhatsApp share or copy.',
      });
      return;
    }

    const webhookSecret = (process.env.WHATSAPP_WEBHOOK_SECRET || '').trim();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (webhookSecret) {
      headers['X-Webhook-Secret'] = webhookSecret;
    }

    try {
      const upstream = await fetch(webhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          event: 'framedesk.booking.notification',
          showName: payload.showName,
          groupName: payload.groupName,
          groupTargetId: payload.groupTargetId,
          notifyPhone: payload.notifyPhone,
          title: payload.title,
          dateLabel: payload.dateLabel,
          timeLabel: payload.timeLabel,
          location: payload.location,
          bookedBy: payload.bookedBy,
          message: payload.message,
          triggeredByUid: req.firebaseUid || '',
          sentAt: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!upstream.ok) {
        res.status(502).json({
          dispatched: false,
          mode: 'webhook',
          error: `Webhook endpoint returned HTTP ${upstream.status}.`,
        });
        return;
      }

      res.json({
        dispatched: true,
        mode: 'webhook',
      });
    } catch {
      res.status(502).json({
        dispatched: false,
        mode: 'webhook',
        error: 'Could not reach the configured WhatsApp webhook endpoint.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`FrameDesk server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
