import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { evaluateExpiryBatch, getTodayIST } from './src/lib/lifecycle.ts';
import type { Recruitment } from './src/types/govcareer.ts';
import {
  ensureInitialSync,
  fetchSafePublic,
  getSyncedExams,
  getSyncedOpportunities,
  getSyncedSources,
  getSyncStatus,
  getUpstreamBaseUrl,
  isSafePublicUrl,
  runUpstreamSync,
  startUpstreamScheduler,
} from './server/upstreamSync.ts';
import {
  isSuperAdminEmail,
  normalizeEmail,
  parseUserAgentSummary,
} from './src/lib/adminConfig.ts';
import {
  getFirestoreDocRest,
  recordServerSecurityEvent,
  registerAdminRoutes,
  trackVerifiedSession,
  type VerifiedAdminContext,
} from './server/adminApi.ts';
import { registerPlatformRoutes } from './server/platformApi.ts';
import type { UserRole } from './src/types/govcareer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '1mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Strict origin-checked CORS for /api/* (never wildcard '*' on authenticated APIs)
const ALLOWED_CORS_ORIGINS = new Set<string>(
  [
    'https://govcareer.onrender.com',
    'https://govcarrer-1.onrender.com',
    process.env.APP_URL || '',
  ]
    .map((u) => u.trim().replace(/\/+$/, ''))
    .filter((u) => u.startsWith('http://') || u.startsWith('https://'))
);

app.use('/api', (req, res, next) => {
  const originHeader = req.headers.origin;
  if (typeof originHeader === 'string' && originHeader.trim()) {
    const normalized = originHeader.trim().replace(/\/+$/, '');
    const reqHost = req.headers.host || '';
    let isAllowed = ALLOWED_CORS_ORIGINS.has(normalized);
    if (!isAllowed) {
      try {
        const parsed = new URL(normalized);
        if (reqHost && parsed.host === reqHost) {
          isAllowed = true;
        } else if (
          process.env.NODE_ENV !== 'production' &&
          (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
        ) {
          isAllowed = true;
        }
      } catch {
        isAllowed = false;
      }
    }
    if (isAllowed) {
      res.setHeader('Access-Control-Allow-Origin', normalized);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Expose-Headers', 'X-Checksum-SHA256, Content-Disposition');
    }
    if (req.method === 'OPTIONS') {
      res.status(isAllowed ? 204 : 403).end();
      return;
    }
  } else if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const FIREBASE_CONFIG = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8')
) as { projectId: string; firestoreDatabaseId?: string; apiKey?: string };

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (cachedGoogleCerts && Date.now() < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  const res = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  if (!res.ok) {
    throw new Error('Unable to fetch Firebase public verification certificates.');
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  cachedGoogleCerts = { certs, expiresAt: Date.now() + ttlMs };
  return certs;
}

function decodeBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

interface DecodedFirebaseClaims {
  aud?: string;
  iss?: string;
  exp?: number;
  iat?: number;
  sub?: string;
  user_id?: string;
  email?: string;
  email_verified?: boolean;
  firebase?: { sign_in_provider?: string };
}

async function verifyFirebaseIdToken(token: string): Promise<{
  claims: DecodedFirebaseClaims;
  uid: string;
  email: string;
  emailVerified: boolean;
  authProvider: 'google.com' | 'password' | 'other';
} | { error: string; email?: string }> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { error: 'Invalid authentication token format.' };
  }
  let header: { alg?: string; kid?: string };
  let payload: DecodedFirebaseClaims;
  try {
    header = JSON.parse(decodeBase64Url(parts[0]).toString('utf8')) as { alg?: string; kid?: string };
    payload = JSON.parse(decodeBase64Url(parts[1]).toString('utf8')) as DecodedFirebaseClaims;
  } catch {
    return { error: 'Malformed authentication token payload.' };
  }
  if (header.alg !== 'RS256' || !header.kid) {
    return { error: 'Unsupported token algorithm.' };
  }
  const certs = await getGooglePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    return { error: 'Unknown signing key.' };
  }
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  const validSig = verifier.verify(cert, decodeBase64Url(parts[2]));
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    !validSig ||
    payload.aud !== FIREBASE_CONFIG.projectId ||
    payload.iss !== `https://securetoken.google.com/${FIREBASE_CONFIG.projectId}` ||
    !payload.exp ||
    payload.exp < nowSec ||
    !payload.email_verified
  ) {
    return {
      error: 'Expired, invalid, or unverified authentication token.',
      email: payload.email ? normalizeEmail(payload.email) : undefined,
    };
  }
  const email = normalizeEmail(payload.email);
  const uid = payload.user_id || payload.sub || '';
  const providerRaw = payload.firebase?.sign_in_provider || 'google.com';
  const authProvider: 'google.com' | 'password' | 'other' =
    providerRaw === 'password' ? 'password' : providerRaw === 'google.com' ? 'google.com' : 'other';
  return {
    claims: payload,
    uid,
    email,
    emailVerified: Boolean(payload.email_verified),
    authProvider,
  };
}

async function verifyFirebaseUserToken(
  token: string
): Promise<{ uid: string; email: string; emailVerified: boolean } | null> {
  try {
    const result = await verifyFirebaseIdToken(token);
    if ('error' in result || !result.uid) return null;
    return { uid: result.uid, email: result.email, emailVerified: result.emailVerified };
  } catch {
    return null;
  }
}

async function verifyFirebaseAdmin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): Promise<void> {
  const ua = parseUserAgentSummary(req.headers['user-agent']);
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      recordServerSecurityEvent({
        eventType: 'admin_access_denied',
        ...ua,
        summary: `Unauthenticated access attempt to ${req.method} ${req.originalUrl}`,
      });
      res.status(401).json({ error: 'Administrator sign-in required.' });
      return;
    }

    const verified = await verifyFirebaseIdToken(token);
    if ('error' in verified) {
      recordServerSecurityEvent({
        userEmail: verified.email,
        eventType: 'admin_access_denied',
        ...ua,
        summary: `Rejected invalid/expired/unverified token on ${req.method} ${req.originalUrl}`,
      });
      res.status(401).json({ error: verified.error });
      return;
    }

    const { claims: payload, uid, email, authProvider } = verified;
    const databaseId = FIREBASE_CONFIG.firestoreDatabaseId || '(default)';

    // Track verified active session digest (zero raw token stored)
    if (uid) {
      trackVerifiedSession(uid, email, payload.iat, authProvider);
    }

    // Exact two-account Super Administrator check (NO domain matching!)
    if (isSuperAdminEmail(email, payload.email_verified)) {
      (req as express.Request & { adminAuth: VerifiedAdminContext }).adminAuth = {
        uid,
        email,
        role: 'super_admin',
        isSuperAdmin: true,
        emailVerified: true,
        authProvider,
        token,
      };
      next();
      return;
    }

    // Check whether caller account has been suspended
    if (uid) {
      const userDoc = await getFirestoreDocRest(FIREBASE_CONFIG.projectId, databaseId, token, `users/${encodeURIComponent(uid)}`).catch(() => null);
      if (userDoc && userDoc.accountStatus === 'suspended') {
        recordServerSecurityEvent({
          userId: uid,
          userEmail: email,
          eventType: 'admin_access_denied',
          authProvider,
          ...ua,
          summary: `Suspended account denied access to ${req.method} ${req.originalUrl}`,
        });
        res.status(403).json({ error: 'This account is suspended.' });
        return;
      }

      // Check trusted /admins/{uid} doc for lower administrative roles ONLY (never super_admin outside allowlist)
      const adminDoc = await getFirestoreDocRest(FIREBASE_CONFIG.projectId, databaseId, token, `admins/${encodeURIComponent(uid)}`).catch(() => null);
      const rawRole = String(adminDoc?.role || '');
      if (adminDoc && ['admin', 'verifier', 'moderator'].includes(rawRole)) {
        (req as express.Request & { adminAuth: VerifiedAdminContext }).adminAuth = {
          uid,
          email,
          role: rawRole as UserRole,
          isSuperAdmin: false,
          emailVerified: true,
          authProvider,
          token,
        };
        next();
        return;
      }
    }

    recordServerSecurityEvent({
      userId: uid || undefined,
      userEmail: email || undefined,
      eventType: 'admin_access_denied',
      authProvider,
      ...ua,
      summary: `Non-admin account denied access to ${req.method} ${req.originalUrl}`,
    });
    res.status(403).json({ error: 'Administrator privileges required.' });
  } catch (err) {
    console.error('Admin token verification error:', err);
    res.status(401).json({ error: 'Unable to verify administrator token.' });
  }
}

async function readResponseTextCapped(response: Response, maxBytes = 512 * 1024): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let total = 0;
  let result = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        result += decoder.decode(value.subarray(0, Math.max(0, maxBytes - (total - value.byteLength))), { stream: false });
        await reader.cancel().catch(() => undefined);
        break;
      }
      result += decoder.decode(value, { stream: true });
    }
  }
  return result + decoder.decode();
}

// Health endpoint
app.get('/api/health', (_req, res) => {
  const sync = getSyncStatus();
  res.json({
    status: 'ok',
    service: 'GovCareer Intelligence API',
    websiteVersion: '2.4.0',
    aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    upstreamConnected: sync.connected,
    upstreamBaseUrl: sync.baseUrl,
    activeJobs: sync.activeCount,
    archivedJobs: sync.archivedCount,
    officialSources: sync.sourcesSynced,
    lastSyncAt: sync.lastSuccessAt,
    timestamp: new Date().toISOString(),
  });
});

// Public synchronized recruitment opportunities feed (real upstream records, zero mock data)
app.get('/api/opportunities', async (req, res) => {
  try {
    await ensureInitialSync();
    const includeArchived = req.query.includeArchived === 'true';
    const category = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
    const sector = typeof req.query.sector === 'string' ? req.query.sector.trim().toLowerCase() : '';
    const state = typeof req.query.state === 'string' ? req.query.state.trim().toLowerCase() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    let items = getSyncedOpportunities(includeArchived);
    if (category) {
      items = items.filter((r) => r.category.toLowerCase() === category);
    }
    if (sector) {
      items = items.filter((r) => (r.sector || '').toLowerCase() === sector);
    }
    if (state && state !== 'all india') {
      items = items.filter(
        (r) => (r.state || '').toLowerCase() === state || (r.state || '').toLowerCase() === 'all india'
      );
    }
    if (search) {
      items = items.filter((r) =>
        [r.title, r.orgName, r.category, r.subCategory, r.state, r.summary]
          .filter(Boolean)
          .some((f) => String(f).toLowerCase().includes(search))
      );
    }

    const status = getSyncStatus();
    res.json({
      items,
      total: items.length,
      activeCount: status.activeCount,
      archivedCount: status.archivedCount,
      closingSoonCount: status.closingSoonCount,
      istToday: status.istToday,
      lastSuccessAt: status.lastSuccessAt,
      upstreamConnected: status.connected,
    });
  } catch (err) {
    console.error('Error serving /api/opportunities:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to retrieve synchronized opportunities.',
      items: [],
      total: 0,
    });
  }
});

// Public synchronized official sources from upstream production registry
app.get('/api/upstream/sources', async (_req, res) => {
  try {
    await ensureInitialSync();
    const sources = getSyncedSources();
    res.json({ items: sources, total: sources.length });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to fetch upstream sources.',
      items: [],
      total: 0,
    });
  }
});

// Public synchronized exams from upstream production registry
app.get('/api/upstream/exams', async (_req, res) => {
  try {
    await ensureInitialSync();
    const exams = getSyncedExams();
    res.json({ items: exams, total: exams.length });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to fetch upstream exams.',
      items: [],
      total: 0,
    });
  }
});

// Public-safe upstream production GovCareer API status check
app.get('/api/upstream/status', async (_req, res) => {
  const baseUrl = getUpstreamBaseUrl();
  const status = getSyncStatus();
  if (!isSafePublicUrl(baseUrl)) {
    res.status(400).json({
      configured: true,
      reachable: false,
      statusCode: 0,
      message: 'Configured upstream URL must be a valid public HTTP/HTTPS address.',
      checkedAt: new Date().toISOString(),
    });
    return;
  }
  const start = Date.now();
  try {
    const response = await fetchSafePublic(`${baseUrl}/api/health`, { method: 'GET', timeoutMs: 8000 });
    res.json({
      configured: true,
      baseUrl,
      reachable: response.ok,
      statusCode: response.status,
      activeCount: status.activeCount,
      archivedCount: status.archivedCount,
      totalSynced: status.totalSynced,
      lastSuccessAt: status.lastSuccessAt,
      responseTimeMs: Date.now() - start,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.json({
      configured: true,
      baseUrl,
      reachable: false,
      statusCode: 0,
      message: err instanceof Error ? err.message : 'Unable to reach upstream API.',
      responseTimeMs: Date.now() - start,
      checkedAt: new Date().toISOString(),
    });
  }
});

// Admin-only full upstream synchronization monitor telemetry & logs
app.get('/api/upstream/sync/status', verifyFirebaseAdmin, (_req, res) => {
  res.json(getSyncStatus());
});

// Admin-only immediate manual sync trigger ("Sync Now")
app.post('/api/upstream/sync/now', verifyFirebaseAdmin, async (_req, res) => {
  try {
    const status = await runUpstreamSync('manual');
    res.json({
      ok: status.connected,
      status,
      items: getSyncedOpportunities(true),
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Manual upstream sync failed.',
      status: getSyncStatus(),
    });
  }
});

// Register complete Super Admin Console backend APIs
registerAdminRoutes(app, {
  projectId: FIREBASE_CONFIG.projectId,
  databaseId: FIREBASE_CONFIG.firestoreDatabaseId || '(default)',
  apiKey: FIREBASE_CONFIG.apiKey || '',
  getSyncStatus,
  getSyncedOpportunities,
  requireAdmin: verifyFirebaseAdmin,
});

// Register unified platform routes (APK releases, sync manifest, announcements, FCM device/campaign staging)
registerPlatformRoutes(app, {
  projectId: FIREBASE_CONFIG.projectId,
  databaseId: FIREBASE_CONFIG.firestoreDatabaseId || '(default)',
  getSyncStatus,
  requireAdmin: verifyFirebaseAdmin,
  verifyUserToken: verifyFirebaseUserToken,
});

// Safe official source connectivity check (Admin tool)
const SourceCheckSchema = z.object({
  url: z.string().url().max(500),
});

app.post('/api/sources/check', verifyFirebaseAdmin, async (req, res) => {
  const parsed = SourceCheckSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid source URL.' });
    return;
  }
  const { url } = parsed.data;
  if (!isSafePublicUrl(url)) {
    res.status(400).json({ error: 'Only public HTTP/HTTPS official URLs may be checked.' });
    return;
  }
  const start = Date.now();
  try {
    let response = await fetchSafePublic(url, { method: 'HEAD', timeoutMs: 8000 });
    if (response.status === 405 || response.status === 403) {
      response = await fetchSafePublic(url, { method: 'GET', timeoutMs: 8000 });
    }
    res.json({
      reachable: response.ok,
      statusCode: response.status,
      statusText: response.statusText,
      contentType: response.headers.get('content-type') || '',
      responseTimeMs: Date.now() - start,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.json({
      reachable: false,
      statusCode: 0,
      statusText: err instanceof Error ? err.message : 'Network or timeout error',
      contentType: '',
      responseTimeMs: Date.now() - start,
      checkedAt: new Date().toISOString(),
    });
  }
});

// Inspect an official portal page and extract real candidate notification/PDF links for human review
app.post('/api/sources/inspect-feed', verifyFirebaseAdmin, async (req, res) => {
  const parsed = SourceCheckSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid official source URL.' });
    return;
  }
  const { url } = parsed.data;
  if (!isSafePublicUrl(url)) {
    res.status(400).json({ error: 'Only public HTTP/HTTPS official URLs may be inspected.' });
    return;
  }
  const start = Date.now();
  try {
    const response = await fetchSafePublic(url, { method: 'GET', timeoutMs: 8000 });
    const contentType = response.headers.get('content-type') || '';
    const etag = response.headers.get('etag') || '';
    const lastModified = response.headers.get('last-modified') || '';
    if (!response.ok) {
      res.json({
        reachable: false,
        statusCode: response.status,
        statusText: response.statusText || 'Portal returned non-OK response',
        contentType,
        etag,
        lastModified,
        pageTitle: '',
        discoveredLinks: [],
        responseTimeMs: Date.now() - start,
        checkedAt: new Date().toISOString(),
      });
      return;
    }

    const html = contentType.includes('text/html') || contentType.includes('xml')
      ? await readResponseTextCapped(response, 512 * 1024)
      : '';
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    const pageTitle = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 180) : '';

    const noticePattern = /\.pdf($|\?)|notif|recruit|career|advt|corrigend|result|admit|answer|vacanc/i;
    const anchorRegex = /<a\s+[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    const seen = new Set<string>();
    const discoveredLinks: Array<{ url: string; label: string; isPdf: boolean }> = [];

    let match: RegExpExecArray | null;
    while ((match = anchorRegex.exec(html)) !== null && discoveredLinks.length < 20) {
      const rawHref = match[1].trim();
      const rawLabel = match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      let absoluteUrl = '';
      try {
        absoluteUrl = new URL(rawHref, response.url || url).toString();
      } catch {
        continue;
      }
      if (!isSafePublicUrl(absoluteUrl)) continue;
      if (seen.has(absoluteUrl)) continue;
      if (!noticePattern.test(absoluteUrl) && !noticePattern.test(rawLabel)) continue;
      seen.add(absoluteUrl);
      discoveredLinks.push({
        url: absoluteUrl,
        label: (rawLabel || absoluteUrl.split('/').pop() || 'Official notice link').slice(0, 160),
        isPdf: /\.pdf($|\?)/i.test(absoluteUrl),
      });
    }

    const captchaLikely = /captcha|recaptcha|cloudflare|access denied|just a moment/i.test(html);
    res.json({
      reachable: true,
      statusCode: response.status,
      statusText: captchaLikely ? 'Portal responded with challenge/CAPTCHA protection' : response.statusText || 'OK',
      contentType,
      etag,
      lastModified,
      pageTitle,
      captchaLikely,
      discoveredLinks,
      responseTimeMs: Date.now() - start,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.json({
      reachable: false,
      statusCode: 0,
      statusText: err instanceof Error ? err.message : 'Network or timeout error',
      contentType: '',
      etag: '',
      lastModified: '',
      pageTitle: '',
      discoveredLinks: [],
      responseTimeMs: Date.now() - start,
      checkedAt: new Date().toISOString(),
    });
  }
});

// Deterministic IST (Asia/Kolkata) recruitment lifecycle & expiry sweep evaluation
const LifecycleEvalItemSchema = z.object({
  id: z.string().min(1).max(128),
  title: z.string().min(1).max(200),
  verificationStatus: z.enum([
    'pending_review',
    'verified',
    'published',
    'amended',
    'closing_soon',
    'closed',
    'expired',
    'cancelled',
  ]),
  deadline: z.string().max(30).optional(),
  originalDeadline: z.string().max(30).optional(),
  effectiveDeadline: z.string().max(30).optional(),
  deadlineExtended: z.boolean().optional(),
});

const LifecycleEvalSchema = z.object({
  recruitments: z.array(LifecycleEvalItemSchema).max(500),
  referenceDateIST: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

app.post('/api/lifecycle/evaluate', verifyFirebaseAdmin, (req, res) => {
  const parsed = LifecycleEvalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid recruitment lifecycle evaluation payload.' });
    return;
  }
  const refDate = parsed.data.referenceDateIST || getTodayIST();
  const evaluation = evaluateExpiryBatch(
    parsed.data.recruitments as unknown as Recruitment[],
    refDate
  );
  res.json(evaluation);
});

// AI Exam Preparation Assistant (Server-side Gemini Interactions API)
const PrepAssistantSchema = z.object({
  mode: z.enum(['study_plan', 'explain', 'interview', 'guidance', 'revision']),
  examTarget: z.string().max(120).optional().default('Indian Government Exams'),
  prompt: z.string().min(3).max(2000),
  qualification: z.string().max(100).optional(),
});

app.post('/api/ai/prep-assistant', async (req, res) => {
  const parsed = PrepAssistantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid prompt (3-2000 characters).' });
    return;
  }
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'AI assistant is not configured on this server. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }
  const { mode, examTarget, prompt, qualification } = parsed.data;
  const systemInstruction = `You are GovCareer Study Coach, a clear, structured mentor for Indian competitive government examinations (UPSC, SSC, RRB, IBPS, SBI, RBI, Defence, State PSCs, PSUs).
Mode: ${mode}. Target exam: ${examTarget}.${qualification ? ` Candidate qualification: ${qualification}.` : ''}
Respond in clear plain text with clean headings and numbered or dashed points. Be accurate, practical, and honest. Never claim your response is an official government notification or official exam key. Never guarantee selection or invent official cutoffs or vacancy numbers.`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: systemInstruction,
      store: false,
    });
    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: 'No response generated by the model.' });
      return;
    }
    res.json({
      reply: text,
      disclaimer: 'AI-generated study guidance for preparation purposes only. Always verify official syllabus and notices from the recruiting authority.',
      model: 'gemini-helium',
    });
  } catch (err) {
    console.error('Gemini prep-assistant error:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to reach Gemini API.',
    });
  }
});

// AI Practice Questions Generator (Structured JSON, clearly marked non-official)
const PracticeSchema = z.object({
  subject: z.string().min(2).max(100),
  examTarget: z.string().max(120).optional().default('SSC / RRB / Banking'),
  difficulty: z.enum(['foundation', 'intermediate', 'advanced']).optional().default('intermediate'),
  count: z.number().int().min(3).max(10).optional().default(5),
});

app.post('/api/ai/generate-practice', async (req, res) => {
  const parsed = PracticeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid practice quiz parameters.' });
    return;
  }
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'AI practice generator is not configured on this server. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }
  const { subject, examTarget, difficulty, count } = parsed.data;
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Generate ${count} original multiple-choice practice questions for Indian competitive exam preparation. Subject: ${subject}. Target exam: ${examTarget}. Difficulty: ${difficulty}. Each question must have exactly 4 distinct options, the 0-based index of the single correct option, and a concise explanation. Do not claim these are official previous year questions.`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  question: { type: 'string' },
                  options: { type: 'array', items: { type: 'string' } },
                  correctIndex: { type: 'integer' },
                  explanation: { type: 'string' },
                },
                required: ['question', 'options', 'correctIndex', 'explanation'],
              },
            },
          },
          required: ['questions'],
        },
      },
    });
    const raw = interaction.output_text?.trim() || '{}';
    const data = JSON.parse(raw);
    if (!Array.isArray(data.questions) || data.questions.length === 0) {
      res.status(502).json({ error: 'Model returned an empty question set.' });
      return;
    }
    res.json({
      questions: data.questions,
      isAIGenerated: true,
      disclaimer: 'Independently generated AI practice questions (not official previous year papers).',
    });
  } catch (err) {
    console.error('Gemini generate-practice error:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to generate practice questions.',
    });
  }
});

// AI Official Recruitment Notice Extraction (Admin review workflow)
const ExtractNoticeSchema = z.object({
  noticeText: z.string().min(30).max(15000),
  sourceUrl: z.string().max(500).optional().default(''),
});

app.post('/api/ai/extract-notice', verifyFirebaseAdmin, async (req, res) => {
  const parsed = ExtractNoticeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Paste at least 30 characters of official recruitment notice text.' });
    return;
  }
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'AI extraction is not configured on this server. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }
  const { noticeText, sourceUrl } = parsed.data;
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Extract structured fields from this Indian government recruitment notification text. Source URL: ${sourceUrl || 'Not provided'}.
CRITICAL RULE: Extract ONLY explicitly stated facts. For any missing or unspecified field, return an empty string "" or 0 for numbers and list it in missingFields. NEVER guess or fabricate vacancies, salaries, deadlines, or URLs.

Notice Text:
${noticeText}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            orgName: { type: 'string' },
            title: { type: 'string' },
            postName: { type: 'string' },
            advtNo: { type: 'string' },
            category: { type: 'string' },
            jurisdiction: { type: 'string', enum: ['central', 'state'] },
            state: { type: 'string' },
            vacancies: { type: 'integer' },
            minQualification: { type: 'string' },
            qualificationDetail: { type: 'string' },
            minMarksPercent: { type: 'number' },
            minAge: { type: 'integer' },
            maxAge: { type: 'integer' },
            ageCutoffDate: { type: 'string' },
            ageRelaxationNote: { type: 'string' },
            experienceYears: { type: 'number' },
            salaryLabel: { type: 'string' },
            payLevel: { type: 'string' },
            applicationFee: { type: 'string' },
            startDate: { type: 'string' },
            deadline: { type: 'string' },
            examDate: { type: 'string' },
            selectionProcess: { type: 'string' },
            officialPdfUrl: { type: 'string' },
            officialApplyUrl: { type: 'string' },
            missingFields: { type: 'array', items: { type: 'string' } },
            verificationNotes: { type: 'string' },
          },
          required: ['orgName', 'title', 'category', 'jurisdiction', 'missingFields', 'verificationNotes'],
        },
      },
    });
    const raw = interaction.output_text?.trim() || '{}';
    const extracted = JSON.parse(raw);
    res.json({ extracted, extractedByAI: true });
  } catch (err) {
    console.error('Gemini extract-notice error:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to extract recruitment notice.',
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // HMR is disabled in this preview proxy; keep Vite client exports intact without opening a failing WebSocket.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(/await wsTransport\.connect\(handlers\);/g, 'return;')
          .replace(/await wsTransport\.disconnect\(\);/g, 'return;')
          .replace(/wsTransport\.send\(data\);/g, 'return;')
          .replace(/ws\.send\(JSON\.stringify\(data\)\);/g, 'if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'API route not found' });
          return;
        }
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GovCareer server listening on http://localhost:${PORT}`);
    startUpstreamScheduler();
  });
}

startServer().catch((err) => {
  console.error('Failed to start GovCareer server:', err);
  process.exit(1);
});
