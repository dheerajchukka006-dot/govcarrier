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
  deleteApkBinary,
  getApkStorageStatus,
  getServiceAccountAccessToken,
  hasServiceAccountCreds,
  headApkBinary,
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

class FirestoreRestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'FirestoreRestError';
    this.status = status;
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
  isMandatory: z.enum(['true', 'false']).optional().default('false').transform((v) => v === 'true'),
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
            versionName: latest.versionName,
            versionCode: latest.versionCode,
            minSupportedVersionCode: latest.minSupportedVersionCode,
            isMandatory: Boolean(latest.isMandatory),
            downloadUrl: `/api/app/download/latest`,
            sha256: latest.sha256,
            fileSizeBytes: latest.fileSizeBytes,
            supportedAndroid: latest.supportedAndroid || 'Android 8.0+ (API 26+)',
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
        downloadUrl: '/api/app/download/latest',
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

  const resolveDownloadableApk = async (): Promise<
    | { ok: true; latest: AndroidAppRelease; fileSize: number; downloadFilename: string; backend: string; storageKey: string }
    | { ok: false; status: number; error: string }
  > => {
    await refreshPublicCaches(projectId, databaseId);
    const latest = getLatestPublishedRelease();
    if (!latest) {
      return { ok: false, status: 404, error: 'No approved Android APK release is published yet.' };
    }
    const head = await headApkBinary(latest.fileName, latest.storageBackend, latest.storageKey);
    if (!head.exists || !head.backend || !head.storageKey || head.sizeBytes <= 0) {
      return {
        ok: false,
        status: 404,
        error: 'Release metadata exists, but the APK binary is missing from durable storage. Re-upload required.',
      };
    }
    const cleanVer = latest.versionName.replace(/[^0-9A-Za-z._-]/g, '') || String(latest.versionCode);
    return {
      ok: true,
      latest,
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

  app.get('/api/app/download/latest', async (req, res) => {
    const resolved = await resolveDownloadableApk();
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
  });

  // =========================================================================
  // 3. Super Admin APK Release Management
  // =========================================================================
  const respondFirestoreError = (res: express.Response, err: unknown, fallback: string): void => {
    if (err instanceof FirestoreRestError) {
      const httpStatus = err.status === 403 ? 403 : err.status === 404 ? 404 : 502;
      res.status(httpStatus).json({ error: err.message });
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
      downloadCountPersistence: hasServiceAccountCreds() ? 'firestore' : 'memory_only',
      firestoreAuthMode: hasServiceAccountCreds() ? 'service_account' : 'verified_user_token',
    });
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
      const fsAuth = await resolvePrivilegedFirestoreToken(auth.token);
      const fsReleases = await listCollectionStrict(projectId, databaseId, 'appReleases', fsAuth.token);
      const storageInfo = getApkStorageStatus();

      // Reconcile cache strictly with authoritative Firestore records
      const seenIds = new Set<string>();
      const rawItems: AndroidAppRelease[] = [];
      for (const r of fsReleases) {
        const rel = r as unknown as AndroidAppRelease;
        if (!rel.id) continue;
        seenIds.add(rel.id);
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

      // Verify actual binary existence for each release honestly
      const items = await Promise.all(
        rawItems.map(async (rel) => {
          const head = await headApkBinary(rel.fileName, rel.storageBackend, rel.storageKey);
          return {
            ...rel,
            binaryPresent: head.exists,
            storageBackend: head.backend || rel.storageBackend || storageInfo.backend,
          };
        })
      );

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        items,
        websiteVersion: WEBSITE_VERSION,
        storageConfigured: storageInfo.durable || storageInfo.backend === 'disk',
        storageInfo,
        firestoreAuthMode: fsAuth.mode,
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
      const releaseId = `rel-v${meta.versionCode}-${Date.now()}`;
      const fileName = `GovCareer-${meta.versionCode}-${sha256.slice(0, 8)}.apk`;

      let stored: Awaited<ReturnType<typeof storeApkBinary>>;
      try {
        stored = await storeApkBinary(fileName, buf, sha256);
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
        isMandatory: meta.isMandatory,
        supportedAndroid: meta.supportedAndroid,
        releaseNotes: meta.releaseNotes,
        sha256,
        fileSizeBytes: buf.byteLength,
        fileName,
        signingVerified: Boolean(meta.signingCertSha256.trim()),
        signingCertSha256: meta.signingCertSha256.trim(),
        status: 'pending_approval',
        downloadCount: 0,
        storageBackend: stored.backend,
        storageKey: stored.storageKey,
        binaryPresent: true,
        uploadedBy: auth.email,
      };

      try {
        const fsAuth = await resolvePrivilegedFirestoreToken(auth.token);
        await commitWrites(projectId, databaseId, fsAuth.token, [
          {
            update: {
              name: docName(projectId, databaseId, `appReleases/${releaseId}`),
              fields: {
                id: encVal(release.id),
                packageName: encVal(release.packageName),
                versionName: encVal(release.versionName),
                versionCode: encVal(release.versionCode),
                minSupportedVersionCode: encVal(release.minSupportedVersionCode),
                isMandatory: encVal(release.isMandatory),
                supportedAndroid: encVal(release.supportedAndroid),
                releaseNotes: encVal(release.releaseNotes),
                sha256: encVal(release.sha256),
                fileSizeBytes: encVal(release.fileSizeBytes),
                fileName: encVal(release.fileName),
                signingVerified: encVal(release.signingVerified),
                signingCertSha256: encVal(release.signingCertSha256 || ''),
                status: encVal('pending_approval'),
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
        ]);
        releaseCache.set(releaseId, release);
        await writeAudit(
          projectId,
          databaseId,
          auth,
          'APK_UPLOAD',
          'appReleases',
          releaseId,
          `Uploaded APK v${meta.versionName} (${meta.versionCode}) to ${stored.backend}, SHA-256 ${sha256.slice(0, 12)}…`
        );
        res.status(201).json({ ok: true, release, storageInfo: getApkStorageStatus() });
      } catch (err) {
        await deleteApkBinary(stored.backend, stored.storageKey);
        respondFirestoreError(res, err, 'Unable to save release metadata.');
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
      const fsAuth = await resolvePrivilegedFirestoreToken(auth.token);
      const existingDoc = await getFirestoreDocStrict(projectId, databaseId, `appReleases/${id}`, fsAuth.token);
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

      await commitWrites(projectId, databaseId, fsAuth.token, [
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
      ]);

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
        error: 'Only authorised Super Administrators may approve, reject, publish, or roll back releases.',
      });
      return;
    }
    const id = String(req.params.id || '').trim();
    const action = String(req.params.action || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id) || !['approve', 'reject', 'publish', 'rollback'].includes(action)) {
      res.status(400).json({ error: 'Invalid release ID or action.' });
      return;
    }

    let fsAuth: { token: string; mode: 'service_account' | 'verified_user_token' };
    let existingDoc: Record<string, unknown> | null;
    try {
      fsAuth = await resolvePrivilegedFirestoreToken(auth.token);
      existingDoc = await getFirestoreDocStrict(projectId, databaseId, `appReleases/${id}`, fsAuth.token);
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

    if (action === 'approve') {
      if (release.status !== 'pending_approval' && release.status !== 'rejected') {
        res.status(400).json({ error: 'Only pending or rejected releases can be approved.' });
        return;
      }
      nextStatus = 'approved';
      patchFields.status = encVal('approved');
      patchFields.approvedBy = encVal(auth.email);
      maskPaths.push('approvedBy');
    } else if (action === 'reject') {
      if (release.status !== 'pending_approval' && release.status !== 'approved') {
        res.status(400).json({ error: 'Only pending or approved (unpublished) releases can be rejected.' });
        return;
      }
      nextStatus = 'rejected';
      patchFields.status = encVal('rejected');
      patchFields.rejectedBy = encVal(auth.email);
      maskPaths.push('rejectedBy');
    } else if (action === 'publish') {
      if (release.status !== 'approved' && release.status !== 'rolled_back') {
        res.status(400).json({ error: 'Approve the release before publishing.' });
        return;
      }
      try {
        const verified = await verifyStoredApkSha256(release.fileName, release.storageBackend, release.storageKey);
        if (!verified) {
          res.status(400).json({
            error: 'APK binary missing from durable storage. Re-upload the signed APK before publishing.',
          });
          return;
        }
        if (release.fileSizeBytes && verified.sizeBytes !== release.fileSizeBytes) {
          res.status(400).json({
            error: 'Stored APK file size does not match uploaded release metadata. Re-upload before publishing.',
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
      // Query authoritative Firestore for ALL currently published releases so duplicates are archived
      // even after server restarts (never rely solely on volatile in-memory cache).
      const currentlyPublished = await runEqualityQueryChecked(
        projectId,
        databaseId,
        'appReleases',
        'status',
        { stringValue: 'published' },
        fsAuth.token
      );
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
      await commitWrites(projectId, databaseId, fsAuth.token, writes);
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
        `${action} APK v${release.versionName} (${release.versionCode})${archivedIds.length ? `; archived ${archivedIds.length} previous release(s)` : ''}`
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
