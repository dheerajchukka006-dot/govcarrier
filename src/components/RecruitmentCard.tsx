import React from 'react';
import { ArrowUpRight, Bookmark, BookmarkCheck, CheckCircle2 } from 'lucide-react';
import type { Recruitment } from '../types/govcareer';
import type { EligibilityResult } from '../lib/eligibility';
import { computeLifecycleState } from '../lib/lifecycle';

interface RecruitmentCardProps {
  recruitment: Recruitment;
  isSaved?: boolean;
  eligibility?: EligibilityResult | null;
  onOpen: (rec: Recruitment) => void;
  onToggleSave?: (rec: Recruitment) => void;
}

const STATUS_COLOR: Record<string, string> = {
  verified: 'text-[#15803D]',
  published: 'text-[#7050D8]',
  amended: 'text-[#B45309]',
  closing_soon: 'text-[#B91C1C]',
  closed: 'text-[#77718B]',
  expired: 'text-[#77718B]',
  cancelled: 'text-[#B91C1C]',
  pending_review: 'text-[#B45309]',
};

export const RecruitmentCard: React.FC<RecruitmentCardProps> = ({
  recruitment,
  isSaved = false,
  eligibility,
  onOpen,
  onToggleSave,
}) => {
  const lifecycle = computeLifecycleState(recruitment);
  const statusColor = STATUS_COLOR[lifecycle.computedStatus] || STATUS_COLOR.published;
  const initials = recruitment.orgName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <article
      onClick={() => onOpen(recruitment)}
      className="elevated-card rounded-2xl p-5 sm:p-6 cursor-pointer flex flex-col justify-between h-full group"
    >
      <div>
        {/* Top Row: Org Identity + Save Action */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#F3EEFF] text-[#7050D8] font-display font-bold text-xs flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#77718B] truncate">{recruitment.orgName}</p>
              <div className="flex items-center gap-1.5 text-[11px] text-[#77718B] mt-0.5">
                <span className={`font-semibold ${statusColor}`}>{lifecycle.statusLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{recruitment.state || (recruitment.jurisdiction === 'central' ? 'All India' : 'State')}</span>
              </div>
            </div>
          </div>

          {onToggleSave && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSave(recruitment);
              }}
              aria-label={isSaved ? 'Remove bookmark' : 'Save opportunity'}
              className={`min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                isSaved ? 'bg-[#F3EEFF] text-[#7050D8]' : 'text-[#77718B] hover:bg-[#FAF9FD] hover:text-[#7050D8]'
              }`}
            >
              {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
            </button>
          )}
        </div>

        {/* Title */}
        <h3 className="mt-4 text-base font-bold text-[#211B35] group-hover:text-[#7050D8] transition-colors line-clamp-2 leading-snug">
          {recruitment.title}
        </h3>

        {/* Clean unboxed metadata row */}
        <p className="mt-2 text-xs text-[#77718B] leading-relaxed">
          {recruitment.category}
          {recruitment.minQualification ? ` · ${recruitment.minQualification}` : ''}
          {recruitment.advtNo ? ` · Advt ${recruitment.advtNo}` : ''}
        </p>

        {/* Key metrics row */}
        <div className="mt-4 pt-4 border-t border-[#7050D8]/10 grid grid-cols-3 gap-3 text-left">
          <div>
            <p className="text-[11px] text-[#77718B]">Vacancies</p>
            <p className="mt-0.5 text-sm font-semibold text-[#211B35] font-mono-num">
              {recruitment.vacancies
                ? recruitment.vacancies.toLocaleString('en-IN')
                : recruitment.vacanciesText || 'See notice'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#77718B]">Pay / Scale</p>
            <p className="mt-0.5 text-sm font-semibold text-[#211B35] truncate">
              {recruitment.payLevel || recruitment.salaryLabel || 'As notified'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#77718B]">
              {lifecycle.deadlineExtended ? 'Extended Deadline' : 'Deadline'}
            </p>
            <p className="mt-0.5 text-sm font-semibold text-[#211B35] font-mono-num truncate">
              {lifecycle.effectiveDeadline || 'Open'}
            </p>
            {lifecycle.deadlineExtended && lifecycle.originalDeadline && (
              <p className="text-[10px] text-[#77718B] font-mono-num line-through truncate">
                {lifecycle.originalDeadline}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Footer line */}
      <div className="mt-4 pt-3 flex items-center justify-between gap-2 text-xs">
        {eligibility ? (
          <span
            className={`inline-flex items-center gap-1 font-semibold ${
              eligibility.status === 'eligible'
                ? 'text-[#15803D]'
                : eligibility.status === 'not_eligible'
                ? 'text-[#B91C1C]'
                : 'text-[#7050D8]'
            }`}
          >
            {eligibility.status === 'eligible' && <CheckCircle2 className="w-3.5 h-3.5" />}
            {eligibility.status === 'eligible'
              ? 'Eligible match'
              : eligibility.status === 'potentially_eligible'
              ? 'Potentially eligible'
              : eligibility.status === 'not_eligible'
              ? 'Criteria mismatch'
              : 'Complete profile to check'}
          </span>
        ) : (
          <span className="text-[#77718B]">View official details</span>
        )}
        <span className="inline-flex items-center gap-1 font-semibold text-[#7050D8] group-hover:translate-x-0.5 transition-transform">
          Details
          <ArrowUpRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </article>
  );
};
