import {
  DEFAULT_VIDEO_EDIT,
  VIDEO_FILTERS,
  buildCombinedVideoCssFilter,
  getVideoFilterById,
} from '../data/videoFilters';
import type {
  CaptionOverrides,
  CaptionPosition,
  CaptionSegment,
  CaptionStylePreset,
  ExportSettings,
  OverlayMediaClip,
  QueueStatusInfo,
  TextOverlayItem,
  VideoEditSettings,
  VideoFilterPreset,
  VideoTimelineClip,
  WatermarkSettings,
} from '../types/studio';
import { computeExportDimensions, getActiveCaptionState } from './captionTiming';
import {
  encodeExportAudioPlanHeader,
  type ExportAudioPlan,
} from './exportAudio';
import {
  computeClipEffectStyle,
  createInitialTimelineClips,
  getClipTimelineSpans,
  getTotalTimelineDuration,
} from './timelineEngine';

function hexToRgba(hex: string, alpha: number): string {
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

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawCaptionOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  segments: CaptionSegment[],
  currentTime: number,
  style: CaptionStylePreset,
  position: CaptionPosition,
  overrides: CaptionOverrides
) {
  const { segment, activeWordIndex, wordProgress } = getActiveCaptionState(segments, currentTime);
  if (!segment) return;

  const scaleFactor = Math.min(width, height) / 1080;
  const fontSize = Math.round(style.fontSize * overrides.fontSizeScale * scaleFactor);
  const letterSpacingPx = (style.letterSpacing + overrides.letterSpacingOffset) * fontSize;
  const italic = style.italic ? 'italic ' : '';
  const fontString = `${italic}${style.fontWeight} ${fontSize}px ${style.fontFamily}`;

  const useUpper =
    overrides.forceUppercase !== null
      ? overrides.forceUppercase
      : style.textTransform === 'uppercase';

  const formatWord = (w: string) =>
    useUpper
      ? w.toUpperCase()
      : style.textTransform === 'lowercase'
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

  if (!words.length) return;

  ctx.save();
  ctx.font = fontString;
  ctx.textBaseline = 'middle';

  const padScale = overrides.paddingScale ?? 1;
  const frameStyle = overrides.frameStyleOverride ?? style.frameStyle;
  const maxBoxWidth = (width * position.maxWidthPct) / 100;
  const spaceWidth = fontSize * 0.28 + letterSpacingPx;
  const padX = style.paddingX * padScale * scaleFactor;
  const padY = style.paddingY * padScale * scaleFactor;
  const innerMaxWidth = Math.max(120, maxBoxWidth - padX * 2);

  const isKaraokeSweep =
    overrides.animation === 'karaoke' ||
    overrides.animation === 'karaoke-glow' ||
    overrides.animation === 'karaoke-box' ||
    overrides.animation === 'rhythm-step';

  // Word wrap into lines
  const lines: { text: string; isCurrent: boolean; isHighlight: boolean }[][] = [];
  let currentLine: { text: string; isCurrent: boolean; isHighlight: boolean }[] = [];
  let currentLineWidth = 0;

  words.forEach((word, idx) => {
    const wWidth = ctx.measureText(word).width + Math.max(0, word.length - 1) * letterSpacingPx;
    const isCurrent = idx === activeWordIndex;
    const isHighlight = isCurrent || (isKaraokeSweep && idx <= activeWordIndex);
    const added = currentLine.length > 0 ? spaceWidth + wWidth : wWidth;
    if (currentLine.length > 0 && currentLineWidth + added > innerMaxWidth) {
      lines.push(currentLine);
      currentLine = [{ text: word, isCurrent, isHighlight }];
      currentLineWidth = wWidth;
    } else {
      currentLine.push({ text: word, isCurrent, isHighlight });
      currentLineWidth += added;
    }
  });
  if (currentLine.length > 0) lines.push(currentLine);

  const lineWidths = lines.map((line) =>
    line.reduce((acc, item, i) => {
      const w = ctx.measureText(item.text).width + Math.max(0, item.text.length - 1) * letterSpacingPx;
      return acc + w + (i > 0 ? spaceWidth : 0);
    }, 0)
  );

  const maxLineWidth = Math.max(...lineWidths);
  const lineHeightPx = fontSize * style.lineHeight;
  const extraLeft = frameStyle === 'broadcast-bar' ? 10 * scaleFactor : 0;
  const blockWidth = maxLineWidth + padX * 2 + extraLeft;
  const blockHeight = lines.length * lineHeightPx + padY * 2;

  const anchorY = (height * position.offsetY) / 100;
  const boxY = Math.max(24, Math.min(height - blockHeight - 24, anchorY - blockHeight / 2));

  const anchorX = (width * (position.offsetX ?? 50)) / 100;
  let boxX = anchorX - blockWidth / 2;
  if (position.align === 'left' && (position.offsetX ?? 50) === 50) boxX = width * 0.06;
  if (position.align === 'right' && (position.offsetX ?? 50) === 50) boxX = width * 0.94 - blockWidth;
  boxX = Math.max(16, Math.min(width - blockWidth - 16, boxX));

  const bgColor = overrides.bgColorOverride ?? style.bgColor;
  const bgOpacity = overrides.bgOpacityOverride ?? style.bgOpacity;
  const radius =
    frameStyle === 'pill-capsule'
      ? blockHeight / 2
      : frameStyle === 'editorial-rules' || frameStyle === 'minimal-line' || frameStyle === 'cinema-strip'
      ? 2 * scaleFactor
      : (overrides.borderRadiusOverride ?? style.borderRadius) * scaleFactor;

  const textColor = overrides.textColorOverride ?? style.textColor;
  const highlightColor = overrides.highlightColorOverride ?? style.highlightColor;
  const shadowIntensity = overrides.shadowIntensity ?? 1;

  // Animation entrance transform across all 54 animation families
  const elapsed = Math.max(0, currentTime - segment.start);
  const anim = overrides.animation;
  let animScaleX = 1;
  let animScaleY = 1;
  let animOffsetX = 0;
  let animOffsetY = 0;
  let animAlpha = 1;
  let animSkewX = 0;

  if ((anim === 'slide-up' || anim === 'glide-up' || anim === 'curtain-up') && elapsed < 0.22) {
    const t = elapsed / 0.22;
    animOffsetY = (1 - t) * 20 * scaleFactor;
    animAlpha = t;
  } else if (anim === 'slide-down' && elapsed < 0.22) {
    const t = elapsed / 0.22;
    animOffsetY = -(1 - t) * 20 * scaleFactor;
    animAlpha = t;
  } else if ((anim === 'slide-left' || anim === 'whip-left') && elapsed < 0.22) {
    const t = elapsed / 0.22;
    animOffsetX = (1 - t) * 30 * scaleFactor;
    animSkewX = anim === 'whip-left' ? -(1 - t) * 0.16 : 0;
    animAlpha = t;
  } else if ((anim === 'slide-right' || anim === 'whip-right' || anim === 'wipe-right' || anim === 'laser-sweep') && elapsed < 0.22) {
    const t = elapsed / 0.22;
    animOffsetX = -(1 - t) * 30 * scaleFactor;
    animSkewX = anim === 'whip-right' ? (1 - t) * 0.16 : 0;
    animAlpha = t;
  } else if (anim === 'diagonal-rise' && elapsed < 0.22) {
    const t = elapsed / 0.22;
    animOffsetX = -(1 - t) * 20 * scaleFactor;
    animOffsetY = (1 - t) * 16 * scaleFactor;
    animScaleX = animScaleY = 0.92 + 0.08 * t;
    animAlpha = t;
  } else if ((anim === 'word-pop' || anim === 'punch-zoom' || anim === 'micro-pulse' || anim === 'glow-beat' || anim === 'halo-flash') && elapsed < 0.18) {
    const t = elapsed / 0.18;
    const s = 0.86 + 0.14 * t;
    animScaleX = animScaleY = s;
    animAlpha = Math.min(1, t * 1.2);
  } else if ((anim === 'pop-elastic' || anim === 'bounce' || anim === 'spring-up') && elapsed < 0.26) {
    const t = elapsed / 0.26;
    const s = t < 0.6 ? 0.82 + (t / 0.6) * 0.24 : 1.06 - ((t - 0.6) / 0.4) * 0.06;
    animScaleX = animScaleY = s;
    animOffsetY = anim === 'spring-up' ? (1 - t) * 16 * scaleFactor : 0;
    animAlpha = Math.min(1, t * 1.3);
  } else if ((anim === 'stamp-drop' || anim === 'snap-in' || anim === 'scale-snap' || anim === 'impact-slam') && elapsed < 0.18) {
    const t = elapsed / 0.18;
    animScaleX = animScaleY = 1.24 - 0.24 * t;
    animAlpha = Math.min(1, 0.35 + 0.65 * t);
  } else if ((anim === 'flip-x' || anim === 'orbit-drop') && elapsed < 0.24) {
    const t = elapsed / 0.24;
    animScaleY = Math.max(0.15, t);
    animAlpha = t;
  } else if ((anim === 'flip-y' || anim === 'card-flip') && elapsed < 0.24) {
    const t = elapsed / 0.24;
    animScaleX = Math.max(0.15, t);
    animAlpha = t;
  } else if (anim === 'rubber-band' && elapsed < 0.28) {
    const t = elapsed / 0.28;
    animScaleX = 1 + Math.sin(t * Math.PI * 2) * 0.1 * (1 - t);
    animScaleY = 1 - Math.sin(t * Math.PI * 2) * 0.08 * (1 - t);
  } else if (anim === 'float-hover') {
    animOffsetY = Math.sin(currentTime * 3.5) * 4 * scaleFactor;
  } else if (anim === 'neon-flicker' && elapsed < 0.3) {
    animAlpha = elapsed < 0.08 ? 0.3 : elapsed < 0.16 ? 0.95 : elapsed < 0.22 ? 0.5 : 1;
  } else if (anim !== 'none' && elapsed < 0.18) {
    animAlpha = elapsed / 0.18;
  }

  ctx.globalAlpha = animAlpha;
  ctx.translate(boxX + blockWidth / 2 + animOffsetX, boxY + blockHeight / 2 + animOffsetY);
  ctx.transform(animScaleX, 0, animSkewX, animScaleY, 0, 0);
  ctx.translate(-(boxX + blockWidth / 2), -(boxY + blockHeight / 2));

  // Frame & backdrop rendering (24 styles)
  const effectiveBgOp =
    frameStyle === 'none' || frameStyle === 'word-pills' || frameStyle === 'active-word-underline'
      ? 0
      : Math.max(bgOpacity, frameStyle === 'frosted-glass' ? 0.35 : frameStyle === 'solid-card' || frameStyle === 'pill-capsule' ? 0.65 : bgOpacity);

  if (frameStyle === 'brutalist-offset') {
    ctx.save();
    ctx.fillStyle = highlightColor;
    roundRectPath(ctx, boxX + 6 * scaleFactor, boxY + 6 * scaleFactor, blockWidth, blockHeight, radius);
    ctx.fill();
    ctx.restore();
  }

  if (frameStyle === 'spotlight-halo') {
    const grad = ctx.createRadialGradient(
      boxX + blockWidth / 2,
      boxY + blockHeight / 2,
      blockWidth * 0.1,
      boxX + blockWidth / 2,
      boxY + blockHeight / 2,
      blockWidth * 0.65
    );
    grad.addColorStop(0, hexToRgba(highlightColor, 0.28));
    grad.addColorStop(0.65, hexToRgba(bgColor, Math.max(0.5, bgOpacity)));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    roundRectPath(ctx, boxX, boxY, blockWidth, blockHeight, radius);
    ctx.fill();
  } else if (frameStyle === 'gradient-ribbon') {
    const grad = ctx.createLinearGradient(boxX, boxY, boxX + blockWidth, boxY + blockHeight);
    grad.addColorStop(0, hexToRgba(bgColor, Math.max(0.84, bgOpacity)));
    grad.addColorStop(1, hexToRgba(highlightColor, 0.48));
    ctx.fillStyle = grad;
    roundRectPath(ctx, boxX, boxY, blockWidth, blockHeight, radius);
    ctx.fill();
  } else if (effectiveBgOp > 0.01) {
    ctx.save();
    if (frameStyle === 'floating-shadow' || frameStyle === 'accent-glow-card') {
      ctx.shadowColor =
        frameStyle === 'accent-glow-card'
          ? hexToRgba(highlightColor, 0.45 * shadowIntensity)
          : `rgba(0,0,0,${Math.min(0.85, 0.55 * shadowIntensity)})`;
      ctx.shadowBlur = 24 * scaleFactor;
      ctx.shadowOffsetY = 8 * scaleFactor;
    }
    ctx.fillStyle = hexToRgba(bgColor, effectiveBgOp);
    roundRectPath(ctx, boxX, boxY, blockWidth, blockHeight, radius);
    ctx.fill();
    ctx.restore();
  }

  if (frameStyle === 'broadcast-bar') {
    ctx.fillStyle = highlightColor;
    roundRectPath(ctx, boxX, boxY, 6 * scaleFactor, blockHeight, 2 * scaleFactor);
    ctx.fill();
  } else if (frameStyle === 'editorial-rules') {
    ctx.fillStyle = highlightColor;
    ctx.fillRect(boxX, boxY, blockWidth, 2.5 * scaleFactor);
    ctx.fillRect(boxX, boxY + blockHeight - 2.5 * scaleFactor, blockWidth, 2.5 * scaleFactor);
  } else if (frameStyle === 'minimal-line' || frameStyle === 'split-badge') {
    ctx.fillStyle = highlightColor;
    ctx.fillRect(boxX, boxY + blockHeight - 3.5 * scaleFactor, blockWidth, 3.5 * scaleFactor);
  } else if (frameStyle === 'double-frame' || frameStyle === 'retro-arcade') {
    ctx.strokeStyle = style.borderColor ?? highlightColor;
    ctx.lineWidth = 2.2 * scaleFactor;
    roundRectPath(ctx, boxX, boxY, blockWidth, blockHeight, radius);
    ctx.stroke();
    ctx.strokeStyle = hexToRgba(highlightColor, 0.55);
    ctx.lineWidth = 1.2 * scaleFactor;
    roundRectPath(
      ctx,
      boxX - 4 * scaleFactor,
      boxY - 4 * scaleFactor,
      blockWidth + 8 * scaleFactor,
      blockHeight + 8 * scaleFactor,
      radius + 3 * scaleFactor
    );
    ctx.stroke();
  } else if (frameStyle === 'neon-border') {
    ctx.save();
    ctx.strokeStyle = highlightColor;
    ctx.lineWidth = 2 * scaleFactor;
    ctx.shadowColor = highlightColor;
    ctx.shadowBlur = 16 * scaleFactor;
    roundRectPath(ctx, boxX, boxY, blockWidth, blockHeight, radius);
    ctx.stroke();
    ctx.restore();
  } else if (frameStyle === 'corner-brackets') {
    const leg = 14 * scaleFactor;
    ctx.strokeStyle = highlightColor;
    ctx.lineWidth = 3 * scaleFactor;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(boxX, boxY + leg);
    ctx.lineTo(boxX, boxY);
    ctx.lineTo(boxX + leg, boxY);
    // Top-right
    ctx.moveTo(boxX + blockWidth - leg, boxY);
    ctx.lineTo(boxX + blockWidth, boxY);
    ctx.lineTo(boxX + blockWidth, boxY + leg);
    // Bottom-left
    ctx.moveTo(boxX, boxY + blockHeight - leg);
    ctx.lineTo(boxX, boxY + blockHeight);
    ctx.lineTo(boxX + leg, boxY + blockHeight);
    // Bottom-right
    ctx.moveTo(boxX + blockWidth - leg, boxY + blockHeight);
    ctx.lineTo(boxX + blockWidth, boxY + blockHeight);
    ctx.lineTo(boxX + blockWidth, boxY + blockHeight - leg);
    ctx.stroke();
  } else if (style.borderColor && style.borderWidth) {
    ctx.strokeStyle = style.borderColor;
    ctx.lineWidth = style.borderWidth * scaleFactor;
    roundRectPath(ctx, boxX, boxY, blockWidth, blockHeight, radius);
    ctx.stroke();
  }

  const strokeWidth = overrides.strokeWidthOverride ?? style.strokeWidth ?? 0;

  lines.forEach((line, lineIdx) => {
    const lw = lineWidths[lineIdx];
    let cursorX = boxX + padX + extraLeft;
    if (position.align === 'center') {
      cursorX = boxX + (blockWidth - lw + extraLeft) / 2;
    } else if (position.align === 'right') {
      cursorX = boxX + blockWidth - padX - lw;
    }

    const centerY = boxY + padY + lineHeightPx * (lineIdx + 0.5);

    line.forEach((item) => {
      const wordW = ctx.measureText(item.text).width;

      const hasWordPill = frameStyle === 'word-pills';
      const hasActiveBox =
        item.isCurrent &&
        (frameStyle === 'active-word-box' ||
          overrides.animation === 'karaoke-box' ||
          Boolean(style.highlightBgColor));

      if (hasActiveBox || hasWordPill) {
        ctx.save();
        ctx.fillStyle = hasActiveBox
          ? style.highlightBgColor ?? highlightColor
          : hexToRgba(bgColor, Math.max(0.75, bgOpacity));
        roundRectPath(
          ctx,
          cursorX - 6 * scaleFactor,
          centerY - lineHeightPx * 0.44,
          wordW + 12 * scaleFactor,
          lineHeightPx * 0.88,
          8 * scaleFactor
        );
        ctx.fill();
        ctx.restore();
      }

      if (
        item.isCurrent &&
        (frameStyle === 'active-word-underline' || overrides.animation === 'word-underline')
      ) {
        ctx.fillStyle = highlightColor;
        ctx.fillRect(
          cursorX,
          centerY + lineHeightPx * 0.36,
          wordW,
          3 * scaleFactor
        );
      }

      ctx.save();
      if (style.shadowCanvasColor && shadowIntensity > 0.05) {
        ctx.shadowColor = style.shadowCanvasColor;
        ctx.shadowBlur = (style.shadowCanvasBlur ?? 10) * shadowIntensity * scaleFactor;
        ctx.shadowOffsetY = 2 * scaleFactor;
      }

      if (strokeWidth > 0) {
        ctx.strokeStyle = style.strokeColor ?? '#000000';
        ctx.lineWidth = strokeWidth * scaleFactor * 1.4;
        ctx.lineJoin = 'round';
        ctx.strokeText(item.text, cursorX, centerY);
      }

      const useContrast =
        hasActiveBox &&
        !style.highlightBgColor &&
        ['#ffffff', '#ffe600', '#facc15', '#fde047'].includes(highlightColor.toLowerCase());

      ctx.fillStyle = useContrast
        ? '#09090B'
        : item.isHighlight
        ? highlightColor
        : textColor;
      ctx.fillText(item.text, cursorX, centerY);
      ctx.restore();

      cursorX += wordW + spaceWidth;
    });
  });

  ctx.restore();
}

export function drawTextOverlaysOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  items: TextOverlayItem[],
  timelineTime: number
) {
  if (!items.length) return;
  const scaleFactor = Math.min(width, height) / 1080;

  for (const item of items) {
    if (timelineTime < item.start - 0.02 || timelineTime > item.end + 0.02) continue;
    const rawText = item.uppercase ? item.text.toUpperCase() : item.text;
    const elapsed = Math.max(0, timelineTime - item.start);
    const animDur = Math.max(0.5, Math.min(3.5, item.animationDuration ?? 1.2));
    const continuousLoop = item.animationLoop ?? true;

    let text = rawText;
    if (item.animation === 'typewriter') {
      const revealDur = Math.max(animDur, Math.min(2.8, (item.end - item.start) * 0.65));
      const chars = Math.max(1, Math.ceil((elapsed / revealDur) * rawText.length));
      text = rawText.slice(0, chars);
    }
    if (!text) continue;

    let animAlpha = 1;
    let animScale = 1;
    let animDy = 0;
    let animDx = 0;
    const easeOut = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);

    if (item.animation === 'fade') {
      if (elapsed < animDur) {
        const t = easeOut(elapsed / animDur);
        animAlpha = t;
        animScale = 0.96 + 0.04 * t;
      } else if (continuousLoop) {
        animAlpha = 0.88 + 0.12 * Math.cos((elapsed - animDur) * 2.1);
      }
    } else if (item.animation === 'pop') {
      if (elapsed < animDur) {
        const t = elapsed / animDur;
        animScale =
          t < 0.55
            ? 0.55 + (t / 0.55) * 0.55
            : t < 0.82
            ? 1.1 - ((t - 0.55) / 0.27) * 0.13
            : 0.97 + ((t - 0.82) / 0.18) * 0.03;
        animAlpha = Math.min(1, t * 2.2);
      } else if (continuousLoop) {
        animScale = 1 + Math.sin((elapsed - animDur) * 2.4) * 0.025;
      }
    } else if (item.animation === 'slide-up') {
      if (elapsed < animDur) {
        const t = easeOut(elapsed / animDur);
        animDy = (1 - t) * 42 * scaleFactor;
        animAlpha = Math.min(1, (elapsed / animDur) * 1.4);
      } else if (continuousLoop) {
        animDy = Math.sin((elapsed - animDur) * 2.1) * 5 * scaleFactor;
      }
    } else if (item.animation === 'slide-down') {
      if (elapsed < animDur) {
        const t = easeOut(elapsed / animDur);
        animDy = -(1 - t) * 42 * scaleFactor;
        animAlpha = Math.min(1, (elapsed / animDur) * 1.4);
      } else if (continuousLoop) {
        animDy = Math.sin((elapsed - animDur) * 2.1) * 5 * scaleFactor;
      }
    } else if (item.animation === 'zoom-in') {
      if (elapsed < animDur) {
        const t = easeOut(elapsed / animDur);
        animScale = 0.65 + 0.35 * t;
        animAlpha = Math.min(1, (elapsed / animDur) * 1.5);
      } else if (continuousLoop) {
        animScale = 1 + Math.sin((elapsed - animDur) * 1.9) * 0.03;
      }
    } else if (item.animation === 'bounce') {
      if (elapsed < animDur) {
        const t = elapsed / animDur;
        animDy = -Math.abs(Math.sin(t * Math.PI * 2.5)) * 28 * scaleFactor * (1 - t * 0.75);
        animAlpha = Math.min(1, t * 2.4);
      } else if (continuousLoop) {
        animDy = -Math.abs(Math.sin((elapsed - animDur) * 2.4)) * 7 * scaleFactor;
      }
    } else if (item.animation === 'glitch') {
      if (elapsed < animDur) {
        const phase = (elapsed / animDur) * 5;
        animDx = Math.sin(phase * Math.PI * 2) * 8 * scaleFactor * (1 - elapsed / animDur);
        animAlpha = Math.sin(phase * 9) > -0.4 ? 1 : 0.55;
      } else if (continuousLoop) {
        const cycle = (elapsed - animDur) % 3.2;
        if (cycle > 2.95) {
          animDx = (cycle > 3.07 ? -4 : 4) * scaleFactor;
        }
      }
    }

    const fontSize = Math.round(item.fontSize * scaleFactor);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, item.opacity * animAlpha));
    const cx = (item.x / 100) * width + animDx;
    const cy = (item.y / 100) * height + animDy;
    ctx.translate(cx, cy);
    if (item.rotation !== 0) ctx.rotate((item.rotation * Math.PI) / 180);
    ctx.scale(item.scale * animScale, item.scale * animScale);

    ctx.font = `${item.fontWeight} ${fontSize}px ${item.fontFamily}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = item.align;

    const lines = text.split('\n');
    const lineH = fontSize * 1.18;
    const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width), fontSize);
    const padX = item.bgOpacity > 0.01 ? 18 * scaleFactor : 6 * scaleFactor;
    const padY = item.bgOpacity > 0.01 ? 10 * scaleFactor : 4 * scaleFactor;
    const boxW = maxW + padX * 2;
    const boxH = lines.length * lineH + padY * 2;
    const boxRadius = (item.borderRadius ?? 12) * scaleFactor;
    const shadowStrength = item.shadowIntensity ?? 1;

    if (item.bgOpacity > 0.01) {
      ctx.fillStyle = hexToRgba(item.bgColor, item.bgOpacity);
      roundRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, boxRadius);
      ctx.fill();
    }

    const textX = item.align === 'left' ? -maxW / 2 : item.align === 'right' ? maxW / 2 : 0;

    lines.forEach((line, idx) => {
      const ly = -((lines.length - 1) * lineH) / 2 + idx * lineH;
      if (shadowStrength > 0.05) {
        ctx.shadowColor = `rgba(0,0,0,${Math.min(0.85, 0.72 * shadowStrength)})`;
        ctx.shadowBlur = 12 * shadowStrength * scaleFactor;
        ctx.shadowOffsetY = 2.5 * shadowStrength * scaleFactor;
      }
      if (item.strokeWidth > 0) {
        ctx.strokeStyle = item.strokeColor;
        ctx.lineWidth = item.strokeWidth * scaleFactor * 1.4;
        ctx.lineJoin = 'round';
        ctx.strokeText(line, textX, ly);
      }
      ctx.fillStyle = item.color;
      ctx.fillText(line, textX, ly);
    });

    ctx.restore();
  }
}

export function drawWatermarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  watermark?: WatermarkSettings
) {
  if (!watermark || !watermark.enabled) return;
  const scaleFactor = Math.min(width, height) / 1080;
  const s = Math.max(0.5, Math.min(2.2, watermark.scale)) * scaleFactor;
  const cx = (watermark.x / 100) * width;
  const cy = (watermark.y / 100) * height;

  const iconSize = 42 * s;
  const fontSize = Math.round(28 * s);
  const gap = 10 * s;

  ctx.save();
  ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, sans-serif`;
  const textW = ctx.measureText('ClipStudio').width;
  const totalW = iconSize + gap + textW;
  const startX = cx - totalW / 2;

  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 14 * s;
  ctx.shadowOffsetY = 2 * s;

  // Draw folded ClipStudio play emblem matching ClipStudioLogo SVG
  ctx.save();
  ctx.translate(startX, cy - iconSize / 2);
  const u = iconSize / 64;
  ctx.scale(u, u);

  // Back ribbon
  const backGrad = ctx.createLinearGradient(12, 8, 56, 36);
  backGrad.addColorStop(0, '#38BDF8');
  backGrad.addColorStop(1, '#0284C7');
  ctx.fillStyle = backGrad;
  ctx.beginPath();
  ctx.moveTo(14, 10);
  ctx.lineTo(54, 32);
  ctx.lineTo(28, 36);
  ctx.lineTo(14, 24);
  ctx.closePath();
  ctx.fill();

  // Front ribbon
  const frontGrad = ctx.createLinearGradient(12, 24, 54, 56);
  frontGrad.addColorStop(0, '#0071E3');
  frontGrad.addColorStop(1, '#004BB5');
  ctx.fillStyle = frontGrad;
  ctx.beginPath();
  ctx.moveTo(14, 24);
  ctx.lineTo(54, 32);
  ctx.lineTo(14, 54);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Draw crisp white ClipStudio wordmark
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('ClipStudio', startX + iconSize + gap, cy + 1 * s);
  ctx.restore();
}

export interface ExportProgressInfo {
  phase: 'preparing' | 'rendering' | 'encoding' | 'done';
  progressPct: number;
  message: string;
  queue?: QueueStatusInfo | null;
}

export async function exportClipWithSubtitles(params: {
  streamUrl: string;
  videoId: string;
  youtubeId?: string;
  clipStartOffset?: number;
  hasSourceAudio?: boolean;
  startTime: number;
  endTime: number;
  timelineClips?: VideoTimelineClip[];
  overlayMediaClips?: OverlayMediaClip[];
  textOverlays?: TextOverlayItem[];
  watermark?: WatermarkSettings;
  segments: CaptionSegment[];
  style: CaptionStylePreset;
  position: CaptionPosition;
  overrides: CaptionOverrides;
  settings: ExportSettings;
  videoEdit?: VideoEditSettings;
  videoFilter?: VideoFilterPreset;
  filterIntensity?: number;
  onProgress: (info: ExportProgressInfo) => void;
}): Promise<{ blob: Blob; filename: string; audioStatus: 'included' | 'missing' }> {
  const {
    streamUrl,
    videoId,
    youtubeId,
    clipStartOffset = 0,
    hasSourceAudio = true,
    startTime,
    endTime,
    timelineClips,
    overlayMediaClips = [],
    textOverlays = [],
    watermark,
    segments,
    style,
    position,
    overrides,
    settings,
    videoEdit = DEFAULT_VIDEO_EDIT,
    videoFilter = VIDEO_FILTERS[0],
    filterIntensity = 100,
    onProgress,
  } = params;

  const clips =
    timelineClips && timelineClips.length > 0
      ? timelineClips
      : createInitialTimelineClips(startTime, endTime);
  const clipSpans = getClipTimelineSpans(clips);
  const totalTimelineDuration = Math.max(0.5, getTotalTimelineDuration(clips));

  const audioPlan: ExportAudioPlan = {
    videoId,
    youtubeId,
    clipStartOffset: Math.max(0, clipStartOffset || 0),
    masterSpeed: videoEdit.speed || 1,
    masterVolume: videoEdit.volume ?? 100,
    clips: clips.map((c) => ({
      sourceStart: c.sourceStart,
      sourceEnd: c.sourceEnd,
      speed: c.speed || 1,
      volume: c.volume ?? 100,
      muted: Boolean(c.muted),
    })),
  };
  const audioPlanHeader = encodeExportAudioPlanHeader(audioPlan);

  const dims = computeExportDimensions(settings.platform, settings.quality);
  const renderScale =
    dims.width > 1080 && dims.height > 1080 ? 1080 / Math.min(dims.width, dims.height) : 1;
  const renderW = Math.round((dims.width * renderScale) / 2) * 2;
  const renderH = Math.round((dims.height * renderScale) / 2) * 2;
  const filename = `clipstudio-${settings.platform}-${settings.quality}.${settings.format}`;

  const canCapture =
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype;

  // CRITICAL: Create & unlock AudioContext SYNCHRONOUSLY inside the user's Export button gesture
  // (before any `await`) so mobile Chrome/Safari never suspends it into digital silence.
  let audioCtx: AudioContext | null = null;
  if (canCapture && hasSourceAudio !== false && typeof AudioContext !== 'undefined') {
    try {
      audioCtx = new AudioContext();
      void audioCtx.resume().catch(() => {});
    } catch {
      audioCtx = null;
    }
  }

  if (canCapture) {
    try {
      onProgress({ phase: 'preparing', progressPct: 6, message: 'Preparing video frames...' });

      const video = document.createElement('video');
      video.crossOrigin = 'anonymous';
      video.src = streamUrl;
      video.muted = false;
      video.playsInline = true;
      video.preload = 'auto';

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Video load timeout')), 15000);
        video.onloadeddata = () => {
          clearTimeout(timer);
          resolve();
        };
        video.onerror = () => {
          clearTimeout(timer);
          reject(new Error('Failed to load video for rendering.'));
        };
      });

      const canvas = document.createElement('canvas');
      canvas.width = renderW;
      canvas.height = renderH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');

      // Preload overlay media elements (images / videos) for smooth frame compositing
      const overlayElements = new Map<string, HTMLImageElement | HTMLVideoElement>();
      await Promise.all(
        overlayMediaClips.map(async (clip) => {
          try {
            if (clip.kind === 'image') {
              const img = new Image();
              img.crossOrigin = 'anonymous';
              img.src = clip.url;
              await new Promise<void>((res) => {
                const t = setTimeout(res, 4000);
                img.onload = () => {
                  clearTimeout(t);
                  res();
                };
                img.onerror = () => {
                  clearTimeout(t);
                  res();
                };
              });
              if (img.naturalWidth > 0) overlayElements.set(clip.id, img);
            } else {
              const ov = document.createElement('video');
              ov.crossOrigin = 'anonymous';
              ov.src = clip.url;
              ov.muted = true;
              ov.playsInline = true;
              ov.preload = 'auto';
              await new Promise<void>((res) => {
                const t = setTimeout(res, 5000);
                ov.onloadeddata = () => {
                  clearTimeout(t);
                  res();
                };
                ov.onerror = () => {
                  clearTimeout(t);
                  res();
                };
              });
              if (ov.readyState >= 2) overlayElements.set(clip.id, ov);
            }
          } catch {
            // Ignore failed overlay asset preload
          }
        })
      );

      const canvasStream = canvas.captureStream(settings.fps);

      let gainNode: GainNode | null = null;
      if (hasSourceAudio !== false) {
        try {
          if (!audioCtx && typeof AudioContext !== 'undefined') {
            audioCtx = new AudioContext();
          }
          if (audioCtx) {
            if (audioCtx.state === 'suspended') {
              await audioCtx.resume().catch(() => {});
            }
            const srcNode = audioCtx.createMediaElementSource(video);
            gainNode = audioCtx.createGain();
            const dest = audioCtx.createMediaStreamDestination();
            srcNode.connect(gainNode);
            gainNode.connect(dest);
            for (const track of dest.stream.getAudioTracks()) {
              canvasStream.addTrack(track);
            }
          }
        } catch {
          // Proceed cleanly — server /api/export will mux authoritative audio from mediaPath
        }
      }

      const mimeCandidate = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : '';

      if (!mimeCandidate) throw new Error('WebM recording is not supported in this browser.');

      const recorder = new MediaRecorder(canvasStream, {
        mimeType: mimeCandidate,
        videoBitsPerSecond: 6_000_000,
      });

      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const recordingDone = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeCandidate }));
      });

      let recorderStarted = false;

      for (let spanIdx = 0; spanIdx < clipSpans.length; spanIdx += 1) {
        const span = clipSpans[spanIdx];
        const clip = span.clip;
        const effectiveFilter =
          clip.filterId !== null ? getVideoFilterById(clip.filterId) : videoFilter;
        const effectiveIntensity = clip.filterId !== null ? clip.filterIntensity : filterIntensity;
        const baseCssFilter = buildCombinedVideoCssFilter(
          videoEdit,
          effectiveFilter,
          effectiveIntensity
        );
        const filterStrength =
          effectiveFilter.id === 'none'
            ? 0
            : Math.max(0, Math.min(1, effectiveIntensity / 100));

        const speed = Math.max(0.25, Math.min(4, (clip.speed || 1) * (videoEdit.speed || 1)));
        video.playbackRate = speed;
        const clipGain = clip.muted
          ? 0
          : Math.max(
              0,
              Math.min(1, ((clip.volume ?? 100) / 100) * ((videoEdit.volume ?? 100) / 100))
            );
        if (gainNode) gainNode.gain.value = clipGain;
        video.volume = clipGain;

        // Pause recorder during inter-clip seeks so audio & video never accumulate seek-lag drift
        if (recorderStarted && recorder.state === 'recording') {
          try {
            recorder.pause();
          } catch {
            // Ignore browsers without MediaRecorder.pause()
          }
        }

        video.currentTime = clip.sourceStart;
        await new Promise<void>((resolve) => {
          video.onseeked = () => resolve();
          setTimeout(resolve, 450);
        });

        if (!recorderStarted) {
          recorder.start(200);
          recorderStarted = true;
        } else if (recorder.state === 'paused') {
          try {
            recorder.resume();
          } catch {
            // Ignore
          }
        }

        await video.play();

        await new Promise<void>((resolve) => {
          let rafId = 0;
          const drawFrame = () => {
            const srcT = video.currentTime;
            const clipLocalTime = Math.max(0, (srcT - clip.sourceStart) / speed);
            const timelineT = Math.min(totalTimelineDuration, span.timelineStart + clipLocalTime);

            const fx = computeClipEffectStyle(clip.effect, clipLocalTime, span.duration);
            const filterParts: string[] = [];
            if (baseCssFilter !== 'none') filterParts.push(baseCssFilter);
            if (fx.blurPx > 0.1) filterParts.push(`blur(${fx.blurPx}px)`);
            if (Math.abs(fx.brightnessMult - 1) > 0.01) {
              filterParts.push(`brightness(${fx.brightnessMult.toFixed(2)})`);
            }
            if (Math.abs(fx.saturateMult - 1) > 0.01) {
              filterParts.push(`saturate(${fx.saturateMult.toFixed(2)})`);
            }
            if (Math.abs(fx.hueShiftDeg) > 0.5) {
              filterParts.push(`hue-rotate(${Math.round(fx.hueShiftDeg)}deg)`);
            }
            const combinedFilter = filterParts.length > 0 ? filterParts.join(' ') : 'none';
            const totalVignette = Math.min(
              100,
              videoEdit.vignette +
                Math.round((effectiveFilter.vignette ?? 0) * filterStrength) +
                fx.vignetteBoost
            );

            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, renderW, renderH);

            const vw = video.videoWidth || 1280;
            const vh = video.videoHeight || 720;

            ctx.save();
            const cropX = (videoEdit.cropLeft / 100) * renderW;
            const cropY = (videoEdit.cropTop / 100) * renderH;
            const cropW = Math.max(
              2,
              renderW - ((videoEdit.cropLeft + videoEdit.cropRight) / 100) * renderW
            );
            const cropH = Math.max(
              2,
              renderH - ((videoEdit.cropTop + videoEdit.cropBottom) / 100) * renderH
            );
            ctx.beginPath();
            ctx.rect(cropX, cropY, cropW, cropH);
            ctx.clip();

            if (settings.fitMode === 'contain-blur') {
              ctx.save();
              ctx.filter = `blur(24px) brightness(0.6)${
                combinedFilter !== 'none' ? ` ${combinedFilter}` : ''
              }`;
              const coverScale = Math.max(renderW / vw, renderH / vh);
              const cw = vw * coverScale;
              const ch = vh * coverScale;
              ctx.drawImage(video, (renderW - cw) / 2, (renderH - ch) / 2, cw, ch);
              ctx.restore();
            }

            ctx.save();
            ctx.filter = combinedFilter;
            const rad = ((videoEdit.rotation + videoEdit.straighten) * Math.PI) / 180;
            const panPxX = (videoEdit.panX / 100) * renderW + (fx.translateX / 1080) * renderW;
            const panPxY = (videoEdit.panY / 100) * renderH + (fx.translateY / 1080) * renderH;
            ctx.translate(renderW / 2 + panPxX, renderH / 2 + panPxY);
            if (rad !== 0) ctx.rotate(rad);
            ctx.scale(
              videoEdit.zoom * fx.scale * (videoEdit.flipH ? -1 : 1),
              videoEdit.zoom * fx.scale * (videoEdit.flipV ? -1 : 1)
            );

            const drawScale =
              settings.fitMode === 'contain-blur'
                ? Math.min(renderW / vw, renderH / vh)
                : Math.max(renderW / vw, renderH / vh);
            const dw = vw * drawScale;
            const dh = vh * drawScale;
            ctx.drawImage(video, -dw / 2, -dh / 2, dw, dh);
            ctx.restore();

            if (
              effectiveFilter.overlayColor &&
              effectiveFilter.overlayOpacity &&
              filterStrength > 0
            ) {
              ctx.save();
              ctx.globalAlpha = effectiveFilter.overlayOpacity * filterStrength;
              ctx.globalCompositeOperation = (effectiveFilter.overlayBlend ??
                'soft-light') as GlobalCompositeOperation;
              ctx.fillStyle = effectiveFilter.overlayColor;
              ctx.fillRect(0, 0, renderW, renderH);
              ctx.restore();
            }

            if (fx.flashAlpha > 0.01) {
              ctx.save();
              ctx.fillStyle = `rgba(255,255,255,${fx.flashAlpha})`;
              ctx.fillRect(0, 0, renderW, renderH);
              ctx.restore();
            }

            if (totalVignette > 0) {
              const vigGrad = ctx.createRadialGradient(
                renderW / 2,
                renderH / 2,
                Math.min(renderW, renderH) * 0.28,
                renderW / 2,
                renderH / 2,
                Math.max(renderW, renderH) * 0.72
              );
              vigGrad.addColorStop(0, 'rgba(0,0,0,0)');
              vigGrad.addColorStop(
                1,
                `rgba(0,0,0,${Math.min(0.85, (totalVignette / 100) * 0.85)})`
              );
              ctx.fillStyle = vigGrad;
              ctx.fillRect(0, 0, renderW, renderH);
            }

            ctx.restore();

            // Render Overlay Media Clips (Images / Secondary Videos)
            for (const oClip of overlayMediaClips) {
              if (timelineT < oClip.start - 0.02 || timelineT > oClip.end + 0.02) continue;
              const el = overlayElements.get(oClip.id);
              if (!el) continue;
              if (el instanceof HTMLVideoElement) {
                const targetSrcT = Math.max(0, oClip.sourceOffset + (timelineT - oClip.start));
                if (Math.abs(el.currentTime - targetSrcT) > 0.3) {
                  try {
                    el.currentTime = targetSrcT;
                  } catch {
                    // Ignore seek errors
                  }
                }
                if (el.paused && el.readyState >= 2) {
                  void el.play().catch(() => {});
                }
              }
              const ew = el instanceof HTMLVideoElement ? el.videoWidth || 640 : el.naturalWidth || 640;
              const eh = el instanceof HTMLVideoElement ? el.videoHeight || 360 : el.naturalHeight || 360;
              ctx.save();
              ctx.globalAlpha = Math.max(0, Math.min(1, oClip.opacity));
              if (oClip.fitMode === 'cover') {
                const s = Math.max(renderW / ew, renderH / eh);
                const dw = ew * s;
                const dh = eh * s;
                ctx.drawImage(el, (renderW - dw) / 2, (renderH - dh) / 2, dw, dh);
              } else {
                const boxW = renderW * Math.max(0.18, Math.min(1, oClip.widthPct / 100));
                const boxH = boxW * (10 / 16);
                const bx = (oClip.x / 100) * renderW - boxW / 2;
                const by = (oClip.y / 100) * renderH - boxH / 2;
                const r = (oClip.borderRadius ?? 12) * (Math.min(renderW, renderH) / 1080);
                roundRectPath(ctx, bx, by, boxW, boxH, r);
                ctx.clip();
                const s = Math.max(boxW / ew, boxH / eh);
                const dw = ew * s;
                const dh = eh * s;
                ctx.drawImage(el, bx + (boxW - dw) / 2, by + (boxH - dh) / 2, dw, dh);
              }
              ctx.restore();
            }

            // Render custom Text Overlays
            drawTextOverlaysOnCanvas(ctx, renderW, renderH, textOverlays, timelineT);

            // Render Captions
            if (settings.burnSubtitles) {
              drawCaptionOnCanvas(
                ctx,
                renderW,
                renderH,
                segments,
                timelineT,
                style,
                position,
                overrides
              );
            }

            // Render ClipStudio Watermark (when enabled)
            drawWatermarkOnCanvas(ctx, renderW, renderH, watermark);

            const pct = Math.min(68, Math.round(10 + (timelineT / totalTimelineDuration) * 58));
            onProgress({
              phase: 'rendering',
              progressPct: pct,
              message: `Rendering clip ${span.index + 1}/${clipSpans.length} (${timelineT.toFixed(
                1
              )}s / ${totalTimelineDuration.toFixed(1)}s)...`,
            });

            if (srcT >= clip.sourceEnd - 0.03 || video.ended) {
              video.pause();
              cancelAnimationFrame(rafId);
              resolve();
              return;
            }
            rafId = requestAnimationFrame(drawFrame);
          };
          rafId = requestAnimationFrame(drawFrame);
        });
      }

      if (recorder.state !== 'inactive') {
        recorder.stop();
      }

      const webmBlob = await recordingDone;
      if (webmBlob.size < 500) {
        throw new Error('Empty canvas capture, switching to server FFmpeg render.');
      }
      onProgress({
        phase: 'encoding',
        progressPct: 72,
        message: `Uploading rendered stream (${settings.format.toUpperCase()} · ${settings.quality})...`,
      });

      // Upload rendered WebM in 512 KB chunks so default 1 MB Nginx / proxy limits never return HTTP 413
      const initRes = await fetch('/api/upload/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: 'export.webm' }),
      });
      const initData = (await initRes.json().catch(() => ({}))) as { uploadId?: string };
      if (!initRes.ok || !initData.uploadId) {
        throw new Error('Could not initialize export upload.');
      }

      const chunkSize = 512 * 1024;
      const totalChunks = Math.max(1, Math.ceil(webmBlob.size / chunkSize));
      for (let i = 0; i < totalChunks; i++) {
        const start = i * chunkSize;
        const slice = webmBlob.slice(start, Math.min(webmBlob.size, start + chunkSize));
        const chunkBuf = await slice.arrayBuffer();
        let sent = false;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const chunkRes = await fetch(
              `/api/upload/chunk?uploadId=${encodeURIComponent(
                initData.uploadId
              )}&index=${i}&offset=${start}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/octet-stream' },
                body: chunkBuf,
              }
            );
            if (chunkRes.ok) {
              sent = true;
              break;
            }
            if (chunkRes.status !== 502 && chunkRes.status !== 503 && chunkRes.status !== 504) {
              throw new Error(`Export chunk upload failed (${chunkRes.status}).`);
            }
          } catch (err) {
            if (attempt === 2) throw err;
          }
          await new Promise((r) => window.setTimeout(r, 700 * (attempt + 1)));
        }
        if (!sent) {
          throw new Error('Export chunk upload failed.');
        }
      }

      onProgress({
        phase: 'encoding',
        progressPct: 82,
        message: `Encoding ${settings.format.toUpperCase()} (${settings.quality}) with audio...`,
      });

      const pollAndDownloadExportJob = async (
        jobId: string,
        startPct: number
      ): Promise<{ blob: Blob; audioStatus: 'included' | 'missing' }> => {
        const startedAt = Date.now();
        let netErrors = 0;
        let pct = startPct;

        while (true) {
          if (Date.now() - startedAt > 11 * 60 * 1000) {
            throw new Error('Server export timed out.');
          }
          await new Promise((r) => window.setTimeout(r, 1500));

          let stRes: Response;
          try {
            stRes = await fetch(`/api/export/status/${encodeURIComponent(jobId)}`, {
              cache: 'no-store',
            });
            netErrors = 0;
          } catch {
            netErrors += 1;
            if (netErrors >= 8) throw new Error('Connection lost while encoding export.');
            continue;
          }

          if (stRes.status === 502 || stRes.status === 503 || stRes.status === 504) {
            netErrors += 1;
            if (netErrors >= 8) throw new Error(`Server busy (${stRes.status}).`);
            continue;
          }

          const stData = (await stRes.json().catch(() => ({}))) as {
            status?: 'queued' | 'processing' | 'ready' | 'error';
            progressPct?: number;
            message?: string;
            audioStatus?: 'included' | 'missing';
            queueWaiting?: boolean;
            queuePosition?: number;
            queueTotal?: number;
            error?: string;
          };

          if (!stRes.ok || stData.status === 'error') {
            throw new Error(stData.error || 'Server encoding error.');
          }

          if (stData.status === 'ready') {
            onProgress({
              phase: 'encoding',
              progressPct: 98,
              message: 'Downloading rendered video...',
              queue: null,
            });
            const dlRes = await fetch(`/api/export/download/${encodeURIComponent(jobId)}`);
            if (!dlRes.ok) {
              throw new Error('Failed to download exported video.');
            }
            const audioStatus: 'included' | 'missing' =
              dlRes.headers.get('X-Export-Audio-Status') === 'missing' ||
              stData.audioStatus === 'missing'
                ? 'missing'
                : 'included';
            const outBlob = await dlRes.blob();
            return { blob: outBlob, audioStatus };
          }

          const queueInfo: QueueStatusInfo | null = stData.queueWaiting
            ? {
                waiting: true,
                position: Math.max(1, stData.queuePosition ?? 1),
                total: Math.max(1, stData.queueTotal ?? 1),
              }
            : null;
          pct = queueInfo ? pct : Math.min(96, Math.max(pct + 1, stData.progressPct ?? pct));
          onProgress({
            phase: 'encoding',
            progressPct: pct,
            message:
              stData.message ||
              `Encoding ${settings.format.toUpperCase()} (${settings.quality}) with audio...`,
            queue: queueInfo,
          });
        }
      };

      const res = await fetch(
        `/api/export?format=${encodeURIComponent(settings.format)}&quality=${encodeURIComponent(
          settings.quality
        )}&platform=${encodeURIComponent(settings.platform)}&fps=${
          settings.fps
        }&uploadId=${encodeURIComponent(initData.uploadId)}&async=1`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Export-Audio-Plan': audioPlanHeader,
          },
          body: new Uint8Array(0),
        }
      );

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Server encoding error.');
      }

      if (res.status === 202) {
        const jobData = (await res.json().catch(() => ({}))) as {
          jobId?: string;
          queueWaiting?: boolean;
          queuePosition?: number;
          queueTotal?: number;
        };
        if (!jobData.jobId) {
          throw new Error('Server did not return an export job ID.');
        }
        if (jobData.queueWaiting) {
          onProgress({
            phase: 'encoding',
            progressPct: 84,
            message: 'Waiting in queue...',
            queue: {
              waiting: true,
              position: Math.max(1, jobData.queuePosition ?? 1),
              total: Math.max(1, jobData.queueTotal ?? 1),
            },
          });
        }
        const { blob: outBlob, audioStatus } = await pollAndDownloadExportJob(jobData.jobId, 84);
        onProgress({
          phase: 'done',
          progressPct: 100,
          message: 'Your video is ready to download!',
          queue: null,
        });
        return { blob: outBlob, filename, audioStatus };
      }

      const audioStatus: 'included' | 'missing' =
        res.headers.get('X-Export-Audio-Status') === 'missing' ? 'missing' : 'included';
      const outBlob = await res.blob();
      onProgress({ phase: 'done', progressPct: 100, message: 'Your video is ready to download!' });
      return { blob: outBlob, filename, audioStatus };
    } catch {
      // Fall through to reliable server-side FFmpeg export
    } finally {
      if (audioCtx) {
        await audioCtx.close().catch(() => {});
        audioCtx = null;
      }
    }
  } else if (audioCtx) {
    await audioCtx.close().catch(() => {});
  }

  onProgress({
    phase: 'encoding',
    progressPct: 45,
    message: `Server FFmpeg render (${settings.format.toUpperCase()} · ${settings.quality})...`,
  });

  const serverRes = await fetch('/api/export-server?async=1', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      async: true,
      videoId,
      youtubeId,
      clipStartOffset: Math.max(0, clipStartOffset || 0),
      startTime,
      endTime,
      timelineClips: audioPlan.clips,
      masterSpeed: audioPlan.masterSpeed,
      masterVolume: audioPlan.masterVolume,
      platform: settings.platform,
      quality: settings.quality,
      format: settings.format,
      fps: settings.fps,
      burnSubtitles: settings.burnSubtitles,
      segments,
      textColor: overrides.textColorOverride ?? style.textColor,
      highlightColor: overrides.highlightColorOverride ?? style.highlightColor,
      bgColor: overrides.bgColorOverride ?? style.bgColor,
      bgOpacity: overrides.bgOpacityOverride ?? style.bgOpacity,
      positionOffsetY: position.offsetY,
    }),
  });

  if (!serverRes.ok) {
    const errData = (await serverRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || 'Video export failed.');
  }

  if (serverRes.status === 202) {
    const jobData = (await serverRes.json().catch(() => ({}))) as {
      jobId?: string;
      queueWaiting?: boolean;
      queuePosition?: number;
      queueTotal?: number;
    };
    if (!jobData.jobId) {
      throw new Error('Server did not return an export job ID.');
    }
    if (jobData.queueWaiting) {
      onProgress({
        phase: 'encoding',
        progressPct: 55,
        message: 'Waiting in queue...',
        queue: {
          waiting: true,
          position: Math.max(1, jobData.queuePosition ?? 1),
          total: Math.max(1, jobData.queueTotal ?? 1),
        },
      });
    }
    const startedAt = Date.now();
    let netErrors = 0;
    let pct = 55;
    while (true) {
      if (Date.now() - startedAt > 11 * 60 * 1000) {
        throw new Error('Video export timed out on the server.');
      }
      await new Promise((r) => window.setTimeout(r, 1500));
      let stRes: Response;
      try {
        stRes = await fetch(`/api/export/status/${encodeURIComponent(jobData.jobId)}`, {
          cache: 'no-store',
        });
        netErrors = 0;
      } catch {
        netErrors += 1;
        if (netErrors >= 8) throw new Error('Connection lost during server export.');
        continue;
      }
      if (stRes.status === 502 || stRes.status === 503 || stRes.status === 504) {
        netErrors += 1;
        if (netErrors >= 8) throw new Error(`Server temporarily busy (${stRes.status}).`);
        continue;
      }
      const stData = (await stRes.json().catch(() => ({}))) as {
        status?: 'queued' | 'processing' | 'ready' | 'error';
        progressPct?: number;
        message?: string;
        audioStatus?: 'included' | 'missing';
        queueWaiting?: boolean;
        queuePosition?: number;
        queueTotal?: number;
        error?: string;
      };
      if (!stRes.ok || stData.status === 'error') {
        throw new Error(stData.error || 'Video export failed.');
      }
      if (stData.status === 'ready') {
        const dlRes = await fetch(`/api/export/download/${encodeURIComponent(jobData.jobId)}`);
        if (!dlRes.ok) {
          throw new Error('Failed to download exported video.');
        }
        const audioStatus: 'included' | 'missing' =
          dlRes.headers.get('X-Export-Audio-Status') === 'missing' ||
          stData.audioStatus === 'missing'
            ? 'missing'
            : 'included';
        const outBlob = await dlRes.blob();
        onProgress({
          phase: 'done',
          progressPct: 100,
          message: 'Your video is ready to download!',
          queue: null,
        });
        return { blob: outBlob, filename, audioStatus };
      }
      const queueInfo: QueueStatusInfo | null = stData.queueWaiting
        ? {
            waiting: true,
            position: Math.max(1, stData.queuePosition ?? 1),
            total: Math.max(1, stData.queueTotal ?? 1),
          }
        : null;
      pct = queueInfo ? pct : Math.min(96, Math.max(pct + 2, stData.progressPct ?? pct));
      onProgress({
        phase: 'encoding',
        progressPct: pct,
        message: stData.message || `Server FFmpeg render (${settings.format.toUpperCase()} · ${settings.quality})...`,
        queue: queueInfo,
      });
    }
  }

  const audioStatus: 'included' | 'missing' =
    serverRes.headers.get('X-Export-Audio-Status') === 'missing' ? 'missing' : 'included';
  const outBlob = await serverRes.blob();
  onProgress({ phase: 'done', progressPct: 100, message: 'Your video is ready to download!' });
  return { blob: outBlob, filename, audioStatus };
}
