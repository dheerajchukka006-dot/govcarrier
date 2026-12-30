import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw, Sparkles, Activity, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';

interface FeatureUsageRow {
  requests: number;
  successes: number;
  errors: number;
  rateLimited: number;
  avgLatencyMs: number;
  lastUsedAt: string | null;
}

interface AiUsageSnapshot {
  configured: boolean;
  model: string;
  modelWarning: string | null;
  trackingSince: string;
  totals: {
    requests: number;
    successes: number;
    errors: number;
    rateLimited: number;
    avgLatencyMs: number;
  };
  lastErrorCode: string | null;
  lastErrorAt: string | null;
  byFeature: Record<string, FeatureUsageRow>;
}

const FEATURE_LABELS: Record<string, string> = {
  career_assistant: 'AI Career Assistant',
  prep_assistant: 'Exam Prep Study Coach',
  generate_practice: 'Practice & Daily Quiz Generator',
  performance_analysis: 'Exam Performance Analysis',
  resume_assistant: 'AI Resume & Interview Assistant',
  eligibility_explain: 'AI Eligibility Explainer',
  natural_search: 'Natural-Language Recruitment Search',
  extract_notice: 'Official Notice Extraction (Super Admin)',
};

interface AdminAiUsageSectionProps {
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onErrorMessage: (msg: string) => void;
}

export const AdminAiUsageSection: React.FC<AdminAiUsageSectionProps> = ({
  authFetch,
  onErrorMessage,
}) => {
  const [data, setData] = useState<AiUsageSnapshot | null>(null);
  const [loading, setLoading] = useState(false);

  const loadUsage = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/ai/usage');
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `Unable to load AI usage metrics (HTTP ${res.status}).`);
      }
      setData(json as AiUsageSnapshot);
    } catch (err) {
      onErrorMessage(err instanceof Error ? err.message : 'Unable to load AI usage telemetry.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, onErrorMessage]);

  useEffect(() => {
    void loadUsage();
  }, [loadUsage]);

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-white border border-[#7050D8]/12 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#7050D8]">
            <Sparkles className="w-5 h-5" />
            <h2 className="font-display text-lg font-bold text-[#211B35]">
              Gemini AI Intelligence Monitor
            </h2>
          </div>
          <p className="text-xs text-[#77718B]">
            Tracks server-side Gemini usage, latency, and error/rate-limit counters without exposing API secrets or storing user prompts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadUsage()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F3EEFF] text-[#7050D8] text-xs font-semibold cursor-pointer disabled:opacity-60"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          Refresh Metrics
        </button>
      </div>

      {data && (
        <>
          {!data.configured && (
            <div className="rounded-2xl bg-[#FEF3C7] border border-[#FDE68A] p-4 text-xs font-semibold text-[#92400E] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Gemini API key is not configured on this server. AI routes return HTTP 503 until GEMINI_API_KEY is supplied in server configuration.
            </div>
          )}
          {data.modelWarning && (
            <div className="rounded-2xl bg-[#FEF3C7] border border-[#FDE68A] p-4 text-xs text-[#92400E]">
              {data.modelWarning}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-4">
              <div className="flex items-center justify-between text-[#77718B]">
                <span className="text-[11px] font-semibold">Active Model</span>
                <Sparkles className="w-3.5 h-3.5 text-[#7050D8]" />
              </div>
              <p className="mt-1 font-mono-num text-sm font-bold text-[#211B35]">{data.model}</p>
              <p className="text-[11px] text-[#77718B] mt-0.5">
                {data.configured ? 'Configured & ready' : 'Not configured'}
              </p>
            </div>
            <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-4">
              <div className="flex items-center justify-between text-[#77718B]">
                <span className="text-[11px] font-semibold">Total Requests</span>
                <Activity className="w-3.5 h-3.5 text-[#7050D8]" />
              </div>
              <p className="mt-1 font-display text-2xl font-bold text-[#211B35] font-mono-num">
                {data.totals.requests}
              </p>
              <p className="text-[11px] text-[#15803D] mt-0.5 font-mono-num">
                {data.totals.successes} succeeded
              </p>
            </div>
            <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-4">
              <div className="flex items-center justify-between text-[#77718B]">
                <span className="text-[11px] font-semibold">Errors / Rate Limited</span>
                <AlertTriangle className="w-3.5 h-3.5 text-[#B45309]" />
              </div>
              <p className="mt-1 font-display text-2xl font-bold text-[#211B35] font-mono-num">
                {data.totals.errors} / {data.totals.rateLimited}
              </p>
              <p className="text-[11px] text-[#77718B] mt-0.5">
                {data.lastErrorCode ? `Last code: ${data.lastErrorCode}` : 'No recent errors'}
              </p>
            </div>
            <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-4">
              <div className="flex items-center justify-between text-[#77718B]">
                <span className="text-[11px] font-semibold">Avg Latency</span>
                <Clock className="w-3.5 h-3.5 text-[#7050D8]" />
              </div>
              <p className="mt-1 font-display text-2xl font-bold text-[#211B35] font-mono-num">
                {data.totals.avgLatencyMs} ms
              </p>
              <p className="text-[11px] text-[#77718B] mt-0.5">
                Since {data.trackingSince.slice(0, 10)}
              </p>
            </div>
          </div>

          <div className="rounded-3xl bg-white border border-[#7050D8]/12 overflow-hidden">
            <div className="px-6 py-4 border-b border-[#7050D8]/10 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#211B35]">Usage by AI Capability</h3>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Server-side only · Zero secrets exposed
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF9FD] text-[#77718B] font-semibold">
                  <tr>
                    <th className="py-3 px-4">Feature</th>
                    <th className="py-3 px-4 text-right">Requests</th>
                    <th className="py-3 px-4 text-right">Success</th>
                    <th className="py-3 px-4 text-right">Errors</th>
                    <th className="py-3 px-4 text-right">Rate Limited</th>
                    <th className="py-3 px-4 text-right">Avg Latency</th>
                    <th className="py-3 px-4 text-right">Last Used</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#7050D8]/10">
                  {Object.entries(data.byFeature).map(([key, row]) => (
                    <tr key={key}>
                      <td className="py-3 px-4 font-semibold text-[#211B35]">
                        {FEATURE_LABELS[key] || key}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#211B35]">{row.requests}</td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#15803D]">{row.successes}</td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#B91C1C]">{row.errors}</td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#B45309]">{row.rateLimited}</td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#77718B]">{row.avgLatencyMs} ms</td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#77718B]">
                        {row.lastUsedAt ? row.lastUsedAt.slice(0, 19).replace('T', ' ') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
