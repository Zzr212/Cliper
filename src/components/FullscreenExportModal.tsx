import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, FileText, Film, X } from 'lucide-react';
import type {
  ExportFormat,
  ExportQuality,
  ExportSettings,
  TimeRange,
} from '../types/studio';
import { computeExportDimensions, PLATFORM_SPECS } from '../utils/captionTiming';
import type { ExportProgressInfo } from '../utils/canvasExporter';
import { formatTimecode } from '../utils/youtube';
import { ClipStudioLogo } from './ClipStudioLogo';

interface FullscreenExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  videoTitle: string;
  timeRange: TimeRange;
  captionCount: number;
  settings: ExportSettings;
  onChangeSettings: (next: ExportSettings) => void;
  canExportVideo: boolean;
  hasSourceAudio?: boolean;
  extraAudioCount?: number;
  hasCaptions: boolean;
  exporting: boolean;
  progress: ExportProgressInfo | null;
  exportError: string | null;
  downloadResult: {
    url: string;
    filename: string;
    audioStatus?: 'included' | 'missing';
    backgroundResumed?: boolean;
  } | null;
  onStartExport: () => Promise<void>;
  onCancelExport?: () => void;
  onDownloadSrt: () => void;
  onDownloadResultClick?: () => Promise<void> | void;
  backgroundSupported?: boolean;
}

const QUALITIES: { id: ExportQuality; label: string; desc: string }[] = [
  { id: '1080p', label: 'Full HD', desc: 'Recommended for social (1080p)' },
  { id: '720p', label: 'HD Ready', desc: 'Faster export & smaller file (720p)' },
  { id: '480p', label: 'Compact', desc: 'Fastest preview export (480p)' },
];

const FORMATS: { id: ExportFormat; label: string; note: string }[] = [
  { id: 'mp4', label: 'MP4', note: 'H.264 universal' },
  { id: 'mov', label: 'MOV', note: 'QuickTime / Apple' },
  { id: 'webm', label: 'WebM', note: 'Web optimized' },
];

export const FullscreenExportModal: React.FC<FullscreenExportModalProps> = ({
  isOpen,
  onClose,
  videoTitle,
  timeRange,
  captionCount,
  settings,
  onChangeSettings,
  canExportVideo,
  hasSourceAudio = true,
  extraAudioCount = 0,
  hasCaptions,
  exporting,
  progress,
  exportError,
  downloadResult,
  onStartExport,
  onCancelExport,
  onDownloadSrt,
  onDownloadResultClick,
  backgroundSupported = false,
}) => {
  const [downloadTapped, setDownloadTapped] = useState(false);

  useEffect(() => {
    setDownloadTapped(false);
  }, [downloadResult?.url, isOpen]);

  if (!isOpen) return null;

  const dims = computeExportDimensions(settings.platform, settings.quality);
  const isQueued = Boolean(progress?.queue?.waiting);
  const pct = progress?.progressPct ?? 8;
  const ringRadius = 48;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const strokeOffset = isQueued
    ? ringCircumference * 0.72
    : ringCircumference * (1 - pct / 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export settings"
      data-testid="fullscreen-export-modal"
      className="fixed inset-0 z-[130] flex flex-col bg-[#F5F5F7] text-[#1D1D1F]"
    >
      {/* Modal Top Bar */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-black/[0.08] bg-white/90 px-4 backdrop-blur-xl sm:px-6">
        <div className="flex items-center gap-2.5 min-w-0">
          <Film className="h-4 w-4 shrink-0 text-[#0071E3]" />
          <h2 className="truncate font-ui text-base font-bold tracking-tight">
            Export Video
          </h2>
        </div>

        <button
          type="button"
          onClick={() => {
            if (exporting && onCancelExport) {
              onCancelExport();
            } else {
              onClose();
            }
          }}
          aria-label={exporting ? 'Cancel export' : 'Close export modal'}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F] transition-colors hover:bg-[#E8E8ED] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 apple-scroll">
        {exporting ? (
          <div
            data-testid="export-loading-animation"
            className="mx-auto flex min-h-[calc(100dvh-7rem)] max-w-md flex-col items-center justify-between text-center"
          >
            <div />
            <div className="flex flex-col items-center">
              <div className="relative flex h-36 w-36 items-center justify-center">
                <svg
                  className={`h-36 w-36 ${isQueued ? 'animate-spin' : '-rotate-90'}`}
                  style={isQueued ? { animationDuration: '2.4s' } : undefined}
                  viewBox="0 0 108 108"
                  aria-hidden="true"
                >
                  <circle
                    cx="54"
                    cy="54"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="4"
                    className="text-black/[0.08]"
                  />
                  <circle
                    cx="54"
                    cy="54"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={strokeOffset}
                    className="text-[#0071E3] transition-all duration-300"
                  />
                </svg>

                <div className="absolute inset-0 flex items-center justify-center">
                  <ClipStudioLogo size={60} />
                </div>
              </div>

              {isQueued && progress?.queue ? (
                <div data-testid="export-queue-indicator" className="mt-6 flex flex-col items-center">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#6E6E73]">
                    Queue
                  </p>
                  <p className="mt-1.5 font-mono-tabular text-3xl font-bold tracking-tight text-[#1D1D1F]">
                    {progress.queue.position}/{progress.queue.total}
                  </p>
                </div>
              ) : (
                <>
                  <p className="mt-6 font-mono-tabular text-3xl font-bold">{pct}%</p>
                  <p className="mt-2 font-ui text-base font-semibold">
                    {progress?.message || 'Rendering and encoding your clip...'}
                  </p>
                  <p className="mt-1 text-xs text-[#6E6E73]">
                    {dims.width} × {dims.height} px · {settings.format.toUpperCase()} · {settings.fps} fps
                  </p>
                </>
              )}

              {onCancelExport && (
                <button
                  type="button"
                  data-testid="cancel-export-btn"
                  onClick={onCancelExport}
                  className="mt-6 inline-flex h-9 items-center justify-center rounded-full border border-black/[0.1] bg-white px-4 text-xs font-semibold text-[#6E6E73] transition-colors hover:bg-black/[0.04] hover:text-[#1D1D1F] cursor-pointer"
                >
                  Cancel export
                </button>
              )}
            </div>

            <p
              data-testid="export-wait-disclaimer"
              className="pb-2 text-[11px] text-[#86868B]"
            >
              {backgroundSupported
                ? 'You can safely leave this page — your export will finish automatically in the background and open here when you return.'
                : 'This process may take some time depending on video length and server load. Please keep this page open.'}
            </p>
          </div>
        ) : (
          <div className="mx-auto grid max-w-4xl grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left Summary + Export CTA */}
            <div className="flex flex-col gap-4 lg:col-span-5">
              <div className="rounded-3xl border border-black/[0.08] bg-white p-5">
                <p className="truncate font-ui text-sm font-bold">{videoTitle}</p>
                <div className="mt-3 space-y-2 border-t border-black/[0.06] pt-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#6E6E73]">Resolution</span>
                    <span className="font-mono-tabular font-semibold">
                      {dims.width} × {dims.height} px
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#6E6E73]">Clip range</span>
                    <span className="font-mono-tabular font-semibold">
                      {formatTimecode(timeRange.start, false)} – {formatTimecode(timeRange.end, false)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#6E6E73]">Caption lines</span>
                    <span className="font-mono-tabular font-semibold">{captionCount}</span>
                  </div>
                </div>

                {!canExportVideo && !downloadResult?.backgroundResumed && (
                  <p className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] p-3 text-xs text-amber-800">
                    This video is in embedded preview mode. You can export .SRT captions or upload a local clip for direct MP4 export.
                  </p>
                )}

                {canExportVideo && !hasSourceAudio && extraAudioCount === 0 && !downloadResult && (
                  <p
                    data-testid="export-no-audio-warning"
                    className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] p-3 text-[11px] leading-relaxed text-amber-900"
                  >
                    This screen recording has no audio track inside the file. Add Music/SFX in the Audio tab, enable tab audio, or upload a recording with sound.
                  </p>
                )}

                {!(downloadResult?.backgroundResumed && !canExportVideo) && (
                  <button
                    type="button"
                    data-testid="export-primary-btn"
                    disabled={!canExportVideo || exporting}
                    onClick={() => void onStartExport()}
                    className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#0071E3] px-6 text-sm font-semibold text-white shadow-lg shadow-[#0071E3]/25 transition-all hover:bg-[#0077ED] active:scale-[0.98] disabled:opacity-45 cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    <span>Export Video</span>
                  </button>
                )}

                {!(downloadResult?.backgroundResumed && !canExportVideo && !hasCaptions) && (
                  <button
                    type="button"
                    disabled={!hasCaptions}
                    onClick={onDownloadSrt}
                    className="mt-2.5 flex h-11 w-full items-center justify-center gap-2 rounded-full border border-black/[0.1] bg-[#F5F5F7] px-4 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-[#E8E8ED] disabled:opacity-45 cursor-pointer"
                  >
                    <FileText className="h-4 w-4" />
                    <span>Download .SRT captions only</span>
                  </button>
                )}

                {exportError && (
                  <p role="alert" className="mt-3 text-xs font-medium text-[#DC2626]">
                    {exportError}
                  </p>
                )}

                {downloadResult && (
                  <div className="mt-4 space-y-2">
                    <div
                      data-testid="export-complete-card"
                      className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.08] p-3"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                        <div className="min-w-0">
                          <span className="block truncate text-xs font-semibold text-emerald-900">
                            {downloadResult.filename}
                          </span>
                          {downloadResult.backgroundResumed && (
                            <span
                              data-testid="export-background-resumed-badge"
                              className="block text-[10px] font-medium text-emerald-700"
                            >
                              Finished in background while you were away
                            </span>
                          )}
                        </div>
                      </div>
                      <a
                        href={downloadResult.url}
                        download={downloadResult.filename}
                        onClick={() => {
                          setDownloadTapped(true);
                          void onDownloadResultClick?.();
                          window.setTimeout(() => setDownloadTapped(false), 2400);
                        }}
                        data-testid="export-result-download-btn"
                        className="relative z-10 inline-flex min-h-[38px] shrink-0 touch-manipulation items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 active:scale-[0.98] cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{downloadTapped ? 'Saving...' : 'Download'}</span>
                      </a>
                    </div>
                    {downloadResult.audioStatus === 'missing' && (
                      <p
                        data-testid="export-missing-audio-notice"
                        className="rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-3 py-2 text-[11px] leading-relaxed text-amber-900"
                      >
                        Exported without audio because no audio track was present in this screen recording. Re-capture with tab audio enabled or upload a video with sound.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right Platform, Quality & Format Options */}
            <div className="flex flex-col gap-4 lg:col-span-7">
              <div className="rounded-3xl border border-black/[0.08] bg-white p-5">
                <h3 className="font-ui text-sm font-semibold">Platform &amp; Aspect Ratio</h3>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {PLATFORM_SPECS.map((spec) => {
                    const active = settings.platform === spec.id;
                    return (
                      <button
                        key={spec.id}
                        type="button"
                        onClick={() => onChangeSettings({ ...settings, platform: spec.id })}
                        className={`rounded-2xl border p-3 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#0071E3] bg-[#0071E3]/10'
                            : 'border-black/[0.08] bg-[#F5F5F7]/70'
                        }`}
                      >
                        <p className="text-xs font-semibold">{spec.label}</p>
                        <p className="mt-0.5 truncate text-[11px] text-[#6E6E73]">
                          {spec.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-3xl border border-black/[0.08] bg-white p-5">
                <h3 className="font-ui text-sm font-semibold">Quality, Format &amp; Framing</h3>

                <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {QUALITIES.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onChangeSettings({ ...settings, quality: q.id })}
                      className={`rounded-2xl border p-3 text-left transition-colors cursor-pointer ${
                        settings.quality === q.id
                          ? 'border-[#0071E3] bg-[#0071E3]/10'
                          : 'border-black/[0.08] bg-[#F5F5F7]/70'
                      }`}
                    >
                      <p className="text-xs font-semibold">{q.label}</p>
                      <p className="mt-0.5 text-[11px] text-[#6E6E73]">{q.desc}</p>
                    </button>
                  ))}
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2">
                  {FORMATS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onChangeSettings({ ...settings, format: f.id })}
                      className={`rounded-2xl border p-2.5 text-center transition-colors cursor-pointer ${
                        settings.format === f.id
                          ? 'border-[#1D1D1F] bg-[#1D1D1F] text-white'
                          : 'border-black/[0.08] bg-[#F5F5F7]/70'
                      }`}
                    >
                      <p className="text-xs font-bold">{f.label}</p>
                      <p className="mt-0.5 text-[10px] opacity-75">{f.note}</p>
                    </button>
                  ))}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 rounded-xl bg-[#F5F5F7] p-1">
                    {([30, 60] as const).map((fps) => (
                      <button
                        key={fps}
                        type="button"
                        onClick={() => onChangeSettings({ ...settings, fps })}
                        className={`h-9 rounded-lg px-3 font-mono-tabular text-xs font-semibold transition-colors cursor-pointer ${
                          settings.fps === fps
                            ? 'bg-white text-[#1D1D1F] shadow-sm'
                            : 'text-[#6E6E73]'
                        }`}
                      >
                        {fps} fps
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1 rounded-xl bg-[#F5F5F7] p-1">
                    {(
                      [
                        { id: 'cover', label: 'Fill' },
                        { id: 'contain-blur', label: 'Blur Fit' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onChangeSettings({ ...settings, fitMode: m.id })}
                        className={`h-9 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
                          settings.fitMode === m.id
                            ? 'bg-white text-[#1D1D1F] shadow-sm'
                            : 'text-[#6E6E73]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onChangeSettings({ ...settings, burnSubtitles: !settings.burnSubtitles })
                    }
                    className={`h-11 rounded-xl border px-4 text-xs font-semibold transition-colors cursor-pointer ${
                      settings.burnSubtitles
                        ? 'border-[#0071E3]/40 bg-[#0071E3]/10 text-[#0071E3]'
                        : 'border-black/[0.08] bg-[#F5F5F7] text-[#6E6E73]'
                    }`}
                  >
                    Burn Captions: {settings.burnSubtitles ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
