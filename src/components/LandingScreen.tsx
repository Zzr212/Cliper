import React, { useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, LifeBuoy, Link2, LogOut, Shield, Upload, X } from 'lucide-react';
import type { AuthUser, QueueStatusInfo, VideoSource } from '../types/studio';
import { extractYouTubeId, formatTimecode } from '../utils/youtube';
import { ClipStudioLogo } from './ClipStudioLogo';

export type PendingAuthAction =
  | { kind: 'upload-click' }
  | { kind: 'upload-file'; file: File }
  | { kind: 'youtube-clip'; url: string; startSec: number; endSec: number };

interface LandingScreenProps {
  phase: 'idle' | 'uploading' | 'ready';
  uploadStatus: { pct: number; label: string; queue?: QueueStatusInfo | null } | null;
  uploadingFileName: string | null;
  readySource: VideoSource | null;
  error: string | null;
  onUploadFile: (file: File) => Promise<void>;
  onClipYouTube: (url: string, startSec: number, endSec: number) => void | Promise<void>;
  onEnterStudio: () => void;
  onResetUpload: () => void;
  onCancelUpload?: () => void;
  syncingYtAudio?: boolean;
  onSyncYouTubeAudio?: () => void;
  authUser?: AuthUser | null;
  onRequireAuth?: (action: PendingAuthAction) => boolean;
  onBackHome?: () => void;
  onSignOut?: () => void;
  onOpenSupport?: () => void;
  onOpenAdmin?: () => void;
  autoOpenFilePickerSignal?: number;
}

const ACCEPTED_VIDEO_TYPES =
  'video/*,.mp4,.mov,.mkv,.avi,.webm,.m4v,.flv,.wmv,.3gp,.mts,.ts,.ogv';

export const LandingScreen: React.FC<LandingScreenProps> = ({
  phase,
  uploadStatus,
  uploadingFileName,
  readySource,
  error,
  onUploadFile,
  onClipYouTube,
  onEnterStudio,
  onResetUpload,
  onCancelUpload,
  syncingYtAudio = false,
  onSyncYouTubeAudio,
  authUser = null,
  onRequireAuth,
  onBackHome,
  onSignOut,
  onOpenSupport,
  onOpenAdmin,
  autoOpenFilePickerSignal = 0,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastPickerSignalRef = useRef(0);
  const [showUrlDrawer, setShowUrlDrawer] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [ytValidationError, setYtValidationError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedAccountId, setCopiedAccountId] = useState(false);

  // If user just completed authentication after clicking "Upload video", re-open file picker cleanly
  React.useEffect(() => {
    if (
      autoOpenFilePickerSignal > 0 &&
      autoOpenFilePickerSignal !== lastPickerSignalRef.current &&
      phase === 'idle'
    ) {
      lastPickerSignalRef.current = autoOpenFilePickerSignal;
      const timer = window.setTimeout(() => {
        fileInputRef.current?.click();
      }, 120);
      return () => window.clearTimeout(timer);
    }
  }, [autoOpenFilePickerSignal, phase]);

  const handleUploadButtonClick = () => {
    // onRequireAuth returns true when user is NOT signed in and auth screen was opened
    if (onRequireAuth && onRequireAuth({ kind: 'upload-click' })) {
      return;
    }
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      e.target.value = '';
      if (onRequireAuth && onRequireAuth({ kind: 'upload-file', file })) {
        return;
      }
      void onUploadFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (phase !== 'idle') return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      if (onRequireAuth && onRequireAuth({ kind: 'upload-file', file })) {
        return;
      }
      void onUploadFile(file);
    }
  };

  const handleYouTubeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setYtValidationError(null);

    const videoId = extractYouTubeId(urlDraft);
    if (!videoId) {
      setYtValidationError('Enter a valid YouTube link (youtube.com or youtu.be).');
      return;
    }

    const cleanUrl = urlDraft.trim();
    const defaultStart = 0;
    const defaultEnd = 60;
    if (
      onRequireAuth &&
      onRequireAuth({
        kind: 'youtube-clip',
        url: cleanUrl,
        startSec: defaultStart,
        endSec: defaultEnd,
      })
    ) {
      return;
    }

    void onClipYouTube(cleanUrl, defaultStart, defaultEnd);
  };

  const isQueued = Boolean(uploadStatus?.queue?.waiting);
  const pct = uploadStatus?.pct ?? 12;
  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const strokeOffset = isQueued
    ? ringCircumference * 0.72
    : ringCircumference * (1 - pct / 100);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (phase === 'idle') setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`relative flex h-dvh w-full flex-col items-center justify-center overflow-hidden bg-[#F5F5F7] px-5 text-[#1D1D1F] transition-colors ${
        isDragging ? 'ring-2 ring-inset ring-[#0071E3]' : ''
      }`}
    >
      {/* Subtle Top Bar on Idle Screen */}
      {phase === 'idle' && (onBackHome || authUser || onOpenSupport) && (
        <div className="absolute top-0 inset-x-0 h-14 px-5 sm:px-8 flex items-center justify-between">
          {onBackHome ? (
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Home</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2 text-xs text-[#6E6E73]">
            {onOpenSupport && (
              <button
                type="button"
                onClick={onOpenSupport}
                className="inline-flex items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1D1D1F] hover:border-[#0071E3] cursor-pointer"
              >
                <LifeBuoy className="w-3 h-3 text-[#0071E3]" />
                <span>Support</span>
              </button>
            )}

            {authUser && (
              <>
                <button
                  type="button"
                  data-testid="landing-account-id-badge"
                  onClick={() => {
                    try {
                      void navigator.clipboard?.writeText(authUser.id);
                      setCopiedAccountId(true);
                      window.setTimeout(() => setCopiedAccountId(false), 1400);
                    } catch {
                      // Ignore
                    }
                  }}
                  title="Copy your Account ID"
                  className="inline-flex items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2 py-1 font-mono-tabular text-[11px] font-semibold text-[#1D1D1F] hover:border-[#0071E3] cursor-pointer"
                >
                  <span>ID: {authUser.id}</span>
                  {copiedAccountId ? (
                    <Check className="w-3 h-3 text-[#248A3D]" />
                  ) : (
                    <Copy className="w-3 h-3 text-[#6E6E73]" />
                  )}
                </button>
                <span className="hidden sm:inline font-medium text-[#1D1D1F] max-w-[130px] truncate">
                  {authUser.name}
                </span>
                {authUser.role === 'admin' && onOpenAdmin && (
                  <button
                    type="button"
                    data-testid="landing-admin-btn"
                    onClick={onOpenAdmin}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#0071E3]/30 bg-[#0071E3]/10 px-2 py-1 text-[11px] font-semibold text-[#0071E3] hover:bg-[#0071E3]/15 cursor-pointer"
                  >
                    <Shield className="w-3 h-3" />
                    <span>Admin</span>
                  </button>
                )}
                {onSignOut && (
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex items-center gap-1 text-[#6E6E73] hover:text-[#1D1D1F] transition-colors cursor-pointer"
                    title="Sign out"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Phase 1: Idle Zero-Scroll Landing */}
      {phase === 'idle' && (
        <div className="flex w-full max-w-md flex-col items-center text-center">
          <div className="studio-logo-enter flex flex-col items-center">
            <ClipStudioLogo size={76} className="mb-4 drop-shadow-md" />
            <h1 className="font-ui text-4xl font-bold tracking-tight text-[#1D1D1F] sm:text-6xl">
              ClipStudio
            </h1>
            <div
              aria-hidden="true"
              className="studio-logo-line mt-3 h-[2px] w-16 rounded-full bg-[#0071E3]"
            />
          </div>

          <div className="mt-9 flex w-full flex-col items-center">
            <button
              type="button"
              data-testid="landing-upload-btn"
              onClick={handleUploadButtonClick}
              className="inline-flex h-13 min-w-[220px] items-center justify-center gap-2.5 rounded-full bg-[#0071E3] px-8 text-sm font-semibold text-white shadow-lg shadow-[#0071E3]/20 transition-all hover:bg-[#0077ED] active:scale-[0.97] cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              <span>Upload video</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_VIDEO_TYPES}
              onChange={handleFileChange}
              aria-label="Upload video file"
              className="hidden"
            />

            <button
              type="button"
              data-testid="landing-url-toggle-btn"
              onClick={() => {
                setYtValidationError(null);
                setShowUrlDrawer((v) => !v);
              }}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[#6E6E73] transition-colors hover:text-[#1D1D1F] cursor-pointer"
            >
              <span>or Enter url</span>
            </button>

            {showUrlDrawer && (
              <form
                onSubmit={handleYouTubeSubmit}
                data-testid="youtube-clip-drawer"
                className="mt-3 w-full rounded-2xl border border-black/[0.08] bg-white p-3.5 text-left shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#1D1D1F]">
                    <Link2 className="h-3.5 w-3.5 text-[#0071E3]" />
                    <span>YouTube clip (max 3 min)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowUrlDrawer(false)}
                    aria-label="Close URL input"
                    className="flex h-7 w-7 items-center justify-center rounded-full text-[#6E6E73] hover:bg-black/5 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <input
                  type="url"
                  inputMode="url"
                  value={urlDraft}
                  onChange={(e) => setUrlDraft(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  aria-label="YouTube link"
                  className="mt-2.5 h-10 w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:outline-none"
                />

                <p className="mt-2 text-[11px] leading-relaxed text-[#6E6E73]">
                  Paste a YouTube video link — you&apos;ll pick the exact clip window (up to 3 min) on the full video timeline next.
                </p>

                {(ytValidationError || error) && (
                  <p role="alert" className="mt-2 text-[11px] font-medium text-[#DC2626]">
                    {ytValidationError || error}
                  </p>
                )}

                <button
                  type="submit"
                  data-testid="yt-open-capture-btn"
                  className="mt-3 flex h-10 w-full items-center justify-center rounded-xl bg-[#0071E3] text-xs font-semibold text-white transition-all hover:bg-[#0077ED] active:scale-[0.98] cursor-pointer"
                >
                  Open Take clip tool
                </button>
              </form>
            )}

            {error && !showUrlDrawer && (
              <p
                role="alert"
                className="mt-4 max-w-sm rounded-xl border border-red-500/20 bg-red-500/[0.08] px-3.5 py-2 text-xs font-medium text-[#DC2626]"
              >
                {error}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Phase 2: Animated Upload & Clip Processing Screen with Animated Logo & Queue Mode */}
      {phase === 'uploading' && (
        <>
          <div
            data-testid="upload-loading-screen"
            className="flex w-full max-w-sm flex-col items-center text-center"
          >
            <div className="relative flex h-32 w-32 items-center justify-center">
              <svg
                className={`h-32 w-32 ${isQueued ? 'animate-spin' : '-rotate-90'}`}
                style={isQueued ? { animationDuration: '2.4s' } : undefined}
                viewBox="0 0 104 104"
                aria-hidden="true"
              >
                <circle
                  cx="52"
                  cy="52"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4"
                  className="text-black/[0.08]"
                />
                <circle
                  cx="52"
                  cy="52"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={strokeOffset}
                  className="text-[#0071E3] transition-all duration-300"
                />
              </svg>

              <div className="absolute inset-0 flex items-center justify-center">
                <ClipStudioLogo size={54} />
              </div>
            </div>

            {isQueued && uploadStatus?.queue ? (
              <div data-testid="upload-queue-indicator" className="mt-6 flex flex-col items-center">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#6E6E73]">
                  Queue
                </p>
                <p className="mt-1.5 font-mono-tabular text-3xl font-bold tracking-tight text-[#1D1D1F]">
                  {uploadStatus.queue.position}/{uploadStatus.queue.total}
                </p>
              </div>
            ) : (
              <>
                <p className="mt-5 font-mono-tabular text-2xl font-bold text-[#1D1D1F]">
                  {pct}%
                </p>
                <p className="mt-1.5 font-ui text-sm font-semibold text-[#1D1D1F]">
                  {uploadStatus?.label || 'Processing video...'}
                </p>
                {uploadingFileName && (
                  <p className="mt-1 max-w-[260px] truncate text-xs text-[#6E6E73]">
                    {uploadingFileName}
                  </p>
                )}
              </>
            )}

            {onCancelUpload && (
              <button
                type="button"
                data-testid="cancel-upload-btn"
                onClick={onCancelUpload}
                className="mt-6 inline-flex h-9 items-center justify-center rounded-full border border-black/[0.1] bg-white px-4 text-xs font-semibold text-[#6E6E73] transition-colors hover:bg-black/[0.04] hover:text-[#1D1D1F] cursor-pointer"
              >
                Cancel upload
              </button>
            )}
          </div>

          <p
            data-testid="upload-wait-disclaimer"
            className="absolute bottom-6 inset-x-6 text-center text-[11px] text-[#86868B]"
          >
            This process may take some time depending on video length and server load. Please keep
            this page open.
          </p>
        </>
      )}

      {/* Phase 3: Ready -> Done Button */}
      {phase === 'ready' && readySource && (
        <div
          data-testid="upload-done-screen"
          className="flex w-full max-w-sm flex-col items-center text-center"
        >
          <div className="anim-word-pop relative flex h-24 w-24 items-center justify-center">
            <ClipStudioLogo size={64} />
            <span className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full bg-[#30D158] text-white shadow-md ring-2 ring-[#F5F5F7]">
              <Check className="h-4 w-4" strokeWidth={2.8} />
            </span>
          </div>

          <h2 className="mt-5 font-ui text-xl font-bold tracking-tight text-[#1D1D1F]">
            Video is ready
          </h2>
          <p className="mt-1.5 max-w-[280px] truncate text-xs text-[#6E6E73]">
            {readySource.title} · {formatTimecode(readySource.duration, false)}
          </p>
          {readySource.hasAudio === false && (
            <div
              data-testid="ready-no-audio-warning"
              className="mt-2.5 flex max-w-[310px] flex-col items-center gap-2 rounded-2xl border border-amber-500/25 bg-amber-500/[0.08] px-3.5 py-2.5 text-[11px] leading-snug text-amber-900"
            >
              <p>
                {readySource.youtubeId
                  ? 'No audio track was captured in this recording. Connect YouTube Audio Sync once to attach original sound automatically.'
                  : 'No audio track was captured in this recording. Upload a screen recording that includes sound for audio in ClipStudio and Export.'}
              </p>
              {readySource.youtubeId && onSyncYouTubeAudio && (
                <button
                  type="button"
                  disabled={syncingYtAudio}
                  onClick={onSyncYouTubeAudio}
                  data-testid="ready-sync-yt-audio-btn"
                  className="inline-flex h-8 items-center justify-center rounded-xl bg-[#0071E3] px-3 text-[11px] font-semibold text-white shadow-xs hover:bg-[#0077ED] disabled:opacity-50 cursor-pointer"
                >
                  {syncingYtAudio ? 'Syncing YouTube audio...' : 'Sync YouTube Audio'}
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onEnterStudio}
            className="mt-7 inline-flex h-12 min-w-[180px] items-center justify-center rounded-full bg-[#0071E3] px-8 text-sm font-semibold text-white shadow-lg shadow-[#0071E3]/25 transition-all hover:bg-[#0077ED] active:scale-[0.97] cursor-pointer"
          >
            Done
          </button>

          <button
            type="button"
            onClick={onResetUpload}
            className="mt-3 h-9 px-3 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
          >
            Choose another video
          </button>
        </div>
      )}
    </div>
  );
};
