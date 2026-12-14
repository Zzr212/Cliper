import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
} from 'lucide-react';

interface AdminGoogleAuthStatusPayload {
  enabled: boolean;
  configured: boolean;
  source: 'admin' | 'env' | 'none';
  clientIdMasked: string;
  updatedAt: number | null;
  updatedBy: string | null;
  redirectUris: string[];
}

interface AdminGoogleAuthPanelProps {
  authToken: string;
  onToast: (msg: string) => void;
}

export const AdminGoogleAuthPanel: React.FC<AdminGoogleAuthPanelProps> = ({
  authToken,
  onToast,
}) => {
  const [status, setStatus] = useState<AdminGoogleAuthStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedUri, setCopiedUri] = useState<string | null>(null);

  const [enabledToggle, setEnabledToggle] = useState(true);
  const [clientIdInput, setClientIdInput] = useState('');
  const [clientSecretInput, setClientSecretInput] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/google-auth/status', {
        headers: { Authorization: `Bearer ${authToken}` },
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => ({}))) as {
        status?: AdminGoogleAuthStatusPayload;
        error?: string;
      };
      if (!res.ok || !data.status) {
        throw new Error(data.error || 'Could not load Google Sign-In settings.');
      }
      setStatus(data.status);
      setEnabledToggle(data.status.configured ? data.status.enabled : true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Google Sign-In settings.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleCopy = (val: string) => {
    try {
      void navigator.clipboard?.writeText(val);
      setCopiedUri(val);
      window.setTimeout(() => setCopiedUri((curr) => (curr === val ? null : curr)), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSaveGoogleConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingConfig) return;
    setSavingConfig(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/google-auth/save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          enabled: enabledToggle,
          clientId: clientIdInput.trim() || undefined,
          clientSecret: clientSecretInput.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: AdminGoogleAuthStatusPayload;
        error?: string;
      };
      if (!res.ok || !data.status) {
        throw new Error(data.error || 'Could not save Google Sign-In configuration.');
      }
      setStatus(data.status);
      setClientSecretInput('');
      onToast(
        data.status.enabled
          ? 'Google Sign-In is now enabled for all ClipStudio users.'
          : 'Google Sign-In has been disabled.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save configuration.');
    } finally {
      setSavingConfig(false);
    }
  };

  if (loading && !status) {
    return (
      <div className="rounded-2xl border border-black/[0.08] bg-white p-10 text-center text-xs text-[#6E6E73]">
        Loading Google Sign-In settings...
      </div>
    );
  }

  return (
    <div data-testid="admin-google-auth-panel" className="space-y-6">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/25 bg-red-500/[0.08] px-4 py-3 text-xs font-medium text-[#DC2626]"
        >
          {error}
        </div>
      )}

      <section className="rounded-2xl border border-black/[0.08] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-black/[0.06] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#0071E3]" />
              <h2 className="font-ui text-sm font-bold text-[#1D1D1F]">
                Google Sign-In for Users
              </h2>
              <span
                data-testid="admin-google-status-badge"
                className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                  status?.enabled
                    ? 'bg-[#16A34A]/12 text-[#16A34A]'
                    : status?.configured
                      ? 'bg-black/[0.06] text-[#6E6E73]'
                      : 'bg-amber-500/15 text-amber-700'
                }`}
              >
                {status?.enabled ? 'Enabled' : status?.configured ? 'Disabled' : 'Not Configured'}
              </span>
            </div>
            <p className="text-xs text-[#6E6E73]">
              Allow visitors to sign in or create an account with one click using their Google
              account.
            </p>
          </div>

          {status?.configured && status.clientIdMasked && (
            <div className="text-right text-[11px] text-[#6E6E73]">
              <p className="font-semibold text-[#1D1D1F]">Client ID configured</p>
              <p className="font-mono-tabular">{status.clientIdMasked}</p>
            </div>
          )}
        </div>

        <div className="mt-5 space-y-6">
          {/* Step 1: Authorized Redirect URIs */}
          <div className="rounded-xl border border-black/[0.08] bg-[#FAFAFC] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-[#1D1D1F]">
                  1. Add Authorized Redirect URIs in Google Cloud Console
                </h3>
                <p className="text-[11.5px] text-[#6E6E73]">
                  Create an OAuth 2.0 Web Application Client ID and paste these callback URLs:
                </p>
              </div>
              <a
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0071E3] hover:underline"
              >
                Open Google Cloud Console
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <div className="space-y-2">
              {(status?.redirectUris ?? ['https://clipperbalkan.com/auth/google/callback']).map(
                (uri) => (
                  <div
                    key={uri}
                    className="flex items-center justify-between gap-2 rounded-lg border border-black/[0.08] bg-white px-3 py-2"
                  >
                    <code className="truncate font-mono-tabular text-[11.5px] text-[#1D1D1F]">
                      {uri}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(uri)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-black/[0.08] bg-[#F5F5F7] px-2 py-1 text-[11px] font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
                    >
                      {copiedUri === uri ? (
                        <>
                          <Check className="h-3 w-3 text-[#16A34A]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3 text-[#6E6E73]" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                )
              )}
            </div>
          </div>

          {/* Step 2: Enter Google Client ID + Client Secret & Enable Toggle */}
          <form onSubmit={handleSaveGoogleConfig} className="space-y-4">
            <h3 className="text-xs font-bold text-[#1D1D1F]">
              2. Save Encrypted Google OAuth Credentials
            </h3>

            <label className="flex items-center justify-between gap-4 rounded-xl border border-black/[0.08] bg-[#FAFAFC] px-4 py-3 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-[#1D1D1F]">
                  Enable &ldquo;Continue with Google&rdquo; on Sign In &amp; Register
                </p>
                <p className="text-[11px] text-[#6E6E73]">
                  Credentials are stored encrypted with AES-256-GCM on your server and never sent to
                  browsers.
                </p>
              </div>
              <input
                type="checkbox"
                data-testid="admin-google-enabled-toggle"
                checked={enabledToggle}
                onChange={(e) => setEnabledToggle(e.target.checked)}
                className="h-4 w-4 accent-[#0071E3] cursor-pointer"
              />
            </label>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="admin-google-client-id"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73] mb-1.5"
                >
                  Google Client ID
                </label>
                <input
                  id="admin-google-client-id"
                  data-testid="admin-google-client-id-input"
                  type="text"
                  value={clientIdInput}
                  onChange={(e) => setClientIdInput(e.target.value)}
                  placeholder={
                    status?.clientIdMasked
                      ? `Current: ${status.clientIdMasked} (leave blank to keep)`
                      : '123456789-xxxx.apps.googleusercontent.com'
                  }
                  className="h-10 w-full rounded-xl border border-black/[0.12] bg-[#F5F5F7] px-3 font-mono-tabular text-xs text-[#1D1D1F] focus:border-[#0071E3] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-google-client-secret"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73] mb-1.5"
                >
                  Google Client Secret
                </label>
                <div className="relative flex items-center">
                  <input
                    id="admin-google-client-secret"
                    data-testid="admin-google-client-secret-input"
                    type={showSecret ? 'text' : 'password'}
                    value={clientSecretInput}
                    onChange={(e) => setClientSecretInput(e.target.value)}
                    placeholder={
                      status?.configured
                        ? 'Encrypted on server (leave blank to keep)'
                        : 'GOCSPX-...'
                    }
                    className="h-10 w-full rounded-xl border border-black/[0.12] bg-[#F5F5F7] pl-3 pr-9 font-mono-tabular text-xs text-[#1D1D1F] focus:border-[#0071E3] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((v) => !v)}
                    aria-label={showSecret ? 'Hide client secret' : 'Show client secret'}
                    className="absolute right-2.5 text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
                  >
                    {showSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                data-testid="admin-google-save-btn"
                disabled={savingConfig}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0071E3] px-5 text-xs font-semibold text-white hover:bg-[#0077ED] disabled:opacity-55 cursor-pointer"
              >
                {savingConfig ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Save Google Sign-In Settings
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
};
