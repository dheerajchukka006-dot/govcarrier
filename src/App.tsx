/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { OfflineIndicator } from './components/PWAUI';
import { AnnouncementBanner } from './components/AnnouncementBanner';
import { HomePage } from './pages/HomePage';
import { ExplorePage } from './pages/ExplorePage';
import { DetailPage } from './pages/DetailPage';
import { EligibilityPage } from './pages/EligibilityPage';
import { ExamsAndResultsPage } from './pages/ExamsAndResultsPage';
import { SourcesPage } from './pages/SourcesPage';
import { AuthPage } from './pages/AuthPage';
import { CandidateWorkspacePage } from './pages/CandidateWorkspacePage';
import { PrepStudioPage } from './pages/PrepStudioPage';
import { CareerToolsPage } from './pages/CareerToolsPage';
import { AdminConsolePage } from './pages/AdminConsolePage';
import { PrivacyPage } from './pages/PrivacyPage';
import { AppDownloadPage } from './pages/AppDownloadPage';
import {
  createApplication,
  fetchOrganisations,
  fetchPublicExamEvents,
  fetchPublicRecruitments,
  fetchSavedJobs,
  fetchSources,
  removeSavedJob,
  saveRecruitmentForUser,
} from './services/firestoreService';
import type {
  AppView,
  ExamEvent,
  OfficialSource,
  Organisation,
  Recruitment,
  SavedJob,
} from './types/govcareer';

const CATEGORY_VIEW_META: Record<
  string,
  { title: string; subtitle: string; category?: string; categories?: string[]; jurisdiction?: string; sector?: string }
> = {
  explore: {
    title: 'Explore Opportunities',
    subtitle: 'Search verified central, state, defence, railway, banking, research, academic, and PSU recruitment notifications synced live from official pipelines.',
  },
  central: {
    title: 'Central Government Jobs',
    subtitle: 'UPSC, SSC, Central Ministries, subordinate offices, and national recruitment agencies.',
    jurisdiction: 'central',
    sector: 'government',
  },
  state: {
    title: 'State & UT Government Jobs',
    subtitle: 'State Public Service Commissions, recruitment boards, police, teaching, and departmental notices.',
    jurisdiction: 'state',
  },
  defence: {
    title: 'Defence & Agniveer Careers',
    subtitle: 'Indian Army, Navy, Air Force, Coast Guard, CAPF, Agniveer rallies, and civilian defence entries.',
    categories: ['Defence', 'Army & Agniveer', 'Indian Army & Agniveer', 'Indian Navy', 'Air Force & Agniveervayu', 'Indian Coast Guard', 'CAPF & Police'],
  },
  railways: {
    title: 'Indian Railways (RRB & RRC)',
    subtitle: 'Technical, non-technical, NTPC, ALP, Junior Engineer, and zone-wise railway recruitment.',
    categories: ['Railways', 'Railways & RRB'],
  },
  banking: {
    title: 'Banking & Financial Institutions',
    subtitle: 'RBI, SBI, IBPS, NABARD, SEBI, SIDBI, insurance, and public financial institution careers.',
    categories: ['Banking', 'Banking & Insurance'],
  },
  psu: {
    title: 'Public Sector Undertakings (PSU)',
    subtitle: 'Maharatna, Navratna, and Miniratna enterprises including ONGC, NTPC, IOCL, BHEL, Power Grid, and HAL.',
    categories: ['PSU', 'PSUs & Public Sector'],
    sector: 'psu',
  },
};

function GovCareerShell() {
  const { user, profile, authReady, isAdmin, updateProfile } = useAuth();
  const [view, setView] = useState<AppView>(() => {
    if (typeof window !== 'undefined') {
      if (window.location.pathname === '/admin') return 'admin';
      if (window.location.pathname === '/login') return 'auth';
      if (window.location.pathname === '/dashboard') return 'dashboard';
      if (window.location.pathname === '/app') return 'app_download';
    }
    return 'home';
  });
  const [searchFilters, setSearchFilters] = useState<{
    keyword?: string;
    category?: string;
    state?: string;
    qualification?: string;
  }>({});
  const [selectedRec, setSelectedRec] = useState<Recruitment | null>(null);

  const [recruitments, setRecruitments] = useState<Recruitment[]>([]);
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [sources, setSources] = useState<OfficialSource[]>([]);
  const [examEvents, setExamEvents] = useState<ExamEvent[]>([]);
  const [savedJobs, setSavedJobs] = useState<SavedJob[]>([]);
  const [loadingPublic, setLoadingPublic] = useState(true);

  const [syncError, setSyncError] = useState<string | null>(null);

  const loadPublicData = useCallback(async () => {
    setLoadingPublic(true);
    setSyncError(null);
    try {
      const [
        fsRecs,
        fsOrgs,
        fsSrcs,
        fsEvs,
        upOppsRes,
        upSrcsRes,
        upExamsRes,
      ] = await Promise.all([
        fetchPublicRecruitments(500).catch(() => [] as Recruitment[]),
        fetchOrganisations(200).catch(() => [] as Organisation[]),
        fetchSources(250).catch(() => [] as OfficialSource[]),
        fetchPublicExamEvents(200).catch(() => [] as ExamEvent[]),
        fetch('/api/opportunities?includeArchived=true').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/upstream/sources').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/upstream/exams').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);

      // Merge upstream real records + Firestore records by stable ID, preserving newer local amendments
      const mergedRecs = new Map<string, Recruitment>();
      const upItems: Recruitment[] = Array.isArray(upOppsRes?.items) ? upOppsRes.items : [];
      for (const item of upItems) {
        mergedRecs.set(item.id, item);
      }
      for (const localRec of fsRecs) {
        const existingUp = mergedRecs.get(localRec.id);
        if (!existingUp) {
          mergedRecs.set(localRec.id, localRec);
          continue;
        }
        // Always keep newer locally verified amendments (extended deadline / cancelled / manual edit)
        if (localRec.deadlineExtended && !existingUp.deadlineExtended) {
          mergedRecs.set(localRec.id, localRec);
          continue;
        }
        if (localRec.lastVerifiedAt && existingUp.lastVerifiedAt && localRec.lastVerifiedAt >= existingUp.lastVerifiedAt) {
          mergedRecs.set(localRec.id, localRec);
        }
      }

      // Merge sources (upstream 127 + any local Firestore sources)
      const mergedSources = new Map<string, OfficialSource>();
      const upSrcs: OfficialSource[] = Array.isArray(upSrcsRes?.items) ? upSrcsRes.items : [];
      for (const s of upSrcs) mergedSources.set(s.id, s);
      for (const s of fsSrcs) mergedSources.set(s.id, s);

      // Merge exams (upstream + Firestore)
      const mergedExams = new Map<string, ExamEvent>();
      const upExams: ExamEvent[] = Array.isArray(upExamsRes?.items) ? upExamsRes.items : [];
      for (const e of upExams) mergedExams.set(e.id, e);
      for (const e of fsEvs) mergedExams.set(e.id, e);

      const finalRecs = Array.from(mergedRecs.values());
      setRecruitments(finalRecs);
      setOrganisations(fsOrgs);
      setSources(Array.from(mergedSources.values()));
      setExamEvents(Array.from(mergedExams.values()));

      if (finalRecs.length === 0 && upOppsRes && upOppsRes.upstreamConnected === false) {
        setSyncError('Upstream recruitment feed is currently unreachable. Check Admin Console → Upstream Sync.');
      }
    } finally {
      setLoadingPublic(false);
    }
  }, []);

  const refreshSaved = useCallback(async () => {
    if (!user) {
      setSavedJobs([]);
      return;
    }
    try {
      setSavedJobs(await fetchSavedJobs(user.uid));
    } catch {
      setSavedJobs([]);
    }
  }, [user]);

  useEffect(() => {
    loadPublicData();
  }, [loadPublicData]);

  useEffect(() => {
    refreshSaved();
  }, [refreshSaved]);

  const savedIds = new Set(savedJobs.map((s) => s.recId));

  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname === '/admin') {
        setView('admin');
      } else if (window.location.pathname === '/login') {
        setView('auth');
      } else if (window.location.pathname === '/dashboard') {
        setView('dashboard');
      } else if (window.location.pathname === '/app') {
        setView('app_download');
      } else {
        setView((prev) => (prev === 'admin' || prev === 'auth' || prev === 'app_download' ? 'home' : prev));
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (next: AppView) => {
    setView(next);
    if (typeof window !== 'undefined') {
      const targetPath =
        next === 'admin'
          ? '/admin'
          : next === 'auth'
          ? '/login'
          : next === 'dashboard'
          ? '/dashboard'
          : next === 'app_download'
          ? '/app'
          : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    }
    if (next !== 'explore') {
      setSearchFilters({});
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Enforce clean redirect to login when signed out from protected views
  useEffect(() => {
    if (!authReady) return;
    if (!user && (view === 'dashboard' || view === 'saved' || view === 'tracker' || view === 'profile')) {
      setSavedJobs([]);
      setView('auth');
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.history.replaceState({}, '', '/login');
      }
    }
  }, [authReady, user, view]);

  const handleSearch = (filters: {
    keyword: string;
    category: string;
    state: string;
    qualification: string;
  }) => {
    setSearchFilters(filters);
    setView('explore');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenRecruitment = (rec: Recruitment) => {
    setSelectedRec(rec);
    setView('detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleSave = async (rec: Recruitment) => {
    if (!user) {
      navigate('auth');
      return;
    }
    if (savedIds.has(rec.id)) {
      await removeSavedJob(user.uid, rec.id);
    } else {
      await saveRecruitmentForUser(user.uid, rec);
    }
    await refreshSaved();
  };

  const handleTrackApplication = async (rec: Recruitment) => {
    if (!user) {
      navigate('auth');
      throw new Error('Sign in with Google to track applications.');
    }
    await createApplication(user.uid, {
      recId: rec.id,
      title: rec.title,
      orgName: rec.orgName,
      status: 'interested',
      deadline: rec.deadline || '',
    });
  };

  const renderMain = () => {
    if (view === 'home') {
      return (
        <HomePage
          recruitments={recruitments}
          organisations={organisations}
          sources={sources}
          examEvents={examEvents}
          savedIds={savedIds}
          profile={profile}
          loading={loadingPublic}
          onNavigate={navigate}
          onSearch={handleSearch}
          onOpenRecruitment={handleOpenRecruitment}
          onToggleSave={handleToggleSave}
        />
      );
    }

    if (view in CATEGORY_VIEW_META) {
      const meta = CATEGORY_VIEW_META[view];
      return (
        <ExplorePage
          key={`${view}-${JSON.stringify(searchFilters)}`}
          title={meta.title}
          subtitle={meta.subtitle}
          recruitments={recruitments}
          initialFilters={{
            ...searchFilters,
            category: searchFilters.category || meta.category,
            categories: meta.categories,
            jurisdiction: meta.jurisdiction,
            sector: meta.sector,
          }}
          savedIds={savedIds}
          profile={profile}
          loading={loadingPublic}
          onOpenRecruitment={handleOpenRecruitment}
          onToggleSave={handleToggleSave}
        />
      );
    }

    if (view === 'detail' && selectedRec) {
      return (
        <DetailPage
          recruitment={selectedRec}
          isSaved={savedIds.has(selectedRec.id)}
          profile={profile}
          onBack={() => navigate('explore')}
          onToggleSave={handleToggleSave}
          onTrackApplication={handleTrackApplication}
          onGoEligibility={() => navigate('eligibility')}
        />
      );
    }

    if (view === 'eligibility') {
      return (
        <EligibilityPage
          recruitments={recruitments}
          profile={profile}
          onSaveProfile={user ? updateProfile : null}
          onOpenRecruitment={handleOpenRecruitment}
        />
      );
    }

    if (view === 'exams' || view === 'results') {
      return (
        <ExamsAndResultsPage
          mode={view}
          events={examEvents}
          loading={loadingPublic}
        />
      );
    }

    if (view === 'sources') {
      return (
        <SourcesPage
          organisations={organisations}
          sources={sources}
          loading={loadingPublic}
        />
      );
    }

    if (view === 'prep') {
      return <PrepStudioPage />;
    }

    if (view === 'tools') {
      return <CareerToolsPage />;
    }



    if (view === 'auth') {
      return <AuthPage onSuccess={() => navigate(isAdmin ? 'admin' : 'dashboard')} />;
    }

    if (view === 'dashboard' || view === 'saved' || view === 'tracker' || view === 'profile') {
      return (
        <CandidateWorkspacePage
          initialTab={view}
          recruitments={recruitments}
          savedJobs={savedJobs}
          onRefreshSaved={refreshSaved}
          onOpenRecruitment={handleOpenRecruitment}
          onNavigate={navigate}
        />
      );
    }

    if (view === 'admin') {
      return <AdminConsolePage onDataChanged={loadPublicData} onNavigate={navigate} />;
    }

    if (view === 'privacy') {
      return <PrivacyPage />;
    }

    if (view === 'app_download') {
      return <AppDownloadPage onNavigate={navigate} />;
    }

    return (
      <HomePage
        recruitments={recruitments}
        organisations={organisations}
        sources={sources}
        examEvents={examEvents}
        savedIds={savedIds}
        profile={profile}
        loading={loadingPublic}
        onNavigate={navigate}
        onSearch={handleSearch}
        onOpenRecruitment={handleOpenRecruitment}
        onToggleSave={handleToggleSave}
      />
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9FD] text-[#211B35]">
      <Navbar activeView={view} onNavigate={navigate} />
      {view !== 'admin' && <AnnouncementBanner onNavigate={navigate} />}
      {syncError && (
        <div className="bg-[#FEF2F2] border-b border-[#FECACA] px-4 py-2 text-center text-xs font-semibold text-[#B91C1C]">
          {syncError}
        </div>
      )}
      <main className="flex-1 w-full pb-16 md:pb-0">{renderMain()}</main>
      <Footer onNavigate={navigate} />
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <GovCareerShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
