import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  Film,
  Library,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
  AlertTriangle,
  Sliders,
} from 'lucide-react';
import type {
  AutoClipAspect,
  AutoClipBatchJob,
  AutoClipCreateRequest,
  AutoClipFitMode,
  AutoClipItem,
  AutoClipManualSegmentInput,
  AutoClipSelectionMode,
  AuthUser,
} from '../types/studio';
import { extractYouTubeId } from '../utils/youtube';

interface MyClipsPageProps {
  currentUser: AuthUser | null;
  jobs: AutoClipBatchJob[];
  clips: AutoClipItem[];
  loading: boolean;
  onRefresh: () => void;
  onStartBatch: (req: AutoClipCreateRequest) => Promise<{ ok: boolean; error?: string }>;
  onCancelJob: (jobId: string) => Promise<void>;
  onRetryJob: (jobId: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteJob: (jobId: string) => Promise<void>;
  onDeleteClip: (clipId: string) => Promise<void>;
  onSyncClipAudio: (clipId: string) => Promise<{ ok: boolean; error?: string }>;
  onSyncAllJobAudio: (jobId: string) => Promise<{ ok: boolean; error?: string }>;
  onEditClipInStudio: (clip: AutoClipItem) => void;
  onBackHome: () => void;
  onOpenStudio: () => void;
  onOpenLibrary?: () => void;
  libraryUnreadCount?: number;
  onOpenAuth: () => void;
}

type ClipFilterTab = 'all' | 'ready' | 'processing' | 'needs-audio';

function formatSec(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function parseTimeToSec(raw: string): number {
  const clean = raw.trim();
  if (!clean) return 0;
  if (clean.includes(':')) {
    const parts = clean.split(':').map((p) => Number(p) || 0);
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
  }
  return Math.max(0, Number(clean) || 0);
}

export const MyClipsPage: React.FC<MyClipsPageProps> = ({
  currentUser,
  jobs,
  clips,
  loading,
  onRefresh,
  onStartBatch,
  onCancelJob,
  onRetryJob,
  onDeleteJob,
  onDeleteClip,
  onSyncClipAudio,
  onSyncAllJobAudio,
  onEditClipInStudio,
  onBackHome,
  onOpenStudio,
  onOpenLibrary,
  libraryUnreadCount = 0,
  onOpenAuth,
}) => {
  const [filterTab, setFilterTab] = useState<ClipFilterTab>('all');
  const [showNewBatch, setShowNewBatch] = useState(false);

  // Batch creation form state
  const [ytUrl, setYtUrl] = useState('');
  const [clipCount, setClipCount] = useState<number>(5);
  const [targetDur, setTargetDur] = useState<number>(35);
  const [aspect, setAspect] = useState<AutoClipAspect>('9:16');
  const [fitMode, setFitMode] = useState<AutoClipFitMode>('blur');
  const [selectionMode, setSelectionMode] = useState<AutoClipSelectionMode>('auto');
  const [manualRows, setManualRows] = useState<Array<{ start: string; end: string; label: string }>>([
    { start: '00:15', end: '00:50', label: 'Clip #1' },
    { start: '01:30', end: '02:05', label: 'Clip #2' },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [syncingClipIds, setSyncingClipIds] = useState<Record<string, boolean>>({});
  const [syncingJobIds, setSyncingJobIds] = useState<Record<string, boolean>>({});
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const counts = useMemo(() => {
    const ready = clips.filter((c) => c.status === 'ready').length;
    const processing = clips.filter((c) => c.status === 'queued' || c.status === 'processing').length;
    const needsAudio = clips.filter((c) => c.status === 'ready' && !c.hasAudio).length;
    return { all: clips.length, ready, processing, needsAudio };
  }, [clips]);

  const filteredClips = useMemo(() => {
    switch (filterTab) {
      case 'ready':
        return clips.filter((c) => c.status === 'ready');
      case 'processing':
        return clips.filter((c) => c.status === 'queued' || c.status === 'processing');
      case 'needs-audio':
        return clips.filter((c) => c.status === 'ready' && !c.hasAudio);
      default:
        return clips;
    }
  }, [clips, filterTab]);

  const activeJobs = useMemo(
    () => jobs.filter((j) => j.status === 'queued' || j.status === 'analyzing' || j.status === 'processing'),
    [jobs]
  );

  const handleSubmitBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const id = extractYouTubeId(ytUrl.trim());
    if (!id) {
      setFormError('Paste a valid YouTube link (youtube.com/watch?v=... or youtu.be/...).');
      return;
    }

    let manualSegments: AutoClipManualSegmentInput[] | undefined;
    if (selectionMode === 'manual') {
      manualSegments = manualRows
        .map((r, idx) => ({
          startSec: parseTimeToSec(r.start),
          endSec: parseTimeToSec(r.end),
          label: r.label.trim() || `Clip #${idx + 1}`,
        }))
        .filter((s) => s.endSec > s.startSec + 3);
      if (manualSegments.length === 0) {
        setFormError('Add at least one valid range where End time is after Start time.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await onStartBatch({
        youtubeUrl: ytUrl.trim(),
        clipCount: selectionMode === 'manual' && manualSegments ? manualSegments.length : clipCount,
        targetClipDurationSec: targetDur,
        aspect,
        fitMode,
        selectionMode,
        manualSegments,
      });
      if (!res.ok) {
        setFormError(res.error || 'Could not start Auto-Clipper batch.');
        return;
      }
      setYtUrl('');
      setShowNewBatch(false);
      setActionMessage('Batch started — clips will appear below as each finishes.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncSingle = async (clipId: string) => {
    setSyncingClipIds((prev) => ({ ...prev, [clipId]: true }));
    setActionMessage(null);
    try {
      const res = await onSyncClipAudio(clipId);
      if (!res.ok) {
        setActionMessage(res.error || 'Audio sync failed. Connect YouTube Audio Sync and try again.');
      } else {
        setActionMessage('YouTube audio synced and remuxed onto clip.');
      }
    } finally {
      setSyncingClipIds((prev) => ({ ...prev, [clipId]: false }));
    }
  };

  const handleSyncAll = async (jobId: string) => {
    setSyncingJobIds((prev) => ({ ...prev, [jobId]: true }));
    setActionMessage(null);
    try {
      const res = await onSyncAllJobAudio(jobId);
      if (!res.ok) {
        setActionMessage(res.error || 'Batch audio sync failed.');
      } else {
        setActionMessage('Batch YouTube audio sync finished.');
      }
    } finally {
      setSyncingJobIds((prev) => ({ ...prev, [jobId]: false }));
    }
  };

  return (
    <div
      data-testid="my-clips-page"
      className="min-h-[100dvh] w-full bg-[#F5F5F7] text-[#111214] flex flex-col"
    >
      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-black/[0.08] px-4 sm:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackHome}
            data-testid="my-clips-back-btn"
            className="h-9 px-2.5 rounded-lg border border-black/[0.08] bg-white hover:bg-black/[0.03] text-[12px] font-medium text-[#111214] flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Back</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-[16px] sm:text-[18px] font-semibold tracking-tight text-[#111214] truncate">
              My Clips
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title="Refresh clips"
            aria-label="Refresh clips"
            className="h-9 w-9 rounded-lg border border-black/[0.08] bg-white hover:bg-black/[0.03] flex items-center justify-center text-black/65 cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {onOpenLibrary && (
            <button
              type="button"
              onClick={onOpenLibrary}
              data-testid="my-clips-library-btn"
              className="inline-flex h-9 px-2.5 sm:px-3 rounded-lg border border-black/[0.1] bg-white hover:bg-black/[0.03] text-[12px] font-medium text-[#111214] items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Library className="w-3.5 h-3.5 text-[#0071E3]" />
              <span>Library</span>
              {libraryUnreadCount > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#0071E3] px-1 font-mono-tabular text-[10px] font-bold text-white">
                  {libraryUnreadCount > 9 ? '9+' : libraryUnreadCount}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenStudio}
            className="hidden sm:inline-flex h-9 px-3 rounded-lg border border-black/[0.1] bg-white hover:bg-black/[0.03] text-[12px] font-medium text-[#111214] items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>Studio</span>
          </button>
          <button
            type="button"
            onClick={() => setShowNewBatch((v) => !v)}
            data-testid="my-clips-new-batch-btn"
            aria-label="New Auto-Clip Batch"
            title="New Auto-Clip Batch"
            className="h-9 w-9 rounded-lg bg-[#0071E3] hover:bg-[#0064C9] text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
        {/* Inline Action Feedback */}
        {actionMessage && (
          <div className="px-4 py-2.5 rounded-xl bg-white border border-black/[0.08] flex items-center justify-between gap-3 text-[13px] text-[#111214]">
            <span>{actionMessage}</span>
            <button
              type="button"
              onClick={() => setActionMessage(null)}
              className="text-black/45 hover:text-black cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Guest notice if not signed in */}
        {!currentUser && (
          <div className="px-4 py-3 rounded-xl bg-white border border-black/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="text-[13px] text-black/75">
              Sign in to keep your clips synced across devices. Guest clips stay on this browser.
            </div>
            <button
              type="button"
              onClick={onOpenAuth}
              className="h-8 px-3 rounded-lg bg-[#111214] text-white text-[12px] font-medium hover:bg-black/85 cursor-pointer"
            >
              Sign In
            </button>
          </div>
        )}

        {/* Expandable New Auto-Clip Batch Panel */}
        {showNewBatch && (
          <section
            data-testid="my-clips-batch-form"
            className="rounded-2xl bg-white border border-black/[0.1] p-5 shadow-sm"
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-[16px] font-semibold text-[#111214]">
                  YouTube Auto-Clipper
                </h2>
                <p className="text-[12px] text-black/55 mt-0.5">
                  Automatically finds highlights using YouTube Most Replayed heatmap, chapters, and speech hooks, then renders up to 10 clips in the background.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewBatch(false)}
                className="w-8 h-8 rounded-lg hover:bg-black/[0.05] flex items-center justify-center text-black/55 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitBatch} className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-black/55 mb-1.5">
                  YouTube Video Link
                </label>
                <input
                  type="url"
                  required
                  value={ytUrl}
                  onChange={(e) => setYtUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  data-testid="my-clips-yt-input"
                  className="w-full h-11 px-3.5 rounded-xl border border-black/[0.12] bg-[#FBFBFD] text-[14px] text-[#111214] placeholder:text-black/35 focus:outline-none focus:border-[#0071E3]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Selection Mode */}
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-black/55 mb-1.5">
                    Highlight Selection
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F2F2F5]">
                    <button
                      type="button"
                      onClick={() => setSelectionMode('auto')}
                      className={`h-8 rounded-lg text-[12px] font-medium cursor-pointer transition-colors ${
                        selectionMode === 'auto'
                          ? 'bg-white text-[#111214] shadow-xs'
                          : 'text-black/55 hover:text-black'
                      }`}
                    >
                      Auto
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectionMode('manual')}
                      className={`h-8 rounded-lg text-[12px] font-medium cursor-pointer transition-colors ${
                        selectionMode === 'manual'
                          ? 'bg-white text-[#111214] shadow-xs'
                          : 'text-black/55 hover:text-black'
                      }`}
                    >
                      Timestamps
                    </button>
                  </div>
                </div>

                {/* Clip Count */}
                {selectionMode === 'auto' && (
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-black/55 mb-1.5">
                      Clips to Generate
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[3, 5, 8, 10].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setClipCount(n)}
                          className={`h-10 rounded-xl border text-[13px] font-semibold font-mono-tabular cursor-pointer transition-colors ${
                            clipCount === n
                              ? 'border-[#0071E3] bg-[#0071E3]/10 text-[#0071E3]'
                              : 'border-black/[0.1] bg-white text-black/70 hover:bg-black/[0.02]'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Target Duration */}
                {selectionMode === 'auto' && (
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-black/55 mb-1.5">
                      Clip Length
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[20, 35, 45, 60].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setTargetDur(sec)}
                          className={`h-10 rounded-xl border text-[12px] font-semibold font-mono-tabular cursor-pointer transition-colors ${
                            targetDur === sec
                              ? 'border-[#0071E3] bg-[#0071E3]/10 text-[#0071E3]'
                              : 'border-black/[0.1] bg-white text-black/70 hover:bg-black/[0.02]'
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Aspect + Framing */}
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-black/55 mb-1.5">
                    Format & Framing
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={aspect}
                      onChange={(e) => setAspect(e.target.value as AutoClipAspect)}
                      className="h-10 flex-1 rounded-xl border border-black/[0.12] bg-white px-2.5 text-[12px] font-medium text-[#111214]"
                    >
                      <option value="9:16">9:16 Vertical</option>
                      <option value="4:5">4:5 Feed</option>
                      <option value="1:1">1:1 Square</option>
                      <option value="16:9">16:9 Wide</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setFitMode((m) => (m === 'blur' ? 'crop' : 'blur'))}
                      className="h-10 px-2.5 rounded-xl border border-black/[0.12] bg-white text-[12px] font-medium text-[#111214] hover:bg-black/[0.03] shrink-0 cursor-pointer"
                    >
                      {fitMode === 'blur' ? 'Blur BG' : 'Crop Fill'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Manual Timestamp Rows */}
              {selectionMode === 'manual' && (
                <div className="rounded-xl border border-black/[0.08] bg-[#FBFBFD] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-[#111214]">
                      Timestamp Ranges (up to 10 clips)
                    </span>
                    {manualRows.length < 10 && (
                      <button
                        type="button"
                        onClick={() =>
                          setManualRows((prev) => [
                            ...prev,
                            { start: '02:30', end: '03:05', label: `Clip #${prev.length + 1}` },
                          ])
                        }
                        className="text-[12px] font-semibold text-[#0071E3] hover:underline cursor-pointer"
                      >
                        + Add Range
                      </button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {manualRows.map((row, idx) => (
                      <div key={idx} className="grid grid-cols-[1fr_1fr_1.4fr_auto] gap-2 items-center">
                        <input
                          type="text"
                          value={row.start}
                          onChange={(e) =>
                            setManualRows((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, start: e.target.value } : item))
                            )
                          }
                          placeholder="00:15"
                          className="h-9 px-2.5 rounded-lg border border-black/[0.1] bg-white text-[12px] font-mono-tabular"
                        />
                        <input
                          type="text"
                          value={row.end}
                          onChange={(e) =>
                            setManualRows((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, end: e.target.value } : item))
                            )
                          }
                          placeholder="00:50"
                          className="h-9 px-2.5 rounded-lg border border-black/[0.1] bg-white text-[12px] font-mono-tabular"
                        />
                        <input
                          type="text"
                          value={row.label}
                          onChange={(e) =>
                            setManualRows((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                            )
                          }
                          placeholder={`Clip #${idx + 1}`}
                          className="h-9 px-2.5 rounded-lg border border-black/[0.1] bg-white text-[12px]"
                        />
                        {manualRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setManualRows((prev) => prev.filter((_, i) => i !== idx))}
                            className="w-8 h-8 rounded-lg hover:bg-red-50 text-black/45 hover:text-red-600 flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {formError && (
                <div className="text-[12px] text-red-600 font-medium">{formError}</div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="text-[12px] text-black/50">
                  Clips process automatically in the background. You can close this page and return anytime.
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  data-testid="my-clips-submit-batch-btn"
                  className="h-10 px-5 rounded-xl bg-[#0071E3] hover:bg-[#0064C9] disabled:opacity-50 text-white text-[13px] font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>Generate Clips</span>
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Active & Recent VPS Batch Queue */}
        {jobs.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-semibold uppercase tracking-wider text-black/55">
                CLIPS ({jobs.length})
              </h2>
              {activeJobs.length > 0 && (
                <span className="text-[12px] text-[#0071E3] font-medium flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Working…
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3">
              {jobs.slice(0, 6).map((job) => {
                const total = Math.max(1, job.clips.length || job.clipCount);
                const done = job.completedClips + job.failedClips;
                const pct =
                  job.status === 'completed'
                    ? 100
                    : job.status === 'analyzing'
                      ? 12
                      : Math.min(98, Math.round((done / total) * 100));
                const isRunning =
                  job.status === 'queued' || job.status === 'analyzing' || job.status === 'processing';
                const missingAudioCount = job.clips.filter((c) => c.status === 'ready' && !c.hasAudio).length;

                return (
                  <div
                    key={job.id}
                    data-testid={`autoclip-job-${job.id}`}
                    className="rounded-2xl bg-white border border-black/[0.08] p-4 flex flex-col gap-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {job.sourceThumbnailUrl && (
                          <img
                            src={job.sourceThumbnailUrl}
                            alt=""
                            className="w-16 h-10 rounded-lg object-cover bg-black/5 shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-[#111214] truncate">
                            {job.sourceTitle}
                          </div>
                          <div className="text-[12px] text-black/55 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-tabular">
                            <span>
                              {job.completedClips}/{total} clips ready
                            </span>
                            <span>·</span>
                            <span>{job.aspect}</span>
                            <span>·</span>
                            <span>{job.fitMode === 'blur' ? 'Blur BG' : 'Crop Fill'}</span>
                            {job.detectionSummary && (
                              <>
                                <span>·</span>
                                <span className="font-sans text-black/60">{job.detectionSummary}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                        {!isRunning && (job.status === 'failed' || job.status === 'partial' || job.failedClips > 0) && (
                          <button
                            type="button"
                            onClick={() => void onRetryJob(job.id)}
                            data-testid={`my-clip-retry-job-${job.id}`}
                            className="h-8 px-2.5 rounded-lg bg-[#0071E3] hover:bg-[#0077ED] text-white text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Retry Failed</span>
                          </button>
                        )}
                        {missingAudioCount > 0 && (
                          <button
                            type="button"
                            disabled={Boolean(syncingJobIds[job.id])}
                            onClick={() => handleSyncAll(job.id)}
                            className="h-8 px-2.5 rounded-lg border border-amber-500/30 bg-amber-50 text-amber-800 hover:bg-amber-100 text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            {syncingJobIds[job.id] ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                            <span>Sync All Audio ({missingAudioCount})</span>
                          </button>
                        )}
                        {isRunning ? (
                          <button
                            type="button"
                            onClick={() => onCancelJob(job.id)}
                            className="h-8 px-2.5 rounded-lg border border-black/[0.1] hover:bg-black/[0.04] text-[12px] font-medium text-black/75 cursor-pointer"
                          >
                            Cancel
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onDeleteJob(job.id)}
                            title="Remove batch and its clips"
                            className="h-8 w-8 rounded-lg hover:bg-red-50 text-black/45 hover:text-red-600 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Progress Bar & Status Line */}
                    <div className="space-y-1.5">
                      <div className="h-1.5 w-full rounded-full bg-black/[0.06] overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            job.status === 'failed'
                              ? 'bg-red-500'
                              : job.status === 'completed'
                                ? 'bg-emerald-500'
                                : 'bg-[#0071E3]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[12px] text-black/60">
                        <span className="truncate">{job.statusMessage}</span>
                        <span className="font-mono-tabular shrink-0 ml-2">{pct}%</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Filter Tabs Bar */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.08] pb-3">
            <div className="flex items-center gap-1.5 overflow-x-auto apple-scroll">
              {(
                [
                  { id: 'all', label: `All Clips (${counts.all})` },
                  { id: 'ready', label: `Ready (${counts.ready})` },
                  { id: 'processing', label: `Processing (${counts.processing})` },
                  { id: 'needs-audio', label: `Needs Audio Sync (${counts.needsAudio})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  data-testid={`my-clips-filter-${tab.id}`}
                  className={`h-8 px-3 rounded-lg text-[12px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    filterTab === tab.id
                      ? 'bg-[#111214] text-white'
                      : 'bg-white border border-black/[0.08] text-black/65 hover:text-black'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Clips Grid or Empty State */}
          {filteredClips.length === 0 ? (
            <div
              data-testid="my-clips-empty"
              className="rounded-2xl bg-white border border-black/[0.08] px-6 py-14 text-center flex flex-col items-center justify-center gap-3"
            >
              <div className="w-12 h-12 rounded-2xl bg-[#0071E3]/10 text-[#0071E3] flex items-center justify-center">
                <Film className="w-6 h-6" />
              </div>
              <h3 className="text-[16px] font-semibold text-[#111214]">
                {clips.length === 0 ? 'Generate more Clips' : 'No clips match this filter'}
              </h3>
              {clips.length > 0 && (
                <p className="text-[13px] text-black/55 max-w-md">
                  Switch filter tabs or start a new YouTube Auto-Clipper batch.
                </p>
              )}
              <button
                type="button"
                onClick={() => setShowNewBatch(true)}
                className="mt-1 h-10 px-4 rounded-xl bg-[#0071E3] hover:bg-[#0064C9] text-white text-[13px] font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Generate Clips</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredClips.map((clip) => {
                const isSyncing = Boolean(syncingClipIds[clip.id]);
                const isReady = clip.status === 'ready' && Boolean(clip.streamUrl);
                const isWorking = clip.status === 'queued' || clip.status === 'processing';

                return (
                  <article
                    key={clip.id}
                    data-testid={`my-clip-card-${clip.id}`}
                    className="rounded-2xl bg-white border border-black/[0.08] overflow-hidden flex flex-col"
                  >
                    {/* Preview Area */}
                    <div className="relative aspect-[16/10] bg-[#111214] overflow-hidden flex items-center justify-center">
                      {isReady ? (
                        <video
                          src={clip.streamUrl || undefined}
                          poster={clip.thumbnailUrl || undefined}
                          controls
                          playsInline
                          preload="metadata"
                          className="w-full h-full object-contain bg-black"
                        />
                      ) : (
                        <>
                          {clip.thumbnailUrl && (
                            <img
                              src={clip.thumbnailUrl}
                              alt=""
                              className="w-full h-full object-cover opacity-40"
                            />
                          )}
                          <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center text-white">
                            {isWorking ? (
                              <>
                                <Loader2 className="w-6 h-6 animate-spin text-[#0071E3] mb-2" />
                                <span className="text-[12px] font-medium">
                                  {clip.status === 'processing' ? 'Rendering clip...' : 'Queued in batch...'}
                                </span>
                              </>
                            ) : (
                              <>
                                <AlertTriangle className="w-6 h-6 text-amber-400 mb-2" />
                                <span className="text-[12px] text-white/85 line-clamp-2">
                                  {clip.error || 'Failed to render clip'}
                                </span>
                              </>
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    {/* Metadata & Actions */}
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-[14px] font-semibold text-[#111214] line-clamp-2 leading-snug">
                            #{clip.index} · {clip.title}
                          </h3>
                        </div>

                        <div className="text-[12px] text-black/55 font-mono-tabular flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>
                            {formatSec(clip.startSec)}–{formatSec(clip.endSec)}
                          </span>
                          <span>·</span>
                          <span>{Math.round(clip.durationSec)}s</span>
                          <span>·</span>
                          <span>{clip.aspect}</span>
                          <span>·</span>
                          <span className="font-sans text-black/60">{clip.signalLabel}</span>
                          {clip.fileSizeBytes ? (
                            <>
                              <span>·</span>
                              <span>{formatBytes(clip.fileSizeBytes)}</span>
                            </>
                          ) : null}
                        </div>

                        <div className="flex items-center justify-between text-[11px] pt-0.5">
                          {isReady ? (
                            clip.hasAudio ? (
                              <span className="text-emerald-700 font-medium flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Audio synced
                              </span>
                            ) : (
                              <span className="text-amber-700 font-medium flex items-center gap-1">
                                <VolumeX className="w-3.5 h-3.5" />
                                Needs YouTube audio sync
                              </span>
                            )
                          ) : (
                            <span className="text-black/45 flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              {clip.status}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Action Row */}
                      <div className="pt-2 border-t border-black/[0.06] flex flex-wrap items-center gap-1.5">
                        {isReady && (
                          <button
                            type="button"
                            onClick={() => onEditClipInStudio(clip)}
                            data-testid={`my-clip-edit-${clip.id}`}
                            className="flex-1 h-8 px-2.5 rounded-lg bg-[#111214] hover:bg-black/85 text-white text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Sliders className="w-3.5 h-3.5" />
                            <span>Edit in Studio</span>
                          </button>
                        )}

                        {clip.status === 'failed' && (
                          <button
                            type="button"
                            onClick={() => void onRetryJob(clip.jobId)}
                            data-testid={`my-clip-retry-${clip.id}`}
                            className="flex-1 h-8 px-2.5 rounded-lg bg-[#0071E3] hover:bg-[#0077ED] text-white text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Retry Clip</span>
                          </button>
                        )}

                        {isReady && !clip.hasAudio && (
                          <button
                            type="button"
                            disabled={isSyncing}
                            onClick={() => handleSyncSingle(clip.id)}
                            data-testid={`my-clip-sync-audio-${clip.id}`}
                            className="h-8 px-2.5 rounded-lg border border-amber-500/35 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[12px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            {isSyncing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                            <span>Sync Audio</span>
                          </button>
                        )}

                        {isReady && clip.streamUrl && (
                          <a
                            href={clip.streamUrl}
                            download={`clipstudio-${clip.index}-${clip.youtubeId}.mp4`}
                            title="Download MP4"
                            className="h-8 w-8 rounded-lg border border-black/[0.1] hover:bg-black/[0.04] text-[#111214] flex items-center justify-center"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() => onDeleteClip(clip.id)}
                          title="Delete clip"
                          className="h-8 w-8 rounded-lg border border-black/[0.08] hover:bg-red-50 text-black/45 hover:text-red-600 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
