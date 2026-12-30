import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  ASSIGNABLE_NON_SUPER_ROLES,
  ROLE_LABELS,
} from '../../lib/adminConfig';
import type {
  AdminUserDetail,
  AdminUserRecord,
  UserRole,
} from '../../types/govcareer';

export interface AdminUserStatsSummary {
  totalUsers: number;
  activeUsers: number;
  verifiedEmailUsers: number;
  unverifiedEmailUsers: number;
  googleUsers: number;
  passwordUsers: number;
  suspendedAccounts: number;
  newToday: number;
  activeSessions: number | null;
  firebaseConnected: boolean;
  authListingAvailable: boolean;
  lastSyncedAt: string | null;
}

interface AdminUsersSectionProps {
  users: AdminUserRecord[];
  total: number;
  page: number;
  totalPages: number;
  loading: boolean;
  realtimeConnected: boolean;
  userStats: AdminUserStatsSummary | null;
  lastSyncedAt: string | null;
  isSuperAdmin: boolean;
  canManageStatus: boolean;
  canManageRoles: boolean;
  canExport: boolean;
  inspectUid: string | null;
  onClearInspectUid: () => void;
  onLoadUsers: (params: {
    q: string;
    role: string;
    status: string;
    provider: string;
    verified: string;
    dateFrom: string;
    dateTo: string;
    sort: 'newest' | 'oldest';
    page: number;
  }) => Promise<void>;
  onExportCsv: () => Promise<void>;
  onFetchUserDetail: (uid: string) => Promise<AdminUserDetail>;
  onChangeStatus: (uid: string, status: 'active' | 'suspended', reason: string) => Promise<void>;
  onChangeRole: (uid: string, role: Exclude<UserRole, 'super_admin'>, reason?: string) => Promise<void>;
  onPasswordReset: (uid: string) => Promise<string>;
}

function toDateObj(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  if (typeof raw === 'object' && raw !== null) {
    if ('toDate' in raw && typeof (raw as { toDate: () => Date }).toDate === 'function') {
      const d = (raw as { toDate: () => Date }).toDate();
      return Number.isNaN(d.getTime()) ? null : d;
    }
    if ('seconds' in raw && typeof (raw as { seconds: number }).seconds === 'number') {
      return new Date((raw as { seconds: number }).seconds * 1000);
    }
  }
  const d = new Date(String(raw));
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmtDateTime(raw: unknown): string {
  const d = toDateObj(raw);
  if (!d) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtDate(raw: unknown): string {
  const d = toDateObj(raw);
  if (!d) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function providerLabel(provider?: string): string {
  if (provider === 'password') return 'Email / Password';
  if (provider === 'google.com') return 'Google OAuth';
  return 'Other';
}

export const AdminUsersSection: React.FC<AdminUsersSectionProps> = ({
  users,
  total,
  page,
  totalPages,
  loading,
  realtimeConnected,
  userStats,
  lastSyncedAt,
  isSuperAdmin,
  canManageStatus,
  canManageRoles,
  canExport,
  inspectUid,
  onClearInspectUid,
  onLoadUsers,
  onExportCsv,
  onFetchUserDetail,
  onChangeStatus,
  onChangeRole,
  onPasswordReset,
}) => {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [providerFilter, setProviderFilter] = useState('all');
  const [verifiedFilter, setVerifiedFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [exporting, setExporting] = useState(false);

  // Inspection drawer state
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [detailError, setDetailError] = useState('');
  const [detailFeedback, setDetailFeedback] = useState('');

  // Inline confirmation modals
  const [statusModal, setStatusModal] = useState<{
    user: AdminUserRecord;
    nextStatus: 'active' | 'suspended';
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);

  const [roleModal, setRoleModal] = useState<AdminUserRecord | null>(null);
  const [nextRole, setNextRole] = useState<Exclude<UserRole, 'super_admin'>>('candidate');
  const [roleReason, setRoleReason] = useState('');
  const [roleBusy, setRoleBusy] = useState(false);

  const [resetModal, setResetModal] = useState<AdminUserRecord | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  const applyFilters = (
    targetPage = 1,
    overrides?: Partial<{
      q: string;
      role: string;
      status: string;
      provider: string;
      verified: string;
      dateFrom: string;
      dateTo: string;
      sort: 'newest' | 'oldest';
    }>
  ) => {
    void onLoadUsers({
      q: overrides?.q ?? search.trim(),
      role: overrides?.role ?? roleFilter,
      status: overrides?.status ?? statusFilter,
      provider: overrides?.provider ?? providerFilter,
      verified: overrides?.verified ?? verifiedFilter,
      dateFrom: overrides?.dateFrom ?? dateFrom,
      dateTo: overrides?.dateTo ?? dateTo,
      sort: overrides?.sort ?? sortOrder,
      page: targetPage,
    });
  };

  const openInspection = async (uid: string) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError('');
    setDetailFeedback('');
    setDetail(null);
    try {
      const data = await onFetchUserDetail(uid);
      setDetail(data);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Unable to load user profile.');
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    if (inspectUid) {
      void openInspection(inspectUid);
      onClearInspectUid();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspectUid]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await onExportCsv();
    } finally {
      setExporting(false);
    }
  };

  const handleConfirmStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusModal || statusReason.trim().length < 4) return;
    setStatusBusy(true);
    setDetailError('');
    setDetailFeedback('');
    try {
      await onChangeStatus(statusModal.user.uid, statusModal.nextStatus, statusReason.trim());
      const actionText = statusModal.nextStatus === 'suspended' ? 'suspended' : 'reactivated';
      setDetailFeedback(`Account ${statusModal.user.email} has been ${actionText}.`);
      setStatusModal(null);
      setStatusReason('');
      applyFilters(page);
      if (detail?.user.uid === statusModal.user.uid) {
        const refreshed = await onFetchUserDetail(statusModal.user.uid);
        setDetail(refreshed);
      }
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Unable to update account status.');
    } finally {
      setStatusBusy(false);
    }
  };

  const handleConfirmRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleModal) return;
    setRoleBusy(true);
    setDetailError('');
    setDetailFeedback('');
    try {
      await onChangeRole(roleModal.uid, nextRole, roleReason.trim() || undefined);
      setDetailFeedback(`Updated ${roleModal.email} role to ${ROLE_LABELS[nextRole]}.`);
      setRoleModal(null);
      setRoleReason('');
      applyFilters(page);
      if (detail?.user.uid === roleModal.uid) {
        const refreshed = await onFetchUserDetail(roleModal.uid);
        setDetail(refreshed);
      }
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Unable to change user role.');
    } finally {
      setRoleBusy(false);
    }
  };

  const handleConfirmPasswordReset = async () => {
    if (!resetModal) return;
    setResetBusy(true);
    setDetailError('');
    setDetailFeedback('');
    try {
      const msg = await onPasswordReset(resetModal.uid);
      setDetailFeedback(msg);
      setResetModal(null);
      if (detail?.user.uid === resetModal.uid) {
        const refreshed = await onFetchUserDetail(resetModal.uid);
        setDetail(refreshed);
      }
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Unable to trigger password reset.');
      setResetModal(null);
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#211B35]">User Management</h2>
          <p className="text-xs text-[#77718B]">
            Showing <span className="font-mono-num font-semibold text-[#211B35]">{users.length}</span> of{' '}
            <span className="font-mono-num font-semibold text-[#211B35]">{total}</span> registered Firebase accounts.
            Passwords, authentication tokens, and secret hashes are never exposed.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F3EEFF] hover:bg-[#E7DEFF] text-[#7050D8] text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Export CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => applyFilters(page)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#D9C8FF] text-xs font-semibold text-[#211B35] hover:bg-[#F3EEFF] cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Firebase
          </button>
        </div>
      </div>

      {/* Live Firebase Sync Status Banner */}
      <div className="rounded-2xl bg-[#FAF9FD] border border-[#7050D8]/12 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className={`font-semibold ${realtimeConnected ? 'text-[#15803D]' : 'text-[#B45309]'}`}>
            Firebase Status: {realtimeConnected ? 'Live Real-Time Sync Connected' : 'Synchronizing via Verified API'}
          </span>
          <span className="text-[#77718B] font-mono-num">
            Last synced: {lastSyncedAt ? fmtDateTime(lastSyncedAt) : 'Just now'}
          </span>
        </div>
        <span className="text-[11px] text-[#77718B]">
          Source: Existing Firestore users collection (real-time listener active)
        </span>
      </div>

      {/* User Statistics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {[
          { label: 'Total Users', val: userStats?.totalUsers ?? total },
          { label: 'Active (30d)', val: userStats?.activeUsers ?? 0 },
          { label: 'Verified Emails', val: userStats?.verifiedEmailUsers ?? 0 },
          { label: 'Unverified', val: userStats?.unverifiedEmailUsers ?? 0 },
          { label: 'Google Sign-In', val: userStats?.googleUsers ?? 0 },
          { label: 'Email / Pass', val: userStats?.passwordUsers ?? 0 },
          { label: 'New Today', val: userStats?.newToday ?? 0 },
          { label: 'Suspended', val: userStats?.suspendedAccounts ?? 0, alert: (userStats?.suspendedAccounts ?? 0) > 0 },
        ].map((stat) => (
          <div key={stat.label} className="rounded-2xl bg-white border border-[#7050D8]/12 p-3.5">
            <p className="text-[10px] font-medium text-[#77718B] leading-tight">{stat.label}</p>
            <p
              className={`mt-1 font-display text-lg font-bold font-mono-num ${
                stat.alert ? 'text-[#B91C1C]' : 'text-[#211B35]'
              }`}
            >
              {stat.val.toLocaleString('en-IN')}
            </p>
          </div>
        ))}
      </div>

      {/* Filters, Registration Date Range & Sort */}
      <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-4 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-[#77718B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') applyFilters(1); }}
              placeholder="Search name, email, Firebase UID, state…"
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs text-[#211B35] focus:outline-none focus:border-[#7050D8]"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              applyFilters(1, { role: e.target.value });
            }}
            className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs text-[#211B35]"
          >
            <option value="all">All Roles</option>
            <option value="super_admin">Super Admin</option>
            <option value="admin">Administrator</option>
            <option value="verifier">Recruitment Verifier</option>
            <option value="moderator">Moderator</option>
            <option value="candidate">Candidate / User</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              applyFilters(1, { status: e.target.value });
            }}
            className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs text-[#211B35]"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
          <select
            value={providerFilter}
            onChange={(e) => {
              setProviderFilter(e.target.value);
              applyFilters(1, { provider: e.target.value });
            }}
            className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs text-[#211B35]"
          >
            <option value="all">All Providers</option>
            <option value="google.com">Google OAuth</option>
            <option value="password">Email / Password</option>
          </select>
          <select
            value={verifiedFilter}
            onChange={(e) => {
              setVerifiedFilter(e.target.value);
              applyFilters(1, { verified: e.target.value });
            }}
            className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs text-[#211B35]"
          >
            <option value="all">Email: All</option>
            <option value="true">Verified Only</option>
            <option value="false">Unverified Only</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[#77718B]">
            <span>Registered from</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                applyFilters(1, { dateFrom: e.target.value });
              }}
              className="h-9 px-2.5 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs text-[#211B35]"
            />
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-[#77718B]">
            <span>to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                applyFilters(1, { dateTo: e.target.value });
              }}
              className="h-9 px-2.5 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs text-[#211B35]"
            />
          </div>
          <select
            aria-label="Sort users by registration date"
            value={sortOrder}
            onChange={(e) => {
              const nextSort = e.target.value === 'oldest' ? 'oldest' : 'newest';
              setSortOrder(nextSort);
              applyFilters(1, { sort: nextSort });
            }}
            className="h-9 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs text-[#211B35]"
          >
            <option value="newest">Sort: Newest Registered</option>
            <option value="oldest">Sort: Oldest Registered</option>
          </select>
          <button
            type="button"
            onClick={() => applyFilters(1)}
            className="h-9 px-4 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer"
          >
            Apply Filters
          </button>
          {(search || roleFilter !== 'all' || statusFilter !== 'all' || providerFilter !== 'all' || verifiedFilter !== 'all' || dateFrom || dateTo || sortOrder !== 'newest') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setRoleFilter('all');
                setStatusFilter('all');
                setProviderFilter('all');
                setVerifiedFilter('all');
                setDateFrom('');
                setDateTo('');
                setSortOrder('newest');
                applyFilters(1, {
                  q: '',
                  role: 'all',
                  status: 'all',
                  provider: 'all',
                  verified: 'all',
                  dateFrom: '',
                  dateTo: '',
                  sort: 'newest',
                });
              }}
              className="h-9 px-3 rounded-xl text-xs font-semibold text-[#77718B] hover:text-[#211B35] cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-white border border-[#7050D8]/12 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF9FD] text-[#77718B] font-semibold border-b border-[#7050D8]/10">
              <tr>
                <th className="py-3 px-4 whitespace-nowrap">User / ID</th>
                <th className="py-3 px-4 whitespace-nowrap">Email & Verification</th>
                <th className="py-3 px-4 whitespace-nowrap">Role & Status</th>
                <th className="py-3 px-4 whitespace-nowrap">Provider & Source</th>
                <th className="py-3 px-4 whitespace-nowrap">Profile</th>
                <th className="py-3 px-4 whitespace-nowrap">Saved / Apps</th>
                <th className="py-3 px-4 whitespace-nowrap">Registered / Last Login</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#7050D8]/8">
              {users.map((u) => (
                <tr key={u.uid} className="hover:bg-[#FAF9FD]/70">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      {u.photoURL ? (
                        <img
                          src={u.photoURL}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-7 h-7 rounded-full object-cover border border-[#D9C8FF] shrink-0"
                        />
                      ) : (
                        <div className="w-7 h-7 rounded-full bg-[#F3EEFF] text-[#7050D8] font-bold flex items-center justify-center shrink-0">
                          {(u.displayName || u.email || 'U').slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-[#211B35] truncate max-w-[170px]">{u.displayName}</p>
                        <p className="font-mono-num text-[10px] text-[#77718B] truncate max-w-[140px]">
                          {u.uid.slice(0, 12)}…
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <p className="text-[#211B35] font-medium truncate max-w-[210px]">{u.email}</p>
                    <p className={`text-[11px] font-semibold ${u.emailVerified ? 'text-[#15803D]' : 'text-[#B45309]'}`}>
                      {u.emailVerified ? 'Verified' : 'Unverified'}
                    </p>
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-[#7050D8] whitespace-nowrap">
                      {ROLE_LABELS[u.role]}
                      {u.isAllowlistedSuperAdmin && (
                        <Lock className="w-3 h-3 inline ml-1 text-[#7050D8]" aria-label="Allowlisted Super Admin" />
                      )}
                    </p>
                    <p className={`text-[11px] font-semibold capitalize ${u.accountStatus === 'suspended' ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                      {u.accountStatus}
                    </p>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <p className="text-[#211B35]">{providerLabel(u.authProvider)}</p>
                    <p className="text-[10px] text-[#77718B]">{u.creationSource || 'web_google_oauth'}</p>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="w-20">
                      <p className="font-mono-num text-[11px] font-semibold text-[#211B35]">{u.profileCompletion}%</p>
                      <div className="mt-1 h-1.5 rounded-full bg-[#F3EEFF] overflow-hidden">
                        <div
                          className="h-full bg-[#7050D8] rounded-full"
                          style={{ width: `${Math.min(100, Math.max(0, u.profileCompletion))}%` }}
                        />
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono-num text-[#211B35] whitespace-nowrap">
                    {u.savedJobCount} / {u.applicationCount}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <p className="font-mono-num text-[#211B35]">{fmtDate(u.createdAt)}</p>
                    <p className="font-mono-num text-[10px] text-[#77718B]">
                      {u.lastLoginAt ? fmtDate(u.lastLoginAt) : '—'}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => void openInspection(u.uid)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F3EEFF] hover:bg-[#E7DEFF] text-[#7050D8] font-semibold cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#77718B]">
                    {loading ? 'Loading registered users…' : 'No user accounts match the current filters.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-[#7050D8]/10 flex items-center justify-between text-xs text-[#77718B]">
            <span className="font-mono-num">
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => applyFilters(page - 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#D9C8FF] bg-white text-[#211B35] font-semibold disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => applyFilters(page + 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#D9C8FF] bg-white text-[#211B35] font-semibold disabled:opacity-40 cursor-pointer"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Slide-Over User Profile Inspection Drawer */}
      {detailOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#211B35]/40 backdrop-blur-xs">
          <div className="w-full max-w-2xl bg-white h-full overflow-y-auto border-l border-[#D9C8FF] shadow-2xl flex flex-col">
            <div className="sticky top-0 z-10 bg-white border-b border-[#7050D8]/12 px-6 py-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold text-[#7050D8]">Audit-Logged Profile Inspection</p>
                <h3 className="font-display text-lg font-bold text-[#211B35]">
                  {detail?.user.displayName || 'User Account Details'}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close inspection drawer"
                onClick={() => {
                  setDetailOpen(false);
                  setDetail(null);
                  setDetailError('');
                  setDetailFeedback('');
                }}
                className="p-2 rounded-xl hover:bg-[#F3EEFF] text-[#77718B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-6 flex-1">
              {detailLoading && (
                <div className="py-16 text-center text-xs text-[#77718B] flex flex-col items-center gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-[#7050D8]" />
                  Loading verified profile & activity records…
                </div>
              )}

              {detailError && (
                <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs font-semibold text-[#B91C1C]">
                  {detailError}
                </div>
              )}
              {detailFeedback && (
                <div className="rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] px-4 py-3 text-xs font-semibold text-[#15803D]">
                  {detailFeedback}
                </div>
              )}

              {detail && (
                <>
                  {/* Account Summary & Actions */}
                  <div className="rounded-2xl bg-[#FAF9FD] border border-[#7050D8]/12 p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {detail.user.photoURL ? (
                          <img
                            src={detail.user.photoURL}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-11 h-11 rounded-full object-cover border border-[#D9C8FF]"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-full bg-[#F3EEFF] text-[#7050D8] font-bold flex items-center justify-center">
                            {(detail.user.displayName || 'U').slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-sm text-[#211B35] truncate">{detail.user.email}</p>
                          <p className="font-mono-num text-[11px] text-[#77718B] truncate">{detail.user.uid}</p>
                        </div>
                      </div>
                      <div className="text-left sm:text-right shrink-0">
                        <p className="text-xs font-bold text-[#7050D8]">
                          {ROLE_LABELS[detail.user.role]}
                          {detail.user.isAllowlistedSuperAdmin ? ' (Allowlisted)' : ''}
                        </p>
                        <p className={`text-xs font-semibold capitalize ${detail.user.accountStatus === 'suspended' ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                          {detail.user.accountStatus}
                        </p>
                      </div>
                    </div>

                    {detail.user.accountStatus === 'suspended' && detail.user.suspensionReason && (
                      <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-xs text-[#B91C1C]">
                        <p className="font-semibold">Suspension reason: {detail.user.suspensionReason}</p>
                        <p className="text-[11px] mt-0.5 text-[#B91C1C]/80">
                          By {detail.user.suspendedBy || 'Admin'} · {fmtDateTime(detail.user.suspendedAt)}
                        </p>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 pt-1">
                      {canManageStatus && !detail.user.isAllowlistedSuperAdmin && (
                        detail.user.accountStatus === 'suspended' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setStatusModal({ user: detail.user, nextStatus: 'active' });
                              setStatusReason('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-xs font-semibold cursor-pointer"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            Reactivate Account
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setStatusModal({ user: detail.user, nextStatus: 'suspended' });
                              setStatusReason('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-semibold cursor-pointer"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            Suspend Account
                          </button>
                        )
                      )}

                      {isSuperAdmin && canManageRoles && !detail.user.isAllowlistedSuperAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            const safeInitial = (ASSIGNABLE_NON_SUPER_ROLES as readonly string[]).includes(detail.user.role)
                              ? (detail.user.role as Exclude<UserRole, 'super_admin'>)
                              : 'candidate';
                            setNextRole(safeInitial);
                            setRoleReason('');
                            setRoleModal(detail.user);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F3EEFF] hover:bg-[#E7DEFF] text-[#7050D8] text-xs font-semibold cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Change Role
                        </button>
                      )}

                      {canManageStatus && detail.user.authProvider === 'password' && (
                        <button
                          type="button"
                          onClick={() => setResetModal(detail.user)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#D9C8FF] text-[#211B35] text-xs font-semibold hover:bg-[#F3EEFF] cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          Send Password Reset
                        </button>
                      )}

                      {detail.user.isAllowlistedSuperAdmin && (
                        <p className="text-[11px] text-[#77718B] flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-[#7050D8]" />
                          Allowlisted Super Admin accounts are protected from suspension or demotion.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Key Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'Profile Complete', val: `${detail.user.profileCompletion}%` },
                      { label: 'Saved Jobs', val: detail.savedJobs.length },
                      { label: 'Applications', val: detail.applications.length },
                      { label: 'Prep Attempts', val: detail.prepAttemptsCount },
                    ].map((k) => (
                      <div key={k.label} className="rounded-xl border border-[#7050D8]/12 p-3">
                        <p className="text-[11px] text-[#77718B]">{k.label}</p>
                        <p className="mt-1 font-display text-lg font-bold font-mono-num text-[#211B35]">{k.val}</p>
                      </div>
                    ))}
                  </div>

                  {/* Account & Preferences */}
                  <div className="rounded-2xl border border-[#7050D8]/12 p-5 space-y-3 text-xs">
                    <h4 className="font-display text-sm font-bold text-[#211B35]">Account & Voluntary Profile Data</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                      <div>
                        <span className="text-[#77718B]">Auth Provider:</span>{' '}
                        <span className="font-semibold text-[#211B35]">{providerLabel(detail.user.authProvider)}</span>
                      </div>
                      <div>
                        <span className="text-[#77718B]">Email Verification:</span>{' '}
                        <span className="font-semibold text-[#211B35]">{detail.user.emailVerified ? 'Verified' : 'Unverified'}</span>
                      </div>
                      <div>
                        <span className="text-[#77718B]">Registered:</span>{' '}
                        <span className="font-mono-num text-[#211B35]">{fmtDateTime(detail.user.createdAt)}</span>
                      </div>
                      <div>
                        <span className="text-[#77718B]">Last Login:</span>{' '}
                        <span className="font-mono-num text-[#211B35]">{fmtDateTime(detail.user.lastLoginAt)}</span>
                      </div>
                      <div>
                        <span className="text-[#77718B]">Last Activity:</span>{' '}
                        <span className="font-mono-num text-[#211B35]">{fmtDateTime(detail.user.lastActivityAt)}</span>
                      </div>
                      <div>
                        <span className="text-[#77718B]">Creation Source:</span>{' '}
                        <span className="text-[#211B35]">{detail.user.creationSource || '—'}</span>
                      </div>
                      <div>
                        <span className="text-[#77718B]">State / UT:</span>{' '}
                        <span className="text-[#211B35]">{detail.user.state || '—'}</span>
                      </div>
                      <div>
                        <span className="text-[#77718B]">Qualification:</span>{' '}
                        <span className="text-[#211B35]">{detail.user.highestQualification || '—'}</span>
                      </div>
                      <div>
                        <span className="text-[#77718B]">Stream:</span>{' '}
                        <span className="text-[#211B35]">{detail.user.stream || '—'}</span>
                      </div>
                      <div>
                        <span className="text-[#77718B]">Notifications:</span>{' '}
                        <span className="text-[#211B35]">
                          In-app: {detail.user.notifyInApp ? 'On' : 'Off'} · Email: {detail.user.notifyEmail ? 'On' : 'Off'} ({detail.notificationsCount})
                        </span>
                      </div>
                      <div className="sm:col-span-2">
                        <span className="text-[#77718B]">Preferred Categories:</span>{' '}
                        <span className="text-[#211B35]">
                          {detail.user.preferredCategories?.length ? detail.user.preferredCategories.join(', ') : '—'}
                        </span>
                      </div>
                      <div className="sm:col-span-2">
                        <span className="text-[#77718B]">Preferred Locations:</span>{' '}
                        <span className="text-[#211B35]">
                          {detail.user.preferredLocations?.length ? detail.user.preferredLocations.join(', ') : '—'}
                        </span>
                      </div>
                    </div>
                    {detail.user.authProvider === 'google.com' && (
                      <p className="text-[11px] text-[#77718B] pt-1">
                        Google OAuth accounts manage passwords directly through Google Account Security.
                      </p>
                    )}
                  </div>

                  {/* Saved Jobs */}
                  <div className="rounded-2xl border border-[#7050D8]/12 overflow-hidden">
                    <div className="px-5 py-3 bg-[#FAF9FD] border-b border-[#7050D8]/10">
                      <h4 className="font-display text-xs font-bold text-[#211B35]">
                        Saved Recruitments ({detail.savedJobs.length})
                      </h4>
                    </div>
                    <div className="divide-y divide-[#7050D8]/8 text-xs max-h-48 overflow-y-auto">
                      {detail.savedJobs.map((s) => (
                        <div key={s.recId} className="px-5 py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-[#211B35] truncate">{s.title}</p>
                            <p className="text-[#77718B] truncate">{s.orgName}</p>
                          </div>
                          <span className="font-mono-num text-[#77718B] shrink-0">{s.deadline || '—'}</span>
                        </div>
                      ))}
                      {detail.savedJobs.length === 0 && (
                        <p className="px-5 py-4 text-[#77718B]">No saved recruitments.</p>
                      )}
                    </div>
                  </div>

                  {/* Application Tracker */}
                  <div className="rounded-2xl border border-[#7050D8]/12 overflow-hidden">
                    <div className="px-5 py-3 bg-[#FAF9FD] border-b border-[#7050D8]/10">
                      <h4 className="font-display text-xs font-bold text-[#211B35]">
                        Application Tracker ({detail.applications.length})
                      </h4>
                    </div>
                    <div className="divide-y divide-[#7050D8]/8 text-xs max-h-48 overflow-y-auto">
                      {detail.applications.map((a) => (
                        <div key={a.id} className="px-5 py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-[#211B35] truncate">{a.title}</p>
                            <p className="text-[#77718B] truncate">{a.orgName}</p>
                          </div>
                          <span className="capitalize font-semibold text-[#7050D8] shrink-0">
                            {String(a.status || '').replace(/_/g, ' ')}
                          </span>
                        </div>
                      ))}
                      {detail.applications.length === 0 && (
                        <p className="px-5 py-4 text-[#77718B]">No tracked applications.</p>
                      )}
                    </div>
                  </div>

                  {/* Recent Security Events */}
                  <div className="rounded-2xl border border-[#7050D8]/12 overflow-hidden">
                    <div className="px-5 py-3 bg-[#FAF9FD] border-b border-[#7050D8]/10">
                      <h4 className="font-display text-xs font-bold text-[#211B35]">
                        Recent Security Events ({detail.securityEvents.length})
                      </h4>
                    </div>
                    <div className="divide-y divide-[#7050D8]/8 text-xs max-h-56 overflow-y-auto">
                      {detail.securityEvents.map((ev) => (
                        <div key={ev.id} className="px-5 py-2.5 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#211B35]">{ev.eventType.replace(/_/g, ' ')}</span>
                            <span className="font-mono-num text-[10px] text-[#77718B]">{fmtDateTime(ev.createdAt)}</span>
                          </div>
                          <p className="text-[#77718B]">{ev.summary}</p>
                        </div>
                      ))}
                      {detail.securityEvents.length === 0 && (
                        <p className="px-5 py-4 text-[#77718B]">No security events recorded for this user yet.</p>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Suspend / Reactivate Confirmation Modal */}
      {statusModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#211B35]/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleConfirmStatus}
            className="w-full max-w-md rounded-3xl bg-white border border-[#D9C8FF] p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-[#211B35]">
              {statusModal.nextStatus === 'suspended' ? 'Suspend Account' : 'Reactivate Account'}
            </h3>
            <p className="text-xs text-[#77718B]">
              Target: <span className="font-semibold text-[#211B35]">{statusModal.user.email}</span>.
              {statusModal.nextStatus === 'suspended'
                ? ' Suspended accounts are blocked from sign-in and all protected endpoints.'
                : ' Reactivating restores standard access for this account.'}
            </p>
            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1">
                Documented Reason (required, min 4 characters)
              </label>
              <textarea
                required
                minLength={4}
                maxLength={400}
                rows={3}
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder="State the policy or support reason (recorded in immutable audit log)…"
                className="w-full p-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/20 text-xs text-[#211B35]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStatusModal(null)}
                className="px-4 py-2 rounded-xl bg-[#FAF9FD] text-xs font-semibold text-[#77718B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={statusBusy || statusReason.trim().length < 4}
                className={`px-5 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                  statusModal.nextStatus === 'suspended' ? 'bg-[#B91C1C] hover:bg-[#991B1B]' : 'cta-violet'
                }`}
              >
                {statusBusy
                  ? 'Updating…'
                  : statusModal.nextStatus === 'suspended'
                    ? 'Confirm Suspension'
                    : 'Confirm Reactivation'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Role Assignment Modal (Super Admin Only — No super_admin option!) */}
      {roleModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#211B35]/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleConfirmRole}
            className="w-full max-w-md rounded-3xl bg-white border border-[#D9C8FF] p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-[#211B35]">Assign Administrative Role</h3>
            <p className="text-xs text-[#77718B]">
              Target: <span className="font-semibold text-[#211B35]">{roleModal.email}</span>.
              Additional Super Admin accounts cannot be created — only lower roles may be assigned.
            </p>
            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1">New Role</label>
              <select
                value={nextRole}
                onChange={(e) => setNextRole(e.target.value as Exclude<UserRole, 'super_admin'>)}
                className="w-full h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/20 text-xs text-[#211B35]"
              >
                {ASSIGNABLE_NON_SUPER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#211B35] mb-1">
                Audit Note (optional)
              </label>
              <input
                type="text"
                maxLength={400}
                value={roleReason}
                onChange={(e) => setRoleReason(e.target.value)}
                placeholder="e.g. Assigned to verify railway recruitment notices"
                className="w-full h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/20 text-xs text-[#211B35]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRoleModal(null)}
                className="px-4 py-2 rounded-xl bg-[#FAF9FD] text-xs font-semibold text-[#77718B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={roleBusy}
                className="px-5 py-2 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {roleBusy ? 'Saving…' : 'Update Role'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Password Reset Confirmation Modal */}
      {resetModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#211B35]/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl bg-white border border-[#D9C8FF] p-6 shadow-2xl space-y-4">
            <h3 className="font-display text-lg font-bold text-[#211B35]">Send Password Reset Email</h3>
            <p className="text-xs text-[#77718B]">
              Trigger a secure password-reset email via Firebase Authentication to{' '}
              <span className="font-semibold text-[#211B35]">{resetModal.email}</span>?
              This action is recorded in the immutable audit log.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetModal(null)}
                className="px-4 py-2 rounded-xl bg-[#FAF9FD] text-xs font-semibold text-[#77718B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resetBusy}
                onClick={handleConfirmPasswordReset}
                className="px-5 py-2 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {resetBusy ? 'Sending…' : 'Send Reset Email'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
