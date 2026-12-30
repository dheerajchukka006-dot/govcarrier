import React, { useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Loader2,
  Sparkles,
  TrendingUp,
} from 'lucide-react';

interface CareerPathRec {
  title: string;
  track: 'government' | 'psu' | 'private';
  fitReason: string;
  nextSteps: string[];
}

interface CareerAssistantResult {
  summary: string;
  recommendedPaths: CareerPathRec[];
  roadmap: string[];
  skillSuggestions: string[];
  matchedOpportunities?: Array<{ id: string; orgName: string; title: string; category: string; state?: string }>;
  disclaimer?: string;
}

export const CareerAssistantPanel: React.FC<{ defaultQualification?: string }> = ({
  defaultQualification = 'Graduate / B.Tech',
}) => {
  const [qualification, setQualification] = useState(defaultQualification);
  const [stream, setStream] = useState('');
  const [skills, setSkills] = useState('');
  const [interests, setInterests] = useState('');
  const [preferredTrack, setPreferredTrack] = useState<'government' | 'private' | 'both'>('both');
  const [goal, setGoal] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CareerAssistantResult | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (goal.trim().length < 3) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const res = await fetch('/api/ai/career-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          qualification: qualification.trim(),
          stream: stream.trim(),
          skills: skills.trim(),
          interests: interests.trim(),
          preferredTrack,
          goal: goal.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to generate career roadmap.');
      setResult(data as CareerAssistantResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Career assistant request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <form onSubmit={handleSubmit} className="lg:col-span-5 glass-panel rounded-3xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-[#7050D8]">
          <Briefcase className="w-4 h-4" />
          <h2 className="font-display text-lg font-bold text-[#211B35]">AI Career Assistant</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#211B35] mb-1">Qualification</label>
            <input
              required
              value={qualification}
              onChange={(e) => setQualification(e.target.value)}
              placeholder="e.g. B.Tech CSE, B.Com"
              className="w-full h-10 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-xs text-[#211B35]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#211B35] mb-1">Stream</label>
            <input
              value={stream}
              onChange={(e) => setStream(e.target.value)}
              placeholder="e.g. Computer Science"
              className="w-full h-10 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-xs text-[#211B35]"
            />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#211B35] mb-1">Skills</label>
            <input
              value={skills}
              onChange={(e) => setSkills(e.target.value)}
              placeholder="Python, SQL, Excel..."
              className="w-full h-10 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-xs text-[#211B35]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#211B35] mb-1">Preferred Track</label>
            <select
              value={preferredTrack}
              onChange={(e) => setPreferredTrack(e.target.value as 'government' | 'private' | 'both')}
              className="w-full h-10 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-xs text-[#211B35]"
            >
              <option value="both">Government + Private</option>
              <option value="government">Government & PSU</option>
              <option value="private">Private Sector</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#211B35] mb-1">Interests</label>
          <input
            value={interests}
            onChange={(e) => setInterests(e.target.value)}
            placeholder="e.g. Research, Banking, Cybersecurity, Teaching"
            className="w-full h-10 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-xs text-[#211B35]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#211B35] mb-1">Career Goal</label>
          <textarea
            rows={3}
            required
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="Describe where you want to be in 1–3 years…"
            className="w-full p-3 rounded-xl bg-white border border-[#7050D8]/15 text-xs text-[#211B35] resize-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full h-11 rounded-xl cta-violet text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {loading ? 'Building roadmap…' : 'Get Career Roadmap'}
        </button>
      </form>

      <div className="lg:col-span-7 elevated-card rounded-3xl p-6 sm:p-8 min-h-[340px] space-y-5">
        <h3 className="font-display text-lg font-bold text-[#211B35]">Personalized Career Guidance</h3>
        {error && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-4 text-xs text-[#B91C1C]">
            {error}
          </div>
        )}
        {result ? (
          <div className="space-y-5 text-xs">
            <p className="text-sm text-[#211B35] leading-relaxed">{result.summary}</p>
            {result.recommendedPaths.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {result.recommendedPaths.map((p, idx) => (
                  <div key={idx} className="rounded-2xl bg-[#FAF9FD] border border-[#7050D8]/12 p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#211B35]">{p.title}</span>
                      <span className="text-[10px] font-semibold uppercase text-[#7050D8]">{p.track}</span>
                    </div>
                    <p className="text-[#77718B] leading-relaxed">{p.fitReason}</p>
                    <ul className="space-y-1 text-[#211B35]">
                      {p.nextSteps.map((s, si) => (
                        <li key={si} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#7050D8] shrink-0 mt-0.5" />
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
            {result.roadmap.length > 0 && (
              <div>
                <h4 className="font-bold text-[#211B35] mb-2 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-[#7050D8]" /> Action Roadmap
                </h4>
                <ol className="space-y-1.5 list-decimal list-inside text-[#211B35]">
                  {result.roadmap.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            )}
            {result.skillSuggestions.length > 0 && (
              <div>
                <h4 className="font-bold text-[#211B35] mb-2">Recommended Skills</h4>
                <div className="flex flex-wrap gap-2">
                  {result.skillSuggestions.map((sk, i) => (
                    <span key={i} className="px-2.5 py-1 rounded-lg bg-[#F3EEFF] text-[#7050D8] font-medium">
                      {sk}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {result.matchedOpportunities && result.matchedOpportunities.length > 0 && (
              <div>
                <h4 className="font-bold text-[#211B35] mb-2">Matching Live Openings</h4>
                <ul className="space-y-1.5">
                  {result.matchedOpportunities.map((job) => (
                    <li key={job.id} className="rounded-xl bg-[#F3EEFF]/50 border border-[#D9C8FF] px-3 py-2">
                      <span className="font-semibold text-[#211B35]">{job.orgName} — {job.title}</span>
                      <span className="block text-[10px] text-[#77718B]">{job.category} · {job.state || 'All India'}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {result.disclaimer && (
              <p className="pt-3 border-t border-[#7050D8]/12 text-[11px] text-[#77718B]">{result.disclaimer}</p>
            )}
          </div>
        ) : !loading && !error ? (
          <p className="text-sm text-[#77718B] leading-relaxed">
            Fill in your qualification, skills, and goals to receive government, PSU, and private career recommendations, a step-by-step roadmap, and matches from live published opportunities.
          </p>
        ) : null}
      </div>
    </div>
  );
};
