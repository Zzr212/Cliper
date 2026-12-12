import React, { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Clock,
  Copy,
  Mic,
  Palette,
  Play,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react';
import {
  TEXT_ANIMATION_OPTIONS,
  TEXT_BG_SWATCHES,
  TEXT_COLOR_SWATCHES,
  TEXT_FONT_OPTIONS,
  TEXT_STYLE_PRESETS,
} from '../data/textOverlays';
import type { TextOverlayFillStyle, TextOverlayItem } from '../types/studio';
import {
  TEXT_FILL_STYLE_OPTIONS,
  TEXT_GRADIENT_PALETTES,
} from '../utils/textMotionEngine';
import { formatTimecode } from '../utils/youtube';

interface TextOverlayPanelProps {
  items: TextOverlayItem[];
  selectedId: string | null;
  totalDuration: number;
  onSelect: (id: string | null) => void;
  onAdd: () => void;
  onUpdate: (id: string, patch: Partial<TextOverlayItem>) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onSeekTo: (time: number) => void;
  onOpenVoiceOverStudio?: () => void;
}

type TextSubTab = 'style' | 'font' | 'animation' | 'timing';

function renderFillPreviewGlyph(styleId: TextOverlayFillStyle): React.ReactNode {
  if (styleId === 'hollow-outline') {
    return (
      <span
        className="text-base font-black leading-none"
        style={{
          color: 'transparent',
          WebkitTextFillColor: 'transparent',
          WebkitTextStroke: '1.5px #FFFFFF',
        }}
      >
        Aa
      </span>
    );
  }
  if (styleId === 'frosted-glass') {
    return (
      <span
        className="relative inline-flex items-center justify-center rounded-md border border-white/25 bg-white/15 px-1.5 py-0.5 text-sm font-black leading-none text-white/45 backdrop-blur-md"
        style={{ WebkitTextStroke: '0.8px rgba(255,255,255,0.9)' }}
      >
        Aa
      </span>
    );
  }
  if (styleId === 'multi-gradient') {
    return (
      <span
        className="bg-clip-text text-base font-black leading-none text-transparent"
        style={{ backgroundImage: 'linear-gradient(120deg, #38BDF8, #818CF8, #F472B6)' }}
      >
        Aa
      </span>
    );
  }
  if (styleId === 'multi-letter') {
    return (
      <span className="text-base font-black leading-none">
        <span className="text-[#FF3B30]">A</span>
        <span className="text-[#FFE600]">b</span>
        <span className="text-[#30D158]">C</span>
      </span>
    );
  }
  if (styleId === 'neon-hollow') {
    return (
      <span
        className="text-base font-black leading-none"
        style={{
          color: 'transparent',
          WebkitTextFillColor: 'transparent',
          WebkitTextStroke: '1.4px #38BDF8',
          filter: 'drop-shadow(0 0 6px #38BDF8)',
        }}
      >
        Aa
      </span>
    );
  }
  if (styleId === 'chrome-metal') {
    return (
      <span
        className="bg-clip-text text-base font-black leading-none text-transparent"
        style={{
          backgroundImage: 'linear-gradient(180deg, #FFFFFF 0%, #CBD5E1 35%, #475569 55%, #F8FAFC 80%)',
        }}
      >
        Aa
      </span>
    );
  }
  if (styleId === 'extrude-3d') {
    return (
      <span
        className="text-base font-black leading-none text-[#FFE600]"
        style={{ textShadow: '1px 1px 0 #1E293B, 2px 2px 0 #1E293B, 3px 3px 0 #0F172A' }}
      >
        Aa
      </span>
    );
  }
  return <span className="text-base font-black leading-none text-white">Aa</span>;
}

export const TextOverlayPanel: React.FC<TextOverlayPanelProps> = ({
  items,
  selectedId,
  totalDuration,
  onSelect,
  onAdd,
  onUpdate,
  onDuplicate,
  onDelete,
  onSeekTo,
  onOpenVoiceOverStudio,
}) => {
  const [subTab, setSubTab] = useState<TextSubTab>('style');
  const active = items.find((i) => i.id === selectedId) ?? items[0] ?? null;
  const activeFillStyle: TextOverlayFillStyle = active?.fillStyle ?? 'solid';

  const triggerReplayMotion = () => {
    window.dispatchEvent(new CustomEvent('clipstudio:replay-text-motion'));
  };

  return (
    <div className="flex flex-col gap-3" data-testid="text-overlay-panel">
      {/* Header: Add Text + Voice Over Studio + Layer Selector Chips */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 apple-scroll">
          <button
            type="button"
            data-testid="add-text-overlay-btn"
            onClick={onAdd}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#0071E3] px-3 text-xs font-semibold text-white shadow-xs transition-all hover:bg-[#0077ED] active:scale-[0.98] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add text</span>
          </button>

          {onOpenVoiceOverStudio && (
            <button
              type="button"
              data-testid="open-voiceover-from-text-btn"
              onClick={onOpenVoiceOverStudio}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#1D1D1F] px-3 text-xs font-semibold text-white shadow-xs transition-all hover:bg-[#2C2C2E] active:scale-[0.98] cursor-pointer"
            >
              <Mic className="h-3.5 w-3.5 text-sky-400" />
              <span>Voice Over (24 Voices)</span>
            </button>
          )}

          {items.map((item, idx) => {
            const selected = active?.id === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`text-layer-chip-${idx}`}
                onClick={() => {
                  onSelect(item.id);
                  onSeekTo(item.start);
                }}
                className={`inline-flex h-9 max-w-[130px] shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                  selected
                    ? 'border-[#0071E3] bg-[#0071E3]/10 text-[#0071E3]'
                    : 'border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-black/[0.03]'
                }`}
              >
                <Type className="h-3 w-3 shrink-0" />
                <span className="truncate">{item.text || `Text ${idx + 1}`}</span>
              </button>
            );
          })}
        </div>

        {active && (
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => onDuplicate(active.id)}
              title="Duplicate text layer"
              aria-label="Duplicate text layer"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2.5 text-[11px] font-semibold text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              <span className="sm:hidden">Duplicate</span>
            </button>
            <button
              type="button"
              onClick={() => onDelete(active.id)}
              title="Delete text layer"
              aria-label="Delete text layer"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2.5 text-[11px] font-semibold text-[#6E6E73] hover:bg-red-50 hover:text-[#DC2626] cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="sm:hidden">Delete</span>
            </button>
          </div>
        )}
      </div>

      {!active ? (
        <div className="rounded-2xl border border-dashed border-black/[0.12] bg-white/80 px-4 py-6 text-center text-xs text-[#6E6E73]">
          Click <strong className="text-[#1D1D1F]">Add text</strong> to place a title anywhere on your video. Drag to move, drag the blue corner to resize, and pick smooth animations or hollow/frosted letter styles.
        </div>
      ) : (
        <>
          {/* Text Input + Sub-tabs */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <input
                type="text"
                data-testid="text-overlay-input"
                value={active.text}
                onChange={(e) => onUpdate(active.id, { text: e.target.value })}
                placeholder="Type your overlay text..."
                aria-label="Text overlay content"
                className="h-10 w-full flex-1 rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 text-sm font-semibold text-[#1D1D1F] focus:border-[#0071E3] focus:bg-white focus:outline-none"
              />

              <div className="grid grid-cols-4 gap-1 rounded-xl bg-black/[0.05] p-1 sm:inline-flex sm:shrink-0">
                {(
                  [
                    { id: 'style', label: 'Style', Icon: Palette },
                    { id: 'font', label: 'Font', Icon: Type },
                    { id: 'animation', label: 'Motion', Icon: Sparkles },
                    { id: 'timing', label: 'Timing', Icon: Clock },
                  ] as const
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    data-testid={`text-subtab-${id}`}
                    onClick={() => setSubTab(id)}
                    className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-all cursor-pointer ${
                      subTab === id
                        ? 'bg-white text-[#1D1D1F] shadow-xs'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Sub-tab 1: Style (Letter Fill Effects, Quick Presets, Color, Background, Typography Sliders) */}
          {subTab === 'style' && (
            <div className="flex flex-col gap-3">
              {/* Instant Pro Look Presets */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 apple-scroll">
                {TEXT_STYLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`text-preset-${preset.id}`}
                    onClick={() => onUpdate(active.id, preset.patch)}
                    className="h-8 shrink-0 rounded-xl border border-black/[0.08] bg-white px-3 text-[11px] font-semibold text-[#1D1D1F] hover:border-[#0071E3] hover:text-[#0071E3] transition-colors cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Letter Fill Style Selector (Solid, Hollow Outline, Frosted Blur, Gradient, Multi-Color, Neon, Chrome, 3D) */}
              <div className="rounded-2xl border border-black/[0.08] bg-white p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1D1D1F]">
                    Letter Fill & Edge Style
                  </span>
                  <span className="text-[10px] font-medium text-[#6E6E73]">
                    Hollow • Frosted Blur • Multi-Color
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {TEXT_FILL_STYLE_OPTIONS.map((opt) => {
                    const selected = activeFillStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`text-fill-${opt.id}`}
                        onClick={() => {
                          const patch: Partial<TextOverlayItem> = { fillStyle: opt.id };
                          if (opt.id === 'hollow-outline' || opt.id === 'neon-hollow') {
                            patch.bgOpacity = 0;
                            if (!active.strokeWidth) patch.strokeWidth = 3;
                            if (!active.strokeColor || active.strokeColor === '#000000') {
                              patch.strokeColor = active.color || '#FFFFFF';
                            }
                          } else if (opt.id === 'frosted-glass') {
                            patch.bgOpacity = 0;
                            if (!active.strokeWidth) patch.strokeWidth = 2;
                            if (!active.strokeColor || active.strokeColor === '#000000') {
                              patch.strokeColor = '#FFFFFF';
                            }
                          } else if (opt.id === 'multi-letter' && !active.gradientColors?.length) {
                            patch.gradientColors = TEXT_GRADIENT_PALETTES[3].colors;
                          } else if (opt.id === 'multi-gradient' && !active.gradientColors?.length) {
                            patch.gradientColors = TEXT_GRADIENT_PALETTES[0].colors;
                          }
                          onUpdate(active.id, patch);
                        }}
                        className={`flex items-center gap-2 rounded-xl border p-2 text-left transition-all cursor-pointer ${
                          selected
                            ? 'border-[#0071E3] bg-[#0071E3]/8 ring-1 ring-[#0071E3]/30'
                            : 'border-black/[0.08] bg-[#FAFAFC] hover:border-black/20'
                        }`}
                      >
                        <div className="flex h-8 w-9 shrink-0 items-center justify-center rounded-lg bg-[#141418]">
                          {renderFillPreviewGlyph(opt.id)}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-[11px] font-semibold text-[#1D1D1F]">
                            {opt.label}
                          </div>
                          <div className="truncate text-[9px] text-[#6E6E73]">
                            {opt.shortDesc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Multi-Color / Gradient Palette Picker */}
                {(activeFillStyle === 'multi-gradient' || activeFillStyle === 'multi-letter') && (
                  <div className="mt-2.5 border-t border-black/[0.06] pt-2.5">
                    <span className="mb-1.5 block text-[11px] font-semibold text-[#6E6E73]">
                      Color Palette
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {TEXT_GRADIENT_PALETTES.map((pal) => {
                        const isMatch =
                          JSON.stringify(active.gradientColors) === JSON.stringify(pal.colors);
                        return (
                          <button
                            key={pal.id}
                            type="button"
                            data-testid={`text-palette-${pal.id}`}
                            onClick={() => onUpdate(active.id, { gradientColors: pal.colors })}
                            className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-[11px] font-semibold transition-all cursor-pointer ${
                              isMatch
                                ? 'border-[#0071E3] bg-[#0071E3]/10 text-[#0071E3]'
                                : 'border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-[#F5F5F7]'
                            }`}
                          >
                            <span
                              className="h-3.5 w-6 rounded-sm"
                              style={{
                                backgroundImage: `linear-gradient(90deg, ${pal.colors.join(', ')})`,
                              }}
                            />
                            <span>{pal.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5 space-y-3">
                  <div>
                    <span className="text-xs font-semibold text-[#1D1D1F]">
                      {activeFillStyle === 'hollow-outline' || activeFillStyle === 'neon-hollow'
                        ? 'Edge / Glow Color'
                        : 'Text Color'}
                    </span>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {TEXT_COLOR_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Color ${hex}`}
                          onClick={() =>
                            onUpdate(
                              active.id,
                              activeFillStyle === 'hollow-outline' ||
                                activeFillStyle === 'neon-hollow' ||
                                activeFillStyle === 'frosted-glass'
                                ? { color: hex, strokeColor: hex }
                                : { color: hex }
                            )
                          }
                          style={{ backgroundColor: hex }}
                          className={`h-7 w-7 rounded-full border transition-transform hover:scale-110 cursor-pointer ${
                            active.color.toLowerCase() === hex.toLowerCase()
                              ? 'ring-2 ring-[#0071E3] ring-offset-2 border-black/20'
                              : 'border-black/15'
                          }`}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Custom text color"
                        value={active.color}
                        onChange={(e) =>
                          onUpdate(
                            active.id,
                            activeFillStyle === 'hollow-outline' ||
                              activeFillStyle === 'neon-hollow' ||
                              activeFillStyle === 'frosted-glass'
                              ? { color: e.target.value, strokeColor: e.target.value }
                              : { color: e.target.value }
                          )
                        }
                        className="h-7 w-7 cursor-pointer rounded-full border border-black/15 bg-transparent p-0"
                      />
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-[#1D1D1F]">Background Box</span>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {TEXT_BG_SWATCHES.map((bg) => {
                        const isMatch =
                          (bg.opacity === 0 && active.bgOpacity === 0) ||
                          (bg.opacity > 0 &&
                            active.bgOpacity > 0 &&
                            active.bgColor.toLowerCase() === bg.color.toLowerCase());
                        return (
                          <button
                            key={bg.label}
                            type="button"
                            onClick={() =>
                              onUpdate(active.id, { bgColor: bg.color, bgOpacity: bg.opacity })
                            }
                            className={`h-7 rounded-lg border px-2 text-[11px] font-medium transition-colors cursor-pointer ${
                              isMatch
                                ? 'border-[#0071E3] bg-[#0071E3] text-white'
                                : 'border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                            }`}
                          >
                            {bg.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <label className="flex flex-col gap-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="font-medium text-[#6E6E73]">Bg Opacity</span>
                        <span className="font-mono-tabular font-semibold text-[#1D1D1F]">
                          {Math.round(active.bgOpacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(active.bgOpacity * 100)}
                        onChange={(e) =>
                          onUpdate(active.id, { bgOpacity: Number(e.target.value) / 100 })
                        }
                        className="w-full accent-[#0071E3]"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="font-medium text-[#6E6E73]">Corners</span>
                        <span className="font-mono-tabular font-semibold text-[#1D1D1F]">
                          {active.borderRadius ?? 12}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={36}
                        value={active.borderRadius ?? 12}
                        onChange={(e) =>
                          onUpdate(active.id, { borderRadius: Number(e.target.value) })
                        }
                        className="w-full accent-[#0071E3]"
                      />
                    </label>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5 rounded-2xl border border-black/[0.08] bg-white p-3.5">
                  <label className="flex flex-col gap-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="font-medium text-[#6E6E73]">Font Size</span>
                      <span className="font-mono-tabular font-semibold text-[#1D1D1F]">
                        {active.fontSize}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={110}
                      value={active.fontSize}
                      onChange={(e) => onUpdate(active.id, { fontSize: Number(e.target.value) })}
                      className="w-full accent-[#0071E3]"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="font-medium text-[#6E6E73]">Scale</span>
                        <span className="font-mono-tabular font-semibold text-[#1D1D1F]">
                          {active.scale.toFixed(2)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.4}
                        max={3}
                        step={0.05}
                        value={active.scale}
                        onChange={(e) => onUpdate(active.id, { scale: Number(e.target.value) })}
                        className="w-full accent-[#0071E3]"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="font-medium text-[#6E6E73]">Tracking</span>
                        <span className="font-mono-tabular font-semibold text-[#1D1D1F]">
                          {(active.letterSpacing ?? 0).toFixed(2)}em
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-0.05}
                        max={0.22}
                        step={0.01}
                        value={active.letterSpacing ?? 0}
                        onChange={(e) =>
                          onUpdate(active.id, { letterSpacing: Number(e.target.value) })
                        }
                        className="w-full accent-[#0071E3]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="font-medium text-[#6E6E73]">Outline</span>
                        <span className="font-mono-tabular font-semibold text-[#1D1D1F]">
                          {active.strokeWidth}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={8}
                        step={1}
                        value={active.strokeWidth}
                        onChange={(e) =>
                          onUpdate(active.id, { strokeWidth: Number(e.target.value) })
                        }
                        className="w-full accent-[#0071E3]"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="font-medium text-[#6E6E73]">Shadow</span>
                        <span className="font-mono-tabular font-semibold text-[#1D1D1F]">
                          {Math.round((active.shadowIntensity ?? 1) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={200}
                        step={10}
                        value={Math.round((active.shadowIntensity ?? 1) * 100)}
                        onChange={(e) =>
                          onUpdate(active.id, { shadowIntensity: Number(e.target.value) / 100 })
                        }
                        className="w-full accent-[#0071E3]"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="inline-flex rounded-lg bg-[#F5F5F7] p-0.5">
                      {(
                        [
                          { id: 'left', Icon: AlignLeft },
                          { id: 'center', Icon: AlignCenter },
                          { id: 'right', Icon: AlignRight },
                        ] as const
                      ).map(({ id, Icon }) => (
                        <button
                          key={id}
                          type="button"
                          aria-label={`Align ${id}`}
                          onClick={() => onUpdate(active.id, { align: id })}
                          className={`flex h-7 w-8 items-center justify-center rounded-md cursor-pointer ${
                            active.align === id
                              ? 'bg-white text-[#0071E3] shadow-xs'
                              : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdate(active.id, { uppercase: !active.uppercase })}
                        className={`h-7 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer ${
                          active.uppercase
                            ? 'bg-[#1D1D1F] text-white'
                            : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                        }`}
                      >
                        AA
                      </button>

                      <button
                        type="button"
                        onClick={() => onUpdate(active.id, { x: 50, y: 50, rotation: 0 })}
                        className="h-7 rounded-lg bg-[#F5F5F7] px-2.5 text-[11px] font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
                      >
                        Center
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Sub-tab 2: Font Picker */}
          {subTab === 'font' && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {TEXT_FONT_OPTIONS.map((font) => {
                const selected = active.fontFamily === font.fontFamily;
                return (
                  <button
                    key={font.id}
                    type="button"
                    data-testid={`text-font-${font.id}`}
                    onClick={() =>
                      onUpdate(active.id, {
                        fontFamily: font.fontFamily,
                        fontWeight: font.defaultWeight,
                      })
                    }
                    className={`flex flex-col items-center justify-center rounded-2xl border p-3 text-center transition-all cursor-pointer ${
                      selected
                        ? 'border-[#0071E3] bg-[#0071E3]/8 ring-2 ring-[#0071E3]/25'
                        : 'border-black/[0.08] bg-white hover:border-black/25'
                    }`}
                  >
                    <span
                      className="text-base text-[#1D1D1F]"
                      style={{ fontFamily: font.fontFamily, fontWeight: font.defaultWeight }}
                    >
                      Aa Bb
                    </span>
                    <span className="mt-1 truncate text-[10px] font-medium text-[#6E6E73]">
                      {font.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Sub-tab 3: Smooth Extended Animation Controls + Live Preview Cards */}
          {subTab === 'animation' && (
            <div className="flex flex-col gap-3">
              {/* Duration, Replay & Continuous Motion Bar */}
              <div className="flex flex-col gap-2.5 rounded-2xl border border-black/[0.08] bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
                <label className="flex flex-1 flex-col gap-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="font-semibold text-[#1D1D1F]">Animation Duration</span>
                    <span className="font-mono-tabular font-semibold text-[#0071E3]">
                      {(active.animationDuration ?? 1.2).toFixed(1)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    data-testid="text-anim-duration-slider"
                    min={0.5}
                    max={3.0}
                    step={0.1}
                    value={active.animationDuration ?? 1.2}
                    onChange={(e) => {
                      onUpdate(active.id, { animationDuration: Number(e.target.value) });
                      triggerReplayMotion();
                    }}
                    className="w-full accent-[#0071E3]"
                  />
                </label>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="text-anim-replay-btn"
                    onClick={triggerReplayMotion}
                    className="inline-flex h-9 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl border border-black/[0.08] bg-[#F5F5F7] px-3 text-xs font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED] cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Replay</span>
                  </button>

                  <button
                    type="button"
                    data-testid="text-anim-loop-toggle"
                    onClick={() => {
                      onUpdate(active.id, { animationLoop: active.animationLoop === false });
                      triggerReplayMotion();
                    }}
                    className={`inline-flex h-9 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                      active.animationLoop !== false
                        ? 'border-[#0071E3]/40 bg-[#0071E3]/10 text-[#0071E3]'
                        : 'border-black/[0.08] bg-[#F5F5F7] text-[#6E6E73]'
                    }`}
                  >
                    <Repeat className="h-3.5 w-3.5" />
                    <span>Loop: {active.animationLoop !== false ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
                {TEXT_ANIMATION_OPTIONS.map((opt) => {
                  const selected = active.animation === opt.id;
                  const animated = opt.id !== 'none';
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`text-anim-${opt.id}`}
                      data-animated={animated ? 'true' : 'false'}
                      onClick={() => {
                        onUpdate(active.id, { animation: opt.id });
                        triggerReplayMotion();
                      }}
                      className={`flex flex-col overflow-hidden rounded-2xl border text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-[#0071E3] ring-2 ring-[#0071E3]/25'
                          : 'border-black/[0.08] bg-white hover:border-black/25'
                      }`}
                    >
                      <div className="preview-loop-host relative flex h-11 w-full items-center justify-center overflow-hidden bg-[#111114] px-2">
                        <span
                          className={`text-xs font-bold text-white ${opt.previewClass}`}
                          style={{
                            fontFamily: active.fontFamily,
                            ['--text-anim-dur' as string]: '1400ms',
                          }}
                        >
                          Clip Text
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1 bg-white px-2.5 py-1.5">
                        <span className="truncate text-[11px] font-semibold text-[#1D1D1F]">
                          {opt.label}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sub-tab 4: Timeline Visibility Window */}
          {subTab === 'timing' && (
            <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#1D1D1F]">
                  Display Duration on Timeline
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdate(active.id, {
                      start: 0,
                      end: Math.round(totalDuration * 100) / 100,
                    })
                  }
                  className="h-7 shrink-0 rounded-lg bg-[#0071E3]/10 px-2.5 text-[11px] font-semibold text-[#0071E3] hover:bg-[#0071E3]/15 cursor-pointer"
                >
                  Full ({formatTimecode(totalDuration, false)})
                </button>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium text-[#6E6E73]">Show from (sec)</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0}
                    max={Math.max(0.2, active.end - 0.2)}
                    value={active.start}
                    onChange={(e) => {
                      const v = Math.max(0, Math.min(active.end - 0.2, Number(e.target.value) || 0));
                      onUpdate(active.id, { start: Math.round(v * 100) / 100 });
                    }}
                    className="h-9 rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 font-mono-tabular text-xs font-semibold text-[#1D1D1F]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium text-[#6E6E73]">Hide at (sec)</span>
                  <input
                    type="number"
                    step={0.1}
                    min={active.start + 0.2}
                    max={Math.max(active.start + 0.5, totalDuration)}
                    value={active.end}
                    onChange={(e) => {
                      const v = Math.min(
                        totalDuration,
                        Math.max(active.start + 0.2, Number(e.target.value) || totalDuration)
                      );
                      onUpdate(active.id, { end: Math.round(v * 100) / 100 });
                    }}
                    className="h-9 rounded-xl border border-black/[0.1] bg-[#F5F5F7] px-3 font-mono-tabular text-xs font-semibold text-[#1D1D1F]"
                  />
                </label>
              </div>
              <p className="mt-2 text-[11px] text-[#6E6E73]">
                You can also drag the purple text bar edges directly inside the Timeline tab.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
};
