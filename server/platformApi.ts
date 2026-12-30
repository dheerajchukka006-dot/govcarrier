import crypto from 'crypto';
import express from 'express';
import { z } from 'zod';
import type {
  AndroidAppRelease,
  NotificationCampaign,
  SyncManifest,
  UpstreamSyncStatus,
  WebsiteAnnouncement,
} from '../src/types/govcareer.ts';
import {
  checkRateLimit,
  type VerifiedAdminContext,
} from './adminApi.ts';
import { isSafePublicUrl } from './upstreamSync.ts';
import { dispatchFcmTopicMessage, getFcmStatus } from './fcmService.ts';
import {
  getApkStorageStatus,
  getServiceAccountAccessToken,
  hasServiceAccountCreds,
  headApkBinary,
  listStoredApkKeys,
  openApkReadStream,
  storeApkBinary,
  verifyStoredApkSha256,
} from './apkStorage.ts';

const WEBSITE_VERSION = '2.4.0';

export function isValidApkArchive(buf: Buffer): { valid: boolean; reason?: string } {
  // Minimum realistic APK size and ZIP local file header magic (PK\x03\x04)
  if (buf.length < 1024) {
    return { valid: false, reason: 'File is too small to be a valid Android APK (< 1 KB).' };
  }
  if (buf[0] !== 0x50 || buf[1] !== 0x4b || buf[2] !== 0x03 || buf[3] !== 0x04) {
    return { valid: false, reason: 'File does not start with a valid ZIP/APK signature.' };
  }

  // Locate ZIP End of Central Directory (PK\x05\x06) within the trailing 65,557 bytes
  const minEocdOffset = Math.max(0, buf.length - 65_557);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minEocdOffset; i--) {
    if (
      buf[i] === 0x50 &&
      buf[i + 1] === 0x4b &&
      buf[i + 2] === 0x05 &&
      buf[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    return { valid: false, reason: 'APK archive is truncated or missing its ZIP central directory trailer.' };
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  if (totalEntries === 0 || cdSize === 0 || cdOffset + cdSize > buf.length || cdOffset >= eocdOffset) {
    return { valid: false, reason: 'APK ZIP central directory metadata is invalid or corrupted.' };
  }

  // Parse central directory entry names with strict bounds and iteration caps
  let hasManifest = false;
  let hasDexOrResources = false;
  let pos = cdOffset;
  const maxEntries = Math.min(totalEntries, 20_000);
  for (let entryIdx = 0; entryIdx < maxEntries; entryIdx++) {
    if (pos + 46 > cdOffset + cdSize || pos + 46 > buf.length) break;
    if (
      buf[pos] !== 0x50 ||
      buf[pos + 1] !== 0x4b ||
      buf[pos + 2] !== 0x01 ||
      buf[pos + 3] !== 0x02
    ) {
      return { valid: false, reason: 'APK ZIP central directory header is malformed.' };
    }
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const nameEnd = pos + 46 + nameLen;
    if (nameEnd > buf.length) {
      return { valid: false, reason: 'APK ZIP entry filename exceeds archive bounds.' };
    }
    const entryName = buf.subarray(pos + 46, nameEnd).toString('utf8');
    if (entryName === 'AndroidManifest.xml') {
      hasManifest = true;
    } else if (entryName === 'classes.dex' || entryName === 'resources.arsc' || /^classes\d+\.dex$/.test(entryName)) {
      hasDexOrResources = true;
    }
    if (hasManifest && hasDexOrResources) break;
    pos = nameEnd + extraLen + commentLen;
  }

  if (!hasManifest) {
    return { valid: false, reason: 'Archive is missing AndroidManifest.xml and is not a valid Android APK.' };
  }
  if (!hasDexOrResources) {
    return { valid: false, reason: 'Archive is missing compiled app bytecode (classes.dex) or resources (resources.arsc).' };
  }

  return { valid: true };
}

function parseSingleByteRange(
  rangeHeader: string | undefined,
  totalSize: number
): { start: number; end: number } | 'unsatisfiable' | null {
  if (!rangeHeader || !rangeHeader.startsWith('bytes=')) return null;
  const spec = rangeHeader.slice(6).trim();
  // Reject multi-range requests cleanly by falling back to full response
  if (spec.includes(',')) return null;
  const match = /^(\d*)-(\d*)$/.exec(spec);
  if (!match) return 'unsatisfiable';
  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return 'unsatisfiable';

  if (!startStr && endStr) {
    const suffixLength = Number(endStr);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return 'unsatisfiable';
    const start = Math.max(0, totalSize - suffixLength);
    return { start, end: totalSize - 1 };
  }

  const start = Number(startStr);
  const end = endStr ? Math.min(Number(endStr), totalSize - 1) : totalSize - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= totalSize || start > end) {
    return 'unsatisfiable';
  }
  return { start, end };
}

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

function encVal(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => encVal(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = encVal(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function decVal(val?: FirestoreValue): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) return (val.arrayValue?.values || []).map(decVal);
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue?.fields || {})) {
      out[k] = decVal(v);
    }
    return out;
  }
  return undefined;
}

function decDoc(doc: { name: string; fields?: Record<string, FirestoreValue> }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields || {})) {
    out[k] = decVal(v);
  }
  if (!out.id) {
    const parts = doc.name.split('/');
    out.id = parts[parts.length - 1];
  }
  return out;
}

function fsBase(projectId: string, databaseId: string): string {
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents`;
}

function docName(projectId: string, databaseId: string, relPath: string): string {
  return `projects/${projectId}/databases/${databaseId}/documents/${relPath.replace(/^\/+/, '')}`;
}

/**
 * Firestore REST structuredQuery with an equality filter.
 * Required for public reads on collections whose security rules enforce
 * row-level filters (e.g. appReleases: status == 'published', announcements: active == true).
 */
async function runEqualityQueryChecked(
  projectId: string,
  databaseId: string,
  collectionId: string,
  fieldPath: string,
  value: FirestoreValue,
  token?: string,
  limit = 100
): Promise<{ ok: boolean; status: number; items: Record<string, unknown>[]; error?: string }> {
  const url = `${fsBase(projectId, databaseId)}:runQuery`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op: 'EQUAL',
            value,
          },
        },
        limit,
      },
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    return {
      ok: false,
      status: res.status,
      items: [],
      error: `Firestore query failed (${res.status}) for ${collectionId}: ${txt.slice(0, 180)}`,
    };
  }
  const rows = (await res.json()) as Array<{ document?: { name: string; fields?: Record<string, FirestoreValue> } }>;
  const items = rows.filter((r) => Boolean(r.document)).map((r) => decDoc(r.document!));
  return { ok: true, status: res.status, items };
}

type FirestoreAuthMode =
  | 'service_account'
  | 'verified_user_token'
  | 'verified_user_token_fallback';

interface FirestoreDiagnostics {
  projectId: string;
  databaseId: string;
  authMode: string;
  hasServiceAccountCreds: boolean;
  serviceAccountError?: string;
  userTokenError?: string;
}

class FirestoreRestError extends Error {
  status: number;
  diagnostics?: FirestoreDiagnostics;
  constructor(status: number, message: string, diagnostics?: FirestoreDiagnostics) {
    super(message);
    this.name = 'FirestoreRestError';
    this.status = status;
    this.diagnostics = diagnostics;
  }
}

async function resolvePrivilegedFirestoreToken(verifiedCallerToken: string): Promise<{
  token: string;
  mode: 'service_account' | 'verified_user_token';
}> {
  if (hasServiceAccountCreds()) {
    try {
      const saToken = await getServiceAccountAccessToken('https://www.googleapis.com/auth/datastore');
      if (saToken) return { token: saToken, mode: 'service_account' };
    } catch (err) {
      console.warn(
        '[GovCareer] Service account datastore token unavailable; falling back to verified Super Admin ID token:',
        err instanceof Error ? err.message : String(err)
      );
    }
  }
  return { token: verifiedCallerToken, mode: 'verified_user_token' };
}

/**
 * Executes a Super Admin-only Firestore REST call using a service-account OAuth token
 * when available, and falls back ONCE to the caller's already-verified Super Admin ID
 * token if the service account receives HTTP 403 (e.g. missing roles/datastore.user IAM
 * or wrong GCP project). Never weakens Super Admin checks or bypasses Firestore rules.
 */
async function runWithPrivilegedFirestoreAuth<T>(
  projectId: string,
  databaseId: string,
  verifiedCallerToken: string,
  operationLabel: string,
  fn: (token: string, mode: FirestoreAuthMode) => Promise<T>
): Promise<{ result: T; mode: FirestoreAuthMode; usedFallback: boolean }> {
  const saConfigured = hasServiceAccountCreds();
  const fsAuth = await resolvePrivilegedFirestoreToken(verifiedCallerToken);
  try {
    const result = await fn(fsAuth.token, fsAuth.mode);
    return { result, mode: fsAuth.mode, usedFallback: false };
  } catch (err) {
    if (err instanceof FirestoreRestError && err.status === 403) {
      if (fsAuth.mode === 'service_account') {
        console.warn(
          `[GovCareer] Firestore 403 with service_account on ${operationLabel} (project=${projectId}, db=${databaseId}); retrying once with verified Super Admin ID token.`
        );
        try {
          const result = await fn(verifiedCallerToken, 'verified_user_token_fallback');
          return { result, mode: 'verified_user_token_fallback', usedFallback: true };
        } catch (fallbackErr) {
          if (fallbackErr instanceof FirestoreRestError) {
            throw new FirestoreRestError(fallbackErr.status, fallbackErr.message, {
              projectId,
              databaseId,
              authMode: 'service_account+verified_user_token',
              hasServiceAccountCreds: saConfigured,
              serviceAccountError: err.message.slice(0, 220),
              userTokenError: fallbackErr.message.slice(0, 220),
            });
          }
          throw fallbackErr;
        }
      }
      throw new FirestoreRestError(err.status, err.message, {
        projectId,
        databaseId,
        authMode: fsAuth.mode,
        hasServiceAccountCreds: saConfigured,
      });
    }
    throw err;
  }
}

async function getFirestoreDocStrict(
  projectId: string,
  databaseId: string,
  relativePath: string,
  token: string
): Promise<Record<string, unknown> | null> {
  const url = `${fsBase(projectId, databaseId)}/${relativePath.replace(/^\/+/, '')}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 404) return null;
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new FirestoreRestError(
      res.status,
      `Firestore read failed (${res.status}) for ${relativePath}: ${txt.slice(0, 180)}`
    );
  }
  const doc = (await res.json()) as { name: string; fields?: Record<string, FirestoreValue> };
  return decDoc(doc);
}

async function listCollectionStrict(
  projectId: string,
  databaseId: string,
  collectionPath: string,
  token: string,
  maxDocs = 500
): Promise<Record<string, unknown>[]> {
  const results: Record<string, unknown>[] = [];
  let pageToken = '';
  const base = `${fsBase(projectId, databaseId)}/${collectionPath}`;
  while (results.length < maxDocs) {
    const pageSize = Math.min(200, maxDocs - results.length);
    const url = `${base}?pageSize=${pageSize}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new FirestoreRestError(
        res.status,
        `Firestore list failed (${res.status}) for ${collectionPath}: ${txt.slice(0, 180)}`
      );
    }
    const data = (await res.json()) as {
      documents?: Array<{ name: string; fields?: Record<string, FirestoreValue> }>;
      nextPageToken?: string;
    };
    for (const d of data.documents || []) {
      results.push(decDoc(d));
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return results;
}

async function listPublicCollection(
  projectId: string,
  databaseId: string,
  collectionPath: string,
  token?: string
): Promise<Record<string, unknown>[]> {
  const url = `${fsBase(projectId, databaseId)}/${collectionPath}?pageSize=100`;
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { headers });
  if (!res.ok) return [];
  const data = (await res.json()) as { documents?: Array<{ name: string; fields?: Record<string, FirestoreValue> }> };
  return (data.documents || []).map(decDoc);
}

async function commitWrites(
  projectId: string,
  databaseId: string,
  token: string,
  writes: Array<Record<string, unknown>>
): Promise<void> {
  const res = await fetch(
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents:commit`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ writes }),
    }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new FirestoreRestError(res.status, `Firestore write failed (${res.status}): ${txt.slice(0, 180)}`);
  }
}

async function writeAudit(
  projectId: string,
  databaseId: string,
  auth: VerifiedAdminContext,
  action: string,
  targetCollection: string,
  targetId: string,
  summary: string
): Promise<void> {
  const id = `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  await commitWrites(projectId, databaseId, auth.token, [
    {
      update: {
        name: docName(projectId, databaseId, `auditLogs/${id}`),
        fields: {
          id: encVal(id),
          actorUid: encVal(auth.uid),
          actorEmail: encVal(auth.email.slice(0, 180)),
          actorRole: encVal(auth.role),
          action: encVal(action.slice(0, 80)),
          targetCollection: encVal(targetCollection.slice(0, 80)),
          targetId: encVal(targetId.slice(0, 128)),
          summary: encVal(summary.slice(0, 400)),
          result: encVal('success'),
        },
      },
      currentDocument: { exists: false },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
    },
  ]).catch(() => undefined);
}

// Local server-side mirror cache for public read latency (strictly populated from authoritative Firestore)
const releaseCache = new Map<string, AndroidAppRelease>();
let cachedAnnouncements: WebsiteAnnouncement[] = [];
let lastCacheRefreshMs = 0;
const CACHE_TTL_MS = 30_000;
const pendingRecoveryArtifacts: Array<{
  releaseId: string;
  versionName: string;
  versionCode: number;
  sha256: string;
  storageBackend: string;
  storageKey: string;
  error: string;
  at: string;
}> = [];

function compareReleaseNewest(a: AndroidAppRelease, b: AndroidAppRelease): number {
  const codeDiff = (b.versionCode || 0) - (a.versionCode || 0);
  if (codeDiff !== 0) return codeDiff;
  const pubA = typeof a.publishedAt === 'string' ? a.publishedAt : '';
  const pubB = typeof b.publishedAt === 'string' ? b.publishedAt : '';
  if (pubA !== pubB) return pubB.localeCompare(pubA);
  return String(b.id || '').localeCompare(String(a.id || ''));
}

async function refreshPublicCaches(projectId: string, databaseId: string, force = false): Promise<void> {
  if (!force && Date.now() - lastCacheRefreshMs < CACHE_TTL_MS) return;
  lastCacheRefreshMs = Date.now();
  try {
    // Use rule-compliant filtered queries so Firestore security rules permit public reads (HTTP 200).
    const [annRes, relRes] = await Promise.all([
      runEqualityQueryChecked(projectId, databaseId, 'announcements', 'active', { booleanValue: true }),
      runEqualityQueryChecked(projectId, databaseId, 'appReleases', 'status', { stringValue: 'published' }),
    ]);
    if (annRes.ok) {
      cachedAnnouncements = annRes.items
        .map((a) => a as unknown as WebsiteAnnouncement)
        .filter((a) => a.active !== false)
        .sort((a, b) => (a.priority === 'high' ? -1 : 1) - (b.priority === 'high' ? -1 : 1));
    } else {
      console.warn('[GovCareer] Announcements public query failed:', annRes.error);
    }
    if (relRes.ok) {
      const seenPublishedIds = new Set<string>();
      for (const r of relRes.items) {
        const rel = r as unknown as AndroidAppRelease;
        if (!rel.id) continue;
        seenPublishedIds.add(rel.id);
        const existing = releaseCache.get(rel.id);
        const mergedDownloadCount = Math.max(existing?.downloadCount || 0, rel.downloadCount || 0);
        releaseCache.set(rel.id, { ...rel, downloadCount: mergedDownloadCount });
      }
      // Remove stale 'published' cache entries that are no longer published in Firestore
      for (const [cachedId, cachedRel] of Array.from(releaseCache.entries())) {
        if (cachedRel.status === 'published' && !seenPublishedIds.has(cachedId)) {
          releaseCache.delete(cachedId);
        }
      }
    } else {
      console.warn('[GovCareer] Published appReleases public query failed:', relRes.error);
    }
  } catch (err) {
    console.warn('[GovCareer] Public cache refresh error:', err instanceof Error ? err.message : String(err));
  }
}

async function persistDownloadCountIncrement(
  projectId: string,
  databaseId: string,
  releaseId: string
): Promise<void> {
  if (!hasServiceAccountCreds()) return;
  try {
    const saToken = await getServiceAccountAccessToken('https://www.googleapis.com/auth/datastore');
    if (!saToken) return;
    await commitWrites(projectId, databaseId, saToken, [
      {
        update: {
          name: docName(projectId, databaseId, `appReleases/${releaseId}`),
          fields: {},
        },
        updateMask: { fieldPaths: [] },
        updateTransforms: [
          { fieldPath: 'downloadCount', increment: { integerValue: '1' } },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      },
    ]);
  } catch (err) {
    console.warn('[GovCareer] Download count persistence skipped:', err instanceof Error ? err.message : String(err));
  }
}

function getLatestPublishedRelease(): AndroidAppRelease | null {
  const published = Array.from(releaseCache.values()).filter((r) => r.status === 'published');
  if (published.length === 0) return null;
  published.sort(compareReleaseNewest);
  return published[0];
}

function getCaller(req: express.Request): VerifiedAdminContext {
  return (req as express.Request & { adminAuth: VerifiedAdminContext }).adminAuth;
}

const ReleaseUploadMetaSchema = z.object({
  packageName: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/).max(160).default('in.govcareer.app'),
  versionName: z.string().min(1).max(40).regex(/^[0-9A-Za-z._-]+$/),
  versionCode: z.coerce.number().int().min(1).max(1000000000),
  minSupportedVersionCode: z.coerce.number().int().min(1).max(1000000000),
  minSdkVersion: z.coerce.number().int().min(1).max(100).optional().default(26),
  isMandatory: z.enum(['true', 'false']).optional().default('false').transform((v) => v === 'true'),
  initialStatus: z.enum(['draft', 'pending_approval']).optional().default('pending_approval'),
  supportedAndroid: z.string().min(1).max(40).optional().default('Android 8.0+ (API 26+)'),
  releaseNotes: z.string().min(3).max(2000).optional().default('Stability and synchronization improvements.'),
  signingCertSha256: z.string().max(96).optional().default(''),
});

const AnnouncementInputSchema = z.object({
  title: z.string().trim().min(2).max(140),
  message: z.string().trim().min(2).max(500),
  type: z.enum(['info', 'alert', 'exam', 'result', 'deadline', 'app_update']).default('info'),
  ctaLabel: z.string().trim().max(60).optional().default(''),
  ctaUrl: z.string().trim().max(400).optional().default(''),
  priority: z.enum(['normal', 'high']).default('normal'),
  active: z.boolean().default(true),
  showOnHome: z.boolean().default(true),
  showInApp: z.boolean().default(true),
  expiresAt: z.string().trim().max(40).optional().default(''),
});

const CampaignInputSchema = z.object({
  title: z.string().trim().min(2).max(140),
  body: z.string().trim().min(2).max(500),
  category: z.string().trim().min(2).max(60),
  deepLink: z.string().trim().max(200).optional().default('govcareer://explore'),
  targetTopic: z.string().trim().min(2).max(80).regex(/^[a-zA-Z0-9_.-]+$/),
});

const DeviceRegSchema = z.object({
  deviceId: z.string().trim().min(4).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  platform: z.enum(['android', 'web', 'ios']).default('android'),
  fcmToken: z.string().trim().max(512).optional().default(''),
  appVersion: z.string().trim().max(40).optional().default(''),
  topics: z.array(z.string().trim().min(1).max(60)).max(20).optional().default([]),
  enabled: z.boolean().default(true),
});

export interface PlatformApiOptions {
  projectId: string;
  databaseId: string;
  getSyncStatus: () => UpstreamSyncStatus;
  requireAdmin: express.RequestHandler;
  verifyUserToken: (token: string) => Promise<{ uid: string; email: string; emailVerified: boolean } | null>;
}

export function registerPlatformRoutes(app: express.Express, opts: PlatformApiOptions): void {
  const { projectId, databaseId, getSyncStatus, requireAdmin, verifyUserToken } = opts;

  // =========================================================================
  // 1. Unified Sync Manifest & Versioning (Website ↔ Native Android)
  // =========================================================================
  app.get('/api/app/sync/manifest', async (_req, res) => {
    await refreshPublicCaches(projectId, databaseId);
    const sync = getSyncStatus();
    const latest = getLatestPublishedRelease();
    const contentSeed = `${sync.istToday}|${sync.activeCount}|${sync.archivedCount}|${sync.examsSynced}|${sync.sourcesSynced}|${sync.lastSuccessAt || ''}|${cachedAnnouncements.length}`;
    const contentVersion = `c-${crypto.createHash('sha256').update(contentSeed).digest('hex').slice(0, 12)}`;

    const manifest: SyncManifest = {
      websiteVersion: WEBSITE_VERSION,
      contentVersion,
      lastSyncAt: sync.lastSuccessAt,
      istToday: sync.istToday,
      activeJobsCount: sync.activeCount,
      archivedJobsCount: sync.archivedCount,
      closingSoonCount: sync.closingSoonCount,
      examsCount: sync.examsSynced,
      sourcesCount: sync.sourcesSynced,
      announcementsCount: cachedAnnouncements.length,
      latestAndroidRelease: latest
        ? {
            id: latest.id,
            packageName: latest.packageName,
            versionName: latest.versionName,
            versionCode: latest.versionCode,
            minSupportedVersionCode: latest.minSupportedVersionCode,
            minSdkVersion: latest.minSdkVersion || 26,
            isMandatory: Boolean(latest.isMandatory),
            downloadUrl: `/api/app/download/latest`,
            sha256: latest.sha256,
            fileSizeBytes: latest.fileSizeBytes,
            supportedAndroid: latest.supportedAndroid || 'Android 8.0+ (API 26+)',
            signingVerified: Boolean(latest.signingVerified),
            signingCertSha256: latest.signingCertSha256 || '',
            binaryPresent: (await headApkBinary(latest.fileName, latest.storageBackend, latest.storageKey)).exists,
            releaseNotes: latest.releaseNotes,
            publishedAt: latest.publishedAt || null,
          }
        : null,
    };
    res.setHeader('Cache-Control', 'no-store');
    res.json(manifest);
  });

  // =========================================================================
  // 2. Public Android Release Version Check & Direct APK Download
  // =========================================================================
  const handleAppVersion = async (req: express.Request, res: express.Response): Promise<void> => {
    const wantsRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const allowForce = wantsRefresh && checkRateLimit(`ver-refresh:${req.ip || 'unknown'}`, 12, 60_000);
    await refreshPublicCaches(projectId, databaseId, allowForce);
    const latest = getLatestPublishedRelease();
    if (!latest) {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        available: false,
        websiteVersion: WEBSITE_VERSION,
        message: 'No approved Android APK release has been published yet. Use the PWA or check back after the administrator uploads the signed release build.',
      });
      return;
    }

    const head = await headApkBinary(latest.fileName, latest.storageBackend, latest.storageKey);
    const binaryPresent = head.exists;
    const authoritativeSize = binaryPresent ? head.sizeBytes : latest.fileSizeBytes;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      available: binaryPresent,
      websiteVersion: WEBSITE_VERSION,
      release: {
        id: latest.id,
        packageName: latest.packageName,
        versionName: latest.versionName,
        versionCode: latest.versionCode,
        minSupportedVersionCode: latest.minSupportedVersionCode,
        minSdkVersion: latest.minSdkVersion || 26,
        isMandatory: latest.isMandatory,
        supportedAndroid: latest.supportedAndroid,
        releaseNotes: latest.releaseNotes,
        sha256: latest.sha256,
        fileSizeBytes: authoritativeSize,
        fileName: latest.fileName,
        signingVerified: latest.signingVerified,
        signingCertSha256: latest.signingCertSha256 || '',
        downloadCount: latest.downloadCount || 0,
        storageBackend: head.backend || latest.storageBackend || 'disk',
        binaryPresent,
        publishedAt: latest.publishedAt || null,
        downloadUrl: `/api/app/download/latest`,
      },
      ...(binaryPresent
        ? {}
        : {
            message:
              'Release metadata is preserved in Firestore, but the APK binary is missing from durable storage. An administrator must re-upload the signed APK to restore downloads.',
          }),
    });
  };

  app.get('/api/app/version', handleAppVersion);
  // Backward-compatible alias
  app.get('/api/app/latest', handleAppVersion);

  const resolveDownloadableApk = async (
    releaseId?: string
  ): Promise<
    | { ok: true; latest: AndroidAppRelease; fileSize: number; downloadFilename: string; backend: string; storageKey: string }
    | { ok: false; status: number; error: string }
  > => {
    await refreshPublicCaches(projectId, databaseId);
    let target: AndroidAppRelease | null = null;
    if (releaseId) {
      const candidate = releaseCache.get(releaseId);
      if (candidate && candidate.status === 'published') {
        target = candidate;
      } else {
        return { ok: false, status: 404, error: 'Requested published release was not found.' };
      }
    } else {
      target = getLatestPublishedRelease();
    }
    if (!target) {
      return { ok: false, status: 404, error: 'No approved Android APK release is published yet.' };
    }
    const head = await headApkBinary(target.fileName, target.storageBackend, target.storageKey);
    if (!head.exists || !head.backend || !head.storageKey || head.sizeBytes <= 0) {
      return {
        ok: false,
        status: 404,
        error: 'Release metadata exists, but the APK binary is missing from durable storage. Re-upload required.',
      };
    }
    const cleanVer = target.versionName.replace(/[^0-9A-Za-z._-]/g, '') || String(target.versionCode);
    return {
      ok: true,
      latest: target,
      fileSize: head.sizeBytes,
      downloadFilename: `GovCareer-v${cleanVer}.apk`,
      backend: head.backend,
      storageKey: head.storageKey,
    };
  };

  const applyApkDownloadHeaders = (
    res: express.Response,
    latest: AndroidAppRelease,
    downloadFilename: string
  ): void => {
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', `attachment; filename="${downloadFilename}"`);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Checksum-SHA256', latest.sha256);
    res.setHeader('X-Package-Name', latest.packageName || 'in.govcareer.app');
    res.setHeader('X-Version-Code', String(latest.versionCode));
    res.setHeader('X-Min-Sdk-Version', String(latest.minSdkVersion || 26));
    res.setHeader('ETag', `"${latest.sha256}"`);
    res.setHeader('Cache-Control', 'no-store');
  };

  app.head('/api/app/download/latest', async (_req, res) => {
    const resolved = await resolveDownloadableApk();
    if (!resolved.ok) {
      res.status(resolved.status).json({ error: resolved.error });
      return;
    }
    applyApkDownloadHeaders(res, resolved.latest, resolved.downloadFilename);
    res.setHeader('Content-Length', String(resolved.fileSize));
    res.status(200).end();
  });

  const handleDownloadApk = async (req: express.Request, res: express.Response, releaseId?: string): Promise<void> => {
    const resolved = await resolveDownloadableApk(releaseId);
    if (!resolved.ok) {
      res.status(resolved.status).json({ error: resolved.error });
      return;
    }
    const { latest, fileSize, downloadFilename, backend, storageKey } = resolved;
    applyApkDownloadHeaders(res, latest, downloadFilename);

    const parsedRange = parseSingleByteRange(req.headers.range, fileSize);
    if (parsedRange === 'unsatisfiable') {
      res.setHeader('Content-Range', `bytes */${fileSize}`);
      res.status(416).json({ error: 'Requested byte range is not satisfiable.' });
      return;
    }

    const read = await openApkReadStream(latest.fileName, backend, storageKey, parsedRange);
    if (!read) {
      res.status(404).json({ error: 'Approved APK file could not be streamed from storage.' });
      return;
    }

    const isInitialOrFull = !parsedRange || parsedRange.start === 0;
    const { stream } = read;

    if (parsedRange) {
      res.status(206);
      res.setHeader('Content-Range', `bytes ${parsedRange.start}-${parsedRange.end}/${fileSize}`);
      res.setHeader('Content-Length', String(read.contentLength));
    } else {
      res.status(200);
      res.setHeader('Content-Length', String(fileSize));
    }

    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to read APK file from durable storage.' });
      } else {
        res.destroy();
      }
    });

    res.on('close', () => {
      if (!res.writableEnded && 'destroy' in stream && typeof stream.destroy === 'function') {
        stream.destroy();
      }
    });

    res.on('finish', () => {
      if (isInitialOrFull && res.writableEnded) {
        latest.downloadCount = (latest.downloadCount || 0) + 1;
        releaseCache.set(latest.id, latest);
        void persistDownloadCountIncrement(projectId, databaseId, latest.id);
      }
    });

    stream.pipe(res);
  };

  app.get('/api/app/download/latest', (req, res) => {
    void handleDownloadApk(req, res);
  });

  app.get('/api/app/download/release/:id', (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
      res.status(400).json({ error: 'Invalid release ID.' });
      return;
    }
    void handleDownloadApk(req, res, id);
  });

  // =========================================================================
  // 3. Super Admin APK Release Management
  // =========================================================================
  const respondFirestoreError = (res: express.Response, err: unknown, fallback: string): void => {
    if (err instanceof FirestoreRestError) {
      const httpStatus = err.status === 403 ? 403 : err.status === 404 ? 404 : 502;
      res.status(httpStatus).json({
        error: err.message,
        ...(err.diagnostics ? { diagnostics: err.diagnostics } : {}),
      });
      return;
    }
    res.status(502).json({ error: err instanceof Error ? err.message : fallback });
  };

  app.get('/api/admin/releases/storage-status', requireAdmin, (req, res) => {
    const auth = getCaller(req);
    if (!auth.isSuperAdmin) {
      res.status(403).json({ error: 'Only authorised Super Administrators may view APK storage diagnostics.' });
      return;
    }
    const status = getApkStorageStatus();
    res.json({
      ...status,
      firebaseProjectId: projectId,
      firestoreDatabaseId: databaseId,
      hasServiceAccountCreds: hasServiceAccountCreds(),
      downloadCountPersistence: hasServiceAccountCreds() ? 'firestore' : 'memory_only',
      firestoreAuthMode: hasServiceAccountCreds() ? 'service_account' : 'verified_user_token',
    });
  });

  app.get('/api/admin/releases/reconcile', requireAdmin, async (req, res) => {
    const auth = getCaller(req);
    if (!auth.isSuperAdmin) {
      res.status(403).json({ error: 'Only authorised Super Administrators may inspect release storage consistency.' });
      return;
    }
    try {
      const { result: fsReleases } = await runWithPrivilegedFirestoreAuth(
        projectId,
        databaseId,
        auth.token,
        'list appReleases (reconcile)',
        (token) => listCollectionStrict(projectId, databaseId, 'appReleases', token, 5000)
      );
      const storedObjects = await listStoredApkKeys();
      const storageInfo = getApkStorageStatus();

      const referencedKeys = new Set<string>();
      const versionCodeGroups = new Map<string, string[]>();
      const missingBinaries: Array<{ id: string; versionName: string; versionCode: number; fileName: string; storageBackend?: string }> = [];

      for (const row of fsReleases) {
        const rel = row as unknown as AndroidAppRelease;
        if (!rel.id) continue;
        if (rel.storageKey) referencedKeys.add(rel.storageKey);
        referencedKeys.add(rel.fileName);
        const groupKey = `${rel.packageName || 'in.govcareer.app'}:${rel.versionCode}`;
        const list = versionCodeGroups.get(groupKey) || [];
        list.push(rel.id);
        versionCodeGroups.set(groupKey, list);

        const head = await headApkBinary(rel.fileName, rel.storageBackend, rel.storageKey);
        if (head.exists && head.storageKey) {
          referencedKeys.add(head.storageKey);
        } else {
          missingBinaries.push({
            id: rel.id,
            versionName: rel.versionName,
            versionCode: rel.versionCode,
            fileName: rel.fileName,
            storageBackend: rel.storageBackend,
          });
        }
      }

      const orphanedBinaries = storedObjects.filter((obj) => !referencedKeys.has(obj.storageKey));
      const duplicateVersionCodes = Array.from(versionCodeGroups.entries())
        .filter(([, ids]) => ids.length > 1)
        .map(([key, releaseIds]) => ({ key, releaseIds }));

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        storageInfo,
        totalRecords: fsReleases.length,
        totalStoredObjects: storedObjects.length,
        missingBinaries,
        orphanedBinaries,
        duplicateVersionCodes,
        pendingRecoveryArtifacts,
      });
    } catch (err) {
      respondFirestoreError(res, err, 'Unable to run release storage consistency check.');
    }
  });

  app.get('/api/admin/releases', requireAdmin, async (req, res) => {
    const auth = getCaller(req);
    if (!auth.isSuperAdmin) {
      res.status(403).json({
        error: 'Only authorised Super Administrators may list all Android APK releases.',
      });
      return;
    }
    try {
      const { result: fsReleases, mode: fsAuthMode } = await runWithPrivilegedFirestoreAuth(
        projectId,
        databaseId,
        auth.token,
        'list appReleases',
        (token) => listCollectionStrict(projectId, databaseId, 'appReleases', token, 5000)
      );
      const storageInfo = getApkStorageStatus();

      // Reconcile cache strictly with authoritative Firestore records
      const seenIds = new Set<string>();
      const rawItems: AndroidAppRelease[] = [];
      const versionCounts = new Map<string, number>();

      for (const r of fsReleases) {
        const rel = r as unknown as AndroidAppRelease;
        if (!rel.id) continue;
        seenIds.add(rel.id);
        const key = `${rel.packageName || 'in.govcareer.app'}:${rel.versionCode}`;
        versionCounts.set(key, (versionCounts.get(key) || 0) + 1);
        const existing = releaseCache.get(rel.id);
        const merged: AndroidAppRelease = {
          ...rel,
          downloadCount: Math.max(existing?.downloadCount || 0, rel.downloadCount || 0),
        };
        releaseCache.set(rel.id, merged);
        rawItems.push(merged);
      }
      for (const cachedId of Array.from(releaseCache.keys())) {
        if (!seenIds.has(cachedId)) releaseCache.delete(cachedId);
      }

      rawItems.sort(compareReleaseNewest);

      // Compute status counts across ALL records before filtering/paginating
      const statusCounts: Record<string, number> = { all: rawItems.length };
      for (const rel of rawItems) {
        statusCounts[rel.status] = (statusCounts[rel.status] || 0) + 1;
      }

      // Filter by status if requested
      const statusFilter = String(req.query.status || 'all').trim();
      const filtered =
        statusFilter && statusFilter !== 'all'
          ? rawItems.filter((rel) => rel.status === statusFilter)
          : rawItems;

      // Pagination (defaults high so callers without params receive full history up to 100 per page)
      const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
      const requestedSize = Number.parseInt(String(req.query.pageSize || '100'), 10) || 100;
      const pageSize = Math.min(200, Math.max(1, requestedSize));
      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const safePage = Math.min(page, totalPages);
      const slice = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

      // Verify actual binary existence for each returned release honestly
      const items = await Promise.all(
        slice.map(async (rel) => {
          const head = await headApkBinary(rel.fileName, rel.storageBackend, rel.storageKey);
          const dupKey = `${rel.packageName || 'in.govcareer.app'}:${rel.versionCode}`;
          return {
            ...rel,
            binaryPresent: head.exists,
            storageBackend: head.backend || rel.storageBackend || storageInfo.backend,
            hasDuplicateVersionCode: (versionCounts.get(dupKey) || 0) > 1,
          };
        })
      );

      // Compute authoritative latest published release separately from paginated history
      const publishedSorted = rawItems.filter((r) => r.status === 'published').sort(compareReleaseNewest);
      let latestPublished: AndroidAppRelease | null = null;
      if (publishedSorted.length > 0) {
        const lp = publishedSorted[0];
        const lpHead = await headApkBinary(lp.fileName, lp.storageBackend, lp.storageKey);
        latestPublished = {
          ...lp,
          binaryPresent: lpHead.exists,
          storageBackend: lpHead.backend || lp.storageBackend || storageInfo.backend,
        };
      }

      const duplicateVersionCodes = Array.from(versionCounts.entries())
        .filter(([, count]) => count > 1)
        .map(([key, count]) => ({ key, count }));

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        items,
        latestPublished,
        total,
        totalAll: rawItems.length,
        page: safePage,
        pageSize,
        totalPages,
        hasMore: safePage < totalPages,
        statusCounts,
        duplicateVersionCodes,
        pendingRecoveryArtifacts,
        websiteVersion: WEBSITE_VERSION,
        storageConfigured: storageInfo.durable || storageInfo.backend === 'disk',
        storageInfo,
        firebaseProjectId: projectId,
        firestoreDatabaseId: databaseId,
        hasServiceAccountCreds: hasServiceAccountCreds(),
        firestoreAuthMode: fsAuthMode,
      });
    } catch (err) {
      respondFirestoreError(res, err, 'Unable to load Android release history from Firestore.');
    }
  });

  app.post(
    '/api/admin/releases/upload',
    requireAdmin,
    express.raw({
      type: ['application/octet-stream', 'application/vnd.android.package-archive'],
      limit: '120mb',
    }),
    async (req, res) => {
      const auth = getCaller(req);
      if (!auth.isSuperAdmin) {
        res.status(403).json({ error: 'Only authorised Super Administrators may upload Android APK releases.' });
        return;
      }
      const metaParsed = ReleaseUploadMetaSchema.safeParse(req.query);
      if (!metaParsed.success) {
        res.status(400).json({
          error: `Invalid release metadata: ${metaParsed.error.issues[0]?.message || 'check query parameters'}.`,
        });
        return;
      }
      const meta = metaParsed.data;
      if (meta.minSupportedVersionCode > meta.versionCode) {
        res.status(400).json({ error: 'minSupportedVersionCode cannot exceed versionCode.' });
        return;
      }
      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const archiveCheck = isValidApkArchive(buf);
      if (!archiveCheck.valid) {
        res.status(400).json({
          error: `Invalid APK file: ${archiveCheck.reason || 'Uploaded binary must be a valid Android APK archive.'}`,
        });
        return;
      }

      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

      // Enforce duplicate versionCode guard BEFORE writing any binary to storage
      try {
        const listed = await runWithPrivilegedFirestoreAuth(
          projectId,
          databaseId,
          auth.token,
          'list appReleases (duplicate guard)',
          (token) => listCollectionStrict(projectId, databaseId, 'appReleases', token, 5000)
        );
        const existingReleases = listed.result;
        const duplicate = existingReleases.find((row) => {
          const r = row as unknown as AndroidAppRelease;
          return (
            (r.packageName || 'in.govcareer.app') === meta.packageName &&
            Number(r.versionCode) === meta.versionCode
          );
        }) as unknown as AndroidAppRelease | undefined;
        if (duplicate) {
          res.status(409).json({
            error: `Duplicate versionCode ${meta.versionCode}: release ${duplicate.id} (v${duplicate.versionName}, status: ${duplicate.status}) already exists for ${meta.packageName}. Increment versionCode (for example, ${meta.versionCode + 1}) to upload a new version, or use Restore Missing Binary on ${duplicate.id} to re-attach the original signed APK.`,
            existingReleaseId: duplicate.id,
            existingStatus: duplicate.status,
          });
          return;
        }
      } catch (err) {
        respondFirestoreError(res, err, 'Unable to verify versionCode uniqueness against Firestore.');
        return;
      }

      const releaseId = `rel-v${meta.versionCode}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const fileName = `GovCareer-${meta.versionCode}-${sha256.slice(0, 8)}.apk`;

      let stored: Awaited<ReturnType<typeof storeApkBinary>>;
      try {
        stored = await storeApkBinary(fileName, buf, sha256, {
          releaseId,
          allowOverwrite: false,
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to write APK to durable storage.',
        });
        return;
      }

      const release: AndroidAppRelease = {
        id: releaseId,
        packageName: meta.packageName,
        versionName: meta.versionName,
        versionCode: meta.versionCode,
        minSupportedVersionCode: meta.minSupportedVersionCode,
        minSdkVersion: meta.minSdkVersion,
        isMandatory: meta.isMandatory,
        supportedAndroid: meta.supportedAndroid,
        releaseNotes: meta.releaseNotes,
        sha256,
        fileSizeBytes: buf.byteLength,
        fileName,
        signingVerified: Boolean(meta.signingCertSha256.trim()),
        signingCertSha256: meta.signingCertSha256.trim(),
        status: meta.initialStatus,
        downloadCount: 0,
        storageBackend: stored.backend,
        storageKey: stored.storageKey,
        binaryPresent: true,
        uploadedBy: auth.email,
      };

      try {
        await runWithPrivilegedFirestoreAuth(
          projectId,
          databaseId,
          auth.token,
          `create appReleases/${releaseId}`,
          (token) =>
            commitWrites(projectId, databaseId, token, [
          {
            update: {
              name: docName(projectId, databaseId, `appReleases/${releaseId}`),
              fields: {
                id: encVal(release.id),
                packageName: encVal(release.packageName),
                versionName: encVal(release.versionName),
                versionCode: encVal(release.versionCode),
                minSupportedVersionCode: encVal(release.minSupportedVersionCode),
                minSdkVersion: encVal(release.minSdkVersion || 26),
                isMandatory: encVal(release.isMandatory),
                supportedAndroid: encVal(release.supportedAndroid),
                releaseNotes: encVal(release.releaseNotes),
                sha256: encVal(release.sha256),
                fileSizeBytes: encVal(release.fileSizeBytes),
                fileName: encVal(release.fileName),
                signingVerified: encVal(release.signingVerified),
                signingCertSha256: encVal(release.signingCertSha256 || ''),
                status: encVal(release.status),
                downloadCount: encVal(0),
                storageBackend: encVal(stored.backend),
                storageKey: encVal(stored.storageKey),
                uploadedBy: encVal(auth.email),
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ])
        );
        releaseCache.set(releaseId, release);
        await writeAudit(
          projectId,
          databaseId,
          auth,
          'APK_UPLOAD',
          'appReleases',
          releaseId,
          `Uploaded APK v${meta.versionName} (${meta.versionCode}) as ${release.status} to ${stored.backend}:${stored.storageKey}, SHA-256 ${sha256.slice(0, 12)}…`
        );
        res.status(201).json({ ok: true, release, storageInfo: getApkStorageStatus() });
      } catch (err) {
        // NEVER delete an already-stored APK on database failure — preserve it for reconciliation/recovery
        const message = err instanceof Error ? err.message : 'Unable to save release metadata.';
        pendingRecoveryArtifacts.push({
          releaseId,
          versionName: meta.versionName,
          versionCode: meta.versionCode,
          sha256,
          storageBackend: stored.backend,
          storageKey: stored.storageKey,
          error: message,
          at: new Date().toISOString(),
        });
        const httpStatus = err instanceof FirestoreRestError && err.status === 403 ? 403 : 502;
        res.status(httpStatus).json({
          error: `APK binary was preserved safely at ${stored.backend}:${stored.storageKey}, but saving Firestore metadata failed: ${message}. Run Storage Consistency Check in Admin Console to reconcile.`,
          recoveryStorageBackend: stored.backend,
          recoveryStorageKey: stored.storageKey,
          recoveryReleaseId: releaseId,
        });
      }
    }
  );

  app.post(
    '/api/admin/releases/:id/restore-binary',
    requireAdmin,
    express.raw({
      type: ['application/octet-stream', 'application/vnd.android.package-archive'],
      limit: '120mb',
    }),
    async (req, res) => {
      const auth = getCaller(req);
      if (!auth.isSuperAdmin) {
        res.status(403).json({ error: 'Only authorised Super Administrators may restore missing APK binaries.' });
        return;
      }
      const id = String(req.params.id || '').trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
        res.status(400).json({ error: 'Invalid release ID.' });
        return;
      }
      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const archiveCheck = isValidApkArchive(buf);
      if (!archiveCheck.valid) {
        res.status(400).json({
          error: `Invalid APK file: ${archiveCheck.reason || 'Uploaded binary must be a valid Android APK archive.'}`,
        });
        return;
      }

      try {
        const { result: existingDoc } = await runWithPrivilegedFirestoreAuth(
          projectId,
          databaseId,
          auth.token,
          `get appReleases/${id} (restore-binary)`,
          (token) => getFirestoreDocStrict(projectId, databaseId, `appReleases/${id}`, token)
        );
        if (!existingDoc) {
          res.status(404).json({ error: 'Release record not found.' });
          return;
        }
        const release = existingDoc as unknown as AndroidAppRelease;
        const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
        if (release.sha256 && sha256.toLowerCase() !== release.sha256.toLowerCase()) {
          res.status(400).json({
            error: `SHA-256 mismatch: uploaded APK (${sha256.slice(0, 12)}…) does not match release ${id} (${release.sha256.slice(0, 12)}…). Restore blocked to keep release metadata truthful.`,
          });
          return;
        }
        if (release.fileSizeBytes && buf.byteLength !== release.fileSizeBytes) {
          res.status(400).json({
            error: `File size mismatch: uploaded APK (${buf.byteLength} bytes) does not match release ${id} (${release.fileSizeBytes} bytes).`,
          });
          return;
        }

        const stored = await storeApkBinary(release.fileName, buf, sha256, {
          releaseId: id,
          allowOverwrite: false,
        });

        await runWithPrivilegedFirestoreAuth(
          projectId,
          databaseId,
          auth.token,
          `update appReleases/${id} (restore-binary)`,
          (token) =>
            commitWrites(projectId, databaseId, token, [
              {
                update: {
                  name: docName(projectId, databaseId, `appReleases/${id}`),
                  fields: {
                    storageBackend: encVal(stored.backend),
                    storageKey: encVal(stored.storageKey),
                  },
                },
                updateMask: { fieldPaths: ['storageBackend', 'storageKey'] },
                updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
              },
            ])
        );

        const updated: AndroidAppRelease = {
          ...release,
          storageBackend: stored.backend,
          storageKey: stored.storageKey,
          binaryPresent: true,
        };
        releaseCache.set(id, updated);
        await refreshPublicCaches(projectId, databaseId, true);
        await writeAudit(
          projectId,
          databaseId,
          auth,
          'APK_RESTORE_BINARY',
          'appReleases',
          id,
          `Restored verified APK binary for v${release.versionName} (${release.versionCode}) to ${stored.backend}:${stored.storageKey}`
        );
        res.json({ ok: true, release: updated });
      } catch (err) {
        respondFirestoreError(res, err, 'Unable to restore APK binary.');
      }
    }
  );

  const ReleasePolicySchema = z.object({
    minSupportedVersionCode: z.number().int().min(1).max(1000000000),
    isMandatory: z.boolean(),
  });

  app.patch('/api/admin/releases/:id/policy', requireAdmin, async (req, res) => {
    const auth = getCaller(req);
    if (!auth.isSuperAdmin) {
      res.status(403).json({
        error: 'Only authorised Super Administrators may modify release version policy or mandatory update flags.',
      });
      return;
    }
    const id = String(req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
      res.status(400).json({ error: 'Invalid release ID.' });
      return;
    }
    const parsed = ReleasePolicySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide valid minSupportedVersionCode (>= 1) and isMandatory boolean.' });
      return;
    }

    try {
      const { result: existingDoc } = await runWithPrivilegedFirestoreAuth(
        projectId,
        databaseId,
        auth.token,
        `get appReleases/${id} (policy)`,
        (token) => getFirestoreDocStrict(projectId, databaseId, `appReleases/${id}`, token)
      );
      if (!existingDoc) {
        res.status(404).json({ error: 'Release record not found.' });
        return;
      }
      const release = existingDoc as unknown as AndroidAppRelease;
      if (parsed.data.minSupportedVersionCode > release.versionCode) {
        res.status(400).json({
          error: `minSupportedVersionCode cannot exceed this release's versionCode (${release.versionCode}).`,
        });
        return;
      }

      await runWithPrivilegedFirestoreAuth(
        projectId,
        databaseId,
        auth.token,
        `update appReleases/${id} (policy)`,
        (token) =>
          commitWrites(projectId, databaseId, token, [
            {
              update: {
                name: docName(projectId, databaseId, `appReleases/${id}`),
                fields: {
                  minSupportedVersionCode: encVal(parsed.data.minSupportedVersionCode),
                  isMandatory: encVal(parsed.data.isMandatory),
                },
              },
              updateMask: { fieldPaths: ['minSupportedVersionCode', 'isMandatory'] },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ])
      );

      const updated: AndroidAppRelease = {
        ...release,
        minSupportedVersionCode: parsed.data.minSupportedVersionCode,
        isMandatory: parsed.data.isMandatory,
      };
      releaseCache.set(id, updated);
      await refreshPublicCaches(projectId, databaseId, true);
      await writeAudit(
        projectId,
        databaseId,
        auth,
        'APK_POLICY_UPDATE',
        'appReleases',
        id,
        `Updated v${release.versionName} (${release.versionCode}) policy: minSupportedVersionCode=${parsed.data.minSupportedVersionCode}, isMandatory=${parsed.data.isMandatory}`
      );
      res.json({ ok: true, release: updated });
    } catch (err) {
      respondFirestoreError(res, err, 'Unable to update release policy.');
    }
  });

  app.post('/api/admin/releases/:id/:action', requireAdmin, async (req, res) => {
    const auth = getCaller(req);
    if (!auth.isSuperAdmin) {
      res.status(403).json({
        error: 'Only authorised Super Administrators may submit, approve, reject, publish, withdraw, or roll back releases.',
      });
      return;
    }
    const id = String(req.params.id || '').trim();
    const action = String(req.params.action || '').trim();
    if (
      !/^[a-zA-Z0-9_-]{1,128}$/.test(id) ||
      !['submit', 'approve', 'reject', 'publish', 'withdraw', 'rollback'].includes(action)
    ) {
      res.status(400).json({ error: 'Invalid release ID or action.' });
      return;
    }

    let existingDoc: Record<string, unknown> | null;
    try {
      const fetched = await runWithPrivilegedFirestoreAuth(
        projectId,
        databaseId,
        auth.token,
        `get appReleases/${id} (${action})`,
        (token) => getFirestoreDocStrict(projectId, databaseId, `appReleases/${id}`, token)
      );
      existingDoc = fetched.result;
    } catch (err) {
      respondFirestoreError(res, err, 'Unable to read release record.');
      return;
    }
    if (!existingDoc) {
      res.status(404).json({ error: 'Release record not found.' });
      return;
    }
    const release = existingDoc as unknown as AndroidAppRelease;
    const nowIso = new Date().toISOString();
    let nextStatus: AndroidAppRelease['status'] = release.status;
    const patchFields: Record<string, FirestoreValue> = {};
    const maskPaths = ['status'];
    let verifiedStorageBackend = release.storageBackend;
    let verifiedStorageKey = release.storageKey;

    if (action === 'submit') {
      if (release.status !== 'draft' && release.status !== 'rejected') {
        res.status(400).json({ error: 'Only draft or rejected releases can be submitted for approval.' });
        return;
      }
      nextStatus = 'pending_approval';
      patchFields.status = encVal('pending_approval');
    } else if (action === 'approve') {
      if (release.status !== 'draft' && release.status !== 'pending_approval' && release.status !== 'rejected') {
        res.status(400).json({ error: 'Only draft, pending, or rejected releases can be approved.' });
        return;
      }
      nextStatus = 'approved';
      patchFields.status = encVal('approved');
      patchFields.approvedBy = encVal(auth.email);
      maskPaths.push('approvedBy');
    } else if (action === 'reject') {
      if (release.status !== 'draft' && release.status !== 'pending_approval' && release.status !== 'approved') {
        res.status(400).json({ error: 'Only draft, pending, or approved (unpublished) releases can be rejected.' });
        return;
      }
      nextStatus = 'rejected';
      patchFields.status = encVal('rejected');
      patchFields.rejectedBy = encVal(auth.email);
      maskPaths.push('rejectedBy');
    } else if (action === 'publish') {
      if (release.status !== 'approved' && release.status !== 'withdrawn' && release.status !== 'rolled_back') {
        res.status(400).json({ error: 'Approve the release before publishing.' });
        return;
      }
      try {
        const verified = await verifyStoredApkSha256(release.fileName, release.storageBackend, release.storageKey);
        if (!verified) {
          res.status(400).json({
            error: 'APK binary missing from durable storage. Use Restore Missing Binary before publishing.',
          });
          return;
        }
        if (release.fileSizeBytes && verified.sizeBytes !== release.fileSizeBytes) {
          res.status(400).json({
            error: 'Stored APK file size does not match uploaded release metadata. Restore the original binary before publishing.',
          });
          return;
        }
        if (release.sha256 && verified.sha256.toLowerCase() !== release.sha256.toLowerCase()) {
          res.status(400).json({
            error: 'Stored APK SHA-256 checksum mismatch detected. Publishing blocked for security.',
          });
          return;
        }
        verifiedStorageBackend = verified.backend;
        verifiedStorageKey = verified.storageKey;
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to verify stored APK integrity.' });
        return;
      }
      nextStatus = 'published';
      patchFields.status = encVal('published');
      patchFields.publishedBy = encVal(auth.email);
      patchFields.publishedAt = encVal(nowIso);
      patchFields.storageBackend = encVal(verifiedStorageBackend || 'disk');
      patchFields.storageKey = encVal(verifiedStorageKey || release.fileName);
      maskPaths.push('publishedBy', 'publishedAt', 'storageBackend', 'storageKey');
    } else if (action === 'withdraw') {
      if (
        release.status !== 'published' &&
        release.status !== 'approved' &&
        release.status !== 'pending_approval' &&
        release.status !== 'draft'
      ) {
        res.status(400).json({ error: 'This release is already withdrawn or archived.' });
        return;
      }
      nextStatus = 'withdrawn';
      patchFields.status = encVal('withdrawn');
      patchFields.withdrawnBy = encVal(auth.email);
      patchFields.withdrawnAt = encVal(nowIso);
      maskPaths.push('withdrawnBy', 'withdrawnAt');
    } else if (action === 'rollback') {
      nextStatus = 'rolled_back';
      patchFields.status = encVal('rolled_back');
    }

    const writes: Array<Record<string, unknown>> = [
      {
        update: {
          name: docName(projectId, databaseId, `appReleases/${id}`),
          fields: patchFields,
        },
        updateMask: { fieldPaths: maskPaths },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      },
    ];

    const archivedIds: string[] = [];
    if (action === 'publish') {
      // Transition previous published releases to 'archived' (never delete their metadata or APK binaries)
      let currentlyPublished: { ok: boolean; status: number; items: Record<string, unknown>[]; error?: string };
      try {
        const queried = await runWithPrivilegedFirestoreAuth(
          projectId,
          databaseId,
          auth.token,
          'query published appReleases (publish)',
          async (token) => {
            const qr = await runEqualityQueryChecked(
              projectId,
              databaseId,
              'appReleases',
              'status',
              { stringValue: 'published' },
              token
            );
            if (!qr.ok && qr.status === 403) {
              throw new FirestoreRestError(403, qr.error || 'Firestore query forbidden (403).');
            }
            return qr;
          }
        );
        currentlyPublished = queried.result;
      } catch (err) {
        respondFirestoreError(res, err, 'Unable to verify previously published releases before publishing.');
        return;
      }
      const otherIds = new Set<string>();
      for (const row of currentlyPublished.items) {
        const otherId = String(row.id || '');
        if (otherId && otherId !== id) otherIds.add(otherId);
      }
      for (const other of releaseCache.values()) {
        if (other.id !== id && other.status === 'published') otherIds.add(other.id);
      }
      for (const otherId of otherIds) {
        archivedIds.push(otherId);
        writes.push({
          update: {
            name: docName(projectId, databaseId, `appReleases/${otherId}`),
            fields: { status: encVal('archived') },
          },
          updateMask: { fieldPaths: ['status'] },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        });
      }
    }

    try {
      await runWithPrivilegedFirestoreAuth(
        projectId,
        databaseId,
        auth.token,
        `update appReleases/${id} (${action})`,
        (token) => commitWrites(projectId, databaseId, token, writes)
      );
      for (const otherId of archivedIds) {
        const cached = releaseCache.get(otherId);
        if (cached) releaseCache.set(otherId, { ...cached, status: 'archived' });
      }
      const updated: AndroidAppRelease = {
        ...release,
        status: nextStatus,
        ...(verifiedStorageBackend ? { storageBackend: verifiedStorageBackend } : {}),
        ...(verifiedStorageKey ? { storageKey: verifiedStorageKey } : {}),
        ...(action === 'approve' ? { approvedBy: auth.email } : {}),
        ...(action === 'reject' ? { rejectedBy: auth.email } : {}),
        ...(action === 'withdraw' ? { withdrawnBy: auth.email, withdrawnAt: nowIso } : {}),
        ...(action === 'publish' ? { publishedBy: auth.email, publishedAt: nowIso, binaryPresent: true } : {}),
      };
      releaseCache.set(id, updated);
      await refreshPublicCaches(projectId, databaseId, true);
      await writeAudit(
        projectId,
        databaseId,
        auth,
        `APK_${action.toUpperCase()}`,
        'appReleases',
        id,
        `${action} APK v${release.versionName} (${release.versionCode})${archivedIds.length ? `; preserved & archived ${archivedIds.length} previous release(s)` : ''}`
      );
      res.json({ ok: true, release: updated, archivedPrevious: archivedIds });
    } catch (err) {
      respondFirestoreError(res, err, 'Unable to update release.');
    }
  });

  // =========================================================================
  // 4. Website-Managed Announcements & Banners (Public Read + Admin CRUD)
  // =========================================================================
  app.get('/api/content/announcements', async (_req, res) => {
    await refreshPublicCaches(projectId, databaseId);
    const nowIso = new Date().toISOString();
    const active = cachedAnnouncements.filter(
      (a) => a.active && (!a.expiresAt || a.expiresAt >= nowIso.slice(0, 10))
    );
    res.json({ items: active, total: active.length });
  });

  app.get('/api/admin/announcements', requireAdmin, async (req, res) => {
    const auth = getCaller(req);
    const items = await listPublicCollection(projectId, databaseId, 'announcements', auth.token);
    res.json({ items });
  });

  app.post('/api/admin/announcements', requireAdmin, async (req, res) => {
    const auth = getCaller(req);
    const parsed = AnnouncementInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid announcement.' });
      return;
    }
    const data = parsed.data;
    if (data.ctaUrl && !isSafePublicUrl(data.ctaUrl) && !data.ctaUrl.startsWith('/')) {
      res.status(400).json({ error: 'CTA URL must be a valid relative path or public http/https URL.' });
      return;
    }
    const id = `ann-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    try {
      await commitWrites(projectId, databaseId, auth.token, [
        {
          update: {
            name: docName(projectId, databaseId, `announcements/${id}`),
            fields: {
              id: encVal(id),
              title: encVal(data.title),
              message: encVal(data.message),
              type: encVal(data.type),
              ctaLabel: encVal(data.ctaLabel || ''),
              ctaUrl: encVal(data.ctaUrl || ''),
              priority: encVal(data.priority),
              active: encVal(data.active),
              showOnHome: encVal(data.showOnHome),
              showInApp: encVal(data.showInApp),
              expiresAt: encVal(data.expiresAt || ''),
              createdBy: encVal(auth.email),
            },
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
      ]);
      await refreshPublicCaches(projectId, databaseId, true);
      await writeAudit(projectId, databaseId, auth, 'CREATE_ANNOUNCEMENT', 'announcements', id, `Published announcement: ${data.title}`);
      res.status(201).json({ ok: true, id });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to save announcement.' });
    }
  });

  app.delete('/api/admin/announcements/:id', requireAdmin, async (req, res) => {
    const auth = getCaller(req);
    const id = String(req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
      res.status(400).json({ error: 'Invalid announcement ID.' });
      return;
    }
    try {
      await commitWrites(projectId, databaseId, auth.token, [
        { delete: docName(projectId, databaseId, `announcements/${id}`) },
      ]);
      await refreshPublicCaches(projectId, databaseId, true);
      await writeAudit(projectId, databaseId, auth, 'DELETE_ANNOUNCEMENT', 'announcements', id, `Removed announcement ${id}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to delete announcement.' });
    }
  });

  // =========================================================================
  // 5. Push Notification Device Registration & Admin Campaign Staging
  // =========================================================================
  app.post('/api/notifications/register-device', async (req, res) => {
    if (!checkRateLimit(`dev-reg:${req.ip || 'unknown'}`, 30, 60_000)) {
      res.status(429).json({ error: 'Too many device registration requests.' });
      return;
    }
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }
    const verified = await verifyUserToken(token);
    if (!verified || !verified.emailVerified) {
      res.status(401).json({ error: 'Verified authentication token required.' });
      return;
    }
    const parsed = DeviceRegSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid device registration payload.' });
      return;
    }
    const d = parsed.data;
    try {
      await commitWrites(projectId, databaseId, token, [
        {
          update: {
            name: docName(projectId, databaseId, `users/${verified.uid}/devices/${d.deviceId}`),
            fields: {
              deviceId: encVal(d.deviceId),
              userId: encVal(verified.uid),
              platform: encVal(d.platform),
              fcmToken: encVal(d.fcmToken || ''),
              appVersion: encVal(d.appVersion || ''),
              topics: encVal(d.topics || []),
              enabled: encVal(d.enabled),
            },
          },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ]);
      res.json({ ok: true, deviceId: d.deviceId });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to register device.' });
    }
  });

  app.post('/api/notifications/unregister-device', async (req, res) => {
    if (!checkRateLimit(`dev-unreg:${req.ip || 'unknown'}`, 30, 60_000)) {
      res.status(429).json({ error: 'Too many requests.' });
      return;
    }
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }
    const verified = await verifyUserToken(token);
    if (!verified || !verified.emailVerified) {
      res.status(401).json({ error: 'Verified authentication token required.' });
      return;
    }
    const deviceId = String(req.body?.deviceId || '').trim();
    if (!/^[a-zA-Z0-9_-]{4,128}$/.test(deviceId)) {
      res.status(400).json({ error: 'Invalid deviceId.' });
      return;
    }
    try {
      await commitWrites(projectId, databaseId, token, [
        {
          update: {
            name: docName(projectId, databaseId, `users/${verified.uid}/devices/${deviceId}`),
            fields: {
              deviceId: encVal(deviceId),
              userId: encVal(verified.uid),
              fcmToken: encVal(''),
              enabled: encVal(false),
            },
          },
          updateMask: { fieldPaths: ['deviceId', 'userId', 'fcmToken', 'enabled'] },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ]);
      res.json({ ok: true, deviceId });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to unregister device.' });
    }
  });

  app.get('/api/admin/notifications/campaigns', requireAdmin, async (req, res) => {
    const auth = getCaller(req);
    const items = await listPublicCollection(projectId, databaseId, 'notificationCampaigns', auth.token);
    const fcmStatus = getFcmStatus();
    res.json({
      items,
      fcmConfigured: fcmStatus.enabled && fcmStatus.configured,
      fcmStatus,
    });
  });

  app.post('/api/admin/notifications/campaign', requireAdmin, async (req, res) => {
    const auth = getCaller(req);
    const parsed = CampaignInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid campaign payload.' });
      return;
    }
    const d = parsed.data;
    const fcmStatus = getFcmStatus();
    const fcmConfigured = fcmStatus.enabled && fcmStatus.configured;
    const id = `cmp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

    let dispatchResult: Awaited<ReturnType<typeof dispatchFcmTopicMessage>> | null = null;
    if (fcmConfigured) {
      dispatchResult = await dispatchFcmTopicMessage({
        title: d.title,
        body: d.body,
        category: d.category,
        deepLink: d.deepLink,
        targetTopic: d.targetTopic,
        dedupeKey: id,
      });
    }

    const finalStatus: NotificationCampaign['status'] = dispatchResult?.sent
      ? 'sent'
      : dispatchResult && !dispatchResult.sent
      ? 'failed'
      : 'staged';

    const campaign: NotificationCampaign = {
      id,
      title: d.title,
      body: d.body,
      category: d.category,
      deepLink: d.deepLink,
      targetTopic: d.targetTopic,
      status: finalStatus,
      fcmConfigured,
      createdBy: auth.email,
    };

    try {
      await commitWrites(projectId, databaseId, auth.token, [
        {
          update: {
            name: docName(projectId, databaseId, `notificationCampaigns/${id}`),
            fields: {
              id: encVal(campaign.id),
              title: encVal(campaign.title),
              body: encVal(campaign.body),
              category: encVal(campaign.category),
              deepLink: encVal(campaign.deepLink),
              targetTopic: encVal(campaign.targetTopic),
              status: encVal(finalStatus),
              fcmConfigured: encVal(fcmConfigured),
              createdBy: encVal(auth.email),
            },
          },
          currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ]);
      await writeAudit(
        projectId,
        databaseId,
        auth,
        dispatchResult?.sent ? 'SEND_NOTIFICATION_CAMPAIGN' : 'STAGE_NOTIFICATION_CAMPAIGN',
        'notificationCampaigns',
        id,
        `${dispatchResult?.sent ? 'Sent via FCM HTTP v1' : 'Staged'} notification "${d.title}" for topic ${d.targetTopic}`
      );
      res.status(201).json({
        ok: true,
        campaign,
        dispatch: dispatchResult,
        fcmStatus,
        note: dispatchResult?.sent
          ? `Delivered to FCM HTTP v1 topic "${d.targetTopic}" (attempts: ${dispatchResult.attempts}).`
          : dispatchResult?.error
          ? `Campaign saved, FCM HTTP v1 dispatch failed: ${dispatchResult.error}`
          : `Campaign saved in audit queue. Configure ${fcmStatus.missingVars.join(', ') || 'FCM HTTP v1 credentials'} on the server to enable live push delivery.`,
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to save campaign.' });
    }
  });
}
