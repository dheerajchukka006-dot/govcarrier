import React from 'react';
import type { AppView } from '../types/govcareer';
import { PWAInstallButton } from './PWAUI';

interface FooterProps {
  onNavigate: (view: AppView) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  return (
    <footer className="border-t border-[#7050D8]/12 bg-white pb-24 md:pb-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-4 space-y-3">
            <div className="flex items-center gap-2.5">
              <img src="/icon.svg" alt="GovCareer" className="w-7 h-7 rounded-lg" />
              <span className="font-display text-lg font-bold text-[#211B35]">GovCareer</span>
            </div>
            <p className="text-sm text-[#77718B] max-w-sm leading-relaxed">
              Every Opportunity. Every Career. One Platform. Verified Indian government recruitment intelligence with traceable official sources and deterministic eligibility checks.
            </p>
            <div className="pt-1">
              <PWAInstallButton compact />
            </div>
          </div>

          <div className="md:col-span-2 space-y-2.5">
            <h4 className="text-xs font-semibold text-[#211B35] tracking-wide">Categories</h4>
            <ul className="space-y-2 text-sm text-[#77718B]">
              {[
                { label: 'Central Government', view: 'central' as AppView },
                { label: 'State Government', view: 'state' as AppView },
                { label: 'Defence & Agniveer', view: 'defence' as AppView },
                { label: 'Railways', view: 'railways' as AppView },
                { label: 'Banking & Finance', view: 'banking' as AppView },
                { label: 'PSU Careers', view: 'psu' as AppView },
              ].map((l) => (
                <li key={l.label}>
                  <button onClick={() => onNavigate(l.view)} className="hover:text-[#7050D8] transition-colors cursor-pointer">
                    {l.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-3 space-y-2.5">
            <h4 className="text-xs font-semibold text-[#211B35] tracking-wide">Candidate Workspace</h4>
            <ul className="space-y-2 text-sm text-[#77718B]">
              {[
                { label: 'Eligibility Checker', view: 'eligibility' as AppView },
                { label: 'Examination Calendar', view: 'exams' as AppView },
                { label: 'Admit Cards & Results', view: 'results' as AppView },
                { label: 'Exam Preparation Studio', view: 'prep' as AppView },
                { label: 'Pay Level & Career Tools', view: 'tools' as AppView },
                { label: 'Official Source Registry', view: 'sources' as AppView },
                { label: 'Download Android App', view: 'app_download' as AppView },
              ].map((l) => (
                <li key={l.label}>
                  <button onClick={() => onNavigate(l.view)} className="hover:text-[#7050D8] transition-colors cursor-pointer">
                    {l.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-3 space-y-2.5">
            <h4 className="text-xs font-semibold text-[#211B35] tracking-wide">Transparency & Policy</h4>
            <p className="text-xs text-[#77718B] leading-relaxed">
              GovCareer is an independent recruitment intelligence platform and is not affiliated with any government agency. Final eligibility, exam schedules, and selection decisions rest solely with the respective recruiting authority.
            </p>
            <div className="pt-2 flex items-center gap-4 text-xs font-medium text-[#7050D8]">
              <button onClick={() => onNavigate('privacy')} className="hover:underline cursor-pointer">
                Privacy & Terms
              </button>
              <button onClick={() => onNavigate('sources')} className="hover:underline cursor-pointer">
                Source Coverage
              </button>
            </div>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-[#7050D8]/10 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#77718B]">
          <span>© {new Date().getFullYear()} GovCareer. All rights reserved.</span>
          <span>Always apply only through verified official authority portals.</span>
        </div>
      </div>
    </footer>
  );
};
