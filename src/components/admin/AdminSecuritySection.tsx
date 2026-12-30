import React, { useMemo, useState } from 'react';
import { RefreshCw, Search, ShieldAlert } from 'lucide-react';
import type { SecurityEvent } from '../../types/govcareer';

interface AdminSecuritySectionProps {
  events: SecurityEvent[];
  activeSessions: number | null;
  loading: boolean;
  onRefresh: (eventType?: string, q?: string) => void;
}

const EVENT_TYPE_OPTIONS = [
  { value: 'all', label: 'All Events' },
  { value: 'login_success', label: 'Successful Logins' },
  { value: 'login_failed', label: 'Failed Logins' },
  { value: 'logout', label: 'Logouts' },
  { value: 'session_created', label: 'Sessions Created' },
  { value: 'session_expired', label: 'Sessions Expired' },
  { value: 'email_verified', label: 'Email Verified' },
  { value: 'password_reset_requested', label: 'Password Resets' },
  { value: 'suspicious_activity', label: 'Suspicious Activity' },
  { value: 'rate_limit_violation', label: 'Rate-Limit Violations' },
  { value: 'admin_access_denied', label: 'Admin Access Denied' },
  { value: 'account_suspended', label: 'Account Suspended' },
  { value: 'account_reactivated', label: 'Account Reactivated' },
  { value: 'role_changed', label: 'Role Changed' },
];

function formatEventTime(raw: unknown): string {
  if (!raw) return '—';
  const d = new Date(String(raw));
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function eventTone(eventType: string): string {
  if (['login_failed', 'suspicious_activity', 'rate_limit_violation', 'admin_access_denied', 'account_suspended'].includes(eventType)) {
    return 'text-[#B91C1C]';
  }
  if (['password_reset_requested', 'session_expired', 'role_changed'].includes(eventType)) {
    return 'text-[#B45309]';
  }
  return 'text-[#15803D]';
}

export const AdminSecuritySection: React.FC<AdminSecuritySectionProps> = ({
  events,
  activeSessions,
  loading,
  onRefresh,
}) => {
  const [filterType, setFilterType] = useState('all');
  const [search, setSearch] = useState('');

  const counts = useMemo(() => {
    return {
      success: events.filter((e) => e.eventType === 'login_success').length,
      failed: events.filter((e) => e.eventType === 'login_failed').length,
      denied: events.filter((e) => e.eventType === 'admin_access_denied').length,
      rateLimited: events.filter((e) => e.eventType === 'rate_limit_violation').length,
    };
  }, [events]);

  const handleApply = () => {
    onRefresh(filterType, search.trim());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#211B35]">Login & Security Monitoring</h2>
          <p className="text-xs text-[#77718B]">
            Real authentication telemetry, browser/OS summaries, rate-limit violations, and denied admin probes.
            No raw passwords, tokens, or precise device locations are collected.
          </p>
        </div>
        <button
          onClick={handleApply}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#D9C8FF] text-xs font-semibold text-[#211B35] hover:bg-[#F3EEFF] self-start cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Events
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: 'Active Sessions', value: activeSessions ?? 0, alert: false },
          { label: 'Successful Logins', value: counts.success, alert: false },
          { label: 'Failed Logins', value: counts.failed, alert: counts.failed > 0 },
          { label: 'Denied Admin Probes', value: counts.denied, alert: counts.denied > 0 },
          { label: 'Rate-Limit Violations', value: counts.rateLimited, alert: counts.rateLimited > 0 },
        ].map((stat) => (
          <div key={stat.label} className="rounded-2xl bg-white border border-[#7050D8]/12 p-4">
            <p className="text-[11px] text-[#77718B]">{stat.label}</p>
            <p className={`mt-1 font-display text-xl font-bold font-mono-num ${stat.alert ? 'text-[#B91C1C]' : 'text-[#211B35]'}`}>
              {stat.value.toLocaleString('en-IN')}
            </p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#77718B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleApply(); }}
            placeholder="Search by email, user ID, browser, OS, or summary…"
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs text-[#211B35] focus:outline-none focus:border-[#7050D8]"
          />
        </div>
        <select
          value={filterType}
          onChange={(e) => {
            setFilterType(e.target.value);
            onRefresh(e.target.value, search.trim());
          }}
          className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs text-[#211B35]"
        >
          {EVENT_TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <button
          onClick={handleApply}
          className="h-10 px-4 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
        >
          Apply Filter
        </button>
      </div>

      <div className="rounded-2xl bg-white border border-[#7050D8]/12 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF9FD] text-[#77718B] font-semibold border-b border-[#7050D8]/10">
              <tr>
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Event</th>
                <th className="py-3 px-4">Account</th>
                <th className="py-3 px-4">Client Environment</th>
                <th className="py-3 px-4">Approx. Region</th>
                <th className="py-3 px-4">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#7050D8]/8">
              {events.map((ev) => (
                <tr key={ev.id} className="hover:bg-[#FAF9FD]/70">
                  <td className="py-3 px-4 font-mono-num text-[#77718B] whitespace-nowrap">
                    {formatEventTime(ev.createdAt)}
                  </td>
                  <td className={`py-3 px-4 font-semibold whitespace-nowrap ${eventTone(ev.eventType)}`}>
                    {ev.eventType.replace(/_/g, ' ')}
                  </td>
                  <td className="py-3 px-4 text-[#211B35]">
                    {ev.userEmail || ev.userId || 'Unauthenticated'}
                    {ev.authProvider ? <span className="text-[#77718B]"> · {ev.authProvider}</span> : null}
                  </td>
                  <td className="py-3 px-4 text-[#77718B] whitespace-nowrap">
                    {[ev.browserFamily, ev.os, ev.deviceCategory].filter(Boolean).join(' · ') || '—'}
                  </td>
                  <td className="py-3 px-4 text-[#77718B] whitespace-nowrap">{ev.approxRegion || '—'}</td>
                  <td className="py-3 px-4 text-[#211B35] max-w-sm truncate">{ev.summary}</td>
                </tr>
              ))}
              {events.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#77718B]">
                    <ShieldAlert className="w-6 h-6 text-[#D9C8FF] mx-auto mb-2" />
                    {loading ? 'Loading security events…' : 'No security events match this filter yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
