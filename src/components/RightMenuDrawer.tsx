import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Bell, Check, Copy, Shield, X } from 'lucide-react';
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
  onOpenMyClips?: () => void;
  onOpenLibrary?: () => void;
  libraryUnreadCount?: number;
  onOpenTerms?: () => void;
  onMarkMessagesRead?: () => void;
  variant?: 'home' | 'landing';
}

export const TopMenuTriggerButton: React.FC<{
  onClick: () => void;
  authUser: AuthUser | null;
  extraUnreadCount?: number;
  testId?: string;
}> = ({ onClick, authUser, extraUnreadCount = 0, testId = 'top-menu-drawer-btn' }) => {
  const isAdmin = authUser?.role === 'admin';
  const unreadMessagesCount =
    (authUser?.messages?.filter((m) => !m.read).length ?? 0) + Math.max(0, extraUnreadCount);

  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      aria-label="Open menu"
      title={authUser ? `${authUser.name} (${authUser.id}) — Menu` : 'Open menu'}
      className="group relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-black/[0.08] bg-white/90 backdrop-blur-md transition-all duration-200 hover:border-[#1D1D1F] hover:bg-white active:scale-[0.96] cursor-pointer"
    >
      {/* Pure CSS Architectural Minimal 2-Line Menu Icon */}
      <span
        aria-hidden="true"
        className="flex w-[16px] flex-col items-end justify-center gap-[5px]"
      >
        <span className="block h-[1.5px] w-[16px] bg-[#1D1D1F] transition-all duration-200 group-hover:w-[12px]" />
        <span className="block h-[1.5px] w-[11px] bg-[#1D1D1F] transition-all duration-200 group-hover:w-[16px]" />
      </span>

      {/* Unread message badge or signed-in indicator */}
      {unreadMessagesCount > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#0071E3] px-1 font-mono-tabular text-[9px] font-bold text-white ring-2 ring-[#F5F5F7]"
        >
          {unreadMessagesCount}
        </span>
      ) : (
        authUser && (
          <span
            aria-hidden="true"
            className={`absolute right-0 top-0 h-2.5 w-2.5 rounded-full ring-2 ring-[#F5F5F7] ${
              isAdmin ? 'bg-[#0071E3]' : 'bg-[#1D1D1F]'
            }`}
          />
        )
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
  onOpenMyClips,
  onOpenLibrary,
  libraryUnreadCount = 0,
  onOpenTerms,
  onMarkMessagesRead,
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

  const accountBadgeTestId =
    variant === 'landing' ? 'landing-account-id-badge' : 'home-account-id-badge';
  const adminBtnTestId = variant === 'landing' ? 'landing-admin-btn' : 'home-admin-btn';
  const messages = authUser?.messages ?? [];
  const unreadCount = messages.filter((m) => !m.read).length;

  return (
    <div
      className="fixed inset-0 z-[115] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="ClipStudio Navigation Menu"
      data-testid="right-menu-drawer"
    >
      {/* Clean Subtle Backdrop */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 bg-black/25 backdrop-blur-[2px] transition-opacity"
      />

      {/* Ultra-Clean Minimal Modern Slide-Over Panel (Frameless Editorial Layout) */}
      <aside className="relative z-[120] flex h-dvh w-full max-w-[380px] flex-col justify-between overflow-y-auto border-l border-black/[0.08] bg-white px-7 py-7 text-[#1D1D1F] shadow-[-20px_0_60px_rgba(0,0,0,0.08)]">
        <div>
          {/* Minimal Top Header */}
          <div className="flex items-center justify-between pb-6 border-b border-black/[0.06]">
            <div className="flex items-center gap-2.5">
              <ClipStudioLogo size={22} />
              <span className="font-ui text-[14px] font-bold tracking-tight text-[#1D1D1F]">
                ClipStudio
              </span>
            </div>

            <button
              type="button"
              data-testid="close-menu-drawer-btn"
              onClick={onClose}
              aria-label="Close menu"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#6E6E73] transition-colors hover:bg-black/[0.05] hover:text-[#1D1D1F] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Primary Architectural Navigation List */}
          <nav aria-label="Menu navigation" className="mt-2 divide-y divide-black/[0.06]">
            {onCreateClip && (
              <button
                type="button"
                data-testid="drawer-create-clip-btn"
                onClick={() => {
                  onClose();
                  onCreateClip();
                }}
                className="group flex w-full items-center justify-between py-4 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-baseline gap-3.5">
                  <span className="font-mono-tabular text-[11px] font-medium text-[#86868B]">
                    01
                  </span>
                  <span className="font-ui text-[19px] font-bold tracking-tight text-[#1D1D1F] transition-colors group-hover:text-[#0071E3]">
                    Open Studio
                  </span>
                </div>
                <ArrowUpRight className="h-4 w-4 text-[#86868B] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#0071E3]" />
              </button>
            )}

            {onOpenMyClips && (
              <button
                type="button"
                data-testid="drawer-my-clips-btn"
                onClick={() => {
                  onClose();
                  onOpenMyClips();
                }}
                className="group flex w-full items-center justify-between py-4 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-baseline gap-3.5">
                  <span className="font-mono-tabular text-[11px] font-medium text-[#86868B]">
                    02
                  </span>
                  <div>
                    <span className="font-ui text-[19px] font-bold tracking-tight text-[#1D1D1F] transition-colors group-hover:text-[#0071E3]">
                      My Clips
                    </span>
                    <p className="mt-0.5 text-[11.5px] text-[#86868B]">
                      Auto-clips &amp; ready exports
                    </p>
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-[#86868B] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#0071E3]" />
              </button>
            )}

            {onOpenLibrary && (
              <button
                type="button"
                data-testid="drawer-library-btn"
                onClick={() => {
                  onClose();
                  onOpenLibrary();
                }}
                className="group flex w-full items-center justify-between py-4 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-baseline gap-3.5">
                  <span className="font-mono-tabular text-[11px] font-medium text-[#86868B]">
                    03
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-ui text-[19px] font-bold tracking-tight text-[#1D1D1F] transition-colors group-hover:text-[#0071E3]">
                        Library
                      </span>
                      {libraryUnreadCount > 0 && (
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0071E3] px-1.5 font-mono-tabular text-[10px] font-bold text-white">
                          {libraryUnreadCount > 9 ? '9+' : libraryUnreadCount}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-[#86868B]">
                      Favorite YouTube creators &amp; auto-clip alerts
                    </p>
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-[#86868B] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#0071E3]" />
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
                className="group flex w-full items-center justify-between py-4 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-baseline gap-3.5">
                  <span className="font-mono-tabular text-[11px] font-medium text-[#86868B]">
                    04
                  </span>
                  <div>
                    <span className="font-ui text-[19px] font-bold tracking-tight text-[#1D1D1F] transition-colors group-hover:text-[#0071E3]">
                      Support &amp; Tickets
                    </span>
                    <p className="mt-0.5 text-[11.5px] text-[#86868B]">
                      Direct assistance &amp; ticket status
                    </p>
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-[#86868B] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#0071E3]" />
              </button>
            )}

            {variant === 'home' && (
              <>
                <a
                  href="#showcase"
                  onClick={onClose}
                  className="group flex w-full items-center justify-between py-4 text-left transition-colors"
                >
                  <div className="flex items-baseline gap-3.5">
                    <span className="font-mono-tabular text-[11px] font-medium text-[#86868B]">
                      05
                    </span>
                    <span className="font-ui text-[19px] font-bold tracking-tight text-[#1D1D1F] transition-colors group-hover:text-[#0071E3]">
                      Resolutions &amp; Tools
                    </span>
                  </div>
                  <ArrowUpRight className="h-4 w-4 text-[#86868B] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#0071E3]" />
                </a>

                <a
                  href="#workflow"
                  onClick={onClose}
                  className="group flex w-full items-center justify-between py-4 text-left transition-colors"
                >
                  <div className="flex items-baseline gap-3.5">
                    <span className="font-mono-tabular text-[11px] font-medium text-[#86868B]">
                      06
                    </span>
                    <span className="font-ui text-[19px] font-bold tracking-tight text-[#1D1D1F] transition-colors group-hover:text-[#0071E3]">
                      Workflow &amp; FAQ
                    </span>
                  </div>
                  <ArrowUpRight className="h-4 w-4 text-[#86868B] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#0071E3]" />
                </a>
              </>
            )}

            {authUser?.role === 'admin' && onOpenAdmin && (
              <button
                type="button"
                data-testid={adminBtnTestId}
                onClick={() => {
                  onClose();
                  onOpenAdmin();
                }}
                className="group flex w-full items-center justify-between py-4 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-baseline gap-3.5">
                  <span className="font-mono-tabular text-[11px] font-semibold text-[#0071E3]">
                    07
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-ui text-[19px] font-bold tracking-tight text-[#0071E3]">
                      Admin Console
                    </span>
                    <Shield className="h-3.5 w-3.5 text-[#0071E3]" />
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-[#0071E3] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </button>
            )}
          </nav>

          {/* Direct Administrator Messages Inbox (if Admin sent messages to this user) */}
          {authUser && messages.length > 0 && (
            <div
              data-testid="drawer-admin-messages"
              className="mt-6 border-t border-black/[0.06] pt-5"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1D1D1F]">
                  <Bell className="h-3 w-3 text-[#0071E3]" />
                  <span>Messages ({messages.length})</span>
                </span>
                {unreadCount > 0 && onMarkMessagesRead && (
                  <button
                    type="button"
                    onClick={onMarkMessagesRead}
                    className="text-[11px] font-semibold text-[#0071E3] hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-40 space-y-2.5 overflow-y-auto pr-1 apple-scroll">
                {messages.slice(0, 5).map((m) => (
                  <div
                    key={m.id}
                    className={`border-l-2 pl-3 py-1 ${
                      m.read ? 'border-black/15' : 'border-[#0071E3]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[12px] font-bold text-[#1D1D1F]">{m.title}</p>
                      <span className="font-mono-tabular text-[10px] text-[#86868B]">
                        {new Date(m.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#6E6E73]">
                      {m.body}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Minimal Bottom Account & Legal Strip */}
        <div className="mt-8 border-t border-black/[0.08] pt-6">
          {authUser ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-ui text-[15px] font-bold text-[#1D1D1F]">
                    {authUser.name}
                  </p>
                  <p className="truncate text-[12px] text-[#86868B]">{authUser.email}</p>
                </div>

                {/* Minimal Monospace Account ID Button */}
                <button
                  type="button"
                  data-testid={accountBadgeTestId}
                  onClick={handleCopyAccountId}
                  title="Copy Account ID"
                  className="inline-flex shrink-0 items-center gap-1.5 border-b border-black/20 pb-0.5 font-mono-tabular text-[12px] font-bold text-[#1D1D1F] transition-colors hover:border-[#0071E3] hover:text-[#0071E3] cursor-pointer"
                >
                  <span>{authUser.id}</span>
                  {copiedId ? (
                    <Check className="h-3 w-3 text-[#16A34A]" />
                  ) : (
                    <Copy className="h-3 w-3 text-[#86868B]" />
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between pt-2 text-[12px]">
                {onOpenTerms ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTerms();
                    }}
                    className="text-[#86868B] transition-colors hover:text-[#1D1D1F] cursor-pointer"
                  >
                    Terms of Use
                  </button>
                ) : (
                  <span className="text-[#86868B]">ClipStudio</span>
                )}

                {onSignOut && (
                  <button
                    type="button"
                    data-testid="drawer-signout-btn"
                    onClick={() => {
                      onClose();
                      onSignOut();
                    }}
                    className="font-semibold text-[#1D1D1F] transition-colors hover:text-[#DC2626] cursor-pointer"
                  >
                    Sign out
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-[12.5px] leading-relaxed text-[#6E6E73]">
                Sign in to access your personal Account ID, sync YouTube audio, and manage support
                tickets.
              </p>

              {onOpenAuth && (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    data-testid="drawer-signin-btn"
                    onClick={() => {
                      onClose();
                      onOpenAuth('login');
                    }}
                    className="h-10 border border-black/[0.14] bg-white text-[12.5px] font-semibold text-[#1D1D1F] transition-colors hover:border-[#1D1D1F] cursor-pointer"
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    data-testid="drawer-signup-btn"
                    onClick={() => {
                      onClose();
                      onOpenAuth('register');
                    }}
                    className="h-10 bg-[#1D1D1F] text-[12.5px] font-semibold text-white transition-colors hover:bg-[#0071E3] cursor-pointer"
                  >
                    Create account
                  </button>
                </div>
              )}

              {onOpenTerms && (
                <div className="pt-1 flex justify-between text-[11.5px] text-[#86868B]">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTerms();
                    }}
                    className="hover:text-[#1D1D1F] transition-colors cursor-pointer"
                  >
                    Terms of Use
                  </button>
                  <span>clipperbalkan.com</span>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
