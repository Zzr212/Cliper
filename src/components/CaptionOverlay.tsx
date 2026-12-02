import React, { useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import type {
  CaptionAnimation,
  CaptionFrameStyle,
  CaptionOverrides,
  CaptionPosition,
  CaptionSegment,
  CaptionStylePreset,
} from '../types/studio';
import { getActiveCaptionState } from '../utils/captionTiming';

interface CaptionOverlayProps {
  segments: CaptionSegment[];
  currentTime: number;
  stylePreset: CaptionStylePreset;
  position: CaptionPosition;
  overrides: CaptionOverrides;
  previewWidthPx?: number;
  previewHeightPx?: number;
  interactive?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  onChangePosition?: (next: CaptionPosition) => void;
  onChangeFontScale?: (nextScale: number) => void;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = Number.parseInt(full.slice(0, 2), 16) || 0;
  const g = Number.parseInt(full.slice(2, 4), 16) || 0;
  const b = Number.parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

export const ANIM_CLASS_MAP: Record<CaptionAnimation, string> = {
  // Kinetic & Pop
  'word-pop': 'anim-word-pop',
  'pop-elastic': 'anim-pop-elastic',
  'stamp-drop': 'anim-stamp-drop',
  'punch-zoom': 'anim-punch-zoom',
  'snap-in': 'anim-snap-in',
  'scale-snap': 'anim-scale-snap',
  'impact-slam': 'anim-impact-slam',
  'micro-pulse': 'anim-micro-pulse',
  // Rhythm & Karaoke
  karaoke: '',
  'karaoke-glow': 'anim-fade',
  'karaoke-box': '',
  'word-underline': '',
  'beat-bounce': '',
  'rhythm-step': '',
  'spotlight-word': '',
  'cube-hop': '',
  'dot-bounce': '',
  'beam-slide': '',
  'ring-focus': '',
  'spark-jump': '',
  // Slide & Motion
  'slide-up': 'anim-slide-up',
  'slide-down': 'anim-slide-down',
  'slide-left': 'anim-slide-left',
  'slide-right': 'anim-slide-right',
  'diagonal-rise': 'anim-diagonal-rise',
  'glide-up': 'anim-glide-up',
  'curtain-up': 'anim-curtain-up',
  'whip-left': 'anim-whip-left',
  'whip-right': 'anim-whip-right',
  'word-conveyor': '',
  // Focus & Cinema
  'blur-reveal': 'anim-blur-reveal',
  'cinema-focus': 'anim-cinema-focus',
  'soft-bloom': 'anim-soft-bloom',
  'ghost-fade': 'anim-ghost-fade',
  'mist-in': 'anim-mist-in',
  'iris-open': 'anim-iris-open',
  'hollow-glass': 'anim-fade',
  // 3D & Perspective
  'flip-x': 'anim-flip-x',
  'flip-y': 'anim-flip-y',
  'tilt-rise': 'anim-tilt-rise',
  'swing-in': 'anim-swing-in',
  'orbit-drop': 'anim-orbit-drop',
  'card-flip': 'anim-card-flip',
  // Elastic & Wave
  bounce: 'anim-bounce',
  'spring-up': 'anim-spring-up',
  'rubber-band': 'anim-rubber-band',
  wave: '',
  'float-hover': 'anim-float-hover',
  'jello-pop': 'anim-jello-pop',
  // Glow & Neon
  'glow-beat': 'anim-glow-beat',
  'neon-flicker': 'anim-neon-flicker',
  'cyber-pulse': 'anim-cyber-pulse',
  'laser-sweep': 'anim-laser-sweep',
  'halo-flash': 'anim-halo-flash',
  'prism-shift': 'anim-prism-shift',
  'wavy-trail': '',
  // Type & Classic
  typewriter: '',
  'typewriter-cursor': '',
  'word-reveal': '',
  'wipe-right': 'anim-wipe-right',
  fade: 'anim-fade',
  none: '',
};

export function computeFrameContainerCss(params: {
  frameStyle: CaptionFrameStyle;
  bgColor: string;
  bgOpacity: number;
  highlightColor: string;
  textColor: string;
  borderColor?: string;
  borderWidth?: number;
  radiusPx: number;
  padX: number;
  padY: number;
  backdropBlur?: number;
  shadowIntensity: number;
}): React.CSSProperties {
  const {
    frameStyle,
    bgColor,
    bgOpacity,
    highlightColor,
    borderColor,
    borderWidth,
    radiusPx,
    padX,
    padY,
    backdropBlur,
    shadowIntensity,
  } = params;

  const effectiveBgOp =
    frameStyle === 'none' || frameStyle === 'word-pills' || frameStyle === 'active-word-underline'
      ? 0
      : Math.max(bgOpacity, frameStyle === 'frosted-glass' ? 0.22 : frameStyle === 'solid-card' || frameStyle === 'pill-capsule' ? 0.55 : bgOpacity);

  const shadowAlpha = Math.min(0.95, 0.32 * shadowIntensity);

  const base: React.CSSProperties = {
    backgroundColor: effectiveBgOp > 0.01 ? hexToRgba(bgColor, effectiveBgOp) : 'transparent',
    borderRadius:
      frameStyle === 'pill-capsule'
        ? '9999px'
        : frameStyle === 'editorial-rules' || frameStyle === 'minimal-line' || frameStyle === 'cinema-strip'
        ? '2px'
        : `${radiusPx}px`,
    padding:
      frameStyle === 'none' || frameStyle === 'word-pills'
        ? '2px 4px'
        : `${Math.max(4, padY)}px ${Math.max(8, padX)}px`,
    position: 'relative',
  };

  switch (frameStyle) {
    case 'none':
      return base;

    case 'frosted-glass':
      return {
        ...base,
        backdropFilter: `blur(${Math.max(10, backdropBlur ?? 14)}px) saturate(160%)`,
        WebkitBackdropFilter: `blur(${Math.max(10, backdropBlur ?? 14)}px) saturate(160%)`,
        border: `1px solid ${borderColor ?? 'rgba(255,255,255,0.22)'}`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.22), 0 8px 24px rgba(0,0,0,${shadowAlpha})`,
      };

    case 'glass-specular':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.28, bgOpacity)),
        backdropFilter: 'blur(16px) saturate(180%)',
        WebkitBackdropFilter: 'blur(16px) saturate(180%)',
        border: `1.5px solid rgba(255,255,255,0.38)`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.45), 0 10px 28px rgba(0,0,0,${shadowAlpha})`,
      };

    case 'pill-capsule':
      return {
        ...base,
        padding: `${Math.max(5, padY)}px ${Math.max(14, Math.round(padX * 1.35))}px`,
        border: borderColor && borderWidth ? `${borderWidth}px solid ${borderColor}` : undefined,
        boxShadow: `0 6px 20px rgba(0,0,0,${shadowAlpha})`,
      };

    case 'broadcast-bar':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.78, bgOpacity)),
        paddingLeft: `${Math.max(12, padX + 4)}px`,
        boxShadow: `inset 4px 0 0 ${highlightColor}, 0 6px 20px rgba(0,0,0,${shadowAlpha})`,
      };

    case 'editorial-rules':
      return {
        ...base,
        backgroundColor: bgOpacity > 0.05 ? hexToRgba(bgColor, bgOpacity) : 'rgba(0,0,0,0.45)',
        borderTop: `1.5px solid ${highlightColor}`,
        borderBottom: `1.5px solid ${highlightColor}`,
      };

    case 'double-frame':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.6, bgOpacity)),
        border: `1.5px solid ${borderColor ?? highlightColor}`,
        outline: `1px solid ${hexToRgba(highlightColor, 0.55)}`,
        outlineOffset: '3px',
      };

    case 'brutalist-offset':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.92, bgOpacity)),
        border: `2px solid ${borderColor ?? '#000000'}`,
        boxShadow: `4px 4px 0px ${highlightColor}`,
      };

    case 'neon-border':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.68, bgOpacity)),
        border: `1.5px solid ${highlightColor}`,
        boxShadow: `0 0 14px ${hexToRgba(highlightColor, 0.65)}, inset 0 0 8px ${hexToRgba(highlightColor, 0.25)}`,
      };

    case 'gradient-ribbon':
      return {
        ...base,
        background: `linear-gradient(125deg, ${hexToRgba(bgColor, Math.max(0.84, bgOpacity))} 0%, ${hexToRgba(highlightColor, 0.42)} 100%)`,
        border: `1px solid rgba(255,255,255,0.2)`,
        boxShadow: `0 8px 24px rgba(0,0,0,${shadowAlpha})`,
      };

    case 'spotlight-halo':
      return {
        ...base,
        background: `radial-gradient(ellipse at center, ${hexToRgba(highlightColor, 0.26)} 0%, ${hexToRgba(bgColor, Math.max(0.5, bgOpacity))} 62%, transparent 100%)`,
        padding: `${Math.max(6, padY + 2)}px ${Math.max(14, padX + 6)}px`,
      };

    case 'cinema-strip':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.75, bgOpacity)),
        padding: `${Math.max(4, padY)}px ${Math.max(16, padX + 8)}px`,
        borderTop: '1px solid rgba(255,255,255,0.14)',
        borderBottom: '1px solid rgba(255,255,255,0.14)',
      };

    case 'highlighter-tape':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.9, bgOpacity)),
        transform: 'skewX(-4deg)',
        boxShadow: `0 4px 14px rgba(0,0,0,${shadowAlpha})`,
      };

    case 'split-badge':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.84, bgOpacity)),
        borderBottom: `3px solid ${highlightColor}`,
        boxShadow: `0 6px 20px rgba(0,0,0,${shadowAlpha})`,
      };

    case 'bevel-dark':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.82, bgOpacity)),
        borderTop: '1px solid rgba(255,255,255,0.26)',
        borderBottom: '2px solid rgba(0,0,0,0.65)',
        boxShadow: `0 8px 20px rgba(0,0,0,${shadowAlpha})`,
      };

    case 'floating-shadow':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.68, bgOpacity)),
        boxShadow: `0 14px 32px rgba(0,0,0,${Math.min(0.95, 0.55 * shadowIntensity)})`,
      };

    case 'retro-arcade':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.92, bgOpacity)),
        border: `2px solid ${highlightColor}`,
        boxShadow: `0 0 0 2px ${bgColor}, 3px 3px 0 2px ${highlightColor}`,
      };

    case 'minimal-line':
      return {
        ...base,
        backgroundColor: bgOpacity > 0.1 ? hexToRgba(bgColor, bgOpacity * 0.65) : 'transparent',
        borderBottom: `2px solid ${highlightColor}`,
        paddingBottom: `${Math.max(4, padY)}px`,
      };

    case 'accent-glow-card':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.84, bgOpacity)),
        border: `1px solid ${hexToRgba(highlightColor, 0.45)}`,
        boxShadow: `0 6px 24px ${hexToRgba(highlightColor, 0.35 * shadowIntensity)}`,
      };

    case 'corner-brackets':
      return {
        ...base,
        backgroundColor: bgOpacity > 0.05 ? hexToRgba(bgColor, bgOpacity) : 'rgba(0,0,0,0.35)',
        padding: `${Math.max(6, padY + 2)}px ${Math.max(12, padX + 4)}px`,
      };

    case 'speech-bubble':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.86, bgOpacity)),
        borderRadius: `${Math.max(14, radiusPx + 4)}px`,
        border: `1.5px solid ${hexToRgba(highlightColor, 0.45)}`,
        padding: `${Math.max(6, padY + 2)}px ${Math.max(12, padX + 4)}px`,
        boxShadow: `0 10px 24px rgba(0,0,0,${shadowAlpha})`,
      };

    case 'parallelogram-skew':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.88, bgOpacity)),
        borderRadius: '4px',
        transform: 'skewX(-10deg)',
        borderLeft: `4px solid ${highlightColor}`,
        padding: `${Math.max(5, padY + 1)}px ${Math.max(14, padX + 6)}px`,
        boxShadow: `0 8px 20px rgba(0,0,0,${shadowAlpha})`,
      };

    case 'notched-cyber':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.84, bgOpacity)),
        borderRadius: '0px',
        clipPath:
          'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
        padding: `${Math.max(6, padY + 2)}px ${Math.max(14, padX + 6)}px`,
        boxShadow: `inset 0 0 0 1.5px ${highlightColor}`,
      };

    case 'torn-ribbon':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.92, bgOpacity)),
        borderRadius: '0px',
        clipPath:
          'polygon(2% 0%, 98% 2%, 100% 26%, 97% 50%, 100% 76%, 98% 100%, 2% 98%, 0% 74%, 3% 50%, 0% 24%)',
        padding: `${Math.max(6, padY + 2)}px ${Math.max(16, padX + 8)}px`,
        boxShadow: `0 6px 18px rgba(0,0,0,${shadowAlpha})`,
      };

    case 'ticket-stub':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.88, bgOpacity)),
        borderRadius: '8px',
        border: `1.5px dashed ${hexToRgba(highlightColor, 0.85)}`,
        padding: `${Math.max(6, padY + 2)}px ${Math.max(15, padX + 7)}px`,
        boxShadow: `0 8px 20px rgba(0,0,0,${shadowAlpha})`,
      };

    case 'sticker-offset':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.94, bgOpacity)),
        borderRadius: `${Math.max(12, radiusPx + 4)}px`,
        border: '2.5px solid #FFFFFF',
        padding: `${Math.max(5, padY + 1)}px ${Math.max(12, padX + 4)}px`,
        boxShadow: `0 5px 0 rgba(0,0,0,0.45), 0 10px 22px rgba(0,0,0,${shadowAlpha})`,
      };

    case 'glass-pill-rim':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.32, bgOpacity * 0.65)),
        borderRadius: '9999px',
        backdropFilter: 'blur(16px) saturate(180%)',
        WebkitBackdropFilter: 'blur(16px) saturate(180%)',
        border: `1.5px solid ${hexToRgba(highlightColor, 0.72)}`,
        padding: `${Math.max(5, padY + 1)}px ${Math.max(15, padX + 7)}px`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.45), 0 0 16px ${hexToRgba(highlightColor, 0.28)}`,
      };

    case 'underline-glass':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.34, bgOpacity * 0.7)),
        backdropFilter: 'blur(14px) saturate(160%)',
        WebkitBackdropFilter: 'blur(14px) saturate(160%)',
        borderBottom: `3.5px solid ${highlightColor}`,
        borderTop: '1px solid rgba(255,255,255,0.2)',
        padding: `${Math.max(6, padY + 1)}px ${Math.max(12, padX + 4)}px`,
        boxShadow: `0 8px 22px rgba(0,0,0,${shadowAlpha})`,
      };

    case 'arch-capsule':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.84, bgOpacity)),
        borderRadius: '24px 24px 8px 8px',
        borderTop: `2px solid ${hexToRgba(highlightColor, 0.85)}`,
        padding: `${Math.max(7, padY + 3)}px ${Math.max(14, padX + 6)}px`,
        boxShadow: `0 10px 26px rgba(0,0,0,${shadowAlpha})`,
      };

    case 'offset-glow-tag':
      return {
        ...base,
        backgroundColor: hexToRgba(bgColor, Math.max(0.86, bgOpacity)),
        borderRadius: '16px 4px 16px 4px',
        border: `1.5px solid ${hexToRgba(highlightColor, 0.75)}`,
        padding: `${Math.max(6, padY + 2)}px ${Math.max(13, padX + 5)}px`,
        boxShadow: `3px 3px 0 ${hexToRgba(highlightColor, 0.55)}, 0 10px 24px ${hexToRgba(highlightColor, 0.25)}`,
      };

    default:
      return {
        ...base,
        border: borderColor && borderWidth ? `${borderWidth}px solid ${borderColor}` : undefined,
        backdropFilter: backdropBlur ? `blur(${Math.round(backdropBlur * 0.7)}px)` : undefined,
        WebkitBackdropFilter: backdropBlur ? `blur(${Math.round(backdropBlur * 0.7)}px)` : undefined,
      };
  }
}

export const CaptionOverlay: React.FC<CaptionOverlayProps> = ({
  segments,
  currentTime,
  stylePreset,
  position,
  overrides,
  previewWidthPx = 320,
  previewHeightPx,
  interactive = false,
  selected = false,
  onSelect,
  onChangePosition,
  onChangeFontScale,
}) => {
  const [snapGuide, setSnapGuide] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    mode: 'drag' | 'resize' | 'pinch';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origScale: number;
    startDist: number;
  } | null>(null);

  const { segment, activeWordIndex, wordProgress } = getActiveCaptionState(segments, currentTime);
  if (!segment) return null;

  const baseDim = Math.min(previewWidthPx, previewHeightPx ?? previewWidthPx);
  const scale = Math.max(0.12, baseDim / 1080);
  const fontSize = Math.max(8, Math.round(stylePreset.fontSize * overrides.fontSizeScale * scale));
  const letterSpacing = stylePreset.letterSpacing + overrides.letterSpacingOffset;
  const bgOpacity = overrides.bgOpacityOverride ?? stylePreset.bgOpacity;
  const bgColor = overrides.bgColorOverride ?? stylePreset.bgColor;
  const radius = overrides.borderRadiusOverride ?? stylePreset.borderRadius;
  const textColor = overrides.textColorOverride ?? stylePreset.textColor;
  const highlightColor = overrides.highlightColorOverride ?? stylePreset.highlightColor;
  const frameStyle = overrides.frameStyleOverride ?? stylePreset.frameStyle;
  const strokeWidth = overrides.strokeWidthOverride ?? stylePreset.strokeWidth ?? 0;
  const padScale = overrides.paddingScale ?? 1;

  const useUpper =
    overrides.forceUppercase !== null
      ? overrides.forceUppercase
      : stylePreset.textTransform === 'uppercase';

  const formatWord = (w: string) =>
    useUpper
      ? w.toUpperCase()
      : stylePreset.textTransform === 'lowercase'
      ? w.toLowerCase()
      : w;

  let words = segment.words.length
    ? segment.words.map((w) => formatWord(w.word))
    : segment.text
        .trim()
        .split(/\s+/)
        .map(formatWord);

  const isTypewriterLike =
    overrides.animation === 'typewriter' ||
    overrides.animation === 'typewriter-cursor' ||
    overrides.animation === 'word-reveal';

  if (isTypewriterLike && words.length > 0) {
    const visibleCount = Math.max(1, Math.ceil(wordProgress * words.length));
    words = words.slice(0, visibleCount);
  }

  const alignClass =
    position.align === 'left'
      ? 'justify-start text-left'
      : position.align === 'right'
      ? 'justify-end text-right'
      : 'justify-center text-center';

  const animClass = ANIM_CLASS_MAP[overrides.animation] || '';

  const padX = Math.round(stylePreset.paddingX * padScale * scale);
  const padY = Math.round(stylePreset.paddingY * padScale * scale);
  const radiusPx = Math.round(radius * scale);

  const frameCss = computeFrameContainerCss({
    frameStyle,
    bgColor,
    bgOpacity,
    highlightColor,
    textColor,
    borderColor: stylePreset.borderColor,
    borderWidth: stylePreset.borderWidth,
    radiusPx,
    padX,
    padY,
    backdropBlur: stylePreset.backdropBlur,
    shadowIntensity: overrides.shadowIntensity ?? 1,
  });

  const isKaraokeSweep =
    overrides.animation === 'karaoke' ||
    overrides.animation === 'karaoke-glow' ||
    overrides.animation === 'karaoke-box' ||
    overrides.animation === 'rhythm-step';

  const isPopWordAnim =
    overrides.animation === 'word-pop' ||
    overrides.animation === 'pop-elastic' ||
    overrides.animation === 'beat-bounce' ||
    overrides.animation === 'glow-beat' ||
    overrides.animation === 'punch-zoom';

  const offsetX = position.offsetX ?? 50;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    if ((e.target as HTMLElement).closest('button[data-cap-handle="true"]')) return;
    e.stopPropagation();
    onSelect?.();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      gestureRef.current = {
        mode: 'pinch',
        startX: e.clientX,
        startY: e.clientY,
        origX: offsetX,
        origY: position.offsetY,
        origScale: overrides.fontSizeScale,
        startDist: Math.max(12, dist),
      };
    } else {
      gestureRef.current = {
        mode: 'drag',
        startX: e.clientX,
        startY: e.clientY,
        origX: offsetX,
        origY: position.offsetY,
        origScale: overrides.fontSizeScale,
        startDist: 0,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!interactive || !g) return;
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    e.stopPropagation();

    if (g.mode === 'pinch' && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const nextScale = Math.max(
        0.55,
        Math.min(2.1, Math.round(g.origScale * (dist / g.startDist) * 100) / 100)
      );
      onChangeFontScale?.(nextScale);
      return;
    }

    if (g.mode === 'resize') {
      const delta = (e.clientX - g.startX + (e.clientY - g.startY)) / 140;
      const nextScale = Math.max(
        0.55,
        Math.min(2.1, Math.round((g.origScale + delta) * 100) / 100)
      );
      onChangeFontScale?.(nextScale);
      return;
    }

    if (g.mode === 'drag') {
      const dxPct = ((e.clientX - g.startX) / Math.max(80, previewWidthPx)) * 100;
      const dyPct =
        ((e.clientY - g.startY) / Math.max(80, previewHeightPx ?? previewWidthPx)) * 100;
      let nextX = Math.max(12, Math.min(88, g.origX + dxPct));
      let nextY = Math.max(8, Math.min(92, g.origY + dyPct));

      const snapX = Math.abs(nextX - 50) < 2.5;
      const snapY = Math.abs(nextY - 50) < 2.5;
      if (snapX) nextX = 50;
      if (snapY) nextY = 50;
      setSnapGuide({ x: snapX, y: snapY });

      const preset = nextY < 34 ? 'top' : nextY > 66 ? 'bottom' : 'middle';
      onChangePosition?.({
        ...position,
        preset,
        offsetX: Math.round(nextX * 10) / 10,
        offsetY: Math.round(nextY * 10) / 10,
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) {
      gestureRef.current = null;
      setSnapGuide({ x: false, y: false });
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleResizeDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!interactive) return;
    e.stopPropagation();
    onSelect?.();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    gestureRef.current = {
      mode: 'resize',
      startX: e.clientX,
      startY: e.clientY,
      origX: offsetX,
      origY: position.offsetY,
      origScale: overrides.fontSizeScale,
      startDist: 0,
    };
  };

  return (
    <>
      {snapGuide.x && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-1/2 z-30 w-px -translate-x-1/2 bg-[#0A84FF]/80"
        />
      )}
      {snapGuide.y && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 z-30 h-px -translate-y-1/2 bg-[#0A84FF]/80"
        />
      )}

      <div
        className="pointer-events-none absolute z-20 flex justify-center"
        style={{
          left: `${offsetX}%`,
          top: `${position.offsetY}%`,
          width: `${position.maxWidthPct}%`,
          transform: 'translate(-50%, -50%)',
          justifyContent:
            position.align === 'left'
              ? 'flex-start'
              : position.align === 'right'
              ? 'flex-end'
              : 'center',
        }}
        data-testid="live-caption-overlay"
        data-frame-style={frameStyle}
        data-animation={overrides.animation}
        data-x={offsetX.toFixed(1)}
        data-y={position.offsetY.toFixed(1)}
        data-scale={overrides.fontSizeScale.toFixed(2)}
      >
        <div
          key={`${segment.id}-${overrides.animation}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onClick={(e) => {
            if (!interactive) return;
            e.stopPropagation();
            onSelect?.();
          }}
          className={`flex flex-wrap gap-x-[0.28em] gap-y-[0.14em] ${alignClass} ${animClass} ${
            interactive
              ? `pointer-events-auto select-none touch-none ${
                  selected
                    ? 'ring-2 ring-[#0A84FF] ring-offset-2 ring-offset-black/25 cursor-grab active:cursor-grabbing'
                    : 'hover:ring-1 hover:ring-white/45 cursor-grab'
                }`
              : ''
          }`}
          style={{
            ...frameCss,
            maxWidth: '100%',
            fontFamily: stylePreset.fontFamily,
            fontWeight: stylePreset.fontWeight,
            fontStyle: stylePreset.italic ? 'italic' : 'normal',
            fontSize: `${fontSize}px`,
            letterSpacing: `${letterSpacing}em`,
            lineHeight: stylePreset.lineHeight,
            textShadow:
              (overrides.shadowIntensity ?? 1) > 0.05 ? stylePreset.shadowCss : 'none',
            WebkitTextStroke:
              strokeWidth > 0
                ? `${Math.max(0.5, strokeWidth * scale)}px ${stylePreset.strokeColor ?? '#000000'}`
                : undefined,
            paintOrder: 'stroke fill',
          }}
        >
        {frameStyle === 'corner-brackets' && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 h-2.5 w-2.5 border-l-2 border-t-2"
              style={{ borderColor: highlightColor }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-0 h-2.5 w-2.5 border-r-2 border-t-2"
              style={{ borderColor: highlightColor }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 h-2.5 w-2.5 border-b-2 border-l-2"
              style={{ borderColor: highlightColor }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-0 h-2.5 w-2.5 border-b-2 border-r-2"
              style={{ borderColor: highlightColor }}
            />
          </>
        )}

        {frameStyle === 'speech-bubble' && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-2 left-1/2 h-3.5 w-3.5 -translate-x-1/2 rotate-45"
            style={{
              backgroundColor: hexToRgba(bgColor, Math.max(0.86, bgOpacity)),
              borderRight: `1.5px solid ${hexToRgba(highlightColor, 0.45)}`,
              borderBottom: `1.5px solid ${hexToRgba(highlightColor, 0.45)}`,
            }}
          />
        )}

        {frameStyle === 'ticket-stub' && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -left-1.5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-black/80"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-black/80"
            />
          </>
        )}

        {/* Word Conveyor: current word rises from below while previous lifts upward & fades out */}
        {overrides.animation === 'word-conveyor' && words.length > 0 ? (
          <div className="relative flex min-h-[1.35em] w-full flex-col items-center justify-center overflow-visible">
            {activeWordIndex > 0 && words[activeWordIndex - 1] && (
              <span
                key={`conv-prev-${segment.id}-${activeWordIndex}`}
                aria-hidden="true"
                className="anim-conveyor-out pointer-events-none absolute -top-[0.85em] whitespace-nowrap"
                style={{ color: hexToRgba(textColor, 0.72) }}
              >
                {words[activeWordIndex - 1]}
              </span>
            )}
            <span
              key={`conv-cur-${segment.id}-${activeWordIndex}`}
              className="anim-conveyor-in inline-block whitespace-nowrap"
              style={{ color: highlightColor }}
            >
              {words[Math.max(0, Math.min(words.length - 1, activeWordIndex))]}
            </span>
            {activeWordIndex + 1 < words.length && (
              <span
                key={`conv-next-${segment.id}-${activeWordIndex}`}
                aria-hidden="true"
                className="pointer-events-none mt-[0.06em] whitespace-nowrap text-[0.72em] opacity-35"
                style={{ color: textColor }}
              >
                {words[activeWordIndex + 1]}
              </span>
            )}
          </div>
        ) : (
          words.map((word, idx) => {
            const isCurrent = idx === activeWordIndex;
            const isPassed = idx <= activeWordIndex;
            const isHighlighted = isCurrent || (isKaraokeSweep && isPassed);
            const isHollowGlass = overrides.animation === 'hollow-glass';

            const hasWordPill = frameStyle === 'word-pills';
            const hasActiveBox =
              isCurrent &&
              (frameStyle === 'active-word-box' ||
                overrides.animation === 'karaoke-box' ||
                Boolean(stylePreset.highlightBgColor));
            const hasUnderline =
              isCurrent &&
              (frameStyle === 'active-word-underline' || overrides.animation === 'word-underline');

            const activeBoxColor = stylePreset.highlightBgColor ?? highlightColor;
            const useContrastTextInBox =
              hasActiveBox &&
              !stylePreset.highlightBgColor &&
              (highlightColor.toLowerCase() === '#ffffff' ||
                highlightColor.toLowerCase() === '#ffe600' ||
                highlightColor.toLowerCase() === '#facc15' ||
                highlightColor.toLowerCase() === '#fde047');

            const wavyVariant = idx % 3;
            const wavyPathD =
              wavyVariant === 0
                ? 'M 2 14 Q 24 2, 48 13 T 96 9'
                : wavyVariant === 1
                ? 'M 2 9 Q 28 19, 54 7 T 96 14'
                : 'M 2 15 Q 20 4, 44 15 T 96 6';

            return (
              <span
                key={`${segment.id}-w-${idx}`}
                className={`relative inline-block transition-all duration-100 ${
                  isCurrent && overrides.animation === 'wave'
                    ? 'anim-wave'
                    : isCurrent && overrides.animation === 'beat-bounce'
                    ? 'anim-beat-bounce'
                    : ''
                }`}
                style={{
                  color: isHollowGlass
                    ? 'rgba(255,255,255,0.14)'
                    : useContrastTextInBox
                    ? '#09090B'
                    : isHighlighted
                    ? highlightColor
                    : overrides.animation === 'spotlight-word' && !isCurrent
                    ? hexToRgba(textColor, 0.55)
                    : textColor,
                  WebkitTextStroke: isHollowGlass
                    ? `${Math.max(1.2, fontSize * 0.055)}px ${isCurrent ? highlightColor : textColor}`
                    : undefined,
                  backdropFilter: isHollowGlass ? 'blur(5px)' : undefined,
                  WebkitBackdropFilter: isHollowGlass ? 'blur(5px)' : undefined,
                  textShadow: isHollowGlass
                    ? `0 0 ${Math.max(6, fontSize * 0.28)}px ${hexToRgba(isCurrent ? highlightColor : textColor, 0.45)}`
                    : undefined,
                  backgroundColor: hasActiveBox
                    ? activeBoxColor
                    : hasWordPill
                    ? hexToRgba(bgColor, Math.max(0.75, bgOpacity))
                    : undefined,
                  borderRadius: hasActiveBox || hasWordPill ? '0.24em' : undefined,
                  padding: hasActiveBox || hasWordPill ? '0.02em 0.24em' : undefined,
                  borderBottom: hasUnderline ? `2px solid ${highlightColor}` : undefined,
                  boxShadow:
                    isCurrent && overrides.animation === 'karaoke-glow'
                      ? `0 0 12px ${hexToRgba(highlightColor, 0.8)}`
                      : undefined,
                  transform:
                    isCurrent && (isPopWordAnim || overrides.animation === 'cube-hop' || overrides.animation === 'dot-bounce')
                      ? 'scale(1.08)'
                      : 'scale(1)',
                }}
              >
                {/* Cube Hop: tiny glowing cube hopping word-by-word above active spoken word */}
                {isCurrent && overrides.animation === 'cube-hop' && (
                  <span
                    key={`cube-${segment.id}-${idx}`}
                    aria-hidden="true"
                    className="anim-cube-hop-marker pointer-events-none absolute -top-[0.38em] left-1/2 block h-[0.34em] w-[0.34em] rounded-[0.08em]"
                    style={{
                      backgroundColor: highlightColor,
                      boxShadow: `0 0 10px ${hexToRgba(highlightColor, 0.9)}`,
                    }}
                  />
                )}

                {/* Orb Bounce: bouncing glowing dot tracking each spoken word */}
                {isCurrent && overrides.animation === 'dot-bounce' && (
                  <span
                    key={`dot-${segment.id}-${idx}`}
                    aria-hidden="true"
                    className="anim-dot-bounce-marker pointer-events-none absolute -top-[0.36em] left-1/2 block h-[0.32em] w-[0.32em] rounded-full"
                    style={{
                      backgroundColor: highlightColor,
                      boxShadow: `0 0 12px ${hexToRgba(highlightColor, 0.95)}`,
                    }}
                  />
                )}

                {/* Diamond Jump: spinning 4-point star leaping across spoken words */}
                {isCurrent && overrides.animation === 'spark-jump' && (
                  <svg
                    key={`spark-${segment.id}-${idx}`}
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    className="anim-spark-jump-marker pointer-events-none absolute -top-[0.52em] left-1/2 h-[0.46em] w-[0.46em]"
                    style={{ filter: `drop-shadow(0 0 6px ${hexToRgba(highlightColor, 0.9)})` }}
                  >
                    <path
                      d="M10 1 L12.6 7.4 L19 10 L12.6 12.6 L10 19 L7.4 12.6 L1 10 L7.4 7.4 Z"
                      fill={highlightColor}
                    />
                  </svg>
                )}

                {/* Laser Tracker: glowing beam gliding beneath active word */}
                {isCurrent && overrides.animation === 'beam-slide' && (
                  <span
                    key={`beam-${segment.id}-${idx}`}
                    aria-hidden="true"
                    className="anim-beam-slide-marker pointer-events-none absolute -bottom-[0.14em] left-0 right-0 block h-[0.12em] rounded-full"
                    style={{
                      backgroundColor: highlightColor,
                      boxShadow: `0 0 10px ${hexToRgba(highlightColor, 0.95)}`,
                    }}
                  />
                )}

                {/* Focus Ring: pulsing reticle frame around active word */}
                {isCurrent && overrides.animation === 'ring-focus' && (
                  <span
                    key={`ring-${segment.id}-${idx}`}
                    aria-hidden="true"
                    className="anim-ring-focus-marker pointer-events-none absolute -inset-x-[0.16em] -inset-y-[0.06em] rounded-[0.26em] border-[1.8px]"
                    style={{
                      borderColor: highlightColor,
                      boxShadow: `0 0 10px ${hexToRgba(highlightColor, 0.6)}`,
                    }}
                  />
                )}

                {/* Wavy Trail: organic curving neon ribbon snaking near active word with fading tail */}
                {isCurrent && overrides.animation === 'wavy-trail' && (
                  <svg
                    key={`wave-${segment.id}-${idx}`}
                    aria-hidden="true"
                    viewBox="0 0 100 22"
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute -bottom-[0.42em] -left-[12%] h-[0.52em] w-[124%] overflow-visible"
                  >
                    <defs>
                      <linearGradient id={`wavyGrad-${idx}`} x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor={highlightColor} stopOpacity="0" />
                        <stop offset="45%" stopColor={highlightColor} stopOpacity="0.65" />
                        <stop offset="100%" stopColor={highlightColor} stopOpacity="1" />
                      </linearGradient>
                    </defs>
                    <path
                      d={wavyPathD}
                      fill="none"
                      stroke={`url(#wavyGrad-${idx})`}
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      strokeDasharray="68 42"
                      className="anim-wavy-path"
                      style={{ filter: `drop-shadow(0 0 5px ${hexToRgba(highlightColor, 0.85)})` }}
                    />
                  </svg>
                )}

                {word}
              </span>
            );
          })
        )}

          {overrides.animation === 'typewriter-cursor' && (
            <span
              aria-hidden="true"
              className="anim-cursor-blink inline-block w-[0.12em] self-stretch"
              style={{ backgroundColor: highlightColor }}
            />
          )}

          {/* Direct On-Frame Resize Handle when captions are selected */}
          {interactive && selected && (
            <button
              type="button"
              data-cap-handle="true"
              data-testid="caption-resize-handle"
              aria-label="Drag to resize captions"
              title="Drag to resize captions"
              onPointerDown={handleResizeDown}
              onPointerMove={(e) =>
                handlePointerMove(e as unknown as React.PointerEvent<HTMLDivElement>)
              }
              onPointerUp={(e) =>
                handlePointerUp(e as unknown as React.PointerEvent<HTMLDivElement>)
              }
              className="absolute -bottom-3 -right-3 z-30 flex h-6 w-6 items-center justify-center rounded-full bg-[#0A84FF] text-white shadow-md cursor-nwse-resize"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    </>
  );
};
