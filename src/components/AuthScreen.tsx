import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react';
import { ClipStudioLogo } from './ClipStudioLogo';
import type { AuthUser } from '../types/studio';

interface AuthScreenProps {
  initialMode?: 'register' | 'login';
  contextReason?: string | null;
  onSuccess: (user: AuthUser, token: string) => void;
  onBack: () => void;
}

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
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        mode === 'register'
          ? { name: name.trim(), email: email.trim(), password }
          : { email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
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
          className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
      </header>

      {/* Full-Screen Cardless Centered Canvas Form */}
      <main className="flex-1 flex flex-col justify-center px-6 sm:px-10 pb-16 pt-6">
        <div className="w-full max-w-[440px] mx-auto">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#0071E3] mb-3">
            {mode === 'register' ? 'CREATE ACCOUNT' : 'SIGN IN'}
          </p>

          <h1 className="font-ui text-[34px] sm:text-[42px] font-bold tracking-[-0.035em] leading-[1.06] text-[#1D1D1F]">
            {mode === 'register' ? 'Start creating in seconds.' : 'Welcome back.'}
          </h1>

          <p className="mt-3 text-[15px] leading-[1.55] text-[#6E6E73]">
            {contextReason
              ? contextReason
              : mode === 'register'
              ? 'Create a free ClipStudio account to get your personal Account ID, upload videos, and import YouTube clips.'
              : 'Sign in with your ClipStudio account to continue editing.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-10 space-y-7">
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
                  className="absolute right-0 bottom-3 text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="text-[13.5px] font-medium text-[#D92D20] pt-1"
              >
                {error}
              </p>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                data-testid="auth-submit-btn"
                className="w-full h-12 rounded-xl bg-[#1D1D1F] hover:bg-[#323236] disabled:opacity-50 text-white text-[15px] font-semibold tracking-tight transition-colors inline-flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {mode === 'register' ? 'Creating account...' : 'Signing in...'}
                  </>
                ) : (
                  <>
                    {mode === 'register' ? 'Create account & continue' : 'Sign in & continue'}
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
              onClick={() => {
                setMode((m) => (m === 'register' ? 'login' : 'register'));
                setError(null);
              }}
              className="font-semibold text-[#0071E3] hover:underline underline-offset-4"
            >
              {mode === 'register' ? 'Sign in' : 'Create account'}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
