import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileText,
  Info,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { evaluateEligibility } from '../lib/eligibility';
import { computeLifecycleState } from '../lib/lifecycle';
import type { Recruitment, UserProfile } from '../types/govcareer';

interface DetailPageProps {
  recruitment: Recruitment;
  isSaved: boolean;
  profile: UserProfile | null;
  onBack: () => void;
  onToggleSave: (rec: Recruitment) => void;
  onTrackApplication: (rec: Recruitment) => Promise<void>;
  onGoEligibility: () => void;
}

export const DetailPage: React.FC<DetailPageProps> = ({
  recruitment,
  isSaved,
  profile,
  onBack,
  onToggleSave,
  onTrackApplication,
  onGoEligibility,
}) => {
  const [tracking, setTracking] = useState(false);
  const [trackedMsg, setTrackedMsg] = useState<string | null>(null);

  const eligibility = useMemo(() => {
    return evaluateEligibility(profile || {}, recruitment);
  }, [profile, recruitment]);

  const lifecycle = useMemo(() => computeLifecycleState(recruitment), [recruitment]);

  const handleTrack = async () => {
    setTracking(true);
    setTrackedMsg(null);
    try {
      await onTrackApplication(recruitment);
      setTrackedMsg('Added to your Application Tracker.');
    } catch (e) {
      setTrackedMsg(e instanceof Error ? e.message : 'Sign in to track applications.');
    } finally {
      setTracking(false);
    }
  };

  const rows = [
    { label: 'Organisation', value: recruitment.orgName },
    { label: 'Post Name', value: recruitment.postName || recruitment.title },
    { label: 'Advertisement Number', value: recruitment.advtNo || 'Not specified' },
    { label: 'Category', value: recruitment.category },
    { label: 'Jurisdiction / State', value: recruitment.locationText || recruitment.state || (recruitment.jurisdiction === 'central' ? 'All India (Central)' : 'State') },
    { label: 'Total Vacancies', value: recruitment.vacancies ? recruitment.vacancies.toLocaleString('en-IN') : recruitment.vacanciesText || 'Refer official PDF' },
    { label: 'Minimum Qualification', value: recruitment.minQualification || 'Refer official PDF' },
    { label: 'Qualification Detail', value: recruitment.qualificationDetail || 'Refer official notification' },
    { label: 'Minimum Marks', value: recruitment.minMarksPercent ? `${recruitment.minMarksPercent}%` : 'Not specified' },
    { label: 'Age Limit', value: (recruitment.minAge || recruitment.maxAge) ? `${recruitment.minAge ?? '—'} to ${recruitment.maxAge ?? '—'} years` : 'Refer official PDF' },
    { label: 'Age Cutoff Date', value: recruitment.ageCutoffDate || 'Refer official PDF' },
    { label: 'Category Relaxation', value: recruitment.ageRelaxationNote || 'Standard govt rules per notice' },
    { label: 'Experience Required', value: recruitment.experienceYears ? `${recruitment.experienceYears} year(s)` : 'Freshers / Not specified' },
    { label: 'Pay Level / Salary', value: [recruitment.payLevel, recruitment.salaryLabel].filter(Boolean).join(' · ') || 'As notified' },
    { label: 'Application Fee', value: recruitment.applicationFee || 'Refer official PDF' },
    { label: 'Application Start', value: recruitment.startDate || 'Not specified' },
    ...(lifecycle.deadlineExtended && lifecycle.originalDeadline
      ? [{ label: 'Original Deadline', value: lifecycle.originalDeadline }]
      : []),
    {
      label: lifecycle.deadlineExtended ? 'Extended Effective Deadline (IST)' : 'Effective Deadline (IST)',
      value: lifecycle.effectiveDeadline || 'Refer official notice',
    },
    ...(recruitment.publicationDate ? [{ label: 'Publication Date', value: recruitment.publicationDate }] : []),
    ...(recruitment.lastVerifiedAt ? [{ label: 'Last Verified At', value: recruitment.lastVerifiedAt }] : []),
    ...(recruitment.sourceStatus ? [{ label: 'Source Status', value: recruitment.sourceStatus.replace('_', ' ') }] : []),
    { label: 'Examination Schedule', value: recruitment.examDate || 'To be announced' },
    { label: 'Selection Process', value: recruitment.selectionProcess || 'Refer official notification' },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#77718B] hover:text-[#7050D8] mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to listings
      </button>

      {/* Top Banner Card */}
      <div className="lavender-atmosphere rounded-3xl p-6 sm:p-8 lg:p-10 border border-[#D9C8FF] shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#7050D8] font-semibold">
              <ShieldCheck className="w-4 h-4" />
              <span>{lifecycle.statusLabel}</span>
              <span aria-hidden="true" className="text-[#B69AFF]">·</span>
              <span className="text-[#77718B] font-medium">{recruitment.orgName}</span>
              {recruitment.advtNo && (
                <>
                  <span aria-hidden="true" className="text-[#B69AFF]">·</span>
                  <span className="text-[#77718B] font-mono-num">Advt {recruitment.advtNo}</span>
                </>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-[#211B35] leading-tight">
              {recruitment.title}
            </h1>
            <p className="text-sm text-[#77718B]">
              {recruitment.category} · {recruitment.state || 'All India'}
              {recruitment.extractedByAI ? ' · Reviewed from official text' : ''}
            </p>
            {(lifecycle.isArchived || lifecycle.isClosingSoon || lifecycle.deadlineExtended) && (
              <p
                className={`text-xs font-semibold ${
                  lifecycle.isArchived
                    ? 'text-[#B91C1C]'
                    : lifecycle.isClosingSoon
                    ? 'text-[#B91C1C]'
                    : 'text-[#B45309]'
                }`}
              >
                {lifecycle.reason}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              onClick={() => onToggleSave(recruitment)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                isSaved
                  ? 'bg-[#7050D8] text-white border-[#7050D8]'
                  : 'bg-white text-[#211B35] border-[#D9C8FF] hover:bg-[#F3EEFF]'
              }`}
            >
              {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
              {isSaved ? 'Saved' : 'Save'}
            </button>
            <button
              onClick={handleTrack}
              disabled={tracking}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#211B35] border border-[#D9C8FF] hover:bg-[#F3EEFF] text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              <ClipboardCheck className="w-4 h-4 text-[#7050D8]" />
              {tracking ? 'Adding…' : 'Track Application'}
            </button>
            {recruitment.officialApplyUrl && (
              <a
                href={recruitment.officialApplyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl cta-violet text-white text-sm font-semibold"
              >
                Official Apply Link
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
        </div>
        {trackedMsg && (
          <p className="mt-4 text-xs font-semibold text-[#7050D8]">{trackedMsg}</p>
        )}
      </div>

      {/* Main Content Split */}
      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Structured Specification Table */}
        <div className="lg:col-span-8 elevated-card rounded-3xl p-6 sm:p-8">
          {recruitment.summary && (
            <div className="mb-6 pb-5 border-b border-[#7050D8]/12">
              <h2 className="font-display text-lg font-bold text-[#211B35] mb-2">Notification Summary</h2>
              <p className="text-sm text-[#211B35]/90 leading-relaxed">{recruitment.summary}</p>
            </div>
          )}
          <h2 className="font-display text-xl font-bold text-[#211B35] mb-5">
            Recruitment Specifications
          </h2>
          <dl className="divide-y divide-[#7050D8]/10">
            {rows.map((row) => (
              <div key={row.label} className="py-3.5 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
                <dt className="text-xs font-semibold text-[#77718B]">{row.label}</dt>
                <dd className="sm:col-span-2 text-sm text-[#211B35] font-medium">{row.value}</dd>
              </div>
            ))}
          </dl>

          {/* Official Links Section */}
          <div className="mt-8 pt-6 border-t border-[#7050D8]/12 flex flex-wrap gap-3">
            <a
              href={recruitment.officialPageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F3EEFF] hover:bg-[#E7DEFF] text-[#7050D8] text-sm font-semibold"
            >
              <ExternalLink className="w-4 h-4" />
              Official Recruitment Page
            </a>
            {recruitment.officialPdfUrl && (
              <a
                href={recruitment.officialPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#D9C8FF] hover:bg-[#FAF9FD] text-[#211B35] text-sm font-semibold"
              >
                <FileText className="w-4 h-4 text-[#7050D8]" />
                Official Notification PDF
              </a>
            )}
          </div>
          {recruitment.sourceNote && (
            <p className="mt-4 text-xs text-[#77718B] leading-relaxed">
              Source verification note: {recruitment.sourceNote}
            </p>
          )}
          {recruitment.amendmentHistory && recruitment.amendmentHistory.length > 0 && (
            <div className="mt-6 pt-5 border-t border-[#7050D8]/12">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#7050D8] mb-2.5">
                Amendment & Deadline History
              </h3>
              <ul className="space-y-1.5 text-xs text-[#211B35]">
                {recruitment.amendmentHistory.map((item, idx) => (
                  <li key={`${idx}-${item.slice(0, 16)}`} className="leading-relaxed">
                    • {item}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Right Eligibility Panel */}
        <aside className="lg:col-span-4 space-y-5">
          <div className="elevated-card rounded-3xl p-6">
            <h3 className="font-display text-lg font-bold text-[#211B35]">
              Your Eligibility Check
            </h3>
            <p
              className={`mt-2 text-sm font-bold ${
                eligibility.status === 'eligible'
                  ? 'text-[#15803D]'
                  : eligibility.status === 'not_eligible'
                  ? 'text-[#B91C1C]'
                  : 'text-[#7050D8]'
              }`}
            >
              {eligibility.status === 'eligible'
                ? 'Eligible (Preliminary)'
                : eligibility.status === 'potentially_eligible'
                ? 'Potentially Eligible'
                : eligibility.status === 'not_eligible'
                ? 'Not Eligible'
                : 'Profile Information Needed'}
            </p>
            <p className="mt-1 text-xs text-[#77718B] leading-relaxed">{eligibility.summary}</p>

            <ul className="mt-4 space-y-3">
              {eligibility.checks.map((c) => (
                <li key={c.criterion} className="flex items-start gap-2.5 text-xs">
                  {c.passed === true ? (
                    <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                  ) : c.passed === false ? (
                    <XCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
                  ) : (
                    <Info className="w-4 h-4 text-[#7050D8] shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="font-semibold text-[#211B35]">{c.criterion}</p>
                    <p className="text-[#77718B] mt-0.5 leading-relaxed">{c.detail}</p>
                  </div>
                </li>
              ))}
            </ul>

            <button
              onClick={onGoEligibility}
              className="mt-5 w-full py-2.5 rounded-xl bg-[#F3EEFF] hover:bg-[#E7DEFF] text-[#7050D8] text-xs font-semibold cursor-pointer"
            >
              Open Full Eligibility Checker
            </button>
            <p className="mt-3 text-[11px] text-[#77718B] leading-relaxed">
              {eligibility.disclaimer}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
};
