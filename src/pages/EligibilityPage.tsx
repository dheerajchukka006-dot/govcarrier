import React, { useMemo, useState } from 'react';
import { CheckCircle2, Info, Loader2, Save, Sparkles, XCircle } from 'lucide-react';
import { EDUCATION_STREAMS, QUALIFICATIONS } from '../data/indianCatalog';
import { calculateDetailedAge, CATEGORY_AGE_RELAXATION, evaluateEligibility } from '../lib/eligibility';
import type { Recruitment, ReservationCategory, UserProfile } from '../types/govcareer';

interface EligibilityPageProps {
  recruitments: Recruitment[];
  profile: UserProfile | null;
  onSaveProfile: ((patch: Partial<UserProfile>) => Promise<void>) | null;
  onOpenRecruitment: (rec: Recruitment) => void;
}

export const EligibilityPage: React.FC<EligibilityPageProps> = ({
  recruitments,
  profile,
  onSaveProfile,
  onOpenRecruitment,
}) => {
  const [qualification, setQualification] = useState(profile?.highestQualification || 'Graduate');
  const [stream, setStream] = useState(profile?.stream || 'Any Stream');
  const [dob, setDob] = useState(profile?.dob || '');
  const [category, setCategory] = useState<ReservationCategory>(profile?.category || 'UR');
  const [marksPercent, setMarksPercent] = useState(
    typeof profile?.marksPercent === 'number' ? String(profile.marksPercent) : ''
  );
  const [experienceYears, setExperienceYears] = useState(
    typeof profile?.experienceYears === 'number' ? String(profile.experienceYears) : '0'
  );
  const [cutoffDate, setCutoffDate] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  const candidateSnapshot: Partial<UserProfile> = {
    highestQualification: qualification,
    stream,
    dob,
    category,
    marksPercent: marksPercent === '' ? undefined : Number(marksPercent),
    experienceYears: experienceYears === '' ? 0 : Number(experienceYears),
  };

  const ageBreakdown = useMemo(
    () => (dob && cutoffDate ? calculateDetailedAge(dob, cutoffDate) : null),
    [dob, cutoffDate]
  );

  const evaluations = useMemo(
    () =>
      recruitments.map((rec) => ({
        rec,
        result: evaluateEligibility(candidateSnapshot, rec),
      })),
    [recruitments, qualification, stream, dob, category, marksPercent, experienceYears]
  );

  const eligibleCount = evaluations.filter((e) => e.result.status === 'eligible').length;
  const potentialCount = evaluations.filter((e) => e.result.status === 'potentially_eligible').length;

  const handleSaveToProfile = async () => {
    if (!onSaveProfile) return;
    setSaving(true);
    setSavedMsg('');
    try {
      await onSaveProfile({
        highestQualification: qualification,
        stream,
        dob,
        category,
        marksPercent: marksPercent === '' ? undefined : Number(marksPercent),
        experienceYears: Number(experienceYears) || 0,
      });
      setSavedMsg('Eligibility profile saved to your account.');
    } catch {
      setSavedMsg('Could not save profile. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
      <div className="max-w-3xl mb-10">
        <p className="text-xs font-semibold text-[#7050D8]">Rule-Based Verification Engine</p>
        <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-[#211B35] tracking-tight">
          Check Your Government Exam Eligibility
        </h1>
        <p className="mt-2 text-sm text-[#77718B] leading-relaxed">
          Deterministic rules evaluate your qualification rank, marks percentage, exact age on official cutoff dates, standard category relaxation, and experience — without generative AI guesswork.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Candidate Criteria Form */}
        <div className="lg:col-span-5 glass-panel rounded-3xl p-6 sm:p-7 space-y-4">
          <h2 className="font-display text-lg font-bold text-[#211B35]">Candidate Parameters</h2>

          <div>
            <label className="block text-xs font-semibold text-[#211B35] mb-1.5">Highest Qualification</label>
            <select
              value={qualification}
              onChange={(e) => setQualification(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
            >
              {QUALIFICATIONS.map((q) => (
                <option key={q.value} value={q.value}>{q.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#211B35] mb-1.5">Educational Stream / Subject</label>
            <select
              value={stream}
              onChange={(e) => setStream(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
            >
              {EDUCATION_STREAMS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1.5">Date of Birth</label>
              <input
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1.5">Category Relaxation</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ReservationCategory)}
                className="w-full h-11 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
              >
                <option value="UR">UR (General — +0 yrs)</option>
                <option value="EWS">EWS (+0 yrs)</option>
                <option value="OBC">OBC-NCL (std +3 yrs)</option>
                <option value="SC">SC (std +5 yrs)</option>
                <option value="ST">ST (std +5 yrs)</option>
                <option value="PwBD">PwBD (std +10 yrs)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1.5">Marks / Percentage</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.1"
                value={marksPercent}
                onChange={(e) => setMarksPercent(e.target.value)}
                placeholder="e.g. 68"
                className="w-full h-11 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1.5">Experience (Years)</label>
              <input
                type="number"
                min={0}
                max={40}
                value={experienceYears}
                onChange={(e) => setExperienceYears(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#7050D8]/12">
            <label className="block text-xs font-semibold text-[#211B35] mb-1.5">Age Reference / Cutoff Date</label>
            <input
              type="date"
              value={cutoffDate}
              onChange={(e) => setCutoffDate(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
            />
            {ageBreakdown && (
              <div className="mt-3 p-3.5 rounded-xl bg-[#F3EEFF] text-xs text-[#211B35]">
                Exact age on {cutoffDate}:{' '}
                <strong className="font-mono-num text-[#7050D8]">
                  {ageBreakdown.years} yrs, {ageBreakdown.months} mos, {ageBreakdown.days} days
                </strong>
                {CATEGORY_AGE_RELAXATION[category] > 0 && (
                  <p className="text-[#77718B] mt-1">
                    Standard upper-age relaxation reference for {category}: +{CATEGORY_AGE_RELAXATION[category]} years (confirm per notification).
                  </p>
                )}
              </div>
            )}
          </div>

          {onSaveProfile && (
            <button
              onClick={handleSaveToProfile}
              disabled={saving}
              className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl cta-violet text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving…' : 'Save to Candidate Profile'}
            </button>
          )}
          {savedMsg && <p className="text-xs font-semibold text-[#7050D8]">{savedMsg}</p>}
        </div>

        {/* Results Panel */}
        <div className="lg:col-span-7 space-y-5">
          <div className="grid grid-cols-3 gap-3">
            <div className="elevated-card rounded-2xl p-4">
              <p className="text-xs text-[#77718B]">Evaluated</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#211B35] font-mono-num">
                {evaluations.length}
              </p>
            </div>
            <div className="elevated-card rounded-2xl p-4">
              <p className="text-xs text-[#77718B]">Eligible</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#15803D] font-mono-num">
                {eligibleCount}
              </p>
            </div>
            <div className="elevated-card rounded-2xl p-4">
              <p className="text-xs text-[#77718B]">Potential</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#7050D8] font-mono-num">
                {potentialCount}
              </p>
            </div>
          </div>

          {evaluations.length > 0 ? (
            <div className="space-y-4">
              {evaluations.map(({ rec, result }) => (
                <div
                  key={rec.id}
                  onClick={() => onOpenRecruitment(rec)}
                  className="elevated-card rounded-2xl p-5 cursor-pointer"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#77718B]">{rec.orgName} · {rec.category}</p>
                      <h3 className="text-base font-bold text-[#211B35] mt-0.5">{rec.title}</h3>
                    </div>
                    <span
                      className={`text-xs font-bold whitespace-nowrap ${
                        result.status === 'eligible'
                          ? 'text-[#15803D]'
                          : result.status === 'not_eligible'
                          ? 'text-[#B91C1C]'
                          : 'text-[#7050D8]'
                      }`}
                    >
                      {result.status === 'eligible'
                        ? 'Eligible'
                        : result.status === 'potentially_eligible'
                        ? 'Potentially eligible'
                        : result.status === 'not_eligible'
                        ? 'Not eligible'
                        : 'More info needed'}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#77718B]">{result.summary}</p>
                  <div className="mt-3 pt-3 border-t border-[#7050D8]/10 space-y-1.5">
                    {result.checks.map((chk) => (
                      <div key={chk.criterion} className="flex items-start gap-2 text-xs">
                        {chk.passed === true ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0 mt-0.5" />
                        ) : chk.passed === false ? (
                          <XCircle className="w-3.5 h-3.5 text-[#B91C1C] shrink-0 mt-0.5" />
                        ) : (
                          <Info className="w-3.5 h-3.5 text-[#7050D8] shrink-0 mt-0.5" />
                        )}
                        <span className="text-[#211B35]">
                          <strong>{chk.criterion}:</strong> <span className="text-[#77718B]">{chk.detail}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                  <EligibilityAiExplainButton
                    recTitle={rec.title}
                    orgName={rec.orgName}
                    status={
                      result.status === 'eligible'
                        ? 'eligible'
                        : result.status === 'not_eligible'
                        ? 'not_eligible'
                        : result.status === 'potentially_eligible'
                        ? 'potential'
                        : 'needs_verification'
                    }
                    reasons={result.checks.map((c) => `${c.criterion}: ${c.detail}`)}
                    requirements={{
                      minQualification: rec.minQualification,
                      qualificationDetail: rec.qualificationDetail,
                      minAge: rec.minAge,
                      maxAge: rec.maxAge,
                      minMarksPercent: rec.minMarksPercent,
                      experienceYears: rec.experienceYears,
                      ageCutoffDate: rec.ageCutoffDate,
                    }}
                    candidate={{
                      qualification,
                      stream,
                      marksPercent: marksPercent === '' ? undefined : Number(marksPercent),
                      category,
                      ageLabel: ageBreakdown
                        ? `${ageBreakdown.years} yrs, ${ageBreakdown.months} mos, ${ageBreakdown.days} days`
                        : undefined,
                      experienceYears: Number(experienceYears) || 0,
                    }}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="elevated-card rounded-3xl p-8 text-center">
              <h3 className="text-base font-bold text-[#211B35]">No published notices to evaluate yet</h3>
              <p className="mt-2 text-sm text-[#77718B] max-w-md mx-auto">
                Your exact age breakdown is active on the left. As soon as official recruitment notifications are verified and published, every match is scored deterministically right here.
              </p>
            </div>
          )}

          <p className="text-xs text-[#77718B] leading-relaxed">
            Disclaimer: Final eligibility is determined solely by the recruiting authority in accordance with its published official notification.
          </p>
        </div>
      </div>
    </div>
  );
};

interface EligibilityAiExplainButtonProps {
  recTitle: string;
  orgName: string;
  status: 'eligible' | 'not_eligible' | 'needs_verification' | 'potential';
  reasons: string[];
  requirements: Record<string, unknown>;
  candidate: Record<string, unknown>;
}

const EligibilityAiExplainButton: React.FC<EligibilityAiExplainButtonProps> = ({
  recTitle,
  orgName,
  status,
  reasons,
  requirements,
  candidate,
}) => {
  const [loading, setLoading] = useState(false);
  const [explanation, setExplanation] = useState('');
  const [error, setError] = useState('');

  const handleExplain = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/ai/eligibility-explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recruitmentTitle: recTitle,
          orgName,
          deterministicStatus: status,
          reasons,
          requirements,
          candidate,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to generate explanation.');
      setExplanation(data.explanation || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to explain eligibility.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-3 pt-2.5 border-t border-[#7050D8]/10" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={handleExplain}
        disabled={loading}
        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#7050D8] hover:underline cursor-pointer disabled:opacity-60"
      >
        {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
        {loading ? 'Explaining with Gemini…' : 'Explain this result with AI'}
      </button>
      {error && <p className="mt-1.5 text-[11px] text-[#B91C1C]">{error}</p>}
      {explanation && (
        <div className="mt-2 rounded-xl bg-[#F3EEFF]/55 border border-[#D9C8FF] p-3 text-xs text-[#211B35] whitespace-pre-wrap leading-relaxed">
          {explanation}
          <p className="mt-2 text-[10px] text-[#77718B]">
            AI-generated explanation only — never overrides the deterministic rule check above.
          </p>
        </div>
      )}
    </div>
  );
};
