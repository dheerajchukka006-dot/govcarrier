import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        onClick={install}
        className={`inline-flex items-center gap-2 rounded-xl font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact
            ? 'px-3 py-2 text-xs text-[#7050D8] bg-[#F3EEFF] hover:bg-[#E7DEFF]'
            : 'px-4 py-2.5 text-sm text-[#211B35] bg-white border border-[#D9C8FF] hover:bg-[#F3EEFF]'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-[#7050D8] bg-[#F3EEFF] hover:bg-[#E7DEFF] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          Install on iOS
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#211B35]/40 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm bg-white rounded-3xl p-6 shadow-2xl border border-[#D9C8FF]">
              <div className="flex items-start justify-between gap-4">
                <h3 className="text-lg font-bold text-[#211B35]">Install GovCareer</h3>
                <button
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close instructions"
                  className="p-1.5 rounded-lg text-[#77718B] hover:bg-[#F3EEFF]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2 text-sm text-[#77718B] list-decimal list-inside leading-relaxed">
                <li>Tap the Share button in Safari toolbar.</li>
                <li>Scroll down and choose Add to Home Screen.</li>
                <li>Tap Add to launch GovCareer full-screen.</li>
              </ol>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full py-2.5 rounded-xl cta-violet text-white text-sm font-semibold"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-5 left-4 z-50 inline-flex items-center gap-2 rounded-xl bg-[#211B35] text-white px-4 py-2.5 text-xs font-medium shadow-xl border border-[#7050D8]/40"
    >
      <WifiOff className="w-4 h-4 text-[#B69AFF] shrink-0" />
      <span>Offline mode — showing cached public data where available.</span>
    </div>
  );
};
