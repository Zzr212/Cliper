import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RotateCw,
  Send,
  ShieldCheck,
  Unlock,
} from 'lucide-react';

interface AdminGoogleAuthStatusPayload {
  enabled: boolean;
  configured: boolean;
  source: 'admin' | 'env' | 'none';
  clientIdMasked: string;
  updatedAt: number | null;
  updatedBy: string | null;
  redirectUris: string[];
  adminEmailMasked: string;
  setupUnlocked: boolean;
  setupUnlockExpiresAt: number | null;
  mail: {
    configured: boolean;
    transport: 'smtp' | 'sendmail' | 'unconfigured';
    from: string;
    smtpHost: string | null;
  };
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

  // Email verification code gate state
  const [setupStep, setSetupStep] = useState<'locked' | 'code_sent' | 'unlocked'>('locked');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [setupSessionToken, setSetupSessionToken] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [sendingCode, setSendingCode] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);

  // Unlocked Google Sign-In setup form state
  const [enabledToggle, setEnabledToggle] = useState(true);
  const [clientIdInput, setClientIdInput] = useState('');
  const [clientSecretInput, setClientSecretInput] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  // Mail test state
  const [testingMail, setTestingMail] = useState(false);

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
        throw new Error(data.error || 'Could not load authentication settings.');
      }
      setStatus(data.status);
      setEnabledToggle(data.status.configured ? data.status.enabled : true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load authentication settings.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = window.setInterval(() => {
      setCooldownSec((c) => (c <= 1 ? 0 : c - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldownSec]);

  const handleCopy = (val: string) => {
    try {
      void navigator.clipboard?.writeText(val);
      setCopiedUri(val);
      window.setTimeout(() => setCopiedUri((curr) => (curr === val ? null : curr)), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleRequestSetupCode = async () => {
    if (sendingCode) return;
    setSendingCode(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/google-auth/request-code', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        challengeId?: string;
        emailMasked?: string;
        cooldownSec?: number;
        retryAfterSec?: number;
        error?: string;
      };
      if (!res.ok || !data.challengeId) {
        if (data.retryAfterSec) setCooldownSec(data.retryAfterSec);
        throw new Error(data.error || 'Failed to send setup verification code.');
      }
      setChallengeId(data.challengeId);
      setCodeInput('');
      setSetupStep('code_sent');
      setCooldownSec(data.cooldownSec ?? 60);
      onToast(`Setup verification code sent to ${data.emailMasked || 'your admin email'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send setup verification code.');
    } finally {
      setSendingCode(false);
    }
  };

  const handleVerifySetupCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeId || verifyingCode) return;
    setVerifyingCode(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/google-auth/verify-code', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          challengeId,
          code: codeInput.replace(/\s+/g, ''),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        setupSessionToken?: string;
        status?: AdminGoogleAuthStatusPayload;
        error?: string;
      };
      if (!res.ok || !data.setupSessionToken) {
        throw new Error(data.error || 'Verification code invalid.');
      }
      setSetupSessionToken(data.setupSessionToken);
      if (data.status) {
        setStatus(data.status);
        setEnabledToggle(data.status.configured ? data.status.enabled : true);
      }
      setSetupStep('unlocked');
      setCodeInput('');
      onToast('Email verified. Google Sign-In setup is now unlocked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleSaveGoogleConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupSessionToken || savingConfig) return;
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
          setupSessionToken,
          enabled: enabledToggle,
          clientId: clientIdInput.trim() || undefined,
          clientSecret: clientSecretInput.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: AdminGoogleAuthStatusPayload;
        requiresEmailCode?: boolean;
        error?: string;
      };
      if (!res.ok || !data.status) {
        if (data.requiresEmailCode) {
          setSetupSessionToken(null);
          setSetupStep('locked');
        }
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

  const handleSendTestMail = async () => {
    if (testingMail) return;
    setTestingMail(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/mail/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        toMasked?: string;
        transport?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Test email failed.');
      }
      onToast(`Test email delivered to ${data.toMasked || 'admin email'} via ${data.transport}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send test email.');
    } finally {
      setTestingMail(false);
    }
  };

  if (loading && !status) {
    return (
      <div className="rounded-2xl border border-black/[0.08] bg-white p-10 text-center text-xs text-[#6E6E73]">
        Loading authentication &amp; email settings...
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

      {/* Card 1: Automated Email Delivery (clipperbalkan.com) */}
      <section className="rounded-2xl border border-black/[0.08] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-[#0071E3]" />
              <h2 className="font-ui text-sm font-bold text-[#1D1D1F]">
                Automated Registration &amp; Security Mail
              </h2>
              <span
                className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                  status?.mail.configured
                    ? 'bg-[#16A34A]/12 text-[#16A34A]'
                    : 'bg-amber-500/15 text-amber-700'
                }`}
              >
                {status?.mail.transport === 'smtp'
                  ? 'SMTP Active'
                  : status?.mail.transport === 'sendmail'
                    ? 'Local Sendmail Active'
                    : 'Transport Needed'}
              </span>
            </div>
            <p className="text-xs text-[#6E6E73]">
              Every new registration requires a 6-digit email verification code sent automatically
              from your domain.
            </p>
          </div>

          <button
            type="button"
            data-testid="admin-mail-test-btn"
            disabled={testingMail}
            onClick={() => void handleSendTestMail()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-black/[0.12] bg-[#FAFAFC] px-3.5 text-xs font-semibold text-[#1D1D1F] hover:bg-[#F0F0F5] disabled:opacity-50 cursor-pointer"
          >
            {testingMail ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5 text-[#0071E3]" />
            )}
            <span>{testingMail ? 'Sending...' : 'Send Test Email'}</span>
          </button>
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs border-t border-black/[0.06] pt-4">
          <div>
            <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6E73]">
              Sender Address
            </dt>
            <dd className="mt-1 font-mono-tabular font-semibold text-[#1D1D1F]">
              {status?.mail.from || 'ClipStudio <noreply@clipperbalkan.com>'}
            </dd>
          </div>
          <div>
            <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6E73]">
              Delivery Channel
            </dt>
            <dd className="mt-1 font-semibold text-[#1D1D1F]">
              {status?.mail.transport === 'smtp'
                ? `SMTP (${status.mail.smtpHost})`
                : status?.mail.transport === 'sendmail'
                  ? 'Local Postfix / Sendmail'
                  : 'Set SMTP_* in .env or install Postfix'}
            </dd>
          </div>
          <div>
            <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6E73]">
              Admin Verification Inbox
            </dt>
            <dd className="mt-1 font-mono-tabular font-semibold text-[#1D1D1F]">
              {status?.adminEmailMasked || '—'}
            </dd>
          </div>
        </dl>
      </section>

      {/* Card 2: Email-Verified Google Sign-In Setup */}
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
              account. Setup requires email code verification.
            </p>
          </div>

          {status?.configured && status.clientIdMasked && (
            <div className="text-right text-[11px] text-[#6E6E73]">
              <p className="font-semibold text-[#1D1D1F]">Client ID configured</p>
              <p className="font-mono-tabular">{status.clientIdMasked}</p>
            </div>
          )}
        </div>

        {/* STEP A: LOCKED -> Click "Setup" to email a 6-digit admin verification code */}
        {setupStep === 'locked' && (
          <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-black/[0.07] bg-[#FAFAFC] p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3]">
                <Lock className="h-4 w-4" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-bold text-[#1D1D1F]">
                  Email Verification Required to Launch Setup
                </p>
                <p className="text-xs leading-relaxed text-[#6E6E73]">
                  Click <strong>Setup Google Sign-In</strong> to send a one-time 6-digit security
                  code to <span className="font-mono-tabular font-semibold text-[#1D1D1F]">{status?.adminEmailMasked}</span>.
                  Once confirmed, the Google OAuth configuration panel will unlock right here.
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid="admin-google-setup-btn"
              disabled={sendingCode}
              onClick={() => void handleRequestSetupCode()}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0071E3] px-4 text-xs font-semibold text-white hover:bg-[#0077ED] disabled:opacity-55 cursor-pointer"
            >
              {sendingCode ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Sending Code...
                </>
              ) : (
                <>
                  <KeyRound className="h-3.5 w-3.5" />
                  Setup Google Sign-In
                </>
              )}
            </button>
          </div>
        )}

        {/* STEP B: CODE SENT -> Admin enters 6-digit code from email */}
        {setupStep === 'code_sent' && (
          <form
            onSubmit={handleVerifySetupCode}
            data-testid="admin-google-code-form"
            className="mt-5 rounded-xl border border-[#0071E3]/25 bg-[#0071E3]/[0.03] p-5 space-y-4"
          >
            <div className="space-y-1">
              <p className="text-xs font-bold text-[#1D1D1F]">
                Enter the 6-digit setup code sent to {status?.adminEmailMasked}
              </p>
              <p className="text-xs text-[#6E6E73]">
                Sent automatically from <span className="font-semibold text-[#1D1D1F]">clipperbalkan.com</span>.
                The code expires in 10 minutes.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                autoFocus
                data-testid="admin-google-code-input"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="h-11 w-full sm:w-52 rounded-xl border border-black/[0.15] bg-white px-4 font-mono-tabular text-lg font-bold tracking-[0.28em] text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none"
              />
              <button
                type="submit"
                data-testid="admin-google-verify-btn"
                disabled={verifyingCode || codeInput.length !== 6}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#1D1D1F] px-5 text-xs font-semibold text-white hover:bg-[#323236] disabled:opacity-50 cursor-pointer"
              >
                {verifyingCode ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  <>
                    <Unlock className="h-3.5 w-3.5" />
                    Verify &amp; Unlock Setup
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={cooldownSec > 0 || sendingCode}
                onClick={() => void handleRequestSetupCode()}
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-black/[0.1] bg-white px-3.5 text-xs font-semibold text-[#6E6E73] hover:text-[#1D1D1F] disabled:opacity-50 cursor-pointer"
              >
                <RotateCw className="h-3.5 w-3.5" />
                {cooldownSec > 0 ? `Resend (${cooldownSec}s)` : 'Resend Code'}
              </button>
            </div>
          </form>
        )}

        {/* STEP C: UNLOCKED -> Configure Redirect URIs + Google Client ID & Client Secret */}
        {setupStep === 'unlocked' && (
          <div data-testid="admin-google-setup-unlocked" className="mt-5 space-y-6">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#16A34A]/25 bg-[#16A34A]/[0.07] px-4 py-3 text-xs text-[#15803D]">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Admin email verified · Google Sign-In Setup unlocked (15 min)</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSetupSessionToken(null);
                  setSetupStep('locked');
                }}
                className="text-[11px] font-semibold underline underline-offset-2 cursor-pointer"
              >
                Lock
              </button>
            </div>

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
                    Credentials are stored encrypted with AES-256-GCM on your server and never sent
                    to browsers.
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
        )}
      </section>
    </div>
  );
};
