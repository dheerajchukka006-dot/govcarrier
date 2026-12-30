import { GoogleGenAI } from '@google/genai';
import express from 'express';
import { z } from 'zod';
import { checkRateLimit, type VerifiedAdminContext } from './adminApi.ts';
import type { Recruitment } from '../src/types/govcareer.ts';

const DEFAULT_GEMINI_MODEL = 'gemini-helium';

const DEPRECATED_MODEL_PATTERNS = [
  /^gemini-1\.5-/i,
  /^gemini-2\.0-/i,
  /^gemini-pro$/i,
  /^gemini-pro-vision$/i,
];

const SUPPORTED_MODEL_PATTERN = /^[a-z0-9][a-z0-9.-]{2,64}$/i;

export function resolveGeminiConfig(): {
  configured: boolean;
  model: string;
  modelWarning: string | null;
  apiKeyPresent: boolean;
} {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const apiKeyPresent = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
  const rawModel = (process.env.GEMINI_MODEL || '').trim();

  if (!rawModel) {
    return {
      configured: apiKeyPresent,
      model: DEFAULT_GEMINI_MODEL,
      modelWarning: null,
      apiKeyPresent,
    };
  }

  const isDeprecated = DEPRECATED_MODEL_PATTERNS.some((re) => re.test(rawModel));
  const isValidFormat = SUPPORTED_MODEL_PATTERN.test(rawModel);
  if (isDeprecated || !isValidFormat) {
    return {
      configured: apiKeyPresent,
      model: DEFAULT_GEMINI_MODEL,
      modelWarning: `Configured GEMINI_MODEL "${rawModel}" is unsupported or deprecated; falling back to "${DEFAULT_GEMINI_MODEL}".`,
      apiKeyPresent,
    };
  }

  return {
    configured: apiKeyPresent,
    model: rawModel,
    modelWarning: null,
    apiKeyPresent,
  };
}

function getGeminiClient(): { ai: GoogleGenAI; model: string } | null {
  const cfg = resolveGeminiConfig();
  if (!cfg.configured) return null;
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  return {
    ai: new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    }),
    model: cfg.model,
  };
}

// =========================================================================
// Non-Secret AI Usage Monitor (zero prompts, zero user PII, zero API keys)
// =========================================================================
type AiFeatureKey =
  | 'career_assistant'
  | 'extract_notice'
  | 'prep_assistant'
  | 'generate_practice'
  | 'performance_analysis'
  | 'resume_assistant'
  | 'eligibility_explain'
  | 'natural_search';

interface FeatureUsageStats {
  requests: number;
  successes: number;
  errors: number;
  rateLimited: number;
  totalLatencyMs: number;
  lastUsedAt: string | null;
}

const usageStartedAt = new Date().toISOString();
const featureUsage = new Map<AiFeatureKey, FeatureUsageStats>();
let totalRequests = 0;
let totalSuccesses = 0;
let totalErrors = 0;
let totalRateLimited = 0;
let totalLatencyMs = 0;
let lastErrorCode: string | null = null;
let lastErrorAt: string | null = null;

function ensureFeatureBucket(feature: AiFeatureKey): FeatureUsageStats {
  let b = featureUsage.get(feature);
  if (!b) {
    b = { requests: 0, successes: 0, errors: 0, rateLimited: 0, totalLatencyMs: 0, lastUsedAt: null };
    featureUsage.set(feature, b);
  }
  return b;
}

function recordUsage(
  feature: AiFeatureKey,
  outcome: 'success' | 'error' | 'rate_limited',
  latencyMs: number,
  errorCode?: string
): void {
  const nowIso = new Date().toISOString();
  const bucket = ensureFeatureBucket(feature);
  bucket.requests += 1;
  bucket.lastUsedAt = nowIso;
  totalRequests += 1;

  if (outcome === 'success') {
    bucket.successes += 1;
    bucket.totalLatencyMs += latencyMs;
    totalSuccesses += 1;
    totalLatencyMs += latencyMs;
  } else if (outcome === 'rate_limited') {
    bucket.rateLimited += 1;
    totalRateLimited += 1;
  } else {
    bucket.errors += 1;
    totalErrors += 1;
    lastErrorCode = errorCode || 'api_error';
    lastErrorAt = nowIso;
  }
}

export function getAiUsageSnapshot() {
  const cfg = resolveGeminiConfig();
  const byFeature: Record<string, { requests: number; successes: number; errors: number; rateLimited: number; avgLatencyMs: number; lastUsedAt: string | null }> = {};
  const allKeys: AiFeatureKey[] = [
    'career_assistant',
    'prep_assistant',
    'generate_practice',
    'performance_analysis',
    'resume_assistant',
    'eligibility_explain',
    'natural_search',
    'extract_notice',
  ];
  for (const key of allKeys) {
    const b = featureUsage.get(key) || {
      requests: 0,
      successes: 0,
      errors: 0,
      rateLimited: 0,
      totalLatencyMs: 0,
      lastUsedAt: null,
    };
    byFeature[key] = {
      requests: b.requests,
      successes: b.successes,
      errors: b.errors,
      rateLimited: b.rateLimited,
      avgLatencyMs: b.successes > 0 ? Math.round(b.totalLatencyMs / b.successes) : 0,
      lastUsedAt: b.lastUsedAt,
    };
  }
  return {
    configured: cfg.configured,
    model: cfg.model,
    modelWarning: cfg.modelWarning,
    trackingSince: usageStartedAt,
    totals: {
      requests: totalRequests,
      successes: totalSuccesses,
      errors: totalErrors,
      rateLimited: totalRateLimited,
      avgLatencyMs: totalSuccesses > 0 ? Math.round(totalLatencyMs / totalSuccesses) : 0,
    },
    lastErrorCode,
    lastErrorAt,
    byFeature,
  };
}

// =========================================================================
// Retry + Safe Error Normalization
// =========================================================================
function classifyGeminiError(err: unknown): { status: number; code: string; message: string } {
  const raw = err instanceof Error ? err.message : String(err || 'Gemini request failed.');
  if (/429|RESOURCE_EXHAUSTED|quota|rate/i.test(raw)) {
    return {
      status: 429,
      code: 'rate_limited',
      message: 'Gemini API rate limit or quota reached. Please retry shortly.',
    };
  }
  if (/403|PERMISSION_DENIED|API_KEY_INVALID|401/i.test(raw)) {
    return {
      status: 503,
      code: 'invalid_credentials',
      message: 'Gemini API credentials are invalid or unauthorized. Verify GEMINI_API_KEY in server configuration.',
    };
  }
  if (/404|NOT_FOUND/i.test(raw)) {
    return {
      status: 502,
      code: 'model_not_found',
      message: 'Configured Gemini model was not found. Check GEMINI_MODEL on the server.',
    };
  }
  return {
    status: 502,
    code: 'upstream_error',
    message: raw.slice(0, 260),
  };
}

async function runWithRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable = /503|500|UNAVAILABLE|timeout|ECONNRESET/i.test(msg);
      if (!retryable || attempt === maxAttempts) break;
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  throw lastErr;
}

function summarizeOpportunityCatalog(items: Recruitment[], limit = 35): string {
  return items
    .slice(0, limit)
    .map(
      (r) =>
        `ID:${r.id} | Org:${r.orgName} | Title:${r.title} | Cat:${r.category} | Sector:${r.sector || 'government'} | State:${r.state || 'All India'} | Qual:${r.minQualification || r.qualificationDetail || 'See notice'} | Age:${r.minAge || '?'}-${r.maxAge || '?'} | Deadline:${r.effectiveDeadline || r.deadline || 'TBD'} | Vacancies:${r.vacancies || 'TBD'}`
    )
    .join('\n');
}

export function logStartupEnvAudit(): void {
  const ai = resolveGeminiConfig();
  const hasFcmEmail = Boolean((process.env.FIREBASE_CLIENT_EMAIL || '').trim());
  const hasFcmKey = (process.env.FIREBASE_PRIVATE_KEY || '').includes('BEGIN PRIVATE KEY');
  const fcmEnabled = String(process.env.FCM_ENABLED || 'false').trim().toLowerCase() === 'true';
  const hasS3 = Boolean(
    (process.env.APK_STORAGE_BUCKET || '').trim() &&
      (process.env.APK_STORAGE_ACCESS_KEY_ID || '').trim() &&
      (process.env.APK_STORAGE_SECRET_ACCESS_KEY || '').trim()
  );
  const hasGcs = Boolean((process.env.APK_GCS_BUCKET || '').trim() && hasFcmEmail && hasFcmKey);
  const hasDisk = Boolean((process.env.APK_STORAGE_DIR || '').trim());

  console.log('[GovCareer Env Audit]', {
    geminiConfigured: ai.configured,
    geminiModel: ai.model,
    upstreamConfigured: Boolean((process.env.GOVCAREER_UPSTREAM_API_URL || '').trim()),
    fcmEnabled,
    fcmCredsReady: hasFcmEmail && hasFcmKey,
    apkStorage: hasS3 ? 's3' : hasGcs ? 'gcs' : hasDisk ? 'persistent_disk' : 'ephemeral_disk_fallback',
  });
  if (ai.modelWarning) console.warn('[GovCareer Env Audit]', ai.modelWarning);
  if (!ai.configured) {
    console.warn('[GovCareer Env Audit] GEMINI_API_KEY missing or placeholder — AI endpoints return HTTP 503.');
  }
}

// =========================================================================
// Schemas
// =========================================================================
const PrepAssistantSchema = z.object({
  mode: z.enum(['study_plan', 'explain', 'interview', 'guidance', 'revision', 'important_topics']),
  examTarget: z.string().max(120).optional().default('Indian Government Exams'),
  prompt: z.string().min(3).max(2000),
  qualification: z.string().max(100).optional(),
});

const PracticeSchema = z.object({
  subject: z.string().min(2).max(100),
  examTarget: z.string().max(120).optional().default('SSC / RRB / Banking'),
  difficulty: z.enum(['foundation', 'intermediate', 'advanced']).optional().default('intermediate'),
  count: z.number().int().min(3).max(10).optional().default(5),
  isDailyPractice: z.boolean().optional().default(false),
});

const PerformanceAnalysisSchema = z.object({
  attempts: z
    .array(
      z.object({
        subject: z.string().min(1).max(100),
        totalQuestions: z.number().int().min(1).max(200),
        correctAnswers: z.number().int().min(0).max(200),
      })
    )
    .min(1)
    .max(50),
  examTarget: z.string().max(120).optional().default('Indian Government Exams'),
});

const CareerAssistantSchema = z.object({
  qualification: z.string().min(2).max(120),
  stream: z.string().max(120).optional().default(''),
  skills: z.string().max(400).optional().default(''),
  interests: z.string().max(400).optional().default(''),
  preferredTrack: z.enum(['government', 'private', 'both']).optional().default('both'),
  goal: z.string().min(3).max(1500),
});

const ResumeAssistantSchema = z.object({
  resumeText: z.string().min(40).max(12000),
  targetRole: z.string().min(2).max(160).optional().default('Government / PSU / Technical Officer'),
  focus: z.enum(['analysis', 'skill_gap', 'role_match', 'interview_prep']).optional().default('analysis'),
});

const EligibilityExplainSchema = z.object({
  recruitmentTitle: z.string().min(2).max(240),
  orgName: z.string().min(1).max(160),
  deterministicStatus: z.enum(['eligible', 'not_eligible', 'needs_verification', 'potential']),
  reasons: z.array(z.string().max(300)).max(20),
  requirements: z.object({
    minQualification: z.string().max(140).optional(),
    qualificationDetail: z.string().max(500).optional(),
    minAge: z.number().optional(),
    maxAge: z.number().optional(),
    minMarksPercent: z.number().optional(),
    experienceYears: z.number().optional(),
    ageCutoffDate: z.string().max(40).optional(),
  }),
  candidate: z.object({
    qualification: z.string().max(120).optional(),
    stream: z.string().max(120).optional(),
    marksPercent: z.number().optional(),
    category: z.string().max(40).optional(),
    ageLabel: z.string().max(80).optional(),
    experienceYears: z.number().optional(),
  }),
});

const NaturalSearchSchema = z.object({
  query: z.string().min(3).max(400),
  qualification: z.string().max(100).optional(),
  state: z.string().max(100).optional(),
});

const ExtractNoticeSchema = z.object({
  noticeText: z.string().min(30).max(15000),
  sourceUrl: z.string().max(500).optional().default(''),
});

// =========================================================================
// Route Registration
// =========================================================================
export interface AiIntelligenceOptions {
  getActiveOpportunities: () => Recruitment[];
  requireAdmin: express.RequestHandler;
}

export function registerAiIntelligenceRoutes(app: express.Express, opts: AiIntelligenceOptions): void {
  const { getActiveOpportunities, requireAdmin } = opts;

  const ensureAiAndQuota = (
    req: express.Request,
    res: express.Response,
    feature: AiFeatureKey,
    maxPerMinute: number
  ): { ai: GoogleGenAI; model: string } | null => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`ai:${feature}:${ip}`, maxPerMinute, 60_000)) {
      recordUsage(feature, 'rate_limited', 0);
      res.status(429).json({ error: 'Too many AI requests. Please wait a minute and try again.' });
      return null;
    }
    const client = getGeminiClient();
    if (!client) {
      res.status(503).json({
        error: 'Gemini AI is not configured on this server. Set GEMINI_API_KEY in server configuration.',
      });
      return null;
    }
    return client;
  };

  // Public non-secret AI capability status
  app.get('/api/ai/status', (_req, res) => {
    const cfg = resolveGeminiConfig();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      configured: cfg.configured,
      model: cfg.model,
      features: [
        'career_assistant',
        'prep_assistant',
        'generate_practice',
        'performance_analysis',
        'resume_assistant',
        'eligibility_explain',
        'natural_search',
        'extract_notice',
      ],
    });
  });

  // Admin-only AI Usage Monitor (zero API secrets, zero prompt logs)
  app.get('/api/admin/ai/usage', requireAdmin, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getAiUsageSnapshot());
  });

  // 1. Career Assistant (govt + private guidance, roadmaps, skills, grounded real matches)
  app.post('/api/ai/career-assistant', async (req, res) => {
    const parsed = CareerAssistantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide your qualification and career goal (3–1500 chars).' });
      return;
    }
    const client = ensureAiAndQuota(req, res, 'career_assistant', 10);
    if (!client) return;

    const { qualification, stream, skills, interests, preferredTrack, goal } = parsed.data;
    const realJobs = getActiveOpportunities().slice(0, 25);
    const catalog = realJobs.length ? summarizeOpportunityCatalog(realJobs, 25) : 'No live active opportunities synced right now.';

    const start = Date.now();
    try {
      const interaction = await runWithRetry(() =>
        client.ai.interactions.create({
          model: client.model,
          system_instruction: `You are GovCareer Career Advisor, a structured Indian career mentor covering Government, PSU, Defence, Banking, Railways, Research, Healthcare, Education, Engineering, and Private sectors.
CRITICAL RULES:
- Never invent recruitment notifications, vacancy numbers, salaries, deadlines, exam dates, or official URLs.
- Only cite opportunity IDs that literally appear in the Live Active Catalog below.
- Give practical, step-by-step roadmaps and concrete skill recommendations.`,
          input: `Candidate Profile:
Qualification: ${qualification}
Stream: ${stream || 'Not specified'}
Skills: ${skills || 'Not specified'}
Interests: ${interests || 'Not specified'}
Preferred Track: ${preferredTrack}
Goal / Question: ${goal}

Live Active Catalog (reference only these IDs for current openings):
${catalog}`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                summary: { type: 'string' },
                recommendedPaths: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      track: { type: 'string', enum: ['government', 'psu', 'private'] },
                      fitReason: { type: 'string' },
                      nextSteps: { type: 'array', items: { type: 'string' } },
                    },
                    required: ['title', 'track', 'fitReason', 'nextSteps'],
                  },
                },
                roadmap: { type: 'array', items: { type: 'string' } },
                skillSuggestions: { type: 'array', items: { type: 'string' } },
                matchingOpportunityIds: { type: 'array', items: { type: 'string' } },
              },
              required: ['summary', 'recommendedPaths', 'roadmap', 'skillSuggestions', 'matchingOpportunityIds'],
            },
          },
        })
      );

      const data = JSON.parse(interaction.output_text?.trim() || '{}');
      const allowedIds = new Set(realJobs.map((r) => r.id));
      const matchedIds = Array.isArray(data.matchingOpportunityIds)
        ? data.matchingOpportunityIds.filter((id: unknown): id is string => typeof id === 'string' && allowedIds.has(id))
        : [];
      const matchedOpportunities = realJobs.filter((r) => matchedIds.includes(r.id)).slice(0, 6);

      recordUsage('career_assistant', 'success', Date.now() - start);
      res.json({
        ...data,
        matchingOpportunityIds: matchedIds,
        matchedOpportunities,
        isAIGenerated: true,
        model: client.model,
        disclaimer: 'AI-generated career guidance. Verify every recruitment notification and link with the official authority.',
      });
    } catch (err) {
      const info = classifyGeminiError(err);
      recordUsage('career_assistant', info.code === 'rate_limited' ? 'rate_limited' : 'error', Date.now() - start, info.code);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 2. Exam Preparation Assistant (existing route enhanced with important_topics + usage tracking)
  app.post('/api/ai/prep-assistant', async (req, res) => {
    const parsed = PrepAssistantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid prompt (3-2000 characters).' });
      return;
    }
    const client = ensureAiAndQuota(req, res, 'prep_assistant', 15);
    if (!client) return;

    const { mode, examTarget, prompt, qualification } = parsed.data;
    const systemInstruction = `You are GovCareer Study Coach, a clear, structured mentor for Indian competitive government examinations (UPSC, SSC, RRB, IBPS, SBI, RBI, Defence, State PSCs, PSUs).
Mode: ${mode}. Target exam: ${examTarget}.${qualification ? ` Candidate qualification: ${qualification}.` : ''}
Respond in clear plain text with clean headings and numbered or dashed points. Be accurate, practical, and honest. Never claim your response is an official government notification, result, or official exam key. Never guarantee selection or invent official cutoffs, dates, or vacancy numbers.`;

    const start = Date.now();
    try {
      const interaction = await runWithRetry(() =>
        client.ai.interactions.create({
          model: client.model,
          input: prompt,
          system_instruction: systemInstruction,
          store: false,
        })
      );
      const text = interaction.output_text?.trim();
      if (!text) {
        recordUsage('prep_assistant', 'error', Date.now() - start, 'empty_output');
        res.status(502).json({ error: 'No response generated by the model.' });
        return;
      }
      recordUsage('prep_assistant', 'success', Date.now() - start);
      res.json({
        reply: text,
        isAIGenerated: true,
        disclaimer: 'AI-generated study guidance for preparation purposes only. Always verify official syllabus and notices from the recruiting authority.',
        model: client.model,
      });
    } catch (err) {
      const info = classifyGeminiError(err);
      recordUsage('prep_assistant', info.code === 'rate_limited' ? 'rate_limited' : 'error', Date.now() - start, info.code);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 3a. Practice Quiz Generator (existing route enhanced with daily practice mode)
  app.post('/api/ai/generate-practice', async (req, res) => {
    const parsed = PracticeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid practice quiz parameters.' });
      return;
    }
    const client = ensureAiAndQuota(req, res, 'generate_practice', 12);
    if (!client) return;

    const { subject, examTarget, difficulty, count, isDailyPractice } = parsed.data;
    const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const start = Date.now();
    try {
      const interaction = await runWithRetry(() =>
        client.ai.interactions.create({
          model: client.model,
          input: `Generate ${count} original multiple-choice ${isDailyPractice ? `daily practice (date seed ${todayIst})` : 'topic-wise practice'} questions for Indian competitive exam preparation.
Subject: ${subject}. Target exam: ${examTarget}. Difficulty: ${difficulty}.
Each question must have exactly 4 distinct options, the 0-based index of the single correct option, a concise explanation, and the important concept tag.
Do not claim these are official previous year questions or leaked exam items.`,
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
                      topicTag: { type: 'string' },
                    },
                    required: ['question', 'options', 'correctIndex', 'explanation'],
                  },
                },
                importantTopics: { type: 'array', items: { type: 'string' } },
              },
              required: ['questions'],
            },
          },
        })
      );
      const data = JSON.parse(interaction.output_text?.trim() || '{}');
      if (!Array.isArray(data.questions) || data.questions.length === 0) {
        recordUsage('generate_practice', 'error', Date.now() - start, 'empty_questions');
        res.status(502).json({ error: 'Model returned an empty question set.' });
        return;
      }
      recordUsage('generate_practice', 'success', Date.now() - start);
      res.json({
        questions: data.questions,
        importantTopics: Array.isArray(data.importantTopics) ? data.importantTopics : [],
        isDailyPractice,
        isAIGenerated: true,
        model: client.model,
        disclaimer: 'Independently generated AI practice questions (not official previous year papers).',
      });
    } catch (err) {
      const info = classifyGeminiError(err);
      recordUsage('generate_practice', info.code === 'rate_limited' ? 'rate_limited' : 'error', Date.now() - start, info.code);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 3b. Exam Performance Analysis
  app.post('/api/ai/performance-analysis', async (req, res) => {
    const parsed = PerformanceAnalysisSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide at least one quiz attempt to analyze.' });
      return;
    }
    const client = ensureAiAndQuota(req, res, 'performance_analysis', 10);
    if (!client) return;

    const { attempts, examTarget } = parsed.data;
    const summaryLines = attempts
      .map((a) => `${a.subject}: ${a.correctAnswers}/${a.totalQuestions} (${Math.round((a.correctAnswers / a.totalQuestions) * 100)}%)`)
      .join('\n');

    const start = Date.now();
    try {
      const interaction = await runWithRetry(() =>
        client.ai.interactions.create({
          model: client.model,
          system_instruction: 'You are an objective exam preparation analyst for Indian competitive exams. Identify strengths, weak areas, and a realistic 7-day study plan grounded ONLY in the supplied scores.',
          input: `Target Exam: ${examTarget}\nRecent Practice Attempts:\n${summaryLines}`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                summary: { type: 'string' },
                strengths: { type: 'array', items: { type: 'string' } },
                weakAreas: { type: 'array', items: { type: 'string' } },
                sevenDayPlan: { type: 'array', items: { type: 'string' } },
              },
              required: ['summary', 'strengths', 'weakAreas', 'sevenDayPlan'],
            },
          },
        })
      );
      const data = JSON.parse(interaction.output_text?.trim() || '{}');
      recordUsage('performance_analysis', 'success', Date.now() - start);
      res.json({
        ...data,
        isAIGenerated: true,
        model: client.model,
        disclaimer: 'AI-generated study analysis based on your practice history only.',
      });
    } catch (err) {
      const info = classifyGeminiError(err);
      recordUsage('performance_analysis', info.code === 'rate_limited' ? 'rate_limited' : 'error', Date.now() - start, info.code);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 4. Resume Assistant (analysis, improvements, skill gaps, role match, interview prep)
  app.post('/api/ai/resume-assistant', async (req, res) => {
    const parsed = ResumeAssistantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paste at least 40 characters of resume text (max 12,000).' });
      return;
    }
    const client = ensureAiAndQuota(req, res, 'resume_assistant', 8);
    if (!client) return;

    const { resumeText, targetRole, focus } = parsed.data;
    const realJobs = getActiveOpportunities().slice(0, 25);
    const catalog = realJobs.length ? summarizeOpportunityCatalog(realJobs, 25) : 'No live active opportunities synced right now.';

    const start = Date.now();
    try {
      const interaction = await runWithRetry(() =>
        client.ai.interactions.create({
          model: client.model,
          system_instruction: `You are GovCareer Resume & Interview Coach. Analyze the candidate's resume honestly and constructively for Indian government, PSU, engineering, banking, and private-sector roles.
Never invent qualifications, certifications, or experience not in the resume. Only reference opportunity IDs from the provided Live Active Catalog.`,
          input: `Target Role: ${targetRole}
Focus Mode: ${focus}

Candidate Resume:
${resumeText}

Live Active Catalog (reference only these IDs):
${catalog}`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                overallAssessment: { type: 'string' },
                strengths: { type: 'array', items: { type: 'string' } },
                improvements: { type: 'array', items: { type: 'string' } },
                skillGaps: { type: 'array', items: { type: 'string' } },
                interviewQuestions: { type: 'array', items: { type: 'string' } },
                matchingOpportunityIds: { type: 'array', items: { type: 'string' } },
              },
              required: ['overallAssessment', 'strengths', 'improvements', 'skillGaps', 'interviewQuestions', 'matchingOpportunityIds'],
            },
          },
        })
      );
      const data = JSON.parse(interaction.output_text?.trim() || '{}');
      const allowedIds = new Set(realJobs.map((r) => r.id));
      const matchedIds = Array.isArray(data.matchingOpportunityIds)
        ? data.matchingOpportunityIds.filter((id: unknown): id is string => typeof id === 'string' && allowedIds.has(id))
        : [];
      const matchedOpportunities = realJobs.filter((r) => matchedIds.includes(r.id)).slice(0, 6);

      recordUsage('resume_assistant', 'success', Date.now() - start);
      res.json({
        ...data,
        matchingOpportunityIds: matchedIds,
        matchedOpportunities,
        isAIGenerated: true,
        model: client.model,
        disclaimer: 'AI-generated resume and interview feedback. Review carefully before submitting applications.',
      });
    } catch (err) {
      const info = classifyGeminiError(err);
      recordUsage('resume_assistant', info.code === 'rate_limited' ? 'rate_limited' : 'error', Date.now() - start, info.code);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 5. AI Eligibility Assistant (EXPLAINS only — never overrides deterministic engine!)
  app.post('/api/ai/eligibility-explain', async (req, res) => {
    const parsed = EligibilityExplainSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid eligibility explanation payload.' });
      return;
    }
    const client = ensureAiAndQuota(req, res, 'eligibility_explain', 15);
    if (!client) return;

    const { recruitmentTitle, orgName, deterministicStatus, reasons, requirements, candidate } = parsed.data;
    const start = Date.now();
    try {
      const interaction = await runWithRetry(() =>
        client.ai.interactions.create({
          model: client.model,
          system_instruction: `You are GovCareer Eligibility Explainer.
CRITICAL RULE: The deterministic rule engine has ALREADY computed the official verdict: "${deterministicStatus}".
You MUST accept and NEVER override, reverse, or soften that verdict. Explain clearly in plain English why the candidate received that verdict, which criteria passed or failed, and what documents/official clauses to double-check in the notification PDF.`,
          input: `Recruitment: ${orgName} — ${recruitmentTitle}
Deterministic Verdict (FINAL, DO NOT OVERRIDE): ${deterministicStatus}
Rule Engine Findings: ${reasons.join(' | ') || 'None supplied'}
Verified Requirements: ${JSON.stringify(requirements)}
Candidate Profile: ${JSON.stringify(candidate)}`,
          store: false,
        })
      );
      const explanation = interaction.output_text?.trim();
      if (!explanation) {
        recordUsage('eligibility_explain', 'error', Date.now() - start, 'empty_output');
        res.status(502).json({ error: 'Unable to generate explanation.' });
        return;
      }
      recordUsage('eligibility_explain', 'success', Date.now() - start);
      res.json({
        deterministicStatus,
        explanation,
        overridden: false,
        isAIGenerated: true,
        model: client.model,
        disclaimer: 'AI explanation of the deterministic eligibility check. Always verify final eligibility against the official notification PDF.',
      });
    } catch (err) {
      const info = classifyGeminiError(err);
      recordUsage('eligibility_explain', info.code === 'rate_limited' ? 'rate_limited' : 'error', Date.now() - start, info.code);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 6. Natural-Language AI Search grounded strictly on real published DB records
  app.post('/api/ai/search', async (req, res) => {
    const parsed = NaturalSearchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a search question between 3 and 400 characters.' });
      return;
    }
    const client = ensureAiAndQuota(req, res, 'natural_search', 15);
    if (!client) return;

    const { query, qualification, state } = parsed.data;
    const pool = getActiveOpportunities();
    if (pool.length === 0) {
      res.json({
        summary: 'No active verified opportunities are currently synced to match against.',
        matches: [],
        isAIGenerated: false,
        model: client.model,
      });
      return;
    }

    const candidates = pool.slice(0, 60);
    const catalog = summarizeOpportunityCatalog(candidates, 60);

    const start = Date.now();
    try {
      const interaction = await runWithRetry(() =>
        client.ai.interactions.create({
          model: client.model,
          system_instruction: `You are GovCareer Search Engine. Match the user's natural-language query ONLY against opportunity IDs that appear in the provided Live Active Catalog.
NEVER fabricate job titles, organisations, dates, salaries, or URLs. If nothing matches well, return an empty matches array and explain honestly.`,
          input: `User Query: ${query}${qualification ? `\nCandidate Qualification: ${qualification}` : ''}${state ? `\nPreferred State: ${state}` : ''}

Live Active Catalog:
${catalog}`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                summary: { type: 'string' },
                matches: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      reason: { type: 'string' },
                    },
                    required: ['id', 'reason'],
                  },
                },
              },
              required: ['summary', 'matches'],
            },
          },
        })
      );
      const data = JSON.parse(interaction.output_text?.trim() || '{}');
      const allowedIds = new Set(candidates.map((r) => r.id));
      const verifiedMatches = Array.isArray(data.matches)
        ? data.matches
            .filter(
              (m: unknown): m is { id: string; reason: string } =>
                Boolean(m && typeof m === 'object' && 'id' in m && typeof (m as { id: unknown }).id === 'string' && allowedIds.has((m as { id: string }).id))
            )
            .slice(0, 12)
        : [];

      recordUsage('natural_search', 'success', Date.now() - start);
      res.json({
        summary: typeof data.summary === 'string' ? data.summary : '',
        matches: verifiedMatches,
        isAIGenerated: true,
        model: client.model,
        disclaimer: 'AI-ranked results from live published GovCareer records only.',
      });
    } catch (err) {
      const info = classifyGeminiError(err);
      recordUsage('natural_search', info.code === 'rate_limited' ? 'rate_limited' : 'error', Date.now() - start, info.code);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 7. Admin Official Notice Extraction (STRICTLY SUPER ADMIN ONLY — never auto-publishes!)
  app.post('/api/ai/extract-notice', requireAdmin, async (req, res) => {
    const adminAuth = (req as express.Request & { adminAuth?: VerifiedAdminContext }).adminAuth;
    if (!adminAuth?.isSuperAdmin) {
      res.status(403).json({
        error: 'Only authorised Super Administrators may run AI recruitment notice extraction.',
      });
      return;
    }
    const parsed = ExtractNoticeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paste at least 30 characters of official recruitment notice text.' });
      return;
    }
    const client = ensureAiAndQuota(req, res, 'extract_notice', 12);
    if (!client) return;

    const { noticeText, sourceUrl } = parsed.data;
    const start = Date.now();
    try {
      const interaction = await runWithRetry(() =>
        client.ai.interactions.create({
          model: client.model,
          input: `Extract structured fields from this Indian government recruitment notification text. Source URL: ${sourceUrl || 'Not provided'}.
CRITICAL RULE: Extract ONLY explicitly stated facts. For any missing or unspecified field, return an empty string "" or 0 for numbers and list it in missingFields. NEVER guess or fabricate vacancies, salaries, deadlines, fees, or URLs.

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
        })
      );
      const extracted = JSON.parse(interaction.output_text?.trim() || '{}');
      recordUsage('extract_notice', 'success', Date.now() - start);
      res.json({
        extracted,
        extractedByAI: true,
        autoPublished: false,
        requiresAdminVerification: true,
        model: client.model,
      });
    } catch (err) {
      const info = classifyGeminiError(err);
      recordUsage('extract_notice', info.code === 'rate_limited' ? 'rate_limited' : 'error', Date.now() - start, info.code);
      res.status(info.status).json({ error: info.message });
    }
  });
}
