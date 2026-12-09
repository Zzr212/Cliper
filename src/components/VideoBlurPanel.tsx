import React, { useState } from 'react';
import {
  CheckCircle2,
  Crosshair,
  EyeOff,
  Lasso,
  Maximize2,
  Move,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  VideoBlurMode,
  VideoBlurRegion,
  VideoBlurStyle,
} from '../types/studio';
import {
  FRAME_ZONE_PRESETS,
  type FrameZonePresetId,
  createBlurRegion,
} from '../utils/smartVideoBlur';

interface VideoBlurPanelProps {
  blurRegions: VideoBlurRegion[];
  selectedBlurId: string | null;
  activeBlurMode: VideoBlurMode;
  blurInteractiveEnabled: boolean;
  defaultDurationSec: number;
  currentTime: number;
  totalTimelineDuration: number;
  onSelectBlurId: (id: string | null) => void;
  onChangeActiveBlurMode: (mode: VideoBlurMode) => void;
  onToggleBlurInteractive: (enabled: boolean) => void;
  onChangeDefaultDurationSec: (dur: number) => void;
  onAddBlurRegion: (region: VideoBlurRegion) => void;
  onUpdateBlurRegion: (id: string, patch: Partial<VideoBlurRegion>) => void;
  onDeleteBlurRegion: (id: string) => void;
  onClearAllBlurRegions: () => void;
  onTriggerAutoDetectAtCenter: () => void;
  onSeekTimeline?: (time: number) => void;
}

export const VideoBlurPanel: React.FC<VideoBlurPanelProps> = ({
  blurRegions,
  selectedBlurId,
  activeBlurMode,
  blurInteractiveEnabled,
  defaultDurationSec,
  currentTime,
  totalTimelineDuration,
  onSelectBlurId,
  onChangeActiveBlurMode,
  onToggleBlurInteractive,
  onChangeDefaultDurationSec,
  onAddBlurRegion,
  onUpdateBlurRegion,
  onDeleteBlurRegion,
  onClearAllBlurRegions,
  onTriggerAutoDetectAtCenter,
  onSeekTimeline,
}) => {
  const [selectedZonePreset, setSelectedZonePreset] = useState<FrameZonePresetId>('bottom-plate');

  const selectedRegion =
    blurRegions.find((r) => r.id === selectedBlurId) ?? blurRegions[blurRegions.length - 1] ?? null;

  const pendingConfirmRegions = blurRegions.filter((r) => !r.confirmed);

  const handleAddZoneBlur = (presetId: FrameZonePresetId) => {
    const preset = FRAME_ZONE_PRESETS.find((p) => p.id === presetId) ?? FRAME_ZONE_PRESETS[0];
    const region = createBlurRegion({
      mode: 'frame-zone',
      style: 'gaussian',
      start: currentTime,
      durationSec: defaultDurationSec,
      maxTimelineDuration: totalTimelineDuration,
      x: preset.x,
      y: preset.y,
      widthPct: preset.widthPct,
      heightPct: preset.heightPct,
      intensity: 24,
      feather: 8,
      confirmed: true,
      label: preset.label,
    });
    onAddBlurRegion(region);
    onSelectBlurId(region.id);
  };

  const handleAddLassoDefault = () => {
    const cx = 50;
    const cy = 50;
    const pts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 16; i += 1) {
      const angle = (i / 16) * Math.PI * 2;
      pts.push({
        x: Math.round((cx + Math.cos(angle) * 16) * 10) / 10,
        y: Math.round((cy + Math.sin(angle) * 13) * 10) / 10,
      });
    }
    const region = createBlurRegion({
      mode: 'lasso',
      style: 'gaussian',
      start: currentTime,
      durationSec: defaultDurationSec,
      maxTimelineDuration: totalTimelineDuration,
      x: cx,
      y: cy,
      widthPct: 32,
      heightPct: 26,
      intensity: 24,
      feather: 14,
      confirmed: true,
      label: 'Obkruženi Objekat (Lasso)',
      polygonPoints: pts,
    });
    onAddBlurRegion(region);
    onSelectBlurId(region.id);
  };

  const handleSetMovingTrajectory = (
    region: VideoBlurRegion,
    direction: 'stationary' | 'left-to-right' | 'right-to-left'
  ) => {
    if (direction === 'stationary') {
      onUpdateBlurRegion(region.id, {
        keyframes: [
          {
            time: region.start,
            x: region.x,
            y: region.y,
            widthPct: region.widthPct,
            heightPct: region.heightPct,
          },
          {
            time: region.end,
            x: region.x,
            y: region.y,
            widthPct: region.widthPct,
            heightPct: region.heightPct,
          },
        ],
      });
      return;
    }

    const startX = direction === 'left-to-right' ? Math.max(15, region.x - 24) : Math.min(85, region.x + 24);
    const endX = direction === 'left-to-right' ? Math.min(85, region.x + 24) : Math.max(15, region.x - 24);
    onUpdateBlurRegion(region.id, {
      x: startX,
      keyframes: [
        {
          time: region.start,
          x: startX,
          y: region.y,
          widthPct: region.widthPct,
          heightPct: region.heightPct,
        },
        {
          time: region.end,
          x: endX,
          y: region.y,
          widthPct: region.widthPct,
          heightPct: region.heightPct,
        },
      ],
    });
  };

  return (
    <div className="space-y-3" data-testid="video-blur-panel">
      {/* Top header & Interactive Mode Switch */}
      <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0071E3]/10 text-[#0071E3] border border-[#0071E3]/20">
              <EyeOff className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-[13px] font-bold text-[#1D1D1F] tracking-tight">
                Smart Video Blur & Object Tracker (3 Moda)
              </h3>
              <p className="text-[11px] text-[#6E6E73]">
                Bluruj vozilo u pokretu, lice, tablice ili cijeli dio kadra u odabranom vremenu
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleBlurInteractive(!blurInteractiveEnabled)}
              data-testid="toggle-blur-interactive-btn"
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                blurInteractiveEnabled
                  ? 'bg-[#0071E3] text-white shadow-xs'
                  : 'border border-black/[0.1] bg-[#F5F5F7] text-[#1D1D1F] hover:bg-black/[0.06]'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              {blurInteractiveEnabled ? 'Interaktivni Blur na Videu: UPALJEN' : 'Upali Klik na Videu'}
            </button>
          </div>
        </div>

        {/* 3 Mode Selector Cards */}
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {/* Mode 1: Hold-to-Detect */}
          <button
            type="button"
            onClick={() => {
              onChangeActiveBlurMode('detect');
              onToggleBlurInteractive(true);
            }}
            data-testid="blur-mode-detect"
            className={`text-left rounded-2xl border p-3 transition cursor-pointer ${
              activeBlurMode === 'detect'
                ? 'border-[#0071E3] bg-[#0071E3]/[0.06] ring-1 ring-[#0071E3]/30'
                : 'border-black/[0.08] bg-[#F9F9FB] hover:border-black/[0.18]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#1D1D1F]">
                <Crosshair className="h-3.5 w-3.5 text-[#0071E3]" />
                1. Klikni & Zadrži (Auto)
              </span>
              <span className="rounded-md bg-[#0071E3]/12 px-1.5 py-0.5 text-[9.5px] font-bold text-[#0071E3]">
                AI Track
              </span>
            </div>
            <p className="mt-1 text-[10.5px] text-[#6E6E73] leading-snug">
              Klikni i zadrži na vozilu ili objektu u videu — sistem sam dijagnosticira, traži tvoju potvrdu i prati ga 3s.
            </p>
          </button>

          {/* Mode 2: Freehand Circle / Lasso */}
          <button
            type="button"
            onClick={() => {
              onChangeActiveBlurMode('lasso');
              onToggleBlurInteractive(true);
            }}
            data-testid="blur-mode-lasso"
            className={`text-left rounded-2xl border p-3 transition cursor-pointer ${
              activeBlurMode === 'lasso'
                ? 'border-[#0071E3] bg-[#0071E3]/[0.06] ring-1 ring-[#0071E3]/30'
                : 'border-black/[0.08] bg-[#F9F9FB] hover:border-black/[0.18]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#1D1D1F]">
                <Lasso className="h-3.5 w-3.5 text-amber-600" />
                2. Obkruži Približno
              </span>
              <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-700">
                Lasso
              </span>
            </div>
            <p className="mt-1 text-[10.5px] text-[#6E6E73] leading-snug">
              Povuci mišem ili prstom direktno po videu i obkruži približno dio ili objekat koji želiš blurovati.
            </p>
          </button>

          {/* Mode 3: Frame Region / Zone */}
          <button
            type="button"
            onClick={() => {
              onChangeActiveBlurMode('frame-zone');
              onToggleBlurInteractive(true);
            }}
            data-testid="blur-mode-frame-zone"
            className={`text-left rounded-2xl border p-3 transition cursor-pointer ${
              activeBlurMode === 'frame-zone'
                ? 'border-[#0071E3] bg-[#0071E3]/[0.06] ring-1 ring-[#0071E3]/30'
                : 'border-black/[0.08] bg-[#F9F9FB] hover:border-black/[0.18]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#1D1D1F]">
                <Maximize2 className="h-3.5 w-3.5 text-emerald-600" />
                3. Bluruj Dio Kadra
              </span>
              <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-700">
                Frame Zone
              </span>
            </div>
            <p className="mt-1 text-[10.5px] text-[#6E6E73] leading-snug">
              Bluruj cijelu zonu ili traku video kadra (npr. donji dio, gornji dio, polovinu ekrana ili pravougaonik).
            </p>
          </button>
        </div>

        {/* Mode-specific Quick Action Bar */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3 py-2">
          <div className="flex items-center gap-2 text-[11px] font-semibold text-[#1D1D1F]">
            <span className="text-[#6E6E73]">Trajanje blura:</span>
            {[2, 3, 5, 8].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onChangeDefaultDurationSec(sec)}
                className={`rounded-lg px-2.5 py-0.5 font-mono font-bold transition cursor-pointer ${
                  Math.abs(defaultDurationSec - sec) < 0.1
                    ? 'bg-[#1D1D1F] text-white'
                    : 'bg-white border border-black/[0.08] text-[#1D1D1F] hover:bg-black/[0.04]'
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>

          {activeBlurMode === 'detect' && (
            <button
              type="button"
              onClick={onTriggerAutoDetectAtCenter}
              data-testid="auto-detect-object-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0071E3] px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#0077ED] transition shadow-xs cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Dijagnosticiraj & Detektuj Objekat u Kadru ({defaultDurationSec}s)
            </button>
          )}

          {activeBlurMode === 'lasso' && (
            <button
              type="button"
              onClick={handleAddLassoDefault}
              data-testid="add-lasso-blur-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-amber-600 transition shadow-xs cursor-pointer"
            >
              <Lasso className="h-3.5 w-3.5" />
              Dodaj Obkruženu Masku ({defaultDurationSec}s) ili Crtaj po Videu
            </button>
          )}

          {activeBlurMode === 'frame-zone' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={selectedZonePreset}
                onChange={(e) => setSelectedZonePreset(e.target.value as FrameZonePresetId)}
                className="rounded-xl border border-black/[0.12] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1D1D1F]"
              >
                {FRAME_ZONE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleAddZoneBlur(selectedZonePreset)}
                data-testid="add-zone-blur-btn"
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 transition cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Bluruj Odabrani Dio Kadra
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Diagnostic Confirmation Banner when Mode 1 detects an object */}
      {pendingConfirmRegions.map((pending) => (
        <div
          key={pending.id}
          data-testid="blur-confirm-banner"
          className="rounded-2xl border-2 border-amber-500/60 bg-amber-50 p-3.5 flex flex-wrap items-center justify-between gap-2 shadow-xs"
        >
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0" />
            <div>
              <div className="text-[12.5px] font-bold text-[#1D1D1F]">
                Sistem je detektovao: {pending.label} ({pending.start.toFixed(1)}s – {pending.end.toFixed(1)}s)
              </div>
              <div className="text-[11px] font-medium text-amber-900">
                Provjeri označeni okvir na videu. Potvrdi ako je to objekat (npr. vozilo) koji želiš blurovati!
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onUpdateBlurRegion(pending.id, { confirmed: true })}
              data-testid="confirm-blur-detection-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-[11.5px] font-bold text-white hover:bg-emerald-700 transition shadow-xs cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Potvrdi Detekciju (To je to!)
            </button>
            <button
              type="button"
              onClick={() => onDeleteBlurRegion(pending.id)}
              className="inline-flex items-center gap-1 rounded-xl border border-black/[0.12] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1D1D1F] hover:bg-rose-50 hover:text-rose-700 transition cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Ponovi
            </button>
          </div>
        </div>
      ))}

      {/* Active Blur Regions & Inspector */}
      {blurRegions.length > 0 && selectedRegion && (
        <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5 space-y-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {blurRegions.map((reg, idx) => (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => {
                    onSelectBlurId(reg.id);
                    if (onSeekTimeline && (currentTime < reg.start || currentTime > reg.end)) {
                      onSeekTimeline(reg.start);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                    selectedRegion.id === reg.id
                      ? 'bg-[#0071E3] text-white'
                      : 'border border-black/[0.1] bg-[#F5F5F7] text-[#1D1D1F] hover:bg-black/[0.06]'
                  }`}
                >
                  <span>#{idx + 1}</span>
                  <span className="truncate max-w-[140px]">{reg.label}</span>
                  <span className="font-mono text-[10px] opacity-85">
                    ({reg.start.toFixed(1)}s–{reg.end.toFixed(1)}s)
                  </span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onDeleteBlurRegion(selectedRegion.id)}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" /> Obriši Blur
              </button>
              {blurRegions.length > 1 && (
                <button
                  type="button"
                  onClick={onClearAllBlurRegions}
                  className="rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-2.5 py-1 text-[11px] font-semibold text-[#6E6E73] hover:text-[#1D1D1F] transition cursor-pointer"
                >
                  Obriši Sve ({blurRegions.length})
                </button>
              )}
            </div>
          </div>

          {/* Selected Region Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2.5 border-t border-black/[0.06]">
            {/* Blur Style */}
            <div>
              <label className="block text-[10.5px] font-semibold text-[#6E6E73] mb-1">
                Vrsta Blura (Style)
              </label>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'gaussian', label: 'Gaussian' },
                    { id: 'pixelate', label: 'Mozaik' },
                    { id: 'frosted', label: 'Staklo' },
                  ] as { id: VideoBlurStyle; label: string }[]
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onUpdateBlurRegion(selectedRegion.id, { style: st.id })}
                    className={`rounded-lg py-1 text-[10.5px] font-bold transition cursor-pointer ${
                      selectedRegion.style === st.id
                        ? 'bg-[#1D1D1F] text-white'
                        : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-black/[0.06]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Intensity */}
            <div>
              <div className="flex justify-between text-[10.5px] font-semibold text-[#6E6E73] mb-1">
                <span className="inline-flex items-center gap-1">
                  <Sliders className="h-3 w-3 text-[#0071E3]" /> Jačina Blura
                </span>
                <span className="font-mono font-bold text-[#0071E3]">{selectedRegion.intensity}px</span>
              </div>
              <input
                type="range"
                min={6}
                max={45}
                step={1}
                value={selectedRegion.intensity}
                onChange={(e) =>
                  onUpdateBlurRegion(selectedRegion.id, {
                    intensity: parseInt(e.target.value, 10),
                  })
                }
                className="w-full accent-[#0071E3]"
              />
            </div>

            {/* Time Start & End */}
            <div>
              <div className="flex justify-between text-[10.5px] font-semibold text-[#6E6E73] mb-1">
                <span>Vrijeme (Od – Do)</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBlurRegion(selectedRegion.id, {
                      start: 0,
                      end: Math.round(totalTimelineDuration * 100) / 100,
                    })
                  }
                  className="text-[10px] font-bold text-[#0071E3] hover:underline cursor-pointer"
                >
                  Cijeli video
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, selectedRegion.end - 0.2)}
                  step={0.1}
                  value={selectedRegion.start}
                  onChange={(e) =>
                    onUpdateBlurRegion(selectedRegion.id, {
                      start: Math.max(0, parseFloat(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded-lg border border-black/[0.12] bg-[#F9F9FB] px-2 py-1 font-mono text-[11px] font-bold text-[#1D1D1F]"
                />
                <span className="text-[#86868B] text-xs font-bold">–</span>
                <input
                  type="number"
                  min={selectedRegion.start + 0.2}
                  max={totalTimelineDuration}
                  step={0.1}
                  value={selectedRegion.end}
                  onChange={(e) =>
                    onUpdateBlurRegion(selectedRegion.id, {
                      end: Math.min(
                        totalTimelineDuration,
                        Math.max(selectedRegion.start + 0.2, parseFloat(e.target.value) || 1)
                      ),
                    })
                  }
                  className="w-full rounded-lg border border-black/[0.12] bg-[#F9F9FB] px-2 py-1 font-mono text-[11px] font-bold text-[#1D1D1F]"
                />
              </div>
            </div>

            {/* Object Motion Trajectory (Stationary vs Moving Vehicle) */}
            <div>
              <label className="block text-[10.5px] font-semibold text-[#6E6E73] mb-1">
                <Move className="inline h-3 w-3 text-[#0071E3] mr-1" />
                Kretanje Objekta (Praćenje)
              </label>
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() => handleSetMovingTrajectory(selectedRegion, 'stationary')}
                  className="rounded-lg bg-[#F5F5F7] border border-black/[0.08] py-1 text-[10px] font-bold text-[#1D1D1F] hover:bg-black/[0.06] cursor-pointer"
                >
                  Stoji
                </button>
                <button
                  type="button"
                  onClick={() => handleSetMovingTrajectory(selectedRegion, 'left-to-right')}
                  className="rounded-lg bg-[#F5F5F7] border border-black/[0.08] py-1 text-[10px] font-bold text-[#1D1D1F] hover:bg-black/[0.06] cursor-pointer"
                >
                  Ide Desno →
                </button>
                <button
                  type="button"
                  onClick={() => handleSetMovingTrajectory(selectedRegion, 'right-to-left')}
                  className="rounded-lg bg-[#F5F5F7] border border-black/[0.08] py-1 text-[10px] font-bold text-[#1D1D1F] hover:bg-black/[0.06] cursor-pointer"
                >
                  ← Ide Lijevo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
