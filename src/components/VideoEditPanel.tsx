import React, { useState } from 'react';
import {
  Crop,
  FlipHorizontal2,
  FlipVertical2,
  Gauge,
  RotateCcw,
  RotateCw,
  Sliders,
  Sparkles,
  Volume2,
  ZoomIn,
} from 'lucide-react';
import { DEFAULT_VIDEO_EDIT, hasActiveVideoEdits } from '../data/videoFilters';
import type { VideoEditSettings, VideoFitMode } from '../types/studio';

interface VideoEditPanelProps {
  edit: VideoEditSettings;
  onChangeEdit: (next: VideoEditSettings) => void;
  onResetEdit: () => void;
  fitMode?: VideoFitMode;
  onChangeFitMode?: (mode: VideoFitMode) => void;
}

type EditSubTab = 'crop-zoom' | 'transform' | 'adjust' | 'speed';

const SPEED_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2];

const CROP_PRESETS: {
  id: string;
  label: string;
  top: number;
  right: number;
  bottom: number;
  left: number;
}[] = [
  { id: 'none', label: 'Full', top: 0, right: 0, bottom: 0, left: 0 },
  { id: 'tight', label: 'Tight 8%', top: 8, right: 8, bottom: 8, left: 8 },
  { id: 'cinema', label: 'Cinema Bars', top: 14, right: 0, bottom: 14, left: 0 },
  { id: 'vertical', label: 'Side Trim', top: 0, right: 12, bottom: 0, left: 12 },
];

export const VideoEditPanel: React.FC<VideoEditPanelProps> = ({
  edit,
  onChangeEdit,
  onResetEdit,
  fitMode = 'cover',
  onChangeFitMode,
}) => {
  const [subTab, setSubTab] = useState<EditSubTab>('crop-zoom');
  const modified = hasActiveVideoEdits(edit);

  const rotateBy = (delta: 90 | -90) => {
    const next = (((edit.rotation + delta) % 360) + 360) % 360;
    onChangeEdit({ ...edit, rotation: next as 0 | 90 | 180 | 270 });
  };

  return (
    <div className="flex flex-col gap-3" data-testid="video-edit-panel">
      {/* Sub-navigation + Reset */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Video edit tools"
          className="inline-flex rounded-xl bg-black/[0.06] p-1"
        >
          {(
            [
              { id: 'crop-zoom', label: 'Crop & Zoom', Icon: Crop },
              { id: 'transform', label: 'Rotate', Icon: RotateCw },
              { id: 'adjust', label: 'Color', Icon: Sliders },
              { id: 'speed', label: 'Speed', Icon: Gauge },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={subTab === id}
              data-testid={`video-edit-subtab-${id}`}
              onClick={() => setSubTab(id)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-all cursor-pointer ${
                subTab === id
                  ? 'bg-white text-[#1D1D1F] shadow-sm'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={!modified}
          onClick={onResetEdit}
          className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#6E6E73] hover:bg-black/5 hover:text-[#1D1D1F] disabled:opacity-40 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset</span>
        </button>
      </div>

      {/* 1. Crop & Non-destructive Frame Zoom */}
      {subTab === 'crop-zoom' && (
        <div className="flex flex-col gap-3">
          {/* Background Blur vs Fill Frame */}
          {onChangeFitMode && (
            <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1D1D1F]">
                  <Sparkles className="h-3.5 w-3.5 text-[#0071E3]" />
                  <span>Frame Background</span>
                </div>
                <span className="text-[11px] text-[#6E6E73]">
                  Fills top &amp; bottom bars on horizontal clips in 9:16
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="video-edit-fit-cover"
                  aria-pressed={fitMode === 'cover'}
                  onClick={() => onChangeFitMode('cover')}
                  className={`flex h-10 items-center justify-center rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    fitMode === 'cover'
                      ? 'bg-[#0071E3] text-white shadow-xs'
                      : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                  }`}
                >
                  Fill Frame (Crop)
                </button>
                <button
                  type="button"
                  data-testid="video-edit-fit-blur"
                  aria-pressed={fitMode === 'contain-blur'}
                  onClick={() => onChangeFitMode('contain-blur')}
                  className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    fitMode === 'contain-blur'
                      ? 'bg-[#0071E3] text-white shadow-xs'
                      : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Background Blur</span>
                </button>
              </div>
            </div>
          )}

          {/* Non-destructive Frame Zoom & Pan */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1D1D1F]">
                <ZoomIn className="h-3.5 w-3.5 text-[#0071E3]" />
                <span>Frame Zoom (No Crop)</span>
              </div>
              <span className="text-[11px] text-[#6E6E73]">
                Pinch or scroll directly on video
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Zoom</span>
                  <span className="font-mono-tabular font-semibold text-[#1D1D1F]">
                    {edit.zoom.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Video zoom"
                  min={1}
                  max={3}
                  step={0.05}
                  value={edit.zoom}
                  onChange={(e) => {
                    const z = Number(e.target.value);
                    onChangeEdit({
                      ...edit,
                      zoom: z,
                      panX: z <= 1 ? 0 : edit.panX,
                      panY: z <= 1 ? 0 : edit.panY,
                    });
                  }}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Pan X</span>
                  <span className="font-mono-tabular">{Math.round(edit.panX)}%</span>
                </div>
                <input
                  type="range"
                  aria-label="Horizontal pan"
                  min={-40}
                  max={40}
                  step={1}
                  disabled={edit.zoom <= 1}
                  value={edit.panX}
                  onChange={(e) => onChangeEdit({ ...edit, panX: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3] disabled:opacity-40"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Pan Y</span>
                  <span className="font-mono-tabular">{Math.round(edit.panY)}%</span>
                </div>
                <input
                  type="range"
                  aria-label="Vertical pan"
                  min={-40}
                  max={40}
                  step={1}
                  disabled={edit.zoom <= 1}
                  value={edit.panY}
                  onChange={(e) => onChangeEdit({ ...edit, panY: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3] disabled:opacity-40"
                />
              </label>
            </div>
          </div>

          {/* Crop Controls */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1D1D1F]">Edge Crop</span>
              <div className="flex flex-wrap gap-1.5">
                {CROP_PRESETS.map((p) => {
                  const active =
                    edit.cropTop === p.top &&
                    edit.cropRight === p.right &&
                    edit.cropBottom === p.bottom &&
                    edit.cropLeft === p.left;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        onChangeEdit({
                          ...edit,
                          cropTop: p.top,
                          cropRight: p.right,
                          cropBottom: p.bottom,
                          cropLeft: p.left,
                        })
                      }
                      className={`h-7 rounded-lg px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0071E3] text-white'
                          : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Top</span>
                  <span className="font-mono-tabular">{edit.cropTop}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={40}
                  value={edit.cropTop}
                  onChange={(e) => onChangeEdit({ ...edit, cropTop: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Bottom</span>
                  <span className="font-mono-tabular">{edit.cropBottom}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={40}
                  value={edit.cropBottom}
                  onChange={(e) => onChangeEdit({ ...edit, cropBottom: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Left</span>
                  <span className="font-mono-tabular">{edit.cropLeft}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={40}
                  value={edit.cropLeft}
                  onChange={(e) => onChangeEdit({ ...edit, cropLeft: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
                  <span>Right</span>
                  <span className="font-mono-tabular">{edit.cropRight}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={40}
                  value={edit.cropRight}
                  onChange={(e) => onChangeEdit({ ...edit, cropRight: Number(e.target.value) })}
                  className="mt-1 w-full accent-[#0071E3]"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* 2. Rotate, Straighten & Mirror Flip */}
      {subTab === 'transform' && (
        <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => rotateBy(-90)}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#F5F5F7] text-xs font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Rotate -90°</span>
            </button>
            <button
              type="button"
              onClick={() => rotateBy(90)}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#F5F5F7] text-xs font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>Rotate +90°</span>
            </button>
            <button
              type="button"
              aria-pressed={edit.flipH}
              onClick={() => onChangeEdit({ ...edit, flipH: !edit.flipH })}
              className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                edit.flipH
                  ? 'bg-[#0071E3] text-white'
                  : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
              }`}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
              <span>Flip H</span>
            </button>
            <button
              type="button"
              aria-pressed={edit.flipV}
              onClick={() => onChangeEdit({ ...edit, flipV: !edit.flipV })}
              className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                edit.flipV
                  ? 'bg-[#0071E3] text-white'
                  : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
              }`}
            >
              <FlipVertical2 className="h-3.5 w-3.5" />
              <span>Flip V</span>
            </button>
          </div>

          <label className="mt-4 block">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
              <span>Straighten tilt</span>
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
              onChange={(e) => onChangeEdit({ ...edit, straighten: Number(e.target.value) })}
              className="mt-1.5 w-full accent-[#0071E3]"
            />
          </label>
        </div>
      )}

      {/* 3. Color Adjustments */}
      {subTab === 'adjust' && (
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-black/[0.08] bg-white p-3.5 sm:grid-cols-2">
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
              onChange={(e) => onChangeEdit({ ...edit, brightness: Number(e.target.value) })}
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
              onChange={(e) => onChangeEdit({ ...edit, contrast: Number(e.target.value) })}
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
              onChange={(e) => onChangeEdit({ ...edit, saturation: Number(e.target.value) })}
              className="mt-1 w-full accent-[#0071E3]"
            />
          </label>

          <label className="block">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
              <span>Warmth</span>
              <span className="font-mono-tabular">
                {edit.warmth > 0 ? `+${edit.warmth}` : edit.warmth}
              </span>
            </div>
            <input
              type="range"
              min={-50}
              max={50}
              value={edit.warmth}
              onChange={(e) => onChangeEdit({ ...edit, warmth: Number(e.target.value) })}
              className="mt-1 w-full accent-[#0071E3]"
            />
          </label>

          <label className="block sm:col-span-2">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
              <span>Vignette</span>
              <span className="font-mono-tabular">{edit.vignette}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={edit.vignette}
              onChange={(e) => onChangeEdit({ ...edit, vignette: Number(e.target.value) })}
              className="mt-1 w-full accent-[#0071E3]"
            />
          </label>
        </div>
      )}

      {/* 4. Playback Speed & Volume */}
      {subTab === 'speed' && (
        <div className="flex flex-col gap-3 rounded-2xl border border-black/[0.08] bg-white p-3.5">
          <div>
            <span className="text-[11px] font-medium text-[#6E6E73]">Playback speed</span>
            <div className="mt-2 grid grid-cols-6 gap-1.5">
              {SPEED_PRESETS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => onChangeEdit({ ...edit, speed: sp })}
                  className={`h-9 rounded-xl font-mono-tabular text-xs font-semibold transition-colors cursor-pointer ${
                    edit.speed === sp
                      ? 'bg-[#0071E3] text-white'
                      : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                  }`}
                >
                  {sp}×
                </button>
              ))}
            </div>
          </div>

          <label className="block pt-1">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
              <span className="inline-flex items-center gap-1.5">
                <Volume2 className="h-3.5 w-3.5" />
                <span>Clip volume</span>
              </span>
              <span className="font-mono-tabular font-semibold text-[#1D1D1F]">{edit.volume}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={edit.volume}
              onChange={(e) => onChangeEdit({ ...edit, volume: Number(e.target.value) })}
              className="mt-1.5 w-full accent-[#0071E3]"
            />
          </label>

          {modified && (
            <button
              type="button"
              onClick={() => onChangeEdit({ ...DEFAULT_VIDEO_EDIT })}
              className="self-start text-[11px] font-semibold text-[#0071E3] hover:underline cursor-pointer"
            >
              Reset all video adjustments
            </button>
          )}
        </div>
      )}
    </div>
  );
};
