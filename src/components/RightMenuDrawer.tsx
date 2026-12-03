import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronRight,
  Copy,
  FileText,
  HelpCircle,
  Layers,
  LifeBuoy,
  LogIn,
  LogOut,
  Scissors,
  Shield,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { ClipStudioLogo } from './ClipStudioLogo';
import type { AuthUser } from '../types/studio';

interface RightMenuDrawerProps {
  open: boolean;
  onClose: () => void;
  authUser: AuthUser | null;
  onOpenAuth?: (mode: 'login' | 'register') => void;
  onSignOut?: () => void;
  onOpenSupport?: () => void;
  onOpenAdmin?: () => void;
  onCreateClip?: () => void;
  onOpenTerms?: () => void;
  variant?: 'home' | 'landing';
}

export const TopMenuTriggerButton: React.FC<{
  onClick: () => void;
  authUser: AuthUser | null;
  testId?: string;
}> = ({ onClick, authUser, testId = 'top-menu-drawer-btn' }) => {
  const isAdmin = authUser?.role === 'admin';
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      aria-label="Open menu"
      title={authUser ? `${authUser.name} (${authUser.id}) — Menu` : 'Open account & support menu'}
      className="group relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-black/[0.09] bg-white/90 shadow-[0_2px_10px_rgba(0,0,0,0.04)] backdrop-blur-md transition-all hover:border-[#0071E3]/45 hover:bg-white hover:shadow-[0_4px_16px_rgba(0,113,227,0.12)] active:scale-[0.96] cursor-pointer"
    >
      {/* Pure CSS Architectural 3-Line Menu Icon */}
      <span
        aria-hidden="true"
        className="flex w-[18px] flex-col items-end justify-center gap-[4px]"
      >
        <span className="block h-[2px] w-[18px] rounded-full bg-[#1D1D1F] transition-all duration-200 group-hover:bg-[#0071E3]" />
        <span className="block h-[2px] w-[13px] rounded-full bg-[#1D1D1F] transition-all duration-200 group-hover:w-[18px] group-hover:bg-[#0071E3]" />
        <span className="block h-[2px] w-[15px] rounded-full bg-[#1D1D1F] transition-all duration-200 group-hover:w-[11px] group-hover:bg-[#0071E3]" />
      </span>

      {/* Subtle status dot when signed in or Admin */}
      {authUser && (
        <span
          aria-hidden="true"
          className={`absolute -right-0.5 -top-0.5 flex h-3 w-3 items-center justify-center rounded-full ring-2 ring-[#F5F5F7] ${
            isAdmin ? 'bg-[#0071E3]' : 'bg-[#248A3D]'
          }`}
        />
      )}
    </button>
  );
};

export const RightMenuDrawer: React.FC<RightMenuDrawerProps> = ({
  open,
  onClose,
  authUser,
  onOpenAuth,
  onSignOut,
  onOpenSupport,
  onOpenAdmin,
  onCreateClip,
  onOpenTerms,
  variant = 'home',
}) => {
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyAccountId = () => {
    if (!authUser) return;
    try {
      void navigator.clipboard?.writeText(authUser.id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1600);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const initials = authUser?.name
    ? authUser.name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('') || 'CS'
    : 'CS';

  const accountBadgeTestId =
    variant === 'landing' ? 'landing-account-id-badge' : 'home-account-id-badge';
  const adminBtnTestId = variant === 'landing' ? 'landing-admin-btn' : 'home-admin-btn';

  return (
    <div
      className="fixed inset-0 z-[115] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="ClipStudio Menu"
      data-testid="right-menu-drawer"
    >
      {/* Backdrop overlay */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 bg-black/35 backdrop-blur-[3px] transition-opacity"
      />

      {/* Full-height Right-Side Slide-Over Panel */}
      <aside className="relative z-[120] flex h-dvh w-full max-w-[390px] flex-col justify-between overflow-y-auto border-l border-black/[0.08] bg-[#F5F5F7] p-5 sm:p-6 text-[#1D1D1F] shadow-[-24px_0_64px_rgba(0,0,0,0.18)]">
        <div className="space-y-5">
          {/* Top Header */}
          <div className="flex items-center justify-between border-b border-black/[0.07] pb-4">
            <div className="flex items-center gap-2.5">
              <ClipStudioLogo size={26} />
              <div>
                <p className="font-ui text-[15px] font-bold tracking-tight text-[#1D1D1F]">
                  ClipStudio
                </p>
                <p className="text-[11px] font-medium text-[#6E6E73]">
                  Account, Support &amp; Workspace
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid="close-menu-drawer-btn"
              onClick={onClose}
              aria-label="Close menu"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-[#6E6E73] transition-colors hover:text-[#1D1D1F] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Account & Identity Card */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#6E6E73]">
                Account
              </span>
              {authUser && (
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    authUser.role === 'admin'
                      ? 'bg-[#0071E3]/12 text-[#0071E3]'
                      : 'bg-[#248A3D]/12 text-[#248A3D]'
                  }`}
                >
                  {authUser.role === 'admin' ? 'Administrator' : 'Active Member'}
                </span>
              )}
            </div>

            {authUser ? (
              <div className="mt-3 space-y-3.5">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1D1D1F] font-ui text-sm font-bold text-white">
                    {initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-ui text-[14.5px] font-bold text-[#1D1D1F]">
                      {authUser.name}
                    </p>
                    <p className="truncate text-[12px] text-[#6E6E73]">{authUser.email}</p>
                  </div>
                </div>

                {/* Account ID Row with One-Click Copy */}
                <div className="flex items-center justify-between rounded-xl border border-black/[0.07] bg-[#F5F5F7] px-3 py-2.5">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6E6E73]">
                      Account ID
                    </p>
                    <p className="font-mono-tabular text-[13.5px] font-bold text-[#1D1D1F]">
                      {authUser.id}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid={accountBadgeTestId}
                    onClick={handleCopyAccountId}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-black/[0.08] bg-white px-2.5 text-[11.5px] font-semibold text-[#1D1D1F] transition-colors hover:border-[#0071E3] cursor-pointer"
                  >
                    {copiedId ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#248A3D]" />
                        <span className="text-[#248A3D]">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-[#6E6E73]" />
                        <span>Copy ID</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Admin Console Button (strictly visible when role === 'admin') */}
                {authUser.role === 'admin' && onOpenAdmin && (
                  <button
                    type="button"
                    data-testid={adminBtnTestId}
                    onClick={() => {
                      onClose();
                      onOpenAdmin();
                    }}
                    className="flex h-10 w-full items-center justify-between rounded-xl border border-[#0071E3]/30 bg-[#0071E3]/10 px-3.5 text-[12.5px] font-semibold text-[#0071E3] transition-colors hover:bg-[#0071E3]/15 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Shield className="h-4 w-4" />
                      <span>Open Administrator Panel</span>
                    </span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                )}

                {onSignOut && (
                  <button
                    type="button"
                    data-testid="drawer-signout-btn"
                    onClick={() => {
                      onClose();
                      onSignOut();
                    }}
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-black/[0.08] bg-white text-[12px] font-semibold text-[#6E6E73] transition-colors hover:bg-black/[0.03] hover:text-[#1D1D1F] cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign out</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <p className="text-[12.5px] leading-relaxed text-[#6E6E73]">
                  Sign in or create a free ClipStudio account to get your personal Account ID, track
                  support tickets, and export vertical clips.
                </p>
                {onOpenAuth && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-testid="drawer-signin-btn"
                      onClick={() => {
                        onClose();
                        onOpenAuth('login');
                      }}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 text-[12.5px] font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.06] cursor-pointer"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span>Sign in</span>
                    </button>
                    <button
                      type="button"
                      data-testid="drawer-signup-btn"
                      onClick={() => {
                        onClose();
                        onOpenAuth('register');
                      }}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#0071E3] px-3 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#0077ED] cursor-pointer"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Sign up</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Primary Actions & Support */}
          <div className="space-y-2">
            <p className="px-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#6E6E73]">
              Studio &amp; Support
            </p>

            {onCreateClip && (
              <button
                type="button"
                data-testid="drawer-create-clip-btn"
                onClick={() => {
                  onClose();
                  onCreateClip();
                }}
                className="flex h-11 w-full items-center justify-between rounded-2xl bg-[#1D1D1F] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#323236] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Scissors className="h-4 w-4 text-[#60A5FA]" />
                  <span>Create Clip / Open Studio</span>
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            {onOpenSupport && (
              <button
                type="button"
                data-testid="home-nav-support-btn"
                onClick={() => {
                  onClose();
                  onOpenSupport();
                }}
                className="flex w-full items-center justify-between rounded-2xl border border-black/[0.08] bg-white p-3.5 text-left transition-colors hover:border-[#0071E3]/40 cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3]">
                    <LifeBuoy className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[13px] font-semibold text-[#1D1D1F]">Support &amp; Tickets</p>
                    <p className="text-[11px] text-[#6E6E73]">
                      Open a support ticket or view admin replies
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-[#6E6E73]" />
              </button>
            )}
          </div>

          {/* Section Navigation (when on Home page) */}
          {variant === 'home' && (
            <div className="space-y-1.5">
              <p className="px-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#6E6E73]">
                Explore Features
              </p>
              <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white divide-y divide-black/[0.06]">
                <a
                  href="#framing"
                  onClick={onClose}
                  className="flex items-center justify-between px-3.5 py-2.5 text-[12.5px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#F5F5F7]"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Scissors className="h-3.5 w-3.5 text-[#0071E3]" />
                    <span>Capture &amp; Vertical Framing</span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-[#6E6E73]" />
                </a>
                <a
                  href="#captions"
                  onClick={onClose}
                  className="flex items-center justify-between px-3.5 py-2.5 text-[12.5px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#F5F5F7]"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Sparkles className="h-3.5 w-3.5 text-[#0071E3]" />
                    <span>Kinetic Captions &amp; Audio</span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-[#6E6E73]" />
                </a>
                <a
                  href="#export"
                  onClick={onClose}
                  className="flex items-center justify-between px-3.5 py-2.5 text-[12.5px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#F5F5F7]"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Layers className="h-3.5 w-3.5 text-[#0071E3]" />
                    <span>Multi-Track Timeline &amp; Export</span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-[#6E6E73]" />
                </a>
                <a
                  href="#faq"
                  onClick={onClose}
                  className="flex items-center justify-between px-3.5 py-2.5 text-[12.5px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#F5F5F7]"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <HelpCircle className="h-3.5 w-3.5 text-[#0071E3]" />
                    <span>Frequently Asked Questions</span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-[#6E6E73]" />
                </a>
                {onOpenTerms && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTerms();
                    }}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-[12.5px] font-medium text-[#1D1D1F] transition-colors hover:bg-[#F5F5F7] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <FileText className="h-3.5 w-3.5 text-[#0071E3]" />
                      <span>Terms of Use</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#6E6E73]" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Drawer Footer */}
        <div className="mt-6 border-t border-black/[0.07] pt-3.5 flex items-center justify-between text-[11px] text-[#86868B]">
          <span>ClipStudio Web Suite</span>
          {authUser ? (
            <span className="font-mono-tabular font-semibold text-[#1D1D1F]">{authUser.id}</span>
          ) : (
            <span>v2.5 Studio</span>
          )}
        </div>
      </aside>
    </div>
  );
};
