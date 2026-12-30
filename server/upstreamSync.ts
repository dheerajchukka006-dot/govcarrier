import { z } from 'zod';
import { computeLifecycleState, getTodayIST } from '../src/lib/lifecycle.ts';
import type {
  ExamEvent,
  ExamEventType,
  OfficialSource,
  Recruitment,
  UpstreamEndpointHealth,
  UpstreamSyncLogEntry,
  UpstreamSyncStatus,
  VerificationStatus,
} from '../src/types/govcareer.ts';

const DEFAULT_UPSTREAM_URL = 'https://govcareer.onrender.com';
const DEFAULT_SYNC_INTERVAL_MINUTES = 15;
const REQUEST_TIMEOUT_MS = 12000;
const MAX_RETRIES = 3;
const MAX_PAGES = 10;

// Zod schemas validating actual live upstream response shapes
const UpstreamSourceHistoryEntrySchema = z.object({
  at: z.string().optional(),
  actor: z.string().optional(),
  action: z.string().optional(),
  note: z.string().optional(),
});

const UpstreamOpportunitySchema = z.object({
  id: z.string().min(1).max(160),
  title: z.string().min(1).max(300),
  organisation: z.string().optional().default(''),
  department: z.string().optional().default(''),
  sector: z.string().optional().default('government'),
  category: z.string().optional().default('Central Government'),
  subCategory: z.string().optional().default(''),
  noticeType: z.string().optional().default('new'),
  states: z.array(z.string()).optional().default([]),
  locationText: z.string().optional().default(''),
  workMode: z.string().optional().default(''),
  qualifications: z.array(z.string()).optional().default([]),
  skills: z.array(z.string()).optional().default([]),
  salaryText: z.string().optional().default(''),
  vacanciesText: z.string().optional().default(''),
  applicationStartDate: z.string().optional().default(''),
  applicationEndDate: z.string().optional().default(''),
  examDate: z.string().optional().default(''),
  summary: z.string().optional().default(''),
  sourceName: z.string().optional().default(''),
  sourceUrl: z.string().optional().default(''),
  notificationUrl: z.string().optional().default(''),
  applicationUrl: z.string().optional().default(''),
  checksum: z.string().optional().default(''),
  previousChecksum: z.string().optional().default(''),
  status: z.string().optional().default('published'),
  isVerified: z.boolean().optional().default(false),
  isTestData: z.boolean().optional().default(false),
  verificationNotes: z.string().optional().default(''),
  cancellationReason: z.string().optional().default(''),
  postponedNote: z.string().optional().default(''),
  sourceHistory: z.array(UpstreamSourceHistoryEntrySchema).optional().default([]),
  lastCheckedAt: z.string().optional().default(''),
  autoRemovedAt: z.string().optional().default(''),
  createdAt: z.string().optional().default(''),
  updatedAt: z.string().optional().default(''),
});

const UpstreamOpportunitiesEnvelopeSchema = z.object({
  items: z.array(UpstreamOpportunitySchema),
  total: z.number().optional(),
  istToday: z.string().optional(),
  nextCursor: z.string().nullable().optional(),
  page: z.number().optional(),
  totalPages: z.number().optional(),
});

const UpstreamSourceSchema = z.object({
  id: z.string().min(1).max(160),
  name: z.string().min(1).max(200),
  organisation: z.string().optional().default(''),
  category: z.string().optional().default('Central Government'),
  state: z.string().optional().default('All India'),
  websiteUrl: z.string().optional().default(''),
  collectionMethod: z.string().optional().default('manual'),
  schedule: z.string().optional().default(''),
  healthStatus: z.string().optional().default('unchecked'),
  lastCheckedAt: z.string().optional().default(''),
  lastHttpStatus: z.number().optional().default(0),
  lastError: z.string().optional().default(''),
  consecutiveFailures: z.number().optional().default(0),
  permissionNotes: z.string().optional().default(''),
  active: z.boolean().optional().default(true),
});

const UpstreamExamSchema = z.object({
  id: z.string().min(1).max(160),
  examName: z.string().min(1).max(240),
  conductingBody: z.string().optional().default(''),
  category: z.string().optional().default(''),
  stage: z.string().optional().default(''),
  expectedDate: z.string().optional().default(''),
  officialUrl: z.string().optional().default(''),
  isConfirmed: z.boolean().optional().default(false),
  isTestData: z.boolean().optional().default(false),
  notes: z.string().optional().default(''),
});

const UpstreamHealthSchema = z.object({
  ok: z.boolean().optional(),
  activeJobs: z.number().optional(),
  expiredRemovedJobs: z.number().optional(),
  officialSources: z.number().optional(),
  scheduler: z
    .object({
      autoExpiryEnabled: z.boolean().optional(),
      autoSourceSyncEnabled: z.boolean().optional(),
      lastExpirySweepAt: z.string().optional(),
      lastLiveFeedSyncAt: z.string().optional(),
      lastLiveFeedInserted: z.number().optional(),
      istToday: z.string().optional(),
    })
    .optional(),
});

type UpstreamOpportunity = z.infer<typeof UpstreamOpportunitySchema>;

export function getUpstreamBaseUrl(): string {
  const configured = (process.env.GOVCAREER_UPSTREAM_API_URL || '').trim();
  const base = configured || DEFAULT_UPSTREAM_URL;
  return base
    .replace(/\/+$/, '')
    .replace(/\/api$/i, '')
    .replace(/\/+$/, '');
}

export function getSyncIntervalMinutes(): number {
  const parsed = Number(process.env.GOVCAREER_SYNC_INTERVAL_MINUTES);
  if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 1440) {
    return Math.round(parsed);
  }
  return DEFAULT_SYNC_INTERVAL_MINUTES;
}

export function isSafePublicUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    const rawHost = parsed.hostname.toLowerCase();
    const host = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '::' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80:') ||
      host.startsWith('::ffff:') ||
      host.startsWith('10.') ||
      host.startsWith('127.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^\d+$/.test(host) ||
      /^0x/i.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function fetchSafePublic(
  initialUrl: string,
  options: { method?: 'HEAD' | 'GET'; timeoutMs?: number; maxRedirects?: number; headers?: Record<string, string> } = {}
): Promise<Response> {
  const method = options.method || 'GET';
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const maxRedirects = options.maxRedirects ?? 3;
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    if (!isSafePublicUrl(currentUrl)) {
      throw new Error('Blocked unsafe or private redirect target.');
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(currentUrl, {
        method,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'GovCareerUpstreamSync/1.0 (+https://govcareer.app)',
          Accept: 'application/json, text/plain, */*',
          ...(options.headers || {}),
        },
      });
      clearTimeout(timeout);
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) return response;
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }
      return response;
    } catch (err) {
      clearTimeout(timeout);
      throw err;
    }
  }
  throw new Error('Too many redirects from upstream URL.');
}

async function fetchJsonWithRetry(url: string): Promise<{ data: unknown; statusCode: number; latencyMs: number }> {
  const token = (process.env.GOVCAREER_UPSTREAM_API_TOKEN || '').trim();
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt += 1) {
    const start = Date.now();
    try {
      const res = await fetchSafePublic(url, { method: 'GET', timeoutMs: REQUEST_TIMEOUT_MS, headers });
      const latencyMs = Date.now() - start;
      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error(`Expected JSON from ${url}, received ${contentType || 'non-JSON response'}.`);
        }
        const data = await res.json();
        return { data, statusCode: res.status, latencyMs };
      }
      const retryable = res.status === 429 || res.status >= 500;
      const errMsg = `HTTP ${res.status} ${res.statusText || ''}`.trim();
      if (!retryable || attempt === MAX_RETRIES) {
        const e = new Error(errMsg) as Error & { statusCode?: number; latencyMs?: number };
        e.statusCode = res.status;
        e.latencyMs = latencyMs;
        throw e;
      }
      lastErr = new Error(errMsg);
    } catch (err) {
      lastErr = err;
      if (attempt === MAX_RETRIES) break;
    }
    const backoffMs = Math.min(400 * Math.pow(2.2, attempt - 1), 3000);
    await new Promise((resolve) => setTimeout(resolve, backoffMs));
  }
  throw lastErr instanceof Error ? lastErr : new Error('Upstream request failed after retries.');
}

function sanitizeSafeHref(url?: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  return isSafePublicUrl(trimmed) ? trimmed : '';
}

function parseVacanciesNumber(vacanciesText: string): number {
  if (!vacanciesText) return 0;
  const cleaned = vacanciesText.replace(/,/g, '').trim();
  const match = /^(\d{1,6})(?:\s|$|\+)/.exec(cleaned) || /(\d{1,6})/.exec(cleaned);
  if (!match) return 0;
  const n = Number(match[1]);
  return Number.isFinite(n) && n >= 0 && n <= 500000 ? n : 0;
}

function mapUpstreamStatus(rawStatus: string, isVerified: boolean): VerificationStatus {
  const s = rawStatus.trim().toLowerCase();
  if (s === 'expired') return 'expired';
  if (s === 'closed') return 'closed';
  if (s === 'cancelled') return 'cancelled';
  if (s === 'closing_soon') return 'closing_soon';
  if (s === 'amended' || s === 'extended') return 'amended';
  if (s === 'published' || s === 'active' || s === 'upcoming') {
    return isVerified ? 'verified' : 'published';
  }
  return isVerified ? 'verified' : 'published';
}

function inferJurisdiction(opp: UpstreamOpportunity): { jurisdiction: 'central' | 'state'; stateLabel: string } {
  const states = opp.states || [];
  const firstState = (states[0] || opp.locationText || '').trim();
  const isAllIndia =
    !firstState ||
    firstState.toLowerCase() === 'all india' ||
    firstState.toLowerCase() === 'pan india' ||
    firstState.toLowerCase() === 'india';
  const catLower = (opp.category || '').toLowerCase();
  if (catLower.includes('state psc') || (!isAllIndia && opp.sector === 'government')) {
    return {
      jurisdiction: isAllIndia ? 'central' : 'state',
      stateLabel: isAllIndia ? 'All India' : firstState,
    };
  }
  return {
    jurisdiction: 'central',
    stateLabel: isAllIndia ? 'All India' : firstState,
  };
}

function mapSourceMethod(raw: string): OfficialSource['method'] {
  const s = raw.toLowerCase();
  if (s.includes('rss')) return 'rss';
  if (s.includes('api')) return 'official_api';
  if (s.includes('pdf')) return 'pdf_link';
  if (s.includes('html') || s.includes('feed') || s.includes('scrape')) return 'public_html';
  return 'manual';
}

function mapSourceHealth(raw: string): OfficialSource['healthStatus'] {
  const s = raw.toLowerCase();
  if (s === 'healthy' || s === 'ok') return 'healthy';
  if (s === 'degraded' || s === 'warning') return 'degraded';
  if (s === 'unavailable' || s === 'error' || s === 'failed') return 'unavailable';
  if (s === 'unchecked' || s === 'pending') return 'pending';
  return 'manual_only';
}

export function normalizeUpstreamOpportunity(opp: UpstreamOpportunity, istToday: string): Recruitment {
  const { jurisdiction, stateLabel } = inferJurisdiction(opp);
  const officialPageUrl =
    sanitizeSafeHref(opp.sourceUrl) ||
    sanitizeSafeHref(opp.notificationUrl) ||
    sanitizeSafeHref(opp.applicationUrl) ||
    DEFAULT_UPSTREAM_URL;
  const officialPdfUrl = sanitizeSafeHref(opp.notificationUrl);
  const officialApplyUrl = sanitizeSafeHref(opp.applicationUrl);
  const deadline = (opp.applicationEndDate || '').trim();
  const baseStatus = mapUpstreamStatus(opp.status || 'published', Boolean(opp.isVerified));

  const amendmentHistory = (opp.sourceHistory || [])
    .slice(0, 15)
    .map((h) => {
      const datePart = h.at ? h.at.slice(0, 10) : istToday;
      const action = h.action || 'UPDATED';
      const note = h.note || h.actor || '';
      return `${datePart}: ${action}${note ? ` — ${note}` : ''}`.slice(0, 240);
    });

  const normalized: Recruitment = {
    id: opp.id.slice(0, 128),
    orgName: (opp.organisation || opp.department || opp.category || 'Official Authority').slice(0, 160),
    title: opp.title.trim().slice(0, 200),
    postName: opp.title.trim().slice(0, 160),
    category: (opp.category || 'Central Government').slice(0, 60),
    department: (opp.department || '').slice(0, 120),
    sector: (opp.sector || 'government').slice(0, 40),
    subCategory: (opp.subCategory || '').slice(0, 80),
    jurisdiction,
    state: stateLabel.slice(0, 80),
    locationText: (opp.locationText || stateLabel).slice(0, 120),
    workMode: (opp.workMode || '').slice(0, 40),
    vacancies: parseVacanciesNumber(opp.vacanciesText || ''),
    vacanciesText: (opp.vacanciesText || '').slice(0, 80),
    minQualification: (opp.qualifications?.[0] || '').slice(0, 80),
    qualificationDetail: (opp.qualifications || []).join(', ').slice(0, 400),
    streams: (opp.skills || []).slice(0, 15),
    salaryLabel: (opp.salaryText || '').slice(0, 160),
    startDate: (opp.applicationStartDate || '').slice(0, 30),
    deadline: deadline.slice(0, 30),
    originalDeadline: deadline.slice(0, 30),
    effectiveDeadline: deadline.slice(0, 30),
    deadlineExtended: Boolean(opp.postponedNote && opp.postponedNote.trim()),
    examDate: (opp.examDate || '').slice(0, 80),
    summary: (opp.summary || '').slice(0, 1500),
    sourceName: (opp.sourceName || '').slice(0, 160),
    sourceUrl: sanitizeSafeHref(opp.sourceUrl),
    officialPageUrl,
    officialPdfUrl,
    officialApplyUrl,
    verificationStatus: baseStatus,
    sourceNote: (opp.verificationNotes || (opp.sourceName ? `Collected via ${opp.sourceName}` : '')).slice(0, 500),
    sourceStatus: opp.isVerified ? 'verified' : 'monitoring',
    lastVerifiedAt: (opp.lastCheckedAt || opp.updatedAt || '').slice(0, 40),
    archivedAt: (opp.autoRemovedAt || '').slice(0, 40),
    amendmentNote: (opp.postponedNote || opp.cancellationReason || '').slice(0, 400),
    amendmentHistory,
    checksum: (opp.checksum || '').slice(0, 80),
    isVerified: Boolean(opp.isVerified),
    upstreamOrigin: true,
    upstreamUpdatedAt: (opp.updatedAt || opp.createdAt || '').slice(0, 40),
    extractedByAI: false,
    createdBy: 'upstream-sync',
  };

  // Run deterministic IST lifecycle check so closing_soon / expired match Asia/Kolkata accurately
  const lc = computeLifecycleState(normalized, istToday);
  normalized.verificationStatus = lc.computedStatus;
  if (lc.isArchived && !normalized.archivedAt) {
    normalized.archivedAt = new Date().toISOString().slice(0, 40);
  }
  return normalized;
}

function normalizeUpstreamSource(src: z.infer<typeof UpstreamSourceSchema>): OfficialSource {
  const url = sanitizeSafeHref(src.websiteUrl) || DEFAULT_UPSTREAM_URL;
  const state = (src.state || 'All India').trim();
  return {
    id: src.id.slice(0, 128),
    orgId: src.id.slice(0, 128),
    orgName: (src.organisation || src.name).slice(0, 160),
    department: src.name.slice(0, 120),
    officialUrl: url,
    recruitmentUrl: url,
    category: (src.category || 'Central Government').slice(0, 60),
    jurisdiction: state.toLowerCase() === 'all india' ? 'central' : 'state',
    state: state.slice(0, 80),
    method: mapSourceMethod(src.collectionMethod),
    frequency: (src.schedule || '').slice(0, 40),
    schedule: (src.schedule || '').slice(0, 40),
    healthStatus: mapSourceHealth(src.healthStatus),
    failureCount: src.consecutiveFailures || 0,
    lastCheckedAt: (src.lastCheckedAt || '').slice(0, 40),
    lastHttpStatus: src.lastHttpStatus || 0,
    lastError: (src.lastError || '').slice(0, 300),
    notes: (src.permissionNotes || '').slice(0, 600),
  };
}

function normalizeUpstreamExam(ev: z.infer<typeof UpstreamExamSchema>): ExamEvent {
  const typeGuess: ExamEventType = ev.examName.toLowerCase().includes('result')
    ? 'result'
    : ev.examName.toLowerCase().includes('admit')
    ? 'admit_card'
    : 'exam';
  return {
    id: ev.id.slice(0, 128),
    orgName: (ev.conductingBody || 'Official Body').slice(0, 160),
    title: ev.examName.slice(0, 200),
    type: typeGuess,
    category: (ev.category || '').slice(0, 60),
    state: 'All India',
    eventDate: (ev.expectedDate || ev.stage || 'See official portal').slice(0, 30),
    officialUrl: sanitizeSafeHref(ev.officialUrl) || DEFAULT_UPSTREAM_URL,
    instructions: [ev.stage, ev.notes].filter(Boolean).join(' · ').slice(0, 600),
    verificationStatus: ev.isConfirmed ? 'verified' : 'published',
    createdBy: 'upstream-sync',
  };
}

// In-memory live synchronized store (server-authoritative, populated only from real upstream API)
const syncedOpportunities = new Map<string, Recruitment>();
let syncedSources: OfficialSource[] = [];
let syncedExams: ExamEvent[] = [];
let inFlightSync: Promise<UpstreamSyncStatus> | null = null;
let schedulerStarted = false;

const syncStatus: UpstreamSyncStatus = {
  baseUrl: getUpstreamBaseUrl(),
  connected: false,
  isSyncing: false,
  syncIntervalMinutes: getSyncIntervalMinutes(),
  endpoints: {
    health: { endpoint: '/api/health', ok: false, statusCode: 0, latencyMs: 0 },
    opportunities: { endpoint: '/api/opportunities?includeArchived=true', ok: false, statusCode: 0, latencyMs: 0 },
    sources: { endpoint: '/api/sources', ok: false, statusCode: 0, latencyMs: 0 },
    exams: { endpoint: '/api/exams', ok: false, statusCode: 0, latencyMs: 0 },
  },
  totalUpstream: 0,
  totalSynced: 0,
  activeCount: 0,
  archivedCount: 0,
  closingSoonCount: 0,
  sourcesSynced: 0,
  examsSynced: 0,
  newlyImported: 0,
  updatedCount: 0,
  duplicatesSkipped: 0,
  expiredArchived: 0,
  lastAttemptAt: null,
  lastSuccessAt: null,
  nextScheduledAt: null,
  failedSyncCount: 0,
  lastError: null,
  istToday: getTodayIST(),
  upstreamScheduler: null,
  logs: [],
};

function pushLog(entry: UpstreamSyncLogEntry): void {
  syncStatus.logs = [entry, ...syncStatus.logs].slice(0, 30);
}

function recomputeCounts(): void {
  const istToday = syncStatus.istToday || getTodayIST();
  let active = 0;
  let archived = 0;
  let closingSoon = 0;
  for (const rec of syncedOpportunities.values()) {
    const lc = computeLifecycleState(rec, istToday);
    if (lc.isArchived) {
      archived += 1;
    } else if (lc.isActive) {
      active += 1;
      if (lc.isClosingSoon) closingSoon += 1;
    }
  }
  syncStatus.totalSynced = syncedOpportunities.size;
  syncStatus.activeCount = active;
  syncStatus.archivedCount = archived;
  syncStatus.closingSoonCount = closingSoon;
  syncStatus.sourcesSynced = syncedSources.length;
  syncStatus.examsSynced = syncedExams.length;
}

async function fetchAllOpportunitiesPaginated(baseUrl: string): Promise<{
  items: UpstreamOpportunity[];
  total: number;
  istToday: string;
  health: UpstreamEndpointHealth;
}> {
  const endpoint = '/api/opportunities?includeArchived=true';
  const collected: UpstreamOpportunity[] = [];
  const seenIds = new Set<string>();
  let totalReported = 0;
  let istToday = getTodayIST();
  let totalLatency = 0;
  let lastStatusCode = 200;
  let cursor: string | null = null;
  let page = 1;

  for (let i = 0; i < MAX_PAGES; i += 1) {
    const url = cursor
      ? `${baseUrl}/api/opportunities?includeArchived=true&cursor=${encodeURIComponent(cursor)}`
      : page > 1
      ? `${baseUrl}/api/opportunities?includeArchived=true&page=${page}`
      : `${baseUrl}${endpoint}`;

    const res = await fetchJsonWithRetry(url);
    totalLatency += res.latencyMs;
    lastStatusCode = res.statusCode;
    const parsed = UpstreamOpportunitiesEnvelopeSchema.safeParse(res.data);
    if (!parsed.success) {
      throw new Error(`Upstream /api/opportunities payload failed schema validation: ${parsed.error.issues[0]?.message || 'invalid format'}`);
    }
    if (parsed.data.istToday && /^\d{4}-\d{2}-\d{2}$/.test(parsed.data.istToday)) {
      istToday = parsed.data.istToday;
    }
    if (typeof parsed.data.total === 'number') {
      totalReported = parsed.data.total;
    }

    let addedOnPage = 0;
    for (const item of parsed.data.items) {
      if (!item.isTestData && !seenIds.has(item.id)) {
        seenIds.add(item.id);
        collected.push(item);
        addedOnPage += 1;
      }
    }

    if (parsed.data.nextCursor) {
      cursor = parsed.data.nextCursor;
      continue;
    }
    if (parsed.data.totalPages && page < parsed.data.totalPages && addedOnPage > 0) {
      page += 1;
      continue;
    }
    break;
  }

  return {
    items: collected,
    total: totalReported || collected.length,
    istToday,
    health: {
      endpoint,
      ok: true,
      statusCode: lastStatusCode,
      latencyMs: totalLatency,
      itemCount: collected.length,
    },
  };
}

export async function runUpstreamSync(
  trigger: UpstreamSyncLogEntry['trigger'] = 'manual'
): Promise<UpstreamSyncStatus> {
  if (inFlightSync) {
    return inFlightSync;
  }

  inFlightSync = (async () => {
    const baseUrl = getUpstreamBaseUrl();
    const intervalMinutes = getSyncIntervalMinutes();
    syncStatus.baseUrl = baseUrl;
    syncStatus.syncIntervalMinutes = intervalMinutes;
    syncStatus.isSyncing = true;
    syncStatus.lastAttemptAt = new Date().toISOString();

    if (!isSafePublicUrl(baseUrl)) {
      const errMsg = 'GOVCAREER_UPSTREAM_API_URL must be a valid public HTTP/HTTPS URL.';
      syncStatus.connected = false;
      syncStatus.failedSyncCount += 1;
      syncStatus.lastError = errMsg;
      syncStatus.isSyncing = false;
      pushLog({
        at: syncStatus.lastAttemptAt,
        ok: false,
        trigger,
        summary: 'Sync blocked: invalid upstream URL.',
        newlyImported: 0,
        updatedCount: 0,
        duplicatesSkipped: 0,
        expiredArchived: 0,
        error: errMsg,
      });
      return getSyncStatus();
    }

    let newlyImported = 0;
    let updatedCount = 0;
    let duplicatesSkipped = 0;
    let expiredArchived = 0;
    const errors: string[] = [];

    // 1. /api/health
    try {
      const hRes = await fetchJsonWithRetry(`${baseUrl}/api/health`);
      const hParsed = UpstreamHealthSchema.safeParse(hRes.data);
      syncStatus.endpoints.health = {
        endpoint: '/api/health',
        ok: true,
        statusCode: hRes.statusCode,
        latencyMs: hRes.latencyMs,
      };
      if (hParsed.success) {
        syncStatus.upstreamScheduler = {
          ...(hParsed.data.scheduler || {}),
          activeJobs: hParsed.data.activeJobs,
          expiredRemovedJobs: hParsed.data.expiredRemovedJobs,
          officialSources: hParsed.data.officialSources,
        };
        if (hParsed.data.scheduler?.istToday) {
          syncStatus.istToday = hParsed.data.scheduler.istToday;
        }
      }
    } catch (err) {
      const e = err as Error & { statusCode?: number; latencyMs?: number };
      syncStatus.endpoints.health = {
        endpoint: '/api/health',
        ok: false,
        statusCode: e.statusCode || 0,
        latencyMs: e.latencyMs || 0,
        error: e.message,
      };
      errors.push(`/api/health: ${e.message}`);
    }

    // 2. /api/opportunities?includeArchived=true (primary source of truth)
    let oppsOk = false;
    try {
      const oppResult = await fetchAllOpportunitiesPaginated(baseUrl);
      syncStatus.endpoints.opportunities = oppResult.health;
      syncStatus.istToday = oppResult.istToday;
      syncStatus.totalUpstream = oppResult.total;
      oppsOk = true;

      const seenUpstreamIds = new Set<string>();
      for (const rawOpp of oppResult.items) {
        const normalized = normalizeUpstreamOpportunity(rawOpp, oppResult.istToday);
        if (seenUpstreamIds.has(normalized.id)) {
          duplicatesSkipped += 1;
          continue;
        }
        seenUpstreamIds.add(normalized.id);

        const existing = syncedOpportunities.get(normalized.id);
        if (!existing) {
          syncedOpportunities.set(normalized.id, normalized);
          newlyImported += 1;
          if (computeLifecycleState(normalized, oppResult.istToday).isArchived) {
            expiredArchived += 1;
          }
          continue;
        }

        // Do not overwrite newer local/existing record with older upstream data
        const existingTs = existing.upstreamUpdatedAt || '';
        const incomingTs = normalized.upstreamUpdatedAt || '';
        if (existingTs && incomingTs && incomingTs < existingTs) {
          duplicatesSkipped += 1;
          continue;
        }

        if (
          existing.checksum === normalized.checksum &&
          existing.verificationStatus === normalized.verificationStatus &&
          existing.effectiveDeadline === normalized.effectiveDeadline
        ) {
          duplicatesSkipped += 1;
          continue;
        }

        const wasArchived = computeLifecycleState(existing, oppResult.istToday).isArchived;
        const isNowArchived = computeLifecycleState(normalized, oppResult.istToday).isArchived;
        if (!wasArchived && isNowArchived) {
          expiredArchived += 1;
        }

        syncedOpportunities.set(normalized.id, normalized);
        updatedCount += 1;
      }
    } catch (err) {
      const e = err as Error & { statusCode?: number; latencyMs?: number };
      syncStatus.endpoints.opportunities = {
        endpoint: '/api/opportunities?includeArchived=true',
        ok: false,
        statusCode: e.statusCode || 0,
        latencyMs: e.latencyMs || 0,
        error: e.message,
      };
      errors.push(`/api/opportunities: ${e.message}`);
    }

    // 3. /api/sources
    try {
      const sRes = await fetchJsonWithRetry(`${baseUrl}/api/sources`);
      const sItems = z.object({ items: z.array(UpstreamSourceSchema) }).safeParse(sRes.data);
      if (!sItems.success) {
        throw new Error('Invalid /api/sources response shape.');
      }
      syncedSources = sItems.data.items.filter((s) => s.active !== false).map(normalizeUpstreamSource);
      syncStatus.endpoints.sources = {
        endpoint: '/api/sources',
        ok: true,
        statusCode: sRes.statusCode,
        latencyMs: sRes.latencyMs,
        itemCount: syncedSources.length,
      };
    } catch (err) {
      const e = err as Error & { statusCode?: number; latencyMs?: number };
      syncStatus.endpoints.sources = {
        endpoint: '/api/sources',
        ok: false,
        statusCode: e.statusCode || 0,
        latencyMs: e.latencyMs || 0,
        error: e.message,
      };
      errors.push(`/api/sources: ${e.message}`);
    }

    // 4. /api/exams
    try {
      const eRes = await fetchJsonWithRetry(`${baseUrl}/api/exams`);
      const eItems = z.object({ items: z.array(UpstreamExamSchema) }).safeParse(eRes.data);
      if (!eItems.success) {
        throw new Error('Invalid /api/exams response shape.');
      }
      syncedExams = eItems.data.items.filter((ev) => !ev.isTestData).map(normalizeUpstreamExam);
      syncStatus.endpoints.exams = {
        endpoint: '/api/exams',
        ok: true,
        statusCode: eRes.statusCode,
        latencyMs: eRes.latencyMs,
        itemCount: syncedExams.length,
      };
    } catch (err) {
      const e = err as Error & { statusCode?: number; latencyMs?: number };
      syncStatus.endpoints.exams = {
        endpoint: '/api/exams',
        ok: false,
        statusCode: e.statusCode || 0,
        latencyMs: e.latencyMs || 0,
        error: e.message,
      };
      errors.push(`/api/exams: ${e.message}`);
    }

    recomputeCounts();
    syncStatus.newlyImported = newlyImported;
    syncStatus.updatedCount = updatedCount;
    syncStatus.duplicatesSkipped = duplicatesSkipped;
    syncStatus.expiredArchived = expiredArchived;
    syncStatus.nextScheduledAt = new Date(Date.now() + intervalMinutes * 60 * 1000).toISOString();
    syncStatus.isSyncing = false;

    if (oppsOk) {
      syncStatus.connected = true;
      syncStatus.lastSuccessAt = new Date().toISOString();
      syncStatus.lastError = errors.length > 0 ? errors.join(' | ') : null;
      pushLog({
        at: syncStatus.lastSuccessAt,
        ok: true,
        trigger,
        summary: `Synced ${syncStatus.totalSynced} records (${syncStatus.activeCount} active, ${syncStatus.archivedCount} archived): +${newlyImported} new, ${updatedCount} updated, ${duplicatesSkipped} unchanged.`,
        newlyImported,
        updatedCount,
        duplicatesSkipped,
        expiredArchived,
        error: syncStatus.lastError || undefined,
      });
    } else {
      syncStatus.connected = false;
      syncStatus.failedSyncCount += 1;
      syncStatus.lastError = errors.join(' | ') || 'Upstream synchronization failed.';
      pushLog({
        at: new Date().toISOString(),
        ok: false,
        trigger,
        summary: 'Upstream synchronization failed.',
        newlyImported: 0,
        updatedCount: 0,
        duplicatesSkipped: 0,
        expiredArchived: 0,
        error: syncStatus.lastError,
      });
    }

    return getSyncStatus();
  })();

  try {
    return await inFlightSync;
  } finally {
    inFlightSync = null;
  }
}

export function getSyncStatus(): UpstreamSyncStatus {
  recomputeCounts();
  return {
    ...syncStatus,
    endpoints: { ...syncStatus.endpoints },
    logs: [...syncStatus.logs],
  };
}

export async function ensureInitialSync(): Promise<void> {
  if (syncedOpportunities.size === 0 && !syncStatus.lastSuccessAt) {
    await runUpstreamSync('on_demand');
  }
}

export function getSyncedOpportunities(includeArchived = true): Recruitment[] {
  const istToday = syncStatus.istToday || getTodayIST();
  const list = Array.from(syncedOpportunities.values());
  const filtered = includeArchived
    ? list
    : list.filter((rec) => computeLifecycleState(rec, istToday).isActive);

  // Sort closing_soon & earliest valid deadlines first, then most recently updated
  return filtered.sort((a, b) => {
    const aLc = computeLifecycleState(a, istToday);
    const bLc = computeLifecycleState(b, istToday);
    if (aLc.isClosingSoon !== bLc.isClosingSoon) return aLc.isClosingSoon ? -1 : 1;
    if (aLc.isActive !== bLc.isActive) return aLc.isActive ? -1 : 1;
    return (b.upstreamUpdatedAt || '').localeCompare(a.upstreamUpdatedAt || '');
  });
}

export function getSyncedSources(): OfficialSource[] {
  return [...syncedSources];
}

export function getSyncedExams(): ExamEvent[] {
  return [...syncedExams];
}

export function startUpstreamScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  const intervalMinutes = getSyncIntervalMinutes();
  syncStatus.nextScheduledAt = new Date(Date.now() + 1500).toISOString();

  setTimeout(() => {
    runUpstreamSync('boot').catch((err) => {
      console.error('Initial upstream sync failed:', err);
    });
  }, 1000);

  setInterval(() => {
    runUpstreamSync('schedule').catch((err) => {
      console.error('Scheduled upstream sync failed:', err);
    });
  }, intervalMinutes * 60 * 1000);
}
