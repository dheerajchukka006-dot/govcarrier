import crypto from 'crypto';

export interface FcmConfigStatus {
  enabled: boolean;
  configured: boolean;
  projectId: string | null;
  missingVars: string[];
  mode: 'http_v1_ready' | 'disabled' | 'staging_only';
}

export interface FcmMessagePayload {
  title: string;
  body: string;
  category: string;
  deepLink: string;
  targetTopic: string;
  dedupeKey?: string;
}

export interface FcmDispatchResult {
  sent: boolean;
  provider: 'fcm_http_v1';
  messageName?: string;
  attempts: number;
  error?: string;
  invalidToken?: boolean;
  statusCode?: number;
}

const TOKEN_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

let cachedAccessToken: { token: string; expiresAtMs: number } | null = null;

function readFcmEnv(): {
  projectId: string;
  clientEmail: string;
  privateKey: string;
  enabledFlag: boolean;
} {
  const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const rawKey = process.env.FIREBASE_PRIVATE_KEY || '';
  const privateKey = rawKey.replace(/\\n/g, '\n').trim();
  const enabledFlag = String(process.env.FCM_ENABLED || 'false').trim().toLowerCase() === 'true';
  return { projectId, clientEmail, privateKey, enabledFlag };
}

export function getFcmStatus(): FcmConfigStatus {
  const { projectId, clientEmail, privateKey, enabledFlag } = readFcmEnv();
  const missingVars: string[] = [];
  if (!projectId) missingVars.push('FIREBASE_PROJECT_ID');
  if (!clientEmail) missingVars.push('FIREBASE_CLIENT_EMAIL');
  if (!privateKey || !privateKey.includes('BEGIN PRIVATE KEY')) {
    missingVars.push('FIREBASE_PRIVATE_KEY');
  }
  const hasCreds = missingVars.length === 0;
  if (!enabledFlag) {
    return {
      enabled: false,
      configured: hasCreds,
      projectId: projectId || null,
      missingVars: hasCreds ? [] : [...missingVars, 'FCM_ENABLED'],
      mode: hasCreds ? 'disabled' : 'staging_only',
    };
  }
  return {
    enabled: true,
    configured: hasCreds,
    projectId: projectId || null,
    missingVars,
    mode: hasCreds ? 'http_v1_ready' : 'staging_only',
  };
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function getOAuthAccessToken(clientEmail: string, privateKey: string): Promise<string> {
  if (cachedAccessToken && Date.now() < cachedAccessToken.expiresAtMs - 60_000) {
    return cachedAccessToken.token;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: TOKEN_SCOPE,
      aud: GOOGLE_TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const unsigned = `${header}.${claimSet}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const signature = base64UrlEncode(signer.sign(privateKey));
  const assertion = `${unsigned}.${signature}`;

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error_description?: string;
      error?: string;
    };
    if (!res.ok || !data.access_token) {
      throw new Error(data.error_description || data.error || `OAuth token request failed (${res.status})`);
    }
    const ttlMs = (data.expires_in || 3600) * 1000;
    cachedAccessToken = { token: data.access_token, expiresAtMs: Date.now() + ttlMs };
    return data.access_token;
  } finally {
    clearTimeout(timeout);
  }
}

function isSafeTopic(topic: string): boolean {
  return /^[a-zA-Z0-9-_.~%]{1,128}$/.test(topic);
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

/**
 * Sends a notification message using the modern Firebase Cloud Messaging HTTP v1 API.
 * Uses server-side environment variables only; never logs private keys or access tokens.
 */
export async function dispatchFcmTopicMessage(payload: FcmMessagePayload): Promise<FcmDispatchResult> {
  const status = getFcmStatus();
  if (!status.enabled || !status.configured) {
    return {
      sent: false,
      provider: 'fcm_http_v1',
      attempts: 0,
      error: !status.enabled
        ? 'FCM dispatch is disabled (set FCM_ENABLED=true on server).'
        : `Missing required FCM environment variables: ${status.missingVars.join(', ')}.`,
    };
  }
  if (!isSafeTopic(payload.targetTopic)) {
    return {
      sent: false,
      provider: 'fcm_http_v1',
      attempts: 0,
      error: 'Invalid FCM topic format.',
    };
  }

  const { projectId, clientEmail, privateKey } = readFcmEnv();
  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`;
  const dedupeKey = payload.dedupeKey || `${payload.category}:${payload.targetTopic}:${Date.now()}`;

  const messageBody = {
    message: {
      topic: payload.targetTopic,
      notification: {
        title: payload.title.slice(0, 140),
        body: payload.body.slice(0, 500),
      },
      data: {
        title: payload.title.slice(0, 140),
        body: payload.body.slice(0, 500),
        category: payload.category.slice(0, 60),
        deepLink: payload.deepLink.slice(0, 200),
        dedupeKey: dedupeKey.slice(0, 120),
      },
      android: {
        priority: 'HIGH',
        notification: {
          channel_id: payload.category.slice(0, 60),
          tag: dedupeKey.slice(0, 64),
        },
      },
    },
  };

  let accessToken: string;
  try {
    accessToken = await getOAuthAccessToken(clientEmail, privateKey);
  } catch (err) {
    return {
      sent: false,
      provider: 'fcm_http_v1',
      attempts: 1,
      error: err instanceof Error ? err.message : 'Unable to authenticate with Google OAuth2 for FCM.',
    };
  }

  const maxAttempts = 3;
  let lastError = 'Unknown FCM dispatch error';
  let lastStatus = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(messageBody),
        signal: controller.signal,
      });
      lastStatus = res.status;
      const data = (await res.json().catch(() => ({}))) as {
        name?: string;
        error?: { message?: string; status?: string; details?: Array<{ errorCode?: string }> };
      };
      if (res.ok && data.name) {
        return {
          sent: true,
          provider: 'fcm_http_v1',
          messageName: data.name,
          attempts: attempt,
          statusCode: res.status,
        };
      }
      const errCode = data.error?.details?.[0]?.errorCode || data.error?.status || '';
      const isInvalidToken = errCode === 'UNREGISTERED' || errCode === 'INVALID_ARGUMENT';
      lastError = data.error?.message || `FCM HTTP v1 returned ${res.status}`;
      if (!isRetryableStatus(res.status) || isInvalidToken) {
        return {
          sent: false,
          provider: 'fcm_http_v1',
          attempts: attempt,
          statusCode: res.status,
          invalidToken: isInvalidToken,
          error: lastError,
        };
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error calling FCM HTTP v1';
    } finally {
      clearTimeout(timeout);
    }
    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, 350 * attempt * attempt));
    }
  }

  return {
    sent: false,
    provider: 'fcm_http_v1',
    attempts: maxAttempts,
    statusCode: lastStatus || undefined,
    error: lastError,
  };
}
