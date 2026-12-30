import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { PWAInstallButton } from '../components/PWAUI';
import type { AppView } from '../types/govcareer';

interface AppVersionResponse {
  available: boolean;
  websiteVersion: string;
  message?: string;
  release?: {
    id: string;
    packageName: string;
    versionName: string;
    versionCode: number;
    minSupportedVersionCode: number;
    isMandatory: boolean;
    supportedAndroid: string;
    releaseNotes: string;
    sha256: string;
    fileSizeBytes: number;
    fileName: string;
    signingVerified: boolean;
    signingCertSha256: string;
    downloadCount: number;
    publishedAt: string | null;
    downloadUrl: string;
  };
}

interface AppDownloadPageProps {
  onNavigate?: (view: AppView) => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export const AppDownloadPage: React.FC<AppDownloadPageProps> = () => {
  const [data, setData] = useState<AppVersionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedSha, setCopiedSha] = useState(false);

  const loadVersion = async (forceRefresh = false) => {
    setLoading(true);
    setError('');
    try {
      const url = forceRefresh ? '/api/app/version?refresh=1' : '/api/app/version';
      const res = await fetch(url, { cache: 'no-store' });
      const json = (await res.json()) as AppVersionResponse;
      if (!res.ok) throw new Error('Unable to check latest Android release.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check latest Android release.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadVersion();
  }, []);

  const handleCopySha = async () => {
    const sha = data?.release?.sha256;
    if (!sha) return;
    try {
      await navigator.clipboard.writeText(sha);
      setCopiedSha(true);
      setTimeout(() => setCopiedSha(false), 2000);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  };

  const release = data?.release;

  return (
    <div className="w-full bg-[#FAF9FD]">
      {/* Hero Banner */}
      <section className="lavender-atmosphere border-b border-[#7050D8]/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#7050D8]">
                <Smartphone className="w-4 h-4" />
                GovCareer Official Android App (Native Kotlin & Jetpack Compose)
              </div>
              <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold text-[#211B35] tracking-tight leading-[1.1]">
                Carry Every Verified Notification in Your Pocket
              </h1>
              <p className="text-sm sm:text-base text-[#77718B] max-w-2xl leading-relaxed">
                Install the native GovCareer Android application directly from our verified release channel. It shares the exact same backend, Firebase account, saved jobs, application tracker, and eligibility engine as this website.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {loading ? (
                  <div className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white border border-[#D9C8FF] text-sm font-semibold text-[#77718B]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#7050D8]" />
                    Checking release channel…
                  </div>
                ) : data?.available && release ? (
                  <a
                    href={release.downloadUrl}
                    download={`GovCareer-v${release.versionName.replace(/[^0-9A-Za-z._-]/g, '') || release.versionCode}.apk`}
                    rel="noopener"
                    className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl cta-violet text-white text-sm font-semibold shadow-lg shadow-[#7050D8]/25 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Download APK v{release.versionName} ({formatBytes(release.fileSizeBytes)})
                  </a>
                ) : (
                  <div className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white border border-[#D9C8FF] text-xs font-semibold text-[#211B35]">
                    <Info className="w-4 h-4 text-[#7050D8]" />
                    Signed APK awaiting administrator upload
                  </div>
                )}

                <PWAInstallButton compact />

                <button
                  type="button"
                  onClick={() => void loadVersion(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/90 hover:bg-white border border-[#D9C8FF] text-xs font-semibold text-[#211B35] cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh Status
                </button>
              </div>
            </div>

            {/* Release Card */}
            <div className="lg:col-span-5">
              <div className="glass-panel rounded-3xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[#7050D8]/12 pb-3">
                  <div>
                    <p className="text-xs font-semibold text-[#7050D8]">Official Release Channel</p>
                    <h2 className="text-base font-bold text-[#211B35] mt-0.5">
                      {data?.available && release
                        ? `GovCareer v${release.versionName}`
                        : release
                        ? `GovCareer v${release.versionName} (Binary Missing)`
                        : 'No APK Published Yet'}
                    </h2>
                  </div>
                  <ShieldCheck className="w-5 h-5 text-[#7050D8] shrink-0" />
                </div>

                {error && (
                  <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-xs text-[#B91C1C]">
                    {error}
                  </div>
                )}

                {data?.available && release ? (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-white border border-[#7050D8]/10 p-3">
                        <p className="text-[#77718B]">Version Code</p>
                        <p className="font-mono-num font-bold text-[#211B35] mt-0.5">{release.versionCode}</p>
                      </div>
                      <div className="rounded-xl bg-white border border-[#7050D8]/10 p-3">
                        <p className="text-[#77718B]">APK Size</p>
                        <p className="font-mono-num font-bold text-[#211B35] mt-0.5">{formatBytes(release.fileSizeBytes)}</p>
                      </div>
                      <div className="rounded-xl bg-white border border-[#7050D8]/10 p-3">
                        <p className="text-[#77718B]">Android Requirement</p>
                        <p className="font-semibold text-[#211B35] mt-0.5">{release.supportedAndroid}</p>
                      </div>
                      <div className="rounded-xl bg-white border border-[#7050D8]/10 p-3">
                        <p className="text-[#77718B]">Release Date</p>
                        <p className="font-mono-num font-semibold text-[#211B35] mt-0.5">
                          {release.publishedAt ? release.publishedAt.slice(0, 10) : '—'}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#F3EEFF]/60 border border-[#D9C8FF] p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#211B35]">SHA-256 Checksum</span>
                        <button
                          type="button"
                          onClick={() => void handleCopySha()}
                          className="inline-flex items-center gap-1 text-[#7050D8] font-semibold hover:underline cursor-pointer"
                        >
                          {copiedSha ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedSha ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <p className="font-mono-num text-[10px] text-[#77718B] break-all">{release.sha256}</p>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[#77718B] pt-1">
                      <span>Package: <span className="font-mono-num text-[#211B35]">{release.packageName}</span></span>
                      <span className="font-mono-num">{release.downloadCount.toLocaleString('en-IN')} downloads</span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 text-xs text-[#77718B] leading-relaxed">
                    <p>
                      {data?.message ||
                        'We never publish empty, unsigned, or placeholder APK binaries. Once the signed native Android build is compiled from the /android project and published in Admin Console → App Releases, the verified download link and SHA-256 checksum appear here automatically.'}
                    </p>
                    <p className="text-[#211B35] font-medium">
                      Website Version: <span className="font-mono-num">{data?.websiteVersion || '2.4.0'}</span>
                    </p>
                    <p>
                      Until the APK is published, install GovCareer as a Progressive Web App (PWA) using the button to the left for offline access and an app-like experience on Android.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Release Notes & Installation Guide */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
        <div className="elevated-card rounded-3xl p-6 sm:p-8 space-y-4">
            <h2 className="font-display text-xl font-bold text-[#211B35]">
              How to Install Safely on Android
            </h2>
            <p className="text-xs text-[#77718B] leading-relaxed">
              Because GovCareer is distributed directly from our official website rather than a third-party mirror, Android displays a standard security confirmation when sideloading an APK.
            </p>
            <ol className="space-y-3 text-xs text-[#211B35]">
              {[
                'Tap Download APK above on your Android device (Android 8.0 or newer).',
                'Verify the file name starts with GovCareer-v and optionally compare the SHA-256 checksum shown on this page.',
                'Open the downloaded APK from your browser Downloads or Files app.',
                'If prompted, allow your browser or Files app to install unknown apps for this single installation, then tap Install.',
                'Sign in with the same Google or Email/Password account you use on this website to sync saved jobs, eligibility profile, and application tracker.',
              ].map((step, idx) => (
                <li key={idx} className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[#F3EEFF] text-[#7050D8] font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className="pt-0.5 leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </div>

        {release?.releaseNotes && (
          <div className="elevated-card rounded-3xl p-6 sm:p-8 space-y-3">
            <div className="flex items-center gap-2 text-[#7050D8]">
              <Sparkles className="w-4 h-4" />
              <span className="text-xs font-semibold">Release Notes — v{release.versionName}</span>
            </div>
            <p className="text-sm text-[#211B35] whitespace-pre-line leading-relaxed">
              {release.releaseNotes}
            </p>
            {release.isMandatory && (
              <p className="text-xs font-semibold text-[#B45309]">
                Mandatory update: Older Android app versions below code {release.minSupportedVersionCode} are prompted to update before continuing.
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
