import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  Megaphone,
  Smartphone,
  X,
} from 'lucide-react';
import type { AppView, WebsiteAnnouncement } from '../types/govcareer';

interface AnnouncementBannerProps {
  onNavigate?: (view: AppView) => void;
}

const DISMISS_STORAGE_KEY = 'govcareer_dismissed_announcements_v1';

export const AnnouncementBanner: React.FC<AnnouncementBannerProps> = ({ onNavigate }) => {
  const [items, setItems] = useState<WebsiteAnnouncement[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => {
    try {
      const raw = sessionStorage.getItem(DISMISS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return new Set(parsed.map(String));
      }
    } catch {
      // Ignore storage failures
    }
    return new Set();
  });

  useEffect(() => {
    let active = true;
    fetch('/api/content/announcements')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || !Array.isArray(data.items)) return;
        setItems(data.items as WebsiteAnnouncement[]);
      })
      .catch(() => {
        // Silent failure: never render fake notices if endpoint is unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const visible = items.filter((a) => a.active && a.showOnHome && !dismissedIds.has(a.id));
  if (visible.length === 0) return null;

  const banner = visible[0];

  const handleDismiss = (id: string) => {
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      try {
        sessionStorage.setItem(DISMISS_STORAGE_KEY, JSON.stringify(Array.from(next)));
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  };

  const renderIcon = () => {
    switch (banner.type) {
      case 'alert':
        return <AlertTriangle className="w-4 h-4 shrink-0" />;
      case 'deadline':
        return <CalendarClock className="w-4 h-4 shrink-0" />;
      case 'result':
        return <CheckCircle2 className="w-4 h-4 shrink-0" />;
      case 'app_update':
        return <Smartphone className="w-4 h-4 shrink-0" />;
      case 'exam':
        return <Bell className="w-4 h-4 shrink-0" />;
      default:
        return <Megaphone className="w-4 h-4 shrink-0" />;
    }
  };

  const styleClasses =
    banner.type === 'alert' || banner.priority === 'high'
      ? 'bg-[#211B35] text-white border-b border-[#7050D8]/40'
      : 'bg-[#F3EEFF] text-[#211B35] border-b border-[#D9C8FF]';

  const handleCta = () => {
    if (!banner.ctaUrl) return;
    if (banner.ctaUrl === '/app' && onNavigate) {
      onNavigate('app_download');
      return;
    }
    if (banner.ctaUrl.startsWith('/')) {
      window.history.pushState({}, '', banner.ctaUrl);
      window.dispatchEvent(new PopStateEvent('popstate'));
      return;
    }
    if (/^https?:\/\//i.test(banner.ctaUrl)) {
      window.open(banner.ctaUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div className={styleClasses} role="region" aria-label="Platform announcement">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={
              banner.type === 'alert' || banner.priority === 'high'
                ? 'text-[#B69AFF]'
                : 'text-[#7050D8]'
            }
          >
            {renderIcon()}
          </span>
          <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-bold">{banner.title}</span>
            <span
              className={
                banner.type === 'alert' || banner.priority === 'high'
                  ? 'text-white/80'
                  : 'text-[#77718B]'
              }
            >
              {banner.message}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {banner.ctaLabel && banner.ctaUrl && (
            <button
              type="button"
              onClick={handleCta}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                banner.type === 'alert' || banner.priority === 'high'
                  ? 'bg-[#7050D8] hover:bg-[#8565F5] text-white'
                  : 'bg-white hover:bg-[#FAF9FD] text-[#7050D8] border border-[#D9C8FF]'
              }`}
            >
              {banner.ctaLabel}
              <ArrowUpRight className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => handleDismiss(banner.id)}
            aria-label="Dismiss announcement"
            className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
