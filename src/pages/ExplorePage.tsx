import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Filter, Loader2, RotateCcw, Search, Sparkles, X } from 'lucide-react';
import {
  INDIAN_STATES_AND_UTS,
  QUALIFICATIONS,
  RECRUITMENT_CATEGORIES,
} from '../data/indianCatalog';
import { evaluateEligibility } from '../lib/eligibility';
import {
  computeLifecycleState,
  getEffectiveDeadline,
  isActiveRecruitment,
  isArchivedRecruitment,
} from '../lib/lifecycle';
import type { Recruitment, UserProfile } from '../types/govcareer';
import { RecruitmentCard } from '../components/RecruitmentCard';

interface ExplorePageProps {
  title: string;
  subtitle: string;
  recruitments: Recruitment[];
  initialFilters?: {
    keyword?: string;
    category?: string;
    categories?: string[];
    state?: string;
    qualification?: string;
    jurisdiction?: string;
    sector?: string;
  };
  savedIds: Set<string>;
  profile: UserProfile | null;
  loading: boolean;
  onOpenRecruitment: (rec: Recruitment) => void;
  onToggleSave: (rec: Recruitment) => void;
}

export const ExplorePage: React.FC<ExplorePageProps> = ({
  title,
  subtitle,
  recruitments,
  initialFilters,
  savedIds,
  profile,
  loading,
  onOpenRecruitment,
  onToggleSave,
}) => {
  const [keyword, setKeyword] = useState(initialFilters?.keyword || '');
  const [category, setCategory] = useState(initialFilters?.category || '');
  const [sector, setSector] = useState(initialFilters?.sector || '');
  const [state, setState] = useState(initialFilters?.state || '');
  const [qualification, setQualification] = useState(initialFilters?.qualification || '');
  const [viewMode, setViewMode] = useState<'active' | 'archive'>('active');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState<'latest' | 'deadline' | 'vacancies'>('latest');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);

  // Natural-language AI Search state (strictly grounded on live published records)
  const [aiQuery, setAiQuery] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiSummary, setAiSummary] = useState('');
  const [aiMatches, setAiMatches] = useState<Record<string, string> | null>(null);

  const runAiSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aiQuery.trim().length < 3) return;
    setAiLoading(true);
    setAiError('');
    setAiSummary('');
    try {
      const res = await fetch('/api/ai/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: aiQuery.trim(),
          qualification: qualification || profile?.highestQualification || undefined,
          state: state || profile?.state || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI search unavailable.');
      const map: Record<string, string> = {};
      for (const m of Array.isArray(data.matches) ? data.matches : []) {
        if (m && typeof m.id === 'string') map[m.id] = String(m.reason || '');
      }
      setAiMatches(map);
      setAiSummary(data.summary || '');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI search failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const clearAiSearch = () => {
    setAiQuery('');
    setAiMatches(null);
    setAiSummary('');
    setAiError('');
  };

  const availableCategories = useMemo(() => {
    const set = new Set<string>(RECRUITMENT_CATEGORIES.map((c) => c.id));
    for (const r of recruitments) {
      if (r.category) set.add(r.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [recruitments]);

  const scopeMatches = (r: Recruitment) => {
    if (initialFilters?.categories && initialFilters.categories.length > 0) {
      const catLower = r.category.toLowerCase();
      const matchedCat = initialFilters.categories.some(
        (c) => c.toLowerCase() === catLower || catLower.includes(c.toLowerCase())
      );
      if (matchedCat) return true;
      if (initialFilters.sector && (r.sector || '').toLowerCase() === initialFilters.sector.toLowerCase()) {
        return true;
      }
      return false;
    }
    if (initialFilters?.jurisdiction && r.jurisdiction !== initialFilters.jurisdiction) {
      return false;
    }
    if (initialFilters?.sector && (r.sector || '').toLowerCase() !== initialFilters.sector.toLowerCase()) {
      return false;
    }
    return true;
  };

  const scopedRecruitments = useMemo(
    () => recruitments.filter(scopeMatches),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recruitments, initialFilters?.jurisdiction, initialFilters?.sector, initialFilters?.categories?.join('|')]
  );

  const activeCount = useMemo(
    () => scopedRecruitments.filter((r) => isActiveRecruitment(r)).length,
    [scopedRecruitments]
  );
  const archivedCount = useMemo(
    () => scopedRecruitments.filter((r) => isArchivedRecruitment(r)).length,
    [scopedRecruitments]
  );

  const filtered = useMemo(() => {
    let list = scopedRecruitments.filter((r) =>
      viewMode === 'active' ? isActiveRecruitment(r) : isArchivedRecruitment(r)
    );
    if (category) {
      const cLower = category.toLowerCase();
      list = list.filter((r) => r.category.toLowerCase() === cLower || r.category.toLowerCase().includes(cLower));
    }
    if (sector) {
      list = list.filter((r) => (r.sector || '').toLowerCase() === sector.toLowerCase());
    }
    if (state && state !== 'All India') {
      list = list.filter((r) => (r.state || '').toLowerCase() === state.toLowerCase() || r.state === 'All India');
    }
    if (qualification) {
      list = list.filter((r) =>
        [r.minQualification, r.qualificationDetail]
          .filter(Boolean)
          .some((q) => String(q).toLowerCase().includes(qualification.toLowerCase()))
      );
    }
    if (statusFilter) {
      list = list.filter((r) => computeLifecycleState(r).computedStatus === statusFilter);
    }
    if (keyword.trim()) {
      const kw = keyword.toLowerCase();
      list = list.filter((r) =>
        [r.title, r.orgName, r.postName, r.advtNo, r.category, r.subCategory, r.state, r.summary]
          .filter(Boolean)
          .some((field) => String(field).toLowerCase().includes(kw))
      );
    }
    if (aiMatches) {
      list = list.filter((r) => r.id in aiMatches);
    }
    if (sortBy === 'vacancies') {
      list.sort((a, b) => (b.vacancies || 0) - (a.vacancies || 0));
    } else if (sortBy === 'deadline') {
      list.sort((a, b) =>
        (getEffectiveDeadline(a) || '9999').localeCompare(getEffectiveDeadline(b) || '9999')
      );
    }
    return list;
  }, [scopedRecruitments, viewMode, category, sector, state, qualification, statusFilter, keyword, sortBy, aiMatches]);

  const compareItems = recruitments.filter((r) => compareIds.includes(r.id));

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev
    );
  };

  const resetFilters = () => {
    setKeyword('');
    setCategory(initialFilters?.category || '');
    setSector(initialFilters?.sector || '');
    setState('');
    setQualification('');
    setStatusFilter('');
    setSortBy('latest');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
      {/* Header */}
      <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#7050D8]">Verified Recruitment Directory</p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-[#211B35] tracking-tight">
            {title}
          </h1>
          <p className="mt-2 text-sm text-[#77718B] max-w-2xl">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-xl bg-[#F3EEFF] p-1">
            <button
              type="button"
              onClick={() => {
                setViewMode('active');
                setStatusFilter('');
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'active'
                  ? 'bg-white text-[#7050D8] shadow-sm'
                  : 'text-[#77718B] hover:text-[#211B35]'
              }`}
            >
              Active Listings ({activeCount})
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('archive');
                setStatusFilter('');
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'archive'
                  ? 'bg-white text-[#7050D8] shadow-sm'
                  : 'text-[#77718B] hover:text-[#211B35]'
              }`}
            >
              Historical Archive ({archivedCount})
            </button>
          </div>
          {compareIds.length >= 2 && (
            <button
              onClick={() => setShowCompare(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer"
            >
              <ArrowLeftRight className="w-4 h-4" />
              Compare ({compareIds.length})
            </button>
          )}
          <span className="text-xs text-[#77718B] font-mono-num">
            {filtered.length} {filtered.length === 1 ? 'record' : 'records'}
          </span>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="glass-panel rounded-2xl p-4 sm:p-5 mb-8 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#77718B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Search post title, organisation, or advertisement number..."
              className="w-full h-11 pl-10 pr-4 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35] focus:outline-none focus:ring-2 focus:ring-[#8565F5]/40"
            />
          </div>
          <select
            aria-label="Sort results"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'latest' | 'deadline' | 'vacancies')}
            className="h-11 px-3.5 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
          >
            <option value="latest">Sort: Latest Verified</option>
            <option value="deadline">Sort: Earliest Deadline</option>
            <option value="vacancies">Sort: Highest Vacancies</option>
          </select>
        </div>

        {/* AI Natural-Language Search */}
        <form onSubmit={runAiSearch} className="pt-2 border-t border-[#7050D8]/10 flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Sparkles className="w-4 h-4 text-[#7050D8] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={aiQuery}
              onChange={(e) => setAiQuery(e.target.value)}
              placeholder='Ask AI search: e.g. "B.Tech CS roles in PSU or Defence closing soon"'
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-[#F3EEFF]/50 border border-[#D9C8FF] text-xs text-[#211B35] focus:outline-none focus:ring-2 focus:ring-[#8565F5]/40"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={aiLoading || aiQuery.trim().length < 3}
              className="h-10 px-4 rounded-xl cta-violet text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {aiLoading ? 'Matching…' : 'AI Match'}
            </button>
            {aiMatches && (
              <button
                type="button"
                onClick={clearAiSearch}
                className="h-10 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-xs font-semibold text-[#77718B] cursor-pointer"
              >
                Clear AI
              </button>
            )}
          </div>
        </form>
        {aiError && <p className="text-xs text-[#B91C1C]">{aiError}</p>}
        {aiSummary && (
          <div className="rounded-xl bg-[#F3EEFF]/60 border border-[#D9C8FF] px-3.5 py-2.5 text-xs text-[#211B35]">
            <span className="font-semibold text-[#7050D8]">AI Search (live records only):</span> {aiSummary}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <select
            aria-label="Sector filter"
            value={sector}
            onChange={(e) => setSector(e.target.value)}
            className="h-10 px-3 rounded-xl bg-white border border-[#7050D8]/12 text-xs font-medium text-[#211B35]"
          >
            <option value="">All Sectors</option>
            <option value="government">Government</option>
            <option value="psu">PSU / Public Sector</option>
            <option value="research">Research</option>
            <option value="academic">Academic & Faculty</option>
            <option value="private">Private</option>
          </select>

          <select
            aria-label="Category filter"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-10 px-3 rounded-xl bg-white border border-[#7050D8]/12 text-xs font-medium text-[#211B35]"
          >
            <option value="">All Categories</option>
            {availableCategories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            aria-label="Qualification filter"
            value={qualification}
            onChange={(e) => setQualification(e.target.value)}
            className="h-10 px-3 rounded-xl bg-white border border-[#7050D8]/12 text-xs font-medium text-[#211B35]"
          >
            <option value="">All Qualifications</option>
            {QUALIFICATIONS.map((q) => (
              <option key={q.value} value={q.value}>{q.label}</option>
            ))}
          </select>

          <select
            aria-label="State filter"
            value={state}
            onChange={(e) => setState(e.target.value)}
            className="h-10 px-3 rounded-xl bg-white border border-[#7050D8]/12 text-xs font-medium text-[#211B35]"
          >
            <option value="">All States & UTs</option>
            {INDIAN_STATES_AND_UTS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <select
            aria-label="Status filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 px-3 rounded-xl bg-white border border-[#7050D8]/12 text-xs font-medium text-[#211B35]"
          >
            {viewMode === 'active' ? (
              <>
                <option value="">All Active Statuses</option>
                <option value="published">Active / Published</option>
                <option value="verified">Verified · Open</option>
                <option value="closing_soon">Closing Soon (≤7d IST)</option>
                <option value="amended">Deadline Extended</option>
              </>
            ) : (
              <>
                <option value="">All Archived</option>
                <option value="expired">Expired</option>
                <option value="closed">Closed</option>
                <option value="cancelled">Cancelled</option>
              </>
            )}
          </select>

          <button
            type="button"
            onClick={resetFilters}
            className="h-10 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#F3EEFF] hover:bg-[#E7DEFF] text-[#7050D8] text-xs font-semibold transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Filters
          </button>
        </div>
      </div>

      {/* Results Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-56 rounded-2xl bg-white border border-[#7050D8]/10 animate-pulse" />
          ))}
        </div>
      ) : filtered.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((rec) => {
            const isComparing = compareIds.includes(rec.id);
            return (
              <div key={rec.id} className="flex flex-col gap-2">
                <RecruitmentCard
                  recruitment={rec}
                  isSaved={savedIds.has(rec.id)}
                  eligibility={profile?.highestQualification ? evaluateEligibility(profile, rec) : null}
                  onOpen={onOpenRecruitment}
                  onToggleSave={onToggleSave}
                />
                <button
                  type="button"
                  onClick={() => toggleCompare(rec.id)}
                  className={`self-start text-[11px] font-semibold px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                    isComparing
                      ? 'bg-[#7050D8] text-white'
                      : 'text-[#77718B] hover:text-[#7050D8] hover:bg-[#F3EEFF]'
                  }`}
                >
                  {isComparing ? 'Selected for comparison' : 'Add to compare'}
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="elevated-card rounded-3xl p-10 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#F3EEFF] text-[#7050D8] flex items-center justify-center mx-auto mb-4">
            <Filter className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-bold text-[#211B35]">
            {viewMode === 'active' ? 'No active verified notifications match' : 'No archived notifications yet'}
          </h3>
          <p className="mt-2 text-sm text-[#77718B] max-w-md mx-auto">
            {viewMode === 'active'
              ? 'Expired notices are automatically moved to the Historical Archive after their closing date (IST). Try clearing filters or switch to Historical Archive.'
              : 'When application deadlines pass in IST or notices are cancelled, they are safely preserved here instead of being deleted.'}
          </p>
          <button
            onClick={resetFilters}
            className="mt-5 px-5 py-2.5 rounded-xl bg-[#F3EEFF] text-[#7050D8] text-sm font-semibold hover:bg-[#E7DEFF] cursor-pointer"
          >
            Clear All Filters
          </button>
        </div>
      )}

      {/* Side-by-side Comparison Modal */}
      {showCompare && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#211B35]/45 backdrop-blur-sm p-4">
          <div className="w-full max-w-5xl max-h-[85vh] overflow-y-auto bg-white rounded-3xl p-6 sm:p-8 shadow-2xl border border-[#D9C8FF]">
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-display text-xl font-bold text-[#211B35]">Recruitment Comparison</h2>
              <button
                onClick={() => setShowCompare(false)}
                aria-label="Close comparison"
                className="p-2 rounded-xl hover:bg-[#F3EEFF] text-[#77718B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#7050D8]/15">
                    <th className="py-3 pr-4 text-xs font-semibold text-[#77718B] w-40">Criterion</th>
                    {compareItems.map((item) => (
                      <th key={item.id} className="py-3 px-4 font-bold text-[#211B35] min-w-[200px]">
                        {item.title}
                        <div className="text-xs font-normal text-[#77718B] mt-0.5">{item.orgName}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#7050D8]/10">
                  {[
                    { label: 'Category', fn: (r: Recruitment) => r.category },
                    { label: 'Vacancies', fn: (r: Recruitment) => r.vacancies ? r.vacancies.toLocaleString('en-IN') : 'Not specified' },
                    { label: 'Qualification', fn: (r: Recruitment) => r.minQualification || r.qualificationDetail || 'See PDF' },
                    { label: 'Age Limit', fn: (r: Recruitment) => (r.minAge || r.maxAge) ? `${r.minAge ?? '—'}–${r.maxAge ?? '—'} yrs` : 'See PDF' },
                    { label: 'Salary / Pay Level', fn: (r: Recruitment) => r.payLevel || r.salaryLabel || 'Not specified' },
                    { label: 'Application Fee', fn: (r: Recruitment) => r.applicationFee || 'See notice' },
                    { label: 'Effective Deadline (IST)', fn: (r: Recruitment) => getEffectiveDeadline(r) || 'Open / See notice' },
                    { label: 'Selection Process', fn: (r: Recruitment) => r.selectionProcess || 'Not specified' },
                  ].map((row) => (
                    <tr key={row.label}>
                      <td className="py-3 pr-4 text-xs font-semibold text-[#77718B]">{row.label}</td>
                      {compareItems.map((item) => (
                        <td key={item.id} className="py-3 px-4 text-xs text-[#211B35]">
                          {row.fn(item)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
