import React, { useMemo, useState } from 'react';
import { Check, Search, Sparkles } from 'lucide-react';
import {
  CAPTION_STYLES,
  FRAME_STYLES,
  STYLE_CATEGORIES,
  getFrameStyleMeta,
} from '../data/captionStyles';
import type {
  CaptionAnimation,
  CaptionFrameStyle,
  CaptionStylePreset,
  StyleCategory,
} from '../types/studio';
import { ANIM_CLASS_MAP, computeFrameContainerCss, hexToRgba } from './CaptionOverlay';

interface StyleGalleryProps {
  selectedStyleId: string;
  onSelectStyle: (preset: CaptionStylePreset) => void;
  activeStyle: CaptionStylePreset;
  activeFrameStyle: CaptionFrameStyle;
  activeAnimation: CaptionAnimation;
  onSelectFrameStyle: (frame: CaptionFrameStyle) => void;
}

export function getPreviewAnimClass(animation: CaptionAnimation): {
  containerAnim: string;
  wordAnim: string;
  isType: boolean;
  isUnderline: boolean;
  isAnimated: boolean;
} {
  if (animation === 'none') {
    return { containerAnim: '', wordAnim: '', isType: false, isUnderline: false, isAnimated: false };
  }
  const direct = ANIM_CLASS_MAP[animation];
  if (direct) {
    return {
      containerAnim: direct,
      wordAnim: '',
      isType: false,
      isUnderline: false,
      isAnimated: true,
    };
  }
  if (
    animation === 'typewriter' ||
    animation === 'typewriter-cursor' ||
    animation === 'word-reveal'
  ) {
    return {
      containerAnim: 'preview-loop-type',
      wordAnim: '',
      isType: true,
      isUnderline: false,
      isAnimated: true,
    };
  }
  if (animation === 'word-underline') {
    return {
      containerAnim: '',
      wordAnim: 'preview-loop-karaoke',
      isType: false,
      isUnderline: true,
      isAnimated: true,
    };
  }
  if (animation === 'wave') {
    return {
      containerAnim: '',
      wordAnim: 'anim-wave',
      isType: false,
      isUnderline: false,
      isAnimated: true,
    };
  }
  if (animation === 'beat-bounce') {
    return {
      containerAnim: '',
      wordAnim: 'anim-beat-bounce',
      isType: false,
      isUnderline: false,
      isAnimated: true,
    };
  }
  if (animation === 'word-conveyor') {
    return {
      containerAnim: 'anim-conveyor-in',
      wordAnim: '',
      isType: false,
      isUnderline: false,
      isAnimated: true,
    };
  }
  if (animation === 'beam-slide') {
    return {
      containerAnim: '',
      wordAnim: 'preview-loop-karaoke',
      isType: false,
      isUnderline: true,
      isAnimated: true,
    };
  }
  // karaoke, karaoke-box, rhythm-step, spotlight-word, cube-hop, dot-bounce, ring-focus, spark-jump, wavy-trail
  return {
    containerAnim: '',
    wordAnim: 'preview-loop-karaoke',
    isType: false,
    isUnderline: false,
    isAnimated: true,
  };
}

export const StyleGallery: React.FC<StyleGalleryProps> = ({
  selectedStyleId,
  onSelectStyle,
  activeStyle,
  activeFrameStyle,
  activeAnimation,
  onSelectFrameStyle,
}) => {
  const [mode, setMode] = useState<'styles' | 'frames'>('styles');
  const [category, setCategory] = useState<StyleCategory | 'All'>('All');
  const [query, setQuery] = useState('');

  const filteredStyles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CAPTION_STYLES.filter((preset) => {
      const catMatch = category === 'All' || preset.category === category;
      const qMatch =
        !q ||
        preset.name.toLowerCase().includes(q) ||
        preset.category.toLowerCase().includes(q) ||
        preset.frameStyle.toLowerCase().includes(q);
      return catMatch && qMatch;
    });
  }, [category, query]);

  const filteredFrames = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FRAME_STYLES.filter(
      (f) => !q || f.label.toLowerCase().includes(q) || f.desc.toLowerCase().includes(q)
    );
  }, [query]);

  const framePreviewAnim = getPreviewAnimClass(activeAnimation);

  return (
    <div className="flex flex-col gap-3" data-testid="style-gallery">
      {/* Merged Styles + Frames Segmented Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Styles and Frames"
          className="inline-flex rounded-xl bg-black/[0.06] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'styles'}
            data-testid="styles-subtab-styles"
            onClick={() => setMode('styles')}
            className={`h-8 rounded-lg px-3.5 text-xs font-semibold transition-all cursor-pointer ${
              mode === 'styles'
                ? 'bg-white text-[#1D1D1F] shadow-sm'
                : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            Styles ({CAPTION_STYLES.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'frames'}
            data-testid="styles-subtab-frames"
            onClick={() => setMode('frames')}
            className={`h-8 rounded-lg px-3.5 text-xs font-semibold transition-all cursor-pointer ${
              mode === 'frames'
                ? 'bg-white text-[#1D1D1F] shadow-sm'
                : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            Frames ({FRAME_STYLES.length})
          </button>
        </div>

        <div className="relative flex-1 min-w-[160px] max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              mode === 'styles'
                ? `Search ${CAPTION_STYLES.length} caption styles...`
                : `Search ${FRAME_STYLES.length} frame backdrops...`
            }
            aria-label={mode === 'styles' ? 'Search caption styles' : 'Search caption frames'}
            className="h-9 w-full rounded-xl border border-black/[0.08] bg-white pl-8 pr-3 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:outline-none"
          />
        </div>
      </div>

      {mode === 'styles' ? (
        <>
          <div className="flex gap-1.5 overflow-x-auto pb-1 apple-scroll">
            {(['All', ...STYLE_CATEGORIES] as const).map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`h-8 shrink-0 rounded-full px-3 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1D1D1F] text-white'
                      : 'border border-black/[0.08] bg-white text-[#6E6E73] hover:text-[#1D1D1F]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div
            data-testid="style-cards-grid"
            className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4"
          >
            {filteredStyles.map((preset) => {
              const selected = preset.id === selectedStyleId;
              const frameMeta = getFrameStyleMeta(preset.frameStyle);
              const animInfo = getPreviewAnimClass(preset.defaultAnimation);
              const frameCss = computeFrameContainerCss({
                frameStyle: preset.frameStyle,
                bgColor: preset.bgColor,
                bgOpacity: preset.bgOpacity,
                highlightColor: preset.highlightColor,
                textColor: preset.textColor,
                borderColor: preset.borderColor,
                borderWidth: preset.borderWidth,
                radiusPx: Math.min(10, Math.round(preset.borderRadius * 0.45)),
                padX: 8,
                padY: 4,
                backdropBlur: preset.backdropBlur,
                shadowIntensity: 1,
              });

              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`style-card-${preset.id}`}
                  data-animated={animInfo.isAnimated ? 'true' : 'false'}
                  onClick={() => onSelectStyle(preset)}
                  className={`group relative flex flex-col overflow-hidden rounded-2xl border text-left transition-all cursor-pointer ${
                    selected
                      ? 'border-[#0071E3] ring-2 ring-[#0071E3]/25'
                      : 'border-black/[0.08] hover:border-black/25'
                  }`}
                >
                  {/* Dark Video Swatch with Continuous Live Animated Preview */}
                  <div
                    className="preview-loop-host relative flex h-20 w-full items-center justify-center overflow-hidden px-2"
                    style={{
                      background:
                        'radial-gradient(circle at 30% 25%, #27272A 0%, #111113 65%, #09090B 100%)',
                    }}
                  >
                    {animInfo.isAnimated && (
                      <span
                        title={`Animated: ${preset.defaultAnimation}`}
                        className="pointer-events-none absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full bg-white/12 px-1.5 py-0.5 text-[9px] font-semibold text-white/80 backdrop-blur-sm"
                      >
                        <Sparkles className="h-2.5 w-2.5 text-[#64D2FF]" />
                      </span>
                    )}

                    <span
                      className={`inline-flex max-w-full items-center gap-1 text-[13px] leading-tight ${animInfo.containerAnim}`}
                      style={{
                        ...frameCss,
                        fontFamily: preset.fontFamily,
                        fontWeight: preset.fontWeight,
                        fontStyle: preset.italic ? 'italic' : 'normal',
                        textTransform: preset.textTransform,
                        letterSpacing: `${preset.letterSpacing}em`,
                        color: preset.textColor,
                        textShadow: preset.shadowCss,
                        WebkitTextStroke:
                          preset.strokeWidth && preset.strokeWidth > 0
                            ? `${Math.max(0.5, preset.strokeWidth * 0.2)}px ${preset.strokeColor ?? '#000'}`
                            : undefined,
                        paintOrder: 'stroke fill',
                      }}
                    >
                      <span>Clip</span>
                      <span
                        className={`relative inline-block ${animInfo.wordAnim}`}
                        style={{
                          color: preset.highlightBgColor ? '#09090B' : preset.highlightColor,
                          backgroundColor:
                            preset.highlightBgColor ??
                            (preset.frameStyle === 'active-word-box'
                              ? preset.highlightColor
                              : preset.frameStyle === 'word-pills'
                              ? hexToRgba(preset.bgColor, Math.max(0.75, preset.bgOpacity))
                              : undefined),
                          borderRadius:
                            preset.highlightBgColor ||
                            preset.frameStyle === 'active-word-box' ||
                            preset.frameStyle === 'word-pills'
                              ? '4px'
                              : undefined,
                          padding:
                            preset.highlightBgColor ||
                            preset.frameStyle === 'active-word-box' ||
                            preset.frameStyle === 'word-pills'
                              ? '0 4px'
                              : undefined,
                          borderBottom:
                            animInfo.isUnderline ||
                            preset.frameStyle === 'active-word-underline'
                              ? `2px solid ${preset.highlightColor}`
                              : undefined,
                        }}
                      >
                        Studio
                      </span>
                      {preset.defaultAnimation === 'typewriter-cursor' && (
                        <span
                          aria-hidden="true"
                          className="anim-cursor-blink inline-block h-3.5 w-[2px]"
                          style={{ backgroundColor: preset.highlightColor }}
                        />
                      )}
                    </span>

                    {selected && (
                      <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#0071E3] text-white shadow">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </div>

                  <div className="bg-white px-2.5 py-2">
                    <p className="truncate text-xs font-semibold text-[#1D1D1F]">{preset.name}</p>
                    <p className="truncate text-[10px] text-[#6E6E73]">
                      {frameMeta.label} · {preset.defaultAnimation}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        /* Merged Frames (24) Grid with Continuous Live Animation Previews */
        <div
          data-testid="frame-cards-grid"
          className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4"
        >
          {filteredFrames.map((frame) => {
            const active = activeFrameStyle === frame.id;
            const sampleCss = computeFrameContainerCss({
              frameStyle: frame.id,
              bgColor: activeStyle.bgColor === '#000000' ? '#18181B' : activeStyle.bgColor,
              bgOpacity: Math.max(0.75, activeStyle.bgOpacity),
              highlightColor: activeStyle.highlightColor,
              textColor: activeStyle.textColor,
              borderColor: activeStyle.borderColor,
              borderWidth: activeStyle.borderWidth,
              radiusPx: 8,
              padX: 9,
              padY: 4,
              backdropBlur: 12,
              shadowIntensity: 1,
            });

            return (
              <button
                key={frame.id}
                type="button"
                data-testid={`frame-card-${frame.id}`}
                data-animated={framePreviewAnim.isAnimated ? 'true' : 'false'}
                onClick={() => onSelectFrameStyle(frame.id)}
                className={`flex flex-col overflow-hidden rounded-2xl border text-left transition-all cursor-pointer ${
                  active
                    ? 'border-[#0071E3] ring-2 ring-[#0071E3]/25'
                    : 'border-black/[0.08] bg-white hover:border-black/25'
                }`}
              >
                <div
                  className="preview-loop-host relative flex h-18 w-full items-center justify-center overflow-hidden px-2"
                  style={{
                    background:
                      'radial-gradient(circle at 30% 25%, #27272A 0%, #111113 70%, #09090B 100%)',
                  }}
                >
                  {framePreviewAnim.isAnimated && (
                    <span className="pointer-events-none absolute left-1.5 top-1.5 inline-flex items-center rounded-full bg-white/12 px-1.5 py-0.5 text-[9px] text-white/80">
                      <Sparkles className="h-2.5 w-2.5 text-[#64D2FF]" />
                    </span>
                  )}

                  <span
                    className={`inline-flex items-center gap-1 text-xs font-bold ${framePreviewAnim.containerAnim}`}
                    style={{
                      ...sampleCss,
                      fontFamily: activeStyle.fontFamily,
                      color: activeStyle.textColor,
                    }}
                  >
                    <span>Live</span>
                    <span
                      className={`inline-block ${framePreviewAnim.wordAnim}`}
                      style={{
                        color:
                          frame.id === 'active-word-box' ? '#09090B' : activeStyle.highlightColor,
                        backgroundColor:
                          frame.id === 'active-word-box' ? activeStyle.highlightColor : undefined,
                        borderRadius: frame.id === 'active-word-box' ? '4px' : undefined,
                        padding: frame.id === 'active-word-box' ? '0 4px' : undefined,
                        borderBottom:
                          frame.id === 'active-word-underline' || framePreviewAnim.isUnderline
                            ? `2px solid ${activeStyle.highlightColor}`
                            : undefined,
                      }}
                    >
                      Frame
                    </span>
                  </span>

                  {active && (
                    <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#0071E3] text-white shadow">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </div>

                <div className="bg-white px-2.5 py-2">
                  <p className="truncate text-xs font-semibold text-[#1D1D1F]">{frame.label}</p>
                  <p className="truncate text-[10px] text-[#6E6E73]">{frame.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
