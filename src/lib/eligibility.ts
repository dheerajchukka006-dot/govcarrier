import { QUALIFICATIONS } from '../data/indianCatalog';
import type { Recruitment, ReservationCategory, UserProfile } from '../types/govcareer';

export type EligibilityStatus =
  | 'eligible'
  | 'potentially_eligible'
  | 'not_eligible'
  | 'insufficient_info';

export interface EligibilityCheckItem {
  criterion: string;
  passed: boolean | null;
  detail: string;
}

export interface EligibilityResult {
  status: EligibilityStatus;
  summary: string;
  checks: EligibilityCheckItem[];
  missingFields: string[];
  disclaimer: string;
}

export const CATEGORY_AGE_RELAXATION: Record<ReservationCategory, number> = {
  UR: 0,
  EWS: 0,
  OBC: 3,
  SC: 5,
  ST: 5,
  PwBD: 10,
  '': 0,
};

function getQualificationRank(val?: string): number | null {
  if (!val) return null;
  const normalized = val.toLowerCase();
  const exact = QUALIFICATIONS.find((q) => q.value.toLowerCase() === normalized);
  if (exact) return exact.rank;
  if (normalized.includes('phd') || normalized.includes('doctor')) return 7;
  if (normalized.includes('post') || normalized.includes('m.tech') || normalized.includes('m.sc') || normalized.includes('mba') || normalized.includes('ma ')) return 6;
  if (normalized.includes('b.tech') || normalized.includes('b.e') || normalized.includes('engineer')) return 5.5;
  if (normalized.includes('mbbs') || normalized.includes('nurs') || normalized.includes('pharm')) return 5.5;
  if (normalized.includes('llb') || normalized.includes('law')) return 5.5;
  if (normalized.includes('grad') || normalized.includes('degree') || normalized.includes('bachelor') || normalized.includes('b.sc') || normalized.includes('b.com') || normalized.includes('b.a')) return 5;
  if (normalized.includes('diploma') || normalized.includes('polytechnic')) return 4;
  if (normalized.includes('iti') || normalized.includes('vocational')) return 3.5;
  if (normalized.includes('12') || normalized.includes('inter') || normalized.includes('hsc')) return 3;
  if (normalized.includes('10') || normalized.includes('matric') || normalized.includes('ssc')) return 2;
  if (normalized.includes('8')) return 1;
  return null;
}

export function calculateAgeOnDate(dobStr: string, cutoffStr?: string): number | null {
  if (!dobStr) return null;
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return null;
  const ref = cutoffStr ? new Date(cutoffStr) : new Date();
  if (Number.isNaN(ref.getTime())) return null;

  let years = ref.getFullYear() - dob.getFullYear();
  const m = ref.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && ref.getDate() < dob.getDate())) {
    years -= 1;
  }
  return years;
}

export function calculateDetailedAge(dobStr: string, cutoffStr: string) {
  const dob = new Date(dobStr);
  const cutoff = new Date(cutoffStr);
  if (Number.isNaN(dob.getTime()) || Number.isNaN(cutoff.getTime()) || cutoff < dob) {
    return null;
  }
  let years = cutoff.getFullYear() - dob.getFullYear();
  let months = cutoff.getMonth() - dob.getMonth();
  let days = cutoff.getDate() - dob.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonth = new Date(cutoff.getFullYear(), cutoff.getMonth(), 0);
    days += prevMonth.getDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years, months, days };
}

export function evaluateEligibility(
  candidate: Partial<UserProfile>,
  recruitment: Partial<Recruitment>
): EligibilityResult {
  const checks: EligibilityCheckItem[] = [];
  const missingFields: string[] = [];
  let hasFailure = false;
  let hasWarning = false;

  // 1. Qualification Check
  const reqQualRank = getQualificationRank(recruitment.minQualification);
  const candQualRank = getQualificationRank(candidate.highestQualification);
  if (recruitment.minQualification && reqQualRank !== null) {
    if (candQualRank === null) {
      missingFields.push('Highest qualification');
      checks.push({
        criterion: 'Educational qualification',
        passed: null,
        detail: `Required: ${recruitment.minQualification}. Please add your qualification to verify.`,
      });
    } else if (candQualRank >= reqQualRank) {
      checks.push({
        criterion: 'Educational qualification',
        passed: true,
        detail: `${candidate.highestQualification} meets minimum ${recruitment.minQualification}.`,
      });
    } else {
      hasFailure = true;
      checks.push({
        criterion: 'Educational qualification',
        passed: false,
        detail: `Requires ${recruitment.minQualification}, profile shows ${candidate.highestQualification}.`,
      });
    }
  } else {
    checks.push({
      criterion: 'Educational qualification',
      passed: null,
      detail: recruitment.qualificationDetail || 'Not specified in structured rule — verify official PDF.',
    });
    hasWarning = true;
  }

  // 2. Marks Check
  if (recruitment.minMarksPercent && recruitment.minMarksPercent > 0) {
    if (typeof candidate.marksPercent !== 'number') {
      missingFields.push('Percentage / marks');
      checks.push({
        criterion: 'Minimum marks',
        passed: null,
        detail: `Requires ${recruitment.minMarksPercent}%. Add marks % to confirm.`,
      });
    } else if (candidate.marksPercent >= recruitment.minMarksPercent) {
      checks.push({
        criterion: 'Minimum marks',
        passed: true,
        detail: `${candidate.marksPercent}% meets required ${recruitment.minMarksPercent}%.`,
      });
    } else {
      hasFailure = true;
      checks.push({
        criterion: 'Minimum marks',
        passed: false,
        detail: `${candidate.marksPercent}% is below minimum ${recruitment.minMarksPercent}%.`,
      });
    }
  }

  // 3. Age Check with Category Relaxation
  const hasAgeLimit = Boolean(recruitment.minAge || recruitment.maxAge);
  if (hasAgeLimit) {
    const age = candidate.dob ? calculateAgeOnDate(candidate.dob, recruitment.ageCutoffDate) : null;
    const cat = (candidate.category || 'UR') as ReservationCategory;
    const relaxation = CATEGORY_AGE_RELAXATION[cat] || 0;
    const effectiveMax = (recruitment.maxAge || 100) + relaxation;
    const minAge = recruitment.minAge || 14;

    if (age === null) {
      missingFields.push('Date of birth');
      checks.push({
        criterion: 'Age limit',
        passed: null,
        detail: `Age ${recruitment.minAge ?? '—'} to ${recruitment.maxAge ?? '—'} yrs (as of ${recruitment.ageCutoffDate || 'notification cutoff'}).`,
      });
    } else if (age >= minAge && age <= effectiveMax) {
      checks.push({
        criterion: 'Age limit',
        passed: true,
        detail: `Age ${age} yrs is within ${minAge}–${effectiveMax} yrs${relaxation > 0 ? ` (includes standard +${relaxation} yrs ${cat} relaxation — verify official notice)` : ''}.`,
      });
    } else {
      hasFailure = true;
      checks.push({
        criterion: 'Age limit',
        passed: false,
        detail: `Age ${age} yrs is outside ${minAge}–${effectiveMax} yrs${relaxation > 0 ? ` (with standard ${cat} relaxation)` : ''}.`,
      });
    }
  }

  // 4. Experience Check
  if (recruitment.experienceYears && recruitment.experienceYears > 0) {
    if (typeof candidate.experienceYears !== 'number') {
      missingFields.push('Years of experience');
      checks.push({
        criterion: 'Experience',
        passed: null,
        detail: `Requires ${recruitment.experienceYears}+ years of relevant experience.`,
      });
    } else if (candidate.experienceYears >= recruitment.experienceYears) {
      checks.push({
        criterion: 'Experience',
        passed: true,
        detail: `${candidate.experienceYears} yrs meets minimum ${recruitment.experienceYears} yrs.`,
      });
    } else {
      hasFailure = true;
      checks.push({
        criterion: 'Experience',
        passed: false,
        detail: `Requires ${recruitment.experienceYears} yrs; profile shows ${candidate.experienceYears} yrs.`,
      });
    }
  }

  let status: EligibilityStatus;
  let summary: string;

  if (hasFailure) {
    status = 'not_eligible';
    summary = 'Not eligible — one or more mandatory criteria are not met under the recorded official rules.';
  } else if (missingFields.length > 0) {
    status = 'insufficient_info';
    summary = `Insufficient information — add ${missingFields.join(', ')} to complete this rule-based check.`;
  } else if (hasWarning) {
    status = 'potentially_eligible';
    summary = 'Potentially eligible — recorded criteria pass; verify stream, physical, or domicile rules in the official PDF.';
  } else {
    status = 'eligible';
    summary = 'Eligible (preliminary) — meets all recorded qualification, marks, age, and experience rules.';
  }

  return {
    status,
    summary,
    checks,
    missingFields,
    disclaimer:
      'Deterministic rule-based preliminary check only (4-state: Eligible, Potentially Eligible, Not Eligible, Insufficient Information). Final eligibility is decided solely by the recruiting authority under the official notification.',
  };
}
