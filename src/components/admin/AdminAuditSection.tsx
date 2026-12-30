import React, { useState } from 'react';
import { History, RefreshCw, Search } from 'lucide-react';
import type { AuditLog } from '../../types/govcareer';

interface AdminAuditSectionProps {
  logs: AuditLog[];
  loading: boolean;
  onRefresh: (action?: string, result?: string, q?: string) => void;
}

function formatAuditTime(raw: unknown): string {
  if (!raw) return '—';
  if (typeof raw === 'object' && raw !== null && 'seconds' in raw) {
    const ms = Number((raw as { seconds: number }).seconds) * 1000;
    return new Date(ms).toLocaleString('en-IN');
  }
  const d = new Date(String(raw));
  return Number.isNaN(d.getTime()) ? String(raw) : d.toLocaleString('en-IN');
}

export const AdminAuditSection: React.FC<AdminAuditSectionProps> = ({
  logs,
  loading,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [resultFilter, setResultFilter] = useState('all');

  const apply = () => onRefresh('all', resultFilter, search.trim());

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#211B35]">Immutable Audit Log Centre</h2>
          <p className="text-xs text-[#77718B]">
            Protected append-only ledger of administrator actions, profile inspections, role updates, exports, and recruitment changes. Modifications and deletions are blocked by Firestore rules.
          </p>
        </div>
        <button
          onClick={apply}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#D9C8FF] text-xs font-semibold text-[#211B35] hover:bg-[#F3EEFF] self-start cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Logs
        </button>
      </div>

      <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#77718B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') apply(); }}
            placeholder="Search by actor email, event ID, action, target, or reason…"
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs text-[#211B35]"
          />
        </div>
        <select
          value={resultFilter}
          onChange={(e) => {
            setResultFilter(e.target.value);
            onRefresh('all', e.target.value, search.trim());
          }}
          className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs text-[#211B35]"
        >
          <option value="all">All Results</option>
          <option value="success">Success</option>
          <option value="denied">Denied</option>
          <option value="failed">Failed</option>
        </select>
        <button
          onClick={apply}
          className="h-10 px-4 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer"
        >
          Filter
        </button>
      </div>

      <div className="rounded-2xl bg-white border border-[#7050D8]/12 divide-y divide-[#7050D8]/8">
        {logs.map((entry) => {
          const outcome = entry.result || 'success';
          const outcomeColor =
            outcome === 'denied' || outcome === 'failed' ? 'text-[#B91C1C]' : 'text-[#15803D]';
          return (
            <div key={entry.id} className="p-4 sm:px-5 space-y-1 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <p className="font-semibold text-[#211B35]">
                  {entry.action} — {entry.summary}
                </p>
                <span className="font-mono-num text-[#77718B] whitespace-nowrap">
                  {formatAuditTime(entry.createdAt)}
                </span>
              </div>
              <p className="text-[#77718B]">
                <span className="font-mono-num">{entry.id}</span>
                {' · '}
                {entry.actorEmail}
                {entry.actorRole ? ` (${entry.actorRole})` : ''}
                {' · '}
                {entry.targetCollection}/{entry.targetId}
                {' · '}
                <span className={`font-semibold capitalize ${outcomeColor}`}>{outcome}</span>
              </p>
              {entry.reason && (
                <p className="text-[#211B35]/80">Reason: {entry.reason}</p>
              )}
            </div>
          );
        })}
        {logs.length === 0 && (
          <div className="p-10 text-center text-xs text-[#77718B]">
            <History className="w-6 h-6 text-[#D9C8FF] mx-auto mb-2" />
            {loading ? 'Loading immutable audit logs…' : 'No audit log entries recorded yet.'}
          </div>
        )}
      </div>
    </div>
  );
};
