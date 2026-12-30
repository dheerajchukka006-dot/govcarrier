import crypto from 'crypto';
import type express from 'express';
import { z } from 'zod';
import {
  ASSIGNABLE_NON_SUPER_ROLES,
  computeProfileCompletion,
  csvCell,
  isAllowlistedSuperAdminIdentity,
  normalizeEmail,
  parseUserAgentSummary,
  ROLE_LABELS,
  ROLE_PERMISSION_MATRIX,
} from '../src/lib/adminConfig.ts';
import type {
  AdminDashboardMetrics,
  AdminUserRecord,
  AuditLog,
  ReportedIssue,
  SecurityEvent,
  SecurityEventType,
  UpstreamSyncStatus,
  UserRole,
  Recruitment,
} from '../src/types/govcareer.ts';

export interface VerifiedAdminContext {
  uid: string;
  email: string;
  role: UserRole;
  isSuperAdmin: boolean;
  emailVerified: boolean;
  authProvider: 'google.com' | 'password' | 'other';
  token: string;
}

interface FirestoreDoc {
  name: string;
  fields?: Record<string, FirestoreValue>;
  createTime?: string;
  updateTime?: string;
}

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

interface AdminApiOptions {
  projectId: string;
  databaseId: string;
  apiKey: string;
  getSyncStatus: () => UpstreamSyncStatus;
  getSyncedOpportunities: (includeArchived: boolean) => Recruitment[];
  requireAdmin: express.RequestHandler;
}

// =========================================================================
// In-memory rate limiter, active session tracker, & security event buffer
// (Zero raw tokens or passwords stored — only SHA-256 session digests.)
// =========================================================================
const rateBuckets = new Map<string, number[]>();
const activeSessionDigests = new Map<string, { uid: string; email: string; lastSeen: number; provider: string }>();
const serverSecurityEvents: SecurityEvent[] = [];
const MAX_SERVER_EVENTS = 250;
const SESSION_TTL_MS = 60 * 60 * 1000;

export function recordServerSecurityEvent(event: Omit<SecurityEvent, 'id' | 'createdAt'>): SecurityEvent {
  const entry: SecurityEvent = {
    ...event,
    id: `srv-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    createdAt: new Date().toISOString(),
  };
  serverSecurityEvents.unshift(entry);
  if (serverSecurityEvents.length > MAX_SERVER_EVENTS) {
    serverSecurityEvents.length = MAX_SERVER_EVENTS;
  }
  return entry;
}

export function trackVerifiedSession(uid: string, email: string, iat: number | undefined, provider: string): void {
  const digest = crypto.createHash('sha256').update(`${uid}:${iat || 0}`).digest('hex').slice(0, 24);
  activeSessionDigests.set(digest, { uid, email, lastSeen: Date.now(), provider });
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [k, v] of activeSessionDigests.entries()) {
    if (v.lastSeen < cutoff) activeSessionDigests.delete(k);
  }
}

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const windowStart = now - windowMs;
  const list = (rateBuckets.get(key) || []).filter((ts) => ts > windowStart);
  if (list.length >= maxRequests) {
    rateBuckets.set(key, list);
    return false;
  }
  list.push(now);
  rateBuckets.set(key, list);
  return true;
}

// =========================================================================
// Firestore REST Value Helpers (enforces caller's verified Bearer token)
// =========================================================================
function decodeValue(val?: FirestoreValue): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) return (val.arrayValue.values || []).map((v) => decodeValue(v));
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      out[k] = decodeValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeDoc(doc: FirestoreDoc): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields || {})) {
    out[k] = decodeValue(v);
  }
  if (!out.id) {
    const segments = doc.name.split('/');
    out.id = segments[segments.length - 1];
  }
  return out;
}

function encodeValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => encodeValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = encodeValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function docResourceName(projectId: string, databaseId: string, relativePath: string): string {
  return `projects/${projectId}/databases/${databaseId}/documents/${relativePath.replace(/^\/+/, '')}`;
}

function firestoreBaseUrl(projectId: string, databaseId: string): string {
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents`;
}

export async function getFirestoreDocRest(
  projectId: string,
  databaseId: string,
  token: string,
  relativePath: string
): Promise<Record<string, unknown> | null> {
  const url = `${firestoreBaseUrl(projectId, databaseId)}/${relativePath.replace(/^\/+/, '')}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) {
    throw new Error(`Firestore read failed (${res.status}) for ${relativePath}`);
  }
  const doc = (await res.json()) as FirestoreDoc;
  return decodeDoc(doc);
}

async function listFirestoreCollectionRest(
  projectId: string,
  databaseId: string,
  token: string,
  relativePath: string,
  maxDocs = 500
): Promise<Record<string, unknown>[]> {
  const results: Record<string, unknown>[] = [];
  let pageToken = '';
  const base = `${firestoreBaseUrl(projectId, databaseId)}/${relativePath.replace(/^\/+/, '')}`;

  while (results.length < maxDocs) {
    const pageSize = Math.min(200, maxDocs - results.length);
    const url = `${base}?pageSize=${pageSize}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 404) return results;
    if (!res.ok) {
      if (res.status === 403) return results;
      throw new Error(`Firestore list failed (${res.status}) for ${relativePath}`);
    }
    const json = (await res.json()) as { documents?: FirestoreDoc[]; nextPageToken?: string };
    for (const d of json.documents || []) {
      results.push(decodeDoc(d));
    }
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }
  return results;
}

async function commitFirestoreWrite(
  projectId: string,
  databaseId: string,
  token: string,
  writes: Array<Record<string, unknown>>
): Promise<void> {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents:commit`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ writes }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Firestore commit failed (${res.status}): ${txt.slice(0, 200)}`);
  }
}

async function writeImmutableAuditLog(
  projectId: string,
  databaseId: string,
  auth: VerifiedAdminContext,
  entry: {
    action: string;
    targetCollection: string;
    targetId: string;
    summary: string;
    result?: 'success' | 'denied' | 'failed';
    reason?: string;
  }
): Promise<void> {
  const id = `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const fields: Record<string, FirestoreValue> = {
    id: encodeValue(id),
    actorUid: encodeValue(auth.uid),
    actorEmail: encodeValue(auth.email.slice(0, 180)),
    actorRole: encodeValue(auth.role),
    action: encodeValue(entry.action.slice(0, 80)),
    targetCollection: encodeValue(entry.targetCollection.slice(0, 80)),
    targetId: encodeValue(entry.targetId.slice(0, 128)),
    summary: encodeValue(entry.summary.slice(0, 400)),
    result: encodeValue(entry.result || 'success'),
  };
  if (entry.reason) {
    fields.reason = encodeValue(entry.reason.slice(0, 400));
  }
  await commitFirestoreWrite(projectId, databaseId, auth.token, [
    {
      update: {
        name: docResourceName(projectId, databaseId, `auditLogs/${id}`),
        fields,
      },
      currentDocument: { exists: false },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
    },
  ]);
}

async function writeSecurityEventDoc(
  projectId: string,
  databaseId: string,
  token: string,
  entry: {
    userId?: string;
    userEmail?: string;
    eventType: SecurityEventType;
    authProvider?: string;
    browserFamily?: string;
    os?: string;
    deviceCategory?: string;
    approxRegion?: string;
    summary: string;
  }
): Promise<void> {
  const id = `sec-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const fields: Record<string, FirestoreValue> = {
    id: encodeValue(id),
    eventType: encodeValue(entry.eventType),
    summary: encodeValue(entry.summary.slice(0, 400)),
  };
  if (entry.userId) fields.userId = encodeValue(entry.userId.slice(0, 128));
  if (entry.userEmail) fields.userEmail = encodeValue(entry.userEmail.slice(0, 180));
  if (entry.authProvider) fields.authProvider = encodeValue(entry.authProvider.slice(0, 40));
  if (entry.browserFamily) fields.browserFamily = encodeValue(entry.browserFamily.slice(0, 40));
  if (entry.os) fields.os = encodeValue(entry.os.slice(0, 40));
  if (entry.deviceCategory) fields.deviceCategory = encodeValue(entry.deviceCategory.slice(0, 20));
  if (entry.approxRegion) fields.approxRegion = encodeValue(entry.approxRegion.slice(0, 80));

  await commitFirestoreWrite(projectId, databaseId, token, [
    {
      update: {
        name: docResourceName(projectId, databaseId, `securityEvents/${id}`),
        fields,
      },
      currentDocument: { exists: false },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
    },
  ]);
}

function toIsoDateKey(raw: unknown): string | null {
  if (!raw) return null;
  const d = new Date(String(raw));
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function toTimestampMs(raw: unknown): number {
  if (!raw) return 0;
  const d = new Date(String(raw));
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

function projectUserRecord(raw: Record<string, unknown>, savedCount?: number, appCount?: number): AdminUserRecord {
  const email = String(raw.email || '');
  const isAllowlisted = isAllowlistedSuperAdminIdentity(email);
  const rawRole = String(raw.role || 'candidate') as UserRole;
  // Strictly enforce: ONLY the two exact allowlisted accounts may ever appear as super_admin
  const safeRole: UserRole = isAllowlisted
    ? 'super_admin'
    : rawRole === 'super_admin'
      ? 'candidate'
      : (['candidate', 'moderator', 'verifier', 'admin'].includes(rawRole) ? rawRole : 'candidate');

  const rawProvider = String(raw.authProvider || 'google.com');
  const authProvider: 'google.com' | 'password' | 'other' =
    rawProvider === 'password' ? 'password' : rawProvider === 'other' ? 'other' : 'google.com';

  const partial: AdminUserRecord = {
    uid: String(raw.uid || raw.id || ''),
    email,
    displayName: String(raw.displayName || email.split('@')[0] || 'Candidate'),
    photoURL: typeof raw.photoURL === 'string' ? raw.photoURL : '',
    role: safeRole,
    dob: typeof raw.dob === 'string' ? raw.dob : undefined,
    nationality: typeof raw.nationality === 'string' ? raw.nationality : undefined,
    state: typeof raw.state === 'string' ? raw.state : undefined,
    category: (typeof raw.category === 'string' ? raw.category : '') as AdminUserRecord['category'],
    highestQualification: typeof raw.highestQualification === 'string' ? raw.highestQualification : undefined,
    stream: typeof raw.stream === 'string' ? raw.stream : undefined,
    marksPercent: typeof raw.marksPercent === 'number' ? raw.marksPercent : undefined,
    experienceYears: typeof raw.experienceYears === 'number' ? raw.experienceYears : undefined,
    skills: Array.isArray(raw.skills) ? raw.skills.map(String) : [],
    preferredLocations: Array.isArray(raw.preferredLocations) ? raw.preferredLocations.map(String) : [],
    preferredCategories: Array.isArray(raw.preferredCategories) ? raw.preferredCategories.map(String) : [],
    notifyEmail: Boolean(raw.notifyEmail),
    notifyInApp: raw.notifyInApp !== false,
    authProvider,
    emailVerified:
      typeof raw.emailVerified === 'boolean'
        ? raw.emailVerified
        : authProvider === 'google.com',
    accountStatus: raw.accountStatus === 'suspended' && !isAllowlisted ? 'suspended' : 'active',
    suspensionReason: typeof raw.suspensionReason === 'string' ? raw.suspensionReason : undefined,
    suspendedAt: typeof raw.suspendedAt === 'string' ? raw.suspendedAt : undefined,
    suspendedBy: typeof raw.suspendedBy === 'string' ? raw.suspendedBy : undefined,
    lastLoginAt: raw.lastLoginAt ? String(raw.lastLoginAt) : undefined,
    lastActivityAt: raw.lastActivityAt ? String(raw.lastActivityAt) : raw.updatedAt ? String(raw.updatedAt) : undefined,
    creationSource: typeof raw.creationSource === 'string' ? raw.creationSource : 'web_google_oauth',
    savedJobCount: typeof savedCount === 'number' ? savedCount : Number(raw.savedJobCount || 0),
    applicationCount: typeof appCount === 'number' ? appCount : Number(raw.applicationCount || 0),
    profileCompletion: 0,
    isAllowlistedSuperAdmin: isAllowlisted,
    createdAt: raw.createdAt ? String(raw.createdAt) : undefined,
    updatedAt: raw.updatedAt ? String(raw.updatedAt) : undefined,
  };
  partial.profileCompletion =
    typeof raw.profileCompletion === 'number' && raw.profileCompletion >= 0 && raw.profileCompletion <= 100
      ? raw.profileCompletion
      : computeProfileCompletion(partial);
  return partial;
}

function getCaller(req: express.Request): VerifiedAdminContext {
  return (req as express.Request & { adminAuth: VerifiedAdminContext }).adminAuth;
}

function requirePermission(
  permission: keyof (typeof ROLE_PERMISSION_MATRIX)['super_admin']
): express.RequestHandler {
  return (req, res, next) => {
    const auth = getCaller(req);
    if (!auth || !ROLE_PERMISSION_MATRIX[auth.role]?.[permission]) {
      if (auth) {
        recordServerSecurityEvent({
          userId: auth.uid,
          userEmail: auth.email,
          eventType: 'admin_access_denied',
          authProvider: auth.authProvider,
          ...parseUserAgentSummary(req.headers['user-agent']),
          summary: `Denied ${req.method} ${req.path} (role: ${auth.role}, missing: ${permission})`,
        });
      }
      res.status(403).json({ error: 'Insufficient administrative permissions for this action.' });
      return;
    }
    next();
  };
}

function getApproxRegionHeader(req: express.Request): string {
  const country = req.headers['cf-ipcountry'] || req.headers['x-appengine-country'];
  const timezone = typeof req.body?.approxRegion === 'string' ? req.body.approxRegion.slice(0, 60) : '';
  if (typeof country === 'string' && country.length <= 8 && country !== 'XX') {
    return timezone ? `${country} · ${timezone}` : country;
  }
  return timezone || 'Unknown';
}

export function registerAdminRoutes(app: express.Express, opts: AdminApiOptions): void {
  const { projectId, databaseId, apiKey, getSyncStatus, getSyncedOpportunities, requireAdmin } = opts;

  // Lightweight rate limiter for all /api/admin/* endpoints
  app.use('/api/admin', (req, res, next) => {
    const clientKey = `admin:${req.ip || 'unknown'}`;
    if (!checkRateLimit(clientKey, 120, 60_000)) {
      recordServerSecurityEvent({
        eventType: 'rate_limit_violation',
        ...parseUserAgentSummary(req.headers['user-agent']),
        summary: `Rate limit exceeded on ${req.method} ${req.originalUrl}`,
      });
      res.status(429).json({ error: 'Too many administrative requests. Please slow down.' });
      return;
    }
    next();
  });

  // Public rate-limited auth telemetry endpoint (records failed logins / reset requests without storing secrets)
  const TelemetrySchema = z.object({
    eventType: z.enum(['login_failed', 'password_reset_requested', 'session_expired', 'suspicious_activity']),
    email: z.string().max(180).optional(),
    authProvider: z.string().max(40).optional(),
    approxRegion: z.string().max(80).optional(),
    summary: z.string().min(2).max(300),
  });

  app.post('/api/auth/telemetry', (req, res) => {
    const key = `auth-tel:${req.ip || 'unknown'}`;
    if (!checkRateLimit(key, 30, 60_000)) {
      recordServerSecurityEvent({
        eventType: 'rate_limit_violation',
        ...parseUserAgentSummary(req.headers['user-agent']),
        summary: 'Rate limit exceeded on auth telemetry endpoint',
      });
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const parsed = TelemetrySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid telemetry payload.' });
      return;
    }
    const ua = parseUserAgentSummary(req.headers['user-agent']);
    recordServerSecurityEvent({
      userEmail: parsed.data.email ? normalizeEmail(parsed.data.email) : undefined,
      eventType: parsed.data.eventType,
      authProvider: parsed.data.authProvider || 'google.com',
      ...ua,
      approxRegion: getApproxRegionHeader(req),
      summary: parsed.data.summary.slice(0, 300),
    });
    res.json({ ok: true });
  });

  // 1. Verified caller identity & permissions check (never trust client-supplied role!)
  app.get('/api/admin/me', requireAdmin, (req, res) => {
    const auth = getCaller(req);
    res.json({
      uid: auth.uid,
      email: auth.email,
      role: auth.role,
      roleLabel: ROLE_LABELS[auth.role],
      isSuperAdmin: auth.isSuperAdmin,
      isAllowlistedSuperAdmin: isAllowlistedSuperAdminIdentity(auth.email),
      permissions: ROLE_PERMISSION_MATRIX[auth.role],
    });
  });

  // 2. Super Admin Dashboard Metrics (100% real Firestore + upstream sync + server telemetry)
  app.get('/api/admin/dashboard', requireAdmin, async (req, res) => {
    const auth = getCaller(req);
    try {
      const canReadUsers = ROLE_PERMISSION_MATRIX[auth.role].viewUsers;
      const canReadSecurity = ROLE_PERMISSION_MATRIX[auth.role].viewSecurityAnalytics;

      const [usersRaw, secRaw, fsRecsRaw] = await Promise.all([
        canReadUsers ? listFirestoreCollectionRest(projectId, databaseId, auth.token, 'users', 500) : Promise.resolve([]),
        canReadSecurity ? listFirestoreCollectionRest(projectId, databaseId, auth.token, 'securityEvents', 400) : Promise.resolve([]),
        listFirestoreCollectionRest(projectId, databaseId, auth.token, 'recruitments', 500).catch(() => []),
      ]);

      const users = usersRaw.map((u) => projectUserRecord(u));
      const nowMs = Date.now();
      const dayMs = 24 * 60 * 60 * 1000;
      const todayKey = new Date(nowMs).toISOString().slice(0, 10);

      let activeUsers = 0;
      let newToday = 0;
      let newThisWeek = 0;
      let newThisMonth = 0;
      let verifiedEmailUsers = 0;
      let googleUsers = 0;
      let passwordUsers = 0;
      let suspendedAccounts = 0;
      const roleCounts: Record<string, number> = {
        super_admin: 0,
        admin: 0,
        verifier: 0,
        moderator: 0,
        candidate: 0,
      };
      const regByDay = new Map<string, number>();

      for (const u of users) {
        const createdMs = toTimestampMs(u.createdAt);
        const createdKey = toIsoDateKey(u.createdAt);
        const lastSeenMs = Math.max(toTimestampMs(u.lastActivityAt), toTimestampMs(u.lastLoginAt), toTimestampMs(u.updatedAt));

        if (u.accountStatus === 'suspended') suspendedAccounts += 1;
        else if (lastSeenMs > 0 && nowMs - lastSeenMs <= 30 * dayMs) activeUsers += 1;

        if (createdKey === todayKey) newToday += 1;
        if (createdMs > 0 && nowMs - createdMs <= 7 * dayMs) newThisWeek += 1;
        if (createdMs > 0 && nowMs - createdMs <= 30 * dayMs) newThisMonth += 1;

        if (u.emailVerified) verifiedEmailUsers += 1;
        if (u.authProvider === 'password') passwordUsers += 1;
        else googleUsers += 1;

        roleCounts[u.role] = (roleCounts[u.role] || 0) + 1;
        if (createdKey) {
          regByDay.set(createdKey, (regByDay.get(createdKey) || 0) + 1);
        }
      }

      // Combine Firestore security events with server-captured telemetry
      const allSecEvents: SecurityEvent[] = [
        ...serverSecurityEvents,
        ...secRaw.map((e) => e as unknown as SecurityEvent),
      ];
      const failedLoginAttempts = allSecEvents.filter((e) => e.eventType === 'login_failed').length;
      const rateLimitViolations = allSecEvents.filter((e) => e.eventType === 'rate_limit_violation').length;
      const deniedAdminAttempts = allSecEvents.filter((e) => e.eventType === 'admin_access_denied').length;

      // 14-day series for charts
      const registrationSeries: Array<{ date: string; count: number }> = [];
      const loginMap = new Map<string, { success: number; failed: number }>();
      for (let i = 13; i >= 0; i--) {
        const key = new Date(nowMs - i * dayMs).toISOString().slice(0, 10);
        registrationSeries.push({ date: key.slice(5), count: regByDay.get(key) || 0 });
        loginMap.set(key, { success: 0, failed: 0 });
      }
      for (const e of allSecEvents) {
        const dk = toIsoDateKey(e.createdAt);
        if (!dk || !loginMap.has(dk)) continue;
        const bucket = loginMap.get(dk)!;
        if (e.eventType === 'login_success') bucket.success += 1;
        if (e.eventType === 'login_failed') bucket.failed += 1;
      }
      const loginActivitySeries = Array.from(loginMap.entries()).map(([k, v]) => ({
        date: k.slice(5),
        success: v.success,
        failed: v.failed,
      }));

      // Recruitment counts: merge live upstream records + Firestore records
      const sync = getSyncStatus();
      const upItems = getSyncedOpportunities(true);
      const mergedRecs = new Map<string, { status: string }>();
      for (const r of upItems) {
        mergedRecs.set(r.id, { status: r.verificationStatus });
      }
      for (const r of fsRecsRaw) {
        const id = String(r.id || '');
        if (id) mergedRecs.set(id, { status: String(r.verificationStatus || 'pending_review') });
      }
      let activeRecruitments = 0;
      let expiredRecruitments = 0;
      let pendingVerification = 0;
      for (const item of mergedRecs.values()) {
        if (['verified', 'published', 'amended', 'closing_soon'].includes(item.status)) activeRecruitments += 1;
        else if (['expired', 'closed', 'cancelled'].includes(item.status)) expiredRecruitments += 1;
        else if (item.status === 'pending_review') pendingVerification += 1;
      }

      const successfulSyncs = sync.logs.filter((l) => l.ok).length;
      const failedSyncs = sync.failedSyncCount;

      const metrics: AdminDashboardMetrics = {
        totalUsers: users.length,
        activeUsers,
        newToday,
        newThisWeek,
        newThisMonth,
        verifiedEmailUsers,
        googleUsers,
        passwordUsers,
        activeSessions: activeSessionDigests.size,
        failedLoginAttempts,
        suspendedAccounts,
        totalRecruitments: mergedRecs.size,
        activeRecruitments,
        expiredRecruitments,
        pendingVerification,
        successfulSyncs,
        failedSyncs,
        rateLimitViolations,
        deniedAdminAttempts,
        registrationSeries,
        loginActivitySeries,
        roleBreakdown: (Object.entries(roleCounts) as Array<[UserRole, number]>).map(([role, count]) => ({
          role,
          label: ROLE_LABELS[role],
          count,
        })),
        generatedAt: new Date().toISOString(),
      };

      res.json(metrics);
    } catch (err) {
      console.error('Admin dashboard error:', err);
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to compute dashboard metrics.' });
    }
  });

  // 3. Searchable, filterable, sortable, paginated User Directory
  app.get('/api/admin/users', requireAdmin, requirePermission('viewUsers'), async (req, res) => {
    const auth = getCaller(req);
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : '';
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const providerFilter = typeof req.query.provider === 'string' ? req.query.provider.trim() : '';
      const verifiedFilter = typeof req.query.verified === 'string' ? req.query.verified.trim() : '';
      const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
      const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';
      const sortOrder = req.query.sort === 'oldest' ? 'oldest' : 'newest';
      const page = Math.max(1, Number(req.query.page) || 1);
      const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 25));

      const rawUsers = await listFirestoreCollectionRest(projectId, databaseId, auth.token, 'users', 500);
      let users = rawUsers.map((u) => projectUserRecord(u));

      if (q) {
        users = users.filter((u) =>
          [u.uid, u.displayName, u.email, u.state, u.highestQualification, u.role]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q))
        );
      }
      if (roleFilter && roleFilter !== 'all') {
        users = users.filter((u) => u.role === roleFilter);
      }
      if (statusFilter && statusFilter !== 'all') {
        users = users.filter((u) => u.accountStatus === statusFilter);
      }
      if (providerFilter && providerFilter !== 'all') {
        users = users.filter((u) => u.authProvider === providerFilter);
      }
      if (verifiedFilter === 'true') {
        users = users.filter((u) => u.emailVerified);
      } else if (verifiedFilter === 'false') {
        users = users.filter((u) => !u.emailVerified);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
        users = users.filter((u) => {
          const dk = toIsoDateKey(u.createdAt);
          return Boolean(dk && dk >= dateFrom);
        });
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
        users = users.filter((u) => {
          const dk = toIsoDateKey(u.createdAt);
          return Boolean(dk && dk <= dateTo);
        });
      }

      users.sort((a, b) =>
        sortOrder === 'oldest'
          ? toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt)
          : toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
      );
      const total = users.length;
      const start = (page - 1) * pageSize;
      const items = users.slice(start, start + pageSize);

      res.json({
        items,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        firebaseConnected: true,
        authListingAvailable: false,
        dataSource: 'firestore_live',
        lastSyncedAt: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Admin users list error:', err);
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to load user directory.' });
    }
  });

  // 3b. Dedicated Live User Statistics Endpoint
  app.get('/api/admin/users/stats', requireAdmin, requirePermission('viewUsers'), async (req, res) => {
    const auth = getCaller(req);
    try {
      const rawUsers = await listFirestoreCollectionRest(projectId, databaseId, auth.token, 'users', 500);
      const users = rawUsers.map((u) => projectUserRecord(u));
      const nowMs = Date.now();
      const dayMs = 24 * 60 * 60 * 1000;
      const todayKey = new Date(nowMs).toISOString().slice(0, 10);

      let activeUsers = 0;
      let verifiedEmailUsers = 0;
      let unverifiedEmailUsers = 0;
      let googleUsers = 0;
      let passwordUsers = 0;
      let suspendedAccounts = 0;
      let newToday = 0;
      let newThisWeek = 0;
      let newThisMonth = 0;

      for (const u of users) {
        const createdMs = toTimestampMs(u.createdAt);
        const createdKey = toIsoDateKey(u.createdAt);
        const lastSeenMs = Math.max(
          toTimestampMs(u.lastActivityAt),
          toTimestampMs(u.lastLoginAt),
          toTimestampMs(u.updatedAt)
        );
        if (u.accountStatus === 'suspended') suspendedAccounts += 1;
        else if (lastSeenMs > 0 && nowMs - lastSeenMs <= 30 * dayMs) activeUsers += 1;

        if (u.emailVerified) verifiedEmailUsers += 1;
        else unverifiedEmailUsers += 1;

        if (u.authProvider === 'password') passwordUsers += 1;
        else googleUsers += 1;

        if (createdKey === todayKey) newToday += 1;
        if (createdMs > 0 && nowMs - createdMs <= 7 * dayMs) newThisWeek += 1;
        if (createdMs > 0 && nowMs - createdMs <= 30 * dayMs) newThisMonth += 1;
      }

      res.json({
        totalUsers: users.length,
        activeUsers,
        verifiedEmailUsers,
        unverifiedEmailUsers,
        googleUsers,
        passwordUsers,
        suspendedAccounts,
        newToday,
        newThisWeek,
        newThisMonth,
        activeSessions: activeSessionDigests.size,
        firebaseConnected: true,
        authListingAvailable: false,
        dataSource: 'firestore_live',
        lastSyncedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to fetch user statistics.' });
    }
  });

  // 4. Permitted CSV Export (formula-neutralized + audit logged)
  app.get('/api/admin/users/export', requireAdmin, requirePermission('exportUserData'), async (req, res) => {
    const auth = getCaller(req);
    try {
      const rawUsers = await listFirestoreCollectionRest(projectId, databaseId, auth.token, 'users', 500);
      const users = rawUsers.map((u) => projectUserRecord(u));

      const header = [
        'User ID',
        'Full Name',
        'Email',
        'Role',
        'Account Status',
        'Auth Provider',
        'Email Verified',
        'Profile Completion %',
        'State',
        'Qualification',
        'Saved Jobs',
        'Tracked Applications',
        'Registered At',
        'Last Login At',
        'Last Activity At',
      ];
      const rows = users.map((u) =>
        [
          u.uid,
          u.displayName,
          u.email,
          u.role,
          u.accountStatus,
          u.authProvider,
          u.emailVerified ? 'Yes' : 'No',
          u.profileCompletion,
          u.state || '',
          u.highestQualification || '',
          u.savedJobCount,
          u.applicationCount,
          u.createdAt || '',
          u.lastLoginAt || '',
          u.lastActivityAt || '',
        ]
          .map(csvCell)
          .join(',')
      );

      await writeImmutableAuditLog(projectId, databaseId, auth, {
        action: 'EXPORT_USERS_CSV',
        targetCollection: 'users',
        targetId: 'directory-export',
        summary: `Exported ${users.length} permitted user directory record(s) to CSV.`,
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="govcareer-users-${new Date().toISOString().slice(0, 10)}.csv"`);
      res.send([header.map(csvCell).join(','), ...rows].join('\n'));
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to export user records.' });
    }
  });

  // 5. Individual User Profile Inspection (audit logged!)
  app.get('/api/admin/users/:uid', requireAdmin, requirePermission('viewUsers'), async (req, res) => {
    const auth = getCaller(req);
    const uid = String(req.params.uid || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
      res.status(400).json({ error: 'Invalid user identifier.' });
      return;
    }
    try {
      const rawUser = await getFirestoreDocRest(projectId, databaseId, auth.token, `users/${uid}`);
      if (!rawUser) {
        res.status(404).json({ error: 'User profile not found.' });
        return;
      }
      const [savedJobs, applications, prepAttempts, notifications, allSecEvents] = await Promise.all([
        listFirestoreCollectionRest(projectId, databaseId, auth.token, `users/${uid}/savedJobs`, 100),
        listFirestoreCollectionRest(projectId, databaseId, auth.token, `users/${uid}/applications`, 100),
        listFirestoreCollectionRest(projectId, databaseId, auth.token, `users/${uid}/prepAttempts`, 50),
        listFirestoreCollectionRest(projectId, databaseId, auth.token, `users/${uid}/notifications`, 50),
        listFirestoreCollectionRest(projectId, databaseId, auth.token, 'securityEvents', 300),
      ]);

      const user = projectUserRecord(rawUser, savedJobs.length, applications.length);
      const userEvents = [
        ...serverSecurityEvents.filter((e) => e.userId === uid || (e.userEmail && normalizeEmail(e.userEmail) === normalizeEmail(user.email))),
        ...allSecEvents
          .map((e) => e as unknown as SecurityEvent)
          .filter((e) => e.userId === uid || (e.userEmail && normalizeEmail(e.userEmail) === normalizeEmail(user.email))),
      ].sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));

      await writeImmutableAuditLog(projectId, databaseId, auth, {
        action: 'VIEW_USER_PROFILE',
        targetCollection: 'users',
        targetId: uid,
        summary: `Inspected profile details for ${user.email}`,
      }).catch(() => undefined);

      res.json({
        user,
        savedJobs,
        applications,
        prepAttemptsCount: prepAttempts.length,
        notificationsCount: notifications.length,
        securityEvents: userEvents.slice(0, 60),
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to load user profile.' });
    }
  });

  // 6. Suspend or Reactivate User Account
  const StatusChangeSchema = z.object({
    status: z.enum(['active', 'suspended']),
    reason: z.string().trim().min(4).max(400),
  });

  app.post('/api/admin/users/:uid/status', requireAdmin, requirePermission('manageAccountStatus'), async (req, res) => {
    const auth = getCaller(req);
    const uid = String(req.params.uid || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
      res.status(400).json({ error: 'Invalid user identifier.' });
      return;
    }
    const parsed = StatusChangeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'A valid status and documented reason (4–400 chars) are required.' });
      return;
    }
    try {
      const target = await getFirestoreDocRest(projectId, databaseId, auth.token, `users/${uid}`);
      if (!target) {
        res.status(404).json({ error: 'User account not found.' });
        return;
      }
      const targetEmail = String(target.email || '');
      if (isAllowlistedSuperAdminIdentity(targetEmail)) {
        res.status(403).json({ error: 'Authorised Super Administrator accounts cannot be suspended.' });
        return;
      }
      const nowIso = new Date().toISOString();
      const fields: Record<string, FirestoreValue> = {
        accountStatus: encodeValue(parsed.data.status),
        suspensionReason: encodeValue(parsed.data.status === 'suspended' ? parsed.data.reason : ''),
        suspendedAt: encodeValue(parsed.data.status === 'suspended' ? nowIso : ''),
        suspendedBy: encodeValue(parsed.data.status === 'suspended' ? auth.email : ''),
      };
      await commitFirestoreWrite(projectId, databaseId, auth.token, [
        {
          update: {
            name: docResourceName(projectId, databaseId, `users/${uid}`),
            fields,
          },
          updateMask: {
            fieldPaths: ['accountStatus', 'suspensionReason', 'suspendedAt', 'suspendedBy'],
          },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ]);

      const action = parsed.data.status === 'suspended' ? 'SUSPEND_USER' : 'REACTIVATE_USER';
      await writeImmutableAuditLog(projectId, databaseId, auth, {
        action,
        targetCollection: 'users',
        targetId: uid,
        summary: `${parsed.data.status === 'suspended' ? 'Suspended' : 'Reactivated'} account ${targetEmail}`,
        reason: parsed.data.reason,
      });
      await writeSecurityEventDoc(projectId, databaseId, auth.token, {
        userId: uid,
        userEmail: targetEmail,
        eventType: parsed.data.status === 'suspended' ? 'account_suspended' : 'account_reactivated',
        summary: `${parsed.data.status === 'suspended' ? 'Account suspended' : 'Account reactivated'} by ${auth.email}: ${parsed.data.reason}`,
      }).catch(() => undefined);

      res.json({ ok: true, uid, status: parsed.data.status });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to update account status.' });
    }
  });

  // 7. Role Assignment (Super Admin ONLY — strictly prevents creating extra Super Admins!)
  const RoleChangeSchema = z.object({
    role: z.enum(['candidate', 'moderator', 'verifier', 'admin', 'super_admin']),
    reason: z.string().trim().min(3).max(400).optional(),
  });

  app.post('/api/admin/users/:uid/role', requireAdmin, requirePermission('manageRoles'), async (req, res) => {
    const auth = getCaller(req);
    if (!auth.isSuperAdmin) {
      res.status(403).json({ error: 'Only authorised Super Administrators may manage roles.' });
      return;
    }
    const uid = String(req.params.uid || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
      res.status(400).json({ error: 'Invalid user identifier.' });
      return;
    }
    const parsed = RoleChangeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid role assignment payload.' });
      return;
    }
    const nextRole = parsed.data.role;
    try {
      const target = await getFirestoreDocRest(projectId, databaseId, auth.token, `users/${uid}`);
      if (!target) {
        res.status(404).json({ error: 'User profile not found.' });
        return;
      }
      const targetEmail = String(target.email || '');
      const targetIsAllowlisted = isAllowlistedSuperAdminIdentity(targetEmail);

      if (nextRole === 'super_admin' && !targetIsAllowlisted) {
        res.status(403).json({
          error: 'Additional Super Admin accounts cannot be created. Only the two authorised identities may hold Super Admin status.',
        });
        return;
      }
      if (targetIsAllowlisted && nextRole !== 'super_admin') {
        res.status(403).json({ error: 'Allowlisted Super Administrator accounts cannot be demoted.' });
        return;
      }

      const writes: Array<Record<string, unknown>> = [
        {
          update: {
            name: docResourceName(projectId, databaseId, `users/${uid}`),
            fields: { role: encodeValue(nextRole) },
          },
          updateMask: { fieldPaths: ['role'] },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ];

      if (nextRole === 'candidate') {
        writes.push({
          delete: docResourceName(projectId, databaseId, `admins/${uid}`),
        });
      } else if ((ASSIGNABLE_NON_SUPER_ROLES as readonly string[]).includes(nextRole) || (nextRole === 'super_admin' && targetIsAllowlisted)) {
        const existingAdmin = await getFirestoreDocRest(projectId, databaseId, auth.token, `admins/${uid}`);
        if (existingAdmin) {
          writes.push({
            update: {
              name: docResourceName(projectId, databaseId, `admins/${uid}`),
              fields: { role: encodeValue(nextRole) },
            },
            updateMask: { fieldPaths: ['role'] },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          });
        } else {
          writes.push({
            update: {
              name: docResourceName(projectId, databaseId, `admins/${uid}`),
              fields: {
                uid: encodeValue(uid),
                email: encodeValue(targetEmail),
                role: encodeValue(nextRole),
                grantedBy: encodeValue(auth.uid),
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          });
        }
      }

      await commitFirestoreWrite(projectId, databaseId, auth.token, writes);

      await writeImmutableAuditLog(projectId, databaseId, auth, {
        action: 'CHANGE_USER_ROLE',
        targetCollection: 'users',
        targetId: uid,
        summary: `Changed ${targetEmail} role to ${ROLE_LABELS[nextRole]}`,
        reason: parsed.data.reason || 'Role updated via Super Admin Console',
      });
      await writeSecurityEventDoc(projectId, databaseId, auth.token, {
        userId: uid,
        userEmail: targetEmail,
        eventType: 'role_changed',
        summary: `Role updated to ${ROLE_LABELS[nextRole]} by ${auth.email}`,
      }).catch(() => undefined);

      res.json({ ok: true, uid, role: nextRole });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to update user role.' });
    }
  });

  // 8. Secure password-reset initiation (never exposes passwords or tokens)
  app.post('/api/admin/users/:uid/password-reset', requireAdmin, requirePermission('manageAccountStatus'), async (req, res) => {
    const auth = getCaller(req);
    const uid = String(req.params.uid || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
      res.status(400).json({ error: 'Invalid user identifier.' });
      return;
    }
    try {
      const target = await getFirestoreDocRest(projectId, databaseId, auth.token, `users/${uid}`);
      if (!target) {
        res.status(404).json({ error: 'User profile not found.' });
        return;
      }
      const user = projectUserRecord(target);
      if (user.authProvider !== 'password') {
        res.status(400).json({
          error: 'This account authenticates via Google OAuth. Password resets are managed directly by Google Account Security.',
        });
        return;
      }
      const resetRes = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestType: 'PASSWORD_RESET', email: user.email }),
      });
      if (!resetRes.ok) {
        res.status(502).json({ error: 'Unable to dispatch password-reset email from authentication provider.' });
        return;
      }
      await writeImmutableAuditLog(projectId, databaseId, auth, {
        action: 'INITIATE_PASSWORD_RESET',
        targetCollection: 'users',
        targetId: uid,
        summary: `Initiated secure password-reset email for ${user.email}`,
      });
      await writeSecurityEventDoc(projectId, databaseId, auth.token, {
        userId: uid,
        userEmail: user.email,
        eventType: 'password_reset_requested',
        authProvider: 'password',
        summary: `Password reset email triggered by administrator ${auth.email}`,
      }).catch(() => undefined);

      res.json({ ok: true, message: `Password-reset instructions dispatched to ${user.email}.` });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to initiate password reset.' });
    }
  });

  // 9. Login & Security Monitoring Analytics
  app.get('/api/admin/security-events', requireAdmin, requirePermission('viewSecurityAnalytics'), async (req, res) => {
    const auth = getCaller(req);
    const eventType = typeof req.query.eventType === 'string' ? req.query.eventType.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    try {
      const fsEvents = await listFirestoreCollectionRest(projectId, databaseId, auth.token, 'securityEvents', 300);
      let combined: SecurityEvent[] = [
        ...serverSecurityEvents,
        ...fsEvents.map((e) => e as unknown as SecurityEvent),
      ];
      if (eventType && eventType !== 'all') {
        combined = combined.filter((e) => e.eventType === eventType);
      }
      if (q) {
        combined = combined.filter((e) =>
          [e.userEmail, e.userId, e.eventType, e.summary, e.browserFamily, e.os, e.deviceCategory]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q))
        );
      }
      combined.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));

      res.json({
        items: combined.slice(0, 200),
        total: combined.length,
        activeSessions: activeSessionDigests.size,
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to load security events.' });
    }
  });

  // 10. Immutable Audit Log Centre
  app.get('/api/admin/audit-logs', requireAdmin, requirePermission('viewAuditLogs'), async (req, res) => {
    const auth = getCaller(req);
    const action = typeof req.query.action === 'string' ? req.query.action.trim().toLowerCase() : '';
    const result = typeof req.query.result === 'string' ? req.query.result.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    try {
      const rawLogs = await listFirestoreCollectionRest(projectId, databaseId, auth.token, 'auditLogs', 400);
      let items = rawLogs.map((l) => l as unknown as AuditLog);
      if (action && action !== 'all') {
        items = items.filter((l) => String(l.action || '').toLowerCase() === action);
      }
      if (result && result !== 'all') {
        items = items.filter((l) => (l.result || 'success') === result);
      }
      if (q) {
        items = items.filter((l) =>
          [l.id, l.actorEmail, l.action, l.targetCollection, l.targetId, l.summary, l.reason]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q))
        );
      }
      items.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
      res.json({ items: items.slice(0, 250), total: items.length });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to load audit logs.' });
    }
  });

  const AuditCreateSchema = z.object({
    action: z.string().min(2).max(80),
    targetCollection: z.string().max(80),
    targetId: z.string().max(128),
    summary: z.string().max(400),
    result: z.enum(['success', 'denied', 'failed']).optional(),
    reason: z.string().max(400).optional(),
  });

  app.post('/api/admin/audit-logs', requireAdmin, async (req, res) => {
    const auth = getCaller(req);
    const parsed = AuditCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid audit log payload.' });
      return;
    }
    try {
      await writeImmutableAuditLog(projectId, databaseId, auth, parsed.data);
      res.json({ ok: true });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to write audit log.' });
    }
  });

  // 11. User-Reported Issues Review Queue
  app.get('/api/admin/issues', requireAdmin, requirePermission('reviewIssues'), async (_req, res) => {
    const auth = getCaller(_req);
    try {
      const raw = await listFirestoreCollectionRest(projectId, databaseId, auth.token, 'reportedIssues', 200);
      const items = raw.map((i) => i as unknown as ReportedIssue);
      items.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
      res.json({ items, total: items.length });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to load reported issues.' });
    }
  });

  const IssuePatchSchema = z.object({
    status: z.enum(['open', 'reviewing', 'resolved', 'dismissed']),
    adminNotes: z.string().max(600).optional(),
  });

  app.patch('/api/admin/issues/:issueId', requireAdmin, requirePermission('reviewIssues'), async (req, res) => {
    const auth = getCaller(req);
    const issueId = String(req.params.issueId || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(issueId)) {
      res.status(400).json({ error: 'Invalid issue identifier.' });
      return;
    }
    const parsed = IssuePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid issue update payload.' });
      return;
    }
    try {
      await commitFirestoreWrite(projectId, databaseId, auth.token, [
        {
          update: {
            name: docResourceName(projectId, databaseId, `reportedIssues/${issueId}`),
            fields: {
              status: encodeValue(parsed.data.status),
              adminNotes: encodeValue((parsed.data.adminNotes || '').slice(0, 600)),
              resolvedBy: encodeValue(auth.email),
            },
          },
          updateMask: { fieldPaths: ['status', 'adminNotes', 'resolvedBy'] },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ]);
      await writeImmutableAuditLog(projectId, databaseId, auth, {
        action: 'UPDATE_REPORTED_ISSUE',
        targetCollection: 'reportedIssues',
        targetId: issueId,
        summary: `Set issue ${issueId} status to ${parsed.data.status}`,
        reason: parsed.data.adminNotes,
      });
      res.json({ ok: true, id: issueId, status: parsed.data.status });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to update reported issue.' });
    }
  });
}
