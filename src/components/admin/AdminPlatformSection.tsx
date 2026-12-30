import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Loader2,
  Megaphone,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import type {
  AndroidAppRelease,
  NotificationCampaign,
  SyncManifest,
  WebsiteAnnouncement,
} from '../../types/govcareer';

export type PlatformSubMode = 'releases' | 'announcements' | 'notifications';

interface AdminPlatformSectionProps {
  mode: PlatformSubMode;
  isSuperAdmin: boolean;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onSuccessMessage: (msg: string) => void;
  onErrorMessage: (msg: string) => void;
  onRefreshAudit?: () => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export const AdminPlatformSection: React.FC<AdminPlatformSectionProps> = ({
  mode,
  isSuperAdmin,
  authFetch,
  onSuccessMessage,
  onErrorMessage,
  onRefreshAudit,
}) => {
  const [manifest, setManifest] = useState<SyncManifest | null>(null);
  const [releases, setReleases] = useState<AndroidAppRelease[]>([]);
  const [latestPublished, setLatestPublished] = useState<AndroidAppRelease | null>(null);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({ all: 0 });
  const [duplicateVersionCodes, setDuplicateVersionCodes] = useState<Array<{ key: string; count: number }>>([]);
  const [pendingRecoveryCount, setPendingRecoveryCount] = useState(0);
  const [releaseStatusFilter, setReleaseStatusFilter] = useState('all');
  const [releasePage, setReleasePage] = useState(1);
  const [releaseTotalPages, setReleaseTotalPages] = useState(1);
  const [releaseTotalFiltered, setReleaseTotalFiltered] = useState(0);
  const [storageInfo, setStorageInfo] = useState<{
    backend: 's3' | 'gcs' | 'disk';
    durable: boolean;
    isEphemeralDisk: boolean;
    locationLabel: string;
    warning: string | null;
  } | null>(null);
  const [reconcileResult, setReconcileResult] = useState<{
    missingBinaries: Array<{ id: string; versionName: string; versionCode: number; fileName: string }>;
    orphanedBinaries: Array<{ backend: string; storageKey: string; sizeBytes: number }>;
    duplicateVersionCodes: Array<{ key: string; releaseIds: string[] }>;
  } | null>(null);
  const [announcements, setAnnouncements] = useState<WebsiteAnnouncement[]>([]);
  const [campaigns, setCampaigns] = useState<NotificationCampaign[]>([]);
  const [fcmConfigured, setFcmConfigured] = useState(false);
  const [loading, setLoading] = useState(false);

  // APK upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [restoreTargetId, setRestoreTargetId] = useState<string | null>(null);
  const [apkFile, setApkFile] = useState<File | null>(null);
  const [versionName, setVersionName] = useState('');
  const [versionCode, setVersionCode] = useState('');
  const [minSupportedCode, setMinSupportedCode] = useState('1');
  const [minSdkVersion, setMinSdkVersion] = useState('26');
  const [initialStatus, setInitialStatus] = useState<'pending_approval' | 'draft'>('pending_approval');
  const [isMandatory, setIsMandatory] = useState(false);
  const [supportedAndroid, setSupportedAndroid] = useState('Android 8.0+ (API 26+)');
  const [signingCertSha256, setSigningCertSha256] = useState('');
  const [releaseNotes, setReleaseNotes] = useState('');
  const [uploading, setUploading] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [policyDrafts, setPolicyDrafts] = useState<
    Record<string, { minSupportedVersionCode: string; isMandatory: boolean }>
  >({});

  // Announcement form state
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annType, setAnnType] = useState<WebsiteAnnouncement['type']>('info');
  const [annPriority, setAnnPriority] = useState<WebsiteAnnouncement['priority']>('normal');
  const [annCtaLabel, setAnnCtaLabel] = useState('');
  const [annCtaUrl, setAnnCtaUrl] = useState('');
  const [annExpiresAt, setAnnExpiresAt] = useState('');
  const [annShowHome, setAnnShowHome] = useState(true);
  const [annShowApp, setAnnShowApp] = useState(true);
  const [savingAnn, setSavingAnn] = useState(false);

  // Campaign form state
  const [cmpTitle, setCmpTitle] = useState('');
  const [cmpBody, setCmpBody] = useState('');
  const [cmpCategory, setCmpCategory] = useState('recruitment');
  const [cmpTopic, setCmpTopic] = useState('all_jobs');
  const [cmpDeepLink, setCmpDeepLink] = useState('govcareer://explore');
  const [stagingCmp, setStagingCmp] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const manifestRes = await fetch('/api/app/sync/manifest', { cache: 'no-store' });
      if (manifestRes.ok) setManifest((await manifestRes.json()) as SyncManifest);

      if (mode === 'releases') {
        if (!isSuperAdmin) {
          setReleases([]);
          setLatestPublished(null);
          setStorageInfo(null);
          return;
        }
        const qs = new URLSearchParams({
          page: String(releasePage),
          pageSize: '25',
          status: releaseStatusFilter,
        });
        const res = await authFetch(`/api/admin/releases?${qs.toString()}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const diag = data.diagnostics as
            | { projectId?: string; databaseId?: string; authMode?: string }
            | undefined;
          const diagSuffix = diag
            ? ` [project: ${diag.projectId || 'unknown'}, db: ${diag.databaseId || 'unknown'}, auth: ${diag.authMode || 'unknown'}]`
            : '';
          throw new Error(
            `${data.error || `Unable to load Android release history (HTTP ${res.status}).`}${diagSuffix}`
          );
        }
        const loaded = Array.isArray(data.items) ? (data.items as AndroidAppRelease[]) : [];
        setReleases(loaded);
        setLatestPublished((data.latestPublished as AndroidAppRelease | null) || null);
        setStatusCounts((data.statusCounts as Record<string, number>) || { all: loaded.length });
        setDuplicateVersionCodes(
          Array.isArray(data.duplicateVersionCodes)
            ? (data.duplicateVersionCodes as Array<{ key: string; count: number }>)
            : []
        );
        setPendingRecoveryCount(
          Array.isArray(data.pendingRecoveryArtifacts) ? data.pendingRecoveryArtifacts.length : 0
        );
        setReleaseTotalPages(Number(data.totalPages) || 1);
        setReleaseTotalFiltered(Number(data.total) || loaded.length);
        setPolicyDrafts(() => {
          const next: Record<string, { minSupportedVersionCode: string; isMandatory: boolean }> = {};
          for (const rel of loaded) {
            next[rel.id] = {
              minSupportedVersionCode: String(rel.minSupportedVersionCode ?? 1),
              isMandatory: Boolean(rel.isMandatory),
            };
          }
          return next;
        });
        if (data.storageInfo) {
          setStorageInfo(data.storageInfo);
        }
      } else if (mode === 'announcements') {
        const res = await authFetch('/api/admin/announcements');
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || `Unable to load announcements (HTTP ${res.status}).`);
        }
        setAnnouncements(Array.isArray(data.items) ? (data.items as WebsiteAnnouncement[]) : []);
      } else if (mode === 'notifications') {
        const res = await authFetch('/api/admin/notifications/campaigns');
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || `Unable to load push campaigns (HTTP ${res.status}).`);
        }
        setCampaigns(Array.isArray(data.items) ? (data.items as NotificationCampaign[]) : []);
        setFcmConfigured(Boolean(data.fcmConfigured));
      }
    } catch (err) {
      onErrorMessage(err instanceof Error ? err.message : 'Unable to load platform data.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, isSuperAdmin, mode, onErrorMessage, releasePage, releaseStatusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleUploadApk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apkFile) {
      onErrorMessage('Select a signed Android .apk binary file first.');
      return;
    }
    if (!apkFile.name.toLowerCase().endsWith('.apk')) {
      onErrorMessage('Only .apk files are accepted.');
      return;
    }
    setUploading(true);
    onErrorMessage('');
    onSuccessMessage('');
    try {
      const qs = new URLSearchParams({
        packageName: 'in.govcareer.app',
        versionName: versionName.trim(),
        versionCode: versionCode.trim(),
        minSupportedVersionCode: minSupportedCode.trim() || '1',
        minSdkVersion: minSdkVersion.trim() || '26',
        initialStatus,
        isMandatory: isMandatory ? 'true' : 'false',
        supportedAndroid: supportedAndroid.trim() || 'Android 8.0+ (API 26+)',
        releaseNotes: releaseNotes.trim() || 'Stability and synchronization improvements.',
        signingCertSha256: signingCertSha256.trim(),
      });
      const buf = await apkFile.arrayBuffer();
      const res = await authFetch(`/api/admin/releases/upload?${qs.toString()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/vnd.android.package-archive' },
        body: buf,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'APK upload failed.');
      onSuccessMessage(
        `Uploaded APK v${versionName.trim()} (${versionCode.trim()}) as ${initialStatus.replace('_', ' ')} — SHA-256 verified with an immutable storage path.`
      );
      setApkFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setVersionName('');
      setVersionCode('');
      setReleaseNotes('');
      setSigningCertSha256('');
      setIsMandatory(false);
      setReleasePage(1);
      await loadData();
      onRefreshAudit?.();
    } catch (err) {
      onErrorMessage(err instanceof Error ? err.message : 'APK upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleCheckStorageConsistency = async () => {
    setActionId('reconcile');
    onErrorMessage('');
    try {
      const res = await authFetch('/api/admin/releases/reconcile');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Unable to inspect release storage consistency.');
      setReconcileResult({
        missingBinaries: Array.isArray(data.missingBinaries) ? data.missingBinaries : [],
        orphanedBinaries: Array.isArray(data.orphanedBinaries) ? data.orphanedBinaries : [],
        duplicateVersionCodes: Array.isArray(data.duplicateVersionCodes) ? data.duplicateVersionCodes : [],
      });
    } catch (err) {
      onErrorMessage(err instanceof Error ? err.message : 'Storage consistency check failed.');
    } finally {
      setActionId(null);
    }
  };

  const handleRestoreBinarySelected = async (file: File | null) => {
    const targetId = restoreTargetId;
    setRestoreTargetId(null);
    if (restoreInputRef.current) restoreInputRef.current.value = '';
    if (!file || !targetId) return;
    setActionId(`${targetId}:restore`);
    onErrorMessage('');
    onSuccessMessage('');
    try {
      const buf = await file.arrayBuffer();
      const res = await authFetch(`/api/admin/releases/${encodeURIComponent(targetId)}/restore-binary`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/vnd.android.package-archive' },
        body: buf,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Unable to restore APK binary.');
      onSuccessMessage(`Verified and restored missing APK binary for ${targetId}.`);
      await loadData();
      onRefreshAudit?.();
    } catch (err) {
      onErrorMessage(err instanceof Error ? err.message : 'Unable to restore APK binary.');
    } finally {
      setActionId(null);
    }
  };

  const handleReleaseAction = async (
    id: string,
    action: 'submit' | 'approve' | 'reject' | 'publish' | 'withdraw' | 'rollback'
  ) => {
    setActionId(`${id}:${action}`);
    onErrorMessage('');
    onSuccessMessage('');
    try {
      const res = await authFetch(`/api/admin/releases/${encodeURIComponent(id)}/${action}`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Unable to ${action} release.`);
      const pastMap: Record<string, string> = {
        submit: 'submitted for approval',
        approve: 'approved',
        reject: 'rejected',
        publish: 'published',
        withdraw: 'withdrawn',
        rollback: 'rolled back',
      };
      onSuccessMessage(`Release ${id} ${pastMap[action] || action}.`);
      await loadData();
      onRefreshAudit?.();
    } catch (err) {
      onErrorMessage(err instanceof Error ? err.message : `Unable to ${action} release.`);
    } finally {
      setActionId(null);
    }
  };

  const handleSavePolicy = async (rel: AndroidAppRelease) => {
    const draft = policyDrafts[rel.id] || {
      minSupportedVersionCode: String(rel.minSupportedVersionCode ?? 1),
      isMandatory: Boolean(rel.isMandatory),
    };
    const parsedMin = Number(draft.minSupportedVersionCode);
    if (!Number.isInteger(parsedMin) || parsedMin < 1 || parsedMin > rel.versionCode) {
      onErrorMessage(
        `Minimum supported version code must be an integer between 1 and ${rel.versionCode}.`
      );
      return;
    }
    setActionId(`${rel.id}:policy`);
    onErrorMessage('');
    onSuccessMessage('');
    try {
      const res = await authFetch(`/api/admin/releases/${encodeURIComponent(rel.id)}/policy`, {
        method: 'PATCH',
        body: JSON.stringify({
          minSupportedVersionCode: parsedMin,
          isMandatory: draft.isMandatory,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Unable to update release policy.');
      onSuccessMessage(
        `Updated policy for v${rel.versionName}: min code ${parsedMin}, ${
          draft.isMandatory ? 'mandatory' : 'optional'
        }.`
      );
      await loadData();
      onRefreshAudit?.();
    } catch (err) {
      onErrorMessage(err instanceof Error ? err.message : 'Unable to update release policy.');
    } finally {
      setActionId(null);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAnn(true);
    onErrorMessage('');
    onSuccessMessage('');
    try {
      const res = await authFetch('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: annTitle.trim(),
          message: annMessage.trim(),
          type: annType,
          priority: annPriority,
          ctaLabel: annCtaLabel.trim(),
          ctaUrl: annCtaUrl.trim(),
          expiresAt: annExpiresAt.trim(),
          active: true,
          showOnHome: annShowHome,
          showInApp: annShowApp,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to publish announcement.');
      onSuccessMessage(`Announcement "${annTitle.trim()}" published to website & Android sync feed.`);
      setAnnTitle('');
      setAnnMessage('');
      setAnnCtaLabel('');
      setAnnCtaUrl('');
      setAnnExpiresAt('');
      await loadData();
      onRefreshAudit?.();
    } catch (err) {
      onErrorMessage(err instanceof Error ? err.message : 'Unable to save announcement.');
    } finally {
      setSavingAnn(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    setActionId(id);
    try {
      const res = await authFetch(`/api/admin/announcements/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to delete announcement.');
      onSuccessMessage('Announcement removed.');
      await loadData();
      onRefreshAudit?.();
    } catch (err) {
      onErrorMessage(err instanceof Error ? err.message : 'Unable to delete announcement.');
    } finally {
      setActionId(null);
    }
  };

  const handleStageCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setStagingCmp(true);
    onErrorMessage('');
    onSuccessMessage('');
    try {
      const res = await authFetch('/api/admin/notifications/campaign', {
        method: 'POST',
        body: JSON.stringify({
          title: cmpTitle.trim(),
          body: cmpBody.trim(),
          category: cmpCategory,
          targetTopic: cmpTopic.trim(),
          deepLink: cmpDeepLink.trim() || 'govcareer://explore',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to stage campaign.');
      onSuccessMessage(data.note || 'Push notification campaign staged.');
      setCmpTitle('');
      setCmpBody('');
      await loadData();
      onRefreshAudit?.();
    } catch (err) {
      onErrorMessage(err instanceof Error ? err.message : 'Unable to stage campaign.');
    } finally {
      setStagingCmp(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Unified Version Matrix */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-4">
          <p className="text-[11px] font-semibold text-[#77718B]">Website Version</p>
          <p className="mt-1 font-display text-xl font-bold text-[#211B35] font-mono-num">
            v{manifest?.websiteVersion || '2.4.0'}
          </p>
          <p className="text-[11px] text-[#77718B] mt-0.5">React + Express single backend</p>
        </div>
        <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-4">
          <p className="text-[11px] font-semibold text-[#77718B]">Content Sync Version</p>
          <p className="mt-1 font-display text-xl font-bold text-[#7050D8] font-mono-num">
            {manifest?.contentVersion || '—'}
          </p>
          <p className="text-[11px] text-[#77718B] mt-0.5 font-mono-num">
            {manifest ? `${manifest.activeJobsCount} active · ${manifest.sourcesCount} sources` : 'Checking…'}
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-[#7050D8]/12 p-4">
          <p className="text-[11px] font-semibold text-[#77718B]">Latest Android APK</p>
          <p className="mt-1 font-display text-xl font-bold text-[#211B35] font-mono-num">
            {manifest?.latestAndroidRelease
              ? `v${manifest.latestAndroidRelease.versionName} (${manifest.latestAndroidRelease.versionCode})`
              : 'Not published'}
          </p>
          <p className="text-[11px] text-[#77718B] mt-0.5">
            {manifest?.latestAndroidRelease ? 'Live at /api/app/download/latest' : 'Upload signed build below'}
          </p>
        </div>
      </div>

      {/* MODE 1: ANDROID APK RELEASES */}
      {mode === 'releases' && (
        <div className="space-y-6">
          <form
            onSubmit={handleUploadApk}
            className="rounded-3xl bg-white border border-[#7050D8]/12 p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-[#7050D8]" />
                <h2 className="font-display text-lg font-bold text-[#211B35]">
                  Upload Signed Android APK Release
                </h2>
              </div>
              <button
                type="button"
                onClick={() => void loadData()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7050D8] hover:underline cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
            <p className="text-xs text-[#77718B] leading-relaxed">
              Server validates ZIP/APK archive magic bytes, computes the authoritative SHA-256 checksum, confines storage outside public web root, and requires explicit Approve → Publish steps. Only authorised Super Administrators can upload or publish builds.
            </p>

            {storageInfo && (
              <div
                className={`rounded-xl border p-3 text-xs leading-relaxed ${
                  storageInfo.durable
                    ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                    : 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    Storage Backend: {storageInfo.locationLabel}
                    {storageInfo.durable ? ' · Durable across restarts' : ' · Ephemeral warning'}
                  </p>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      disabled={actionId === 'reconcile'}
                      onClick={() => void handleCheckStorageConsistency()}
                      className="text-[11px] font-semibold underline cursor-pointer disabled:opacity-50"
                    >
                      {actionId === 'reconcile' ? 'Checking…' : 'Check Storage Consistency'}
                    </button>
                  )}
                </div>
                {storageInfo.warning && <p className="mt-1">{storageInfo.warning}</p>}
              </div>
            )}

            {isSuperAdmin && latestPublished && (
              <div className="rounded-2xl bg-[#F3EEFF]/60 border border-[#D9C8FF] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#7050D8]">Latest Published Release (Live Update Target)</p>
                  <p className="font-display text-base font-bold text-[#211B35] font-mono-num">
                    v{latestPublished.versionName} (code {latestPublished.versionCode}) · {formatBytes(latestPublished.fileSizeBytes)}
                  </p>
                  <p className="text-[11px] text-[#77718B]">
                    {latestPublished.packageName} · Min supported code {latestPublished.minSupportedVersionCode} ·{' '}
                    {latestPublished.isMandatory ? 'Mandatory' : 'Optional'} · SHA-256 {latestPublished.sha256.slice(0, 14)}…
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                    latestPublished.binaryPresent === false
                      ? 'bg-[#FEF2F2] text-[#B91C1C]'
                      : 'bg-[#DCFCE7] text-[#15803D]'
                  }`}
                >
                  {latestPublished.binaryPresent === false ? 'Binary missing' : 'Binary verified'}
                </span>
              </div>
            )}

            {isSuperAdmin && (duplicateVersionCodes.length > 0 || pendingRecoveryCount > 0 || reconcileResult) && (
              <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-xs text-[#991B1B] space-y-1">
                {duplicateVersionCodes.length > 0 && (
                  <p className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Legacy duplicate version code detected:{' '}
                    {duplicateVersionCodes.map((d) => `${d.key} (${d.count} records)`).join(', ')}. New duplicate uploads are now blocked.
                  </p>
                )}
                {pendingRecoveryCount > 0 && (
                  <p className="font-semibold">
                    {pendingRecoveryCount} uploaded APK artifact(s) preserved after a database write failure awaiting reconciliation.
                  </p>
                )}
                {reconcileResult && (
                  <p>
                    Consistency check: {reconcileResult.missingBinaries.length} missing binary(s),{' '}
                    {reconcileResult.orphanedBinaries.length} orphaned stored APK(s),{' '}
                    {reconcileResult.duplicateVersionCodes.length} duplicate version group(s).
                  </p>
                )}
              </div>
            )}

            {!isSuperAdmin ? (
              <div className="rounded-xl bg-[#FEF3C7] border border-[#FDE68A] p-3 text-xs font-semibold text-[#92400E]">
                Super Administrator access is required to upload, approve, or publish APK binaries.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input
                    required
                    value={versionName}
                    onChange={(e) => setVersionName(e.target.value)}
                    placeholder="Version Name (e.g. 1.0.0)"
                    className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
                  />
                  <input
                    required
                    type="number"
                    min={1}
                    value={versionCode}
                    onChange={(e) => setVersionCode(e.target.value)}
                    placeholder="Version Code (e.g. 1)"
                    className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
                  />
                  <input
                    required
                    type="number"
                    min={1}
                    value={minSupportedCode}
                    onChange={(e) => setMinSupportedCode(e.target.value)}
                    placeholder="Min Supported Code"
                    className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
                  />
                  <input
                    value={supportedAndroid}
                    onChange={(e) => setSupportedAndroid(e.target.value)}
                    placeholder="Android 8.0+ (API 26+)"
                    className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".apk,application/vnd.android.package-archive"
                    onChange={(e) => setApkFile(e.target.files?.[0] || null)}
                    className="h-10 px-3 py-2 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={minSdkVersion}
                    onChange={(e) => setMinSdkVersion(e.target.value)}
                    placeholder="Min Android API (e.g. 26)"
                    className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
                  />
                  <select
                    value={initialStatus}
                    onChange={(e) => setInitialStatus(e.target.value as 'pending_approval' | 'draft')}
                    aria-label="Initial release status"
                    className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
                  >
                    <option value="pending_approval">Stage as Pending Approval</option>
                    <option value="draft">Save as Draft</option>
                  </select>
                </div>
                <input
                  value={signingCertSha256}
                  onChange={(e) => setSigningCertSha256(e.target.value)}
                  placeholder="Optional Signing Certificate SHA-256 fingerprint (from keytool/apksigner — NOT the APK file hash)"
                  className="w-full h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs font-mono-num"
                />
                <textarea
                  rows={3}
                  required
                  value={releaseNotes}
                  onChange={(e) => setReleaseNotes(e.target.value)}
                  placeholder="Release notes shown on the public /app download page and inside the Android update prompt…"
                  className="w-full p-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#211B35] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isMandatory}
                      onChange={(e) => setIsMandatory(e.target.checked)}
                      className="rounded border-[#D9C8FF] text-[#7050D8]"
                    />
                    Mandatory update (block older builds below min supported code)
                  </label>
                  <button
                    type="submit"
                    disabled={uploading || !apkFile}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    {uploading ? 'Uploading & Hashing…' : 'Upload & Stage APK'}
                  </button>
                </div>
              </>
            )}
          </form>

          <input
            ref={restoreInputRef}
            type="file"
            accept=".apk,application/vnd.android.package-archive"
            className="hidden"
            onChange={(e) => void handleRestoreBinarySelected(e.target.files?.[0] || null)}
          />

          <div className="rounded-3xl bg-white border border-[#7050D8]/12 overflow-hidden">
            <div className="px-6 py-4 border-b border-[#7050D8]/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-[#211B35]">Release History</h3>
                <span className="text-xs text-[#77718B] font-mono-num">
                  Showing {releases.length} of {releaseTotalFiltered} ({statusCounts.all || 0} total)
                </span>
              </div>
              {isSuperAdmin && (
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {[
                    ['all', 'All'],
                    ['published', 'Published'],
                    ['pending_approval', 'Pending'],
                    ['draft', 'Draft'],
                    ['approved', 'Approved'],
                    ['rejected', 'Rejected'],
                    ['withdrawn', 'Withdrawn'],
                    ['archived', 'Archived'],
                  ].map(([val, label]) => {
                    const count = statusCounts[val] || 0;
                    const active = releaseStatusFilter === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          setReleaseStatusFilter(val);
                          setReleasePage(1);
                        }}
                        className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#7050D8] text-white'
                            : 'bg-[#FAF9FD] text-[#77718B] hover:bg-[#F3EEFF] hover:text-[#7050D8]'
                        }`}
                      >
                        {label} ({count})
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF9FD] text-[#77718B] font-semibold">
                  <tr>
                    <th className="py-3 px-4">Version</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Update Policy</th>
                    <th className="py-3 px-4">Size</th>
                    <th className="py-3 px-4">SHA-256</th>
                    <th className="py-3 px-4">Downloads</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#7050D8]/10">
                  {releases.map((rel) => {
                    const draft = policyDrafts[rel.id] || {
                      minSupportedVersionCode: String(rel.minSupportedVersionCode ?? 1),
                      isMandatory: Boolean(rel.isMandatory),
                    };
                    const policyDirty =
                      Number(draft.minSupportedVersionCode) !== rel.minSupportedVersionCode ||
                      draft.isMandatory !== Boolean(rel.isMandatory);

                    return (
                      <tr key={rel.id}>
                        <td className="py-3 px-4">
                          <p className="font-bold text-[#211B35] font-mono-num">
                            v{rel.versionName} ({rel.versionCode})
                          </p>
                          <p className="text-[11px] text-[#77718B]">
                            Min code {rel.minSupportedVersionCode} {rel.isMandatory ? '· Mandatory' : '· Optional'}
                          </p>
                          <p className="text-[10px] text-[#77718B] font-mono-num">{rel.id}</p>
                          {rel.hasDuplicateVersionCode && (
                            <p className="text-[10px] font-semibold text-[#B45309]">Legacy duplicate versionCode</p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-semibold capitalize ${
                              rel.status === 'published'
                                ? 'bg-[#DCFCE7] text-[#15803D]'
                                : rel.status === 'approved'
                                ? 'bg-[#F3EEFF] text-[#7050D8]'
                                : rel.status === 'draft'
                                ? 'bg-[#E0F2FE] text-[#0369A1]'
                                : rel.status === 'withdrawn' || rel.status === 'rolled_back' || rel.status === 'rejected'
                                ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                : rel.status === 'pending_approval'
                                ? 'bg-[#FEF3C7] text-[#92400E]'
                                : 'bg-[#FAF9FD] text-[#77718B]'
                            }`}
                          >
                            {rel.status.replace('_', ' ')}
                          </span>
                          {rel.binaryPresent === false ? (
                            <p className="text-[10px] font-semibold text-[#B91C1C] mt-1">
                              Binary missing — restore required
                            </p>
                          ) : (
                            <p className="text-[10px] text-[#77718B] mt-1">
                              {rel.storageBackend === 's3'
                                ? 'Stored in S3/R2'
                                : rel.storageBackend === 'gcs'
                                ? 'Stored in GCS'
                                : 'Stored on server disk'}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {isSuperAdmin ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="inline-flex items-center gap-1 text-[11px] text-[#77718B]">
                                <span>Min</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={rel.versionCode}
                                  aria-label={`Minimum supported version code for ${rel.versionName}`}
                                  value={draft.minSupportedVersionCode}
                                  onChange={(e) =>
                                    setPolicyDrafts((prev) => ({
                                      ...prev,
                                      [rel.id]: { ...draft, minSupportedVersionCode: e.target.value },
                                    }))
                                  }
                                  className="w-14 h-7 px-1.5 rounded-lg bg-[#FAF9FD] border border-[#7050D8]/15 text-[11px] font-mono-num text-[#211B35]"
                                />
                              </label>
                              <label className="inline-flex items-center gap-1 text-[11px] text-[#211B35] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={draft.isMandatory}
                                  onChange={(e) =>
                                    setPolicyDrafts((prev) => ({
                                      ...prev,
                                      [rel.id]: { ...draft, isMandatory: e.target.checked },
                                    }))
                                  }
                                  className="rounded border-[#D9C8FF] text-[#7050D8]"
                                />
                                Mandatory
                              </label>
                              <button
                                type="button"
                                disabled={!policyDirty || actionId === `${rel.id}:policy`}
                                onClick={() => void handleSavePolicy(rel)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F3EEFF] text-[#7050D8] font-semibold cursor-pointer disabled:opacity-40"
                              >
                                {actionId === `${rel.id}:policy` ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Save className="w-3 h-3" />
                                )}
                                Save
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#77718B]">
                              Min {rel.minSupportedVersionCode} · {rel.isMandatory ? 'Mandatory' : 'Optional'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-[#77718B]">{formatBytes(rel.fileSizeBytes)}</td>
                        <td className="py-3 px-4 font-mono-num text-[10px] text-[#77718B]">
                          {rel.sha256.slice(0, 14)}…
                        </td>
                        <td className="py-3 px-4 font-mono-num text-[#211B35]">{rel.downloadCount || 0}</td>
                        <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                          {isSuperAdmin && rel.binaryPresent === false && (
                            <button
                              type="button"
                              disabled={actionId === `${rel.id}:restore`}
                              onClick={() => {
                                setRestoreTargetId(rel.id);
                                restoreInputRef.current?.click();
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEF3C7] text-[#92400E] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              Restore APK
                            </button>
                          )}
                          {isSuperAdmin && rel.status === 'draft' && (
                            <button
                              type="button"
                              disabled={actionId === `${rel.id}:submit`}
                              onClick={() => void handleReleaseAction(rel.id, 'submit')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E0F2FE] text-[#0369A1] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Submit
                            </button>
                          )}
                          {isSuperAdmin && (rel.status === 'draft' || rel.status === 'pending_approval' || rel.status === 'rejected') && (
                            <button
                              type="button"
                              disabled={actionId === `${rel.id}:approve`}
                              onClick={() => void handleReleaseAction(rel.id, 'approve')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F3EEFF] text-[#7050D8] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Approve
                            </button>
                          )}
                          {isSuperAdmin && (rel.status === 'draft' || rel.status === 'pending_approval' || rel.status === 'approved') && (
                            <button
                              type="button"
                              disabled={actionId === `${rel.id}:reject`}
                              onClick={() => void handleReleaseAction(rel.id, 'reject')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEF2F2] text-[#B91C1C] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          )}
                          {isSuperAdmin && (rel.status === 'approved' || rel.status === 'withdrawn' || rel.status === 'rolled_back') && (
                            <button
                              type="button"
                              disabled={actionId === `${rel.id}:publish`}
                              onClick={() => void handleReleaseAction(rel.id, 'publish')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg cta-violet text-white font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Publish
                            </button>
                          )}
                          {isSuperAdmin && rel.status === 'published' && (
                            <button
                              type="button"
                              disabled={actionId === `${rel.id}:withdraw`}
                              onClick={() => void handleReleaseAction(rel.id, 'withdraw')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEF2F2] text-[#B91C1C] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Withdraw
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {releases.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[#77718B]">
                        {!isSuperAdmin
                          ? 'Only authorised Super Administrators can view full release history and manage APK builds.'
                          : releaseStatusFilter !== 'all'
                          ? `No releases with status "${releaseStatusFilter.replace('_', ' ')}".`
                          : <>No Android APK releases uploaded yet. Compile a signed release from <span className="font-mono-num">/android</span> in Android Studio, then upload it above.</>}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {releaseTotalPages > 1 && (
              <div className="px-6 py-3 border-t border-[#7050D8]/10 flex items-center justify-between text-xs">
                <button
                  type="button"
                  disabled={releasePage <= 1}
                  onClick={() => setReleasePage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded-lg bg-[#FAF9FD] text-[#7050D8] font-semibold cursor-pointer disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-[#77718B] font-mono-num">
                  Page {releasePage} of {releaseTotalPages}
                </span>
                <button
                  type="button"
                  disabled={releasePage >= releaseTotalPages}
                  onClick={() => setReleasePage((p) => Math.min(releaseTotalPages, p + 1))}
                  className="px-3 py-1 rounded-lg bg-[#FAF9FD] text-[#7050D8] font-semibold cursor-pointer disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 2: WEBSITE & IN-APP ANNOUNCEMENTS */}
      {mode === 'announcements' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateAnnouncement}
            className="rounded-3xl bg-white border border-[#7050D8]/12 p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-[#7050D8]" />
              <h2 className="font-display text-lg font-bold text-[#211B35]">
                Publish Announcement Banner
              </h2>
            </div>
            <p className="text-xs text-[#77718B]">
              Banners published here appear dynamically on the GovCareer website header and inside the native Android app feed (`/api/content/announcements`).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Short Headline"
                className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs sm:col-span-2"
              />
              <select
                value={annType}
                onChange={(e) => setAnnType(e.target.value as WebsiteAnnouncement['type'])}
                className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
              >
                <option value="info">General Info</option>
                <option value="alert">Important Alert</option>
                <option value="exam">Exam Update</option>
                <option value="result">Result Notice</option>
                <option value="deadline">Deadline Reminder</option>
                <option value="app_update">App Release</option>
              </select>
              <select
                value={annPriority}
                onChange={(e) => setAnnPriority(e.target.value as WebsiteAnnouncement['priority'])}
                className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
              >
                <option value="normal">Normal Priority</option>
                <option value="high">High Priority (Dark Banner)</option>
              </select>
            </div>
            <input
              required
              value={annMessage}
              onChange={(e) => setAnnMessage(e.target.value)}
              placeholder="Announcement body text (concise, factual, verifiable)"
              className="w-full h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                value={annCtaLabel}
                onChange={(e) => setAnnCtaLabel(e.target.value)}
                placeholder="Optional Button Label (e.g. Download App)"
                className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
              />
              <input
                value={annCtaUrl}
                onChange={(e) => setAnnCtaUrl(e.target.value)}
                placeholder="Optional Path or https:// URL (e.g. /app)"
                className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
              />
              <input
                type="date"
                value={annExpiresAt}
                onChange={(e) => setAnnExpiresAt(e.target.value)}
                aria-label="Optional expiry date"
                className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4 text-xs text-[#211B35]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={annShowHome} onChange={(e) => setAnnShowHome(e.target.checked)} />
                  Show on Website
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={annShowApp} onChange={(e) => setAnnShowApp(e.target.checked)} />
                  Show in Android App
                </label>
              </div>
              <button
                type="submit"
                disabled={savingAnn}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingAnn && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Publish Announcement
              </button>
            </div>
          </form>

          <div className="rounded-3xl bg-white border border-[#7050D8]/12 divide-y divide-[#7050D8]/10">
            {announcements.map((a) => (
              <div key={a.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-[#211B35]">{a.title}</p>
                  <p className="text-[#77718B] mt-0.5">{a.message}</p>
                  <p className="text-[11px] text-[#7050D8] mt-1">
                    {a.type} · {a.priority} · {a.showOnHome ? 'Web' : ''}{a.showOnHome && a.showInApp ? ' + ' : ''}{a.showInApp ? 'Android' : ''}
                    {a.expiresAt ? ` · expires ${a.expiresAt}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={actionId === a.id}
                  onClick={() => void handleDeleteAnnouncement(a.id)}
                  className="p-2 rounded-lg text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer disabled:opacity-50"
                  aria-label={`Delete ${a.title}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            {announcements.length === 0 && (
              <p className="p-8 text-center text-xs text-[#77718B]">No active website or in-app announcements published.</p>
            )}
          </div>
        </div>
      )}

      {/* MODE 3: PUSH NOTIFICATION CAMPAIGNS */}
      {mode === 'notifications' && (
        <div className="space-y-6">
          <div className="rounded-2xl bg-[#F3EEFF]/60 border border-[#D9C8FF] p-4 flex items-start gap-3 text-xs">
            <BellRing className="w-4 h-4 text-[#7050D8] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-[#211B35]">
                FCM HTTP v1 Delivery Status:{' '}
                <span className={fcmConfigured ? 'text-[#15803D]' : 'text-[#B45309]'}>
                  {fcmConfigured ? 'HTTP v1 enabled & configured on server' : 'Audit queue staging mode (FCM HTTP v1 credentials not enabled)'}
                </span>
              </p>
              <p className="text-[#77718B] leading-relaxed">
                Android devices register tokens securely at <span className="font-mono-num">/api/notifications/register-device</span>. To enable live FCM HTTP v1 push dispatch on Render, configure <span className="font-mono-num">FIREBASE_PROJECT_ID</span>, <span className="font-mono-num">FIREBASE_CLIENT_EMAIL</span>, <span className="font-mono-num">FIREBASE_PRIVATE_KEY</span>, and <span className="font-mono-num">FCM_ENABLED=true</span> (never committed to Git).
              </p>
            </div>
          </div>

          <form
            onSubmit={handleStageCampaign}
            className="rounded-3xl bg-white border border-[#7050D8]/12 p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-[#211B35]">
              Stage Notification Campaign
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                required
                value={cmpTitle}
                onChange={(e) => setCmpTitle(e.target.value)}
                placeholder="Push Title"
                className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs sm:col-span-2"
              />
              <select
                value={cmpCategory}
                onChange={(e) => setCmpCategory(e.target.value)}
                className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
              >
                <option value="recruitment">New Verified Jobs</option>
                <option value="army_agniveer">Indian Army &amp; Agniveer</option>
                <option value="banking_railways">Banking &amp; Railways</option>
                <option value="deadline">Closing-Date Reminders</option>
                <option value="admit_card">Admit Cards</option>
                <option value="exam">Exam Announcements</option>
                <option value="answer_key">Answer Keys</option>
                <option value="result">Results</option>
                <option value="announcement">Important Announcements</option>
                <option value="app_update">App Update</option>
              </select>
              <input
                required
                value={cmpTopic}
                onChange={(e) => setCmpTopic(e.target.value)}
                placeholder="Topic (e.g. all_jobs, railways)"
                className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs font-mono-num"
              />
            </div>
            <input
              required
              value={cmpBody}
              onChange={(e) => setCmpBody(e.target.value)}
              placeholder="Notification body message"
              className="w-full h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                value={cmpDeepLink}
                onChange={(e) => setCmpDeepLink(e.target.value)}
                placeholder="Deep link (e.g. govcareer://explore)"
                className="h-10 px-3 rounded-xl bg-[#FAF9FD] border border-[#7050D8]/15 text-xs font-mono-num flex-1 min-w-[220px]"
              />
              <button
                type="submit"
                disabled={stagingCmp}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl cta-violet text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {stagingCmp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Stage Campaign
              </button>
            </div>
          </form>

          <div className="rounded-3xl bg-white border border-[#7050D8]/12 divide-y divide-[#7050D8]/10">
            {campaigns.map((c) => (
              <div key={c.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-[#211B35]">{c.title}</p>
                  <p className="text-[#77718B] mt-0.5">{c.body}</p>
                  <p className="text-[11px] text-[#7050D8] font-mono-num mt-1">
                    topic: {c.targetTopic} · link: {c.deepLink}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-[#F3EEFF] text-[#7050D8] font-semibold capitalize shrink-0">
                  {c.status}
                </span>
              </div>
            ))}
            {campaigns.length === 0 && (
              <p className="p-8 text-center text-xs text-[#77718B]">No notification campaigns staged yet.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
