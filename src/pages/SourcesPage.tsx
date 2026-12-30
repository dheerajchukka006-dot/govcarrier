import React, { useMemo, useState } from 'react';
import { ExternalLink, Globe, Search } from 'lucide-react';
import { CANONICAL_INDIAN_ORGANISATIONS } from '../data/indianCatalog';
import type { OfficialSource, Organisation } from '../types/govcareer';

interface SourcesPageProps {
  organisations: Organisation[];
  sources: OfficialSource[];
  loading: boolean;
}

export const SourcesPage: React.FC<SourcesPageProps> = ({
  organisations,
  sources,
  loading,
}) => {
  const [search, setSearch] = useState('');
  const [jurisdiction, setJurisdiction] = useState<'all' | 'central' | 'state'>('all');

  const displayList = useMemo(() => {
    const base =
      sources.length > 0
        ? sources.map((s) => ({
            id: s.id,
            name: s.orgName || s.department || 'Official Source',
            shortName: (s.department || s.orgName || 'SRC').slice(0, 12),
            category: s.category,
            jurisdiction: s.jurisdiction,
            state: s.state || 'All India',
            officialUrl: s.officialUrl,
            recruitmentUrl: s.recruitmentUrl,
            description: s.notes || (s.schedule ? `Schedule: ${s.schedule}` : ''),
            healthStatus: s.healthStatus || 'manual_only',
            inDatabase: true,
          }))
        : organisations.length > 0
        ? organisations.map((o) => ({
            id: o.id,
            name: o.name,
            shortName: o.shortName,
            category: o.category,
            jurisdiction: o.jurisdiction,
            state: o.state || 'All India',
            officialUrl: o.officialUrl,
            recruitmentUrl: o.recruitmentUrl,
            description: o.description || '',
            healthStatus: 'manual_only' as const,
            inDatabase: true,
          }))
        : CANONICAL_INDIAN_ORGANISATIONS.map((o) => ({
            ...o,
            healthStatus: 'manual_only' as const,
            inDatabase: false,
          }));

    return base.filter((item) => {
      if (jurisdiction !== 'all' && item.jurisdiction !== jurisdiction) return false;
      if (search.trim()) {
        const kw = search.toLowerCase();
        return (
          item.name.toLowerCase().includes(kw) ||
          item.shortName.toLowerCase().includes(kw) ||
          item.category.toLowerCase().includes(kw) ||
          item.state.toLowerCase().includes(kw)
        );
      }
      return true;
    });
  }, [organisations, sources, search, jurisdiction]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
      <div className="max-w-3xl mb-8">
        <p className="text-xs font-semibold text-[#7050D8]">Source Transparency</p>
        <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-[#211B35] tracking-tight">
          Official Recruitment Source Registry
        </h1>
        <p className="mt-2 text-sm text-[#77718B] leading-relaxed">
          Traceable directory of Indian recruitment authorities across Central Ministries, Defence, Railways, Banking, Research, PSUs, and State PSCs. Monitoring status is reported honestly — authorities requiring manual review are explicitly labeled.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F3EEFF] w-fit">
          {(['all', 'central', 'state'] as const).map((val) => (
            <button
              key={val}
              onClick={() => setJurisdiction(val)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                jurisdiction === val ? 'bg-white text-[#7050D8] shadow-sm' : 'text-[#77718B] hover:text-[#211B35]'
              }`}
            >
              {val === 'all' ? 'All India' : `${val} Authorities`}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#77718B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search organisation or state…"
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
          />
        </div>
      </div>

      {!loading && sources.length === 0 && organisations.length === 0 && (
        <div className="mb-6 rounded-2xl bg-[#F3EEFF] border border-[#D9C8FF] p-4 text-xs text-[#211B35] leading-relaxed">
          Showing canonical Indian reference directory ({CANONICAL_INDIAN_ORGANISATIONS.length} authorities). Administrators can synchronize this registry into Firestore from the Admin Console to enable live source connectivity checks.
        </div>
      )}
      {!loading && sources.length > 0 && (
        <p className="mb-4 text-xs font-semibold text-[#77718B] font-mono-num">
          Showing {displayList.length} of {sources.length} registered official sources
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {displayList.map((org) => (
          <div key={org.id} className="elevated-card rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#F3EEFF] text-[#7050D8] flex items-center justify-center shrink-0">
                  <Globe className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-semibold text-[#77718B] capitalize">
                  {org.healthStatus.replace('_', ' ')}
                </span>
              </div>
              <h3 className="mt-3 text-base font-bold text-[#211B35] leading-snug">{org.name}</h3>
              <p className="mt-1 text-xs text-[#7050D8] font-medium">
                {org.category} · {org.state}
              </p>
              {org.description && (
                <p className="mt-2 text-xs text-[#77718B] leading-relaxed">{org.description}</p>
              )}
            </div>
            <div className="pt-3 border-t border-[#7050D8]/10 flex items-center justify-between gap-2 text-xs font-semibold">
              <a
                href={org.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#77718B] hover:text-[#211B35] inline-flex items-center gap-1"
              >
                Portal
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={org.recruitmentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#7050D8] hover:underline inline-flex items-center gap-1"
              >
                Recruitment Page
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
