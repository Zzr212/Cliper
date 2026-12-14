import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, Mail, RotateCw } from 'lucide-react';
import { ClipStudioLogo } from './ClipStudioLogo';
import type { AuthUser } from '../types/studio';

interface AuthScreenProps {
  initialMode?: 'register' | 'login';
  contextReason?: string | null;
  onSuccess: (user: AuthUser, token: string) => void;
  onBack: () => void;
}

const GoogleGlyph: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
    />
  </svg>
);

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialMode = 'register',
  contextReason,
  onSuccess,
  onBack,
}) => {
  const [mode, setMode] = useState<'register' | 'login'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // 2-step email verification state for Registration
  const [registerStep, setRegisterStep] = useState<'details' | 'verify'>('details');
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [emailMasked, setEmailMasked] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [resendCooldownSec, setResendCooldownSec] = useState(0);

  // Google Sign-In state
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [googleConnecting, setGoogleConnecting] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const stopPopupPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  // Resend cooldown countdown
  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldownSec((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldownSec]);

  // Check if Google Sign-In is enabled by admin
  useEffect(() => {
    let active = true;
    fetch('/api/auth/google/status', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { enabled: false }))
      .then((data: { enabled?: boolean }) => {
        if (active) setGoogleEnabled(Boolean(data.enabled));
      })
      .catch(() => {
        // Keep disabled on network error
      });
    return () => {
      active = false;
    };
  }, []);

  // Listen for same-origin Google OAuth popup completion
  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS' && typeof event.data.ticket === 'string') {
        stopPopupPolling();
        popupRef.current = null;
        try {
          const exchangeRes = await fetch('/api/auth/google/exchange', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ ticket: event.data.ticket }),
          });
          const data = (await exchangeRes.json().catch(() => ({}))) as {
            user?: AuthUser;
            token?: string;
            error?: string;
          };
          if (!exchangeRes.ok || !data.user || !data.token) {
            throw new Error(data.error || 'Could not complete Google sign-in.');
          }
          setGoogleConnecting(false);
          setError(null);
          onSuccessRef.current(data.user, data.token);
        } catch (err) {
          setGoogleConnecting(false);
          setError(err instanceof Error ? err.message : 'Google sign-in failed.');
        }
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPopupPolling();
        popupRef.current = null;
        setGoogleConnecting(false);
        setError(typeof event.data.error === 'string' ? event.data.error : 'Google sign-in failed.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPopupPolling();
    };
  }, []);

  const handleGoogleSignIn = async () => {
    if (googleConnecting || submitting) return;
    setError(null);
    setNotice(null);
    setGoogleConnecting(true);

    try {
      const res = await fetch('/api/auth/google/url', {
        credentials: 'include',
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Unable to start Google Sign-In.');
      }

      const popup = window.open(
        data.url,
        'clipstudio_google_oauth',
        'width=560,height=680,menubar=no,toolbar=no,status=no'
      );
      if (!popup) {
        setGoogleConnecting(false);
        setError('Please allow popups for this site to continue with Google.');
        return;
      }

      popupRef.current = popup;
      stopPopupPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPopupPolling();
        popupRef.current = null;
        setGoogleConnecting(false);
        // Fallback check if COOP severed window.opener
        try {
          const meRes = await fetch('/api/auth/me', {
            credentials: 'include',
            cache: 'no-store',
          });
          if (meRes.ok) {
            const meData = (await meRes.json()) as { user?: AuthUser | null; token?: string };
            if (meData.user && meData.token) {
              onSuccessRef.current(meData.user, meData.token);
            }
          }
        } catch {
          // Ignore manual popup close
        }
      }, 500);
    } catch (err) {
      setGoogleConnecting(false);
      setError(err instanceof Error ? err.message : 'Unable to start Google Sign-In.');
    }
  };

  const requestRegistrationCode = async () => {
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register/request-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        verificationId?: string;
        emailMasked?: string;
        cooldownSec?: number;
        retryAfterSec?: number;
        error?: string;
      };
      if (!res.ok || !data.verificationId) {
        if (data.retryAfterSec) setResendCooldownSec(data.retryAfterSec);
        throw new Error(data.error || 'Could not send verification code.');
      }
      setVerificationId(data.verificationId);
      setEmailMasked(data.emailMasked || email.trim());
      setVerificationCode('');
      setRegisterStep('verify');
      setResendCooldownSec(data.cooldownSec ?? 60);
      setNotice('Verification code sent from clipperbalkan.com. Check your inbox and spam folder.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  const verifyRegistrationCode = async () => {
    if (!verificationId) {
      setError('Verification session expired. Please request a new code.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          verificationId,
          email: email.trim(),
          code: verificationCode.replace(/\s+/g, ''),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: AuthUser;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.user || !data.token) {
        throw new Error(data.error || 'Verification failed. Please check the 6-digit code.');
      }
      onSuccess(data.user, data.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || googleConnecting) return;

    if (mode === 'register') {
      if (registerStep === 'details') {
        await requestRegistrationCode();
      } else {
        await verifyRegistrationCode();
      }
      return;
    }

    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: AuthUser;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.user || !data.token) {
        throw new Error(data.error || 'Authentication failed. Please check your details.');
      }
      onSuccess(data.user, data.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete request.');
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = () => {
    setMode((m) => (m === 'register' ? 'login' : 'register'));
    setRegisterStep('details');
    setVerificationId(null);
    setVerificationCode('');
    setError(null);
    setNotice(null);
  };

  const isVerifyingEmail = mode === 'register' && registerStep === 'verify';

  return (
    <div
      data-testid="auth-screen"
      className="min-h-screen w-full bg-[#F5F5F7] text-[#1D1D1F] flex flex-col"
    >
      {/* Top Bar directly on canvas */}
      <header className="h-16 px-6 sm:px-10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <ClipStudioLogo size={24} />
          <span className="font-ui text-[15px] font-bold tracking-tight text-[#1D1D1F]">
            ClipStudio
          </span>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
      </header>

      {/* Full-Screen Cardless Centered Canvas Form */}
      <main className="flex-1 flex flex-col justify-center px-6 sm:px-10 pb-16 pt-6">
        <div className="w-full max-w-[440px] mx-auto">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#0071E3] mb-3">
            {isVerifyingEmail
              ? 'EMAIL VERIFICATION'
              : mode === 'register'
                ? 'CREATE ACCOUNT'
                : 'SIGN IN'}
          </p>

          <h1 className="font-ui text-[34px] sm:text-[42px] font-bold tracking-[-0.035em] leading-[1.06] text-[#1D1D1F]">
            {isVerifyingEmail
              ? 'Check your inbox.'
              : mode === 'register'
                ? 'Start creating in seconds.'
                : 'Welcome back.'}
          </h1>

          <p className="mt-3 text-[15px] leading-[1.55] text-[#6E6E73]">
            {isVerifyingEmail ? (
              <>
                Enter the 6-digit verification code sent from{' '}
                <span className="font-semibold text-[#1D1D1F]">clipperbalkan.com</span> to{' '}
                <span className="font-semibold text-[#1D1D1F]">{emailMasked || email}</span>.
              </>
            ) : contextReason ? (
              contextReason
            ) : mode === 'register' ? (
              'Create a free ClipStudio account. We will send a 6-digit verification code to confirm your email address.'
            ) : (
              'Sign in with your ClipStudio account to continue editing.'
            )}
          </p>

          {/* Google Sign-In option (shown when enabled by admin) */}
          {googleEnabled && !isVerifyingEmail && (
            <div className="mt-8">
              <button
                type="button"
                data-testid="auth-google-btn"
                onClick={() => void handleGoogleSignIn()}
                disabled={googleConnecting || submitting}
                className="w-full h-12 rounded-xl border border-black/[0.14] bg-white hover:bg-[#FAFAFC] disabled:opacity-55 text-[#1D1D1F] text-[15px] font-semibold tracking-tight transition-colors inline-flex items-center justify-center gap-2.5 cursor-pointer"
              >
                {googleConnecting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Connecting to Google...
                  </>
                ) : (
                  <>
                    <GoogleGlyph />
                    Continue with Google
                  </>
                )}
              </button>

              <div className="mt-6 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#86868B]">
                <span className="h-px flex-1 bg-black/[0.1]" />
                <span>or with email</span>
                <span className="h-px flex-1 bg-black/[0.1]" />
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className={googleEnabled && !isVerifyingEmail ? 'mt-6 space-y-7' : 'mt-10 space-y-7'}>
            {isVerifyingEmail ? (
              <div className="space-y-5">
                <div>
                  <label
                    htmlFor="auth-otp-code"
                    className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E6E73] mb-2"
                  >
                    6-digit verification code
                  </label>
                  <input
                    id="auth-otp-code"
                    data-testid="auth-otp-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    autoFocus
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full bg-transparent border-0 border-b-2 border-black/[0.2] focus:border-[#0071E3] pb-3 font-mono-tabular text-[30px] font-bold tracking-[0.34em] text-[#1D1D1F] placeholder:text-[#C7C7CC] focus:outline-none transition-colors"
                  />
                </div>

                <div className="flex items-center justify-between text-[13px]">
                  <button
                    type="button"
                    data-testid="auth-otp-change-email-btn"
                    onClick={() => {
                      setRegisterStep('details');
                      setVerificationCode('');
                      setError(null);
                      setNotice(null);
                    }}
                    className="font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors cursor-pointer"
                  >
                    Edit email
                  </button>

                  <button
                    type="button"
                    data-testid="auth-otp-resend-btn"
                    disabled={resendCooldownSec > 0 || submitting}
                    onClick={() => void requestRegistrationCode()}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#0071E3] hover:underline underline-offset-4 disabled:text-[#86868B] disabled:no-underline cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    {resendCooldownSec > 0 ? `Resend in ${resendCooldownSec}s` : 'Resend code'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E6E73] mb-2"
                    >
                      Full name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      autoComplete="name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Morgan"
                      className="w-full bg-transparent border-0 border-b border-black/[0.18] focus:border-[#0071E3] pb-3 text-[17px] text-[#1D1D1F] placeholder:text-[#A1A1A6] focus:outline-none transition-colors"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E6E73] mb-2"
                  >
                    Email address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full bg-transparent border-0 border-b border-black/[0.18] focus:border-[#0071E3] pb-3 text-[17px] text-[#1D1D1F] placeholder:text-[#A1A1A6] focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E6E73] mb-2"
                  >
                    Password
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'register' ? 'At least 6 characters' : 'Enter your password'}
                      className="w-full bg-transparent border-0 border-b border-black/[0.18] focus:border-[#0071E3] pb-3 pr-10 text-[17px] text-[#1D1D1F] placeholder:text-[#A1A1A6] focus:outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-0 bottom-3 text-[#6E6E73] hover:text-[#1D1D1F] transition-colors cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </>
            )}

            {notice && !error && (
              <p
                role="status"
                className="flex items-start gap-2 text-[13px] font-medium text-[#0071E3] pt-1"
              >
                <Mail className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </p>
            )}

            {error && (
              <p role="alert" className="text-[13.5px] font-medium text-[#D92D20] pt-1">
                {error}
              </p>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting || googleConnecting}
                data-testid="auth-submit-btn"
                className="w-full h-12 rounded-xl bg-[#1D1D1F] hover:bg-[#323236] disabled:opacity-50 text-white text-[15px] font-semibold tracking-tight transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {isVerifyingEmail
                      ? 'Verifying code...'
                      : mode === 'register'
                        ? 'Sending verification code...'
                        : 'Signing in...'}
                  </>
                ) : isVerifyingEmail ? (
                  <>
                    Verify &amp; create account
                    <ArrowRight className="w-4 h-4" />
                  </>
                ) : mode === 'register' ? (
                  <>
                    Send verification code
                    <Mail className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    Sign in &amp; continue
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="mt-8 pt-6 border-t border-black/[0.08] flex items-center justify-between text-[14px]">
            <span className="text-[#6E6E73]">
              {mode === 'register' ? 'Already have an account?' : 'New to ClipStudio?'}
            </span>
            <button
              type="button"
              onClick={switchMode}
              className="font-semibold text-[#0071E3] hover:underline underline-offset-4 cursor-pointer"
            >
              {mode === 'register' ? 'Sign in' : 'Create account'}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
