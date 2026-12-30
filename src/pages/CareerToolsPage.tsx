import React, { useState } from 'react';
import { CheckCircle2, FileCheck2, FileText, Loader2, ShieldAlert, ShieldCheck, Sparkles, Wallet } from 'lucide-react';
import { SEVENTH_CPC_LEVELS } from '../data/indianCatalog';
import { checkRecruitmentAuthenticity, type AuthenticityReport } from '../lib/authenticity';

const DOCUMENT_CHECKLIST = [
  'Class 10th Certificate & Marksheet (DOB verification)',
  'Class 12th / Diploma / Graduation Degree & Marksheets',
  'Valid Government Photo ID (Aadhaar / PAN / Passport / Voter ID)',
  'Recent passport-size photograph & scanned signature per size spec',
  'Category Certificate (OBC-NCL / SC / ST / EWS) in prescribed GoI format',
  'Experience Certificate / NOC (if currently employed)',
  'PwBD Disability Certificate (where applicable)',
  'Domicile Certificate (for State PSC / local quota posts)',
];

export const CareerToolsPage: React.FC = () => {
  const [url, setUrl] = useState('');
  const [advtNo, setAdvtNo] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [asksForUpi, setAsksForUpi] = useState(false);
  const [report, setReport] = useState<AuthenticityReport | null>(null);
  const [checkedDocs, setCheckedDocs] = useState<Record<string, boolean>>({});

  const runCheck = (e: React.FormEvent) => {
    e.preventDefault();
    setReport(
      checkRecruitmentAuthenticity({
        url,
        advtNo,
        contactEmail,
        asksForDirectUpiFee: asksForUpi,
      })
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14 space-y-14">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold text-[#7050D8]">Career Utilities</p>
        <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-[#211B35] tracking-tight">
          Pay Matrix, Authenticity Checker & Checklist
        </h1>
        <p className="mt-2 text-sm text-[#77718B]">
          Reference tools for Indian government aspirants — official 7th CPC basic pay matrix levels, evidence-based notice verification checks, and application document readiness.
        </p>
      </div>

      {/* 7th CPC Pay Level Explorer */}
      <section className="elevated-card rounded-3xl overflow-hidden">
        <div className="p-6 sm:p-8 border-b border-[#7050D8]/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#F3EEFF] text-[#7050D8] flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-xl font-bold text-[#211B35]">
              7th CPC Official Pay Matrix Explorer
            </h2>
            <p className="text-xs text-[#77718B]">
              Displays official basic pay scale boundaries only (DA, HRA, and TA vary by city class and service rules).
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="bg-[#FAF9FD] text-xs font-semibold text-[#77718B]">
              <tr>
                <th className="py-3.5 px-6">Pay Level</th>
                <th className="py-3.5 px-4">Pre-Revised GP</th>
                <th className="py-3.5 px-4 text-right">Entry Basic (₹)</th>
                <th className="py-3.5 px-4 text-right">Max Cell (₹)</th>
                <th className="py-3.5 px-6">Typical Roles</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#7050D8]/10">
              {SEVENTH_CPC_LEVELS.map((row) => (
                <tr key={row.level} className="hover:bg-[#FAF9FD]">
                  <td className="py-3 px-6 font-semibold text-[#7050D8] whitespace-nowrap">{row.level}</td>
                  <td className="py-3 px-4 text-xs text-[#77718B] font-mono-num">{row.gradePay}</td>
                  <td className="py-3 px-4 text-right font-semibold text-[#211B35] font-mono-num">
                    ₹{row.entryBasic.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3 px-4 text-right text-[#77718B] font-mono-num">
                    ₹{row.maxBasic.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3 px-6 text-xs text-[#77718B]">{row.typicalRoles}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Authenticity Checker & Document Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form onSubmit={runCheck} className="lg:col-span-6 glass-panel rounded-3xl p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F3EEFF] text-[#7050D8] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#211B35]">Recruitment Authenticity Checker</h2>
              <p className="text-xs text-[#77718B]">Inspect URL and notice signals for common fraud indicators.</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#211B35] mb-1">Portal or Notice URL</label>
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://upsc.gov.in/..."
              className="w-full h-11 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1">Advertisement Number</label>
              <input
                type="text"
                value={advtNo}
                onChange={(e) => setAdvtNo(e.target.value)}
                placeholder="e.g. CEN 01/2026"
                className="w-full h-10 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1">Contact Email (optional)</label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="example@domain"
                className="w-full h-10 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-[#211B35] cursor-pointer">
            <input
              type="checkbox"
              checked={asksForUpi}
              onChange={(e) => setAsksForUpi(e.target.checked)}
              className="rounded border-[#D9C8FF] text-[#7050D8]"
            />
            Asks for fee transfer to a personal UPI ID or private bank account
          </label>

          <button
            type="submit"
            className="w-full h-11 rounded-xl cta-violet text-white text-sm font-semibold cursor-pointer"
          >
            Analyze Signals
          </button>

          {report && (
            <div className="mt-4 pt-4 border-t border-[#7050D8]/12 space-y-3">
              <p
                className={`text-sm font-bold inline-flex items-center gap-1.5 ${
                  report.verdict === 'official_pattern'
                    ? 'text-[#15803D]'
                    : report.verdict === 'caution'
                    ? 'text-[#B45309]'
                    : 'text-[#B91C1C]'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                {report.verdict === 'official_pattern'
                  ? 'Matches institutional domain patterns'
                  : report.verdict === 'caution'
                  ? 'Proceed with caution — verify independently'
                  : 'Suspicious indicators detected'}
              </p>
              <ul className="space-y-2 text-xs">
                {report.signals.map((sig) => (
                  <li key={sig.label} className="text-[#211B35]">
                    <span className="font-semibold">{sig.label}:</span>{' '}
                    <span className="text-[#77718B]">{sig.detail}</span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-[#77718B] leading-relaxed">{report.caveat}</p>
            </div>
          )}
        </form>

        {/* Document Checklist */}
        <div className="lg:col-span-6 elevated-card rounded-3xl p-6 sm:p-8">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-xl bg-[#F3EEFF] text-[#7050D8] flex items-center justify-center shrink-0">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#211B35]">Application Document Checklist</h2>
              <p className="text-xs text-[#77718B]">
                {Object.values(checkedDocs).filter(Boolean).length} / {DOCUMENT_CHECKLIST.length} ready
              </p>
            </div>
          </div>

          <ul className="divide-y divide-[#7050D8]/10">
            {DOCUMENT_CHECKLIST.map((docItem) => {
              const checked = Boolean(checkedDocs[docItem]);
              return (
                <li key={docItem}>
                  <button
                    type="button"
                    onClick={() => setCheckedDocs((p) => ({ ...p, [docItem]: !p[docItem] }))}
                    className="w-full py-3.5 text-left flex items-start gap-3 cursor-pointer"
                  >
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 mt-0.5 transition-colors ${
                        checked ? 'text-[#15803D]' : 'text-[#D9C8FF]'
                      }`}
                    />
                    <span className={`text-sm ${checked ? 'text-[#77718B] line-through' : 'text-[#211B35]'}`}>
                      {docItem}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* AI Resume & Interview Assistant */}
      <ResumeAssistantSection />
    </div>
  );
};

interface ResumeAnalysisResult {
  overallAssessment: string;
  strengths: string[];
  improvements: string[];
  skillGaps: string[];
  interviewQuestions: string[];
  matchedOpportunities?: Array<{ id: string; orgName: string; title: string; category: string }>;
  disclaimer?: string;
}

const ResumeAssistantSection: React.FC = () => {
  const [targetRole, setTargetRole] = useState('Government / PSU / Technical Officer');
  const [focus, setFocus] = useState<'analysis' | 'skill_gap' | 'role_match' | 'interview_prep'>('analysis');
  const [resumeText, setResumeText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ResumeAnalysisResult | null>(null);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resumeText.trim().length < 40) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const res = await fetch('/api/ai/resume-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resumeText: resumeText.trim(),
          targetRole: targetRole.trim(),
          focus,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Resume analysis unavailable.');
      setResult(data as ResumeAnalysisResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze resume.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="elevated-card rounded-3xl p-6 sm:p-8 space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#F3EEFF] text-[#7050D8] flex items-center justify-center shrink-0">
          <FileText className="w-5 h-5" />
        </div>
        <div>
          <h2 className="font-display text-xl font-bold text-[#211B35]">
            AI Resume, Skill-Gap & Interview Assistant
          </h2>
          <p className="text-xs text-[#77718B]">
            Paste plain resume text to receive structured improvements, skill gaps, interview prep questions, and matching live roles.
          </p>
        </div>
      </div>

      <form onSubmit={handleAnalyze} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            value={targetRole}
            onChange={(e) => setTargetRole(e.target.value)}
            placeholder="Target Role"
            className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs text-[#211B35] sm:col-span-2"
          />
          <select
            value={focus}
            onChange={(e) => setFocus(e.target.value as typeof focus)}
            className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs text-[#211B35]"
          >
            <option value="analysis">Full Resume Analysis</option>
            <option value="skill_gap">Skill-Gap Check</option>
            <option value="role_match">Job-Role Matching</option>
            <option value="interview_prep">Interview Preparation</option>
          </select>
        </div>
        <textarea
          rows={5}
          required
          value={resumeText}
          onChange={(e) => setResumeText(e.target.value)}
          placeholder="Paste your resume summary, education, projects, skills, and experience (min 40 characters)…"
          className="w-full p-3.5 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs text-[#211B35]"
        />
        <button
          type="submit"
          disabled={loading || resumeText.trim().length < 40}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          {loading ? 'Analyzing with Gemini…' : 'Analyze Resume'}
        </button>
      </form>

      {error && (
        <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-xs text-[#B91C1C]">{error}</div>
      )}

      {result && (
        <div className="pt-4 border-t border-[#7050D8]/12 space-y-4 text-xs">
          <p className="text-sm text-[#211B35] leading-relaxed">{result.overallAssessment}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-[#F0FDF4] border border-[#BBF7D0] p-4 space-y-1.5">
              <h3 className="font-bold text-[#15803D]">Strengths</h3>
              <ul className="list-disc list-inside space-y-1 text-[#211B35]">
                {result.strengths.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </div>
            <div className="rounded-2xl bg-[#FAF9FD] border border-[#7050D8]/15 p-4 space-y-1.5">
              <h3 className="font-bold text-[#7050D8]">Suggested Improvements</h3>
              <ul className="list-disc list-inside space-y-1 text-[#211B35]">
                {result.improvements.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </div>
            <div className="rounded-2xl bg-[#FEF3C7]/60 border border-[#FDE68A] p-4 space-y-1.5">
              <h3 className="font-bold text-[#92400E]">Skill Gaps</h3>
              <ul className="list-disc list-inside space-y-1 text-[#211B35]">
                {result.skillGaps.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </div>
            <div className="rounded-2xl bg-[#F3EEFF]/60 border border-[#D9C8FF] p-4 space-y-1.5">
              <h3 className="font-bold text-[#7050D8]">Interview Practice Questions</h3>
              <ul className="list-disc list-inside space-y-1 text-[#211B35]">
                {result.interviewQuestions.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </div>
          </div>
          {result.matchedOpportunities && result.matchedOpportunities.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="font-bold text-[#211B35]">Matched Live Openings</h3>
              {result.matchedOpportunities.map((m) => (
                <div key={m.id} className="rounded-xl bg-[#FAF9FD] border border-[#7050D8]/12 px-3 py-2 text-[#211B35]">
                  <strong>{m.orgName}</strong> — {m.title} <span className="text-[#77718B]">({m.category})</span>
                </div>
              ))}
            </div>
          )}
          {result.disclaimer && <p className="text-[11px] text-[#77718B]">{result.disclaimer}</p>}
        </div>
      )}
    </section>
  );
};
