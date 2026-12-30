import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  FileCheck2,
  Landmark,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  TrainFront,
  GraduationCap,
  HeartPulse,
  FlaskConical,
  Factory,
  Cpu,
  BadgeCheck,
  Award,
  TrendingUp,
  Briefcase,
  Code2,
  Smartphone,
  Trophy,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from 'recharts';
import {
  INDIAN_STATES_AND_UTS,
  QUALIFICATIONS,
  RECRUITMENT_CATEGORIES,
} from '../data/indianCatalog';
import { evaluateEligibility } from '../lib/eligibility';
import { computeLifecycleState, isActiveRecruitment, isArchivedRecruitment } from '../lib/lifecycle';
import type {
  AppView,
  ExamEvent,
  OfficialSource,
  Organisation,
  Recruitment,
  UserProfile,
} from '../types/govcareer';
import { RecruitmentCard } from '../components/RecruitmentCard';

interface HomePageProps {
  recruitments: Recruitment[];
  organisations: Organisation[];
  sources: OfficialSource[];
  examEvents: ExamEvent[];
  savedIds: Set<string>;
  profile: UserProfile | null;
  loading: boolean;
  onNavigate: (view: AppView) => void;
  onSearch: (filters: { keyword: string; category: string; state: string; qualification: string }) => void;
  onOpenRecruitment: (rec: Recruitment) => void;
  onToggleSave: (rec: Recruitment) => void;
}

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  'Central Government': Landmark,
  'State Government': Building2,
  Defence: Shield,
  'Army & Agniveer': Award,
  Railways: TrainFront,
  Banking: TrendingUp,
  PSU: Factory,
  'Research & Science': FlaskConical,
  Healthcare: HeartPulse,
  Education: GraduationCap,
  'Engineering & Technical': Cpu,
  'Police & Uniformed': BadgeCheck,
  'IT & Private Sector': Code2,
  'Internships & Apprenticeships': Briefcase,
  'GATE & Competitive Exams': Trophy,
};

export const HomePage: React.FC<HomePageProps> = ({
  recruitments,
  organisations,
  sources,
  examEvents,
  savedIds,
  profile,
  loading,
  onNavigate,
  onSearch,
  onOpenRecruitment,
  onToggleSave,
}) => {
  const [keyword, setKeyword] = useState('');
  const [category, setCategory] = useState('');
  const [state, setState] = useState('');
  const [qualification, setQualification] = useState('');

  const activeRecruitments = useMemo(
    () => recruitments.filter((r) => isActiveRecruitment(r)),
    [recruitments]
  );

  const archivedCount = useMemo(
    () => recruitments.filter((r) => isArchivedRecruitment(r)).length,
    [recruitments]
  );

  const metrics = useMemo(() => {
    const activeVacancies = activeRecruitments.reduce((sum, r) => sum + (r.vacancies || 0), 0);
    const closingSoon = activeRecruitments.filter((r) => computeLifecycleState(r).isClosingSoon).length;
    const upcomingExams = examEvents.filter((e) => e.type === 'exam').length;
    const eligibleMatches = profile?.highestQualification
      ? activeRecruitments.filter((r) => evaluateEligibility(profile, r).status === 'eligible').length
      : 0;
    return {
      activeNotices: activeRecruitments.length,
      activeVacancies,
      closingSoon,
      archivedCount,
      upcomingExams,
      eligibleMatches,
      registeredSources: sources.length,
      registeredOrgs: organisations.length,
    };
  }, [activeRecruitments, archivedCount, examEvents, profile, sources.length, organisations.length]);

  const intelligenceChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    if (activeRecruitments.length > 0) {
      for (const r of activeRecruitments) {
        counts[r.category] = (counts[r.category] || 0) + (r.vacancies || 1);
      }
      return Object.entries(counts)
        .map(([name, value]) => ({ name: name.length > 14 ? `${name.slice(0, 12)}…` : name, value }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 7);
    }
    if (organisations.length > 0) {
      for (const o of organisations) {
        counts[o.category] = (counts[o.category] || 0) + 1;
      }
      return Object.entries(counts)
        .map(([name, value]) => ({ name: name.length > 14 ? `${name.slice(0, 12)}…` : name, value }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 7);
    }
    return [];
  }, [activeRecruitments, organisations]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearch({ keyword, category, state, qualification });
  };

  const recentRecruitments = activeRecruitments.slice(0, 6);
  const upcomingResultsOrCards = examEvents.filter((e) =>
    ['exam', 'admit_card', 'answer_key', 'result'].includes(e.type)
  ).slice(0, 4);

  return (
    <div className="w-full">
      {/* HERO SECTION — Atmospheric Lavender Gradient + Glass Intelligence Dashboard */}
      <section className="relative overflow-hidden lavender-atmosphere border-b border-[#7050D8]/10">
        <img
          src="/src/assets/images/hero_lavender_atmosphere_1798553501552.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover opacity-55 mix-blend-multiply"
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Copy & Search */}
            <div className="lg:col-span-7 space-y-6">
              <p className="text-xs font-semibold tracking-wide text-[#7050D8]">
                India-wide Recruitment Intelligence Platform
              </p>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-extrabold text-[#211B35] tracking-tight leading-[1.08]">
                Every Opportunity. Every Career. One Platform.
              </h1>

              <p className="text-base sm:text-lg text-[#77718B] max-w-2xl leading-relaxed">
                Discover verified Central, State, Defence, Railway, Banking, and PSU notifications from traceable official portals — paired with rule-based eligibility checks, exam schedules, and structured preparation.
              </p>

              {/* CTA Row */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  onClick={() => onNavigate('explore')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl cta-violet text-white text-sm font-semibold cursor-pointer"
                >
                  Explore Opportunities
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => onNavigate('eligibility')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white/90 hover:bg-white text-[#211B35] border border-[#D9C8FF] text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                >
                  Check My Eligibility
                </button>
              </div>

              {/* Prominent Multi-Field Search Bar */}
              <form
                onSubmit={handleSubmit}
                className="glass-panel rounded-2xl p-3 sm:p-4 mt-6 space-y-3"
              >
                <div className="relative">
                  <Search className="w-4 h-4 text-[#77718B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    placeholder="Search post, organisation, exam, or advt. number..."
                    className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/12 text-sm text-[#211B35] placeholder:text-[#77718B] focus:outline-none focus:ring-2 focus:ring-[#8565F5]/40 focus:border-[#7050D8]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <select
                    aria-label="Filter by qualification"
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/12 text-xs font-medium text-[#211B35] focus:outline-none focus:ring-2 focus:ring-[#8565F5]/40"
                  >
                    <option value="">Any Qualification</option>
                    {QUALIFICATIONS.map((q) => (
                      <option key={q.value} value={q.value}>{q.value}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter by category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/12 text-xs font-medium text-[#211B35] focus:outline-none focus:ring-2 focus:ring-[#8565F5]/40"
                  >
                    <option value="">All Categories</option>
                    {RECRUITMENT_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter by state"
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/12 text-xs font-medium text-[#211B35] focus:outline-none focus:ring-2 focus:ring-[#8565F5]/40"
                  >
                    <option value="">All States & UTs</option>
                    {INDIAN_STATES_AND_UTS.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="h-10 rounded-xl bg-[#211B35] hover:bg-[#31284C] text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Search Database
                  </button>
                </div>
              </form>
            </div>

            {/* Right Floating Recruitment Intelligence Dashboard Visual (Real Database Counts) */}
            <div className="lg:col-span-5">
              <div className="relative">
                <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#7050D8]/12">
                    <div>
                      <p className="text-xs font-semibold text-[#7050D8]">Live Database Snapshot</p>
                      <h2 className="text-base font-bold text-[#211B35] mt-0.5">
                        Recruitment Intelligence
                      </h2>
                    </div>
                    <ShieldCheck className="w-5 h-5 text-[#7050D8] shrink-0" />
                  </div>

                  {/* Real Database KPI Grid */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-2xl bg-[#F3EEFF]/70 p-4">
                      <p className="text-xs text-[#77718B]">Active Notices (IST)</p>
                      <p className="mt-1 font-display text-2xl font-bold text-[#211B35] font-mono-num">
                        {loading ? '—' : metrics.activeNotices.toLocaleString('en-IN')}
                      </p>
                      {!loading && metrics.archivedCount > 0 && (
                        <p className="mt-0.5 text-[11px] text-[#77718B] font-mono-num">
                          {metrics.archivedCount} archived
                        </p>
                      )}
                    </div>
                    <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-4">
                      <p className="text-xs text-[#77718B]">Reported Vacancies</p>
                      <p className="mt-1 font-display text-2xl font-bold text-[#7050D8] font-mono-num">
                        {loading ? '—' : metrics.activeVacancies.toLocaleString('en-IN')}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-4">
                      <p className="text-xs text-[#77718B]">Official Sources</p>
                      <p className="mt-1 font-display text-2xl font-bold text-[#211B35] font-mono-num">
                        {loading ? '—' : metrics.registeredSources}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-4">
                      <p className="text-xs text-[#77718B]">
                        {profile?.highestQualification ? 'Your Eligible Matches' : 'Exam Schedule Items'}
                      </p>
                      <p className="mt-1 font-display text-2xl font-bold text-[#211B35] font-mono-num">
                        {loading
                          ? '—'
                          : profile?.highestQualification
                          ? metrics.eligibleMatches
                          : metrics.upcomingExams}
                      </p>
                    </div>
                  </div>

                  {/* Latest Verified Preview inside Dashboard */}
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#211B35]">Recent verified records</span>
                      <button
                        onClick={() => onNavigate('explore')}
                        className="text-[#7050D8] font-semibold hover:underline cursor-pointer"
                      >
                        View all
                      </button>
                    </div>
                    {loading ? (
                      <div className="space-y-2">
                        {[1, 2].map((i) => (
                          <div key={i} className="h-12 rounded-xl bg-[#F3EEFF]/60 animate-pulse" />
                        ))}
                      </div>
                    ) : recentRecruitments.length > 0 ? (
                      recentRecruitments.slice(0, 3).map((rec) => (
                        <button
                          key={rec.id}
                          onClick={() => onOpenRecruitment(rec)}
                          className="w-full text-left flex items-center justify-between gap-3 p-3 rounded-xl bg-white border border-[#7050D8]/10 hover:border-[#8565F5]/40 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#211B35] truncate">{rec.title}</p>
                            <p className="text-[11px] text-[#77718B] truncate">
                              {rec.orgName} · {computeLifecycleState(rec).effectiveDeadline || 'Check official notice'}
                            </p>
                          </div>
                          <span className="text-[11px] font-semibold text-[#7050D8] font-mono-num shrink-0">
                            {rec.vacancies ? `${rec.vacancies}` : 'View'}
                          </span>
                        </button>
                      ))
                    ) : (
                      <div className="rounded-xl bg-[#FAF9FD] border border-dashed border-[#D9C8FF] p-4 text-xs text-[#77718B] leading-relaxed">
                        No recruitment notices have been published yet. Verified notices appear here immediately after administrator review and approval — never fabricated sample data.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* RECRUITMENT CATEGORIES — 12 Sectors */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs font-semibold text-[#7050D8]">National Coverage Directory</p>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#211B35] tracking-tight">
              Browse by Recruitment Sector
            </h2>
          </div>
          <button
            onClick={() => onNavigate('sources')}
            className="text-sm font-semibold text-[#7050D8] hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            Inspect official source registry
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {RECRUITMENT_CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.id] || Landmark;
            const catId: string = cat.id;
            const liveCount = activeRecruitments.filter((r) => {
              const rc = r.category.toLowerCase();
              const sec = (r.sector || '').toLowerCase();
              const titleLower = (r.title || '').toLowerCase();
              if (catId === 'Central Government') return rc.includes('central') || rc.includes('upsc') || rc.includes('ssc');
              if (catId === 'State Government') return r.jurisdiction === 'state' || rc.includes('state');
              if (catId === 'Defence') return rc.includes('defence') || rc.includes('air force') || rc.includes('navy') || rc.includes('coast guard');
              if (catId === 'Army & Agniveer') return rc.includes('army') || rc.includes('agniveer');
              if (catId === 'Railways') return rc.includes('railway') || rc.includes('rrb');
              if (catId === 'Banking') return rc.includes('bank') || rc.includes('insurance');
              if (catId === 'PSU') return sec === 'psu' || rc.includes('psu');
              if (catId === 'Research & Science') return sec === 'research' || rc.includes('research');
              if (catId === 'Healthcare') return rc.includes('health');
              if (catId === 'Education') return rc.includes('teaching') || rc.includes('faculty') || rc.includes('education');
              if (catId === 'Engineering & Technical') return rc.includes('engineer') || rc.includes('technical');
              if (catId === 'Police & Uniformed') return rc.includes('capf') || rc.includes('police');
              if (catId === 'IT & Private Sector') return sec === 'private' || rc.includes('it') || rc.includes('software') || rc.includes('private');
              if (catId === 'Internships & Apprenticeships') return rc.includes('intern') || rc.includes('apprentice') || titleLower.includes('apprentice') || titleLower.includes('intern');
              if (catId === 'GATE & Competitive Exams') return rc.includes('gate') || titleLower.includes('gate');
              return rc === catId.toLowerCase();
            }).length;
            const orgCount = organisations.filter((o) => o.category === cat.id).length;
            return (
              <button
                key={cat.id}
                onClick={() => onSearch({ keyword: '', category: cat.id, state: '', qualification: '' })}
                className="elevated-card rounded-2xl p-5 text-left flex flex-col justify-between gap-4 cursor-pointer group"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#F3EEFF] text-[#7050D8] flex items-center justify-center group-hover:bg-[#7050D8] group-hover:text-white transition-colors">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-xs text-[#77718B] font-mono-num">
                    {liveCount > 0 ? `${liveCount} active` : orgCount > 0 ? `${orgCount} orgs` : '0 active'}
                  </span>
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#211B35] group-hover:text-[#7050D8] transition-colors">
                    {cat.label}
                  </h3>
                  <p className="mt-1 text-xs text-[#77718B] leading-relaxed">{cat.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* LATEST VERIFIED OPPORTUNITIES */}
      <section className="bg-white border-y border-[#7050D8]/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-semibold text-[#7050D8]">Database Records</p>
              <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#211B35] tracking-tight">
                Latest Verified Opportunities
              </h2>
            </div>
            <button
              onClick={() => onNavigate('explore')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#7050D8] hover:underline cursor-pointer self-start sm:self-auto"
            >
              Open full search
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-56 rounded-2xl bg-[#FAF9FD] animate-pulse border border-[#7050D8]/10" />
              ))}
            </div>
          ) : recentRecruitments.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {recentRecruitments.map((rec) => (
                <RecruitmentCard
                  key={rec.id}
                  recruitment={rec}
                  isSaved={savedIds.has(rec.id)}
                  eligibility={profile?.highestQualification ? evaluateEligibility(profile, rec) : null}
                  onOpen={onOpenRecruitment}
                  onToggleSave={onToggleSave}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-3xl bg-[#FAF9FD] border border-[#D9C8FF] p-8 sm:p-10 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#F3EEFF] text-[#7050D8] flex items-center justify-center mx-auto mb-4">
                <FileCheck2 className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-[#211B35]">
                Verified feed ready for official publications
              </h3>
              <p className="mt-2 text-sm text-[#77718B] max-w-xl mx-auto leading-relaxed">
                GovCareer displays strictly verified recruitment notices sourced from official authorities. No fabricated vacancies or sample alerts are shown. Explore the official source directory or check your eligibility profile while verified notices are added.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={() => onNavigate('sources')}
                  className="px-5 py-2.5 rounded-xl cta-violet text-white text-sm font-semibold cursor-pointer"
                >
                  Open Official Sources
                </button>
                <button
                  onClick={() => onNavigate('eligibility')}
                  className="px-5 py-2.5 rounded-xl bg-white border border-[#D9C8FF] text-[#211B35] text-sm font-semibold hover:bg-[#F3EEFF] cursor-pointer"
                >
                  Check Eligibility Criteria
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* RECRUITMENT INTELLIGENCE & CHART */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 elevated-card rounded-3xl p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold text-[#7050D8]">Data-Backed Insights</p>
              <h2 className="mt-1 font-display text-2xl font-bold text-[#211B35]">
                {activeRecruitments.length > 0
                  ? 'Active Vacancy Distribution by Sector'
                  : 'Registered Official Authorities by Sector'}
              </h2>
              <p className="mt-1.5 text-sm text-[#77718B]">
                {activeRecruitments.length > 0
                  ? 'Computed directly from active approved recruitment records (expired notices excluded to archive).'
                  : 'Showing actual registered official Indian recruitment authorities. Vacancy trends populate automatically as notices are verified.'}
              </p>
            </div>

            <div className="mt-6 h-64 w-full">
              {intelligenceChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={intelligenceChartData} margin={{ top: 8, right: 8, left: -18, bottom: 8 }}>
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#77718B' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#77718B' }} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#D9C8FF',
                        borderRadius: '12px',
                        fontSize: '12px',
                        color: '#211B35',
                      }}
                    />
                    <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                      {intelligenceChartData.map((entry, idx) => (
                        <Cell
                          key={entry.name}
                          fill={idx === 0 ? '#7050D8' : idx === 1 ? '#8565F5' : '#B69AFF'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full rounded-2xl bg-[#FAF9FD] border border-dashed border-[#D9C8FF] flex flex-col items-center justify-center p-6 text-center">
                  <TrendingUp className="w-8 h-8 text-[#B69AFF] mb-2" />
                  <p className="text-sm font-semibold text-[#211B35]">No trend data recorded yet</p>
                  <p className="text-xs text-[#77718B] mt-1 max-w-sm">
                    Once official organisations are initialized or notices are published from the Admin Console, live distribution charts render here.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Right Split: Deterministic Eligibility + Exam Center Highlights */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            <div className="rounded-3xl p-6 sm:p-7 bg-gradient-to-br from-[#7050D8] via-[#8565F5] to-[#A684FF] text-white shadow-xl shadow-[#7050D8]/20">
              <div className="w-10 h-10 rounded-xl bg-white/18 flex items-center justify-center mb-4">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <h3 className="font-display text-xl font-bold">Deterministic Eligibility Engine</h3>
              <p className="mt-2 text-sm text-white/88 leading-relaxed">
                Evaluate qualification level, stream, minimum marks, exact age on cutoff date, and standard category relaxations with rule-by-rule explanations. Zero AI guesswork.
              </p>
              <button
                onClick={() => onNavigate('eligibility')}
                className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-[#7050D8] text-sm font-semibold hover:bg-[#F3EEFF] transition-colors cursor-pointer"
              >
                Run Eligibility Check
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="elevated-card rounded-3xl p-6 flex-1 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#7050D8]">
                    <Sparkles className="w-4 h-4" />
                    <span className="text-xs font-semibold">Preparation Studio</span>
                  </div>
                  <Calendar className="w-4 h-4 text-[#77718B]" />
                </div>
                <h3 className="mt-2 text-lg font-bold text-[#211B35]">
                  Examinations, Results & Study Coach
                </h3>
                {upcomingResultsOrCards.length > 0 ? (
                  <ul className="mt-3 space-y-2">
                    {upcomingResultsOrCards.map((ev) => (
                      <li key={ev.id} className="text-xs flex items-center justify-between gap-3 py-1.5 border-b border-[#7050D8]/8 last:border-0">
                        <span className="font-medium text-[#211B35] truncate">{ev.title}</span>
                        <span className="text-[#77718B] font-mono-num shrink-0">{ev.eventDate}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-[#77718B] leading-relaxed">
                    Track upcoming exams, admit cards, answer keys, and official merit lists — and generate structured study plans and timed practice quizzes with AI preparation assistance.
                  </p>
                )}
              </div>
              <div className="mt-5 flex flex-wrap gap-2.5">
                <button
                  onClick={() => onNavigate('exams')}
                  className="px-4 py-2 rounded-xl bg-[#F3EEFF] text-[#7050D8] text-xs font-semibold hover:bg-[#E7DEFF] cursor-pointer"
                >
                  Exam Calendar
                </button>
                <button
                  onClick={() => onNavigate('prep')}
                  className="px-4 py-2 rounded-xl bg-white border border-[#D9C8FF] text-[#211B35] text-xs font-semibold hover:bg-[#FAF9FD] cursor-pointer"
                >
                  Open Prep Studio
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Compact Official Android App Strip */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        <div className="rounded-3xl bg-[#F3EEFF]/65 border border-[#D9C8FF] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl bg-[#7050D8] text-white flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#7050D8]">Official Native Android Experience</p>
              <h3 className="font-display text-lg font-bold text-[#211B35] mt-0.5">
                Get the GovCareer Android App
              </h3>
              <p className="text-xs text-[#77718B] mt-1 max-w-xl leading-relaxed">
                Built with Kotlin & Jetpack Compose, sharing the exact same recruitment feed, Firebase account sync, saved jobs, application tracker, and offline caching.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('app_download')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl cta-violet text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
          >
            Download APK / Install
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>
    </div>
  );
};
