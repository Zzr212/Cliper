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
  TimelineAudioClip,
  VideoBlurRegion,
  VideoEditSettings,
  VideoFilterPreset,
  VideoTimelineClip,
  WatermarkSettings,
} from '../types/studio';
import { interpolateBlurRegionAtTime } from './smartVideoBlur';
import {
  FULL_CROP,
  computeForegroundContainRect,
  drawBlurredBackdropOnCanvas,
  sampleVideoActiveContentCrop,
  type NormalizedCropRect,
} from './blurBackdrop';
import { computeExportDimensions, getActiveCaptionState } from './captionTiming';
import {
  computeClipFadeOpacity,
  computeKenBurnsTransform,
  getLetterboxBarPct,
  resolveEffectiveCaptionPosition,
  resolveEffectiveClipEdit,
} from './clipScopeUtils';
import {
  createAbortError,
  fetchWithTimeout,
  initializeUploadSession,
  isAbortError,
  postJsonWithRetry,
  uploadBlobInParallelChunks,
} from './chunkedUpload';
import {
  encodeExportAudioPlanHeader,
  sanitizeExportAudioTrackList,
  type ExportAudioPlan,
} from './exportAudio';
import {
  closeAudioContextSafely,
  evaluateClipPlaybackTick,
  finalizeMediaRecorderSafely,
  shouldCaptureAudioInMediaRecorder,
} from './exportWatchdog';
import { OUTRO_DURATION_SEC, drawOutroFrameOnCanvas } from './outroRenderer';
import { computeTextMotionFrame, getTextFillVisualSpec } from './textMotionEngine';
import { createOutroAudioBuffer } from './outroSound';
import { computeOverlayPixelRect } from './overlayMediaLayout';
import {
  computeClipEffectStyle,
  computeTransitionState,
  createInitialTimelineClips,
  getClipTimelineSpans,
  getTotalTimelineDuration,
  isOutroClip,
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
    frameStyle === 'pill-capsule' || frameStyle === 'glass-pill-rim'
      ? blockHeight / 2
      : frameStyle === 'editorial-rules' ||
        frameStyle === 'minimal-line' ||
        frameStyle === 'cinema-strip' ||
        frameStyle === 'notched-cyber' ||
        frameStyle === 'torn-ribbon'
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

  // Frame & backdrop rendering (34 styles)
  const effectiveBgOp =
    frameStyle === 'none' || frameStyle === 'word-pills' || frameStyle === 'active-word-underline'
      ? 0
      : Math.max(
          bgOpacity,
          frameStyle === 'frosted-glass' || frameStyle === 'glass-pill-rim' || frameStyle === 'underline-glass'
            ? 0.35
            : frameStyle === 'solid-card' ||
              frameStyle === 'pill-capsule' ||
              frameStyle === 'speech-bubble' ||
              frameStyle === 'parallelogram-skew' ||
              frameStyle === 'notched-cyber' ||
              frameStyle === 'torn-ribbon' ||
              frameStyle === 'ticket-stub' ||
              frameStyle === 'sticker-offset' ||
              frameStyle === 'arch-capsule' ||
              frameStyle === 'offset-glow-tag'
            ? 0.84
            : bgOpacity
        );

  if (frameStyle === 'brutalist-offset' || frameStyle === 'offset-glow-tag') {
    ctx.save();
    ctx.fillStyle = frameStyle === 'offset-glow-tag' ? hexToRgba(highlightColor, 0.55) : highlightColor;
    roundRectPath(
      ctx,
      boxX + 6 * scaleFactor,
      boxY + 6 * scaleFactor,
      blockWidth,
      blockHeight,
      frameStyle === 'offset-glow-tag' ? 14 * scaleFactor : radius
    );
    ctx.fill();
    ctx.restore();
  }

  if (frameStyle === 'parallelogram-skew') {
    ctx.save();
    const skewPx = 14 * scaleFactor;
    ctx.beginPath();
    ctx.moveTo(boxX + skewPx, boxY);
    ctx.lineTo(boxX + blockWidth + skewPx, boxY);
    ctx.lineTo(boxX + blockWidth - skewPx, boxY + blockHeight);
    ctx.lineTo(boxX - skewPx, boxY + blockHeight);
    ctx.closePath();
    ctx.fillStyle = hexToRgba(bgColor, effectiveBgOp);
    ctx.fill();
    ctx.fillStyle = highlightColor;
    ctx.beginPath();
    ctx.moveTo(boxX + skewPx, boxY);
    ctx.lineTo(boxX + skewPx + 7 * scaleFactor, boxY);
    ctx.lineTo(boxX - skewPx + 7 * scaleFactor, boxY + blockHeight);
    ctx.lineTo(boxX - skewPx, boxY + blockHeight);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else if (frameStyle === 'notched-cyber') {
    ctx.save();
    const cut = 14 * scaleFactor;
    ctx.beginPath();
    ctx.moveTo(boxX + cut, boxY);
    ctx.lineTo(boxX + blockWidth, boxY);
    ctx.lineTo(boxX + blockWidth, boxY + blockHeight - cut);
    ctx.lineTo(boxX + blockWidth - cut, boxY + blockHeight);
    ctx.lineTo(boxX, boxY + blockHeight);
    ctx.lineTo(boxX, boxY + cut);
    ctx.closePath();
    ctx.fillStyle = hexToRgba(bgColor, effectiveBgOp);
    ctx.fill();
    ctx.strokeStyle = highlightColor;
    ctx.lineWidth = 2.2 * scaleFactor;
    ctx.stroke();
    ctx.restore();
  } else if (frameStyle === 'torn-ribbon') {
    ctx.save();
    const jag = 9 * scaleFactor;
    ctx.beginPath();
    ctx.moveTo(boxX + jag, boxY);
    ctx.lineTo(boxX + blockWidth - jag, boxY + 2 * scaleFactor);
    ctx.lineTo(boxX + blockWidth, boxY + blockHeight * 0.28);
    ctx.lineTo(boxX + blockWidth - jag * 0.7, boxY + blockHeight * 0.52);
    ctx.lineTo(boxX + blockWidth, boxY + blockHeight * 0.78);
    ctx.lineTo(boxX + blockWidth - jag, boxY + blockHeight);
    ctx.lineTo(boxX + jag, boxY + blockHeight - 2 * scaleFactor);
    ctx.lineTo(boxX, boxY + blockHeight * 0.72);
    ctx.lineTo(boxX + jag * 0.7, boxY + blockHeight * 0.48);
    ctx.lineTo(boxX, boxY + blockHeight * 0.22);
    ctx.closePath();
    ctx.fillStyle = hexToRgba(bgColor, effectiveBgOp);
    ctx.fill();
    ctx.restore();
  } else if (frameStyle === 'spotlight-halo') {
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
    if (frameStyle === 'floating-shadow' || frameStyle === 'accent-glow-card' || frameStyle === 'glass-pill-rim') {
      ctx.shadowColor =
        frameStyle === 'accent-glow-card' || frameStyle === 'glass-pill-rim'
          ? hexToRgba(highlightColor, 0.45 * shadowIntensity)
          : `rgba(0,0,0,${Math.min(0.85, 0.55 * shadowIntensity)})`;
      ctx.shadowBlur = 24 * scaleFactor;
      ctx.shadowOffsetY = 8 * scaleFactor;
    }
    ctx.fillStyle = hexToRgba(bgColor, effectiveBgOp);
    const drawRad =
      frameStyle === 'arch-capsule'
        ? Math.min(blockHeight * 0.48, 28 * scaleFactor)
        : frameStyle === 'speech-bubble'
        ? Math.max(18 * scaleFactor, radius)
        : radius;
    roundRectPath(ctx, boxX, boxY, blockWidth, blockHeight, drawRad);
    ctx.fill();

    if (frameStyle === 'speech-bubble') {
      const tailSize = 14 * scaleFactor;
      const tailX = boxX + blockWidth / 2;
      ctx.beginPath();
      ctx.moveTo(tailX - tailSize, boxY + blockHeight - 1);
      ctx.lineTo(tailX, boxY + blockHeight + tailSize);
      ctx.lineTo(tailX + tailSize, boxY + blockHeight - 1);
      ctx.closePath();
      ctx.fill();
    }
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
  } else if (frameStyle === 'minimal-line' || frameStyle === 'split-badge' || frameStyle === 'underline-glass') {
    ctx.fillStyle = highlightColor;
    ctx.fillRect(boxX, boxY + blockHeight - 4 * scaleFactor, blockWidth, 4 * scaleFactor);
  } else if (frameStyle === 'ticket-stub') {
    ctx.save();
    ctx.strokeStyle = hexToRgba(highlightColor, 0.85);
    ctx.lineWidth = 2 * scaleFactor;
    ctx.setLineDash([8 * scaleFactor, 6 * scaleFactor]);
    roundRectPath(ctx, boxX, boxY, blockWidth, blockHeight, 10 * scaleFactor);
    ctx.stroke();
    ctx.restore();
  } else if (frameStyle === 'sticker-offset') {
    ctx.save();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4 * scaleFactor;
    roundRectPath(ctx, boxX, boxY, blockWidth, blockHeight, Math.max(14 * scaleFactor, radius));
    ctx.stroke();
    ctx.restore();
  } else if (frameStyle === 'glass-pill-rim' || frameStyle === 'offset-glow-tag') {
    ctx.save();
    ctx.strokeStyle = hexToRgba(highlightColor, 0.78);
    ctx.lineWidth = 2.2 * scaleFactor;
    roundRectPath(ctx, boxX, boxY, blockWidth, blockHeight, radius);
    ctx.stroke();
    ctx.restore();
  } else if (frameStyle === 'arch-capsule') {
    ctx.save();
    ctx.strokeStyle = hexToRgba(highlightColor, 0.85);
    ctx.lineWidth = 2.5 * scaleFactor;
    roundRectPath(ctx, boxX, boxY, blockWidth, blockHeight, Math.min(blockHeight * 0.48, 28 * scaleFactor));
    ctx.stroke();
    ctx.restore();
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
    ctx.moveTo(boxX, boxY + leg);
    ctx.lineTo(boxX, boxY);
    ctx.lineTo(boxX + leg, boxY);
    ctx.moveTo(boxX + blockWidth - leg, boxY);
    ctx.lineTo(boxX + blockWidth, boxY);
    ctx.lineTo(boxX + blockWidth, boxY + leg);
    ctx.moveTo(boxX, boxY + blockHeight - leg);
    ctx.lineTo(boxX, boxY + blockHeight);
    ctx.lineTo(boxX + leg, boxY + blockHeight);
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

  // Special Word Conveyor export rendering: current word rises from below while previous fades upward
  if (anim === 'word-conveyor' && words.length > 0) {
    const safeIdx = Math.max(0, Math.min(words.length - 1, activeWordIndex));
    const wordStart = segment.words[safeIdx]?.start ?? segment.start;
    const wordElapsed = Math.max(0, currentTime - wordStart);
    const enterP = Math.min(1, wordElapsed / 0.24);
    const ease = 1 - Math.pow(1 - enterP, 3);
    const centerX = boxX + blockWidth / 2;
    const centerY = boxY + blockHeight / 2;

    ctx.textAlign = 'center';
    // Previous word drifting upward & fading out
    if (safeIdx > 0 && enterP < 0.95) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, (1 - enterP) * 0.78);
      const prevY = centerY - lineHeightPx * (0.25 + enterP * 0.85);
      ctx.fillStyle = textColor;
      ctx.fillText(words[safeIdx - 1], centerX, prevY);
      ctx.restore();
    }

    // Current word rising smoothly from below
    ctx.save();
    ctx.globalAlpha = Math.min(1, enterP * 1.4);
    const curY = centerY + (1 - ease) * lineHeightPx * 0.7;
    if (strokeWidth > 0) {
      ctx.strokeStyle = style.strokeColor ?? '#000000';
      ctx.lineWidth = strokeWidth * scaleFactor * 1.4;
      ctx.lineJoin = 'round';
      ctx.strokeText(words[safeIdx], centerX, curY);
    }
    ctx.fillStyle = highlightColor;
    ctx.fillText(words[safeIdx], centerX, curY);
    ctx.restore();

    // Upcoming word faintly peeking below
    if (safeIdx + 1 < words.length) {
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.font = `${italic}${style.fontWeight} ${Math.round(fontSize * 0.74)}px ${style.fontFamily}`;
      ctx.fillStyle = textColor;
      ctx.fillText(words[safeIdx + 1], centerX, centerY + lineHeightPx * 0.78);
      ctx.restore();
    }

    ctx.restore();
    return;
  }

  let runningWordIdx = 0;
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
      const thisWordIdx = runningWordIdx++;
      const wordW = ctx.measureText(item.text).width;
      const wordStart = segment.words[thisWordIdx]?.start ?? segment.start;
      const wordAge = Math.max(0, currentTime - wordStart);
      const hopPhase = Math.min(1, wordAge / 0.28);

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

      // Speech-tracking companion animations on current spoken word
      if (item.isCurrent) {
        const wordCenterX = cursorX + wordW / 2;
        if (anim === 'cube-hop') {
          const cubeSize = Math.max(10, fontSize * 0.32);
          const bounceY = -Math.sin(hopPhase * Math.PI) * fontSize * 0.34;
          const cubeY = centerY - lineHeightPx * 0.58 + bounceY;
          ctx.save();
          ctx.translate(wordCenterX, cubeY);
          ctx.rotate((1 - hopPhase) * -0.45);
          ctx.shadowColor = highlightColor;
          ctx.shadowBlur = 12 * scaleFactor;
          ctx.fillStyle = highlightColor;
          roundRectPath(ctx, -cubeSize / 2, -cubeSize / 2, cubeSize, cubeSize, cubeSize * 0.24);
          ctx.fill();
          ctx.restore();
        } else if (anim === 'dot-bounce') {
          const dotR = Math.max(5, fontSize * 0.16);
          const bounceY = -Math.abs(Math.sin(hopPhase * Math.PI * 1.25)) * fontSize * 0.36;
          ctx.save();
          ctx.shadowColor = highlightColor;
          ctx.shadowBlur = 14 * scaleFactor;
          ctx.fillStyle = highlightColor;
          ctx.beginPath();
          ctx.arc(wordCenterX, centerY - lineHeightPx * 0.56 + bounceY, dotR, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (anim === 'spark-jump') {
          const r = Math.max(8, fontSize * 0.24);
          const bounceY = -Math.sin(hopPhase * Math.PI) * fontSize * 0.32;
          ctx.save();
          ctx.translate(wordCenterX, centerY - lineHeightPx * 0.62 + bounceY);
          ctx.rotate(hopPhase * Math.PI);
          ctx.shadowColor = highlightColor;
          ctx.shadowBlur = 12 * scaleFactor;
          ctx.fillStyle = highlightColor;
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const rad = k % 2 === 0 ? r : r * 0.36;
            const ang = (k * Math.PI) / 4;
            const px = Math.cos(ang) * rad;
            const py = Math.sin(ang) * rad;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        } else if (anim === 'beam-slide') {
          const beamW = wordW * Math.min(1, 0.2 + hopPhase * 0.85);
          ctx.save();
          ctx.shadowColor = highlightColor;
          ctx.shadowBlur = 12 * scaleFactor;
          ctx.fillStyle = highlightColor;
          roundRectPath(
            ctx,
            cursorX,
            centerY + lineHeightPx * 0.38,
            beamW,
            Math.max(4, fontSize * 0.1),
            4 * scaleFactor
          );
          ctx.fill();
          ctx.restore();
        } else if (anim === 'ring-focus') {
          const padRing = 8 * scaleFactor;
          const ringScale = 1 + (1 - hopPhase) * 0.16;
          ctx.save();
          ctx.translate(wordCenterX, centerY);
          ctx.scale(ringScale, ringScale);
          ctx.strokeStyle = highlightColor;
          ctx.lineWidth = Math.max(2, 2.8 * scaleFactor);
          ctx.shadowColor = highlightColor;
          ctx.shadowBlur = 12 * scaleFactor;
          roundRectPath(
            ctx,
            -wordW / 2 - padRing,
            -lineHeightPx * 0.45,
            wordW + padRing * 2,
            lineHeightPx * 0.9,
            10 * scaleFactor
          );
          ctx.stroke();
          ctx.restore();
        } else if (anim === 'wavy-trail') {
          // Organic curving wavy ribbon snaking near active word with fading tail
          ctx.save();
          const startX = cursorX - wordW * 0.15;
          const totalW = wordW * 1.3;
          const baseY = centerY + lineHeightPx * 0.44;
          const amp = Math.max(5, fontSize * 0.14);
          const phase = currentTime * 6.5 + thisWordIdx * 1.7;
          const steps = 18;
          for (let sIdx = 1; sIdx <= steps; sIdx++) {
            const u0 = (sIdx - 1) / steps;
            const u1 = sIdx / steps;
            const x0 = startX + u0 * totalW;
            const x1 = startX + u1 * totalW;
            const y0 = baseY + Math.sin(u0 * Math.PI * 2.4 + phase) * amp;
            const y1 = baseY + Math.sin(u1 * Math.PI * 2.4 + phase) * amp;
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.strokeStyle = hexToRgba(highlightColor, Math.pow(u1, 1.7));
            ctx.lineWidth = Math.max(2.5, fontSize * 0.075) * (0.4 + 0.6 * u1);
            ctx.lineCap = 'round';
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      ctx.save();
      if (style.shadowCanvasColor && shadowIntensity > 0.05) {
        ctx.shadowColor = style.shadowCanvasColor;
        ctx.shadowBlur = (style.shadowCanvasBlur ?? 10) * shadowIntensity * scaleFactor;
        ctx.shadowOffsetY = 2 * scaleFactor;
      }

      if (anim === 'hollow-glass') {
        // Transparent blurred frosted interior + crisp drawn edge outline
        ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
        ctx.fillText(item.text, cursorX, centerY);
        ctx.strokeStyle = item.isHighlight ? highlightColor : textColor;
        ctx.lineWidth = Math.max(2, fontSize * 0.055);
        ctx.lineJoin = 'round';
        ctx.shadowColor = hexToRgba(item.isHighlight ? highlightColor : textColor, 0.5);
        ctx.shadowBlur = 10 * scaleFactor;
        ctx.strokeText(item.text, cursorX, centerY);
        ctx.restore();
        cursorX += wordW + spaceWidth;
        return;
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
    const elapsed = Math.max(0, timelineTime - item.start);
    const motion = computeTextMotionFrame(item, elapsed, scaleFactor);
    if (!motion.displayText) continue;

    const fillSpec = getTextFillVisualSpec(item);
    const { fillStyle, palette, effectiveStrokeWidth, effectiveStrokeColor } = fillSpec;
    const isHollow = fillStyle === 'hollow-outline' || fillStyle === 'neon-hollow';
    const isFrosted = fillStyle === 'frosted-glass';
    const isGradientFill = fillStyle === 'multi-gradient' || fillStyle === 'chrome-metal';
    const isMultiLetter = fillStyle === 'multi-letter';
    const isExtrude3d = fillStyle === 'extrude-3d';

    const fontSize = Math.round(item.fontSize * scaleFactor);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, item.opacity * motion.alpha));
    const cx = (item.x / 100) * width + motion.dxPx;
    const cy = (item.y / 100) * height + motion.dyPx;
    ctx.translate(cx, cy);
    if (item.rotation !== 0) ctx.rotate((item.rotation * Math.PI) / 180);
    if (motion.skewXDeg !== 0) {
      ctx.transform(1, 0, Math.tan((motion.skewXDeg * Math.PI) / 180), 1, 0, 0);
    }
    ctx.scale(item.scale * motion.scaleX, item.scale * motion.scaleY);

    ctx.font = `${item.fontWeight} ${fontSize}px ${item.fontFamily}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = item.align;

    const lines = motion.displayText.split('\n');
    const lineH = fontSize * 1.18;
    const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width), fontSize);
    const padX = item.bgOpacity > 0.01 || isFrosted ? 18 * scaleFactor : 6 * scaleFactor;
    const padY = item.bgOpacity > 0.01 || isFrosted ? 10 * scaleFactor : 4 * scaleFactor;
    const boxW = maxW + padX * 2;
    const boxH = lines.length * lineH + padY * 2;
    const boxRadius = (item.borderRadius ?? 12) * scaleFactor;
    const shadowStrength = item.shadowIntensity ?? 1;

    // Split-reveal clipping window
    if (item.animation === 'split-reveal' && motion.clipRevealPct < 100) {
      const revealW = (boxW + 60 * scaleFactor) * (motion.clipRevealPct / 100);
      ctx.beginPath();
      ctx.rect(-revealW / 2, -boxH / 2 - 40 * scaleFactor, revealW, boxH + 80 * scaleFactor);
      ctx.clip();
    }

    if (motion.blurPx > 0.25 && 'filter' in ctx) {
      ctx.filter = `blur(${motion.blurPx.toFixed(1)}px)`;
    }

    if (item.bgOpacity > 0.01) {
      ctx.fillStyle = hexToRgba(item.bgColor, item.bgOpacity);
      roundRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, boxRadius);
      ctx.fill();
    } else if (isFrosted) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
      roundRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, boxRadius);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.lineWidth = Math.max(1, 1.4 * scaleFactor);
      ctx.stroke();
    }

    const textX = item.align === 'left' ? -maxW / 2 : item.align === 'right' ? maxW / 2 : 0;

    // Build shared gradient brush when using gradient or chrome fill
    const buildGradientBrush = (lineW: number, ly: number) => {
      if (fillStyle === 'chrome-metal') {
        const g = ctx.createLinearGradient(0, ly - fontSize * 0.55, 0, ly + fontSize * 0.55);
        g.addColorStop(0, '#FFFFFF');
        g.addColorStop(0.28, '#CBD5E1');
        g.addColorStop(0.52, '#475569');
        g.addColorStop(0.76, '#F8FAFC');
        g.addColorStop(1, '#94A3B8');
        return g;
      }
      const g = ctx.createLinearGradient(-lineW / 2, ly, lineW / 2, ly);
      const stops = palette.length >= 2 ? palette : ['#38BDF8', '#F472B6'];
      stops.forEach((col, i) => g.addColorStop(i / Math.max(1, stops.length - 1), col));
      return g;
    };

    const needsPerCharDraw = motion.usesPerLetterMotion || isMultiLetter;
    let globalLetterIdx = 0;
    let colorIdx = 0;

    lines.forEach((line, idx) => {
      const ly = -((lines.length - 1) * lineH) / 2 + idx * lineH;
      const lineW = ctx.measureText(line).width;

      if (needsPerCharDraw) {
        const startX =
          item.align === 'left' ? -maxW / 2 : item.align === 'right' ? maxW / 2 - lineW : -lineW / 2;
        let cursorX = startX;
        const lineChars = Array.from(line);
        for (const ch of lineChars) {
          const chW = ctx.measureText(ch).width;
          const letterMotion = motion.usesPerLetterMotion
            ? motion.letters[globalLetterIdx]
            : undefined;
          globalLetterIdx++;

          ctx.save();
          ctx.translate(cursorX + chW / 2, ly + (letterMotion?.dyPx ?? 0));
          if (letterMotion?.rotateDeg) {
            ctx.rotate((letterMotion.rotateDeg * Math.PI) / 180);
          }
          if (letterMotion && letterMotion.scale !== 1) {
            ctx.scale(letterMotion.scale, letterMotion.scale);
          }
          if (letterMotion) {
            ctx.globalAlpha *= letterMotion.alpha;
          }
          ctx.textAlign = 'center';

          const chColor = isMultiLetter
            ? ch === ' '
              ? item.color
              : palette[colorIdx++ % palette.length]
            : item.animation === 'karaoke-sweep' && letterMotion?.highlighted
            ? '#FFE600'
            : item.color;

          if (shadowStrength > 0.05 && !isHollow) {
            ctx.shadowColor = `rgba(0,0,0,${Math.min(0.85, 0.72 * shadowStrength)})`;
            ctx.shadowBlur = 12 * shadowStrength * scaleFactor;
            ctx.shadowOffsetY = 2.5 * shadowStrength * scaleFactor;
          }
          if (effectiveStrokeWidth > 0) {
            ctx.strokeStyle = effectiveStrokeColor;
            ctx.lineWidth = effectiveStrokeWidth * scaleFactor * 1.4;
            ctx.lineJoin = 'round';
            ctx.strokeText(ch, 0, 0);
          }
          if (!isHollow) {
            ctx.fillStyle = isFrosted ? hexToRgba(chColor, 0.28) : chColor;
            ctx.fillText(ch, 0, 0);
          }
          ctx.restore();
          cursorX += chW;
        }
        // Account for newline character index if present
        globalLetterIdx++;
        return;
      }

      // Frosted blurred inner letter underlay
      if (isFrosted) {
        ctx.save();
        if ('filter' in ctx) ctx.filter = `blur(${Math.max(2.5, 5.5 * scaleFactor).toFixed(1)}px)`;
        ctx.fillStyle = hexToRgba(item.color || '#FFFFFF', 0.62);
        ctx.fillText(line, textX, ly);
        ctx.restore();
      }

      // 3D Extrude depth stack
      if (isExtrude3d) {
        const depthSteps = Math.max(4, Math.min(8, Math.round(7 * scaleFactor)));
        const extColor = item.strokeColor && item.strokeColor !== '#000000' ? item.strokeColor : '#0F172A';
        ctx.save();
        ctx.fillStyle = extColor;
        for (let d = depthSteps; d >= 1; d--) {
          ctx.fillText(line, textX + d, ly + d);
        }
        ctx.restore();
      }

      // Glow / Neon / Drop Shadow
      if (fillStyle === 'neon-hollow' || motion.glowStrength > 0.05) {
        ctx.shadowColor = fillStyle === 'neon-hollow' ? effectiveStrokeColor : item.color;
        ctx.shadowBlur =
          (fillStyle === 'neon-hollow' ? 20 : 18 * motion.glowStrength + 4) * scaleFactor;
        ctx.shadowOffsetY = 0;
      } else if (shadowStrength > 0.05) {
        ctx.shadowColor = `rgba(0,0,0,${Math.min(0.85, 0.72 * shadowStrength)})`;
        ctx.shadowBlur = 12 * shadowStrength * scaleFactor;
        ctx.shadowOffsetY = 2.5 * shadowStrength * scaleFactor;
      }

      if (effectiveStrokeWidth > 0) {
        ctx.strokeStyle = effectiveStrokeColor;
        ctx.lineWidth = effectiveStrokeWidth * scaleFactor * 1.4;
        ctx.lineJoin = 'round';
        ctx.strokeText(line, textX, ly);
      }

      if (!isHollow) {
        ctx.fillStyle = isGradientFill
          ? buildGradientBrush(Math.max(fontSize, lineW), ly)
          : isFrosted
          ? hexToRgba(item.color || '#FFFFFF', 0.24)
          : item.color;
        ctx.fillText(line, textX, ly);
      }

      // Blinking cursor on last line for Typewriter
      if (item.animation === 'typewriter' && motion.showCursor && idx === lines.length - 1) {
        const cursorW = Math.max(2, Math.round(fontSize * 0.08));
        const cursorH = fontSize * 0.88;
        const endX =
          item.align === 'left'
            ? textX + lineW
            : item.align === 'right'
            ? textX
            : textX + lineW / 2;
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.fillStyle = isHollow || isGradientFill ? effectiveStrokeColor : item.color;
        ctx.fillRect(endX + cursorW * 0.6, ly - cursorH / 2, cursorW, cursorH);
        ctx.restore();
      }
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
  videoTitle?: string;
  youtubeId?: string;
  clipStartOffset?: number;
  hasSourceAudio?: boolean;
  startTime: number;
  endTime: number;
  timelineClips?: VideoTimelineClip[];
  overlayMediaClips?: OverlayMediaClip[];
  audioClips?: TimelineAudioClip[];
  blurRegions?: VideoBlurRegion[];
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
  authToken?: string | null;
  onProgress: (info: ExportProgressInfo) => void;
  signal?: AbortSignal;
  onServerJobUpdate?: (info: { uploadId?: string; jobId?: string }) => void;
}): Promise<{ blob: Blob; filename: string; audioStatus: 'included' | 'missing' }> {
  const {
    streamUrl,
    videoId,
    videoTitle,
    youtubeId,
    clipStartOffset = 0,
    hasSourceAudio = true,
    startTime,
    endTime,
    timelineClips,
    overlayMediaClips = [],
    audioClips = [],
    blurRegions = [],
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
    authToken,
    onProgress,
    signal,
    onServerJobUpdate,
  } = params;

  const throwIfAborted = () => {
    if (signal?.aborted) throw createAbortError('Export canceled.');
  };

  const sleepAbortable = (ms: number): Promise<void> => {
    if (signal?.aborted) return Promise.reject(createAbortError('Export canceled.'));
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        window.clearTimeout(timer);
        reject(createAbortError('Export canceled.'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  };

  throwIfAborted();

  const clips =
    timelineClips && timelineClips.length > 0
      ? timelineClips
      : createInitialTimelineClips(startTime, endTime);
  const clipSpans = getClipTimelineSpans(clips);
  const totalTimelineDuration = Math.max(0.5, getTotalTimelineDuration(clips));

  const audioVideoClips = clips.filter((c) => !isOutroClip(c));
  const outroSoundSec = clips
    .filter((c) => isOutroClip(c))
    .reduce((sum, c) => sum + Math.max(0.5, c.sourceEnd - c.sourceStart), 0);

  const sanitizedAudioTracks = sanitizeExportAudioTrackList(audioClips);

  const audioPlan: ExportAudioPlan = {
    videoId,
    youtubeId,
    clipStartOffset: Math.max(0, clipStartOffset || 0),
    masterSpeed: 1,
    masterVolume: 100,
    tailSilenceSec: outroSoundSec,
    outroSoundDurationSec: outroSoundSec,
    clips: audioVideoClips.map((c) => {
      const eff = resolveEffectiveClipEdit(videoEdit, c);
      return {
        sourceStart: c.sourceStart,
        sourceEnd: c.sourceEnd,
        speed: Math.max(0.25, Math.min(4, (c.speed || 1) * (eff.speed || 1))),
        volume: Math.round(
          Math.max(0, Math.min(200, ((c.volume ?? 100) * (eff.volume ?? 100)) / 100))
        ),
        muted: Boolean(c.muted),
      };
    }),
    ...(sanitizedAudioTracks.length > 0 ? { audioTracks: sanitizedAudioTracks } : {}),
  };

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

  const captureAudioInRecorder = shouldCaptureAudioInMediaRecorder({
    videoId,
    youtubeId,
    hasSourceAudio,
    outroSoundSec,
  });

  // CRITICAL: Only create & unlock AudioContext when client-side MediaRecorder actually needs
  // to capture browser audio (local-only blob without server media). When the server holds
  // videoId/youtubeId, FFmpeg muxes lossless source + End Scene + Music/SFX audio directly,
  // avoiding mobile Safari/Chrome MediaRecorder + AudioContext hangs at 70%.
  let audioCtx: AudioContext | null = null;
  if (canCapture && captureAudioInRecorder && typeof AudioContext !== 'undefined') {
    try {
      audioCtx = new AudioContext();
      void audioCtx.resume().catch(() => {});
    } catch {
      audioCtx = null;
    }
  }

  if (canCapture) {
    let videoEl: HTMLVideoElement | null = null;
    let canvasEl: HTMLCanvasElement | null = null;
    let blurScratchCanvasEl: HTMLCanvasElement | null = null;
    let blurProbeCanvasEl: HTMLCanvasElement | null = null;
    let canvasStreamRef: MediaStream | null = null;
    const overlayElements = new Map<string, HTMLImageElement | HTMLVideoElement>();
    const releaseRenderResources = () => {
      if (canvasStreamRef) {
        for (const track of canvasStreamRef.getTracks()) {
          try {
            track.stop();
          } catch {
            // Ignore
          }
        }
        canvasStreamRef = null;
      }
      if (videoEl) {
        try {
          videoEl.pause();
          videoEl.onloadeddata = null;
          videoEl.onerror = null;
          videoEl.onseeked = null;
          videoEl.removeAttribute('src');
          videoEl.load();
        } catch {
          // Ignore
        }
        videoEl = null;
      }
      for (const el of overlayElements.values()) {
        if (el instanceof HTMLVideoElement) {
          try {
            el.pause();
            el.removeAttribute('src');
            el.load();
          } catch {
            // Ignore
          }
        }
      }
      overlayElements.clear();
      if (blurScratchCanvasEl) {
        blurScratchCanvasEl.width = 0;
        blurScratchCanvasEl.height = 0;
        blurScratchCanvasEl = null;
      }
      if (blurProbeCanvasEl) {
        blurProbeCanvasEl.width = 0;
        blurProbeCanvasEl.height = 0;
        blurProbeCanvasEl = null;
      }
      if (canvasEl) {
        canvasEl.width = 0;
        canvasEl.height = 0;
        canvasEl = null;
      }
    };

    try {
      onProgress({ phase: 'preparing', progressPct: 6, message: 'Preparing video frames...' });

      const video = document.createElement('video');
      videoEl = video;
      video.crossOrigin = 'anonymous';
      video.src = streamUrl;
      video.muted = !captureAudioInRecorder;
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
      canvasEl = canvas;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');

      // Preload overlay media elements (images / videos) for smooth frame compositing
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

      // Pre-warm the hardware video decoder BEFORE starting MediaRecorder so frame 0 renders immediately
      try {
        video.volume = 0;
        const firstVideoClip = clipSpans.find((sp) => !isOutroClip(sp.clip));
        if (firstVideoClip) {
          video.currentTime = firstVideoClip.clip.sourceStart;
          await new Promise<void>((res) => {
            video.onseeked = () => res();
            setTimeout(res, 350);
          });
        }
        await video.play().catch(() => {});
        await sleepAbortable(65);
        video.pause();
      } catch {
        // Non-fatal pre-warm fallback
      }

      const canvasStream = canvas.captureStream(settings.fps);
      canvasStreamRef = canvasStream;

      let gainNode: GainNode | null = null;
      let audioDest: MediaStreamAudioDestinationNode | null = null;
      let prebakedOutroBuf: AudioBuffer | null = null;
      if (captureAudioInRecorder) {
        try {
          if (!audioCtx && typeof AudioContext !== 'undefined') {
            audioCtx = new AudioContext();
          }
          if (audioCtx) {
            if (audioCtx.state === 'suspended') {
              await audioCtx.resume().catch(() => {});
            }
            audioDest = audioCtx.createMediaStreamDestination();
            if (hasSourceAudio !== false) {
              const srcNode = audioCtx.createMediaElementSource(video);
              gainNode = audioCtx.createGain();
              gainNode.gain.value = 0;
              srcNode.connect(gainNode);
              gainNode.connect(audioDest);
            }
            if (outroSoundSec > 0) {
              // Pre-synthesize End Scene audio BEFORE MediaRecorder starts so the transition has 0ms freeze
              prebakedOutroBuf = createOutroAudioBuffer(audioCtx);
            }
            for (const track of audioDest.stream.getAudioTracks()) {
              canvasStream.addTrack(track);
            }
          }
        } catch {
          // Proceed cleanly — server /api/export will mux authoritative audio from mediaPath + outro WAV
        }
      }

      // Prefer avc3 H.264 MP4 (in-band SPS/PPS prevents Chromium's mid-recording avc1 crash at ~70%)
      // while keeping zero-CPU server stream-copy (-c:v copy) and Safari native MP4 compatibility!
      const exportMimeCandidates =
        settings.format === 'webm'
          ? ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp8', 'video/webm']
          : captureAudioInRecorder
          ? [
              'video/mp4;codecs=avc3.42E01E,mp4a.40.2',
              'video/mp4;codecs=avc3.4d401f,mp4a.40.2',
              'video/mp4',
              'video/webm;codecs=vp8,opus',
              'video/webm',
            ]
          : [
              'video/mp4;codecs=avc3.42E01E',
              'video/mp4;codecs=avc3.4d401f',
              'video/mp4',
              'video/webm;codecs=vp8',
              'video/webm',
            ];
      const mimeCandidate =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? exportMimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
          : '';

      if (!mimeCandidate) throw new Error('Browser video recording is not supported.');

      const isHardwareMp4 = mimeCandidate.startsWith('video/mp4');
      const targetVideoBps =
        settings.quality === '480p'
          ? 1_600_000
          : settings.quality === '720p'
          ? 2_600_000
          : 4_000_000;

      const recorder = new MediaRecorder(canvasStream, {
        mimeType: mimeCandidate,
        videoBitsPerSecond: targetVideoBps,
      });

      const chunks: Blob[] = [];
      let recorderFailed = false;
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onerror = () => {
        recorderFailed = true;
      };

      let recorderStarted = false;
      const blurScratchCanvas = document.createElement('canvas');
      const blurProbeCanvas = document.createElement('canvas');
      blurScratchCanvasEl = blurScratchCanvas;
      blurProbeCanvasEl = blurProbeCanvas;
      let detectedBlurCrop: NormalizedCropRect = FULL_CROP;
      let lastCropProbeTs = 0;
      let videoAudioClipCounter = 0;

      for (let spanIdx = 0; spanIdx < clipSpans.length; spanIdx += 1) {
        if (signal?.aborted) {
          video.pause();
          if (recorder.state !== 'inactive') {
            try {
              recorder.stop();
            } catch {
              // Ignore
            }
          }
          throw createAbortError('Export canceled.');
        }
        const span = clipSpans[spanIdx];
        const clip = span.clip;

        // First-class End Scene outro clip on the timeline (deletable by user in editor!)
        if (isOutroClip(clip)) {
          video.pause();
          if (gainNode) gainNode.gain.value = 0;
          video.volume = 0;

          // Paint frame 0 cleanly BEFORE resuming/starting recorder so no stale video frame leaks into outro
          drawOutroFrameOnCanvas(ctx, renderW, renderH, 0);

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
          const outroDur = Math.max(0.5, span.duration || OUTRO_DURATION_SEC);
          let outroSrcNode: AudioBufferSourceNode | null = null;
          if (audioCtx && audioDest) {
            try {
              if (audioCtx.state === 'suspended') {
                await audioCtx.resume().catch(() => {});
              }
              const outroBuf = prebakedOutroBuf ?? createOutroAudioBuffer(audioCtx);
              outroSrcNode = audioCtx.createBufferSource();
              outroSrcNode.buffer = outroBuf;
              const outroGain = audioCtx.createGain();
              outroGain.gain.value = Math.max(0, Math.min(1, (videoEdit.volume ?? 100) / 100));
              outroSrcNode.connect(outroGain);
              outroGain.connect(audioDest);
              outroSrcNode.start(audioCtx.currentTime, 0, outroDur);
            } catch {
              outroSrcNode = null;
            }
          }
          await new Promise<void>((resolve, reject) => {
            const outroStartedAt = performance.now();
            let outroRaf = 0;
            let fallbackTimer = 0;
            let settled = false;
            let lastPaintedMs = 0;

            const stopOutroLoop = () => {
              cancelAnimationFrame(outroRaf);
              if (fallbackTimer) {
                window.clearInterval(fallbackTimer);
                fallbackTimer = 0;
              }
              try {
                outroSrcNode?.stop();
              } catch {
                // Ignore already stopped
              }
            };
            const onAbortOutro = () => {
              if (settled) return;
              settled = true;
              stopOutroLoop();
              reject(createAbortError('Export canceled.'));
            };
            signal?.addEventListener('abort', onAbortOutro, { once: true });

            const stepOutroFrame = () => {
              if (settled) return;
              if (signal?.aborted) {
                onAbortOutro();
                return;
              }
              const nowMs = performance.now();
              const localSec = Math.max(0, (nowMs - outroStartedAt) / 1000);
              const clampedSec = Math.min(outroDur, localSec);
              drawOutroFrameOnCanvas(ctx, renderW, renderH, clampedSec);
              lastPaintedMs = nowMs;

              const timelineT = Math.min(totalTimelineDuration, span.timelineStart + clampedSec);
              const pct = Math.min(71, Math.round(10 + (timelineT / totalTimelineDuration) * 60));
              onProgress({
                phase: 'rendering',
                progressPct: pct,
                message: `Rendering End Scene (${clampedSec.toFixed(1)}s / ${outroDur.toFixed(1)}s)...`,
              });

              if (localSec >= outroDur) {
                settled = true;
                signal?.removeEventListener('abort', onAbortOutro);
                stopOutroLoop();
                resolve();
                return;
              }
            };

            const renderOutroRaf = () => {
              stepOutroFrame();
              if (!settled) {
                outroRaf = requestAnimationFrame(renderOutroRaf);
              }
            };

            // Safety interval guarantees End Scene keeps painting & completes even if rAF slows on mobile
            const frameIntervalMs = Math.max(16, Math.round(1000 / Math.min(30, settings.fps || 30)));
            fallbackTimer = window.setInterval(() => {
              if (settled) return;
              if (performance.now() - lastPaintedMs >= frameIntervalMs * 1.2) {
                stepOutroFrame();
              }
            }, frameIntervalMs);

            outroRaf = requestAnimationFrame(renderOutroRaf);
          });
          continue;
        }

        const currentAudioClipIdx = videoAudioClipCounter;
        videoAudioClipCounter += 1;

        const effectiveEdit = resolveEffectiveClipEdit(videoEdit, clip);
        const effectiveCaptionPos = resolveEffectiveCaptionPosition(position, clip);
        const effectiveFilter =
          clip.filterId !== null ? getVideoFilterById(clip.filterId) : videoFilter;
        const effectiveIntensity = clip.filterId !== null ? clip.filterIntensity : filterIntensity;
        const baseCssFilter = buildCombinedVideoCssFilter(
          effectiveEdit,
          effectiveFilter,
          effectiveIntensity
        );
        const filterStrength =
          effectiveFilter.id === 'none'
            ? 0
            : Math.max(0, Math.min(1, effectiveIntensity / 100));

        const speed = Math.max(0.25, Math.min(4, (clip.speed || 1) * (effectiveEdit.speed || 1)));
        video.playbackRate = speed;
        const clipGain = clip.muted
          ? 0
          : Math.max(
              0,
              Math.min(1, ((clip.volume ?? 100) / 100) * ((effectiveEdit.volume ?? 100) / 100))
            );

        // Mute during seek + decoder wakeup, then restore right as recorder begins on a live frame
        if (gainNode) gainNode.gain.value = 0;
        video.volume = 0;

        const letterboxBarPct = getLetterboxBarPct(effectiveEdit.letterbox);

        const paintSpanFrame = (srcT: number): number => {
          const clipLocalTime = Math.max(0, (srcT - clip.sourceStart) / speed);
          const timelineT = Math.min(totalTimelineDuration, span.timelineStart + clipLocalTime);
          const clipProgress01 = Math.max(
            0,
            Math.min(1, clipLocalTime / Math.max(0.01, span.duration))
          );

          const fx = computeClipEffectStyle(clip.effect, clipLocalTime, span.duration);
          const trans = computeTransitionState(clip.transition, clipLocalTime, span.duration);
          const kenBurns = computeKenBurnsTransform(effectiveEdit.kenBurns, clipProgress01);
          const clipFadeOpacity = computeClipFadeOpacity(
            clipLocalTime,
            span.duration,
            effectiveEdit.fadeInSec,
            effectiveEdit.fadeOutSec
          );
          const totalBlurPx = fx.blurPx + trans.transitionBlurPx;
          const totalHueDeg = fx.hueShiftDeg + trans.transitionHueDeg;

          const filterParts: string[] = [];
          if (baseCssFilter !== 'none') filterParts.push(baseCssFilter);
          if (totalBlurPx > 0.1) filterParts.push(`blur(${totalBlurPx.toFixed(1)}px)`);
          if (Math.abs(fx.brightnessMult - 1) > 0.01) {
            filterParts.push(`brightness(${fx.brightnessMult.toFixed(2)})`);
          }
          if (Math.abs(fx.contrastMult - 1) > 0.01) {
            filterParts.push(`contrast(${fx.contrastMult.toFixed(2)})`);
          }
          if (Math.abs(fx.saturateMult - 1) > 0.01) {
            filterParts.push(`saturate(${fx.saturateMult.toFixed(2)})`);
          }
          if (Math.abs(totalHueDeg) > 0.5) {
            filterParts.push(`hue-rotate(${Math.round(totalHueDeg)}deg)`);
          }
          const combinedFilter = filterParts.length > 0 ? filterParts.join(' ') : 'none';
          const totalVignette = Math.min(
            100,
            effectiveEdit.vignette +
              Math.round((effectiveFilter.vignette ?? 0) * filterStrength) +
              fx.vignetteBoost
          );

          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, renderW, renderH);

          const vw = video.videoWidth || 1280;
          const vh = video.videoHeight || 720;

          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, trans.transitionOpacity * clipFadeOpacity));
          const cropX = (effectiveEdit.cropLeft / 100) * renderW;
          const cropY = (effectiveEdit.cropTop / 100) * renderH;
          const cropW = Math.max(
            2,
            renderW - ((effectiveEdit.cropLeft + effectiveEdit.cropRight) / 100) * renderW
          );
          const cropH = Math.max(
            2,
            renderH - ((effectiveEdit.cropTop + effectiveEdit.cropBottom) / 100) * renderH
          );
          ctx.beginPath();
          if (trans.transitionClipRadiusPct < 99.5) {
            const maxRad = Math.hypot(renderW, renderH) * 0.55;
            ctx.arc(
              renderW / 2,
              renderH / 2,
              Math.max(8, (trans.transitionClipRadiusPct / 100) * maxRad),
              0,
              Math.PI * 2
            );
          } else if ((effectiveEdit.cornerRadius ?? 0) > 0) {
            const radiusPx =
              ((effectiveEdit.cornerRadius ?? 0) / 100) * Math.min(cropW, cropH) * 0.45;
            roundRectPath(ctx, cropX, cropY, cropW, cropH, radiusPx);
          } else {
            ctx.rect(cropX, cropY, cropW, cropH);
          }
          ctx.clip();

          if (settings.fitMode === 'contain-blur') {
            const nowMs = performance.now();
            if (lastCropProbeTs === 0 || nowMs - lastCropProbeTs > 1500) {
              lastCropProbeTs = nowMs;
              detectedBlurCrop = sampleVideoActiveContentCrop(video, blurProbeCanvas);
            }
            drawBlurredBackdropOnCanvas({
              ctx,
              source: video,
              srcW: vw,
              srcH: vh,
              dstW: renderW,
              dstH: renderH,
              crop: detectedBlurCrop,
              extraFilter: combinedFilter,
              blurPx: effectiveEdit.blurBgStrength ?? 18,
              scratchCanvas: blurScratchCanvas,
            });
          }

          const drawTransformedVideo = (extraBlurPx = 0) => {
            ctx.save();
            ctx.filter =
              extraBlurPx > 0
                ? `${combinedFilter === 'none' ? '' : combinedFilter} blur(${extraBlurPx}px)`.trim()
                : combinedFilter;
            const totalRot =
              effectiveEdit.rotation +
              effectiveEdit.straighten +
              fx.rotationDeg +
              trans.transitionRotateDeg;
            const rad = (totalRot * Math.PI) / 180;
            const totalTx = fx.translateX + trans.transitionTranslateX;
            const totalTy = fx.translateY + trans.transitionTranslateY;
            const panPxX =
              ((effectiveEdit.panX + kenBurns.panXPctDelta) / 100) * renderW +
              (totalTx / 1080) * renderW;
            const panPxY =
              ((effectiveEdit.panY + kenBurns.panYPctDelta) / 100) * renderH +
              (totalTy / 1080) * renderH;
            ctx.translate(renderW / 2 + panPxX, renderH / 2 + panPxY);
            if (rad !== 0) ctx.rotate(rad);
            const totalScale =
              effectiveEdit.zoom * kenBurns.scaleMult * fx.scale * trans.transitionScale;
            ctx.scale(
              totalScale * (effectiveEdit.flipH ? -1 : 1),
              totalScale * (effectiveEdit.flipV ? -1 : 1)
            );

            if (settings.fitMode === 'contain-blur') {
              const fg = computeForegroundContainRect(vw, vh, renderW, renderH, detectedBlurCrop);
              ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
              ctx.shadowBlur = 28 * (Math.min(renderW, renderH) / 1080);
              ctx.drawImage(
                video,
                fg.sx,
                fg.sy,
                fg.sw,
                fg.sh,
                -fg.dw / 2,
                -fg.dh / 2,
                fg.dw,
                fg.dh
              );
            } else {
              const drawScale = Math.max(renderW / vw, renderH / vh);
              const dw = vw * drawScale;
              const dh = vh * drawScale;
              ctx.drawImage(video, -dw / 2, -dh / 2, dw, dh);
            }
            ctx.restore();
          };

          drawTransformedVideo(0);

          // Render Active Smart Video Blur Regions (Mode 1 Hold-to-Detect, Mode 2 Lasso, Mode 3 Frame Zone)
          if (blurRegions.length > 0) {
            const blurScale = Math.min(renderW, renderH) / 400;
            for (const reg of blurRegions) {
              const interp = interpolateBlurRegionAtTime(reg, timelineT);
              if (!interp) continue;
              ctx.save();
              ctx.beginPath();
              const hasPoly =
                reg.mode === 'lasso' &&
                Array.isArray(reg.polygonPoints) &&
                reg.polygonPoints.length >= 3;
              if (hasPoly) {
                reg.polygonPoints!.forEach((pt, idx) => {
                  const px = ((pt.x + interp.deltaX) / 100) * renderW;
                  const py = ((pt.y + interp.deltaY) / 100) * renderH;
                  if (idx === 0) ctx.moveTo(px, py);
                  else ctx.lineTo(px, py);
                });
                ctx.closePath();
              } else {
                const bx = (interp.x / 100) * renderW;
                const by = (interp.y / 100) * renderH;
                const bw = (interp.widthPct / 100) * renderW;
                const bh = (interp.heightPct / 100) * renderH;
                if (reg.shape === 'rect') {
                  roundRectPath(ctx, bx - bw / 2, by - bh / 2, bw, bh, 12 * blurScale);
                } else {
                  ctx.ellipse(bx, by, Math.max(4, bw / 2), Math.max(4, bh / 2), 0, 0, Math.PI * 2);
                }
              }
              ctx.clip();
              drawTransformedVideo(Math.max(8, Math.round(reg.intensity * blurScale)));
              if (reg.style === 'frosted') {
                ctx.fillStyle = 'rgba(255,255,255,0.12)';
                ctx.fillRect(0, 0, renderW, renderH);
              }
              ctx.restore();
            }
          }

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

          if (fx.lightLeakAlpha > 0.01) {
            ctx.save();
            const leakGrad = ctx.createLinearGradient(0, 0, renderW * 0.75, renderH * 0.75);
            leakGrad.addColorStop(0, `rgba(251, 146, 60, ${fx.lightLeakAlpha * 0.75})`);
            leakGrad.addColorStop(0.45, `rgba(244, 63, 94, ${fx.lightLeakAlpha * 0.4})`);
            leakGrad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = leakGrad;
            ctx.fillRect(0, 0, renderW, renderH);
            ctx.restore();
          }

          const flashAlpha = Math.max(fx.flashAlpha, trans.transitionFlashAlpha);
          if (flashAlpha > 0.01) {
            ctx.save();
            const fColor =
              trans.transitionFlashAlpha > fx.flashAlpha
                ? trans.transitionFlashColor
                : fx.flashColor || '#ffffff';
            ctx.fillStyle = hexToRgba(fColor, flashAlpha);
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

          if (letterboxBarPct > 0) {
            const barH = Math.round((letterboxBarPct / 100) * renderH);
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, renderW, barH);
            ctx.fillRect(0, renderH - barH, renderW, barH);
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
              const box = computeOverlayPixelRect(
                { ...oClip, naturalWidth: oClip.naturalWidth || ew, naturalHeight: oClip.naturalHeight || eh },
                renderW,
                renderH
              );
              const r = (oClip.borderRadius ?? 12) * (Math.min(renderW, renderH) / 1080);
              roundRectPath(ctx, box.x, box.y, box.width, box.height, r);
              ctx.clip();
              const s = Math.max(box.width / ew, box.height / eh);
              const dw = ew * s;
              const dh = eh * s;
              ctx.drawImage(el, box.x + (box.width - dw) / 2, box.y + (box.height - dh) / 2, dw, dh);
            }
            ctx.restore();
          }

          // Render custom Text Overlays
          drawTextOverlaysOnCanvas(ctx, renderW, renderH, textOverlays, timelineT);

          // Render Captions (honoring per-split-clip caption position overrides!)
          if (settings.burnSubtitles) {
            drawCaptionOnCanvas(
              ctx,
              renderW,
              renderH,
              segments,
              timelineT,
              style,
              effectiveCaptionPos,
              overrides
            );
          }

          // Render ClipStudio Watermark (when enabled)
          drawWatermarkOnCanvas(ctx, renderW, renderH, watermark);

          return timelineT;
        };

        // Pause recorder during inter-clip seeks only on WebM (Safari/iOS hardware MP4 pause/resume can wedge stop())
        if (!isHardwareMp4 && recorderStarted && recorder.state === 'recording') {
          try {
            recorder.pause();
          } catch {
            // Ignore browsers without MediaRecorder.pause()
          }
        }

        video.currentTime = clip.sourceStart;
        await new Promise<void>((resolve) => {
          let seekSettled = false;
          const finishSeek = () => {
            if (seekSettled) return;
            seekSettled = true;
            video.onseeked = null;
            resolve();
          };
          video.onseeked = finishSeek;
          window.setTimeout(finishSeek, 450);
        });

        // Paint exact initial frame BEFORE decoder starts playing
        paintSpanFrame(video.currentTime);

        // Start playback safely (auto-mute fallback prevents mobile autoplay blocks from stalling)
        const prePlayTime = video.currentTime;
        const startVideoPlayback = async () => {
          try {
            await Promise.race([
              video.play(),
              new Promise<void>((r) => window.setTimeout(r, 3000)),
            ]);
          } catch {
            video.muted = true;
            await Promise.race([
              video.play().catch(() => {}),
              new Promise<void>((r) => window.setTimeout(r, 2000)),
            ]);
          }
        };
        await startVideoPlayback();

        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          const timer = window.setTimeout(finish, 260);
          const videoWithRvfc = video as HTMLVideoElement & {
            requestVideoFrameCallback?: (cb: () => void) => number;
          };
          if (typeof videoWithRvfc.requestVideoFrameCallback === 'function') {
            videoWithRvfc.requestVideoFrameCallback(() => {
              window.clearTimeout(timer);
              finish();
            });
          } else {
            const pollFrameAdvance = () => {
              if (settled) return;
              if (video.currentTime > prePlayTime + 0.004 || video.ended) {
                window.clearTimeout(timer);
                finish();
                return;
              }
              requestAnimationFrame(pollFrameAdvance);
            };
            requestAnimationFrame(pollFrameAdvance);
          }
        });

        // Record the exact live source time at which MediaRecorder begins capturing frames
        const liveStartSrc = Math.max(
          clip.sourceStart,
          Math.min(clip.sourceEnd - 0.1, video.currentTime)
        );
        if (audioPlan.clips[currentAudioClipIdx]) {
          audioPlan.clips[currentAudioClipIdx] = {
            ...audioPlan.clips[currentAudioClipIdx],
            sourceStart: Math.round(liveStartSrc * 1000) / 1000,
          };
        }

        if (captureAudioInRecorder) {
          if (gainNode) gainNode.gain.value = clipGain;
          video.volume = clipGain;
        }
        paintSpanFrame(video.currentTime);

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

        await new Promise<void>((resolve, reject) => {
          const clipStartedAt = performance.now();
          const expectedDurationMs = Math.max(
            500,
            ((clip.sourceEnd - clip.sourceStart) / speed) * 1000
          );
          let rafId = 0;
          let safetyTimer = 0;
          let settled = false;
          let lastPaintedMs = 0;
          let lastVideoTime = video.currentTime;
          let lastAdvanceMs = clipStartedAt;
          let lastNudgeMs = 0;

          const stopClipLoop = () => {
            video.pause();
            cancelAnimationFrame(rafId);
            if (safetyTimer) {
              window.clearInterval(safetyTimer);
              safetyTimer = 0;
            }
            signal?.removeEventListener('abort', onAbortClip);
          };

          const onAbortClip = () => {
            if (settled) return;
            settled = true;
            stopClipLoop();
            if (recorder.state !== 'inactive') {
              try {
                recorder.stop();
              } catch {
                // Ignore
              }
            }
            reject(createAbortError('Export canceled.'));
          };

          signal?.addEventListener('abort', onAbortClip, { once: true });

          const stepClipFrame = () => {
            if (settled) return;
            if (signal?.aborted) {
              onAbortClip();
              return;
            }

            const nowMs = performance.now();
            const srcT = video.currentTime;
            if (Math.abs(srcT - lastVideoTime) > 0.004) {
              lastVideoTime = srcT;
              lastAdvanceMs = nowMs;
            }

            const timelineT = paintSpanFrame(srcT);
            lastPaintedMs = nowMs;

            const pct = Math.min(68, Math.round(10 + (timelineT / totalTimelineDuration) * 58));
            onProgress({
              phase: 'rendering',
              progressPct: pct,
              message: `Rendering clip ${span.index + 1}/${clipSpans.length} (${timelineT.toFixed(
                1
              )}s / ${totalTimelineDuration.toFixed(1)}s)...`,
            });

            const tickAction = evaluateClipPlaybackTick({
              currentTime: srcT,
              clipStart: clip.sourceStart,
              clipEnd: clip.sourceEnd,
              videoEnded: video.ended,
              videoPaused: video.paused,
              elapsedWallMs: nowMs - clipStartedAt,
              expectedDurationMs,
              stalledMs: nowMs - lastAdvanceMs,
            });

            if (tickAction === 'done' || recorderFailed) {
              settled = true;
              stopClipLoop();
              resolve();
              return;
            }

            if (tickAction === 'nudge' && nowMs - lastNudgeMs >= 900) {
              lastNudgeMs = nowMs;
              if (!captureAudioInRecorder) video.muted = true;
              void video.play().catch(() => {
                video.muted = true;
                void video.play().catch(() => {});
              });
            }
          };

          const drawFrame = () => {
            stepClipFrame();
            if (!settled) {
              rafId = requestAnimationFrame(drawFrame);
            }
          };

          // Safety interval keeps clip frames pumping & stall watchdog alive even if mobile throttles rAF
          const frameIntervalMs = Math.max(20, Math.round(1000 / Math.min(30, settings.fps || 30)));
          safetyTimer = window.setInterval(() => {
            if (settled) return;
            if (performance.now() - lastPaintedMs >= frameIntervalMs * 1.4) {
              stepClipFrame();
            }
          }, frameIntervalMs);

          rafId = requestAnimationFrame(drawFrame);
        });
        throwIfAborted();
      }

      onProgress({
        phase: 'encoding',
        progressPct: 71,
        message: 'Finalizing rendered frames...',
      });

      let webmBlob: Blob | null = await finalizeMediaRecorderSafely({
        recorder,
        chunks,
        mimeType: mimeCandidate,
        stream: canvasStream,
        signal,
        nudgeTracksAfterMs: 1200,
        timeoutMs: 4500,
      });
      releaseRenderResources();
      if (audioCtx) {
        await closeAudioContextSafely(audioCtx, 350);
        audioCtx = null;
      }
      throwIfAborted();
      if (recorderFailed || !webmBlob || webmBlob.size < 500) {
        throw new Error('Empty canvas capture, switching to server FFmpeg render.');
      }
      onProgress({
        phase: 'encoding',
        progressPct: 72,
        message: `Uploading rendered stream (${settings.format.toUpperCase()} · ${settings.quality})...`,
      });

      // Upload rendered stream in 512 KB parallel chunks so default 1 MB Nginx limits never return HTTP 413
      const uploadFilename = isHardwareMp4 ? 'export.mp4' : 'export.webm';
      const { uploadId: exportUploadId } = await initializeUploadSession({
        filename: uploadFilename,
        signal,
      });
      onServerJobUpdate?.({ uploadId: exportUploadId });

      await uploadBlobInParallelChunks({
        blob: webmBlob,
        uploadId: exportUploadId,
        filename: uploadFilename,
        signal,
        onProgress: (completed, total, uploadedBytes, totalBytes) => {
          const frac =
            totalBytes > 0 ? uploadedBytes / totalBytes : completed / Math.max(1, total);
          const uploadPct = Math.min(81, 72 + Math.round(frac * 9));
          onProgress({
            phase: 'encoding',
            progressPct: uploadPct,
            message: `Uploading rendered stream (${Math.round(frac * 100)}%)...`,
          });
        },
      });
      // Release intermediate browser-recorded Blob immediately so mobile Safari has full RAM for final MP4
      webmBlob = null;
      throwIfAborted();

      onProgress({
        phase: 'encoding',
        progressPct: 82,
        message: `Encoding ${settings.format.toUpperCase()} (${settings.quality}) with audio...`,
      });

      const downloadExportFileWithRetry = async (
        jobId: string
      ): Promise<{ blob: Blob; audioStatus: 'included' | 'missing' }> => {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          throwIfAborted();
          try {
            const dlRes = await fetchWithTimeout(
              `/api/export/download/${encodeURIComponent(jobId)}`,
              {
                cache: 'no-store',
                timeoutMs: 90_000,
                signal,
                ...(authToken ? { headers: { Authorization: `Bearer ${authToken}` } } : {}),
              }
            );
            if ((dlRes.status === 502 || dlRes.status === 503 || dlRes.status === 504) && attempt < 2) {
              await sleepAbortable(700 * (attempt + 1));
              continue;
            }
            if (!dlRes.ok) {
              throw new Error('Failed to download exported video.');
            }
            const audioStatus: 'included' | 'missing' =
              dlRes.headers.get('X-Export-Audio-Status') === 'missing' ? 'missing' : 'included';
            const outBlob = await dlRes.blob();
            return { blob: outBlob, audioStatus };
          } catch (err) {
            if (signal?.aborted || isAbortError(err)) throw createAbortError('Export canceled.');
            if (attempt >= 2) throw err;
            await sleepAbortable(700 * (attempt + 1));
          }
        }
        throw new Error('Failed to download exported video.');
      };

      const pollAndDownloadExportJob = async (
        jobId: string,
        startPct: number
      ): Promise<{ blob: Blob; audioStatus: 'included' | 'missing' }> => {
        const startedAt = Date.now();
        let netErrors = 0;
        let pct = startPct;

        while (true) {
          throwIfAborted();
          if (Date.now() - startedAt > 11 * 60 * 1000) {
            throw new Error('Server export timed out.');
          }
          await sleepAbortable(1200);

          let stRes: Response;
          try {
            stRes = await fetchWithTimeout(`/api/export/status/${encodeURIComponent(jobId)}`, {
              cache: 'no-store',
              timeoutMs: 12_000,
              signal,
            });
            netErrors = 0;
          } catch (err) {
            if (signal?.aborted || isAbortError(err)) throw createAbortError('Export canceled.');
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
            status?: 'queued' | 'processing' | 'ready' | 'error' | 'canceled';
            progressPct?: number;
            message?: string;
            audioStatus?: 'included' | 'missing';
            queueWaiting?: boolean;
            queuePosition?: number;
            queueTotal?: number;
            error?: string;
          };

          if (stData.status === 'canceled') {
            throw createAbortError(stData.error || 'Export canceled.');
          }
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
            const dl = await downloadExportFileWithRetry(jobId);
            const audioStatus: 'included' | 'missing' =
              dl.audioStatus === 'missing' || stData.audioStatus === 'missing'
                ? 'missing'
                : 'included';
            return { blob: dl.blob, audioStatus };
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

      const finalAudioPlanHeader = encodeExportAudioPlanHeader(audioPlan);
      const startRes = await postJsonWithRetry<{
        jobId?: string;
        queueWaiting?: boolean;
        queuePosition?: number;
        queueTotal?: number;
        error?: string;
      }>(
        `/api/export?format=${encodeURIComponent(settings.format)}&quality=${encodeURIComponent(
          settings.quality
        )}&platform=${encodeURIComponent(settings.platform)}&fps=${
          settings.fps
        }&uploadId=${encodeURIComponent(exportUploadId)}&title=${encodeURIComponent(
          videoTitle || filename
        )}&async=1`,
        {
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Export-Audio-Plan': finalAudioPlanHeader,
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: new Uint8Array(0),
          maxRetries: 3,
          attemptTimeoutMs: 25_000,
          signal,
        }
      );

      if (!startRes.ok) {
        throw new Error(startRes.data?.error || 'Server encoding error.');
      }

      if (!startRes.data?.jobId) {
        throw new Error('Server did not return an export job ID.');
      }
      onServerJobUpdate?.({ uploadId: exportUploadId, jobId: startRes.data.jobId });
      if (startRes.data.queueWaiting) {
        onProgress({
          phase: 'encoding',
          progressPct: 84,
          message: 'Waiting in queue...',
          queue: {
            waiting: true,
            position: Math.max(1, startRes.data.queuePosition ?? 1),
            total: Math.max(1, startRes.data.queueTotal ?? 1),
          },
        });
      }
      const { blob: outBlob, audioStatus } = await pollAndDownloadExportJob(startRes.data.jobId, 84);
      onProgress({
        phase: 'done',
        progressPct: 100,
        message: 'Your video is ready to download!',
        queue: null,
      });
      return { blob: outBlob, filename, audioStatus };
    } catch (err) {
      if (signal?.aborted || isAbortError(err)) {
        throw createAbortError('Export canceled.');
      }
      // Fall through to reliable server-side FFmpeg export
    } finally {
      releaseRenderResources();
      if (audioCtx) {
        await closeAudioContextSafely(audioCtx, 350);
        audioCtx = null;
      }
    }
  } else if (audioCtx) {
    await closeAudioContextSafely(audioCtx, 350);
  }

  throwIfAborted();

  onProgress({
    phase: 'encoding',
    progressPct: 45,
    message: `Server FFmpeg render (${settings.format.toUpperCase()} · ${settings.quality})...`,
  });

  const serverRes = await postJsonWithRetry<{
    jobId?: string;
    queueWaiting?: boolean;
    queuePosition?: number;
    queueTotal?: number;
    error?: string;
  }>('/api/export-server?async=1', {
    maxRetries: 3,
    attemptTimeoutMs: 25_000,
    signal,
    ...(authToken ? { headers: { Authorization: `Bearer ${authToken}` } } : {}),
    body: {
      async: true,
      videoId,
      videoTitle: videoTitle || filename,
      youtubeId,
      clipStartOffset: Math.max(0, clipStartOffset || 0),
      startTime,
      endTime,
      timelineClips: audioPlan.clips,
      audioTracks: sanitizedAudioTracks,
      outroSoundDurationSec: outroSoundSec,
      masterSpeed: audioPlan.masterSpeed,
      masterVolume: audioPlan.masterVolume,
      platform: settings.platform,
      quality: settings.quality,
      format: settings.format,
      fitMode: settings.fitMode,
      fps: settings.fps,
      burnSubtitles: settings.burnSubtitles,
      segments,
      textColor: overrides.textColorOverride ?? style.textColor,
      highlightColor: overrides.highlightColorOverride ?? style.highlightColor,
      bgColor: overrides.bgColorOverride ?? style.bgColor,
      bgOpacity: overrides.bgOpacityOverride ?? style.bgOpacity,
      positionOffsetY: position.offsetY,
      watermark,
    },
  });

  if (!serverRes.ok) {
    throw new Error(serverRes.data?.error || 'Video export failed.');
  }

  if (!serverRes.data?.jobId) {
    throw new Error('Server did not return an export job ID.');
  }
  const serverJobId = serverRes.data.jobId;
  onServerJobUpdate?.({ jobId: serverJobId });
  if (serverRes.data.queueWaiting) {
    onProgress({
      phase: 'encoding',
      progressPct: 55,
      message: 'Waiting in queue...',
      queue: {
        waiting: true,
        position: Math.max(1, serverRes.data.queuePosition ?? 1),
        total: Math.max(1, serverRes.data.queueTotal ?? 1),
      },
    });
  }
  const startedAt = Date.now();
  let netErrors = 0;
  let pct = 55;
  while (true) {
    throwIfAborted();
    if (Date.now() - startedAt > 11 * 60 * 1000) {
      throw new Error('Video export timed out on the server.');
    }
    await sleepAbortable(1400);
    let stRes: Response;
    try {
      stRes = await fetchWithTimeout(`/api/export/status/${encodeURIComponent(serverJobId)}`, {
        cache: 'no-store',
        timeoutMs: 12_000,
        signal,
      });
      netErrors = 0;
    } catch (err) {
      if (signal?.aborted || isAbortError(err)) throw createAbortError('Export canceled.');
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
      status?: 'queued' | 'processing' | 'ready' | 'error' | 'canceled';
      progressPct?: number;
      message?: string;
      audioStatus?: 'included' | 'missing';
      queueWaiting?: boolean;
      queuePosition?: number;
      queueTotal?: number;
      error?: string;
    };
    if (stData.status === 'canceled') {
      throw createAbortError(stData.error || 'Export canceled.');
    }
    if (!stRes.ok || stData.status === 'error') {
      throw new Error(stData.error || 'Video export failed.');
    }
    if (stData.status === 'ready') {
      const dlRes = await fetchWithTimeout(`/api/export/download/${encodeURIComponent(serverJobId)}`, {
        cache: 'no-store',
        timeoutMs: 90_000,
        signal,
        ...(authToken ? { headers: { Authorization: `Bearer ${authToken}` } } : {}),
      });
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
