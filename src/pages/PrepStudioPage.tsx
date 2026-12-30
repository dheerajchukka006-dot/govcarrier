import React, { useEffect, useState } from 'react';
import { BarChart3, BookOpen, Briefcase, CheckCircle2, Loader2, Sparkles, TrendingUp, XCircle } from 'lucide-react';
import { CareerAssistantPanel } from '../components/CareerAssistantPanel';
import { useAuth } from '../context/AuthContext';
import { fetchPrepAttempts, recordPrepAttempt } from '../services/firestoreService';
import type { PrepAttempt } from '../types/govcareer';

interface PracticeQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topicTag?: string;
}

interface PerformanceAnalysisResult {
  summary: string;
  strengths: string[];
  weakAreas: string[];
  sevenDayPlan: string[];
  disclaimer?: string;
}

const SUBJECTS = [
  'Quantitative Aptitude',
  'Logical Reasoning',
  'General Awareness & Polity',
  'General Science',
  'English Comprehension',
  'Computer Knowledge',
  'Indian Economy & Banking',
  'Engineering Fundamentals',
];

export const PrepStudioPage: React.FC = () => {
  const { user, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<'coach' | 'quiz' | 'career' | 'analysis' | 'syllabus'>('coach');

  // AI Coach state
  const [mode, setMode] = useState<'study_plan' | 'explain' | 'interview' | 'guidance' | 'revision' | 'important_topics'>('study_plan');
  const [examTarget, setExamTarget] = useState('SSC CGL / RRB NTPC / IBPS PO');
  const [prompt, setPrompt] = useState('');
  const [coachReply, setCoachReply] = useState('');
  const [coachDisclaimer, setCoachDisclaimer] = useState('');
  const [coachError, setCoachError] = useState('');
  const [coachLoading, setCoachLoading] = useState(false);

  // Practice Quiz state
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [difficulty, setDifficulty] = useState<'foundation' | 'intermediate' | 'advanced'>('intermediate');
  const [count, setCount] = useState(5);
  const [isDailyPractice, setIsDailyPractice] = useState(false);
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [importantTopics, setImportantTopics] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState('');
  const [quizDisclaimer, setQuizDisclaimer] = useState('');

  // Performance Analysis state
  const [attempts, setAttempts] = useState<PrepAttempt[]>([]);
  const [attemptsLoading, setAttemptsLoading] = useState(false);
  const [attemptsError, setAttemptsError] = useState('');
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const [analysisResult, setAnalysisResult] = useState<PerformanceAnalysisResult | null>(null);

  useEffect(() => {
    if (activeTab !== 'analysis' || !user) return;
    let cancelled = false;
    setAttemptsLoading(true);
    setAttemptsError('');
    fetchPrepAttempts(user.uid)
      .then((rows) => {
        if (!cancelled) setAttempts(rows);
      })
      .catch((err) => {
        if (!cancelled) setAttemptsError(err instanceof Error ? err.message : 'Unable to load practice history.');
      })
      .finally(() => {
        if (!cancelled) setAttemptsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, user]);

  const handleAnalyzePerformance = async () => {
    if (attempts.length === 0) return;
    setAnalysisLoading(true);
    setAnalysisError('');
    setAnalysisResult(null);
    try {
      const res = await fetch('/api/ai/performance-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examTarget,
          attempts: attempts.map((a) => ({
            subject: a.subject,
            totalQuestions: a.totalQuestions,
            correctAnswers: a.correctAnswers,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to analyze performance.');
      setAnalysisResult(data as PerformanceAnalysisResult);
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Could not analyze performance.');
    } finally {
      setAnalysisLoading(false);
    }
  };

  const handleAskCoach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setCoachLoading(true);
    setCoachError('');
    setCoachReply('');
    try {
      const res = await fetch('/api/ai/prep-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          examTarget,
          prompt,
          qualification: profile?.highestQualification || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed.');
      setCoachReply(data.reply);
      setCoachDisclaimer(data.disclaimer || '');
    } catch (err) {
      setCoachError(err instanceof Error ? err.message : 'Unable to reach AI assistant.');
    } finally {
      setCoachLoading(false);
    }
  };

  const handleGenerateQuiz = async () => {
    setQuizLoading(true);
    setQuizError('');
    setQuestions([]);
    setImportantTopics([]);
    setAnswers({});
    setSubmitted(false);
    try {
      const res = await fetch('/api/ai/generate-practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, examTarget, difficulty, count, isDailyPractice }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate practice quiz.');
      setQuestions(data.questions || []);
      setImportantTopics(Array.isArray(data.importantTopics) ? data.importantTopics : []);
      setQuizDisclaimer(data.disclaimer || '');
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : 'Could not generate quiz.');
    } finally {
      setQuizLoading(false);
    }
  };

  const handleSubmitQuiz = async () => {
    setSubmitted(true);
    const correct = questions.reduce(
      (sum, q, idx) => sum + (answers[idx] === q.correctIndex ? 1 : 0),
      0
    );
    if (user && questions.length > 0) {
      try {
        await recordPrepAttempt(user.uid, {
          subject,
          totalQuestions: questions.length,
          correctAnswers: correct,
          isAIGenerated: true,
        });
      } catch (err) {
        console.error('Could not save prep attempt:', err);
      }
    }
  };

  const correctCount = questions.reduce(
    (sum, q, idx) => sum + (answers[idx] === q.correctIndex ? 1 : 0),
    0
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
      <div className="max-w-3xl mb-8">
        <p className="text-xs font-semibold text-[#7050D8]">Exam Preparation Studio</p>
        <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-[#211B35] tracking-tight">
          Structured Preparation & AI Study Coach
        </h1>
        <p className="mt-2 text-sm text-[#77718B] leading-relaxed">
          Build personalized study schedules, revise core concepts, and practice topic-wise MCQs. All AI-generated questions and explanations are explicitly labeled and are never represented as official examination papers.
        </p>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#F3EEFF] w-fit mb-8">
        {[
          { id: 'coach' as const, label: 'AI Study Coach' },
          { id: 'quiz' as const, label: 'Practice Quiz Generator' },
          { id: 'career' as const, label: 'Career Assistant' },
          { id: 'analysis' as const, label: 'Performance Analysis' },
          { id: 'syllabus' as const, label: 'Core Syllabus Map' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              activeTab === t.id ? 'bg-white text-[#7050D8] shadow-sm' : 'text-[#77718B] hover:text-[#211B35]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'coach' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form onSubmit={handleAskCoach} className="lg:col-span-5 glass-panel rounded-3xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#7050D8]">
              <Sparkles className="w-4 h-4" />
              <h2 className="font-display text-lg font-bold text-[#211B35]">Ask Study Coach</h2>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1.5">Guidance Mode</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as typeof mode)}
                className="w-full h-11 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
              >
                <option value="study_plan">Weekly Study Plan</option>
                <option value="important_topics">Important Topics</option>
                <option value="explain">Topic Concept Explanation</option>
                <option value="revision">Quick Revision Strategy</option>
                <option value="interview">Interview Preparation</option>
                <option value="guidance">Career Path Guidance</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1.5">Target Examination</label>
              <input
                type="text"
                value={examTarget}
                onChange={(e) => setExamTarget(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1.5">Your Question or Goal</label>
              <textarea
                rows={4}
                required
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g. Create a 6-week preparation plan for SSC CGL Tier 1 studying 2 hours a day…"
                className="w-full p-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35] resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={coachLoading}
              className="w-full h-11 rounded-xl cta-violet text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {coachLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              {coachLoading ? 'Preparing guidance…' : 'Generate Guidance'}
            </button>
          </form>

          <div className="lg:col-span-7 elevated-card rounded-3xl p-6 sm:p-8 min-h-[340px]">
            <h3 className="font-display text-lg font-bold text-[#211B35] mb-3">Coach Response</h3>
            {coachError && (
              <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-4 text-xs text-[#B91C1C]">
                {coachError}
              </div>
            )}
            {coachReply ? (
              <div className="space-y-4">
                <div className="whitespace-pre-wrap text-sm text-[#211B35] leading-relaxed">
                  {coachReply}
                </div>
                {coachDisclaimer && (
                  <p className="pt-4 border-t border-[#7050D8]/12 text-[11px] text-[#77718B]">
                    {coachDisclaimer}
                  </p>
                )}
              </div>
            ) : !coachLoading && !coachError ? (
              <p className="text-sm text-[#77718B] leading-relaxed">
                Enter your target exam and question on the left to generate a structured study plan, topic walkthrough, or interview preparation checklist using Gemini.
              </p>
            ) : null}
          </div>
        </div>
      )}

      {activeTab === 'quiz' && (
        <div className="space-y-6">
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div className="lg:col-span-2">
                <label className="block text-xs font-semibold text-[#211B35] mb-1">Subject</label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-xs font-medium text-[#211B35]"
                >
                  {SUBJECTS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#211B35] mb-1">Difficulty</label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-xs font-medium text-[#211B35]"
                >
                  <option value="foundation">Foundation</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#211B35] mb-1">Questions</label>
                <select
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-xs font-medium text-[#211B35]"
                >
                  <option value={3}>3 MCQs</option>
                  <option value={5}>5 MCQs</option>
                  <option value={8}>8 MCQs</option>
                </select>
              </div>
              <button
                onClick={handleGenerateQuiz}
                disabled={quizLoading}
                className="h-10 rounded-xl cta-violet text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {quizLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {quizLoading ? 'Generating…' : isDailyPractice ? 'Generate Daily Set' : 'Generate Quiz'}
              </button>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[#211B35] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isDailyPractice}
                onChange={(e) => setIsDailyPractice(e.target.checked)}
                className="rounded border-[#7050D8]/30 text-[#7050D8]"
              />
              <span>Daily Practice Mode (date-seeded questions for today&apos;s revision)</span>
            </label>
          </div>

          {quizError && (
            <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-4 text-xs text-[#B91C1C]">
              {quizError}
            </div>
          )}

          {questions.length > 0 && (
            <div className="space-y-4">
              {quizDisclaimer && (
                <p className="text-xs text-[#7050D8] font-medium">{quizDisclaimer}</p>
              )}
              {importantTopics.length > 0 && (
                <div className="rounded-2xl bg-[#F3EEFF]/60 border border-[#D9C8FF] p-4 space-y-2">
                  <p className="text-xs font-semibold text-[#211B35]">Important Topics Covered</p>
                  <div className="flex flex-wrap gap-2">
                    {importantTopics.map((topic, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-1 rounded-lg bg-white border border-[#7050D8]/15 text-[11px] font-medium text-[#7050D8]"
                      >
                        {topic}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {questions.map((q, qi) => (
                <div key={qi} className="elevated-card rounded-2xl p-6 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="text-sm font-bold text-[#211B35]">
                      {qi + 1}. {q.question}
                    </p>
                    {q.topicTag && (
                      <span className="px-2 py-0.5 rounded-md bg-[#F3EEFF] text-[10px] font-semibold text-[#7050D8]">
                        {q.topicTag}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {q.options.map((opt, oi) => {
                      const picked = answers[qi] === oi;
                      const isCorrect = submitted && oi === q.correctIndex;
                      const isWrongPick = submitted && picked && oi !== q.correctIndex;
                      return (
                        <button
                          key={oi}
                          type="button"
                          disabled={submitted}
                          onClick={() => setAnswers((prev) => ({ ...prev, [qi]: oi }))}
                          className={`text-left px-4 py-3 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                            isCorrect
                              ? 'bg-[#F0FDF4] border-[#86EFAC] text-[#15803D]'
                              : isWrongPick
                              ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#B91C1C]'
                              : picked
                              ? 'bg-[#F3EEFF] border-[#7050D8] text-[#211B35]'
                              : 'bg-white border-[#7050D8]/12 text-[#211B35] hover:bg-[#FAF9FD]'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {submitted && (
                    <div className="pt-2 text-xs flex items-start gap-2 text-[#77718B]">
                      {answers[qi] === q.correctIndex ? (
                        <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
                      )}
                      <span>{q.explanation}</span>
                    </div>
                  )}
                </div>
              ))}
              {!submitted ? (
                <button
                  onClick={handleSubmitQuiz}
                  className="px-6 py-3 rounded-xl cta-violet text-white text-sm font-semibold cursor-pointer"
                >
                  Submit & Check Answers
                </button>
              ) : (
                <div className="rounded-2xl bg-[#F3EEFF] border border-[#D9C8FF] p-5 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-bold text-[#211B35] font-mono-num">
                    Score: {correctCount} / {questions.length} ({Math.round((correctCount / questions.length) * 100)}%)
                  </p>
                  <button
                    onClick={handleGenerateQuiz}
                    className="px-4 py-2 rounded-xl bg-white text-[#7050D8] text-xs font-semibold cursor-pointer"
                  >
                    New Practice Set
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'career' && (
        <CareerAssistantPanel defaultQualification={profile?.highestQualification || 'Graduate / B.Tech'} />
      )}

      {activeTab === 'analysis' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 glass-panel rounded-3xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#7050D8]">
              <BarChart3 className="w-4 h-4" />
              <h2 className="font-display text-lg font-bold text-[#211B35]">Your Quiz History</h2>
            </div>

            {!user ? (
              <p className="text-xs text-[#77718B] leading-relaxed">
                Sign in to save practice quiz attempts and generate a personalized AI performance analysis and 7-day study plan.
              </p>
            ) : attemptsLoading ? (
              <div className="flex items-center gap-2 text-xs text-[#77718B]">
                <Loader2 className="w-4 h-4 animate-spin text-[#7050D8]" />
                Loading your practice attempts…
              </div>
            ) : attemptsError ? (
              <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-xs text-[#B91C1C]">
                {attemptsError}
              </div>
            ) : attempts.length === 0 ? (
              <p className="text-xs text-[#77718B] leading-relaxed">
                No saved practice quiz attempts yet. Complete a quiz in the Practice Quiz Generator tab to unlock performance insights.
              </p>
            ) : (
              <div className="space-y-3">
                <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {attempts.map((a) => {
                    const pct = Math.round((a.correctAnswers / Math.max(1, a.totalQuestions)) * 100);
                    return (
                      <li
                        key={a.id}
                        className="rounded-xl bg-white border border-[#7050D8]/12 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-medium text-[#211B35] truncate">{a.subject}</span>
                        <span className="font-mono-num font-semibold text-[#7050D8] shrink-0">
                          {a.correctAnswers}/{a.totalQuestions} ({pct}%)
                        </span>
                      </li>
                    );
                  })}
                </ul>

                <div>
                  <label className="block text-xs font-semibold text-[#211B35] mb-1">Target Exam</label>
                  <input
                    type="text"
                    value={examTarget}
                    onChange={(e) => setExamTarget(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-xs text-[#211B35]"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleAnalyzePerformance}
                  disabled={analysisLoading}
                  className="w-full h-11 rounded-xl cta-violet text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {analysisLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {analysisLoading ? 'Analyzing attempts…' : 'Analyze Performance'}
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 elevated-card rounded-3xl p-6 sm:p-8 min-h-[340px] space-y-5">
            <h3 className="font-display text-lg font-bold text-[#211B35]">AI Study Insights &amp; 7-Day Plan</h3>
            {analysisError && (
              <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-4 text-xs text-[#B91C1C]">
                {analysisError}
              </div>
            )}
            {analysisResult ? (
              <div className="space-y-5 text-xs">
                <p className="text-sm text-[#211B35] leading-relaxed">{analysisResult.summary}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-2xl bg-[#F0FDF4] border border-[#BBF7D0] p-4 space-y-2">
                    <p className="font-bold text-[#15803D] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Strengths
                    </p>
                    <ul className="space-y-1 text-[#211B35] list-disc list-inside">
                      {analysisResult.strengths.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] p-4 space-y-2">
                    <p className="font-bold text-[#B91C1C] flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5" /> Focus / Weak Areas
                    </p>
                    <ul className="space-y-1 text-[#211B35] list-disc list-inside">
                      {analysisResult.weakAreas.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                {analysisResult.sevenDayPlan.length > 0 && (
                  <div>
                    <h4 className="font-bold text-[#211B35] mb-2 flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5 text-[#7050D8]" /> Personalized 7-Day Plan
                    </h4>
                    <ol className="space-y-1.5 list-decimal list-inside text-[#211B35]">
                      {analysisResult.sevenDayPlan.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  </div>
                )}
                {analysisResult.disclaimer && (
                  <p className="pt-3 border-t border-[#7050D8]/12 text-[11px] text-[#77718B]">
                    {analysisResult.disclaimer}
                  </p>
                )}
              </div>
            ) : !analysisLoading && !analysisError ? (
              <p className="text-sm text-[#77718B] leading-relaxed">
                Click &ldquo;Analyze Performance&rdquo; to evaluate your real saved quiz attempts using Gemini and receive strengths, weak areas, and a focused 7-day study schedule.
              </p>
            ) : null}
          </div>
        </div>
      )}

      {activeTab === 'syllabus' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[
            { title: 'Quantitative Aptitude', topics: 'Number Systems, Percentage, Ratio & Proportion, Time & Work, SI/CI, Geometry, Data Interpretation' },
            { title: 'General Intelligence & Reasoning', topics: 'Analogy, Syllogism, Coding-Decoding, Blood Relations, Puzzles, Seating Arrangement, Non-Verbal Series' },
            { title: 'Indian Polity & Governance', topics: 'Constitution, Fundamental Rights, Parliament, Judiciary, Constitutional Bodies, Panchayati Raj' },
            { title: 'Banking & Economic Awareness', topics: 'RBI Monetary Policy, Fiscal Policy, Banking Terms, Inflation, Financial Markets, Union Budget' },
            { title: 'General Science & Technology', topics: 'Physics Fundamentals, Chemistry in Everyday Life, Human Biology, Space & Defence Tech' },
            { title: 'Computer & Digital Knowledge', topics: 'Operating Systems, Networking Basics, DBMS, Cybersecurity, Office Productivity, Internet Protocols' },
          ].map((sec) => (
            <div key={sec.title} className="elevated-card rounded-2xl p-6">
              <BookOpen className="w-5 h-5 text-[#7050D8] mb-3" />
              <h3 className="text-base font-bold text-[#211B35]">{sec.title}</h3>
              <p className="mt-2 text-xs text-[#77718B] leading-relaxed">{sec.topics}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
