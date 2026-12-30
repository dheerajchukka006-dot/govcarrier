import type { Recruitment, VerificationStatus } from '../types/govcareer';

export const INDIA_TIMEZONE = 'Asia/Kolkata';

export interface LifecycleEvaluation {
  effectiveDeadline: string | null;
  originalDeadline: string | null;
  deadlineExtended: boolean;
  daysRemaining: number | null;
  computedStatus: VerificationStatus;
  isActive: boolean;
  isClosingSoon: boolean;
  isArchived: boolean;
  statusLabel: string;
  reason: string;
}

export interface ExpiryTransition {
  id: string;
  title: string;
  previousStatus: VerificationStatus;
  nextStatus: VerificationStatus;
  effectiveDeadline: string;
  daysRemaining: number | null;
  reason: string;
}

/**
 * Returns the current calendar date (YYYY-MM-DD) in IST (Asia/Kolkata).
 */
export function getTodayIST(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: INDIA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

/**
 * Safely parses a YYYY-MM-DD string into UTC midnight milliseconds for exact calendar day math.
 */
function parseDateKey(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return Date.UTC(year, month - 1, day);
}

/**
 * Always resolves the active application closing date.
 * If an official deadline extension exists, effectiveDeadline takes precedence over deadline/originalDeadline.
 */
export function getEffectiveDeadline(rec: Partial<Recruitment>): string | null {
  const candidate = rec.effectiveDeadline || rec.deadline || rec.originalDeadline || '';
  return candidate.trim() ? candidate.trim() : null;
}

export function getDaysRemainingIST(deadlineStr?: string | null, referenceDateIST?: string): number | null {
  const deadlineMs = parseDateKey(deadlineStr);
  if (deadlineMs === null) return null;
  const refMs = parseDateKey(referenceDateIST || getTodayIST());
  if (refMs === null) return null;
  return Math.round((deadlineMs - refMs) / (24 * 60 * 60 * 1000));
}

/**
 * Deterministic lifecycle & expiry state calculation for a recruitment record in IST.
 * Never deletes expired records — classifies them as archived so history remains preserved.
 */
export function computeLifecycleState(
  rec: Partial<Recruitment>,
  referenceDateIST?: string
): LifecycleEvaluation {
  const todayIST = referenceDateIST || getTodayIST();
  const effectiveDeadline = getEffectiveDeadline(rec);
  const originalDeadline = rec.originalDeadline?.trim() || (rec.deadline?.trim() || null);
  const deadlineExtended = Boolean(
    rec.deadlineExtended ||
      (rec.effectiveDeadline &&
        rec.originalDeadline &&
        rec.effectiveDeadline.trim() !== rec.originalDeadline.trim())
  );
  const daysRemaining = getDaysRemainingIST(effectiveDeadline, todayIST);
  const storedStatus = (rec.verificationStatus || 'published') as VerificationStatus;

  // Non-public drafts remain in review queue
  if (storedStatus === 'pending_review') {
    return {
      effectiveDeadline,
      originalDeadline,
      deadlineExtended,
      daysRemaining,
      computedStatus: 'pending_review',
      isActive: false,
      isClosingSoon: false,
      isArchived: false,
      statusLabel: 'Awaiting review',
      reason: 'Draft awaiting administrator verification.',
    };
  }

  // Cancelled notices are never active
  if (storedStatus === 'cancelled') {
    return {
      effectiveDeadline,
      originalDeadline,
      deadlineExtended,
      daysRemaining,
      computedStatus: 'cancelled',
      isActive: false,
      isClosingSoon: false,
      isArchived: true,
      statusLabel: 'Cancelled',
      reason: 'Recruitment cancelled by official authority notice.',
    };
  }

  // If effective deadline has passed in IST -> automatically mark expired (archived)
  if (daysRemaining !== null && daysRemaining < 0) {
    return {
      effectiveDeadline,
      originalDeadline,
      deadlineExtended,
      daysRemaining,
      computedStatus: 'expired',
      isActive: false,
      isClosingSoon: false,
      isArchived: true,
      statusLabel: 'Expired',
      reason: `Application window closed on ${effectiveDeadline} (IST). Retained in historical archive.`,
    };
  }

  // If manually closed/expired AND no future extended deadline overrides it
  if (
    (storedStatus === 'closed' || storedStatus === 'expired') &&
    (daysRemaining === null || daysRemaining < 0)
  ) {
    return {
      effectiveDeadline,
      originalDeadline,
      deadlineExtended,
      daysRemaining,
      computedStatus: storedStatus,
      isActive: false,
      isClosingSoon: false,
      isArchived: true,
      statusLabel: storedStatus === 'closed' ? 'Closed' : 'Expired',
      reason: 'Archived recruitment notice.',
    };
  }

  // Active window with 0..7 days remaining -> closing soon
  if (daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 7) {
    return {
      effectiveDeadline,
      originalDeadline,
      deadlineExtended,
      daysRemaining,
      computedStatus: 'closing_soon',
      isActive: true,
      isClosingSoon: true,
      isArchived: false,
      statusLabel: daysRemaining === 0 ? 'Closes today' : `Closing in ${daysRemaining}d`,
      reason: deadlineExtended
        ? `Extended deadline closes on ${effectiveDeadline} (IST).`
        : `Deadline closes on ${effectiveDeadline} (IST).`,
    };
  }

  // Active with official extended deadline (> 7 days remaining)
  if (deadlineExtended) {
    return {
      effectiveDeadline,
      originalDeadline,
      deadlineExtended: true,
      daysRemaining,
      computedStatus: 'amended',
      isActive: true,
      isClosingSoon: false,
      isArchived: false,
      statusLabel: 'Deadline extended',
      reason: `Extended from ${originalDeadline || 'previous date'} to ${effectiveDeadline} (IST).`,
    };
  }

  // Active open window
  return {
    effectiveDeadline,
    originalDeadline,
    deadlineExtended: false,
    daysRemaining,
    computedStatus: storedStatus === 'verified' ? 'verified' : 'published',
    isActive: true,
    isClosingSoon: false,
    isArchived: false,
    statusLabel: storedStatus === 'verified' ? 'Verified · Open' : 'Active',
    reason: effectiveDeadline
      ? `Open until ${effectiveDeadline} (IST).`
      : 'Open — refer official notification for closing date.',
  };
}

export function isActiveRecruitment(rec: Partial<Recruitment>, referenceDateIST?: string): boolean {
  return computeLifecycleState(rec, referenceDateIST).isActive;
}

export function isArchivedRecruitment(rec: Partial<Recruitment>, referenceDateIST?: string): boolean {
  return computeLifecycleState(rec, referenceDateIST).isArchived;
}

export function evaluateExpiryBatch(
  recs: Recruitment[],
  referenceDateIST?: string
): {
  todayIST: string;
  transitions: ExpiryTransition[];
  summary: {
    total: number;
    active: number;
    closingSoon: number;
    extended: number;
    expired: number;
    cancelled: number;
    pendingReview: number;
  };
} {
  const todayIST = referenceDateIST || getTodayIST();
  const transitions: ExpiryTransition[] = [];
  const summary = {
    total: recs.length,
    active: 0,
    closingSoon: 0,
    extended: 0,
    expired: 0,
    cancelled: 0,
    pendingReview: 0,
  };

  for (const rec of recs) {
    const state = computeLifecycleState(rec, todayIST);
    if (state.computedStatus === 'pending_review') summary.pendingReview += 1;
    else if (state.computedStatus === 'cancelled') summary.cancelled += 1;
    else if (state.isArchived) summary.expired += 1;
    else {
      summary.active += 1;
      if (state.isClosingSoon) summary.closingSoon += 1;
      if (state.deadlineExtended) summary.extended += 1;
    }

    if (
      rec.verificationStatus !== state.computedStatus &&
      rec.verificationStatus !== 'pending_review' &&
      rec.verificationStatus !== 'cancelled'
    ) {
      transitions.push({
        id: rec.id,
        title: rec.title,
        previousStatus: rec.verificationStatus,
        nextStatus: state.computedStatus,
        effectiveDeadline: state.effectiveDeadline || '',
        daysRemaining: state.daysRemaining,
        reason: state.reason,
      });
    }
  }

  return { todayIST, transitions, summary };
}
