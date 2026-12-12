import type {
  TextOverlayAnimation,
  TextOverlayFillStyle,
  TextOverlayItem,
} from '../types/studio';

export interface TextColorPaletteOption {
  id: string;
  label: string;
  colors: string[];
}

export interface TextFillStyleOption {
  id: TextOverlayFillStyle;
  label: string;
  shortDesc: string;
}

export interface PerLetterMotion {
  char: string;
  alpha: number;
  dyPx: number;
  scale: number;
  rotateDeg: number;
  highlighted: boolean;
}

export interface TextMotionFrame {
  displayText: string;
  fullText: string;
  visibleCount: number;
  showCursor: boolean;
  alpha: number;
  scaleX: number;
  scaleY: number;
  dxPx: number;
  dyPx: number;
  skewXDeg: number;
  rotateYDeg: number;
  blurPx: number;
  letterSpacingDeltaEm: number;
  glowStrength: number;
  clipRevealPct: number; // 0..100 for split-reveal
  karaokeProgress: number; // 0..1
  usesPerLetterMotion: boolean;
  letters: PerLetterMotion[];
}

export const TEXT_FILL_STYLE_OPTIONS: TextFillStyleOption[] = [
  { id: 'solid', label: 'Solid Fill', shortDesc: 'Crisp opaque ink' },
  { id: 'hollow-outline', label: 'Hollow Outline', shortDesc: 'Clear inside, crisp edges' },
  { id: 'frosted-glass', label: 'Frosted Blur', shortDesc: 'Blurred glass interior' },
  { id: 'multi-gradient', label: 'Color Gradient', shortDesc: 'Multi-stop blend fill' },
  { id: 'multi-letter', label: 'Multi-Color', shortDesc: 'Each letter vivid color' },
  { id: 'neon-hollow', label: 'Neon Tube', shortDesc: 'Clear inside + neon glow' },
  { id: 'chrome-metal', label: 'Liquid Chrome', shortDesc: 'Metallic mirror sheen' },
  { id: 'extrude-3d', label: '3D Extrude', shortDesc: 'Layered depth shadow' },
];

export const TEXT_GRADIENT_PALETTES: TextColorPaletteOption[] = [
  { id: 'cyber-neon', label: 'Cyber Neon', colors: ['#38BDF8', '#818CF8', '#F472B6'] },
  { id: 'sunset-gold', label: 'Sunset Fire', colors: ['#FDE047', '#FB923C', '#F43F5E'] },
  { id: 'ocean-mint', label: 'Ocean Mint', colors: ['#2DD4BF', '#38BDF8', '#6366F1'] },
  { id: 'rainbow-pop', label: 'Rainbow Pop', colors: ['#FF3B30', '#FF9F0A', '#FFE600', '#30D158', '#0A84FF', '#BF5AF2'] },
  { id: 'gold-luxury', label: 'Luxury Gold', colors: ['#FFF7CC', '#FACC15', '#D97706', '#FEF08A'] },
  { id: 'aurora-violet', label: 'Aurora', colors: ['#A78BFA', '#F472B6', '#38BDF8'] },
];

export const DEFAULT_GRADIENT_COLORS = TEXT_GRADIENT_PALETTES[0].colors;
export const DEFAULT_MULTI_LETTER_COLORS = TEXT_GRADIENT_PALETTES[3].colors;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function easeOutBack(t: number): number {
  const x = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export interface TextFillVisualSpec {
  fillStyle: TextOverlayFillStyle;
  palette: string[];
  effectiveStrokeWidth: number;
  effectiveStrokeColor: string;
}

export function getTextFillVisualSpec(item: Pick<TextOverlayItem, 'fillStyle' | 'gradientColors' | 'color' | 'strokeColor' | 'strokeWidth'>): TextFillVisualSpec {
  const fillStyle: TextOverlayFillStyle = item.fillStyle ?? 'solid';
  const defaultPalette =
    fillStyle === 'multi-letter'
      ? DEFAULT_MULTI_LETTER_COLORS
      : fillStyle === 'chrome-metal'
      ? ['#FFFFFF', '#CBD5E1', '#64748B', '#F8FAFC', '#94A3B8']
      : DEFAULT_GRADIENT_COLORS;

  const palette =
    item.gradientColors && item.gradientColors.length >= 2
      ? item.gradientColors
      : defaultPalette;

  const isHollow = fillStyle === 'hollow-outline' || fillStyle === 'neon-hollow';
  const isFrosted = fillStyle === 'frosted-glass';
  const defaultStroke = isHollow ? 2.5 : isFrosted ? 1.8 : 0;
  const effectiveStrokeWidth =
    item.strokeWidth > 0 ? item.strokeWidth : defaultStroke;
  const effectiveStrokeColor =
    isHollow || isFrosted
      ? item.strokeWidth > 0 && item.strokeColor && item.strokeColor !== '#000000'
        ? item.strokeColor
        : item.color || '#FFFFFF'
      : item.strokeColor || '#000000';

  return {
    fillStyle,
    palette,
    effectiveStrokeWidth,
    effectiveStrokeColor,
  };
}

/**
 * Computes deterministic frame-accurate motion state for ANY TextOverlayAnimation.
 * Shared between live preview (`TextOverlayLayer.tsx`) and video export (`canvasExporter.ts`).
 */
export function computeTextMotionFrame(
  item: Pick<
    TextOverlayItem,
    'text' | 'uppercase' | 'animation' | 'animationDuration' | 'animationLoop' | 'start' | 'end'
  >,
  elapsedSec: number,
  scaleFactor = 1
): TextMotionFrame {
  const fullText = (item.uppercase ? item.text.toUpperCase() : item.text) || 'Text';
  const chars = Array.from(fullText);
  const anim: TextOverlayAnimation = item.animation || 'none';
  const dur = clamp(item.animationDuration ?? 1.2, 0.4, 3.5);
  const loop = item.animationLoop !== false && anim !== 'none';
  const elapsed = Math.max(0, elapsedSec);

  let visibleCount = chars.length;
  let showCursor = false;
  let alpha = 1;
  let scaleX = 1;
  let scaleY = 1;
  let dxPx = 0;
  let dyPx = 0;
  let skewXDeg = 0;
  let rotateYDeg = 0;
  let blurPx = 0;
  let letterSpacingDeltaEm = 0;
  let glowStrength = 0;
  let clipRevealPct = 100;
  let karaokeProgress = 1;
  let usesPerLetterMotion = false;
  const letters: PerLetterMotion[] = [];

  if (anim === 'typewriter') {
    const typingDur = clamp(dur * 1.15, 0.45, 3.4);
    const holdDur = 1.35;
    const cycleDur = typingDur + holdDur;
    const cycleTime = loop ? elapsed % cycleDur : elapsed;
    const progress = clamp(cycleTime / typingDur, 0, 1);
    // Start from 1 char immediately at t=0, smoothly type through all characters
    visibleCount = Math.max(1, Math.min(chars.length, Math.floor(progress * chars.length) + 1));
    if (progress >= 0.999) visibleCount = chars.length;
    // Blinking cursor during typing & gently blinking during hold
    const typingActive = cycleTime < typingDur;
    showCursor = typingActive || Math.floor(cycleTime * 3.2) % 2 === 0;
  } else if (anim === 'letter-wave') {
    usesPerLetterMotion = true;
    const waveSpeed = 5.4 / Math.max(0.6, dur * 0.7);
    const stagger = 0.06;
    for (let i = 0; i < chars.length; i++) {
      const charT = elapsed - i * stagger;
      if (charT < 0) {
        letters.push({ char: chars[i], alpha: 0, dyPx: 18 * scaleFactor, scale: 0.78, rotateDeg: 0, highlighted: false });
      } else if (charT < 0.35) {
        const p = easeOutBack(charT / 0.35);
        letters.push({
          char: chars[i],
          alpha: clamp(charT / 0.2, 0, 1),
          dyPx: (1 - p) * 20 * scaleFactor,
          scale: 0.8 + 0.2 * p,
          rotateDeg: 0,
          highlighted: false,
        });
      } else {
        const waveY = loop
          ? Math.sin(elapsed * waveSpeed - i * 0.55) * 9 * scaleFactor
          : 0;
        const rot = loop ? Math.cos(elapsed * waveSpeed - i * 0.55) * 3.5 : 0;
        letters.push({ char: chars[i], alpha: 1, dyPx: waveY, scale: 1, rotateDeg: rot, highlighted: false });
      }
    }
  } else if (anim === 'letter-drop') {
    usesPerLetterMotion = true;
    const totalStagger = Math.min(dur * 0.7, Math.max(0.25, chars.length * 0.045));
    const perCharDur = Math.max(0.24, dur * 0.42);
    const step = chars.length > 1 ? totalStagger / (chars.length - 1) : 0;
    const cycleDur = totalStagger + perCharDur + 1.4;
    const localTime = loop ? elapsed % cycleDur : elapsed;

    for (let i = 0; i < chars.length; i++) {
      const startI = i * step;
      const t = clamp((localTime - startI) / perCharDur, 0, 1);
      if (localTime < startI) {
        letters.push({ char: chars[i], alpha: 0, dyPx: -36 * scaleFactor, scale: 1.15, rotateDeg: -8, highlighted: false });
      } else {
        const eased = easeOutBack(t);
        letters.push({
          char: chars[i],
          alpha: clamp(t * 2.2, 0, 1),
          dyPx: (1 - eased) * -36 * scaleFactor,
          scale: 1 + (1 - eased) * 0.12,
          rotateDeg: (1 - eased) * -8,
          highlighted: false,
        });
      }
    }
  } else if (anim === 'letter-pop') {
    usesPerLetterMotion = true;
    const totalStagger = Math.min(dur * 0.72, Math.max(0.25, chars.length * 0.045));
    const perCharDur = Math.max(0.26, dur * 0.4);
    const step = chars.length > 1 ? totalStagger / (chars.length - 1) : 0;
    for (let i = 0; i < chars.length; i++) {
      const startI = i * step;
      const t = clamp((elapsed - startI) / perCharDur, 0, 1);
      if (elapsed < startI) {
        letters.push({ char: chars[i], alpha: 0, dyPx: 6 * scaleFactor, scale: 0.2, rotateDeg: 0, highlighted: false });
      } else if (t < 1) {
        const s = easeOutBack(t);
        letters.push({
          char: chars[i],
          alpha: clamp(t * 2.5, 0, 1),
          dyPx: (1 - s) * 6 * scaleFactor,
          scale: clamp(s, 0.2, 1.3),
          rotateDeg: 0,
          highlighted: false,
        });
      } else {
        const pulse = loop ? 1 + Math.sin(elapsed * 3.8 - i * 0.45) * 0.05 : 1;
        letters.push({ char: chars[i], alpha: 1, dyPx: 0, scale: pulse, rotateDeg: 0, highlighted: false });
      }
    }
  } else if (anim === 'karaoke-sweep') {
    usesPerLetterMotion = true;
    const sweepDur = clamp(dur * 1.4, 0.7, 3.8);
    const cycleDur = sweepDur + 0.9;
    const localTime = loop ? elapsed % cycleDur : elapsed;
    karaokeProgress = clamp(localTime / sweepDur, 0, 1);
    const activeIdx = karaokeProgress * chars.length;
    for (let i = 0; i < chars.length; i++) {
      const lit = i <= activeIdx;
      const near = Math.abs(i - activeIdx) < 1.1 && karaokeProgress < 0.99;
      letters.push({
        char: chars[i],
        alpha: lit ? 1 : 0.42,
        dyPx: near ? -5 * scaleFactor : 0,
        scale: near ? 1.12 : 1,
        rotateDeg: 0,
        highlighted: lit,
      });
    }
  } else if (anim === 'split-reveal') {
    const cycleDur = dur + 1.5;
    const localTime = loop && elapsed > dur + 1.5 ? elapsed % cycleDur : elapsed;
    const t = easeOutCubic(localTime / dur);
    clipRevealPct = Math.round(t * 100);
    scaleX = 0.94 + 0.06 * t;
    alpha = clamp((localTime / dur) * 2, 0, 1);
  } else if (anim === 'kinetic-tracking') {
    if (elapsed < dur) {
      const t = easeOutCubic(elapsed / dur);
      letterSpacingDeltaEm = (1 - t) * 0.26;
      alpha = clamp((elapsed / dur) * 1.6, 0, 1);
      scaleX = 1.1 - 0.1 * t;
      scaleY = 1.1 - 0.1 * t;
    } else if (loop) {
      letterSpacingDeltaEm = Math.sin((elapsed - dur) * 2.0) * 0.035;
    }
  } else if (anim === 'fade') {
    if (elapsed < dur) {
      const t = easeOutCubic(elapsed / dur);
      alpha = t;
      dyPx = (1 - t) * 8 * scaleFactor;
    } else if (loop) {
      alpha = 0.88 + 0.12 * Math.cos((elapsed - dur) * 2.1);
    }
  } else if (anim === 'pop') {
    if (elapsed < dur) {
      const t = elapsed / dur;
      const s =
        t < 0.55
          ? 0.52 + (t / 0.55) * 0.58
          : t < 0.82
          ? 1.1 - ((t - 0.55) / 0.27) * 0.13
          : 0.97 + ((t - 0.82) / 0.18) * 0.03;
      scaleX = s;
      scaleY = s;
      alpha = clamp(t * 2.2, 0, 1);
    } else if (loop) {
      const s = 1 + Math.sin((elapsed - dur) * 2.6) * 0.04;
      scaleX = s;
      scaleY = s;
    }
  } else if (anim === 'slide-up') {
    if (elapsed < dur) {
      const t = easeOutCubic(elapsed / dur);
      dyPx = (1 - t) * 44 * scaleFactor;
      alpha = clamp((elapsed / dur) * 1.5, 0, 1);
    } else if (loop) {
      dyPx = Math.sin((elapsed - dur) * 2.2) * 5 * scaleFactor;
    }
  } else if (anim === 'slide-down') {
    if (elapsed < dur) {
      const t = easeOutCubic(elapsed / dur);
      dyPx = -(1 - t) * 44 * scaleFactor;
      alpha = clamp((elapsed / dur) * 1.5, 0, 1);
    } else if (loop) {
      dyPx = Math.sin((elapsed - dur) * 2.2) * 5 * scaleFactor;
    }
  } else if (anim === 'zoom-in') {
    if (elapsed < dur) {
      const t = easeOutCubic(elapsed / dur);
      const s = 1.52 - 0.52 * t;
      scaleX = s;
      scaleY = s;
      blurPx = (1 - t) * 5 * scaleFactor;
      alpha = clamp((elapsed / dur) * 1.6, 0, 1);
    } else if (loop) {
      const s = 1 + Math.sin((elapsed - dur) * 2.1) * 0.035;
      scaleX = s;
      scaleY = s;
    }
  } else if (anim === 'bounce') {
    if (elapsed < dur) {
      const t = elapsed / dur;
      dyPx = -Math.abs(Math.sin(t * Math.PI * 2.5)) * 30 * scaleFactor * (1 - t * 0.72);
      alpha = clamp(t * 2.5, 0, 1);
    } else if (loop) {
      dyPx = -Math.abs(Math.sin((elapsed - dur) * 2.6)) * 8 * scaleFactor;
    }
  } else if (anim === 'blur-reveal') {
    if (elapsed < dur) {
      const t = easeOutCubic(elapsed / dur);
      blurPx = (1 - t) * 16 * scaleFactor;
      const s = 1.08 - 0.08 * t;
      scaleX = s;
      scaleY = s;
      letterSpacingDeltaEm = (1 - t) * 0.12;
      alpha = clamp((elapsed / dur) * 1.5, 0, 1);
    } else if (loop) {
      dyPx = Math.sin((elapsed - dur) * 1.9) * 4 * scaleFactor;
    }
  } else if (anim === 'glitch') {
    if (elapsed < dur) {
      const phase = (elapsed / dur) * 5;
      const decay = 1 - elapsed / dur;
      dxPx = Math.sin(phase * Math.PI * 2) * 9 * scaleFactor * decay;
      skewXDeg = Math.cos(phase * Math.PI * 2) * 9 * decay;
      alpha = Math.sin(phase * 9) > -0.45 ? 1 : 0.55;
    } else if (loop) {
      const cycle = (elapsed - dur) % 2.6;
      if (cycle > 2.34) {
        dxPx = (cycle > 2.46 ? -4 : 4) * scaleFactor;
        skewXDeg = cycle > 2.46 ? -5 : 5;
      }
    }
  } else if (anim === 'glow') {
    if (elapsed < dur) {
      const t = easeOutCubic(elapsed / dur);
      glowStrength = 0.4 + 0.9 * Math.sin(t * Math.PI);
      const s = 0.92 + 0.08 * t;
      scaleX = s;
      scaleY = s;
      alpha = t;
    } else if (loop) {
      glowStrength = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin((elapsed - dur) * 2.8));
    } else {
      glowStrength = 0.55;
    }
  } else if (anim === 'swing-3d') {
    if (elapsed < dur) {
      const t = easeOutBack(elapsed / dur);
      rotateYDeg = (1 - t) * 72;
      scaleX = Math.max(0.25, Math.abs(Math.cos((rotateYDeg * Math.PI) / 180)));
      alpha = clamp((elapsed / dur) * 2, 0, 1);
    } else if (loop) {
      rotateYDeg = Math.sin((elapsed - dur) * 2.2) * 14;
      scaleX = Math.cos((rotateYDeg * Math.PI) / 180);
    }
  }

  const displayText = chars.slice(0, visibleCount).join('');

  return {
    displayText,
    fullText,
    visibleCount,
    showCursor,
    alpha: clamp(alpha, 0, 1),
    scaleX,
    scaleY,
    dxPx,
    dyPx,
    skewXDeg,
    rotateYDeg,
    blurPx,
    letterSpacingDeltaEm,
    glowStrength,
    clipRevealPct,
    karaokeProgress,
    usesPerLetterMotion,
    letters,
  };
}
