import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type ApkStorageBackend = 's3' | 'gcs' | 'disk';

export interface ApkStorageStatus {
  backend: ApkStorageBackend;
  durable: boolean;
  isEphemeralDisk: boolean;
  locationLabel: string;
  warning: string | null;
}

export interface StoredApkMeta {
  backend: ApkStorageBackend;
  storageKey: string;
  fileSizeBytes: number;
}

export interface ApkByteRange {
  start: number;
  end: number;
}

export interface ApkReadResult {
  stream: NodeJS.ReadableStream;
  totalSizeBytes: number;
  contentLength: number;
  range: ApkByteRange | null;
}

interface S3Config {
  bucket: string;
  region: string;
  endpoint: string; // origin + optional base path (no trailing slash)
  accessKeyId: string;
  secretAccessKey: string;
  prefix: string;
  usePathStyle: boolean;
}

interface GcsConfig {
  bucket: string;
  clientEmail: string;
  privateKey: string;
  prefix: string;
}

const DEFAULT_DISK_DIR = path.resolve(__dirname, '..', 'data', 'apks');
const APK_CONTENT_TYPE = 'application/vnd.android.package-archive';

function normalizePrefix(raw: string | undefined): string {
  return (raw || 'govcareer-apks')
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/[^a-zA-Z0-9._/-]/g, '');
}

function sanitizeFileName(fileName: string): string | null {
  const safeBase = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeBase || !safeBase.toLowerCase().endsWith('.apk')) return null;
  return safeBase;
}

function sanitizeObjectKey(key: string): string | null {
  const cleaned = key.trim().replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('..') || !cleaned.toLowerCase().endsWith('.apk')) return null;
  if (!/^[a-zA-Z0-9._/-]+$/.test(cleaned)) return null;
  return cleaned;
}

function getS3Config(): S3Config | null {
  const bucket = (process.env.APK_STORAGE_BUCKET || '').trim();
  const accessKeyId = (process.env.APK_STORAGE_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.APK_STORAGE_SECRET_ACCESS_KEY || '').trim();
  if (!bucket || !accessKeyId || !secretAccessKey) return null;

  const region = (process.env.APK_STORAGE_REGION || 'auto').trim() || 'auto';
  const rawEndpoint = (process.env.APK_STORAGE_ENDPOINT || '').trim().replace(/\/+$/, '');
  const endpoint = rawEndpoint || `https://s3.${region === 'auto' ? 'us-east-1' : region}.amazonaws.com`;
  const prefix = normalizePrefix(process.env.APK_STORAGE_PREFIX);
  const usePathStyle = process.env.APK_STORAGE_FORCE_PATH_STYLE !== 'false';

  return { bucket, region, endpoint, accessKeyId, secretAccessKey, prefix, usePathStyle };
}

function getGcsConfig(): GcsConfig | null {
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const rawKey = process.env.FIREBASE_PRIVATE_KEY || '';
  const privateKey = rawKey.replace(/\\n/g, '\n').trim();
  const bucket = (process.env.APK_GCS_BUCKET || '').trim();
  if (!bucket || !clientEmail || !privateKey || !privateKey.includes('BEGIN PRIVATE KEY')) {
    return null;
  }
  const prefix = normalizePrefix(process.env.APK_STORAGE_PREFIX);
  return { bucket, clientEmail, privateKey, prefix };
}

function getDiskDir(): string {
  const configured = (process.env.APK_STORAGE_DIR || '').trim();
  return configured ? path.resolve(configured) : DEFAULT_DISK_DIR;
}

function ensureDiskDir(): string {
  const dir = getDiskDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function resolveDiskPath(storageKey: string): string | null {
  const safeKey = sanitizeObjectKey(storageKey);
  if (!safeKey) return null;
  const dir = getDiskDir();
  const resolved = path.resolve(dir, safeKey);
  if (!resolved.startsWith(dir + path.sep)) return null;
  return resolved;
}

export function getApkStorageStatus(): ApkStorageStatus {
  const s3 = getS3Config();
  if (s3) {
    return {
      backend: 's3',
      durable: true,
      isEphemeralDisk: false,
      locationLabel: `S3-compatible object storage (${s3.bucket})`,
      warning: null,
    };
  }
  const gcs = getGcsConfig();
  if (gcs) {
    return {
      backend: 'gcs',
      durable: true,
      isEphemeralDisk: false,
      locationLabel: `Google Cloud Storage (${gcs.bucket})`,
      warning: null,
    };
  }
  const customDisk = Boolean((process.env.APK_STORAGE_DIR || '').trim());
  const onRender = Boolean(process.env.RENDER || process.env.RENDER_SERVICE_ID);
  const isEphemeralDisk = !customDisk && onRender;
  return {
    backend: 'disk',
    durable: customDisk,
    isEphemeralDisk,
    locationLabel: customDisk
      ? `Persistent disk (${path.basename(getDiskDir())})`
      : 'Local server filesystem (ephemeral on Render)',
    warning: customDisk
      ? null
      : 'Configure S3/R2 object storage (APK_STORAGE_BUCKET, APK_STORAGE_ENDPOINT, APK_STORAGE_ACCESS_KEY_ID, APK_STORAGE_SECRET_ACCESS_KEY), GCS (APK_GCS_BUCKET + service account), or a mounted persistent disk (APK_STORAGE_DIR) so APK binaries survive restarts and redeploys.',
  };
}

export function getActiveStorageBackend(): ApkStorageBackend {
  return getApkStorageStatus().backend;
}

// =========================================================================
// AWS SigV4 Helper (pure Node crypto — zero external SDK dependencies)
// =========================================================================
function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function encodeRfc3986(segment: string): string {
  return encodeURIComponent(segment).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function buildS3Request(
  cfg: S3Config,
  method: 'PUT' | 'GET' | 'HEAD' | 'DELETE',
  objectKey: string,
  opts?: {
    payloadHash?: string;
    contentType?: string;
    contentLength?: number;
    range?: string;
  }
): { url: string; headers: Record<string, string> } {
  const endpointUrl = new URL(cfg.endpoint);
  const keySegments = objectKey.split('/').filter(Boolean).map(encodeRfc3986).join('/');
  const basePath = endpointUrl.pathname.replace(/\/+$/, '');

  let host: string;
  let canonicalUri: string;
  let fullUrl: string;

  if (cfg.usePathStyle) {
    host = endpointUrl.host;
    canonicalUri = `${basePath}/${encodeRfc3986(cfg.bucket)}/${keySegments}`.replace(/\/+/g, '/');
    fullUrl = `${endpointUrl.protocol}//${host}${canonicalUri}`;
  } else {
    host = `${cfg.bucket}.${endpointUrl.host}`;
    canonicalUri = `${basePath}/${keySegments}`.replace(/\/+/g, '/');
    fullUrl = `${endpointUrl.protocol}//${host}${canonicalUri}`;
  }

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = opts?.payloadHash || sha256Hex('');

  const headersToSign: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (opts?.contentType) headersToSign['content-type'] = opts.contentType;
  if (typeof opts?.contentLength === 'number') {
    headersToSign['content-length'] = String(opts.contentLength);
  }
  if (opts?.range) headersToSign.range = opts.range;

  const sortedHeaderKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${headersToSign[k].trim()}\n`).join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, cfg.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const outHeaders: Record<string, string> = {
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    Authorization: authorization,
  };
  if (opts?.contentType) outHeaders['Content-Type'] = opts.contentType;
  if (typeof opts?.contentLength === 'number') outHeaders['Content-Length'] = String(opts.contentLength);
  if (opts?.range) outHeaders.Range = opts.range;

  return { url: fullUrl, headers: outHeaders };
}

// =========================================================================
// Google Cloud Service Account OAuth2 Token Helper (GCS + optional Firestore)
// =========================================================================
const tokenCache = new Map<string, { token: string; expiresAtMs: number }>();

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function hasServiceAccountCreds(): boolean {
  const email = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const key = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  return Boolean(email && key.includes('BEGIN PRIVATE KEY'));
}

export async function getServiceAccountAccessToken(scope: string): Promise<string | null> {
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  if (!clientEmail || !privateKey.includes('BEGIN PRIVATE KEY')) return null;

  const cached = tokenCache.get(scope);
  if (cached && Date.now() < cached.expiresAtMs - 60_000) {
    return cached.token;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: clientEmail,
      scope,
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const sig = base64Url(signer.sign(privateKey));
  const assertion = `${unsigned}.${sig}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Service account token request failed (${res.status}): ${txt.slice(0, 160)}`);
  }
  const data = (await res.json()) as { access_token: string; expires_in?: number };
  tokenCache.set(scope, {
    token: data.access_token,
    expiresAtMs: Date.now() + (data.expires_in || 3600) * 1000,
  });
  return data.access_token;
}

// =========================================================================
// Unified Put / Head / Read / Sha256 / Delete Operations
// =========================================================================
export function buildStorageKey(fileName: string, backend: ApkStorageBackend, releaseId?: string): string | null {
  const safeBase = sanitizeFileName(fileName);
  if (!safeBase) return null;
  const safeReleaseId = releaseId ? releaseId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) : '';
  const relativePath = safeReleaseId ? `releases/${safeReleaseId}/${safeBase}` : safeBase;
  if (backend === 's3') {
    const s3 = getS3Config();
    return s3?.prefix ? `${s3.prefix}/${relativePath}` : relativePath;
  }
  if (backend === 'gcs') {
    const gcs = getGcsConfig();
    return gcs?.prefix ? `${gcs.prefix}/${relativePath}` : relativePath;
  }
  return relativePath;
}

export async function storeApkBinary(
  fileName: string,
  buf: Buffer,
  sha256HexDigest: string,
  opts?: { releaseId?: string; allowOverwrite?: boolean }
): Promise<StoredApkMeta> {
  const backend = getActiveStorageBackend();
  const storageKey = buildStorageKey(fileName, backend, opts?.releaseId);
  if (!storageKey) {
    throw new Error('Invalid APK filename.');
  }
  const allowOverwrite = Boolean(opts?.allowOverwrite);

  if (backend === 's3') {
    const cfg = getS3Config();
    if (!cfg) throw new Error('S3 APK storage is not configured.');
    if (!allowOverwrite) {
      const headReq = buildS3Request(cfg, 'HEAD', storageKey);
      const headRes = await fetch(headReq.url, { method: 'HEAD', headers: headReq.headers }).catch(() => null);
      if (headRes?.ok) {
        const existingSize = Number(headRes.headers.get('content-length') || 0);
        throw new Error(
          `Immutable storage key already exists (${storageKey}, ${existingSize} bytes). Upload aborted to prevent overwriting an existing APK.`
        );
      }
    }
    const req = buildS3Request(cfg, 'PUT', storageKey, {
      payloadHash: sha256HexDigest,
      contentType: APK_CONTENT_TYPE,
      contentLength: buf.byteLength,
    });
    const res = await fetch(req.url, {
      method: 'PUT',
      headers: req.headers,
      body: new Uint8Array(buf),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`S3 APK upload failed (${res.status}): ${txt.slice(0, 180)}`);
    }
    return { backend: 's3', storageKey, fileSizeBytes: buf.byteLength };
  }

  if (backend === 'gcs') {
    const cfg = getGcsConfig();
    if (!cfg) throw new Error('GCS APK storage is not configured.');
    const token = await getServiceAccountAccessToken('https://www.googleapis.com/auth/devstorage.read_write');
    if (!token) throw new Error('Unable to authenticate with Google Cloud Storage.');
    const genParam = allowOverwrite ? '' : '&ifGenerationMatch=0';
    const uploadUrl = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(cfg.bucket)}/o?uploadType=media&name=${encodeURIComponent(storageKey)}${genParam}`;
    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': APK_CONTENT_TYPE,
        'Content-Length': String(buf.byteLength),
      },
      body: new Uint8Array(buf),
    });
    if (res.status === 412 && !allowOverwrite) {
      throw new Error(
        `Immutable GCS storage key already exists (${storageKey}). Upload aborted to prevent overwriting an existing APK.`
      );
    }
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`GCS APK upload failed (${res.status}): ${txt.slice(0, 180)}`);
    }
    return { backend: 'gcs', storageKey, fileSizeBytes: buf.byteLength };
  }

  // Fallback: local disk (or mounted Render persistent disk via APK_STORAGE_DIR)
  const dir = ensureDiskDir();
  const targetPath = resolveDiskPath(storageKey);
  if (!targetPath) throw new Error('Invalid target APK disk path.');
  const parentDir = path.dirname(targetPath);
  if (!parentDir.startsWith(dir) && parentDir !== dir) {
    throw new Error('Invalid parent APK directory path.');
  }
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }
  if (!allowOverwrite && fs.existsSync(targetPath)) {
    throw new Error(
      `Immutable disk storage key already exists (${storageKey}). Upload aborted to prevent overwriting an existing APK.`
    );
  }
  const tempPath = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
  if (!tempPath.startsWith(dir + path.sep)) throw new Error('Invalid temporary APK path.');
  try {
    fs.writeFileSync(tempPath, buf);
    if (!allowOverwrite && fs.existsSync(targetPath)) {
      throw new Error(
        `Immutable disk storage key already exists (${storageKey}). Upload aborted to prevent overwriting an existing APK.`
      );
    }
    fs.renameSync(tempPath, targetPath);
  } catch (err) {
    fs.unlink(tempPath, () => undefined);
    throw err;
  }
  return { backend: 'disk', storageKey, fileSizeBytes: buf.byteLength };
}

function candidateBackends(preferred?: string): ApkStorageBackend[] {
  const active = getActiveStorageBackend();
  const list: ApkStorageBackend[] = [];
  if (preferred === 's3' || preferred === 'gcs' || preferred === 'disk') {
    list.push(preferred);
  }
  if (!list.includes(active)) list.push(active);
  for (const b of ['s3', 'gcs', 'disk'] as ApkStorageBackend[]) {
    if (!list.includes(b)) list.push(b);
  }
  return list;
}

export async function headApkBinary(
  fileName: string,
  preferredBackend?: string,
  preferredKey?: string
): Promise<{ exists: boolean; backend?: ApkStorageBackend; storageKey?: string; sizeBytes: number }> {
  const safeBase = sanitizeFileName(fileName);
  if (!safeBase) return { exists: false, sizeBytes: 0 };

  for (const backend of candidateBackends(preferredBackend)) {
    const key =
      preferredBackend === backend && preferredKey
        ? sanitizeObjectKey(preferredKey)
        : buildStorageKey(safeBase, backend);
    if (!key) continue;

    if (backend === 's3') {
      const cfg = getS3Config();
      if (!cfg) continue;
      try {
        const req = buildS3Request(cfg, 'HEAD', key);
        const res = await fetch(req.url, { method: 'HEAD', headers: req.headers });
        if (res.ok) {
          const size = Number(res.headers.get('content-length') || 0);
          if (size > 0) return { exists: true, backend: 's3', storageKey: key, sizeBytes: size };
        }
      } catch {
        // continue to fallback backends
      }
    } else if (backend === 'gcs') {
      const cfg = getGcsConfig();
      if (!cfg) continue;
      try {
        const token = await getServiceAccountAccessToken('https://www.googleapis.com/auth/devstorage.read_only');
        if (!token) continue;
        const metaUrl = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(cfg.bucket)}/o/${encodeURIComponent(key)}`;
        const res = await fetch(metaUrl, { headers: { Authorization: `Bearer ${token}` } });
        if (res.ok) {
          const json = (await res.json()) as { size?: string };
          const size = Number(json.size || 0);
          if (size > 0) return { exists: true, backend: 'gcs', storageKey: key, sizeBytes: size };
        }
      } catch {
        // continue to fallback backends
      }
    } else {
      const candidateKey =
        preferredBackend === 'disk' && preferredKey ? sanitizeObjectKey(preferredKey) : safeBase;
      const diskPath = candidateKey ? resolveDiskPath(candidateKey) : null;
      if (!diskPath) continue;
      try {
        const stat = fs.statSync(diskPath);
        if (stat.isFile() && stat.size > 0) {
          return { exists: true, backend: 'disk', storageKey: candidateKey!, sizeBytes: stat.size };
        }
      } catch {
        // not present on disk
      }
    }
  }

  return { exists: false, sizeBytes: 0 };
}

export async function listStoredApkKeys(): Promise<
  Array<{ backend: ApkStorageBackend; storageKey: string; sizeBytes: number }>
> {
  const results: Array<{ backend: ApkStorageBackend; storageKey: string; sizeBytes: number }> = [];

  // List local disk (and mounted persistent disk) recursively
  const diskDir = getDiskDir();
  const walkDisk = (current: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walkDisk(full);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.apk')) {
        try {
          const stat = fs.statSync(full);
          const rel = path.relative(diskDir, full).split(path.sep).join('/');
          results.push({ backend: 'disk', storageKey: rel, sizeBytes: stat.size });
        } catch {
          // ignore unreadable entry
        }
      }
    }
  };
  walkDisk(diskDir);

  // List GCS objects if configured
  const gcs = getGcsConfig();
  if (gcs) {
    try {
      const token = await getServiceAccountAccessToken('https://www.googleapis.com/auth/devstorage.read_only');
      if (token) {
        let pageToken = '';
        for (let i = 0; i < 10; i++) {
          const qs = new URLSearchParams({ prefix: gcs.prefix ? `${gcs.prefix}/` : '', maxResults: '200' });
          if (pageToken) qs.set('pageToken', pageToken);
          const res = await fetch(
            `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(gcs.bucket)}/o?${qs.toString()}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (!res.ok) break;
          const json = (await res.json()) as {
            items?: Array<{ name?: string; size?: string }>;
            nextPageToken?: string;
          };
          for (const item of json.items || []) {
            if (item.name && item.name.toLowerCase().endsWith('.apk')) {
              results.push({ backend: 'gcs', storageKey: item.name, sizeBytes: Number(item.size || 0) });
            }
          }
          if (!json.nextPageToken) break;
          pageToken = json.nextPageToken;
        }
      }
    } catch {
      // ignore listing error and report available backends
    }
  }

  return results;
}

export async function openApkReadStream(
  fileName: string,
  preferredBackend?: string,
  preferredKey?: string,
  range?: ApkByteRange | null
): Promise<ApkReadResult | null> {
  const head = await headApkBinary(fileName, preferredBackend, preferredKey);
  if (!head.exists || !head.backend || !head.storageKey) return null;

  const totalSize = head.sizeBytes;
  const contentLength = range ? range.end - range.start + 1 : totalSize;
  const rangeHeader = range ? `bytes=${range.start}-${range.end}` : undefined;

  if (head.backend === 's3') {
    const cfg = getS3Config();
    if (!cfg) return null;
    const req = buildS3Request(cfg, 'GET', head.storageKey, { range: rangeHeader });
    const res = await fetch(req.url, { method: 'GET', headers: req.headers });
    if (!res.ok || !res.body) return null;
    return {
      stream: Readable.fromWeb(res.body as unknown as import('stream/web').ReadableStream),
      totalSizeBytes: totalSize,
      contentLength,
      range: range || null,
    };
  }

  if (head.backend === 'gcs') {
    const cfg = getGcsConfig();
    if (!cfg) return null;
    const token = await getServiceAccountAccessToken('https://www.googleapis.com/auth/devstorage.read_only');
    if (!token) return null;
    const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(cfg.bucket)}/o/${encodeURIComponent(head.storageKey)}?alt=media`;
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (rangeHeader) headers.Range = rangeHeader;
    const res = await fetch(url, { method: 'GET', headers });
    if (!res.ok || !res.body) return null;
    return {
      stream: Readable.fromWeb(res.body as unknown as import('stream/web').ReadableStream),
      totalSizeBytes: totalSize,
      contentLength,
      range: range || null,
    };
  }

  const diskPath = resolveDiskPath(head.storageKey);
  if (!diskPath) return null;
  const stream = range
    ? fs.createReadStream(diskPath, { start: range.start, end: range.end })
    : fs.createReadStream(diskPath);
  return {
    stream,
    totalSizeBytes: totalSize,
    contentLength,
    range: range || null,
  };
}

export async function verifyStoredApkSha256(
  fileName: string,
  preferredBackend?: string,
  preferredKey?: string
): Promise<{ sizeBytes: number; sha256: string; backend: ApkStorageBackend; storageKey: string } | null> {
  const head = await headApkBinary(fileName, preferredBackend, preferredKey);
  if (!head.exists || !head.backend || !head.storageKey) return null;

  const read = await openApkReadStream(fileName, head.backend, head.storageKey, null);
  if (!read) return null;

  const sha256 = await new Promise<string>((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    read.stream.on('data', (chunk) => hash.update(chunk));
    read.stream.on('error', reject);
    read.stream.on('end', () => resolve(hash.digest('hex')));
  });

  return {
    sizeBytes: head.sizeBytes,
    sha256,
    backend: head.backend,
    storageKey: head.storageKey,
  };
}

export async function deleteApkBinary(backend: ApkStorageBackend, storageKey: string): Promise<void> {
  try {
    if (backend === 's3') {
      const cfg = getS3Config();
      const key = sanitizeObjectKey(storageKey);
      if (!cfg || !key) return;
      const req = buildS3Request(cfg, 'DELETE', key);
      await fetch(req.url, { method: 'DELETE', headers: req.headers });
      return;
    }
    if (backend === 'gcs') {
      const cfg = getGcsConfig();
      const key = sanitizeObjectKey(storageKey);
      if (!cfg || !key) return;
      const token = await getServiceAccountAccessToken('https://www.googleapis.com/auth/devstorage.read_write');
      if (!token) return;
      const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(cfg.bucket)}/o/${encodeURIComponent(key)}`;
      await fetch(url, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      return;
    }
    const diskPath = resolveDiskPath(storageKey);
    if (diskPath && fs.existsSync(diskPath)) {
      fs.unlinkSync(diskPath);
    }
  } catch {
    // best-effort rollback cleanup
  }
}
