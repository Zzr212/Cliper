import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Sparkles } from 'lucide-react';
import type { ExportPlatform, VideoFitMode } from '../types/studio';
import { PLATFORM_SPECS } from '../utils/captionTiming';

interface PlayerFramePickerProps {
  platform: ExportPlatform;
  onSelectPlatform: (platform: ExportPlatform) => void;
  fitMode?: VideoFitMode;
  onChangeFitMode?: (fitMode: VideoFitMode) => void;
  inline?: boolean;
}

/**
 * Pure CSS proportional wireframe icon representing each social app's video frame.
 */
const CssFrameGlyph: React.FC<{ platform: ExportPlatform; active?: boolean }> = ({
  platform,
  active = false,
}) => {
  let dims = 'w-3 h-[18px]';
  let accentDot: React.ReactNode = null;

  if (platform === 'tiktok') {
    dims = 'w-3 h-[18px]';
    accentDot = (
      <span
        aria-hidden="true"
        className="absolute right-[1.5px] bottom-[2.5px] h-[3px] w-[3px] rounded-full bg-[#FF2D55]"
      />
    );
  } else if (platform === 'instagram-reels') {
    dims = 'w-3 h-[18px]';
    accentDot = (
      <span
        aria-hidden="true"
        className="absolute inset-x-[2px] top-[2px] h-[1.5px] rounded-full bg-gradient-to-r from-[#FF9F0A] via-[#FF2D55] to-[#BF5AF2]"
      />
    );
  } else if (platform === 'youtube-shorts') {
    dims = 'w-3 h-[18px]';
    accentDot = (
      <span
        aria-hidden="true"
        className="absolute left-1/2 top-1/2 h-0 w-0 -translate-x-[35%] -translate-y-1/2 border-y-[2.5px] border-l-[4px] border-y-transparent border-l-[#FF3B30]"
      />
    );
  } else if (platform === 'instagram-post') {
    dims = 'w-[14px] h-[17px]';
  } else if (platform === 'instagram-square') {
    dims = 'w-[15px] h-[15px]';
  } else if (platform === 'youtube-landscape') {
    dims = 'w-[20px] h-[12px]';
    accentDot = (
      <span
        aria-hidden="true"
        className="absolute left-1/2 top-1/2 h-0 w-0 -translate-x-[35%] -translate-y-1/2 border-y-[2.5px] border-l-[4px] border-y-transparent border-l-[#FF3B30]"
      />
    );
  }

  return (
    <span className="relative flex h-5 w-6 shrink-0 items-center justify-center">
      <span
        className={`relative block rounded-[3px] border-[1.6px] transition-all duration-200 ${dims} ${
          active
            ? 'border-[#0A84FF] bg-[#0A84FF]/20 shadow-[0_0_8px_rgba(10,132,255,0.45)]'
            : 'border-white/85 bg-white/[0.08]'
        }`}
      >
        {accentDot}
      </span>
    </span>
  );
};

const COMPACT_PLATFORM_NAMES: Record<ExportPlatform, string> = {
  tiktok: 'TikTok',
  'instagram-reels': 'Reels',
  'youtube-shorts': 'Shorts',
  'instagram-post': 'IG Post',
  'instagram-square': 'Square',
  'youtube-landscape': 'YouTube',
};

export const PlayerFramePicker: React.FC<PlayerFramePickerProps> = ({
  platform,
  onSelectPlatform,
  fitMode = 'cover',
  onChangeFitMode,
  inline = false,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const activeSpec = PLATFORM_SPECS.find((p) => p.id === platform) ?? PLATFORM_SPECS[0];
  const compactName = COMPACT_PLATFORM_NAMES[platform] ?? activeSpec.shortLabel;
  const isBlurBg = fitMode === 'contain-blur';

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className={
        inline
          ? 'relative z-30 flex items-center'
          : 'absolute left-1/2 top-2 z-30 -translate-x-1/2 sm:top-3'
      }
    >
      <div className="relative flex items-center justify-center gap-1.5">
        <button
          type="button"
          data-testid="player-frame-picker-btn"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`Choose frame ratio: ${activeSpec.label} (${activeSpec.aspectRatio})`}
          title={`Frame ratio: ${activeSpec.label} (${activeSpec.aspectRatio})`}
          onClick={() => setOpen((v) => !v)}
          className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold text-white backdrop-blur-md transition-all active:scale-[0.97] sm:h-9 sm:gap-2 sm:px-3 sm:text-xs cursor-pointer ${
            open
              ? 'border-[#0A84FF]/70 bg-black/80 shadow-[0_0_0_2px_rgba(10,132,255,0.28)]'
              : 'border-white/12 bg-black/55 hover:bg-black/75'
          }`}
        >
          <CssFrameGlyph platform={platform} active={open} />
          <span className="hidden sm:inline">{compactName}</span>
          <span className="font-mono-tabular text-[10px] font-medium text-white/70 sm:text-[11px]">
            {activeSpec.aspectRatio}
          </span>
          <ChevronDown
            className={`h-3 w-3 text-white/65 transition-transform duration-200 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>

        {onChangeFitMode && (
          <button
            type="button"
            data-testid="player-bg-blur-toggle"
            aria-pressed={isBlurBg}
            title="Fill top/bottom bars with blurred video background (ideal for horizontal clips in 9:16)"
            onClick={() => onChangeFitMode(isBlurBg ? 'cover' : 'contain-blur')}
            className={`inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold backdrop-blur-md transition-all active:scale-[0.97] sm:h-9 sm:px-3 sm:text-xs cursor-pointer ${
              isBlurBg
                ? 'border-[#0A84FF]/80 bg-[#0A84FF]/85 text-white shadow-[0_0_12px_rgba(10,132,255,0.45)]'
                : 'border-white/12 bg-black/55 text-white/85 hover:bg-black/75 hover:text-white'
            }`}
          >
            <Sparkles className="h-3 w-3 shrink-0" />
            <span>Blur BG</span>
          </button>
        )}

        {open && (
          <div
            role="listbox"
            data-testid="player-frame-picker-menu"
            aria-label="Choose video aspect ratio"
            className="absolute left-1/2 top-full mt-2 w-60 -translate-x-1/2 overflow-hidden rounded-2xl border border-white/15 bg-[#1C1C1E]/95 p-1.5 text-white shadow-2xl backdrop-blur-2xl"
          >
          <p className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/45">
            Frame Aspect Ratio
          </p>
          <div className="flex flex-col gap-0.5">
            {PLATFORM_SPECS.map((spec) => {
              const selected = spec.id === platform;
              return (
                <button
                  key={spec.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  data-testid={`frame-option-${spec.id}`}
                  onClick={() => {
                    onSelectPlatform(spec.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#0A84FF]/22 text-white'
                      : 'text-white/85 hover:bg-white/[0.08]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <CssFrameGlyph platform={spec.id} active={selected} />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold leading-tight">
                        {spec.label}
                      </p>
                      <p className="font-mono-tabular text-[10px] text-white/55">
                        {spec.aspectRatio}
                      </p>
                    </div>
                  </div>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[#0A84FF]" />}
                </button>
              );
            })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
