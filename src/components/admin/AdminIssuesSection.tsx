import React, { useState } from 'react';
import { MessageSquareWarning, RefreshCw } from 'lucide-react';
import type { ReportedIssue } from '../../types/govcareer';

interface AdminIssuesSectionProps {
  issues: ReportedIssue[];
  loading: boolean;
  onRefresh: () => void;
  onUpdateIssue: (issueId: string, status: ReportedIssue['status'], adminNotes: string) => Promise<void>;
}

export const AdminIssuesSection: React.FC<AdminIssuesSectionProps> = ({
  issues,
  loading,
  onRefresh,
  onUpdateIssue,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState<ReportedIssue['status']>('reviewing');
  const [saving, setSaving] = useState(false);

  const selected = issues.find((i) => i.id === selectedId) || null;

  const openIssue = (issue: ReportedIssue) => {
    setSelectedId(issue.id);
    setStatusDraft(issue.status);
    setNotesDraft(issue.adminNotes || '');
  };

  const handleSave = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await onUpdateIssue(selected.id, statusDraft, notesDraft);
      setSelectedId(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#211B35]">User-Reported Issues</h2>
          <p className="text-xs text-[#77718B]">
            Review candidate-reported bugs, recruitment data discrepancies, or security concerns.
          </p>
        </div>
        <button
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#D9C8FF] text-xs font-semibold text-[#211B35] hover:bg-[#F3EEFF] self-start cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Issues
        </button>
      </div>

      <div className="rounded-2xl bg-white border border-[#7050D8]/12 divide-y divide-[#7050D8]/8">
        {issues.map((issue) => (
          <div key={issue.id} className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="min-w-0 space-y-1">
              <p className="font-semibold text-[#211B35]">{issue.subject}</p>
              <p className="text-[#77718B]">
                {issue.reporterEmail} · {issue.category.replace('_', ' ')} ·{' '}
                <span className="font-semibold capitalize text-[#7050D8]">{issue.status}</span>
                {issue.targetId ? ` · Target: ${issue.targetId}` : ''}
              </p>
              <p className="text-[#211B35]/80 line-clamp-2">{issue.description}</p>
            </div>
            <button
              onClick={() => openIssue(issue)}
              className="px-3.5 py-2 rounded-xl bg-[#F3EEFF] hover:bg-[#E7DEFF] text-[#7050D8] font-semibold whitespace-nowrap self-start sm:self-center cursor-pointer"
            >
              Review
            </button>
          </div>
        ))}
        {issues.length === 0 && (
          <div className="p-10 text-center text-xs text-[#77718B]">
            <MessageSquareWarning className="w-6 h-6 text-[#D9C8FF] mx-auto mb-2" />
            {loading ? 'Loading reported issues…' : 'No user-reported issues are waiting for review.'}
          </div>
        )}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#211B35]/45 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white border border-[#D9C8FF] p-6 shadow-2xl space-y-4">
            <div>
              <h3 className="font-display text-lg font-bold text-[#211B35]">{selected.subject}</h3>
              <p className="text-xs text-[#77718B] mt-0.5">
                Reported by {selected.reporterEmail} · {selected.category.replace('_', ' ')}
              </p>
            </div>
            <p className="text-xs text-[#211B35] leading-relaxed bg-[#FAF9FD] rounded-xl p-3 border border-[#7050D8]/10">
              {selected.description}
            </p>
            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1">Resolution Status</label>
              <select
                value={statusDraft}
                onChange={(e) => setStatusDraft(e.target.value as ReportedIssue['status'])}
                className="w-full h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/20 text-xs text-[#211B35]"
              >
                <option value="open">Open</option>
                <option value="reviewing">Reviewing</option>
                <option value="resolved">Resolved</option>
                <option value="dismissed">Dismissed</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1">Administrative Notes</label>
              <textarea
                rows={3}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Document findings or corrective action…"
                className="w-full p-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/20 text-xs text-[#211B35]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setSelectedId(null)}
                className="px-4 py-2 rounded-xl bg-[#FAF9FD] text-xs font-semibold text-[#77718B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-5 py-2 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Update Issue'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
