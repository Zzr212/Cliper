import React, { useRef, useState } from 'react';
import { ArrowLeft, Check, Film, Library, Link2, Loader2, Scissors, Sparkles, Upload, X } from 'lucide-react';
import type {
  AuthUser,
  AutoClipAspect,
  AutoClipCreateRequest,
  AutoClipFitMode,
  AutoClipManualSegmentInput,
  AutoClipSelectionMode,
  QueueStatusInfo,
  VideoSource,
} from '../types/studio';
import { extractYouTubeId, formatTimecode } from '../utils/youtube';
import { ClipStudioLogo } from './ClipStudioLogo';
import { RightMenuDrawer, TopMenuTriggerButton } from './RightMenuDrawer';

export type PendingAuthAction =
  | { kind: 'upload-click' }
  | { kind: 'upload-file'; file: File }
  | { kind: 'youtube-clip'; url: string; startSec: number; endSec: number }
  | { kind: 'youtube-autoclip'; request: AutoClipCreateRequest }
  | { kind: 'my-clips' }
  | { kind: 'library' };

interface LandingScreenProps {
  phase: 'idle' | 'uploading' | 'ready';
  uploadStatus: {
    pct: number;
    label: string;
    queue?: QueueStatusInfo | null;
    uploadedToServer?: boolean;
  } | null;
  uploadingFileName: string | null;
  readySource: VideoSource | null;
  error: string | null;
  onUploadFile: (file: File) => Promise<void>;
  onClipYouTube: (url: string, startSec: number, endSec: number) => void | Promise<void>;
  onStartAutoClipBatch?: (request: AutoClipCreateRequest) => Promise<{ ok: boolean; error?: string }>;
  onOpenMyClips?: () => void;
  onOpenLibrary?: () => void;
  libraryUnreadCount?: number;
  myClipsReadyCount?: number;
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

function parseClockInputToSec(raw: string): number {
  const clean = raw.trim();
  if (!clean) return 0;
  if (clean.includes(':')) {
    const parts = clean.split(':').map((p) => Number(p) || 0);
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
  }
  return Math.max(0, Number(clean) || 0);
}

export const LandingScreen: React.FC<LandingScreenProps> = ({
  phase,
  uploadStatus,
  uploadingFileName,
  readySource,
  error,
  onUploadFile,
  onClipYouTube,
  onStartAutoClipBatch,
  onOpenMyClips,
  onOpenLibrary,
  libraryUnreadCount = 0,
  myClipsReadyCount = 0,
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
  const [ytMode, setYtMode] = useState<'autoclip' | 'manual'>('autoclip');
  const [urlDraft, setUrlDraft] = useState('');
  const [autoClipCount, setAutoClipCount] = useState<number>(5);
  const [autoClipDuration, setAutoClipDuration] = useState<number>(35);
  const [autoClipAspect, setAutoClipAspect] = useState<AutoClipAspect>('9:16');
  const [autoClipFitMode, setAutoClipFitMode] = useState<AutoClipFitMode>('blur');
  const [autoClipSelectionMode, setAutoClipSelectionMode] = useState<AutoClipSelectionMode>('auto');
  const [manualRanges, setManualRanges] = useState<Array<{ start: string; end: string }>>([
    { start: '00:15', end: '00:50' },
    { start: '01:30', end: '02:05' },
  ]);
  const [startingBatch, setStartingBatch] = useState(false);
  const [ytValidationError, setYtValidationError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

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

  const handleYouTubeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setYtValidationError(null);

    const videoId = extractYouTubeId(urlDraft);
    if (!videoId) {
      setYtValidationError('Enter a valid YouTube link (youtube.com or youtu.be).');
      return;
    }

    const cleanUrl = urlDraft.trim();

    if (ytMode === 'autoclip' && onStartAutoClipBatch) {
      let manualSegments: AutoClipManualSegmentInput[] | undefined;
      if (autoClipSelectionMode === 'manual') {
        manualSegments = manualRanges
          .map((r, idx) => ({
            startSec: parseClockInputToSec(r.start),
            endSec: parseClockInputToSec(r.end),
            label: `Clip #${idx + 1}`,
          }))
          .filter((s) => s.endSec > s.startSec + 3);
        if (manualSegments.length === 0) {
          setYtValidationError('Add at least one valid timestamp range where End is after Start.');
          return;
        }
      }

      const request: AutoClipCreateRequest = {
        youtubeUrl: cleanUrl,
        clipCount:
          autoClipSelectionMode === 'manual' && manualSegments ? manualSegments.length : autoClipCount,
        targetClipDurationSec: autoClipDuration,
        aspect: autoClipAspect,
        fitMode: autoClipFitMode,
        selectionMode: autoClipSelectionMode,
        manualSegments,
      };

      if (onRequireAuth && onRequireAuth({ kind: 'youtube-autoclip', request })) {
        return;
      }

      setStartingBatch(true);
      try {
        const res = await onStartAutoClipBatch(request);
        if (!res.ok) {
          setYtValidationError(res.error || 'Could not start Auto-Clipper batch.');
          return;
        }
        setShowUrlDrawer(false);
        setUrlDraft('');
      } finally {
        setStartingBatch(false);
      }
      return;
    }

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
      className={`relative flex min-h-dvh w-full flex-col items-center justify-center overflow-y-auto bg-[#F5F5F7] px-5 py-16 text-[#1D1D1F] transition-colors ${
        isDragging ? 'ring-2 ring-inset ring-[#0071E3]' : ''
      }`}
    >
      {/* Subtle Top Bar on Idle Screen: Home Back Left, My Clips + Menu Icon Top-Right */}
      {phase === 'idle' && (onBackHome || authUser || onOpenSupport || onOpenMyClips) && (
        <>
          <div className="absolute top-0 inset-x-0 h-16 px-5 sm:px-8 flex items-center justify-between">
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

            <div className="flex items-center gap-2">
              {onOpenLibrary && (
                <button
                  type="button"
                  onClick={onOpenLibrary}
                  data-testid="landing-library-btn"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 text-xs font-semibold text-[#1D1D1F] shadow-2xs hover:bg-black/[0.03] transition-colors cursor-pointer"
                >
                  <Library className="h-3.5 w-3.5 text-[#0071E3]" />
                  <span>Library</span>
                  {libraryUnreadCount > 0 && (
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#0071E3] px-1 font-mono-tabular text-[10px] font-bold text-white">
                      {libraryUnreadCount > 9 ? '9+' : libraryUnreadCount}
                    </span>
                  )}
                </button>
              )}
              {onOpenMyClips && (
                <button
                  type="button"
                  onClick={onOpenMyClips}
                  data-testid="landing-my-clips-btn"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 text-xs font-semibold text-[#1D1D1F] shadow-2xs hover:bg-black/[0.03] transition-colors cursor-pointer"
                >
                  <Film className="h-3.5 w-3.5 text-[#0071E3]" />
                  <span>My Clips</span>
                  {myClipsReadyCount > 0 && (
                    <span className="font-mono-tabular text-[11px] text-[#0071E3]">
                      ({myClipsReadyCount})
                    </span>
                  )}
                </button>
              )}
              <TopMenuTriggerButton
                onClick={() => setMenuOpen(true)}
                authUser={authUser}
                extraUnreadCount={libraryUnreadCount}
                testId="top-menu-drawer-btn"
              />
            </div>
          </div>

          <RightMenuDrawer
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
            authUser={authUser}
            onOpenMyClips={onOpenMyClips}
            onOpenLibrary={onOpenLibrary}
            libraryUnreadCount={libraryUnreadCount}
            onOpenAuth={
              onRequireAuth
                ? () => {
                    onRequireAuth({ kind: 'upload-click' });
                  }
                : undefined
            }
            onSignOut={onSignOut}
            onOpenSupport={onOpenSupport}
            onOpenAdmin={onOpenAdmin}
            variant="landing"
          />
        </>
      )}

      {/* Phase 1: Idle Landing */}
      {phase === 'idle' && (
        <div className="flex w-full max-w-lg flex-col items-center text-center">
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
                className="mt-3 w-full rounded-2xl border border-black/[0.08] bg-white p-4 text-left shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#1D1D1F]">
                    <Link2 className="h-3.5 w-3.5 text-[#0071E3]" />
                    <span>YouTube Import Mode</span>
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

                {/* YouTube URL Field */}
                <input
                  type="url"
                  inputMode="url"
                  value={urlDraft}
                  onChange={(e) => setUrlDraft(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  aria-label="YouTube link"
                  data-testid="yt-url-input"
                  className="h-10 w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:outline-none"
                />

                {/* 2-Mode Switcher: VPS Auto-Clipper vs Manual Record */}
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#F2F2F5] p-1">
                  <button
                    type="button"
                    data-testid="yt-mode-autoclip"
                    onClick={() => {
                      setYtMode('autoclip');
                      setYtValidationError(null);
                    }}
                    className={`flex flex-col items-start rounded-lg px-2.5 py-2 text-left transition-all cursor-pointer ${
                      ytMode === 'autoclip'
                        ? 'bg-white text-[#1D1D1F] shadow-xs'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold">
                      <Sparkles className="h-3.5 w-3.5 text-[#0071E3]" />
                      Auto-Clipper
                    </span>
                    <span className="mt-0.5 text-[10px] text-[#6E6E73]">
                      Up to 10 clips · Auto highlights
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="yt-mode-manual"
                    onClick={() => {
                      setYtMode('manual');
                      setYtValidationError(null);
                    }}
                    className={`flex flex-col items-start rounded-lg px-2.5 py-2 text-left transition-all cursor-pointer ${
                      ytMode === 'manual'
                        ? 'bg-white text-[#1D1D1F] shadow-xs'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold">
                      <Scissors className="h-3.5 w-3.5 text-[#1D1D1F]" />
                      Manual Clip
                    </span>
                    <span className="mt-0.5 text-[10px] text-[#6E6E73]">
                      Pick exact moments
                    </span>
                  </button>
                </div>

                {/* Mode 1: VPS Auto-Clipper Config */}
                {ytMode === 'autoclip' ? (
                  <div data-testid="yt-autoclip-options" className="space-y-2.5 pt-0.5">
                    <div className="grid grid-cols-2 gap-2">
                      {/* Selection Mode */}
                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#6E6E73] mb-1">
                          Moments
                        </label>
                        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#F5F5F7] p-0.5">
                          <button
                            type="button"
                            onClick={() => setAutoClipSelectionMode('auto')}
                            className={`h-7 rounded-md text-[11px] font-medium cursor-pointer ${
                              autoClipSelectionMode === 'auto'
                                ? 'bg-white text-[#1D1D1F] shadow-2xs'
                                : 'text-[#6E6E73]'
                            }`}
                          >
                            Auto
                          </button>
                          <button
                            type="button"
                            onClick={() => setAutoClipSelectionMode('manual')}
                            className={`h-7 rounded-md text-[11px] font-medium cursor-pointer ${
                              autoClipSelectionMode === 'manual'
                                ? 'bg-white text-[#1D1D1F] shadow-2xs'
                                : 'text-[#6E6E73]'
                            }`}
                          >
                            Manual
                          </button>
                        </div>
                      </div>

                      {/* Aspect & Framing */}
                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#6E6E73] mb-1">
                          Frame & BG
                        </label>
                        <div className="flex items-center gap-1">
                          <select
                            value={autoClipAspect}
                            onChange={(e) => setAutoClipAspect(e.target.value as AutoClipAspect)}
                            className="h-8 flex-1 rounded-lg border border-black/[0.1] bg-[#F5F5F7] px-2 text-[11px] font-medium text-[#1D1D1F]"
                          >
                            <option value="9:16">9:16</option>
                            <option value="4:5">4:5</option>
                            <option value="1:1">1:1</option>
                            <option value="16:9">16:9</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => setAutoClipFitMode((m) => (m === 'blur' ? 'crop' : 'blur'))}
                            className="h-8 px-2 rounded-lg border border-black/[0.1] bg-[#F5F5F7] text-[11px] font-medium text-[#1D1D1F] shrink-0 cursor-pointer"
                          >
                            {autoClipFitMode === 'blur' ? 'Blur BG' : 'Crop'}
                          </button>
                        </div>
                      </div>
                    </div>

                    {autoClipSelectionMode === 'auto' ? (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#6E6E73] mb-1">
                            Clip Count
                          </label>
                          <div className="grid grid-cols-4 gap-1">
                            {[3, 5, 8, 10].map((n) => (
                              <button
                                key={n}
                                type="button"
                                onClick={() => setAutoClipCount(n)}
                                className={`h-8 rounded-lg border text-[11px] font-semibold font-mono-tabular cursor-pointer ${
                                  autoClipCount === n
                                    ? 'border-[#0071E3] bg-[#0071E3]/10 text-[#0071E3]'
                                    : 'border-black/[0.08] bg-white text-[#6E6E73]'
                                }`}
                              >
                                {n}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#6E6E73] mb-1">
                            Clip Length
                          </label>
                          <div className="grid grid-cols-4 gap-1">
                            {[20, 35, 45, 60].map((sec) => (
                              <button
                                key={sec}
                                type="button"
                                onClick={() => setAutoClipDuration(sec)}
                                className={`h-8 rounded-lg border text-[11px] font-semibold font-mono-tabular cursor-pointer ${
                                  autoClipDuration === sec
                                    ? 'border-[#0071E3] bg-[#0071E3]/10 text-[#0071E3]'
                                    : 'border-black/[0.08] bg-white text-[#6E6E73]'
                                }`}
                              >
                                {sec}s
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5 rounded-xl bg-[#F5F5F7] p-2.5">
                        <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                          <span>Timestamps (Start / End)</span>
                          {manualRanges.length < 10 && (
                            <button
                              type="button"
                              onClick={() =>
                                setManualRanges((prev) => [...prev, { start: '02:30', end: '03:05' }])
                              }
                              className="text-[#0071E3] normal-case cursor-pointer"
                            >
                              + Add range
                            </button>
                          )}
                        </div>
                        {manualRanges.map((row, idx) => (
                          <div key={idx} className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={row.start}
                              onChange={(e) =>
                                setManualRanges((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, start: e.target.value } : r))
                                )
                              }
                              placeholder="00:15"
                              className="h-8 w-full rounded-lg border border-black/[0.08] bg-white px-2 text-[11px] font-mono-tabular"
                            />
                            <span className="text-[11px] text-black/40">–</span>
                            <input
                              type="text"
                              value={row.end}
                              onChange={(e) =>
                                setManualRanges((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, end: e.target.value } : r))
                                )
                              }
                              placeholder="00:50"
                              className="h-8 w-full rounded-lg border border-black/[0.08] bg-white px-2 text-[11px] font-mono-tabular"
                            />
                            {manualRanges.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setManualRanges((prev) => prev.filter((_, i) => i !== idx))}
                                className="h-7 w-7 shrink-0 rounded-md hover:bg-black/5 text-black/45 flex items-center justify-center cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <p className="text-[11px] leading-relaxed text-[#6E6E73]">
                      Automatically detects the best moments, Most Replayed peaks &amp; speech hooks, and saves ready clips to <strong className="text-[#1D1D1F]">My Clips</strong>.
                    </p>
                  </div>
                ) : (
                  <p className="text-[11px] leading-relaxed text-[#6E6E73]">
                    Paste a YouTube link — select one or multiple moments (up to 3 min total) to clip and open directly in Studio.
                  </p>
                )}

                {(ytValidationError || error) && (
                  <p role="alert" className="text-[11px] font-medium text-[#DC2626]">
                    {ytValidationError || error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={startingBatch}
                  data-testid={ytMode === 'autoclip' ? 'yt-start-autoclip-btn' : 'yt-open-capture-btn'}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#0071E3] text-xs font-semibold text-white transition-all hover:bg-[#0077ED] active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                >
                  {startingBatch && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>
                    {ytMode === 'autoclip'
                      ? `Generate ${autoClipSelectionMode === 'manual' ? manualRanges.length : autoClipCount} Clips`
                      : 'Open Clip Selector'}
                  </span>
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
            className={`absolute bottom-6 inset-x-6 text-center text-[11px] font-medium ${
              uploadStatus?.uploadedToServer || isQueued
                ? 'text-emerald-700'
                : 'text-[#86868B]'
            }`}
          >
            {uploadStatus?.uploadedToServer || isQueued
              ? 'Uploaded to server — you can safely leave this page. Processing continues in the background and will open automatically when you return.'
              : 'Uploading your video to the server — please keep this page open until the upload finishes. Once uploaded, server processing continues in the background.'}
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
