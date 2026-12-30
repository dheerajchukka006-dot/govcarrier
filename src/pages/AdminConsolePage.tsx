import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  Globe,
  History,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Menu,
  MessageSquareWarning,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  BellRing,
  Megaphone,
  Smartphone,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import { ROLE_LABELS } from '../lib/adminConfig';
import {
  INDIAN_STATES_AND_UTS,
  QUALIFICATIONS,
  RECRUITMENT_CATEGORIES,
} from '../data/indianCatalog';
import {
  applyLifecycleTransitions,
  deleteRecruitmentAdmin,
  extendRecruitmentDeadline,
  fetchAllExamEventsAdmin,
  fetchAllRecruitmentsAdmin,
  fetchAuditLogs,
  fetchSources,
  initializeCanonicalDirectory,
  mirrorUpstreamToFirestore,
  updateSourceHealth,
  upsertExamEvent,
  upsertRecruitment,
} from '../services/firestoreService';
import { computeLifecycleState, type ExpiryTransition } from '../lib/lifecycle';
import { AdminOverviewSection } from '../components/admin/AdminOverviewSection';
import { AdminUsersSection, type AdminUserStatsSummary } from '../components/admin/AdminUsersSection';
import { AdminSecuritySection } from '../components/admin/AdminSecuritySection';
import { AdminRolesSection } from '../components/admin/AdminRolesSection';
import { AdminAuditSection } from '../components/admin/AdminAuditSection';
import { AdminIssuesSection } from '../components/admin/AdminIssuesSection';
import { AdminPlatformSection } from '../components/admin/AdminPlatformSection';
import { AdminAiUsageSection } from '../components/admin/AdminAiUsageSection';
import type {
  AdminDashboardMetrics,
  AdminUserDetail,
  AdminUserRecord,
  AppView,
  AuditLog,
  ExamEvent,
  ExamEventType,
  OfficialSource,
  Recruitment,
  ReportedIssue,
  SecurityEvent,
  UpstreamSyncStatus,
  UserRole,
  VerificationStatus,
} from '../types/govcareer';

interface AdminConsolePageProps {
  onDataChanged: () => Promise<void>;
  onNavigate?: (view: AppView) => void;
}

type AdminTab =
  | 'overview'
  | 'users'
  | 'security'
  | 'issues'
  | 'roles'
  | 'audit'
  | 'sync'
  | 'recruitments'
  | 'ai_extract'
  | 'exams'
  | 'sources'
  | 'releases'
  | 'announcements'
  | 'notifications'
  | 'ai_usage';

export const AdminConsolePage: React.FC<AdminConsolePageProps> = ({
  onDataChanged,
  onNavigate,
}) => {
  const {
    user,
    authReady,
    isAdmin,
    isSuperAdmin,
    adminRole,
    adminPermissions,
    signOut,
    signingOut,
    signOutError,
  } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Admin API data states
  const [metrics, setMetrics] = useState<AdminDashboardMetrics | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(false);

  const [dirUsers, setDirUsers] = useState<AdminUserRecord[]>([]);
  const [dirTotal, setDirTotal] = useState(0);
  const [dirPage, setDirPage] = useState(1);
  const [dirTotalPages, setDirTotalPages] = useState(1);
  const [dirLoading, setDirLoading] = useState(false);
  const [userStats, setUserStats] = useState<AdminUserStatsSummary | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [staffUsers, setStaffUsers] = useState<AdminUserRecord[]>([]);
  const [inspectUid, setInspectUid] = useState<string | null>(null);

  const [securityEvents, setSecurityEvents] = useState<SecurityEvent[]>([]);
  const [activeSessions, setActiveSessions] = useState<number | null>(null);
  const [securityLoading, setSecurityLoading] = useState(false);

  const [issues, setIssues] = useState<ReportedIssue[]>([]);
  const [issuesLoading, setIssuesLoading] = useState(false);

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  // Recruitment & operational states
  const [recruitments, setRecruitments] = useState<Recruitment[]>([]);
  const [events, setEvents] = useState<ExamEvent[]>([]);
  const [sources, setSources] = useState<OfficialSource[]>([]);
  const [opsLoading, setOpsLoading] = useState(false);

  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Recruitment form
  const [editingId, setEditingId] = useState('');
  const [orgName, setOrgName] = useState('');
  const [title, setTitle] = useState('');
  const [postName, setPostName] = useState('');
  const [advtNo, setAdvtNo] = useState('');
  const [category, setCategory] = useState<string>('Central Government');
  const [jurisdiction, setJurisdiction] = useState<'central' | 'state'>('central');
  const [state, setState] = useState('All India');
  const [vacancies, setVacancies] = useState('');
  const [minQualification, setMinQualification] = useState('Graduate');
  const [qualificationDetail, setQualificationDetail] = useState('');
  const [minAge, setMinAge] = useState('18');
  const [maxAge, setMaxAge] = useState('30');
  const [ageCutoffDate, setAgeCutoffDate] = useState('');
  const [salaryLabel, setSalaryLabel] = useState('');
  const [payLevel, setPayLevel] = useState('');
  const [applicationFee, setApplicationFee] = useState('');
  const [deadline, setDeadline] = useState('');
  const [examDate, setExamDate] = useState('');
  const [selectionProcess, setSelectionProcess] = useState('');
  const [officialPageUrl, setOfficialPageUrl] = useState('');
  const [officialPdfUrl, setOfficialPdfUrl] = useState('');
  const [officialApplyUrl, setOfficialApplyUrl] = useState('');
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>('pending_review');
  const [sourceNote, setSourceNote] = useState('');
  const [extractedByAI, setExtractedByAI] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<Recruitment | null>(null);
  const [deleting, setDeleting] = useState(false);

  // AI Extract
  const [rawNotice, setRawNotice] = useState('');
  const [rawSourceUrl, setRawSourceUrl] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [missingFields, setMissingFields] = useState<string[]>([]);

  // Exam Event form
  const [evOrg, setEvOrg] = useState('');
  const [evTitle, setEvTitle] = useState('');
  const [evType, setEvType] = useState<ExamEventType>('exam');
  const [evDate, setEvDate] = useState('');
  const [evUrl, setEvUrl] = useState('');
  const [evInstructions, setEvInstructions] = useState('');

  // Source check & feed scan state
  const [checkingSourceId, setCheckingSourceId] = useState<string | null>(null);
  const [scanningSourceId, setScanningSourceId] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<{
    orgName: string;
    pageTitle: string;
    statusCode: number;
    statusText: string;
    captchaLikely?: boolean;
    discoveredLinks: Array<{ url: string; label: string; isPdf: boolean }>;
  } | null>(null);
  const [initLoading, setInitLoading] = useState(false);

  // IST Expiry sweep state
  const [sweeping, setSweeping] = useState(false);
  const [sweepResult, setSweepResult] = useState<{
    todayIST: string;
    summary: {
      total: number;
      active: number;
      closingSoon: number;
      extended: number;
      expired: number;
      cancelled: number;
      pendingReview: number;
    };
    transitions: ExpiryTransition[];
  } | null>(null);

  // Extend deadline modal state
  const [extendTarget, setExtendTarget] = useState<Recruitment | null>(null);
  const [extendDate, setExtendDate] = useState('');
  const [extendNote, setExtendNote] = useState('');
  const [extending, setExtending] = useState(false);

  // Upstream sync state
  const [upstreamStatus, setUpstreamStatus] = useState<{
    configured: boolean;
    baseUrl?: string;
    reachable: boolean;
    statusCode: number;
    activeCount?: number;
    archivedCount?: number;
    totalSynced?: number;
    message?: string;
  } | null>(null);
  const [syncTelemetry, setSyncTelemetry] = useState<UpstreamSyncStatus | null>(null);
  const [syncingNow, setSyncingNow] = useState(false);
  const [mirroring, setMirroring] = useState(false);

  const authFetch = useCallback(
    async (input: string, init?: RequestInit): Promise<Response> => {
      if (!user) throw new Error('Sign in required.');
      const idToken = await user.getIdToken();
      const headers = new Headers(init?.headers || {});
      headers.set('Authorization', `Bearer ${idToken}`);
      if (init?.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(input, { ...init, headers });
    },
    [user]
  );

  const loadMetrics = useCallback(async () => {
    if (!user || !isAdmin) return;
    setMetricsLoading(true);
    try {
      const res = await authFetch('/api/admin/dashboard');
      if (res.ok) {
        setMetrics((await res.json()) as AdminDashboardMetrics);
      }
    } catch {
      // Leave metrics null if unreachable
    } finally {
      setMetricsLoading(false);
    }
  }, [authFetch, isAdmin, user]);

  const loadUserStats = useCallback(async () => {
    if (!user || !adminPermissions.viewUsers) return;
    try {
      const res = await authFetch('/api/admin/users/stats');
      if (res.ok) {
        const data = (await res.json()) as AdminUserStatsSummary;
        setUserStats(data);
        if (data.lastSyncedAt) setLastSyncedAt(data.lastSyncedAt);
      }
    } catch {
      // Non-fatal
    }
  }, [adminPermissions.viewUsers, authFetch, user]);

  const loadDirectoryUsers = useCallback(
    async (params: {
      q: string;
      role: string;
      status: string;
      provider: string;
      verified: string;
      dateFrom: string;
      dateTo: string;
      sort: 'newest' | 'oldest';
      page: number;
    }) => {
      if (!user || !adminPermissions.viewUsers) return;
      setDirLoading(true);
      try {
        const qs = new URLSearchParams({
          page: String(params.page),
          pageSize: '25',
          sort: params.sort,
        });
        if (params.q) qs.set('q', params.q);
        if (params.role && params.role !== 'all') qs.set('role', params.role);
        if (params.status && params.status !== 'all') qs.set('status', params.status);
        if (params.provider && params.provider !== 'all') qs.set('provider', params.provider);
        if (params.verified && params.verified !== 'all') qs.set('verified', params.verified);
        if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
        if (params.dateTo) qs.set('dateTo', params.dateTo);

        const [res] = await Promise.all([
          authFetch(`/api/admin/users?${qs.toString()}`),
          loadUserStats(),
        ]);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Unable to load users.');
        const items = (Array.isArray(data.items) ? data.items : []) as AdminUserRecord[];
        setDirUsers(items);
        setDirTotal(Number(data.total || items.length));
        setDirPage(Number(data.page || 1));
        setDirTotalPages(Number(data.totalPages || 1));
        if (typeof data.lastSyncedAt === 'string') setLastSyncedAt(data.lastSyncedAt);
        if (
          params.page === 1 &&
          !params.q &&
          params.role === 'all' &&
          params.status === 'all' &&
          params.provider === 'all' &&
          params.verified === 'all' &&
          !params.dateFrom &&
          !params.dateTo
        ) {
          setStaffUsers(items.filter((u) => u.role !== 'candidate'));
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load user directory.');
      } finally {
        setDirLoading(false);
      }
    },
    [adminPermissions.viewUsers, authFetch, loadUserStats, user]
  );

  const loadSecurityEvents = useCallback(
    async (eventType = 'all', q = '') => {
      if (!user || !adminPermissions.viewSecurityAnalytics) return;
      setSecurityLoading(true);
      try {
        const qs = new URLSearchParams();
        if (eventType && eventType !== 'all') qs.set('eventType', eventType);
        if (q) qs.set('q', q);
        const res = await authFetch(`/api/admin/security-events?${qs.toString()}`);
        if (res.ok) {
          const data = await res.json();
          setSecurityEvents(Array.isArray(data.items) ? data.items : []);
          setActiveSessions(typeof data.activeSessions === 'number' ? data.activeSessions : null);
        }
      } catch {
        // Non-fatal
      } finally {
        setSecurityLoading(false);
      }
    },
    [adminPermissions.viewSecurityAnalytics, authFetch, user]
  );

  const loadIssues = useCallback(async () => {
    if (!user || !adminPermissions.reviewIssues) return;
    setIssuesLoading(true);
    try {
      const res = await authFetch('/api/admin/issues');
      if (res.ok) {
        const data = await res.json();
        setIssues(Array.isArray(data.items) ? data.items : []);
      }
    } catch {
      // Non-fatal
    } finally {
      setIssuesLoading(false);
    }
  }, [adminPermissions.reviewIssues, authFetch, user]);

  const loadAuditLogs = useCallback(
    async (action = 'all', result = 'all', q = '') => {
      if (!user || !adminPermissions.viewAuditLogs) return;
      setLogsLoading(true);
      try {
        const qs = new URLSearchParams();
        if (action && action !== 'all') qs.set('action', action);
        if (result && result !== 'all') qs.set('result', result);
        if (q) qs.set('q', q);
        const res = await authFetch(`/api/admin/audit-logs?${qs.toString()}`);
        if (res.ok) {
          const data = await res.json();
          setLogs(Array.isArray(data.items) ? data.items : []);
        } else {
          setLogs(await fetchAuditLogs());
        }
      } catch {
        setLogs(await fetchAuditLogs().catch(() => []));
      } finally {
        setLogsLoading(false);
      }
    },
    [adminPermissions.viewAuditLogs, authFetch, user]
  );

  const loadSyncTelemetry = useCallback(async () => {
    if (!user || !isAdmin) return;
    try {
      const res = await authFetch('/api/upstream/sync/status');
      if (res.ok) {
        setSyncTelemetry((await res.json()) as UpstreamSyncStatus);
      }
    } catch {
      // Non-fatal
    }
  }, [authFetch, isAdmin, user]);

  const loadOperationalData = useCallback(async () => {
    if (!isAdmin) return;
    setOpsLoading(true);
    try {
      const [recs, evs, srcs] = await Promise.all([
        adminPermissions.manageRecruitments ? fetchAllRecruitmentsAdmin() : Promise.resolve([]),
        adminPermissions.manageRecruitments ? fetchAllExamEventsAdmin() : Promise.resolve([]),
        adminPermissions.manageSources ? fetchSources() : Promise.resolve([]),
      ]);
      setRecruitments(recs);
      setEvents(evs);
      setSources(srcs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load recruitment records.');
    } finally {
      setOpsLoading(false);
    }
  }, [adminPermissions.manageRecruitments, adminPermissions.manageSources, isAdmin]);

  useEffect(() => {
    if (isAdmin && user) {
      void loadMetrics();
      void loadOperationalData();
      void loadSyncTelemetry();
      if (adminPermissions.viewUsers) {
        void loadDirectoryUsers({
          q: '',
          role: 'all',
          status: 'all',
          provider: 'all',
          verified: 'all',
          dateFrom: '',
          dateTo: '',
          sort: 'newest',
          page: 1,
        });
      }
      if (adminPermissions.viewSecurityAnalytics) {
        void loadSecurityEvents();
      }
      if (adminPermissions.reviewIssues) {
        void loadIssues();
      }
      if (adminPermissions.viewAuditLogs) {
        void loadAuditLogs();
      }
      fetch('/api/upstream/status')
        .then((r) => r.json())
        .then((d) => setUpstreamStatus(d))
        .catch(() => setUpstreamStatus(null));
    }
  }, [
    adminPermissions.reviewIssues,
    adminPermissions.viewAuditLogs,
    adminPermissions.viewSecurityAnalytics,
    adminPermissions.viewUsers,
    isAdmin,
    loadAuditLogs,
    loadDirectoryUsers,
    loadIssues,
    loadMetrics,
    loadOperationalData,
    loadSecurityEvents,
    loadSyncTelemetry,
    user,
  ]);

  // Real-time Firestore listener on `users` collection — automatically updates Admin Console on new registrations/changes
  // Disconnected cleanly on logout or unmount!
  useEffect(() => {
    if (!authReady || !user || !isAdmin || !adminPermissions.viewUsers) {
      setRealtimeConnected(false);
      return undefined;
    }

    let firstSnapshot = true;
    const usersQuery = query(collection(db, 'users'), limit(250));
    const unsubscribe = onSnapshot(
      usersQuery,
      () => {
        setRealtimeConnected(true);
        setLastSyncedAt(new Date().toISOString());
        if (firstSnapshot) {
          firstSnapshot = false;
          return;
        }
        void loadUserStats();
        void loadMetrics();
        void loadDirectoryUsers({
          q: '',
          role: 'all',
          status: 'all',
          provider: 'all',
          verified: 'all',
          dateFrom: '',
          dateTo: '',
          sort: 'newest',
          page: 1,
        });
      },
      () => {
        setRealtimeConnected(false);
      }
    );

    return () => {
      unsubscribe();
      setRealtimeConnected(false);
    };
  }, [adminPermissions.viewUsers, authReady, isAdmin, loadDirectoryUsers, loadMetrics, loadUserStats, user]);

  if (!authReady) {
    return (
      <div className="max-w-xl mx-auto px-4 py-24 text-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#7050D8] mx-auto mb-3" />
        <p className="text-sm text-[#77718B]">Verifying administrator identity…</p>
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center">
        <div className="rounded-3xl bg-white border border-[#D9C8FF] p-10 shadow-sm space-y-4">
          <ShieldCheck className="w-10 h-10 text-[#7050D8] mx-auto" />
          <h1 className="font-display text-2xl font-bold text-[#211B35]">
            Administrator access required
          </h1>
          <p className="text-sm text-[#77718B] leading-relaxed">
            This console is strictly restricted to the two authorised GovCareer Super Administrators and explicitly assigned staff accounts. Server-side identity verification denied access for this session.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {onNavigate && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('auth')}
                  className="px-5 py-2.5 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  className="px-5 py-2.5 rounded-xl bg-[#F3EEFF] hover:bg-[#E7DEFF] text-[#7050D8] text-xs font-semibold cursor-pointer"
                >
                  Return to Home
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Export CSV via protected backend route
  const handleExportUsersCsv = async () => {
    setErrorMsg('');
    try {
      const res = await authFetch('/api/admin/users/export');
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Export failed.' }));
        throw new Error(err.error || 'Export failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `govcareer-users-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMessage('User directory CSV exported and logged in the immutable audit ledger.');
      void loadAuditLogs();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'CSV export failed.');
    }
  };

  const handleFetchUserDetail = async (uid: string): Promise<AdminUserDetail> => {
    const res = await authFetch(`/api/admin/users/${encodeURIComponent(uid)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unable to inspect user profile.');
    void loadAuditLogs();
    return data as AdminUserDetail;
  };

  const handleChangeUserStatus = async (uid: string, status: 'active' | 'suspended', reason: string) => {
    const res = await authFetch(`/api/admin/users/${encodeURIComponent(uid)}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, reason }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unable to update account status.');
    void loadMetrics();
    void loadSecurityEvents();
    void loadAuditLogs();
  };

  const handleChangeUserRole = async (
    uid: string,
    role: Exclude<UserRole, 'super_admin'>,
    reason?: string
  ) => {
    const res = await authFetch(`/api/admin/users/${encodeURIComponent(uid)}/role`, {
      method: 'POST',
      body: JSON.stringify({ role, reason }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unable to update user role.');
    void loadMetrics();
    void loadSecurityEvents();
    void loadAuditLogs();
  };

  const handlePasswordReset = async (uid: string): Promise<string> => {
    const res = await authFetch(`/api/admin/users/${encodeURIComponent(uid)}/password-reset`, {
      method: 'POST',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unable to trigger password reset.');
    void loadSecurityEvents();
    void loadAuditLogs();
    return String(data.message || 'Password-reset email dispatched.');
  };

  const handleUpdateIssue = async (
    issueId: string,
    status: ReportedIssue['status'],
    adminNotes: string
  ) => {
    setErrorMsg('');
    const res = await authFetch(`/api/admin/issues/${encodeURIComponent(issueId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, adminNotes }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error || 'Unable to update issue.');
      throw new Error(data.error || 'Unable to update issue.');
    }
    setMessage(`Updated reported issue ${issueId} to ${status}.`);
    await loadIssues();
    void loadAuditLogs();
  };

  const resetRecForm = () => {
    setEditingId('');
    setOrgName('');
    setTitle('');
    setPostName('');
    setAdvtNo('');
    setCategory('Central Government');
    setJurisdiction('central');
    setState('All India');
    setVacancies('');
    setMinQualification('Graduate');
    setQualificationDetail('');
    setMinAge('18');
    setMaxAge('30');
    setAgeCutoffDate('');
    setSalaryLabel('');
    setPayLevel('');
    setApplicationFee('');
    setDeadline('');
    setExamDate('');
    setSelectionProcess('');
    setOfficialPageUrl('');
    setOfficialPdfUrl('');
    setOfficialApplyUrl('');
    setVerificationStatus('pending_review');
    setSourceNote('');
    setExtractedByAI(false);
    setMissingFields([]);
  };

  const handleSaveRecruitment = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setErrorMsg('');
    try {
      await upsertRecruitment(
        {
          id: editingId,
          orgName: orgName.trim(),
          title: title.trim(),
          postName: postName.trim() || title.trim(),
          advtNo: advtNo.trim(),
          category,
          jurisdiction,
          state,
          vacancies: vacancies ? Number(vacancies) : 0,
          minQualification,
          qualificationDetail: qualificationDetail.trim(),
          minAge: minAge ? Number(minAge) : undefined,
          maxAge: maxAge ? Number(maxAge) : undefined,
          ageCutoffDate: ageCutoffDate.trim(),
          salaryLabel: salaryLabel.trim(),
          payLevel: payLevel.trim(),
          applicationFee: applicationFee.trim(),
          deadline: deadline.trim(),
          examDate: examDate.trim(),
          selectionProcess: selectionProcess.trim(),
          officialPageUrl: officialPageUrl.trim(),
          officialPdfUrl: officialPdfUrl.trim(),
          officialApplyUrl: officialApplyUrl.trim(),
          verificationStatus,
          sourceNote: sourceNote.trim(),
          extractedByAI,
          createdBy: user.uid,
        },
        !editingId,
        user.email || 'admin'
      );
      setMessage(editingId ? 'Recruitment record updated.' : 'Recruitment record saved.');
      resetRecForm();
      await loadOperationalData();
      void loadMetrics();
      void loadAuditLogs();
      await onDataChanged();
      setTab('recruitments');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save recruitment record.');
    }
  };

  const handleConfirmDeleteRecruitment = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setMessage('');
    setErrorMsg('');
    try {
      await deleteRecruitmentAdmin(deleteTarget.id, user.uid, user.email || 'admin');
      setMessage(`Deleted recruitment record "${deleteTarget.title}".`);
      setDeleteTarget(null);
      await loadOperationalData();
      void loadMetrics();
      void loadAuditLogs();
      await onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete recruitment record.');
    } finally {
      setDeleting(false);
    }
  };

  const handleExtractAI = async () => {
    setExtracting(true);
    setErrorMsg('');
    setMessage('');
    try {
      const res = await authFetch('/api/ai/extract-notice', {
        method: 'POST',
        body: JSON.stringify({ noticeText: rawNotice, sourceUrl: rawSourceUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Extraction failed.');
      const ext = data.extracted || {};
      setOrgName(ext.orgName || '');
      setTitle(ext.title || '');
      setPostName(ext.postName || '');
      setAdvtNo(ext.advtNo || '');
      setCategory(ext.category || 'Central Government');
      setJurisdiction(ext.jurisdiction === 'state' ? 'state' : 'central');
      setState(ext.state || 'All India');
      setVacancies(ext.vacancies ? String(ext.vacancies) : '');
      setMinQualification(ext.minQualification || 'Graduate');
      setQualificationDetail(ext.qualificationDetail || '');
      setMinAge(ext.minAge ? String(ext.minAge) : '');
      setMaxAge(ext.maxAge ? String(ext.maxAge) : '');
      setAgeCutoffDate(ext.ageCutoffDate || '');
      setSalaryLabel(ext.salaryLabel || '');
      setPayLevel(ext.payLevel || '');
      setApplicationFee(ext.applicationFee || '');
      setDeadline(ext.deadline || '');
      setExamDate(ext.examDate || '');
      setSelectionProcess(ext.selectionProcess || '');
      setOfficialPageUrl(rawSourceUrl || ext.officialApplyUrl || '');
      setOfficialPdfUrl(ext.officialPdfUrl || '');
      setOfficialApplyUrl(ext.officialApplyUrl || '');
      setVerificationStatus('pending_review');
      setSourceNote(ext.verificationNotes || 'Extracted from official text — verify every field before publishing.');
      setExtractedByAI(true);
      setMissingFields(Array.isArray(ext.missingFields) ? ext.missingFields : []);
      setMessage('AI extraction complete. Review every field carefully below before publishing.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to extract notice.');
    } finally {
      setExtracting(false);
    }
  };

  const handleInitDirectory = async () => {
    setInitLoading(true);
    setMessage('');
    setErrorMsg('');
    try {
      const count = await initializeCanonicalDirectory(user.uid, user.email || 'admin');
      setMessage(`Registered ${count} official Indian government authorities and sources in Firestore.`);
      await loadOperationalData();
      void loadAuditLogs();
      await onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to initialize directory.');
    } finally {
      setInitLoading(false);
    }
  };

  const handleCheckSource = async (src: OfficialSource) => {
    setCheckingSourceId(src.id);
    setMessage('');
    setErrorMsg('');
    try {
      const res = await authFetch('/api/sources/check', {
        method: 'POST',
        body: JSON.stringify({ url: src.recruitmentUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Source check failed.');
      await updateSourceHealth(
        src.id,
        {
          healthStatus: data.reachable ? 'healthy' : 'unavailable',
          failureCount: data.reachable ? 0 : (src.failureCount || 0) + 1,
          notes: `HTTP ${data.statusCode || 'ERR'} (${data.responseTimeMs}ms) — ${data.statusText || 'Checked'} at ${data.checkedAt}`,
        },
        user.uid,
        user.email || 'admin'
      );
      setMessage(`${src.orgName}: HTTP ${data.statusCode || 'ERR'} (${data.responseTimeMs}ms)`);
      await loadOperationalData();
      void loadAuditLogs();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Source check failed.');
    } finally {
      setCheckingSourceId(null);
    }
  };

  const handleScanFeedLinks = async (src: OfficialSource) => {
    setScanningSourceId(src.id);
    setMessage('');
    setErrorMsg('');
    setScanResult(null);
    try {
      const res = await authFetch('/api/sources/inspect-feed', {
        method: 'POST',
        body: JSON.stringify({ url: src.recruitmentUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Feed inspection failed.');
      setScanResult({
        orgName: src.orgName,
        pageTitle: data.pageTitle || '',
        statusCode: data.statusCode || 0,
        statusText: data.statusText || '',
        captchaLikely: Boolean(data.captchaLikely),
        discoveredLinks: Array.isArray(data.discoveredLinks) ? data.discoveredLinks : [],
      });
      setMessage(
        data.reachable
          ? `${src.orgName}: Found ${data.discoveredLinks?.length || 0} candidate official notice link(s).`
          : `${src.orgName}: ${data.statusText || 'Portal could not be scanned.'}`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Feed link scan failed.');
    } finally {
      setScanningSourceId(null);
    }
  };

  const handleRunExpirySweep = async () => {
    setSweeping(true);
    setMessage('');
    setErrorMsg('');
    try {
      const payload = recruitments.map((r) => ({
        id: r.id,
        title: r.title,
        verificationStatus: r.verificationStatus,
        deadline: r.deadline,
        originalDeadline: r.originalDeadline,
        effectiveDeadline: r.effectiveDeadline,
        deadlineExtended: r.deadlineExtended,
      }));
      const res = await authFetch('/api/lifecycle/evaluate', {
        method: 'POST',
        body: JSON.stringify({ recruitments: payload }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Expiry evaluation failed.');
      setSweepResult(data);
      if (Array.isArray(data.transitions) && data.transitions.length > 0) {
        const applied = await applyLifecycleTransitions(
          data.transitions,
          user.uid,
          user.email || 'admin'
        );
        setMessage(
          `IST Expiry Sweep (${data.todayIST}): Applied ${applied} status transition(s) and preserved expired notices in archive.`
        );
        await loadOperationalData();
        void loadMetrics();
        void loadAuditLogs();
        await onDataChanged();
      } else {
        setMessage(`IST Expiry Sweep (${data.todayIST}): All ${data.summary?.total || 0} records are already up to date.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete expiry sweep.');
    } finally {
      setSweeping(false);
    }
  };

  const handleConfirmExtendDeadline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendTarget || !extendDate.trim()) return;
    setExtending(true);
    setMessage('');
    setErrorMsg('');
    try {
      await extendRecruitmentDeadline(
        extendTarget,
        extendDate.trim(),
        extendNote.trim(),
        user.uid,
        user.email || 'admin'
      );
      setMessage(`Extended deadline for "${extendTarget.title}" to ${extendDate.trim()} (IST).`);
      setExtendTarget(null);
      setExtendDate('');
      setExtendNote('');
      await loadOperationalData();
      void loadMetrics();
      void loadAuditLogs();
      await onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to extend deadline.');
    } finally {
      setExtending(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncingNow(true);
    setMessage('');
    setErrorMsg('');
    try {
      const res = await authFetch('/api/upstream/sync/now', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Manual upstream sync failed.');
      if (data.status) setSyncTelemetry(data.status as UpstreamSyncStatus);
      await loadMetrics();
      await onDataChanged();
      if (data.ok) {
        setMessage(
          `Upstream sync complete: ${data.status.totalSynced} total records (${data.status.activeCount} active, ${data.status.archivedCount} archived, +${data.status.newlyImported} new, ${data.status.updatedCount} updated, ${data.status.duplicatesSkipped} unchanged).`
        );
      } else {
        setErrorMsg(data.status?.lastError || 'Upstream sync completed with errors.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to trigger upstream sync.');
    } finally {
      setSyncingNow(false);
    }
  };

  const handleMirrorToFirestore = async () => {
    setMirroring(true);
    setMessage('');
    setErrorMsg('');
    try {
      const res = await fetch('/api/opportunities?includeArchived=true');
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.items) || data.items.length === 0) {
        throw new Error('No synchronized upstream records available to mirror.');
      }
      const result = await mirrorUpstreamToFirestore(
        data.items as Recruitment[],
        user.uid,
        user.email || 'admin'
      );
      setMessage(
        `Mirrored ${result.saved} real recruitment record(s) into Firestore (${result.skippedNewerLocal} unchanged or newer local preserved).`
      );
      await loadOperationalData();
      void loadMetrics();
      void loadAuditLogs();
      await onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to mirror records into Firestore.');
    } finally {
      setMirroring(false);
    }
  };

  const handleSaveExamEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setErrorMsg('');
    try {
      await upsertExamEvent(
        {
          id: '',
          orgName: evOrg.trim(),
          title: evTitle.trim(),
          type: evType,
          eventDate: evDate,
          officialUrl: evUrl.trim(),
          instructions: evInstructions.trim(),
          verificationStatus: 'published',
          createdBy: user.uid,
        },
        true,
        user.email || 'admin'
      );
      setEvOrg('');
      setEvTitle('');
      setEvDate('');
      setEvUrl('');
      setEvInstructions('');
      setMessage('Published verified examination/result release.');
      await loadOperationalData();
      void loadAuditLogs();
      await onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not publish exam event.');
    }
  };

  const handleAdminSignOut = async () => {
    const ok = await signOut();
    if (!ok) return;
    setDirUsers([]);
    setDirTotal(0);
    setDirPage(1);
    setDirTotalPages(1);
    setUserStats(null);
    setRealtimeConnected(false);
    setLastSyncedAt(null);
    setStaffUsers([]);
    setMetrics(null);
    setSecurityEvents([]);
    setActiveSessions(null);
    setIssues([]);
    setLogs([]);
    setRecruitments([]);
    setEvents([]);
    setSources([]);
    setSyncTelemetry(null);
    setMobileNavOpen(false);
    onNavigate?.('auth');
  };

  const navGroups: Array<{
    label: string;
    items: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }>; visible: boolean }>;
  }> = [
    {
      label: 'Governance',
      items: [
        { id: 'overview', label: 'Overview', icon: Activity, visible: true },
        { id: 'users', label: `User Management${dirTotal ? ` (${dirTotal})` : ''}`, icon: Users, visible: adminPermissions.viewUsers },
        { id: 'security', label: 'Security Monitor', icon: ShieldAlert, visible: adminPermissions.viewSecurityAnalytics },
        { id: 'issues', label: `Reported Issues${issues.length ? ` (${issues.length})` : ''}`, icon: MessageSquareWarning, visible: adminPermissions.reviewIssues },
        { id: 'roles', label: 'Roles & Access', icon: KeyRound, visible: adminPermissions.manageRoles || adminPermissions.viewUsers },
        { id: 'audit', label: 'Audit Logs', icon: History, visible: adminPermissions.viewAuditLogs },
      ],
    },
    {
      label: 'Recruitment Operations',
      items: [
        { id: 'sync', label: `Upstream Sync${syncTelemetry ? ` (${syncTelemetry.activeCount})` : ''}`, icon: RefreshCw, visible: adminPermissions.manageRecruitments },
        { id: 'recruitments', label: `Recruitments (${recruitments.length})`, icon: FilePlus2, visible: adminPermissions.manageRecruitments },
        { id: 'ai_extract', label: 'AI Extraction', icon: Sparkles, visible: isSuperAdmin },
        { id: 'ai_usage', label: 'AI Usage Monitor', icon: Activity, visible: true },
        { id: 'exams', label: 'Exams & Results', icon: Calendar, visible: adminPermissions.manageRecruitments },
        { id: 'sources', label: `Sources (${sources.length})`, icon: Globe, visible: adminPermissions.manageSources },
      ],
    },
    {
      label: 'Platform & Mobile',
      items: [
        { id: 'releases', label: 'Android APK Releases', icon: Smartphone, visible: isSuperAdmin || adminPermissions.manageRecruitments },
        { id: 'announcements', label: 'Announcements & Banners', icon: Megaphone, visible: adminPermissions.manageRecruitments },
        { id: 'notifications', label: 'Push Campaigns (FCM)', icon: BellRing, visible: isSuperAdmin || adminPermissions.manageRecruitments },
      ],
    },
  ];

  const activeNavLabel =
    navGroups.flatMap((g) => g.items).find((i) => i.id === tab)?.label || 'Overview';

  const selectTab = (next: AdminTab) => {
    setTab(next);
    setMobileNavOpen(false);
    setMessage('');
    setErrorMsg('');
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#FAF9FD]">
      <div className="max-w-[1440px] mx-auto flex flex-col lg:flex-row">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-64 shrink-0 border-r border-[#7050D8]/12 bg-white lg:min-h-[calc(100vh-4rem)] lg:sticky lg:top-16 p-4 justify-between">
          <div className="space-y-6">
            <div className="rounded-2xl bg-[#F3EEFF]/60 border border-[#D9C8FF] p-3.5">
              <div className="flex items-center gap-2 text-[#7050D8]">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span className="text-xs font-bold">{ROLE_LABELS[adminRole]}</span>
              </div>
              <p className="mt-1 text-[11px] font-medium text-[#211B35] truncate">{user.email}</p>
            </div>

            <nav className="space-y-5">
              {navGroups.map((group) => {
                const visibleItems = group.items.filter((i) => i.visible);
                if (visibleItems.length === 0) return null;
                return (
                  <div key={group.label} className="space-y-1">
                    <p className="px-3 text-[11px] font-semibold text-[#77718B]">{group.label}</p>
                    {visibleItems.map((item) => {
                      const Icon = item.icon;
                      const active = tab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => selectTab(item.id)}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-left cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#F3EEFF] text-[#7050D8]'
                              : 'text-[#77718B] hover:bg-[#FAF9FD] hover:text-[#211B35]'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </nav>
          </div>

          <div className="mt-6 space-y-1.5 border-t border-[#7050D8]/10 pt-4">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#77718B] hover:bg-[#FAF9FD] hover:text-[#211B35] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Public Site
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleAdminSignOut()}
              disabled={signingOut}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer disabled:opacity-60"
            >
              {signingOut ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
              {signingOut ? 'Signing Out…' : 'Sign Out'}
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <div className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
          {/* Header Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Open console navigation"
                onClick={() => setMobileNavOpen(true)}
                className="lg:hidden p-2 rounded-xl bg-white border border-[#D9C8FF] text-[#211B35] cursor-pointer"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div>
                <p className="text-[11px] font-semibold text-[#7050D8]">
                  GovCareer Console · {ROLE_LABELS[adminRole]}
                </p>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-[#211B35]">
                  {activeNavLabel}
                </h1>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start">
              <button
                type="button"
                onClick={() => {
                  void loadMetrics();
                  void loadOperationalData();
                  void loadSyncTelemetry();
                  if (adminPermissions.viewUsers) void loadUserStats();
                  if (adminPermissions.viewAuditLogs) void loadAuditLogs();
                }}
                disabled={opsLoading || metricsLoading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#D9C8FF] text-xs font-semibold text-[#211B35] hover:bg-[#F3EEFF] cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${opsLoading || metricsLoading ? 'animate-spin' : ''}`} />
                Refresh Console
              </button>
              <button
                type="button"
                onClick={() => void handleAdminSignOut()}
                disabled={signingOut}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#FECACA] text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer disabled:opacity-60"
              >
                {signingOut ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                {signingOut ? 'Signing Out…' : 'Sign Out'}
              </button>
            </div>
          </div>

          {signOutError && (
            <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs font-semibold text-[#B91C1C]">
              {signOutError}
            </div>
          )}

          {message && (
            <div className="rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] px-4 py-3 text-xs font-semibold text-[#15803D] flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {message}
              </span>
              <button type="button" onClick={() => setMessage('')} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs font-semibold text-[#B91C1C] flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg('')} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Tab Content */}
          {tab === 'overview' && (
            <AdminOverviewSection
              metrics={metrics}
              loading={metricsLoading}
              onRefresh={() => void loadMetrics()}
              onInitDirectory={() => void handleInitDirectory()}
              initLoading={initLoading}
              onRunExpirySweep={() => void handleRunExpirySweep()}
              sweeping={sweeping}
              sweepResult={sweepResult}
              onGoTab={(next) => selectTab(next)}
              upstreamStatus={upstreamStatus}
              canManageRecruitments={adminPermissions.manageRecruitments}
              canViewUsers={adminPermissions.viewUsers}
              canViewSecurity={adminPermissions.viewSecurityAnalytics}
            />
          )}

          {tab === 'users' && adminPermissions.viewUsers && (
            <AdminUsersSection
              users={dirUsers}
              total={dirTotal}
              page={dirPage}
              totalPages={dirTotalPages}
              loading={dirLoading}
              realtimeConnected={realtimeConnected}
              userStats={userStats}
              lastSyncedAt={lastSyncedAt}
              isSuperAdmin={isSuperAdmin}
              canManageStatus={adminPermissions.manageAccountStatus}
              canManageRoles={adminPermissions.manageRoles}
              canExport={adminPermissions.exportUserData}
              inspectUid={inspectUid}
              onClearInspectUid={() => setInspectUid(null)}
              onLoadUsers={loadDirectoryUsers}
              onExportCsv={handleExportUsersCsv}
              onFetchUserDetail={handleFetchUserDetail}
              onChangeStatus={handleChangeUserStatus}
              onChangeRole={handleChangeUserRole}
              onPasswordReset={handlePasswordReset}
            />
          )}

          {tab === 'security' && adminPermissions.viewSecurityAnalytics && (
            <AdminSecuritySection
              events={securityEvents}
              activeSessions={activeSessions}
              loading={securityLoading}
              onRefresh={(eventType, q) => void loadSecurityEvents(eventType, q)}
            />
          )}

          {tab === 'issues' && adminPermissions.reviewIssues && (
            <AdminIssuesSection
              issues={issues}
              loading={issuesLoading}
              onRefresh={() => void loadIssues()}
              onUpdateIssue={handleUpdateIssue}
            />
          )}

          {tab === 'roles' && (adminPermissions.manageRoles || adminPermissions.viewUsers) && (
            <AdminRolesSection
              staffUsers={staffUsers}
              isSuperAdmin={isSuperAdmin}
              onOpenUser={(uid) => {
                setInspectUid(uid);
                selectTab('users');
              }}
            />
          )}

          {tab === 'audit' && adminPermissions.viewAuditLogs && (
            <AdminAuditSection
              logs={logs}
              loading={logsLoading}
              onRefresh={(action, result, q) => void loadAuditLogs(action, result, q)}
            />
          )}

          {tab === 'sync' && adminPermissions.manageRecruitments && (
            <div className="space-y-6">
              <div className="rounded-3xl bg-white border border-[#7050D8]/12 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-[#7050D8]">Live Upstream Synchronization Monitor</p>
                  <h2 className="font-display text-xl font-bold text-[#211B35] mt-0.5">
                    {syncTelemetry?.baseUrl || upstreamStatus?.baseUrl || 'https://govcareer.onrender.com'}
                  </h2>
                  <p className="text-xs text-[#77718B] mt-1">
                    Status:{' '}
                    <span className={`font-semibold ${syncTelemetry?.connected ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                      {syncTelemetry?.connected ? 'Connected & Active' : 'Disconnected / Pending'}
                    </span>
                    {syncTelemetry?.lastSuccessAt ? ` · Last sync: ${syncTelemetry.lastSuccessAt}` : ''}
                    {syncTelemetry?.nextScheduledAt ? ` · Next scheduled: ${syncTelemetry.nextScheduledAt}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleSyncNow}
                    disabled={syncingNow}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {syncingNow ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    {syncingNow ? 'Syncing Upstream…' : 'Sync Now'}
                  </button>
                  <button
                    type="button"
                    onClick={handleMirrorToFirestore}
                    disabled={mirroring}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F3EEFF] hover:bg-[#E7DEFF] text-[#7050D8] text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {mirroring && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {mirroring ? 'Mirroring…' : 'Mirror to Firestore'}
                  </button>
                </div>
              </div>

              {syncTelemetry ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {[
                      { label: 'Total Upstream', val: syncTelemetry.totalUpstream },
                      { label: 'Total Synchronized', val: syncTelemetry.totalSynced },
                      { label: 'Active (IST)', val: syncTelemetry.activeCount },
                      { label: 'Expired / Archived', val: syncTelemetry.archivedCount },
                      { label: 'Newly Imported', val: syncTelemetry.newlyImported },
                      { label: 'Updated Records', val: syncTelemetry.updatedCount },
                      { label: 'Duplicates Skipped', val: syncTelemetry.duplicatesSkipped },
                      { label: 'Failed Sync Count', val: syncTelemetry.failedSyncCount },
                    ].map((m) => (
                      <div key={m.label} className="rounded-2xl bg-white border border-[#7050D8]/12 p-4">
                        <p className="text-xs text-[#77718B]">{m.label}</p>
                        <p className="mt-1 font-display text-2xl font-bold text-[#211B35] font-mono-num">{m.val}</p>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-3xl bg-white border border-[#7050D8]/12 overflow-hidden">
                    <div className="px-6 py-4 border-b border-[#7050D8]/10">
                      <h3 className="font-display text-base font-bold text-[#211B35]">Upstream Endpoint Health</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#FAF9FD] text-[#77718B] font-semibold">
                          <tr>
                            <th className="py-3 px-4">Endpoint</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4">HTTP</th>
                            <th className="py-3 px-4">Latency</th>
                            <th className="py-3 px-4">Items / Note</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#7050D8]/10">
                          {Object.values(syncTelemetry.endpoints).map((ep) => (
                            <tr key={ep.endpoint}>
                              <td className="py-3 px-4 font-mono-num font-semibold text-[#211B35]">{ep.endpoint}</td>
                              <td className={`py-3 px-4 font-semibold ${ep.ok ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                                {ep.ok ? 'Healthy' : 'Error'}
                              </td>
                              <td className="py-3 px-4 font-mono-num text-[#77718B]">{ep.statusCode || '—'}</td>
                              <td className="py-3 px-4 font-mono-num text-[#77718B]">{ep.latencyMs}ms</td>
                              <td className="py-3 px-4 text-[#77718B]">
                                {ep.error ? ep.error : typeof ep.itemCount === 'number' ? `${ep.itemCount} records` : 'OK'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {syncTelemetry.upstreamScheduler && (
                    <div className="rounded-2xl bg-[#F3EEFF]/45 border border-[#D9C8FF] p-5 text-xs space-y-1 text-[#77718B]">
                      <p className="font-bold text-[#211B35]">Upstream Source-Monitoring Scheduler (/api/health)</p>
                      <p>
                        Auto-expiry: <span className="font-semibold text-[#211B35]">{syncTelemetry.upstreamScheduler.autoExpiryEnabled ? 'Enabled' : 'Disabled'}</span>
                        {' · '}Upstream IST Date: <span className="font-mono-num font-semibold text-[#211B35]">{syncTelemetry.upstreamScheduler.istToday || syncTelemetry.istToday}</span>
                        {' · '}Official Sources: <span className="font-mono-num font-semibold text-[#211B35]">{syncTelemetry.upstreamScheduler.officialSources ?? syncTelemetry.sourcesSynced}</span>
                        {syncTelemetry.upstreamScheduler.lastLiveFeedSyncAt && (
                          <> · Last live feed sync: <span className="font-mono-num text-[#211B35]">{syncTelemetry.upstreamScheduler.lastLiveFeedSyncAt}</span></>
                        )}
                      </p>
                    </div>
                  )}

                  <div className="rounded-3xl bg-white border border-[#7050D8]/12 divide-y divide-[#7050D8]/10">
                    <div className="px-6 py-4">
                      <h3 className="font-display text-base font-bold text-[#211B35]">Synchronization Run Logs</h3>
                    </div>
                    {syncTelemetry.logs.map((entry, idx) => (
                      <div key={`${entry.at}-${idx}`} className="px-6 py-3.5 text-xs space-y-0.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={`font-semibold ${entry.ok ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                            [{entry.trigger}] {entry.summary}
                          </span>
                          <span className="font-mono-num text-[#77718B]">{entry.at}</span>
                        </div>
                        {entry.error && <p className="text-[#B91C1C]">{entry.error}</p>}
                      </div>
                    ))}
                    {syncTelemetry.logs.length === 0 && (
                      <p className="px-6 py-6 text-xs text-[#77718B]">No synchronization runs recorded yet.</p>
                    )}
                  </div>
                </>
              ) : (
                <div className="rounded-3xl bg-white border border-[#7050D8]/12 p-8 text-center text-xs text-[#77718B]">
                  Click &ldquo;Sync Now&rdquo; to inspect and pull live telemetry from the upstream GovCareer API.
                </div>
              )}
            </div>
          )}

          {(tab === 'recruitments' || (tab === 'ai_extract' && isSuperAdmin)) && adminPermissions.manageRecruitments && (
            <div className="space-y-8">
              {tab === 'ai_extract' && isSuperAdmin && (
                <div className="rounded-3xl bg-[#F3EEFF]/45 border border-[#D9C8FF] p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-bold text-[#211B35]">
                      Extract Fields from Official Notice Text
                    </h2>
                    <span className="text-[11px] font-semibold text-[#7050D8]">
                      Super Admin Only · Never Auto-Publishes
                    </span>
                  </div>
                  <input
                    type="url"
                    value={rawSourceUrl}
                    onChange={(e) => setRawSourceUrl(e.target.value)}
                    placeholder="Official source URL (https://...)"
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
                  />
                  <textarea
                    rows={5}
                    value={rawNotice}
                    onChange={(e) => setRawNotice(e.target.value)}
                    placeholder="Paste official recruitment notification text here…"
                    className="w-full p-3 rounded-xl bg-white border border-[#7050D8]/15 text-sm text-[#211B35]"
                  />
                  <button
                    type="button"
                    onClick={handleExtractAI}
                    disabled={extracting || rawNotice.trim().length < 30}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {extracting && <Loader2 className="w-4 h-4 animate-spin" />}
                    {extracting ? 'Extracting with Gemini…' : 'Extract Structured Fields'}
                  </button>
                  {missingFields.length > 0 && (
                    <p className="text-xs text-[#B45309]">
                      Missing / unspecified fields to verify manually: {missingFields.join(', ')}
                    </p>
                  )}
                </div>
              )}

              <form onSubmit={handleSaveRecruitment} className="rounded-3xl bg-white border border-[#7050D8]/12 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-[#211B35]">
                    {editingId ? 'Edit Recruitment Record' : 'Publish / Stage Recruitment Notice'}
                  </h2>
                  {editingId && (
                    <button type="button" onClick={resetRecForm} className="text-xs font-semibold text-[#77718B] cursor-pointer">
                      Cancel edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input required value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="Organisation (e.g. UPSC)" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />
                  <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Recruitment Title" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs lg:col-span-2" />
                  <input value={advtNo} onChange={(e) => setAdvtNo(e.target.value)} placeholder="Advt / CEN Number" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />
                  <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs">
                    {RECRUITMENT_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                  <select value={jurisdiction} onChange={(e) => setJurisdiction(e.target.value as 'central' | 'state')} className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs">
                    <option value="central">Central</option>
                    <option value="state">State / UT</option>
                  </select>
                  <select value={state} onChange={(e) => setState(e.target.value)} className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs">
                    {INDIAN_STATES_AND_UTS.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                  <input type="number" min={0} value={vacancies} onChange={(e) => setVacancies(e.target.value)} placeholder="Vacancies count" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />
                  <select value={minQualification} onChange={(e) => setMinQualification(e.target.value)} className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs">
                    {QUALIFICATIONS.map((q) => <option key={q.value} value={q.value}>{q.value}</option>)}
                  </select>
                  <input type="number" value={minAge} onChange={(e) => setMinAge(e.target.value)} placeholder="Min Age" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />
                  <input type="number" value={maxAge} onChange={(e) => setMaxAge(e.target.value)} placeholder="Max Age" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />
                  <input value={ageCutoffDate} onChange={(e) => setAgeCutoffDate(e.target.value)} placeholder="Age Cutoff (YYYY-MM-DD)" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />
                  <input value={payLevel} onChange={(e) => setPayLevel(e.target.value)} placeholder="Pay Level (e.g. Level 7)" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />
                  <input value={salaryLabel} onChange={(e) => setSalaryLabel(e.target.value)} placeholder="Salary detail" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />
                  <input value={applicationFee} onChange={(e) => setApplicationFee(e.target.value)} placeholder="Application Fee" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />
                  <input value={deadline} onChange={(e) => setDeadline(e.target.value)} placeholder="Deadline (YYYY-MM-DD)" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />
                  <input required type="url" value={officialPageUrl} onChange={(e) => setOfficialPageUrl(e.target.value)} placeholder="Official Recruitment URL (required)" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs sm:col-span-2" />
                  <input type="url" value={officialPdfUrl} onChange={(e) => setOfficialPdfUrl(e.target.value)} placeholder="Official PDF URL" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />
                  <select value={verificationStatus} onChange={(e) => setVerificationStatus(e.target.value as VerificationStatus)} className="h-10 px-3 rounded-xl bg-[#F3EEFF] border border-[#D9C8FF] text-xs font-semibold text-[#7050D8]">
                    <option value="pending_review">Pending Review (Draft)</option>
                    <option value="verified">Verified</option>
                    <option value="published">Published (Public)</option>
                    <option value="closing_soon">Closing Soon</option>
                    <option value="amended">Amended</option>
                    <option value="closed">Closed / Archived</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <input value={selectionProcess} onChange={(e) => setSelectionProcess(e.target.value)} placeholder="Selection process (e.g. CBT + Skill Test + Document Verification)" className="w-full h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />
                <input value={sourceNote} onChange={(e) => setSourceNote(e.target.value)} placeholder="Verification notes / source evidence" className="w-full h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />

                <button type="submit" className="px-6 py-2.5 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer">
                  {editingId ? 'Save Changes' : 'Save Recruitment Record'}
                </button>
              </form>

              <div className="rounded-3xl bg-white border border-[#7050D8]/12 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FAF9FD] text-[#77718B] font-semibold">
                      <tr>
                        <th className="py-3 px-4">Title</th>
                        <th className="py-3 px-4">Organisation</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Deadline</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#7050D8]/10">
                      {recruitments.map((r) => {
                        const lc = computeLifecycleState(r);
                        return (
                          <tr key={r.id}>
                            <td className="py-3 px-4 font-semibold text-[#211B35]">{r.title}</td>
                            <td className="py-3 px-4 text-[#77718B]">{r.orgName}</td>
                            <td className="py-3 px-4 font-semibold text-[#7050D8]">
                              {lc.statusLabel}
                              {lc.computedStatus !== r.verificationStatus && (
                                <span className="ml-1.5 text-[10px] font-normal text-[#B45309]">
                                  (stored: {r.verificationStatus})
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 font-mono-num text-[#77718B]">
                              {lc.effectiveDeadline || '—'}
                              {lc.deadlineExtended && lc.originalDeadline && (
                                <span className="block text-[10px] line-through">{lc.originalDeadline}</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setExtendTarget(r);
                                  setExtendDate(lc.effectiveDeadline || '');
                                  setExtendNote('');
                                }}
                                className="inline-flex items-center gap-1 text-[#B45309] font-semibold hover:underline cursor-pointer"
                              >
                                <CalendarPlus className="w-3.5 h-3.5" />
                                Extend
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(r.id);
                                  setOrgName(r.orgName);
                                  setTitle(r.title);
                                  setPostName(r.postName || '');
                                  setAdvtNo(r.advtNo || '');
                                  setCategory(r.category);
                                  setJurisdiction(r.jurisdiction);
                                  setState(r.state || 'All India');
                                  setVacancies(r.vacancies ? String(r.vacancies) : '');
                                  setMinQualification(r.minQualification || 'Graduate');
                                  setQualificationDetail(r.qualificationDetail || '');
                                  setMinAge(r.minAge ? String(r.minAge) : '');
                                  setMaxAge(r.maxAge ? String(r.maxAge) : '');
                                  setAgeCutoffDate(r.ageCutoffDate || '');
                                  setSalaryLabel(r.salaryLabel || '');
                                  setPayLevel(r.payLevel || '');
                                  setApplicationFee(r.applicationFee || '');
                                  setDeadline(r.deadline || '');
                                  setExamDate(r.examDate || '');
                                  setSelectionProcess(r.selectionProcess || '');
                                  setOfficialPageUrl(r.officialPageUrl);
                                  setOfficialPdfUrl(r.officialPdfUrl || '');
                                  setOfficialApplyUrl(r.officialApplyUrl || '');
                                  setVerificationStatus(r.verificationStatus);
                                  setSourceNote(r.sourceNote || '');
                                }}
                                className="text-[#7050D8] font-semibold hover:underline cursor-pointer"
                              >
                                Edit
                              </button>
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  aria-label={`Delete ${r.title}`}
                                  onClick={() => setDeleteTarget(r)}
                                  className="text-[#B91C1C] font-semibold hover:underline cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5 inline" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {recruitments.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-[#77718B]">
                            No recruitment records created in Firestore yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'exams' && adminPermissions.manageRecruitments && (
            <div className="space-y-6">
              <form onSubmit={handleSaveExamEvent} className="rounded-3xl bg-white border border-[#7050D8]/12 p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-[#211B35]">
                  Publish Exam Date, Admit Card, Answer Key, or Result
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input required value={evOrg} onChange={(e) => setEvOrg(e.target.value)} placeholder="Organisation" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />
                  <input required value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder="Release Title" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs lg:col-span-2" />
                  <select value={evType} onChange={(e) => setEvType(e.target.value as ExamEventType)} className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs">
                    <option value="exam">Exam Date</option>
                    <option value="deadline">Application Deadline</option>
                    <option value="correction">Correction Window</option>
                    <option value="admit_card">Admit Card</option>
                    <option value="answer_key">Answer Key</option>
                    <option value="result">Result / Merit List</option>
                    <option value="interview">Interview / DV</option>
                  </select>
                  <input required type="date" value={evDate} onChange={(e) => setEvDate(e.target.value)} className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />
                  <input required type="url" value={evUrl} onChange={(e) => setEvUrl(e.target.value)} placeholder="Official Link URL" className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs sm:col-span-2" />
                  <button type="submit" className="h-10 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer">
                    Publish Release
                  </button>
                </div>
                <input value={evInstructions} onChange={(e) => setEvInstructions(e.target.value)} placeholder="Optional instructions for candidates" className="w-full h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs" />
              </form>

              <div className="rounded-3xl bg-white border border-[#7050D8]/12 divide-y divide-[#7050D8]/10">
                {events.map((ev) => (
                  <div key={ev.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <p className="font-semibold text-[#211B35]">{ev.title}</p>
                      <p className="text-[#77718B]">{ev.orgName} · {ev.type.replace('_', ' ')}</p>
                    </div>
                    <span className="font-mono-num text-[#7050D8] font-semibold">{ev.eventDate}</span>
                  </div>
                ))}
                {events.length === 0 && (
                  <p className="p-8 text-center text-xs text-[#77718B]">No exam releases published yet.</p>
                )}
              </div>
            </div>
          )}

          {tab === 'sources' && adminPermissions.manageSources && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-[#77718B]">
                  Live SSRF-safe connectivity checks test official portals without bypassing CAPTCHAs.
                </p>
                <button
                  type="button"
                  onClick={handleInitDirectory}
                  disabled={initLoading}
                  className="px-4 py-2 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer disabled:opacity-60 self-start"
                >
                  {initLoading ? 'Syncing…' : 'Sync 30 Official Authorities'}
                </button>
              </div>
              <div className="rounded-3xl bg-white border border-[#7050D8]/12 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FAF9FD] text-[#77718B] font-semibold">
                      <tr>
                        <th className="py-3 px-4">Authority</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Last Note</th>
                        <th className="py-3 px-4 text-right">Check</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#7050D8]/10">
                      {sources.map((src) => (
                        <tr key={src.id}>
                          <td className="py-3 px-4 font-semibold text-[#211B35]">{src.orgName}</td>
                          <td className="py-3 px-4 text-[#77718B]">{src.category}</td>
                          <td className="py-3 px-4 font-semibold capitalize text-[#7050D8]">{src.healthStatus.replace('_', ' ')}</td>
                          <td className="py-3 px-4 text-[#77718B] max-w-xs truncate">{src.notes || '—'}</td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                            <button
                              type="button"
                              onClick={() => handleScanFeedLinks(src)}
                              disabled={scanningSourceId === src.id}
                              className="px-3 py-1.5 rounded-lg bg-white border border-[#D9C8FF] hover:bg-[#FAF9FD] text-[#211B35] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {scanningSourceId === src.id ? 'Scanning…' : 'Scan Links'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCheckSource(src)}
                              disabled={checkingSourceId === src.id}
                              className="px-3 py-1.5 rounded-lg bg-[#F3EEFF] hover:bg-[#E7DEFF] text-[#7050D8] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {checkingSourceId === src.id ? 'Testing…' : 'Test URL'}
                            </button>
                          </td>
                        </tr>
                      ))}
                      {sources.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-[#77718B]">
                            No sources registered in Firestore yet. Click “Sync 30 Official Authorities” above.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {scanResult && (
                <div className="rounded-3xl bg-[#F3EEFF]/45 border border-[#D9C8FF] p-6 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="font-display text-base font-bold text-[#211B35]">
                        Scanned Official Links — {scanResult.orgName}
                      </h3>
                      <p className="text-xs text-[#77718B] mt-0.5">
                        HTTP {scanResult.statusCode} · {scanResult.statusText}
                        {scanResult.pageTitle ? ` · ${scanResult.pageTitle}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setScanResult(null)}
                      aria-label="Close scanned links"
                      className="p-1.5 rounded-lg hover:bg-[#F3EEFF] text-[#77718B] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {scanResult.captchaLikely && (
                    <p className="text-xs font-semibold text-[#B45309]">
                      This official portal appears to serve challenge or CAPTCHA protection. Automated link extraction may be incomplete — verify directly on the official website.
                    </p>
                  )}
                  {scanResult.discoveredLinks.length > 0 ? (
                    <ul className="divide-y divide-[#7050D8]/10">
                      {scanResult.discoveredLinks.map((lnk) => (
                        <li key={lnk.url} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-semibold text-[#211B35] truncate flex items-center gap-1.5">
                              <Link2 className="w-3.5 h-3.5 text-[#7050D8] shrink-0" />
                              {lnk.label}
                              {lnk.isPdf && <span className="text-[10px] text-[#7050D8]">(PDF)</span>}
                            </p>
                            <p className="text-[#77718B] truncate">{lnk.url}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <a
                              href={lnk.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#7050D8] font-semibold hover:underline"
                            >
                              Open <ExternalLink className="w-3 h-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                setOrgName(scanResult.orgName);
                                setOfficialPageUrl(lnk.url);
                                if (lnk.isPdf) setOfficialPdfUrl(lnk.url);
                                setRawSourceUrl(lnk.url);
                                selectTab('recruitments');
                                setMessage(`Prefilled official ${lnk.isPdf ? 'PDF' : 'page'} URL into recruitment staging form.`);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#F3EEFF] hover:bg-[#E7DEFF] text-[#7050D8] font-semibold cursor-pointer"
                            >
                              Stage Notice
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#77718B]">
                      No candidate notification or PDF links were extracted from this page response.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {(tab === 'releases' || tab === 'announcements' || tab === 'notifications') && (
            <AdminPlatformSection
              mode={tab}
              isSuperAdmin={isSuperAdmin}
              authFetch={authFetch}
              onSuccessMessage={(m) => {
                setErrorMsg('');
                setMessage(m);
              }}
              onErrorMessage={(m) => {
                setMessage('');
                setErrorMsg(m);
              }}
              onRefreshAudit={() => {
                if (adminPermissions.viewAuditLogs) void loadAuditLogs();
              }}
            />
          )}

          {tab === 'ai_usage' && (
            <AdminAiUsageSection
              authFetch={authFetch}
              onErrorMessage={(m) => {
                setMessage('');
                setErrorMsg(m);
              }}
            />
          )}
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-[#211B35]/45 backdrop-blur-xs">
          <div className="w-72 max-w-[85vw] bg-white h-full p-4 overflow-y-auto flex flex-col justify-between shadow-2xl">
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-bold text-[#211B35]">
                  {ROLE_LABELS[adminRole]}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close console menu"
                  className="p-1.5 rounded-lg hover:bg-[#F3EEFF] text-[#77718B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[11px] text-[#77718B] truncate">{user.email}</p>
              <nav className="space-y-4">
                {navGroups.map((group) => {
                  const visibleItems = group.items.filter((i) => i.visible);
                  if (visibleItems.length === 0) return null;
                  return (
                    <div key={group.label} className="space-y-1">
                      <p className="px-2 text-[11px] font-semibold text-[#77718B]">{group.label}</p>
                      {visibleItems.map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => selectTab(item.id)}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-left cursor-pointer ${
                              tab === item.id ? 'bg-[#F3EEFF] text-[#7050D8]' : 'text-[#77718B]'
                            }`}
                          >
                            <Icon className="w-4 h-4 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </nav>
            </div>
            <div className="mt-6 space-y-1.5 border-t border-[#7050D8]/10 pt-4">
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    onNavigate('home');
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#77718B] cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back to Public Site
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleAdminSignOut()}
                disabled={signingOut}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer disabled:opacity-60"
              >
                {signingOut ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
                {signingOut ? 'Signing Out…' : 'Sign Out'}
              </button>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Extend Deadline Modal */}
      {extendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#211B35]/45 backdrop-blur-xs p-4">
          <form
            onSubmit={handleConfirmExtendDeadline}
            className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-[#D9C8FF] space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#211B35]">Extend Deadline / Amendment</h3>
                <p className="text-xs text-[#77718B] mt-0.5 line-clamp-2">{extendTarget.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setExtendTarget(null)}
                aria-label="Close deadline extension"
                className="p-1.5 rounded-lg hover:bg-[#F3EEFF] text-[#77718B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#77718B]">
              Original deadline:{' '}
              <span className="font-mono-num font-semibold text-[#211B35]">
                {extendTarget.originalDeadline || extendTarget.deadline || 'Unspecified'}
              </span>
            </p>
            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1">
                New Official Effective Deadline (IST)
              </label>
              <input
                required
                type="date"
                value={extendDate}
                onChange={(e) => setExtendDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/20 text-sm text-[#211B35]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1">
                Corrigendum / Amendment Reference Note
              </label>
              <textarea
                rows={3}
                value={extendNote}
                onChange={(e) => setExtendNote(e.target.value)}
                placeholder="e.g. Corrigendum No. 2 dated 29 Dec 2026 extending closing date"
                className="w-full p-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/20 text-xs text-[#211B35]"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setExtendTarget(null)}
                className="px-4 py-2 rounded-xl bg-[#FAF9FD] text-[#77718B] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={extending}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {extending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {extending ? 'Saving…' : 'Apply Extension'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Recruitment Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#211B35]/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-[#D9C8FF] space-y-4">
            <h3 className="font-display text-lg font-bold text-[#211B35]">Delete Recruitment Record</h3>
            <p className="text-xs text-[#77718B] leading-relaxed">
              Permanently remove <span className="font-semibold text-[#211B35]">{deleteTarget.title}</span> from Firestore? For closed recruitments, prefer archiving via the IST Expiry Sweep instead.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-[#FAF9FD] text-[#77718B] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDeleteRecruitment}
                className="px-5 py-2 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Deleting…' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
