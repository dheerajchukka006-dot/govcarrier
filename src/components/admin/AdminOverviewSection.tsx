import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Clock, Database, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import type { AdminDashboardMetrics } from '../../types/govcareer';
import type { ExpiryTransition } from '../../lib/lifecycle';

interface AdminOverviewSectionProps {
  metrics: AdminDashboardMetrics | null;
  loading: boolean;
  onRefresh: () => void;
  onInitDirectory: () => void;
  initLoading: boolean;
  onRunExpirySweep: () => void;
  sweeping: boolean;
  sweepResult: {
    todayIST: string;
    summary: {
      total: number;
      active: number;
      closingSoon: number;
      extended: number;
      expired: number;
      cancelled: number;
      pendingReview: number;
    };
    transitions: ExpiryTransition[];
  } | null;
  onGoTab: (tab: 'sync' | 'ai_extract' | 'users' | 'security' | 'audit') => void;
  upstreamStatus: {
    configured: boolean;
    baseUrl?: string;
    reachable: boolean;
    statusCode: number;
    activeCount?: number;
    archivedCount?: number;
    totalSynced?: number;
    message?: string;
  } | null;
  canManageRecruitments: boolean;
  canViewUsers: boolean;
  canViewSecurity: boolean;
}

function fmt(val: number | null | undefined): string {
  if (val === null || val === undefined) return '—';
  return val.toLocaleString('en-IN');
}

export const AdminOverviewSection: React.FC<AdminOverviewSectionProps> = ({
  metrics,
  loading,
  onRefresh,
  onInitDirectory,
  initLoading,
  onRunExpirySweep,
  sweeping,
  sweepResult,
  onGoTab,
  upstreamStatus,
  canManageRecruitments,
  canViewUsers,
  canViewSecurity,
}) => {
  const userCards = canViewUsers
    ? [
        { label: 'Total Registered Users', val: fmt(metrics?.totalUsers) },
        { label: 'Active Users (30d)', val: fmt(metrics?.activeUsers) },
        { label: 'New Today', val: fmt(metrics?.newToday) },
        { label: 'New This Week', val: fmt(metrics?.newThisWeek) },
        { label: 'New This Month', val: fmt(metrics?.newThisMonth) },
        { label: 'Verified Emails', val: fmt(metrics?.verifiedEmailUsers) },
        { label: 'Google Sign-In Users', val: fmt(metrics?.googleUsers) },
        { label: 'Email / Password Users', val: fmt(metrics?.passwordUsers) },
        { label: 'Active Sessions', val: fmt(metrics?.activeSessions) },
        { label: 'Failed Login Attempts', val: fmt(metrics?.failedLoginAttempts), alert: (metrics?.failedLoginAttempts || 0) > 0 },
        { label: 'Suspended Accounts', val: fmt(metrics?.suspendedAccounts), alert: (metrics?.suspendedAccounts || 0) > 0 },
      ]
    : [];

  const recruitmentCards = [
    { label: 'Total Recruitments', val: fmt(metrics?.totalRecruitments) },
    { label: 'Active Recruitments', val: fmt(metrics?.activeRecruitments) },
    { label: 'Expired / Archived', val: fmt(metrics?.expiredRecruitments) },
    { label: 'Pending Verification', val: fmt(metrics?.pendingVerification) },
    { label: 'Successful Syncs', val: fmt(metrics?.successfulSyncs) },
    { label: 'Failed Syncs', val: fmt(metrics?.failedSyncs), alert: (metrics?.failedSyncs || 0) > 0 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#211B35]">Platform Metrics</h2>
          <p className="text-xs text-[#77718B]">
            Live database statistics, upstream sync counts, and verified security telemetry.
            {metrics?.generatedAt ? ` Updated ${new Date(metrics.generatedAt).toLocaleTimeString('en-IN')}.` : ''}
          </p>
        </div>
        <button
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#D9C8FF] text-xs font-semibold text-[#211B35] hover:bg-[#F3EEFF] self-start cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Metrics
        </button>
      </div>

      {canViewUsers && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#77718B]">User & Authentication Intelligence</h3>
            <button
              onClick={() => onGoTab('users')}
              className="text-xs font-semibold text-[#7050D8] hover:underline cursor-pointer"
            >
              Open User Directory
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
            {userCards.map((card) => (
              <div
                key={card.label}
                className="rounded-2xl bg-white border border-[#7050D8]/12 p-4"
              >
                <p className="text-[11px] text-[#77718B] leading-snug">{card.label}</p>
                <p
                  className={`mt-1.5 font-display text-xl font-bold font-mono-num ${
                    card.alert ? 'text-[#B91C1C]' : 'text-[#211B35]'
                  }`}
                >
                  {loading && !metrics ? '…' : card.val}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#77718B]">Recruitment & Synchronization</h3>
          <button
            onClick={() => onGoTab('sync')}
            className="text-xs font-semibold text-[#7050D8] hover:underline cursor-pointer"
          >
            Open Sync Monitor
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {recruitmentCards.map((card) => (
            <div
              key={card.label}
              className="rounded-2xl bg-white border border-[#7050D8]/12 p-4"
            >
              <p className="text-[11px] text-[#77718B] leading-snug">{card.label}</p>
              <p
                className={`mt-1.5 font-display text-xl font-bold font-mono-num ${
                  card.alert ? 'text-[#B91C1C]' : 'text-[#211B35]'
                }`}
              >
                {loading && !metrics ? '…' : card.val}
              </p>
            </div>
          ))}
        </div>
      </section>

      {(canViewUsers || canViewSecurity) && metrics && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {canViewUsers && (
            <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-5">
              <div className="mb-4">
                <h3 className="font-display text-sm font-bold text-[#211B35]">Registrations (Last 14 Days)</h3>
                <p className="text-xs text-[#77718B]">Verified user profiles created per day</p>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={metrics.registrationSeries}>
                    <defs>
                      <linearGradient id="regGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#7050D8" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#7050D8" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E9E2FA" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#77718B' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#77718B' }} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #D9C8FF',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="count"
                      name="Registrations"
                      stroke="#7050D8"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#regGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {canViewSecurity && (
            <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-5">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#211B35]">Login Activity (Last 14 Days)</h3>
                  <p className="text-xs text-[#77718B]">Successful vs failed authentication attempts</p>
                </div>
                <button
                  onClick={() => onGoTab('security')}
                  className="text-xs font-semibold text-[#7050D8] hover:underline cursor-pointer"
                >
                  Details
                </button>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics.loginActivitySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E9E2FA" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#77718B' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#77718B' }} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #D9C8FF',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="success" name="Successful" fill="#7050D8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="failed" name="Failed" fill="#DC2626" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}

      {canManageRecruitments && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-5 space-y-3">
            <Database className="w-5 h-5 text-[#7050D8]" />
            <h3 className="font-display text-sm font-bold text-[#211B35]">Canonical Indian Directory</h3>
            <p className="text-xs text-[#77718B] leading-relaxed">
              Register the 30 official Indian recruitment organisations and source URLs into Firestore.
            </p>
            <button
              onClick={onInitDirectory}
              disabled={initLoading}
              className="px-4 py-2 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {initLoading ? 'Synchronizing…' : 'Sync Official Directory'}
            </button>
          </div>

          <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-5 space-y-3">
            <Clock className="w-5 h-5 text-[#7050D8]" />
            <h3 className="font-display text-sm font-bold text-[#211B35]">IST Expiry & Archive Sweep</h3>
            <p className="text-xs text-[#77718B] leading-relaxed">
              Evaluate closing dates against Asia/Kolkata (IST), honouring extended deadlines.
            </p>
            <button
              onClick={onRunExpirySweep}
              disabled={sweeping}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {sweeping && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {sweeping ? 'Evaluating…' : 'Run IST Expiry Sweep'}
            </button>
            {sweepResult && (
              <p className="text-[11px] text-[#77718B] font-mono-num">
                {sweepResult.todayIST}: {sweepResult.summary.active} active · {sweepResult.summary.expired} archived · {sweepResult.transitions.length} transition(s)
              </p>
            )}
          </div>

          <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-5 space-y-3">
            <Sparkles className="w-5 h-5 text-[#7050D8]" />
            <h3 className="font-display text-sm font-bold text-[#211B35]">AI Notice Verification</h3>
            <p className="text-xs text-[#77718B] leading-relaxed">
              Extract structured fields from official PDF text into the review queue for human verification.
            </p>
            <button
              onClick={() => onGoTab('ai_extract')}
              className="px-4 py-2 rounded-xl bg-[#F3EEFF] hover:bg-[#E7DEFF] text-[#7050D8] text-xs font-semibold cursor-pointer"
            >
              Open AI Extraction
            </button>
          </div>
        </div>
      )}

      {upstreamStatus && (
        <div className="rounded-2xl bg-[#FAF9FD] border border-[#7050D8]/12 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div>
            <p className="font-semibold text-[#211B35]">
              Upstream Integration ({upstreamStatus.baseUrl || 'https://govcareer.onrender.com'})
            </p>
            <p className="text-[#77718B] mt-0.5 font-mono-num">
              {upstreamStatus.reachable
                ? `Connected (HTTP ${upstreamStatus.statusCode}) · ${upstreamStatus.activeCount ?? 0} active · ${upstreamStatus.archivedCount ?? 0} archived · ${upstreamStatus.totalSynced ?? 0} synced`
                : upstreamStatus.message || `Unreachable (HTTP ${upstreamStatus.statusCode})`}
            </p>
          </div>
          <button
            onClick={() => onGoTab('sync')}
            className="text-[#7050D8] font-semibold hover:underline whitespace-nowrap cursor-pointer"
          >
            Sync Monitor
          </button>
        </div>
      )}
    </div>
  );
};
