import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Check,
  Film,
  Loader2,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  Tv,
  Users,
} from 'lucide-react';
import type {
  AuthUser,
  AutoClipAspect,
  AutoClipCreateRequest,
  AutoClipFitMode,
} from '../types/studio';
import type {
  CreatorNotificationItem,
  CreatorVideoEntry,
  FavoriteYouTubeCreator,
} from '../utils/creatorLibrary';
import { ClipStudioLogo } from './ClipStudioLogo';

interface CreatorLibraryScreenProps {
  authUser: AuthUser | null;
  creators: FavoriteYouTubeCreator[];
  videos: CreatorVideoEntry[];
  notifications: CreatorNotificationItem[];
  loading: boolean;
  refreshing: boolean;
  addingCreator: boolean;
  error: string | null;
  onBack: () => void;
  onOpenMyClips: () => void;
  onOpenAuth: () => void;
  onRefresh: () => Promise<void>;
  onAddCreator: (input: string) => Promise<{ ok: boolean; error?: string }>;
  onUpdateCreator: (
    channelId: string,
    patch: {
      autoClipEnabled?: boolean;
      autoClipCount?: number;
      autoClipAspect?: AutoClipAspect;
      autoClipFitMode?: AutoClipFitMode;
      autoClipDurationSec?: number;
    }
  ) => Promise<void>;
  onRemoveCreator: (channelId: string) => Promise<void>;
  onMarkNotificationsRead: () => Promise<void>;
  onTakeClipFromVideo: (video: CreatorVideoEntry) => void;
  onStartAutoClipFromVideo: (req: AutoClipCreateRequest) => Promise<{ ok: boolean; error?: string }>;
}

const ASPECT_OPTIONS: AutoClipAspect[] = ['9:16', '4:5', '1:1', '16:9'];

function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days < 30) return `${days}d ago`;
  return new Date(timestampMs).toLocaleDateString();
}

function getCreatorInitials(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'YT';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export const CreatorLibraryScreen: React.FC<CreatorLibraryScreenProps> = ({
  authUser,
  creators,
  videos,
  notifications,
  loading,
  refreshing,
  addingCreator,
  error,
  onBack,
  onOpenMyClips,
  onOpenAuth,
  onRefresh,
  onAddCreator,
  onUpdateCreator,
  onRemoveCreator,
  onMarkNotificationsRead,
  onTakeClipFromVideo,
  onStartAutoClipFromVideo,
}) => {
  const [creatorInput, setCreatorInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedChannelId, setSelectedChannelId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedSettingsId, setExpandedSettingsId] = useState<string | null>(null);
  const [startingVideoId, setStartingVideoId] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read),
    [notifications]
  );

  const creatorMap = useMemo(() => {
    const map = new Map<string, FavoriteYouTubeCreator>();
    for (const c of creators) map.set(c.channelId, c);
    return map;
  }, [creators]);

  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return videos.filter((v) => {
      if (selectedChannelId !== 'all' && v.channelId !== selectedChannelId) return false;
      if (
        q &&
        !v.title.toLowerCase().includes(q) &&
        !v.channelTitle.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [videos, selectedChannelId, searchQuery]);

  const handleSubmitCreator = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmed = creatorInput.trim();
    if (!trimmed) {
      setFormError('Paste a YouTube channel URL, @handle, or any video link from that creator.');
      return;
    }
    const res = await onAddCreator(trimmed);
    if (res.ok) {
      setCreatorInput('');
      setActionToast('Creator added to your Library.');
      window.setTimeout(() => setActionToast(null), 2800);
    } else {
      setFormError(res.error || 'Could not find that YouTube channel.');
    }
  };

  const handleQuickAutoClip = async (video: CreatorVideoEntry) => {
    const creator = creatorMap.get(video.channelId);
    setStartingVideoId(video.videoId);
    try {
      const res = await onStartAutoClipFromVideo({
        youtubeUrl: video.url,
        clipCount: creator?.autoClipCount ?? 5,
        targetClipDurationSec: creator?.autoClipDurationSec ?? 35,
        aspect: creator?.autoClipAspect ?? '9:16',
        fitMode: creator?.autoClipFitMode ?? 'blur',
        selectionMode: 'auto',
      });
      if (res.ok) {
        setActionToast(`Auto-Clip started for "${video.title.slice(0, 40)}" — check My Clips.`);
        window.setTimeout(() => setActionToast(null), 3500);
      } else if (res.error) {
        setFormError(res.error);
      }
    } finally {
      setStartingVideoId(null);
    }
  };

  const selectedCreator =
    selectedChannelId === 'all' ? null : creatorMap.get(selectedChannelId) ?? null;

  return (
    <div
      data-testid="creator-library-screen"
      className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] flex flex-col"
    >
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-16 border-b border-black/[0.08] bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex h-full max-w-[1360px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              data-testid="library-back-btn"
              onClick={onBack}
              aria-label="Back"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2.5 min-w-0">
              <ClipStudioLogo size={24} />
              <div className="min-w-0">
                <h1 className="truncate font-ui text-[16px] font-bold tracking-tight text-[#1D1D1F]">
                  Creator Library
                </h1>
                <p className="hidden sm:block truncate text-[11px] text-[#6E6E73]">
                  Follow YouTube creators, get new upload alerts, and auto-clip automatically
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="library-my-clips-btn"
              onClick={onOpenMyClips}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3 text-xs font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Film className="h-3.5 w-3.5 text-[#0071E3]" />
              <span>My Clips</span>
            </button>

            {authUser && (
              <button
                type="button"
                data-testid="library-refresh-btn"
                disabled={refreshing}
                onClick={() => void onRefresh()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0071E3] px-3.5 text-xs font-semibold text-white hover:bg-[#0077ED] disabled:opacity-55 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">
                  {refreshing ? 'Checking...' : 'Check New Videos'}
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-5 sm:px-6 space-y-5">
        {/* Signed-out Gate */}
        {!authUser ? (
          <section className="mx-auto mt-10 max-w-lg rounded-2xl border border-black/[0.08] bg-white p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0071E3]/10 text-[#0071E3]">
              <Users className="h-6 w-6" />
            </div>
            <h2 className="mt-4 font-ui text-lg font-bold tracking-tight text-[#1D1D1F]">
              Build Your Personal Creator Library
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#6E6E73]">
              Sign in to follow your favorite YouTube channels, receive instant notifications when
              new videos drop, grab clips with one click, and enable unattended 1–10 Auto-Clipping.
            </p>
            <button
              type="button"
              data-testid="library-signin-btn"
              onClick={onOpenAuth}
              className="mt-6 inline-flex h-10 items-center justify-center rounded-xl bg-[#0071E3] px-6 text-xs font-semibold text-white hover:bg-[#0077ED] transition-colors cursor-pointer"
            >
              Sign In to Continue
            </button>
          </section>
        ) : (
          <>
            {/* Top Add Creator Bar */}
            <section className="rounded-2xl border border-black/[0.08] bg-white p-4">
              <form
                data-testid="add-creator-form"
                onSubmit={handleSubmitCreator}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <div className="relative flex-1">
                  <Tv className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#86868B]" />
                  <input
                    type="text"
                    data-testid="add-creator-input"
                    value={creatorInput}
                    onChange={(e) => {
                      setCreatorInput(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="Add YouTube creator: paste @handle, channel URL, or any video link..."
                    disabled={addingCreator}
                    className="h-10 w-full rounded-xl border border-black/[0.12] bg-[#F9F9FB] pl-9 pr-3 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="add-creator-submit-btn"
                  disabled={addingCreator}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#1D1D1F] px-5 text-xs font-semibold text-white hover:bg-[#0071E3] disabled:opacity-55 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {addingCreator ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Adding Creator...</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      <span>Follow Creator</span>
                    </>
                  )}
                </button>
              </form>

              {(formError || error) && (
                <p
                  role="alert"
                  className="mt-2.5 rounded-xl border border-red-500/20 bg-red-500/[0.07] px-3 py-2 text-xs font-medium text-[#DC2626]"
                >
                  {formError || error}
                </p>
              )}

              {actionToast && (
                <p
                  role="status"
                  className="mt-2.5 flex items-center gap-1.5 rounded-xl border border-[#16A34A]/25 bg-[#16A34A]/[0.08] px-3 py-2 text-xs font-medium text-[#15803D]"
                >
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span>{actionToast}</span>
                </p>
              )}
            </section>

            {/* Unread New-Upload Notifications Banner */}
            {unreadNotifications.length > 0 && (
              <section
                data-testid="library-notifications-banner"
                className="rounded-2xl border border-[#0071E3]/25 bg-white p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-black/[0.06]">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0071E3]/10 text-[#0071E3]">
                      <Bell className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <h2 className="text-xs font-bold text-[#1D1D1F]">
                        {unreadNotifications.length} New Upload
                        {unreadNotifications.length === 1 ? '' : 's'} from Your Creators
                      </h2>
                      <p className="text-[11px] text-[#6E6E73]">
                        Click Take Clip to open straight in the clipper, or inspect automated clips
                        in My Clips
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="library-mark-read-btn"
                    onClick={() => void onMarkNotificationsRead()}
                    className="text-xs font-semibold text-[#0071E3] hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                </div>

                <div className="mt-3 divide-y divide-black/[0.05]">
                  {unreadNotifications.slice(0, 5).map((notif) => (
                    <div
                      key={notif.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <img
                          src={notif.thumbnailUrl}
                          alt={notif.videoTitle}
                          className="h-11 w-20 shrink-0 rounded-lg object-cover bg-black/5"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-[#1D1D1F]">
                            {notif.videoTitle}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#6E6E73]">
                            <span className="font-semibold text-[#1D1D1F]">
                              {notif.channelTitle}
                            </span>{' '}
                            ·{' '}
                            <span className="font-mono-tabular">
                              {formatRelativeTime(notif.publishedAt)}
                            </span>
                            {notif.autoClipJobId && (
                              <span className="ml-2 font-semibold text-[#16A34A]">
                                · Auto-Clip ({notif.autoClipCount ?? 5} clips) started
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onTakeClipFromVideo({
                            videoId: notif.videoId,
                            channelId: notif.channelId,
                            channelTitle: notif.channelTitle,
                            title: notif.videoTitle,
                            url: notif.videoUrl,
                            thumbnailUrl: notif.thumbnailUrl,
                            publishedAt: notif.publishedAt,
                          })
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0071E3] px-3 text-[11.5px] font-semibold text-white hover:bg-[#0077ED] cursor-pointer shrink-0"
                      >
                        <Scissors className="h-3 w-3" />
                        <span>Take Clip</span>
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Main 2-Column Workspace: Creators Sidebar + Latest Videos Feed */}
            <div className="grid grid-cols-1 lg:grid-cols-[310px_minmax(0,1fr)] gap-5 items-start">
              {/* Left Sidebar: Followed YouTube Creators & Auto-Clip Rules */}
              <aside
                aria-label="Favorite Creators"
                className="rounded-2xl border border-black/[0.08] bg-white overflow-hidden"
              >
                <div className="flex items-center justify-between border-b border-black/[0.06] px-4 py-3">
                  <span className="text-xs font-bold tracking-tight text-[#1D1D1F]">
                    Favorite Creators
                  </span>
                  <span className="font-mono-tabular text-[11px] font-semibold text-[#6E6E73]">
                    {creators.length}
                  </span>
                </div>

                {loading && creators.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#6E6E73]">
                    Loading followed creators...
                  </div>
                ) : creators.length === 0 ? (
                  <div className="p-6 text-center">
                    <p className="text-xs font-semibold text-[#1D1D1F]">No creators followed yet</p>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-[#6E6E73]">
                      Paste any YouTube channel link or @handle above to track new uploads and
                      automate clipping.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-black/[0.06]">
                    <button
                      type="button"
                      onClick={() => setSelectedChannelId('all')}
                      className={`flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold transition-colors cursor-pointer ${
                        selectedChannelId === 'all'
                          ? 'bg-[#0071E3]/[0.07] text-[#0071E3]'
                          : 'text-[#1D1D1F] hover:bg-[#F9F9FB]'
                      }`}
                    >
                      <span>All Followed Creators</span>
                      <span className="font-mono-tabular text-[11px]">{videos.length}</span>
                    </button>

                    {creators.map((creator) => {
                      const isSelected = selectedChannelId === creator.channelId;
                      const isExpanded = expandedSettingsId === creator.channelId;
                      const creatorVideoCount = videos.filter(
                        (v) => v.channelId === creator.channelId
                      ).length;

                      return (
                        <div
                          key={creator.channelId}
                          data-testid={`library-creator-${creator.channelId}`}
                          className={isSelected ? 'bg-[#0071E3]/[0.04]' : 'bg-white'}
                        >
                          <div className="flex items-center gap-2.5 px-4 py-3">
                            <button
                              type="button"
                              onClick={() => setSelectedChannelId(creator.channelId)}
                              className="flex flex-1 items-center gap-2.5 min-w-0 text-left cursor-pointer"
                            >
                              {creator.avatarUrl ? (
                                <img
                                  src={creator.avatarUrl}
                                  alt={creator.title}
                                  className="h-9 w-9 shrink-0 rounded-full object-cover border border-black/[0.08]"
                                />
                              ) : (
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1D1D1F] text-[11px] font-bold text-white">
                                  {getCreatorInitials(creator.title)}
                                </span>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-bold text-[#1D1D1F]">
                                  {creator.title}
                                </p>
                                <p className="truncate font-mono-tabular text-[10.5px] text-[#6E6E73]">
                                  {creator.handle || 'YouTube'} · {creatorVideoCount} videos
                                </p>
                              </div>
                            </button>

                            <button
                              type="button"
                              data-testid={`creator-autoclip-toggle-${creator.channelId}`}
                              onClick={() =>
                                void onUpdateCreator(creator.channelId, {
                                  autoClipEnabled: !creator.autoClipEnabled,
                                })
                              }
                              title="Automatically generate clips whenever this creator uploads a new video"
                              className={`shrink-0 rounded-lg border px-2 py-1 text-[10.5px] font-bold transition-colors cursor-pointer ${
                                creator.autoClipEnabled
                                  ? 'border-[#16A34A]/35 bg-[#16A34A]/10 text-[#15803D]'
                                  : 'border-black/[0.1] bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F]'
                              }`}
                            >
                              {creator.autoClipEnabled
                                ? `Auto · ${creator.autoClipCount}`
                                : 'Auto OFF'}
                            </button>
                          </div>

                          {/* Compact Auto-Clip Rule Row */}
                          <div className="flex items-center justify-between px-4 pb-2.5 text-[11px] text-[#6E6E73]">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSettingsId(isExpanded ? null : creator.channelId)
                              }
                              className="inline-flex items-center gap-1 font-semibold text-[#0071E3] hover:underline cursor-pointer"
                            >
                              <Sparkles className="h-3 w-3" />
                              <span>
                                {isExpanded ? 'Hide Auto-Clip Settings' : 'Auto-Clip Rules (1–10)'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => void onRemoveCreator(creator.channelId)}
                              aria-label={`Remove ${creator.title}`}
                              className="inline-flex items-center gap-1 text-[#86868B] hover:text-[#DC2626] cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>

                          {isExpanded && (
                            <div
                              data-testid={`creator-settings-${creator.channelId}`}
                              className="border-t border-black/[0.06] bg-[#FAFAFC] px-4 py-3 space-y-2.5"
                            >
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-semibold text-[#1D1D1F]">
                                  Auto-clip new uploads
                                </span>
                                <input
                                  type="checkbox"
                                  checked={creator.autoClipEnabled}
                                  onChange={(e) =>
                                    void onUpdateCreator(creator.channelId, {
                                      autoClipEnabled: e.target.checked,
                                    })
                                  }
                                  aria-label={`Enable auto-clip for ${creator.title}`}
                                  className="h-4 w-4 accent-[#0071E3] cursor-pointer"
                                />
                              </div>

                              <label className="block text-[11px]">
                                <div className="flex justify-between font-medium text-[#6E6E73] mb-1">
                                  <span>Clips per new video</span>
                                  <span className="font-mono-tabular font-bold text-[#1D1D1F]">
                                    {creator.autoClipCount} clip
                                    {creator.autoClipCount === 1 ? '' : 's'}
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={1}
                                  max={10}
                                  step={1}
                                  value={creator.autoClipCount}
                                  onChange={(e) =>
                                    void onUpdateCreator(creator.channelId, {
                                      autoClipCount: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-[#0071E3]"
                                />
                              </label>

                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-medium text-[#6E6E73]">Format</span>
                                <div className="flex items-center gap-1">
                                  {ASPECT_OPTIONS.map((asp) => (
                                    <button
                                      key={asp}
                                      type="button"
                                      onClick={() =>
                                        void onUpdateCreator(creator.channelId, {
                                          autoClipAspect: asp,
                                        })
                                      }
                                      className={`rounded-md px-2 py-0.5 font-mono-tabular text-[10.5px] font-bold cursor-pointer ${
                                        creator.autoClipAspect === asp
                                          ? 'bg-[#1D1D1F] text-white'
                                          : 'border border-black/[0.1] bg-white text-[#6E6E73]'
                                      }`}
                                    >
                                      {asp}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <p className="text-[10.5px] leading-snug text-[#6E6E73]">
                                When enabled, the server checks automatically in the background and
                                sends finished highlight clips straight to My Clips without you
                                being online.
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </aside>

              {/* Right Main Feed: Latest Uploads from Favorite Creators */}
              <section aria-label="Latest Creator Videos" className="space-y-3.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div>
                    <h2 className="font-ui text-[15px] font-bold tracking-tight text-[#1D1D1F]">
                      {selectedCreator ? selectedCreator.title : 'Latest Creator Uploads'}
                    </h2>
                    <p className="font-mono-tabular text-[11px] text-[#6E6E73]">
                      {filteredVideos.length} video{filteredVideos.length === 1 ? '' : 's'} ready to
                      clip directly
                    </p>
                  </div>

                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B]" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter videos..."
                      className="h-9 w-full rounded-xl border border-black/[0.1] bg-white pl-8 pr-3 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:outline-none"
                    />
                  </div>
                </div>

                {filteredVideos.length === 0 ? (
                  <div className="rounded-2xl border border-black/[0.08] bg-white px-6 py-12 text-center">
                    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F5F5F7] text-[#6E6E73]">
                      <Tv className="h-5 w-5" />
                    </div>
                    <h3 className="mt-3 text-sm font-bold text-[#1D1D1F]">
                      {creators.length === 0
                        ? 'Your creator feed is waiting'
                        : 'No videos match your filter'}
                    </h3>
                    <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#6E6E73]">
                      {creators.length === 0
                        ? 'Follow your favorite YouTube channels above. Their newest uploads appear right here so you can take clips or auto-clip in one click.'
                        : 'Clear your search filter or click Check New Videos to refresh creator feeds.'}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredVideos.map((video) => {
                      const creator = creatorMap.get(video.channelId);
                      const isStarting = startingVideoId === video.videoId;
                      return (
                        <article
                          key={video.videoId}
                          data-testid={`library-video-card-${video.videoId}`}
                          className="flex flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-white transition-colors hover:border-black/[0.18]"
                        >
                          <div className="relative aspect-video w-full overflow-hidden bg-black/10">
                            <img
                              src={video.thumbnailUrl}
                              alt={video.title}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                            {video.isNew && (
                              <span className="absolute left-2.5 top-2.5 rounded-md bg-[#0071E3] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                                New
                              </span>
                            )}
                          </div>

                          <div className="flex flex-1 flex-col justify-between p-3.5 gap-3">
                            <div>
                              <h3 className="line-clamp-2 text-[13px] font-bold leading-snug text-[#1D1D1F]">
                                {video.title}
                              </h3>
                              <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#6E6E73]">
                                <span className="truncate font-medium text-[#1D1D1F]">
                                  {video.channelTitle}
                                </span>
                                <span className="shrink-0 font-mono-tabular">
                                  {formatRelativeTime(video.publishedAt)}
                                </span>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-black/[0.06]">
                              <button
                                type="button"
                                data-testid={`library-take-clip-${video.videoId}`}
                                onClick={() => onTakeClipFromVideo(video)}
                                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl bg-[#0071E3] px-2.5 text-[11.5px] font-semibold text-white hover:bg-[#0077ED] transition-colors cursor-pointer"
                              >
                                <Scissors className="h-3.5 w-3.5" />
                                <span>Take Clip</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`library-autoclip-${video.videoId}`}
                                disabled={isStarting}
                                onClick={() => void handleQuickAutoClip(video)}
                                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-2.5 text-[11.5px] font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                {isStarting ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Sparkles className="h-3.5 w-3.5 text-[#0071E3]" />
                                )}
                                <span>Auto-Clip ({creator?.autoClipCount ?? 5})</span>
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
};
