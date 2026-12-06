import React, { useEffect, useRef, useState } from 'react';
import { Check, SlidersHorizontal } from 'lucide-react';
import type { ExportPlatform } from '../types/studio';

interface CookieConsentBannerProps {
  onApplyPreferredPlatform?: (platform: ExportPlatform) => void;
}

const LOCAL_COOKIE_KEY = 'clipstudio_cookie_consent_v1';

function readBrowserCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

export const CookieConsentBanner: React.FC<CookieConsentBannerProps> = ({
  onApplyPreferredPlatform,
}) => {
  const [visible, setVisible] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(true);
  const [defaultFrame, setDefaultFrame] = useState<'9:16' | '16:9' | '1:1'>('9:16');
  const [saving, setSaving] = useState(false);
  const onApplyRef = useRef(onApplyPreferredPlatform);
  onApplyRef.current = onApplyPreferredPlatform;

  useEffect(() => {
    const existingCookie = readBrowserCookie('cs_consent');
    let existingLocal: string | null = null;
    try {
      existingLocal = window.localStorage.getItem(LOCAL_COOKIE_KEY);
    } catch {
      existingLocal = null;
    }

    // Apply saved functional frame preference from cs_prefs cookie if present
    const rawPrefs = readBrowserCookie('cs_prefs');
    if (rawPrefs && onApplyRef.current) {
      try {
        const parsed = JSON.parse(rawPrefs) as { defaultFrame?: string };
        if (parsed.defaultFrame === '16:9') {
          onApplyRef.current('youtube-landscape');
        } else if (parsed.defaultFrame === '1:1') {
          onApplyRef.current('instagram-square');
        } else if (parsed.defaultFrame === '9:16') {
          onApplyRef.current('tiktok');
        }
      } catch {
        // Ignore malformed cookie
      }
    }

    if (existingCookie || existingLocal) {
      setVisible(false);
      return;
    }

    // Check server cookie status as fallback
    void fetch('/api/cookies/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { consent?: string | null; prefs?: { defaultFrame?: string } } | null) => {
        if (data?.consent) {
          setVisible(false);
          if (data.prefs?.defaultFrame && onApplyRef.current) {
            if (data.prefs.defaultFrame === '16:9') {
              onApplyRef.current('youtube-landscape');
            } else if (data.prefs.defaultFrame === '1:1') {
              onApplyRef.current('instagram-square');
            }
          }
        } else {
          setVisible(true);
        }
      })
      .catch(() => {
        setVisible(true);
      });
  }, []);

  const handleSaveConsent = async (mode: 'all' | 'essential' | 'custom') => {
    setSaving(true);
    const prefs = {
      defaultFrame,
      analytics: mode === 'all' ? true : mode === 'essential' ? false : analyticsEnabled,
      savedAt: Date.now(),
    };
    try {
      window.localStorage.setItem(LOCAL_COOKIE_KEY, mode);
    } catch {
      // Ignore storage restrictions
    }
    try {
      await fetch('/api/cookies/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ consent: mode, prefs }),
      });
    } catch {
      // Fallback client cookie
      if (typeof document !== 'undefined') {
        document.cookie = `cs_consent=${mode}; Path=/; Max-Age=31536000; SameSite=Lax`;
      }
    }
    if (onApplyPreferredPlatform) {
      if (defaultFrame === '16:9') onApplyPreferredPlatform('youtube-landscape');
      else if (defaultFrame === '1:1') onApplyPreferredPlatform('instagram-square');
      else onApplyPreferredPlatform('tiktok');
    }
    setSaving(false);
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      data-testid="cookie-consent-banner"
      role="region"
      aria-label="Cookie preferences"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 z-[110] sm:max-w-[420px] border border-black/[0.1] bg-white/95 p-5 text-[#1D1D1F] shadow-[0_20px_50px_rgba(0,0,0,0.14)] backdrop-blur-xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono-tabular text-[10px] font-bold uppercase tracking-[0.16em] text-[#0071E3]">
            Cookies &amp; Studio Memory
          </p>
          <h3 className="mt-1 font-ui text-[14.5px] font-bold tracking-tight text-[#1D1D1F]">
            Functional session &amp; workspace cookies
          </h3>
        </div>
        <button
          type="button"
          data-testid="cookie-customize-toggle"
          onClick={() => setCustomizing((v) => !v)}
          className="inline-flex h-7 items-center gap-1 border border-black/[0.1] px-2 text-[11px] font-semibold text-[#6E6E73] transition-colors hover:border-[#1D1D1F] hover:text-[#1D1D1F] cursor-pointer"
        >
          <SlidersHorizontal className="h-3 w-3" />
          <span>{customizing ? 'Hide' : 'Customize'}</span>
        </button>
      </div>

      <p className="mt-2 text-[12px] leading-relaxed text-[#6E6E73]">
        We use cookies to keep your ClipStudio account session secure, remember your preferred export
        frame format, and measure real-time studio performance.
      </p>

      {customizing && (
        <div className="mt-3.5 space-y-3 border-t border-black/[0.07] pt-3 text-[11.5px]">
          <div className="flex items-center justify-between">
            <span className="font-medium text-[#1D1D1F]">Default Studio Aspect Ratio</span>
            <div className="inline-flex border border-black/[0.12] bg-[#F5F5F7] p-0.5 font-mono-tabular text-[11px]">
              {(['9:16', '1:1', '16:9'] as const).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setDefaultFrame(ratio)}
                  className={`px-2 py-0.5 font-semibold transition-colors cursor-pointer ${
                    defaultFrame === ratio
                      ? 'bg-[#1D1D1F] text-white'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-[#6E6E73]">Session telemetry &amp; time-on-site analytics</span>
            <input
              type="checkbox"
              checked={analyticsEnabled}
              onChange={(e) => setAnalyticsEnabled(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#0071E3]"
            />
          </label>
        </div>
      )}

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          data-testid="cookie-accept-all-btn"
          disabled={saving}
          onClick={() => void handleSaveConsent(customizing ? 'custom' : 'all')}
          className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 bg-[#1D1D1F] px-4 text-[12px] font-semibold text-white transition-colors hover:bg-[#0071E3] cursor-pointer"
        >
          <Check className="h-3.5 w-3.5" />
          <span>{customizing ? 'Save Preferences' : 'Accept Cookies'}</span>
        </button>
        <button
          type="button"
          data-testid="cookie-essential-btn"
          disabled={saving}
          onClick={() => void handleSaveConsent('essential')}
          className="h-9 border border-black/[0.12] bg-white px-3.5 text-[12px] font-semibold text-[#6E6E73] transition-colors hover:border-[#1D1D1F] hover:text-[#1D1D1F] cursor-pointer"
        >
          Essential only
        </button>
      </div>
    </div>
  );
};
