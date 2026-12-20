import React, { useState } from 'react';
import {
  Clapperboard,
  Crop,
  FlipHorizontal2,
  FlipVertical2,
  Gauge,
  Grid,
  Layers,
  Move,
  RotateCcw,
  RotateCw,
  Sliders,
  Sparkles,
  SunMedium,
  Volume2,
  VolumeX,
  Wand2,
  ZoomIn,
} from 'lucide-react';
import { DEFAULT_VIDEO_EDIT, hasActiveVideoEdits } from '../data/videoFilters';
import type { KenBurnsMode, VideoEditSettings, VideoFitMode } from '../types/studio';
import type { ClipEditScope } from '../utils/clipScopeUtils';

interface VideoEditPanelProps {
  edit: VideoEditSettings;
  onChange: (next: VideoEditSettings) => void;
  fitMode: VideoFitMode;
  onChangeFitMode: (next: VideoFitMode) => void;
  showSafeZones?: boolean;
  onToggleSafeZones?: () => void;
  isSplit?: boolean;
  activeClipNumber?: number;
  editScope?: ClipEditScope;
  onChangeEditScope?: (next: ClipEditScope) => void;
  onApplyEditToAllClips?: () => void;
}

type EditSubTab = 'crop' | 'transform' | 'color' | 'speed';

const SPEED_PRESETS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3];

const KEN_BURNS_OPTIONS: Array<{ id: KenBurnsMode; label: string; desc: string }> = [
  { id: 'none', label: 'Static', desc: 'No camera move' },
  { id: 'zoom-in', label: 'Slow Zoom In', desc: '1.0× → 1.16×' },
  { id: 'zoom-out', label: 'Slow Zoom Out', desc: '1.16× → 1.0×' },
  { id: 'pan-left', label: 'Pan Left', desc: 'Smooth glide ←' },
  { id: 'pan-right', label: 'Pan Right', desc: 'Smooth glide →' },
];

const COLOR_LOOK_PRESETS: Array<{
  id: string;
  label: string;
  patch: Partial<VideoEditSettings>;
}> = [
  {
    id: 'auto',
    label: 'Auto Enhance',
    patch: {
      exposure: 6,
      brightness: 104,
      contrast: 112,
      saturation: 116,
      warmth: 4,
      sharpen: 28,
      fade: 0,
      hue: 0,
    },
  },
  {
    id: 'crisp',
    label: 'Crisp Studio',
    patch: {
      exposure: 4,
      brightness: 102,
      contrast: 118,
      saturation: 110,
      warmth: -4,
      sharpen: 45,
      fade: 0,
      vignette: 12,
    },
  },
  {
    id: 'warm-cinema',
    label: 'Warm Cinema',
    patch: {
      exposure: -2,
      brightness: 100,
      contrast: 114,
      saturation: 112,
      warmth: 22,
      sharpen: 15,
      fade: 10,
      vignette: 26,
    },
  },
  {
    id: 'matte-film',
    label: 'Matte Film',
    patch: {
      exposure: 4,
      brightness: 102,
      contrast: 96,
      saturation: 90,
      warmth: 10,
      fade: 36,
      sharpen: 0,
      vignette: 18,
    },
  },
  {
    id: 'moody',
    label: 'Moody Dark',
    patch: {
      exposure: -14,
      brightness: 94,
      contrast: 124,
      saturation: 88,
      warmth: -10,
      fade: 8,
      sharpen: 24,
      vignette: 38,
    },
  },
];

const CROP_PRESETS: Array<{
  id: string;
  label: string;
  crop: Pick<VideoEditSettings, 'cropTop' | 'cropRight' | 'cropBottom' | 'cropLeft'>;
}> = [
  { id: 'full', label: 'Full', crop: { cropTop: 0, cropRight: 0, cropBottom: 0, cropLeft: 0 } },
  { id: 'cinema', label: 'Cinema', crop: { cropTop: 12, cropRight: 0, cropBottom: 12, cropLeft: 0 } },
  { id: 'wide', label: 'Wide Strip', crop: { cropTop: 22, cropRight: 0, cropBottom: 22, cropLeft: 0 } },
  { id: 'focus', label: 'Tight Focus', crop: { cropTop: 8, cropRight: 8, cropBottom: 8, cropLeft: 8 } },
  { id: 'pillar', label: 'Pillar', crop: { cropTop: 0, cropRight: 15, cropBottom: 0, cropLeft: 15 } },
];

export const VideoEditPanel: React.FC<VideoEditPanelProps> = ({
  edit,
  onChange,
  fitMode,
  onChangeFitMode,
  showSafeZones = false,
  onToggleSafeZones,
  isSplit = false,
  activeClipNumber = 1,
  editScope = 'clip',
  onChangeEditScope,
  onApplyEditToAllClips,
}) => {
  const [subTab, setSubTab] = useState<EditSubTab>('crop');
  const dirty = hasActiveVideoEdits(edit);

  const patch = (partial: Partial<VideoEditSettings>) => {
    onChange({ ...edit, ...partial });
  };

  const rotateBy = (delta: 90 | -90) => {
    const next = (((edit.rotation + delta) % 360) + 360) % 360;
    patch({ rotation: next as 0 | 90 | 180 | 270 });
  };

  const resetCurrentTab = () => {
    if (subTab === 'crop') {
      patch({
        zoom: 1,
        panX: 0,
        panY: 0,
        cropTop: 0,
        cropRight: 0,
        cropBottom: 0,
        cropLeft: 0,
        cornerRadius: 0,
        letterbox: 0,
        blurBgStrength: 20,
      });
    } else if (subTab === 'transform') {
      patch({
        rotation: 0,
        straighten: 0,
        flipH: false,
        flipV: false,
        kenBurns: 'none',
        fadeInSec: 0,
        fadeOutSec: 0,
      });
    } else if (subTab === 'color') {
      patch({
        exposure: 0,
        brightness: 100,
        contrast: 100,
        saturation: 100,
        warmth: 0,
        hue: 0,
        fade: 0,
        sharpen: 0,
        vignette: 0,
      });
    } else {
      patch({ speed: 1, volume: 100 });
    }
  };

  return (
    <div className="flex flex-col gap-3" data-testid="video-edit-panel">
      {/* Split-Clip Scope Indicator (only shown when timeline has >1 split clips) */}
      {isSplit && (
        <div
          data-testid="edit-clip-scope-bar"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#0071E3]/25 bg-[#0071E3]/[0.06] px-3 py-2"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#005BB5]">
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span>
              {editScope === 'clip'
                ? `Editing Clip #${activeClipNumber} only`
                : 'Editing all split clips together'}
            </span>
          </div>
          <div className="flex items-center gap-1">
            {onChangeEditScope && (
              <div className="inline-flex rounded-xl bg-white/90 p-0.5 border border-black/[0.08]">
                <button
                  type="button"
                  data-testid="edit-scope-clip-btn"
                  onClick={() => onChangeEditScope('clip')}
                  className={`h-6 rounded-lg px-2 text-[10px] font-bold transition cursor-pointer ${
                    editScope === 'clip'
                      ? 'bg-[#0071E3] text-white'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  Clip #{activeClipNumber}
                </button>
                <button
                  type="button"
                  data-testid="edit-scope-all-btn"
                  onClick={() => onChangeEditScope('all')}
                  className={`h-6 rounded-lg px-2 text-[10px] font-bold transition cursor-pointer ${
                    editScope === 'all'
                      ? 'bg-[#1D1D1F] text-white'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  All Clips
                </button>
              </div>
            )}
            {editScope === 'clip' && onApplyEditToAllClips && (
              <button
                type="button"
                data-testid="edit-copy-to-all-btn"
                onClick={onApplyEditToAllClips}
                className="h-7 rounded-xl border border-[#0071E3]/30 bg-white px-2 text-[10px] font-semibold text-[#0071E3] hover:bg-[#0071E3]/10 cursor-pointer"
              >
                Copy to all
              </button>
            )}
          </div>
        </div>
      )}

      {/* Sub-navigation bar */}
      <div className="flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Video editing tools"
          className="grid flex-1 grid-cols-4 gap-1 rounded-2xl border border-black/[0.08] bg-white p-1"
        >
          {(
            [
              { id: 'crop', label: 'Crop & Frame', shortLabel: 'Frame', Icon: Crop },
              { id: 'transform', label: 'Rotate & Motion', shortLabel: 'Motion', Icon: Clapperboard },
              { id: 'color', label: 'Color', shortLabel: 'Color', Icon: SunMedium },
              { id: 'speed', label: 'Speed & Audio', shortLabel: 'Speed', Icon: Gauge },
            ] as const
          ).map(({ id, label, shortLabel, Icon }) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={label}
                title={label}
                data-testid={`edit-subtab-${id}`}
                onClick={() => setSubTab(id)}
                className={`flex h-9 items-center justify-center gap-1 rounded-xl px-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1D1D1F] text-white'
                    : 'text-[#6E6E73] hover:bg-black/[0.04] hover:text-[#1D1D1F]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{shortLabel}</span>
              </button>
            );
          })}
        </div>

        {dirty && (
          <button
            type="button"
            data-testid="edit-reset-all-btn"
            onClick={() => onChange(DEFAULT_VIDEO_EDIT)}
            className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl border border-black/[0.08] bg-white px-2.5 text-xs font-semibold text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reset All</span>
          </button>
        )}
      </div>

      {/* 1. CROP & FRAME */}
      {subTab === 'crop' && (
        <div className="flex flex-col gap-3">
          {/* Framing Mode + Safe Zone Toggle */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1D1D1F]">Canvas Framing</span>
              <div className="flex items-center gap-1.5">
                {onToggleSafeZones && (
                  <button
                    type="button"
                    data-testid="edit-safe-zone-toggle"
                    onClick={onToggleSafeZones}
                    className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition cursor-pointer ${
                      showSafeZones
                        ? 'border-[#0071E3] bg-[#0071E3]/10 text-[#0071E3]'
                        : 'border-black/[0.08] bg-[#F5F5F7] text-[#6E6E73]'
                    }`}
                  >
                    <Grid className="h-3 w-3" />
                    <span>Safe Grid</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetCurrentTab}
                  className="text-[11px] font-medium text-[#0071E3] hover:underline cursor-pointer"
                >
                  Reset Frame
                </button>
              </div>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeFitMode('cover')}
                className={`h-10 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                  fitMode === 'cover'
                    ? 'border-[#0071E3] bg-[#0071E3]/10 text-[#0071E3]'
                    : 'border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F]'
                }`}
              >
                Fill Frame (Crop)
              </button>
              <button
                type="button"
                onClick={() => onChangeFitMode('contain-blur')}
                className={`h-10 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                  fitMode === 'contain-blur'
                    ? 'border-[#0071E3] bg-[#0071E3]/10 text-[#0071E3]'
                    : 'border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F]'
                }`}
              >
                Full Video + Blur BG
              </button>
            </div>

            {fitMode === 'contain-blur' && (
              <label className="mt-3 block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Blur BG Intensity</span>
                  <span className="font-mono-tabular font-semibold text-[#1D1D1F]">
                    {edit.blurBgStrength ?? 20}px
                  </span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={36}
                  step={1}
                  value={edit.blurBgStrength ?? 20}
                  onChange={(e) => patch({ blurBgStrength: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>
            )}

            {/* Cinema Letterbox & Corner Radius */}
            <div className="mt-3 grid grid-cols-1 gap-3 border-t border-black/[0.06] pt-3 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Cinema Letterbox Bars</span>
                  <span className="font-mono-tabular font-semibold text-[#1D1D1F]">
                    {(edit.letterbox ?? 0) === 0
                      ? 'Off'
                      : edit.letterbox === 1
                        ? '2.00:1'
                        : '2.39:1'}
                  </span>
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 0, label: 'Off' },
                      { id: 1, label: '2.00:1' },
                      { id: 2, label: '2.39:1' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`edit-letterbox-${opt.id}`}
                      onClick={() => patch({ letterbox: opt.id })}
                      className={`h-8 rounded-xl text-[11px] font-semibold transition cursor-pointer ${
                        (edit.letterbox ?? 0) === opt.id
                          ? 'bg-[#1D1D1F] text-white'
                          : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Rounded Frame Corners</span>
                  <span className="font-mono-tabular font-semibold text-[#1D1D1F]">
                    {edit.cornerRadius ?? 0}px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={40}
                  step={1}
                  data-testid="edit-corner-radius-slider"
                  value={edit.cornerRadius ?? 0}
                  onChange={(e) => patch({ cornerRadius: Number(e.target.value) })}
                  className="mt-2 w-full accent-[#0071E3]"
                />
              </label>
            </div>
          </div>

          {/* Non-destructive Zoom & Pan */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#1D1D1F]">
                <ZoomIn className="h-3.5 w-3.5 text-[#0071E3]" />
                Frame Zoom &amp; Position
              </span>
              <span className="font-mono-tabular text-xs font-bold text-[#0071E3]">
                {edit.zoom.toFixed(2)}×
              </span>
            </div>

            <div className="mt-2.5 flex items-center gap-2">
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                data-testid="edit-zoom-slider"
                value={edit.zoom}
                onChange={(e) => {
                  const nextZoom = Number(e.target.value);
                  patch({
                    zoom: nextZoom,
                    panX: nextZoom <= 1.01 ? 0 : edit.panX,
                    panY: nextZoom <= 1.01 ? 0 : edit.panY,
                  });
                }}
                className="w-full accent-[#0071E3]"
              />
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {[1, 1.15, 1.35, 1.6, 2, 2.5].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() =>
                    patch({
                      zoom: z,
                      panX: z === 1 ? 0 : edit.panX,
                      panY: z === 1 ? 0 : edit.panY,
                    })
                  }
                  className={`h-7 rounded-lg px-2.5 font-mono-tabular text-[11px] font-semibold cursor-pointer ${
                    Math.abs(edit.zoom - z) < 0.03
                      ? 'bg-[#1D1D1F] text-white'
                      : 'bg-[#F5F5F7] text-[#1D1D1F]'
                  }`}
                >
                  {z}×
                </button>
              ))}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span className="flex items-center gap-1">
                    <Move className="h-3 w-3" /> Pan X
                  </span>
                  <span className="font-mono-tabular">{Math.round(edit.panX)}%</span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  step={1}
                  value={edit.panX}
                  onChange={(e) => patch({ panX: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span className="flex items-center gap-1">
                    <Move className="h-3 w-3" /> Pan Y
                  </span>
                  <span className="font-mono-tabular">{Math.round(edit.panY)}%</span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  step={1}
                  value={edit.panY}
                  onChange={(e) => patch({ panY: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>
            </div>
          </div>

          {/* Edge Crop Presets & Sliders */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#1D1D1F]">Edge Crop</span>
              <div className="flex flex-wrap gap-1">
                {CROP_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => patch(preset.crop)}
                    className="h-6 rounded-lg bg-[#F5F5F7] px-2 text-[10px] font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-3">
              {(
                [
                  { key: 'cropTop', label: 'Top' },
                  { key: 'cropBottom', label: 'Bottom' },
                  { key: 'cropLeft', label: 'Left' },
                  { key: 'cropRight', label: 'Right' },
                ] as const
              ).map(({ key, label }) => (
                <label key={key} className="block">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                    <span>{label}</span>
                    <span className="font-mono-tabular">{edit[key]}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    step={1}
                    value={edit[key]}
                    onChange={(e) => patch({ [key]: Number(e.target.value) })}
                    className="mt-1 w-full accent-[#0071E3]"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. ROTATE, FLIP & MOTION */}
      {subTab === 'transform' && (
        <div className="flex flex-col gap-3">
          <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#1D1D1F]">Rotate &amp; Mirror</span>
              <button
                type="button"
                onClick={resetCurrentTab}
                className="text-[11px] font-medium text-[#0071E3] hover:underline cursor-pointer"
              >
                Reset
              </button>
            </div>

            <div className="mt-2.5 grid grid-cols-4 gap-2">
              <button
                type="button"
                data-testid="edit-rotate-left-btn"
                onClick={() => rotateBy(-90)}
                className="flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span className="text-[10px] font-semibold">-90°</span>
              </button>
              <button
                type="button"
                data-testid="edit-rotate-right-btn"
                onClick={() => rotateBy(90)}
                className="flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
              >
                <RotateCw className="h-4 w-4" />
                <span className="text-[10px] font-semibold">+90°</span>
              </button>
              <button
                type="button"
                data-testid="edit-flip-h-btn"
                onClick={() => patch({ flipH: !edit.flipH })}
                className={`flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
                  edit.flipH ? 'bg-[#0071E3] text-white' : 'bg-[#F5F5F7] text-[#1D1D1F]'
                }`}
              >
                <FlipHorizontal2 className="h-4 w-4" />
                <span className="text-[10px] font-semibold">Flip H</span>
              </button>
              <button
                type="button"
                data-testid="edit-flip-v-btn"
                onClick={() => patch({ flipV: !edit.flipV })}
                className={`flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
                  edit.flipV ? 'bg-[#0071E3] text-white' : 'bg-[#F5F5F7] text-[#1D1D1F]'
                }`}
              >
                <FlipVertical2 className="h-4 w-4" />
                <span className="text-[10px] font-semibold">Flip V</span>
              </button>
            </div>

            <label className="mt-3.5 block">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                <span>Straighten / Tilt Angle</span>
                <span className="font-mono-tabular font-semibold text-[#1D1D1F]">
                  {edit.rotation + edit.straighten}°
                </span>
              </div>
              <input
                type="range"
                min={-45}
                max={45}
                step={1}
                value={edit.straighten}
                onChange={(e) => patch({ straighten: Number(e.target.value) })}
                className="mt-1.5 w-full accent-[#0071E3]"
              />
            </label>
          </div>

          {/* Smooth Ken Burns Camera Motion */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#1D1D1F]">
                <Clapperboard className="h-3.5 w-3.5 text-[#0071E3]" />
                Smooth Camera Motion (Ken Burns)
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6E6E73]">
                {edit.kenBurns && edit.kenBurns !== 'none' ? edit.kenBurns : 'Off'}
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-5">
              {KEN_BURNS_OPTIONS.map((opt) => {
                const active = (edit.kenBurns ?? 'none') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`edit-kenburns-${opt.id}`}
                    onClick={() => patch({ kenBurns: opt.id })}
                    className={`rounded-xl border px-2.5 py-2 text-left transition cursor-pointer ${
                      active
                        ? 'border-[#0071E3] bg-[#0071E3]/10 text-[#005BB5]'
                        : 'border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                    }`}
                  >
                    <p className="text-[11px] font-bold leading-tight">{opt.label}</p>
                    <p className="mt-0.5 text-[10px] text-[#6E6E73]">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Smooth Video Fade In & Fade Out */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
            <span className="text-xs font-semibold text-[#1D1D1F]">
              Clip Fade In &amp; Fade Out
            </span>
            <div className="mt-2.5 grid grid-cols-2 gap-3">
              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Fade In</span>
                  <span className="font-mono-tabular font-semibold text-[#1D1D1F]">
                    {(edit.fadeInSec ?? 0).toFixed(1)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.1}
                  data-testid="edit-fade-in-slider"
                  value={edit.fadeInSec ?? 0}
                  onChange={(e) => patch({ fadeInSec: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Fade Out</span>
                  <span className="font-mono-tabular font-semibold text-[#1D1D1F]">
                    {(edit.fadeOutSec ?? 0).toFixed(1)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.1}
                  data-testid="edit-fade-out-slider"
                  value={edit.fadeOutSec ?? 0}
                  onChange={(e) => patch({ fadeOutSec: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* 3. PRO COLOR GRADING */}
      {subTab === 'color' && (
        <div className="flex flex-col gap-3">
          {/* Quick 1-Click Color Looks & Auto-Enhance */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#1D1D1F]">
                <Wand2 className="h-3.5 w-3.5 text-[#0071E3]" />
                Quick Pro Color Grading
              </span>
              <button
                type="button"
                onClick={resetCurrentTab}
                className="text-[11px] font-medium text-[#0071E3] hover:underline cursor-pointer"
              >
                Reset Color
              </button>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {COLOR_LOOK_PRESETS.map((look) => (
                <button
                  key={look.id}
                  type="button"
                  data-testid={`edit-color-preset-${look.id}`}
                  onClick={() => patch(look.patch)}
                  className={`inline-flex h-8 items-center gap-1 rounded-xl border px-3 text-[11px] font-semibold transition cursor-pointer ${
                    look.id === 'auto'
                      ? 'border-[#0071E3]/30 bg-[#0071E3]/10 text-[#005BB5] hover:bg-[#0071E3]/15'
                      : 'border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                  }`}
                >
                  {look.id === 'auto' && <Sparkles className="h-3 w-3" />}
                  <span>{look.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Fine Color & Optics Sliders */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1D1D1F]">
              <Sliders className="h-3.5 w-3.5 text-[#0071E3]" />
              <span>Color, Light &amp; Clarity</span>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Exposure</span>
                  <span className="font-mono-tabular">
                    {(edit.exposure ?? 0) > 0 ? `+${edit.exposure}` : edit.exposure ?? 0}
                  </span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  data-testid="edit-exposure-slider"
                  value={edit.exposure ?? 0}
                  onChange={(e) => patch({ exposure: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Brightness</span>
                  <span className="font-mono-tabular">{edit.brightness}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={150}
                  value={edit.brightness}
                  onChange={(e) => patch({ brightness: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Contrast</span>
                  <span className="font-mono-tabular">{edit.contrast}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={150}
                  value={edit.contrast}
                  onChange={(e) => patch({ contrast: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Saturation</span>
                  <span className="font-mono-tabular">{edit.saturation}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={200}
                  value={edit.saturation}
                  onChange={(e) => patch({ saturation: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Temperature / Warmth</span>
                  <span className="font-mono-tabular">
                    {edit.warmth > 0 ? `+${edit.warmth}` : edit.warmth}
                  </span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  value={edit.warmth}
                  onChange={(e) => patch({ warmth: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Hue Shift</span>
                  <span className="font-mono-tabular">{edit.hue ?? 0}°</span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  value={edit.hue ?? 0}
                  onChange={(e) => patch({ hue: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Clarity / Sharpen</span>
                  <span className="font-mono-tabular">{edit.sharpen ?? 0}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={edit.sharpen ?? 0}
                  onChange={(e) => patch({ sharpen: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Matte Film Fade</span>
                  <span className="font-mono-tabular">{edit.fade ?? 0}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  value={edit.fade ?? 0}
                  onChange={(e) => patch({ fade: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>

              <label className="block sm:col-span-2">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Cinematic Vignette</span>
                  <span className="font-mono-tabular">{edit.vignette}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={edit.vignette}
                  onChange={(e) => patch({ vignette: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* 4. SPEED & AUDIO */}
      {subTab === 'speed' && (
        <div className="flex flex-col gap-3">
          <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#1D1D1F]">Playback Speed</span>
              <span className="font-mono-tabular text-xs font-bold text-[#0071E3]">
                {edit.speed.toFixed(2)}×
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-4 gap-1.5 sm:grid-cols-8">
              {SPEED_PRESETS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => patch({ speed: spd })}
                  className={`h-9 rounded-xl font-mono-tabular text-xs font-semibold transition-colors cursor-pointer ${
                    Math.abs(edit.speed - spd) < 0.02
                      ? 'bg-[#0071E3] text-white'
                      : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                  }`}
                >
                  {spd}×
                </button>
              ))}
            </div>

            <input
              type="range"
              min={0.25}
              max={3}
              step={0.05}
              value={edit.speed}
              onChange={(e) => patch({ speed: Number(e.target.value) })}
              className="mt-3 w-full accent-[#0071E3]"
            />
          </div>

          <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#1D1D1F]">
                {edit.volume === 0 ? (
                  <VolumeX className="h-3.5 w-3.5 text-[#DC2626]" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-[#0071E3]" />
                )}
                Clip Audio Volume
              </span>
              <div className="flex items-center gap-2">
                {edit.volume > 100 && (
                  <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                    Boost
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => patch({ volume: edit.volume === 0 ? 100 : 0 })}
                  className="rounded-lg bg-[#F5F5F7] px-2 py-1 text-[11px] font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
                >
                  {edit.volume === 0 ? 'Unmute' : 'Mute'}
                </button>
                <span className="font-mono-tabular text-xs font-bold">{edit.volume}%</span>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={150}
              step={5}
              value={edit.volume}
              onChange={(e) => patch({ volume: Number(e.target.value) })}
              className="mt-2.5 w-full accent-[#0071E3]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
