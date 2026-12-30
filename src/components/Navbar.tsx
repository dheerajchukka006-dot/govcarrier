import React, { useState } from 'react';
import {
  Bookmark,
  Calendar,
  Compass,
  Home,
  Loader2,
  LogOut,
  Menu,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppView } from '../types/govcareer';
import { PWAInstallButton } from './PWAUI';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
}

const DESKTOP_LINKS: { label: string; view: AppView }[] = [
  { label: 'Explore', view: 'explore' },
  { label: 'Eligibility', view: 'eligibility' },
  { label: 'Exams', view: 'exams' },
  { label: 'Results', view: 'results' },
  { label: 'Prep', view: 'prep' },
];

export const Navbar: React.FC<NavbarProps> = ({ activeView, onNavigate }) => {
  const { user, profile, isAdmin, signOut, signingOut, signOutError } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const go = (view: AppView) => {
    setMenuOpen(false);
    onNavigate(view);
  };

  const handleSignOut = async () => {
    const ok = await signOut();
    if (ok) {
      setMenuOpen(false);
      onNavigate('auth');
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-white/80 backdrop-blur-xl border-b border-[#7050D8]/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          {/* Brand Wordmark */}
          <button
            type="button"
            onClick={() => go('home')}
            className="flex items-center gap-2.5 shrink-0 cursor-pointer group"
            aria-label="GovCareer Home"
          >
            <img
              src="/icon.svg"
              alt="GovCareer"
              className="w-8 h-8 rounded-xl shadow-sm group-hover:scale-105 transition-transform"
            />
            <span className="font-display text-lg font-bold tracking-tight text-[#211B35] whitespace-nowrap">
              GovCareer
            </span>
          </button>

          {/* Desktop Navigation — clean single-line text links */}
          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-[#77718B]">
            {DESKTOP_LINKS.map((item) => {
              const active = activeView === item.view;
              return (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => go(item.view)}
                  className={`relative py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'text-[#7050D8] font-semibold' : 'hover:text-[#211B35]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute left-0 right-0 -bottom-1 h-0.5 rounded-full bg-[#7050D8]" />
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => go('tools')}
              className={`relative py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'tools' ? 'text-[#7050D8] font-semibold' : 'hover:text-[#211B35]'
              }`}
            >
              Tools
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => go('admin')}
                className={`inline-flex items-center gap-1.5 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeView === 'admin'
                    ? 'text-[#7050D8] font-semibold'
                    : 'text-[#211B35] hover:text-[#7050D8]'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                Admin
              </button>
            )}
          </nav>

          {/* Right Action */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:block">
              <PWAInstallButton compact />
            </div>
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => go('dashboard')}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#F3EEFF] hover:bg-[#E7DEFF] text-[#211B35] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {profile?.photoURL ? (
                    <img
                      src={profile.photoURL}
                      alt={profile.displayName || 'User'}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full object-cover"
                    />
                  ) : (
                    <User className="w-4 h-4 text-[#7050D8]" />
                  )}
                  <span className="hidden sm:inline max-w-[110px] truncate">
                    {profile?.displayName?.split(' ')[0] || user.displayName?.split(' ')[0] || 'Dashboard'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                  aria-label="Sign Out"
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D9C8FF] bg-white hover:bg-[#FEF2F2] hover:border-[#FECACA] hover:text-[#B91C1C] text-[#77718B] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {signingOut ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5" />
                  )}
                  <span>{signingOut ? 'Signing Out…' : 'Sign Out'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => go('auth')}
                className="px-4 py-2 rounded-xl cta-violet text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
            )}
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#211B35] hover:bg-[#F3EEFF] transition-colors cursor-pointer"
            >
              {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {signOutError && (
          <div className="bg-[#FEF2F2] border-t border-[#FECACA] px-4 py-2 text-center text-xs font-semibold text-[#B91C1C]">
            {signOutError}
          </div>
        )}

        {/* Slide-down mobile/tablet drawer */}
        {menuOpen && (
          <div className="lg:hidden border-t border-[#7050D8]/10 bg-white/95 backdrop-blur-xl px-4 py-4 shadow-xl">
            <div className="grid grid-cols-2 gap-1.5 text-sm font-medium">
              {[
                { label: 'Home', view: 'home' as AppView },
                { label: 'Explore Jobs', view: 'explore' as AppView },
                { label: 'Central Govt', view: 'central' as AppView },
                { label: 'State Govt', view: 'state' as AppView },
                { label: 'Defence', view: 'defence' as AppView },
                { label: 'Railways', view: 'railways' as AppView },
                { label: 'Banking', view: 'banking' as AppView },
                { label: 'PSU Jobs', view: 'psu' as AppView },
                { label: 'Eligibility Check', view: 'eligibility' as AppView },
                { label: 'Exam Calendar', view: 'exams' as AppView },
                { label: 'Results Centre', view: 'results' as AppView },
                { label: 'Exam Preparation', view: 'prep' as AppView },
                { label: 'Career Tools', view: 'tools' as AppView },
                { label: 'Official Sources', view: 'sources' as AppView },
                { label: 'Android App (APK)', view: 'app_download' as AppView },
                { label: 'Saved Jobs', view: 'saved' as AppView },
                { label: 'Application Tracker', view: 'tracker' as AppView },
                ...(isAdmin ? [{ label: 'Admin Console', view: 'admin' as AppView }] : []),
              ].map((link) => (
                <button
                  key={link.view}
                  type="button"
                  onClick={() => go(link.view)}
                  className={`text-left px-3 py-2.5 rounded-xl transition-colors cursor-pointer ${
                    activeView === link.view
                      ? 'bg-[#F3EEFF] text-[#7050D8] font-semibold'
                      : 'text-[#211B35] hover:bg-[#FAF9FD]'
                  }`}
                >
                  {link.label}
                </button>
              ))}
            </div>
            <div className="mt-4 pt-3 border-t border-[#7050D8]/10 flex items-center justify-between gap-3">
              <PWAInstallButton compact />
              {user ? (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-semibold text-[#B91C1C] cursor-pointer disabled:opacity-60"
                >
                  {signingOut ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5" />
                  )}
                  {signingOut ? 'Signing Out…' : 'Sign Out'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => go('auth')}
                  className="px-4 py-2 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer"
                >
                  Candidate Sign In
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/92 backdrop-blur-xl border-t border-[#7050D8]/12 pb-safe"
      >
        <div className="grid grid-cols-5 h-15 items-center">
          {[
            { label: 'Home', view: 'home' as AppView, icon: Home },
            { label: 'Explore', view: 'explore' as AppView, icon: Compass },
            { label: 'Saved', view: 'saved' as AppView, icon: Bookmark },
            { label: 'Exams', view: 'exams' as AppView, icon: Calendar },
            { label: 'Profile', view: (user ? 'dashboard' : 'auth') as AppView, icon: User },
          ].map((tab) => {
            const Icon = tab.icon;
            const active =
              activeView === tab.view ||
              (tab.label === 'Profile' && (activeView === 'profile' || activeView === 'tracker'));
            return (
              <button
                key={tab.label}
                type="button"
                onClick={() => go(tab.view)}
                className={`flex flex-col items-center justify-center min-h-[44px] transition-colors cursor-pointer ${
                  active ? 'text-[#7050D8]' : 'text-[#77718B]'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 1.9} />
                <span className="text-[10px] font-medium mt-0.5 tracking-tight">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
