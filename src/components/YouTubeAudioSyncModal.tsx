import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Unplug,
  Volume2,
  X,
} from 'lucide-react';
import type { YouTubeAuthStatusSummary } from '../utils/youtubeAuth';

interface YouTubeAudioSyncModalProps {
  open: boolean;
  onClose: () => void;
  onConnected: () => boolean | void | Promise<boolean | void>;
  onDisconnected?: () => void | Promise<void>;
  syncError?: string | null;
  syncing?: boolean;
  onRetrySync?: () => void | Promise<void>;
}

export const YouTubeAudioSyncModal: React.FC<YouTubeAudioSyncModalProps> = ({
  open,
  onClose,
  onConnected,
  onDisconnected,
  syncError = null,
  syncing = false,
  onRetrySync,
}) => {
  const [loading, setLoading] = useState(false);
  const [authStatus, setAuthStatus] = useState<YouTubeAuthStatusSummary | null>(null);
  const [deviceCode, setDeviceCode] = useState<{
    userCode: string;
    verificationUrl: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justConnected, setJustConnected] = useState(false);
  const [showCookiePanel, setShowCookiePanel] = useState(false);
  const [cookieInput, setCookieInput] = useState('');
  const [savingCookie, setSavingCookie] = useState(false);
  const [cookieSuccess, setCookieSuccess] = useState(false);
  const openRef = React.useRef(open);
  openRef.current = open;
  const autoCloseTimerRef = React.useRef<number | null>(null);

  const startDeviceFlow = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/youtube/auth/start', { method: 'POST' });
      const data = (await res.json()) as {
        userCode?: string;
        verificationUrl?: string;
        status?: YouTubeAuthStatusSummary;
        error?: string;
      };
      if (!res.ok || !data.userCode) {
        throw new Error(data.error || 'Could not generate a Google link code.');
      }
      setDeviceCode({
        userCode: data.userCode,
        verificationUrl: data.verificationUrl || 'https://www.google.com/device',
      });
      if (data.status) setAuthStatus(data.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start device link.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      if (autoCloseTimerRef.current !== null) {
        window.clearTimeout(autoCloseTimerRef.current);
        autoCloseTimerRef.current = null;
      }
      setJustConnected(false);
      setError(null);
      setCookieSuccess(false);
      setShowCookiePanel(false);
      return;
    }
    if (syncError && /bot|blocked|cookie|403/i.test(syncError)) {
      setShowCookiePanel(true);
    }
    let active = true;
    setLoading(true);
    fetch('/api/youtube/auth/status')
      .then((r) => r.json())
      .then(async (status: YouTubeAuthStatusSummary) => {
        if (!active) return;
        setAuthStatus(status);
        if (status.connected) {
          setLoading(false);
          return;
        }
        if (status.pending && status.pending.status === 'pending') {
          setDeviceCode({
            userCode: status.pending.userCode,
            verificationUrl: status.pending.verificationUrl,
          });
          setLoading(false);
          return;
        }
        await startDeviceFlow();
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, syncError, startDeviceFlow]);

  // Poll backend while waiting for user to authorize on google.com/device
  useEffect(() => {
    if (!open || authStatus?.connected || !deviceCode) return;
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch('/api/youtube/auth/status');
        if (!res.ok || !active) return;
        const next = (await res.json()) as YouTubeAuthStatusSummary;
        if (!active) return;
        setAuthStatus(next);
        if (next.connected || next.pending?.status === 'authorized') {
          window.clearInterval(timer);
          setError(null);
          setJustConnected(true);
          const connectedOk = await onConnected();
          if (openRef.current && connectedOk !== false) {
            autoCloseTimerRef.current = window.setTimeout(() => {
              autoCloseTimerRef.current = null;
              if (openRef.current) onClose();
            }, 900);
          }
        } else if (next.pending?.status === 'error' && next.pending.error) {
          setError(next.pending.error);
        }
      } catch {
        // Ignore transient poll error
      }
    }, 2200);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [open, authStatus?.connected, deviceCode, onConnected, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const copyCode = () => {
    if (!deviceCode?.userCode) return;
    void navigator.clipboard?.writeText(deviceCode.userCode).then(() => {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    });
  };

  const handleDisconnect = async () => {
    setLoading(true);
    setError(null);
    setJustConnected(false);
    setCookieSuccess(false);
    try {
      const res = await fetch('/api/youtube/auth/disconnect', { method: 'POST' });
      const data = (await res.json()) as { status?: YouTubeAuthStatusSummary };
      if (data.status) setAuthStatus(data.status);
      setDeviceCode(null);
      await onDisconnected?.();
      await startDeviceFlow();
    } catch {
      setError('Failed to disconnect YouTube Audio Sync.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCookie = async () => {
    const trimmed = cookieInput.trim();
    if (!trimmed) {
      setError('Paste a valid YouTube Cookie header, Netscape cookies.txt, or JSON cookie export.');
      return;
    }
    setSavingCookie(true);
    setError(null);
    setCookieSuccess(false);
    try {
      const res = await fetch('/api/youtube/auth/cookie', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cookie: trimmed }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        status?: YouTubeAuthStatusSummary;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not save YouTube cookies.');
      }
      if (data.status) setAuthStatus(data.status);
      setCookieInput('');
      setCookieSuccess(true);
      setJustConnected(true);
      if (onRetrySync) {
        await onRetrySync();
      } else {
        const connectedOk = await onConnected();
        if (openRef.current && connectedOk !== false) {
          autoCloseTimerRef.current = window.setTimeout(() => {
            autoCloseTimerRef.current = null;
            if (openRef.current) onClose();
          }, 900);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save YouTube cookies.');
    } finally {
      setSavingCookie(false);
    }
  };

  const isConnected = Boolean(authStatus?.connected);
  const connectedMethodLabel =
    authStatus?.method === 'cookie'
      ? 'Connected via YouTube Cookies. Recordings and exports automatically attach original YouTube audio.'
      : authStatus?.method === 'proxy'
      ? 'Connected via Audio Proxy. Recordings and exports automatically attach original YouTube audio.'
      : 'Linked via Google Device Link. Recordings and exports automatically attach original YouTube audio.';

  const cookieFallbackSection = (
    <div className="rounded-2xl border border-black/[0.08] bg-[#F5F5F7]/80">
      <button
        type="button"
        onClick={() => setShowCookiePanel((prev) => !prev)}
        data-testid="yt-cookie-fallback-toggle"
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-[11px] font-semibold text-[#1D1D1F] transition-colors hover:text-[#0071E3] cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5">
          <KeyRound className="h-3.5 w-3.5 text-[#6E6E73]" />
          <span>Server IP blocked? Paste YouTube Cookies (optional)</span>
        </span>
        {showCookiePanel ? (
          <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#6E6E73]" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#6E6E73]" />
        )}
      </button>

      {showCookiePanel && (
        <div className="space-y-2.5 border-t border-black/[0.06] px-3.5 py-3">
          <p className="text-[11px] leading-relaxed text-[#6E6E73]">
            Paste a Cookie header, Netscape <span className="font-semibold text-[#1D1D1F]">cookies.txt</span>, or JSON export from youtube.com to enable seamless YouTube audio sync.
          </p>
          <textarea
            value={cookieInput}
            onChange={(e) => setCookieInput(e.target.value)}
            rows={3}
            placeholder="SAPISID=...; SID=...; HSID=... (or paste cookies.txt / JSON)"
            data-testid="yt-cookie-input"
            className="w-full resize-none rounded-xl border border-black/[0.1] bg-white px-3 py-2 font-mono text-[11px] text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            {cookieSuccess ? (
              <span className="text-[11px] font-semibold text-emerald-700">
                Cookies saved
              </span>
            ) : (
              <span className="text-[10px] text-[#86868B]">Stored locally on your server</span>
            )}
            <button
              type="button"
              disabled={savingCookie || !cookieInput.trim()}
              onClick={() => void handleSaveCookie()}
              data-testid="yt-cookie-save-btn"
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl bg-[#1D1D1F] px-3 text-[11px] font-semibold text-white transition-colors hover:bg-black disabled:opacity-40 cursor-pointer"
            >
              {savingCookie && <Loader2 className="h-3 w-3 animate-spin" />}
              <span>{savingCookie ? 'Saving...' : 'Save Cookies'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="yt-audio-sync-title"
      data-testid="yt-audio-sync-modal"
    >
      <div className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-black/[0.08] bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#0071E3]/10 text-[#0071E3]">
              <Volume2 className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="yt-audio-sync-title"
                className="font-ui text-base font-bold tracking-tight text-[#1D1D1F]"
              >
                YouTube Audio Sync
              </h2>
              <p className="text-[11px] font-medium text-[#6E6E73]">
                1-time Google Device Link so clips include original YouTube audio
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close YouTube Audio Sync dialog"
            data-testid="yt-audio-sync-close"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F5F5F7] text-[#6E6E73] transition-colors hover:bg-[#E8E8ED] hover:text-[#1D1D1F] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {justConnected || isConnected ? (
          <div className="mt-5 space-y-4">
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.08] p-4">
              <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
              <div className="text-left">
                <p className="text-xs font-bold text-emerald-900">
                  YouTube Audio Sync is connected
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-800/85">
                  {connectedMethodLabel}
                </p>
              </div>
            </div>

            {syncError && (
              <div
                role="alert"
                data-testid="yt-audio-sync-error"
                className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/[0.08] p-3.5 text-left"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-amber-950">
                    Audio sync could not attach sound to this clip
                  </p>
                  <p className="text-[11px] leading-relaxed text-amber-900/90">
                    {syncError}
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {onRetrySync ? (
                <button
                  type="button"
                  disabled={loading || syncing}
                  onClick={() => void onRetrySync()}
                  data-testid="yt-audio-retry-sync-btn"
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0071E3] px-4 text-xs font-semibold text-white hover:bg-[#0077ED] disabled:opacity-50 cursor-pointer"
                >
                  {syncing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>{syncing ? 'Syncing audio...' : 'Retry Sync Audio'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-10 flex-1 items-center justify-center rounded-xl bg-[#0071E3] text-xs font-semibold text-white hover:bg-[#0077ED] cursor-pointer"
                >
                  Done
                </button>
              )}

              {authStatus?.method !== 'proxy' && (
                <button
                  type="button"
                  disabled={loading || syncing}
                  onClick={() => void handleDisconnect()}
                  data-testid="yt-audio-disconnect-btn"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-red-500/20 bg-red-500/[0.06] px-3.5 text-xs font-semibold text-[#B91C1C] hover:bg-red-500/12 disabled:opacity-50 cursor-pointer"
                >
                  <Unplug className="h-3.5 w-3.5" />
                  <span>Relink Device</span>
                </button>
              )}
            </div>

            {authStatus?.method !== 'proxy' && cookieFallbackSection}

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-500/20 bg-red-500/[0.08] px-3 py-2 text-xs font-medium text-[#B91C1C]"
              >
                {error}
              </p>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-3.5">
            <div className="flex items-center gap-2 rounded-xl bg-[#F5F5F7] px-3 py-2 text-xs font-semibold text-[#1D1D1F]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#0071E3]" />
              <span>Google Device Link (10s setup)</span>
            </div>

            <p className="text-xs leading-relaxed text-[#6E6E73]">
              Link once on Google&apos;s official device page (like signing into a Smart TV). ClipStudio never sees your password.
            </p>

            {loading && !deviceCode ? (
              <div className="flex h-28 flex-col items-center justify-center gap-2 rounded-2xl border border-black/[0.06] bg-[#F5F5F7]">
                <Loader2 className="h-5 w-5 animate-spin text-[#0071E3]" />
                <span className="text-xs font-medium text-[#6E6E73]">
                  Generating Google link code...
                </span>
              </div>
            ) : deviceCode ? (
              <div className="rounded-2xl border border-black/[0.08] bg-[#F5F5F7] p-4 text-center">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                  1. Copy this activation code
                </span>
                <div className="mt-2 flex items-center justify-center gap-2">
                  <span
                    data-testid="yt-device-user-code"
                    className="whitespace-nowrap font-mono-tabular text-lg font-bold tracking-[0.08em] text-[#1D1D1F] sm:text-2xl sm:tracking-[0.14em]"
                  >
                    {deviceCode.userCode}
                  </span>
                  <button
                    type="button"
                    onClick={copyCode}
                    aria-label="Copy activation code"
                    className="inline-flex h-8 items-center gap-1 rounded-xl bg-white px-2.5 text-[11px] font-semibold text-[#1D1D1F] shadow-xs hover:bg-[#EBEBF0] cursor-pointer"
                  >
                    {copiedCode ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-[#6E6E73]" />
                    )}
                    <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <a
                  href={deviceCode.verificationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={copyCode}
                  data-testid="yt-open-google-device-link"
                  className="mt-3.5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0071E3] px-4 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#0077ED]"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  <span>2. Copy & open google.com/device</span>
                </a>

                <div className="mt-3 flex items-center justify-center gap-2 text-[11px] font-medium text-[#6E6E73]">
                  <Loader2 className="h-3 w-3 animate-spin text-[#0071E3]" />
                  <span>Waiting for approval on Google...</span>
                </div>
              </div>
            ) : null}

            <div className="flex justify-end">
              <button
                type="button"
                disabled={loading}
                onClick={() => void startDeviceFlow()}
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0071E3] hover:underline disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                <span>New code</span>
              </button>
            </div>

            {cookieFallbackSection}

            {(error || syncError) && (
              <p
                role="alert"
                data-testid="yt-audio-sync-error"
                className="mt-3 rounded-xl border border-red-500/20 bg-red-500/[0.08] px-3 py-2 text-xs font-medium text-[#B91C1C]"
              >
                {error || syncError}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

