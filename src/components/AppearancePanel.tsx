import React, { useMemo, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Check,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import { ANIMATION_CATEGORIES, ANIMATION_OPTIONS } from '../data/captionStyles';
import type {
  AnimationCategory,
  CaptionAlign,
  CaptionOverrides,
  CaptionPosition,
  CaptionPositionPreset,
  CaptionStylePreset,
} from '../types/studio';
import { getPreviewAnimClass } from './StyleGallery';

import type { ClipEditScope } from '../utils/clipScopeUtils';

interface AppearancePanelProps {
  section: 'animations' | 'appearance';
  stylePreset: CaptionStylePreset;
  position: CaptionPosition;
  onChangePosition: (next: CaptionPosition) => void;
  overrides: CaptionOverrides;
  onChangeOverrides: (next: CaptionOverrides) => void;
  onResetOverrides: () => void;
  isSplit?: boolean;
  activeClipNumber?: number;
  captionScope?: ClipEditScope;
  onChangeCaptionScope?: (scope: ClipEditScope) => void;
  onApplyPositionToAllClips?: () => void;
}

const SWATCHES = [
  '#FFFFFF',
  '#FFE600',
  '#0A84FF',
  '#30D158',
  '#FF375F',
  '#FF9F0A',
  '#BF5AF2',
  '#00F0FF',
  '#09090B',
];

export const AppearancePanel: React.FC<AppearancePanelProps> = ({
  section,
  stylePreset,
  position,
  onChangePosition,
  overrides,
  onChangeOverrides,
  onResetOverrides,
  isSplit = false,
  activeClipNumber = 1,
  captionScope = 'clip',
  onChangeCaptionScope,
  onApplyPositionToAllClips,
}) => {
  const [animCategory, setAnimCategory] = useState<AnimationCategory | 'All'>('All');
  const [animQuery, setAnimQuery] = useState('');

  const filteredAnims = useMemo(() => {
    const q = animQuery.trim().toLowerCase();
    return ANIMATION_OPTIONS.filter((a) => {
      const catOk = animCategory === 'All' || a.category === animCategory;
      const qOk =
        !q ||
        a.label.toLowerCase().includes(q) ||
        a.desc.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [animCategory, animQuery]);

  const setPresetPos = (preset: CaptionPositionPreset) => {
    const yMap: Record<CaptionPositionPreset, number> = {
      top: 18,
      middle: 50,
      bottom: 78,
    };
    onChangePosition({ ...position, preset, offsetY: yMap[preset] });
  };

  const setAlign = (align: CaptionAlign) => {
    onChangePosition({ ...position, align });
  };

  if (section === 'animations') {
    return (
      <div className="flex flex-col gap-3" data-testid="animations-panel">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B]" />
          <input
            type="search"
            value={animQuery}
            onChange={(e) => setAnimQuery(e.target.value)}
            placeholder={`Search ${ANIMATION_OPTIONS.length} caption animations...`}
            aria-label="Search caption animations"
            className="h-9 w-full rounded-xl border border-black/[0.08] bg-white pl-8 pr-3 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:outline-none"
          />
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1 apple-scroll">
          {(['All', ...ANIMATION_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setAnimCategory(cat)}
              className={`h-8 shrink-0 rounded-full px-3 text-xs font-medium transition-colors cursor-pointer ${
                animCategory === cat
                  ? 'bg-[#1D1D1F] text-white'
                  : 'border border-black/[0.08] bg-white text-[#6E6E73]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {filteredAnims.map((anim) => {
            const active = overrides.animation === anim.id;
            const previewAnim = getPreviewAnimClass(anim.id);
            return (
              <button
                key={anim.id}
                type="button"
                data-testid={`anim-card-${anim.id}`}
                onClick={() => onChangeOverrides({ ...overrides, animation: anim.id })}
                className={`flex flex-col overflow-hidden rounded-2xl border text-left transition-all cursor-pointer ${
                  active
                    ? 'border-[#0071E3] ring-2 ring-[#0071E3]/25'
                    : 'border-black/[0.08] bg-white hover:border-black/25'
                }`}
              >
                {/* Continuous Live Animation Preview Strip */}
                <div
                  className="preview-loop-host relative flex h-14 w-full items-center justify-center overflow-hidden px-2"
                  style={{
                    background:
                      'radial-gradient(circle at 30% 25%, #27272A 0%, #111113 70%, #09090B 100%)',
                  }}
                >
                  {previewAnim.isAnimated && (
                    <span className="pointer-events-none absolute left-1.5 top-1.5 inline-flex items-center rounded-full bg-white/10 p-0.5 text-[#64D2FF]">
                      <Sparkles className="h-2.5 w-2.5" />
                    </span>
                  )}

                  <span
                    className={`relative inline-flex items-center gap-1 text-xs font-bold text-white ${previewAnim.containerAnim}`}
                    style={{ fontFamily: stylePreset.fontFamily }}
                  >
                    <span
                      style={
                        anim.id === 'hollow-glass'
                          ? {
                              color: 'rgba(255,255,255,0.12)',
                              WebkitTextStroke: '1px #FFFFFF',
                            }
                          : undefined
                      }
                    >
                      Word
                    </span>
                    <span
                      className={`relative inline-block ${previewAnim.wordAnim}`}
                      style={{
                        color:
                          anim.id === 'hollow-glass'
                            ? 'rgba(255,255,255,0.12)'
                            : anim.id === 'karaoke-box'
                            ? '#09090B'
                            : stylePreset.highlightColor,
                        WebkitTextStroke:
                          anim.id === 'hollow-glass'
                            ? `1px ${stylePreset.highlightColor}`
                            : undefined,
                        backgroundColor:
                          anim.id === 'karaoke-box' ? stylePreset.highlightColor : undefined,
                        borderRadius: anim.id === 'karaoke-box' ? '4px' : undefined,
                        padding: anim.id === 'karaoke-box' ? '0 4px' : undefined,
                        borderBottom:
                          previewAnim.isUnderline || anim.id === 'beam-slide'
                            ? `2px solid ${stylePreset.highlightColor}`
                            : undefined,
                        border:
                          anim.id === 'ring-focus'
                            ? `1.5px solid ${stylePreset.highlightColor}`
                            : undefined,
                        paddingLeft: anim.id === 'ring-focus' ? '4px' : undefined,
                        paddingRight: anim.id === 'ring-focus' ? '4px' : undefined,
                      }}
                    >
                      {anim.id === 'cube-hop' && (
                        <span
                          aria-hidden="true"
                          className="anim-cube-hop-marker absolute -top-2.5 left-1/2 block h-2 w-2 rounded-[2px]"
                          style={{ backgroundColor: stylePreset.highlightColor }}
                        />
                      )}
                      {anim.id === 'dot-bounce' && (
                        <span
                          aria-hidden="true"
                          className="anim-dot-bounce-marker absolute -top-2.5 left-1/2 block h-2 w-2 rounded-full"
                          style={{ backgroundColor: stylePreset.highlightColor }}
                        />
                      )}
                      {anim.id === 'spark-jump' && (
                        <span
                          aria-hidden="true"
                          className="anim-spark-jump-marker absolute -top-2.5 left-1/2 block h-2 w-2 rotate-45"
                          style={{ backgroundColor: stylePreset.highlightColor }}
                        />
                      )}
                      {anim.id === 'wavy-trail' && (
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 60 12"
                          className="pointer-events-none absolute -bottom-2 left-0 h-2.5 w-full overflow-visible"
                        >
                          <path
                            d="M 0 8 Q 15 1, 30 7 T 60 4"
                            fill="none"
                            stroke={stylePreset.highlightColor}
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeDasharray="36 22"
                            className="anim-wavy-path"
                          />
                        </svg>
                      )}
                      Motion
                    </span>
                    {anim.id === 'typewriter-cursor' && (
                      <span
                        aria-hidden="true"
                        className="anim-cursor-blink inline-block h-3.5 w-[2px]"
                        style={{ backgroundColor: stylePreset.highlightColor }}
                      />
                    )}
                  </span>

                  {active && (
                    <span className="absolute right-1.5 top-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[#0071E3] text-white">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>

                <div className="bg-white px-2.5 py-2">
                  <p className="truncate text-xs font-semibold text-[#1D1D1F]">{anim.label}</p>
                  <p className="mt-0.5 line-clamp-1 text-[10px] text-[#6E6E73]">{anim.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Appearance & Typography Tuning
  return (
    <div className="flex flex-col gap-3" data-testid="appearance-panel">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[#1D1D1F]">
          Position, Typography &amp; Colors
        </span>
        <button
          type="button"
          onClick={onResetOverrides}
          className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#6E6E73] hover:bg-black/5 hover:text-[#1D1D1F] cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset</span>
        </button>
      </div>

      {/* Position & Alignment */}
      <div className="rounded-2xl border border-black/[0.08] bg-white p-3.5">
        {isSplit && (
          <div
            data-testid="caption-position-scope-bar"
            className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#0071E3]/25 bg-[#0071E3]/[0.06] px-2.5 py-1.5"
          >
            <span className="text-[11px] font-semibold text-[#005BB5]">
              {captionScope === 'clip'
                ? `Title position applies to Clip #${activeClipNumber} only`
                : 'Title position applies to all clips'}
            </span>
            <div className="flex items-center gap-1">
              {onChangeCaptionScope && (
                <div className="inline-flex rounded-lg bg-white p-0.5 border border-black/[0.08]">
                  <button
                    type="button"
                    data-testid="caption-scope-clip-btn"
                    onClick={() => onChangeCaptionScope('clip')}
                    className={`h-6 rounded-md px-2 text-[10px] font-bold cursor-pointer ${
                      captionScope === 'clip'
                        ? 'bg-[#0071E3] text-white'
                        : 'text-[#6E6E73]'
                    }`}
                  >
                    Clip #{activeClipNumber}
                  </button>
                  <button
                    type="button"
                    data-testid="caption-scope-all-btn"
                    onClick={() => onChangeCaptionScope('all')}
                    className={`h-6 rounded-md px-2 text-[10px] font-bold cursor-pointer ${
                      captionScope === 'all'
                        ? 'bg-[#1D1D1F] text-white'
                        : 'text-[#6E6E73]'
                    }`}
                  >
                    All
                  </button>
                </div>
              )}
              {captionScope === 'clip' && onApplyPositionToAllClips && (
                <button
                  type="button"
                  onClick={onApplyPositionToAllClips}
                  className="h-6 rounded-lg border border-[#0071E3]/30 bg-white px-2 text-[10px] font-semibold text-[#0071E3] hover:bg-[#0071E3]/10 cursor-pointer"
                >
                  Copy to all
                </button>
              )}
            </div>
          </div>
        )}
        <div className="grid grid-cols-3 gap-1.5">
          {(['top', 'middle', 'bottom'] as CaptionPositionPreset[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPresetPos(p)}
              className={`h-9 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                position.preset === p
                  ? 'bg-[#0071E3] text-white'
                  : 'bg-[#F5F5F7] text-[#1D1D1F]'
              }`}
            >
              {p === 'top' ? 'Top' : p === 'middle' ? 'Center' : 'Bottom'}
            </button>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
              <span>Vertical height</span>
              <span className="font-mono-tabular">{position.offsetY}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={90}
              value={position.offsetY}
              onChange={(e) => onChangePosition({ ...position, offsetY: Number(e.target.value) })}
              className="mt-1 w-full accent-[#0071E3]"
            />
          </label>

          <label className="block">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
              <span>Line width</span>
              <span className="font-mono-tabular">{position.maxWidthPct}%</span>
            </div>
            <input
              type="range"
              min={55}
              max={94}
              value={position.maxWidthPct}
              onChange={(e) =>
                onChangePosition({ ...position, maxWidthPct: Number(e.target.value) })
              }
              className="mt-1 w-full accent-[#0071E3]"
            />
          </label>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="grid flex-1 grid-cols-3 gap-1.5">
            {(
              [
                { id: 'left', Icon: AlignLeft, label: 'Align left' },
                { id: 'center', Icon: AlignCenter, label: 'Align center' },
                { id: 'right', Icon: AlignRight, label: 'Align right' },
              ] as const
            ).map(({ id, Icon, label }) => (
              <button
                key={id}
                type="button"
                aria-label={label}
                onClick={() => setAlign(id)}
                className={`flex h-9 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                  position.align === id
                    ? 'bg-[#1D1D1F] text-white'
                    : 'bg-[#F5F5F7] text-[#6E6E73]'
                }`}
              >
                <Icon className="h-4 w-4" />
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              onChangeOverrides({
                ...overrides,
                forceUppercase:
                  overrides.forceUppercase !== null
                    ? !overrides.forceUppercase
                    : stylePreset.textTransform !== 'uppercase',
              })
            }
            className={`h-9 rounded-xl px-3.5 text-xs font-bold transition-colors cursor-pointer ${
              (overrides.forceUppercase ?? stylePreset.textTransform === 'uppercase')
                ? 'bg-[#1D1D1F] text-white'
                : 'bg-[#F5F5F7] text-[#6E6E73]'
            }`}
          >
            AA
          </button>
        </div>
      </div>

      {/* Typography Sliders */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-black/[0.08] bg-white p-3.5 sm:grid-cols-2">
        <label className="block">
          <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
            <span>Text size</span>
            <span className="font-mono-tabular">{Math.round(overrides.fontSizeScale * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.65}
            max={1.6}
            step={0.05}
            value={overrides.fontSizeScale}
            onChange={(e) =>
              onChangeOverrides({ ...overrides, fontSizeScale: Number(e.target.value) })
            }
            className="mt-1 w-full accent-[#0071E3]"
          />
        </label>

        <label className="block">
          <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
            <span>Background opacity</span>
            <span className="font-mono-tabular">
              {Math.round((overrides.bgOpacityOverride ?? stylePreset.bgOpacity) * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={overrides.bgOpacityOverride ?? stylePreset.bgOpacity}
            onChange={(e) =>
              onChangeOverrides({ ...overrides, bgOpacityOverride: Number(e.target.value) })
            }
            className="mt-1 w-full accent-[#0071E3]"
          />
        </label>

        <label className="block">
          <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
            <span>Outline stroke</span>
            <span className="font-mono-tabular">
              {overrides.strokeWidthOverride ?? stylePreset.strokeWidth ?? 0}px
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={10}
            step={1}
            value={overrides.strokeWidthOverride ?? stylePreset.strokeWidth ?? 0}
            onChange={(e) =>
              onChangeOverrides({ ...overrides, strokeWidthOverride: Number(e.target.value) })
            }
            className="mt-1 w-full accent-[#0071E3]"
          />
        </label>

        <label className="block">
          <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
            <span>Corner radius</span>
            <span className="font-mono-tabular">
              {overrides.borderRadiusOverride ?? stylePreset.borderRadius}px
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={40}
            step={2}
            value={Math.min(40, overrides.borderRadiusOverride ?? stylePreset.borderRadius)}
            onChange={(e) =>
              onChangeOverrides({ ...overrides, borderRadiusOverride: Number(e.target.value) })
            }
            className="mt-1 w-full accent-[#0071E3]"
          />
        </label>

        <label className="block">
          <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
            <span>Letter spacing</span>
            <span className="font-mono-tabular">
              {((stylePreset.letterSpacing + overrides.letterSpacingOffset) * 100).toFixed(0)}
            </span>
          </div>
          <input
            type="range"
            min={-0.04}
            max={0.18}
            step={0.01}
            value={overrides.letterSpacingOffset}
            onChange={(e) =>
              onChangeOverrides({ ...overrides, letterSpacingOffset: Number(e.target.value) })
            }
            className="mt-1 w-full accent-[#0071E3]"
          />
        </label>

        <label className="block">
          <div className="flex items-center justify-between text-[11px] font-medium text-[#6E6E73]">
            <span>Shadow &amp; glow</span>
            <span className="font-mono-tabular">{Math.round(overrides.shadowIntensity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={2}
            step={0.1}
            value={overrides.shadowIntensity}
            onChange={(e) =>
              onChangeOverrides({ ...overrides, shadowIntensity: Number(e.target.value) })
            }
            className="mt-1 w-full accent-[#0071E3]"
          />
        </label>
      </div>

      {/* Color Swatches */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-black/[0.08] bg-white p-3.5 sm:grid-cols-3">
        <div>
          <span className="text-[11px] font-medium text-[#6E6E73]">Text color</span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {SWATCHES.map((hex) => (
              <button
                key={`t-${hex}`}
                type="button"
                aria-label={`Text color ${hex}`}
                onClick={() => onChangeOverrides({ ...overrides, textColorOverride: hex })}
                className={`h-6 w-6 rounded-full border cursor-pointer ${
                  (overrides.textColorOverride ?? stylePreset.textColor).toLowerCase() ===
                  hex.toLowerCase()
                    ? 'ring-2 ring-[#0071E3] ring-offset-1'
                    : 'border-black/15'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        <div>
          <span className="text-[11px] font-medium text-[#6E6E73]">Active word</span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {SWATCHES.map((hex) => (
              <button
                key={`h-${hex}`}
                type="button"
                aria-label={`Highlight color ${hex}`}
                onClick={() => onChangeOverrides({ ...overrides, highlightColorOverride: hex })}
                className={`h-6 w-6 rounded-full border cursor-pointer ${
                  (overrides.highlightColorOverride ?? stylePreset.highlightColor).toLowerCase() ===
                  hex.toLowerCase()
                    ? 'ring-2 ring-[#0071E3] ring-offset-1'
                    : 'border-black/15'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        <div>
          <span className="text-[11px] font-medium text-[#6E6E73]">Frame backdrop</span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {SWATCHES.map((hex) => (
              <button
                key={`b-${hex}`}
                type="button"
                aria-label={`Background color ${hex}`}
                onClick={() => onChangeOverrides({ ...overrides, bgColorOverride: hex })}
                className={`h-6 w-6 rounded-full border cursor-pointer ${
                  (overrides.bgColorOverride ?? stylePreset.bgColor).toLowerCase() ===
                  hex.toLowerCase()
                    ? 'ring-2 ring-[#0071E3] ring-offset-1'
                    : 'border-black/15'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
