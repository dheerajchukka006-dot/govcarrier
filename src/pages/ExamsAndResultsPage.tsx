import React, { useMemo, useState } from 'react';
import { Calendar, ExternalLink, FileText, Search } from 'lucide-react';
import type { ExamEvent, ExamEventType } from '../types/govcareer';

interface ExamsAndResultsPageProps {
  mode: 'exams' | 'results';
  events: ExamEvent[];
  loading: boolean;
}

const TYPE_LABELS: Record<ExamEventType, string> = {
  exam: 'Examination',
  deadline: 'Application Deadline',
  correction: 'Correction Window',
  admit_card: 'Admit Card',
  answer_key: 'Answer Key',
  result: 'Result / Merit List',
  interview: 'Interview / DV',
};

export const ExamsAndResultsPage: React.FC<ExamsAndResultsPageProps> = ({
  mode,
  events,
  loading,
}) => {
  const [selectedType, setSelectedType] = useState<string>(
    mode === 'results' ? 'admit_card' : 'all'
  );
  const [search, setSearch] = useState('');

  const tabs =
    mode === 'results'
      ? [
          { value: 'all', label: 'All Releases' },
          { value: 'admit_card', label: 'Admit Cards' },
          { value: 'answer_key', label: 'Answer Keys' },
          { value: 'result', label: 'Results & Merit Lists' },
          { value: 'interview', label: 'Interview & DV' },
        ]
      : [
          { value: 'all', label: 'All Events' },
          { value: 'exam', label: 'Exam Dates' },
          { value: 'deadline', label: 'Deadlines' },
          { value: 'correction', label: 'Correction Windows' },
        ];

  const allowedTypes =
    mode === 'results'
      ? ['admit_card', 'answer_key', 'result', 'interview']
      : ['exam', 'deadline', 'correction', 'admit_card', 'answer_key', 'result', 'interview'];

  const filtered = useMemo(() => {
    return events.filter((e) => {
      if (!allowedTypes.includes(e.type)) return false;
      if (selectedType !== 'all' && e.type !== selectedType) return false;
      if (search.trim()) {
        const kw = search.toLowerCase();
        return (
          e.title.toLowerCase().includes(kw) ||
          e.orgName.toLowerCase().includes(kw) ||
          (e.category || '').toLowerCase().includes(kw)
        );
      }
      return true;
    });
  }, [events, selectedType, search, mode]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
      <div className="max-w-3xl mb-8">
        <p className="text-xs font-semibold text-[#7050D8]">
          {mode === 'results' ? 'Official Releases Portal' : 'Unified Examination Timeline'}
        </p>
        <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-[#211B35] tracking-tight">
          {mode === 'results'
            ? 'Admit Cards, Answer Keys & Results'
            : 'Examination Calendar'}
        </h1>
        <p className="mt-2 text-sm text-[#77718B]">
          {mode === 'results'
            ? 'Direct links to verified official hall tickets, provisional and final answer keys, objection windows, and result publications. Nothing is listed before official release.'
            : 'Track verified application deadlines, correction windows, and examination schedules across Indian recruitment authorities.'}
        </p>
      </div>

      {/* Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#F3EEFF] w-fit">
          {tabs.map((tab) => (
            <button
              key={tab.value}
              onClick={() => setSelectedType(tab.value)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                selectedType === tab.value
                  ? 'bg-white text-[#7050D8] shadow-sm'
                  : 'text-[#77718B] hover:text-[#211B35]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-[#77718B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by exam or authority…"
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
          />
        </div>
      </div>

      {/* List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-white border border-[#7050D8]/10 animate-pulse" />
          ))}
        </div>
      ) : filtered.length > 0 ? (
        <div className="elevated-card rounded-3xl overflow-hidden divide-y divide-[#7050D8]/10">
          {filtered.map((ev) => (
            <div key={ev.id} className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAF9FD] transition-colors">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#7050D8]">
                  {TYPE_LABELS[ev.type]} · {ev.orgName}
                  {ev.state ? ` · ${ev.state}` : ''}
                </p>
                <h3 className="text-base font-bold text-[#211B35]">{ev.title}</h3>
                {ev.instructions && (
                  <p className="text-xs text-[#77718B] max-w-2xl leading-relaxed">{ev.instructions}</p>
                )}
              </div>
              <div className="flex sm:flex-col items-center sm:items-end gap-3 shrink-0">
                <span className="text-xs font-semibold text-[#211B35] font-mono-num">
                  {ev.eventDate}
                </span>
                <a
                  href={ev.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F3EEFF] hover:bg-[#E7DEFF] text-[#7050D8] text-xs font-semibold"
                >
                  Official Link
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="elevated-card rounded-3xl p-10 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#F3EEFF] text-[#7050D8] flex items-center justify-center mx-auto mb-4">
            {mode === 'results' ? <FileText className="w-6 h-6" /> : <Calendar className="w-6 h-6" />}
          </div>
          <h3 className="text-lg font-bold text-[#211B35]">
            No verified {mode === 'results' ? 'releases' : 'events'} published for this filter
          </h3>
          <p className="mt-2 text-sm text-[#77718B] max-w-md mx-auto">
            GovCareer publishes examination schedules, admit cards, answer keys, and merit lists only after verification against official recruitment portals.
          </p>
        </div>
      )}
    </div>
  );
};
