import type {
  TimelineClipEffect,
  TimelineClipTransition,
  VideoTimelineClip,
} from '../types/studio';
import { OUTRO_DURATION_SEC } from './outroRenderer';

export const MIN_CLIP_SOURCE_DURATION = 0.25;
export const OUTRO_CLIP_ID = 'clip-outro-watermark';

export function isOutroClip(clip?: Pick<VideoTimelineClip, 'kind'> | null): boolean {
  return clip?.kind === 'outro';
}

export interface TimelineClipSpan {
  clip: VideoTimelineClip;
  index: number;
  timelineStart: number;
  timelineEnd: number;
  duration: number;
}

export interface TimelinePlaybackMapping {
  clip: VideoTimelineClip;
  clipIndex: number;
  timelineStart: number;
  timelineEnd: number;
  clipLocalTime: number;
  clipDuration: number;
  sourceTime: number;
  transitionOpacity: number;
  transitionScale: number;
  transitionTranslateX: number; // px on 1080 ref
  transitionTranslateY: number; // px on 1080 ref
  transitionRotateDeg: number;
  transitionBlurPx: number;
  transitionFlashAlpha: number;
  transitionFlashColor: string;
  transitionClipRadiusPct: number; // 0..100 (100 = full frame, <100 = circular iris reveal)
  transitionHueDeg: number;
}

export interface ClipEffectComputedStyle {
  scale: number;
  translateX: number; // px relative to 1080 reference
  translateY: number; // px relative to 1080 reference
  rotationDeg: number;
  blurPx: number;
  brightnessMult: number;
  contrastMult: number;
  saturateMult: number;
  hueShiftDeg: number;
  flashAlpha: number;
  flashColor: string;
  vignetteBoost: number;
  rgbSplitPx: number;
  scanlineAlpha: number;
  pixelateSize: number;
  mirrorMode: boolean;
  lightLeakAlpha: number;
}

export function createInitialTimelineClips(start: number, end: number): VideoTimelineClip[] {
  const safeStart = Math.max(0, Number.isFinite(start) ? start : 0);
  const safeEnd = Math.max(safeStart + MIN_CLIP_SOURCE_DURATION, Number.isFinite(end) ? end : safeStart + 10);
  return [
    {
      id: 'clip-1',
      kind: 'video',
      sourceStart: Math.round(safeStart * 100) / 100,
      sourceEnd: Math.round(safeEnd * 100) / 100,
      speed: 1,
      volume: 100,
      muted: false,
      filterId: null,
      filterIntensity: 100,
      effect: 'none',
      transition: 'none',
    },
  ];
}

export function createOutroTimelineClip(): VideoTimelineClip {
  return {
    id: OUTRO_CLIP_ID,
    kind: 'outro',
    sourceStart: 0,
    sourceEnd: OUTRO_DURATION_SEC,
    speed: 1,
    volume: 0,
    muted: true,
    filterId: 'none',
    filterIntensity: 0,
    effect: 'none',
    transition: 'none',
    label: 'End Scene',
  };
}

export function createInitialTimelineClipsWithOutro(start: number, end: number): VideoTimelineClip[] {
  return [...createInitialTimelineClips(start, end), createOutroTimelineClip()];
}

export function getClipTimelineDuration(clip: VideoTimelineClip): number {
  const srcDur = Math.max(0.05, clip.sourceEnd - clip.sourceStart);
  const spd = Math.max(0.25, Math.min(4, clip.speed || 1));
  return Math.round((srcDur / spd) * 1000) / 1000;
}

export function getClipTimelineSpans(clips: VideoTimelineClip[]): TimelineClipSpan[] {
  const spans: TimelineClipSpan[] = [];
  let cursor = 0;
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const duration = getClipTimelineDuration(clip);
    const timelineStart = Math.round(cursor * 1000) / 1000;
    const timelineEnd = Math.round((cursor + duration) * 1000) / 1000;
    spans.push({ clip, index: i, timelineStart, timelineEnd, duration });
    cursor = timelineEnd;
  }
  return spans;
}

export function getTotalTimelineDuration(clips: VideoTimelineClip[]): number {
  if (!clips.length) return 0;
  const spans = getClipTimelineSpans(clips);
  return spans[spans.length - 1].timelineEnd;
}

export function computeTransitionState(
  transition: TimelineClipTransition,
  clipLocalTime: number,
  clipDuration: number
): Pick<
  TimelinePlaybackMapping,
  | 'transitionOpacity'
  | 'transitionScale'
  | 'transitionTranslateX'
  | 'transitionTranslateY'
  | 'transitionRotateDeg'
  | 'transitionBlurPx'
  | 'transitionFlashAlpha'
  | 'transitionFlashColor'
  | 'transitionClipRadiusPct'
  | 'transitionHueDeg'
> {
  const base = {
    transitionOpacity: 1,
    transitionScale: 1,
    transitionTranslateX: 0,
    transitionTranslateY: 0,
    transitionRotateDeg: 0,
    transitionBlurPx: 0,
    transitionFlashAlpha: 0,
    transitionFlashColor: '#ffffff',
    transitionClipRadiusPct: 100,
    transitionHueDeg: 0,
  };

  if (!transition || transition === 'none') return base;
  const transDur = Math.min(0.55, clipDuration * 0.45);
  if (transDur <= 0.02 || clipLocalTime >= transDur) return base;

  const p = Math.max(0, Math.min(1, clipLocalTime / transDur));
  // Smooth cubic ease-out for fluid motion
  const ease = 1 - Math.pow(1 - p, 3);
  const inv = 1 - ease;

  switch (transition) {
    case 'fade':
      base.transitionOpacity = 0.08 + 0.92 * ease;
      break;
    case 'dip-black':
      base.transitionOpacity = 0.12 + 0.88 * ease;
      base.transitionFlashColor = '#000000';
      base.transitionFlashAlpha = Math.pow(1 - p, 1.5) * 0.92;
      break;
    case 'dip-white':
      base.transitionOpacity = 0.25 + 0.75 * ease;
      base.transitionFlashColor = '#ffffff';
      base.transitionFlashAlpha = Math.pow(1 - p, 1.5) * 0.92;
      break;
    case 'zoom':
      base.transitionScale = 1.38 - 0.38 * ease;
      base.transitionOpacity = 0.28 + 0.72 * ease;
      base.transitionBlurPx = Math.round(inv * 6 * 10) / 10;
      break;
    case 'zoom-out':
      base.transitionScale = 0.68 + 0.32 * ease;
      base.transitionOpacity = 0.25 + 0.75 * ease;
      base.transitionBlurPx = Math.round(inv * 5 * 10) / 10;
      break;
    case 'flash':
      base.transitionOpacity = 0.45 + 0.55 * ease;
      base.transitionFlashColor = '#ffffff';
      base.transitionFlashAlpha = Math.pow(1 - p, 1.8) * 0.85;
      base.transitionScale = 1 + inv * 0.06;
      break;
    case 'whip-left':
      base.transitionTranslateX = Math.round(inv * 340);
      base.transitionBlurPx = Math.round(inv * 14 * 10) / 10;
      base.transitionScale = 1 + inv * 0.08;
      base.transitionOpacity = 0.35 + 0.65 * ease;
      break;
    case 'whip-right':
      base.transitionTranslateX = -Math.round(inv * 340);
      base.transitionBlurPx = Math.round(inv * 14 * 10) / 10;
      base.transitionScale = 1 + inv * 0.08;
      base.transitionOpacity = 0.35 + 0.65 * ease;
      break;
    case 'slide-up':
      base.transitionTranslateY = Math.round(inv * 360);
      base.transitionBlurPx = Math.round(inv * 8 * 10) / 10;
      base.transitionOpacity = 0.3 + 0.7 * ease;
      break;
    case 'slide-down':
      base.transitionTranslateY = -Math.round(inv * 360);
      base.transitionBlurPx = Math.round(inv * 8 * 10) / 10;
      base.transitionOpacity = 0.3 + 0.7 * ease;
      break;
    case 'blur-dissolve':
      base.transitionBlurPx = Math.round(inv * 22 * 10) / 10;
      base.transitionOpacity = 0.18 + 0.82 * ease;
      base.transitionScale = 1 + inv * 0.05;
      break;
    case 'spin-in':
      base.transitionRotateDeg = Math.round(-28 * inv * 10) / 10;
      base.transitionScale = 1.28 - 0.28 * ease;
      base.transitionBlurPx = Math.round(inv * 10 * 10) / 10;
      base.transitionOpacity = 0.25 + 0.75 * ease;
      break;
    case 'glitch-cut': {
      const jitter = Math.sin(p * 42) > 0 ? 1 : -1;
      base.transitionTranslateX = Math.round(jitter * inv * 32);
      base.transitionHueDeg = Math.round(jitter * inv * 65);
      base.transitionScale = 1 + inv * 0.09;
      base.transitionFlashColor = '#38bdf8';
      base.transitionFlashAlpha = inv * 0.32;
      break;
    }
    case 'film-burn':
      base.transitionFlashColor = '#fb923c';
      base.transitionFlashAlpha = Math.pow(1 - p, 1.3) * 0.74;
      base.transitionScale = 1 + inv * 0.06;
      base.transitionBlurPx = Math.round(inv * 6 * 10) / 10;
      break;
    case 'iris-reveal':
      base.transitionClipRadiusPct = Math.round((8 + 92 * ease) * 10) / 10;
      base.transitionScale = 1.08 - 0.08 * ease;
      break;
  }

  return base;
}

export function mapTimelineTimeToClip(
  clips: VideoTimelineClip[],
  timelineTime: number
): TimelinePlaybackMapping | null {
  if (!clips.length) return null;
  const spans = getClipTimelineSpans(clips);
  const total = spans[spans.length - 1].timelineEnd;
  const clamped = Math.max(0, Math.min(total, Number.isFinite(timelineTime) ? timelineTime : 0));

  let active = spans[spans.length - 1];
  for (let i = 0; i < spans.length; i++) {
    const s = spans[i];
    if (clamped < s.timelineEnd || i === spans.length - 1) {
      active = s;
      break;
    }
  }

  const clipLocalTime = Math.max(0, Math.min(active.duration, clamped - active.timelineStart));
  const spd = Math.max(0.25, Math.min(4, active.clip.speed || 1));
  const sourceTime = Math.min(
    active.clip.sourceEnd,
    Math.max(active.clip.sourceStart, active.clip.sourceStart + clipLocalTime * spd)
  );

  const transState = computeTransitionState(active.clip.transition, clipLocalTime, active.duration);

  return {
    clip: active.clip,
    clipIndex: active.index,
    timelineStart: active.timelineStart,
    timelineEnd: active.timelineEnd,
    clipLocalTime,
    clipDuration: active.duration,
    sourceTime: Math.round(sourceTime * 1000) / 1000,
    ...transState,
  };
}

export function splitClipAtTimelineTime(
  clips: VideoTimelineClip[],
  timelineTime: number
): { clips: VideoTimelineClip[]; newClipId: string | null } {
  const mapped = mapTimelineTimeToClip(clips, timelineTime);
  if (!mapped) return { clips, newClipId: null };

  const { clip, clipIndex, sourceTime } = mapped;
  if (isOutroClip(clip)) {
    return { clips, newClipId: null };
  }
  const leftSrcDur = sourceTime - clip.sourceStart;
  const rightSrcDur = clip.sourceEnd - sourceTime;
  if (leftSrcDur < MIN_CLIP_SOURCE_DURATION || rightSrcDur < MIN_CLIP_SOURCE_DURATION) {
    return { clips, newClipId: null };
  }

  const splitPoint = Math.round(sourceTime * 100) / 100;
  const newClipId = `clip-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const leftClip: VideoTimelineClip = {
    ...clip,
    sourceEnd: splitPoint,
    ...(clip.captionPosition ? { captionPosition: { ...clip.captionPosition } } : {}),
    ...(clip.edit ? { edit: { ...clip.edit } } : {}),
  };
  const rightClip: VideoTimelineClip = {
    ...clip,
    id: newClipId,
    sourceStart: splitPoint,
    ...(clip.captionPosition ? { captionPosition: { ...clip.captionPosition } } : {}),
    ...(clip.edit ? { edit: { ...clip.edit } } : {}),
  };

  const next = [...clips];
  next.splice(clipIndex, 1, leftClip, rightClip);
  return { clips: next, newClipId };
}

export function reorderTimelineClips(
  clips: VideoTimelineClip[],
  fromIndex: number,
  toIndex: number
): VideoTimelineClip[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= clips.length ||
    toIndex >= clips.length
  ) {
    return clips;
  }
  const next = [...clips];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function duplicateTimelineClip(
  clips: VideoTimelineClip[],
  clipId: string
): { clips: VideoTimelineClip[]; duplicatedId: string | null } {
  const idx = clips.findIndex((c) => c.id === clipId);
  if (idx === -1 || isOutroClip(clips[idx])) return { clips, duplicatedId: null };
  const duplicatedId = `clip-dup-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const copy: VideoTimelineClip = {
    ...clips[idx],
    id: duplicatedId,
    ...(clips[idx].captionPosition ? { captionPosition: { ...clips[idx].captionPosition } } : {}),
    ...(clips[idx].edit ? { edit: { ...clips[idx].edit } } : {}),
  };
  const next = [...clips];
  next.splice(idx + 1, 0, copy);
  return { clips: next, duplicatedId };
}

export function deleteTimelineClip(
  clips: VideoTimelineClip[],
  clipId: string
): VideoTimelineClip[] {
  if (clips.length <= 1) return clips;
  const target = clips.find((c) => c.id === clipId);
  if (!target) return clips;
  // Never allow deleting the last remaining main video clip when an outro clip is present
  if (!isOutroClip(target)) {
    const videoClipsCount = clips.filter((c) => !isOutroClip(c)).length;
    if (videoClipsCount <= 1) return clips;
  }
  const filtered = clips.filter((c) => c.id !== clipId);
  return filtered.length > 0 ? filtered : clips;
}

export function trimTimelineClipEdge(
  clips: VideoTimelineClip[],
  clipId: string,
  edge: 'start' | 'end',
  deltaSourceSec: number,
  maxSourceDuration: number
): VideoTimelineClip[] {
  const maxDur = Math.max(MIN_CLIP_SOURCE_DURATION, maxSourceDuration);
  return clips.map((clip) => {
    if (clip.id !== clipId || isOutroClip(clip)) return clip;
    if (edge === 'start') {
      const nextStart = Math.max(
        0,
        Math.min(clip.sourceEnd - MIN_CLIP_SOURCE_DURATION, clip.sourceStart + deltaSourceSec)
      );
      return { ...clip, sourceStart: Math.round(nextStart * 100) / 100 };
    }
    const nextEnd = Math.min(
      maxDur,
      Math.max(clip.sourceStart + MIN_CLIP_SOURCE_DURATION, clip.sourceEnd + deltaSourceSec)
    );
    return { ...clip, sourceEnd: Math.round(nextEnd * 100) / 100 };
  });
}

export function computeClipEffectStyle(
  effect: TimelineClipEffect,
  localTime: number,
  clipDuration: number
): ClipEffectComputedStyle {
  const base: ClipEffectComputedStyle = {
    scale: 1,
    translateX: 0,
    translateY: 0,
    rotationDeg: 0,
    blurPx: 0,
    brightnessMult: 1,
    contrastMult: 1,
    saturateMult: 1,
    hueShiftDeg: 0,
    flashAlpha: 0,
    flashColor: '#ffffff',
    vignetteBoost: 0,
    rgbSplitPx: 0,
    scanlineAlpha: 0,
    pixelateSize: 0,
    mirrorMode: false,
    lightLeakAlpha: 0,
  };

  if (effect === 'none') return base;
  const dur = Math.max(0.2, clipDuration);
  const progress = Math.max(0, Math.min(1, localTime / dur));

  switch (effect) {
    case 'zoom-in':
      base.scale = 1 + 0.24 * progress;
      break;
    case 'zoom-out':
      base.scale = 1.24 - 0.24 * progress;
      break;
    case 'impact-punch': {
      // Rhythmic bass impact punch every 0.85s
      const beatPhase = (localTime % 0.85) / 0.85;
      const kick = Math.max(0, 1 - beatPhase * 3.2);
      base.scale = 1 + kick * 0.16;
      base.contrastMult = 1 + kick * 0.18;
      base.flashAlpha = kick * 0.18;
      break;
    }
    case 'whip-zoom': {
      const snap = Math.max(0, 1 - localTime / Math.min(0.45, dur * 0.4));
      base.scale = 1 + snap * 0.34;
      base.blurPx = Math.round(snap * 10 * 10) / 10;
      break;
    }
    case 'shake':
      base.scale = 1.07;
      base.translateX = Math.sin(localTime * 34) * 10;
      base.translateY = Math.cos(localTime * 29) * 8;
      break;
    case 'earthquake':
      base.scale = 1.12;
      base.translateX = Math.sin(localTime * 54) * 18 + Math.cos(localTime * 23) * 7;
      base.translateY = Math.cos(localTime * 47) * 15;
      base.rotationDeg = Math.sin(localTime * 31) * 1.8;
      base.blurPx = 1.5;
      break;
    case 'pendulum':
      base.scale = 1.08;
      base.rotationDeg = Math.sin(localTime * 3.2) * 3.5;
      base.translateX = Math.cos(localTime * 3.2) * 12;
      break;
    case 'flash': {
      const flashDecay = Math.max(0, 1 - localTime / 0.35);
      base.flashAlpha = flashDecay * 0.72;
      base.brightnessMult = 1 + flashDecay * 0.35;
      break;
    }
    case 'strobe-beat': {
      const strobe = Math.sin(localTime * 26) > 0.45 ? 1 : 0;
      base.flashAlpha = strobe * 0.38;
      base.contrastMult = 1.14;
      base.scale = 1 + strobe * 0.03;
      break;
    }
    case 'glitch': {
      const pulse = Math.sin(localTime * 28) > 0.65 ? 1 : 0;
      base.scale = 1.04;
      base.translateX = pulse ? (Math.sin(localTime * 117) > 0 ? 14 : -14) : 0;
      base.hueShiftDeg = pulse ? 35 : 0;
      base.saturateMult = pulse ? 1.55 : 1.08;
      base.rgbSplitPx = pulse ? 10 : 2;
      break;
    }
    case 'rgb-split':
      base.rgbSplitPx = 7 + Math.round(Math.sin(localTime * 9) * 4);
      base.contrastMult = 1.1;
      base.saturateMult = 1.25;
      break;
    case 'vhs-retro':
      base.scanlineAlpha = 0.32;
      base.rgbSplitPx = 5;
      base.saturateMult = 0.85;
      base.contrastMult = 1.12;
      base.translateX = Math.sin(localTime * 42) > 0.88 ? 6 : 0;
      break;
    case 'pixel-mosaic': {
      const pixDecay = Math.max(0, 1 - localTime / Math.min(0.85, dur * 0.55));
      base.pixelateSize = Math.round(pixDecay * 18);
      base.scale = 1 + pixDecay * 0.05;
      break;
    }
    case 'night-vision':
      base.hueShiftDeg = 88;
      base.saturateMult = 1.65;
      base.contrastMult = 1.28;
      base.brightnessMult = 1.12;
      base.scanlineAlpha = 0.24;
      base.vignetteBoost = 38;
      break;
    case 'light-leak':
      base.lightLeakAlpha = 0.36 + Math.sin(localTime * 2.8) * 0.16;
      base.brightnessMult = 1.08;
      base.saturateMult = 1.18;
      break;
    case 'warm-glow':
      base.brightnessMult = 1.08 + Math.sin(localTime * 3) * 0.04;
      base.saturateMult = 1.22;
      base.hueShiftDeg = -6;
      base.lightLeakAlpha = 0.18;
      break;
    case 'neon-aura':
      base.saturateMult = 1.55;
      base.contrastMult = 1.22;
      base.hueShiftDeg = Math.round(Math.sin(localTime * 4.5) * 28);
      base.rgbSplitPx = 4;
      break;
    case 'lightning-strike': {
      const bolt =
        (localTime > 0.08 && localTime < 0.18) ||
        (localTime > 0.26 && localTime < 0.34) ||
        Math.sin(localTime * 19) > 0.9;
      base.flashColor = '#bae6fd';
      base.flashAlpha = bolt ? 0.62 : 0;
      base.contrastMult = bolt ? 1.38 : 1.06;
      base.scale = bolt ? 1.05 : 1;
      break;
    }
    case 'blur-in': {
      const blurDecay = Math.max(0, 1 - localTime / Math.min(0.65, dur * 0.5));
      base.blurPx = Math.round(blurDecay * 14 * 10) / 10;
      base.scale = 1 + blurDecay * 0.08;
      break;
    }
    case 'dream-haze':
      base.blurPx = 1.6;
      base.brightnessMult = 1.1;
      base.saturateMult = 1.18;
      base.contrastMult = 0.94;
      base.lightLeakAlpha = 0.22;
      break;
    case 'vignette-pulse':
      base.vignetteBoost = 24 + Math.round((Math.sin(localTime * 4) * 0.5 + 0.5) * 28);
      base.scale = 1.02 + Math.sin(localTime * 4) * 0.015;
      break;
    case 'film-damage':
      base.scanlineAlpha = 0.22;
      base.vignetteBoost = 26;
      base.contrastMult = 1.15;
      base.saturateMult = 0.78;
      base.brightnessMult = 0.96 + (Math.sin(localTime * 37) > 0.5 ? 0.09 : 0);
      break;
    case 'mirror-split':
      base.mirrorMode = true;
      base.scale = 1.04;
      break;
    case 'freeze-flash': {
      const snapPulse = Math.max(0, 1 - (localTime % 1.4) / 0.28);
      base.flashColor = '#ffffff';
      base.flashAlpha = snapPulse * 0.48;
      base.scale = 1 + snapPulse * 0.07;
      base.contrastMult = 1 + snapPulse * 0.22;
      break;
    }
  }

  return base;
}

export type VfxCategory = 'All' | 'Motion & Camera' | 'Glitch & Cyber' | 'Light & Flash' | 'Cinema & Optics';

export const TIMELINE_CLIP_EFFECTS: {
  id: TimelineClipEffect;
  label: string;
  badge: string;
  category: Exclude<VfxCategory, 'All'>;
}[] = [
  { id: 'none', label: 'None', badge: 'Off', category: 'Motion & Camera' },
  // Motion & Camera
  { id: 'zoom-in', label: 'Slow Push In', badge: 'Zoom +', category: 'Motion & Camera' },
  { id: 'zoom-out', label: 'Pull Back Zoom', badge: 'Zoom −', category: 'Motion & Camera' },
  { id: 'impact-punch', label: 'Bass Beat Punch', badge: 'Punch', category: 'Motion & Camera' },
  { id: 'whip-zoom', label: 'Crash Whip Zoom', badge: 'Crash', category: 'Motion & Camera' },
  { id: 'shake', label: 'Handheld Shake', badge: 'Shake', category: 'Motion & Camera' },
  { id: 'earthquake', label: 'Heavy Bass Quake', badge: 'Quake', category: 'Motion & Camera' },
  { id: 'pendulum', label: 'Hypnotic Roll', badge: 'Roll', category: 'Motion & Camera' },
  // Glitch & Cyber
  { id: 'glitch', label: 'Cyber Glitch', badge: 'Glitch', category: 'Glitch & Cyber' },
  { id: 'rgb-split', label: 'Chromatic RGB Split', badge: 'RGB', category: 'Glitch & Cyber' },
  { id: 'vhs-retro', label: '90s VHS Tape', badge: 'VHS', category: 'Glitch & Cyber' },
  { id: 'pixel-mosaic', label: 'Digital Pixelate', badge: 'Pixel', category: 'Glitch & Cyber' },
  { id: 'night-vision', label: 'Tactical Night Vision', badge: 'NVG', category: 'Glitch & Cyber' },
  // Light & Flash
  { id: 'flash', label: 'White Strobe Cut', badge: 'Flash', category: 'Light & Flash' },
  { id: 'strobe-beat', label: 'Club Strobe Beat', badge: 'Strobe', category: 'Light & Flash' },
  { id: 'light-leak', label: 'Golden Light Leak', badge: 'Leak', category: 'Light & Flash' },
  { id: 'warm-glow', label: 'Halation Warm Glow', badge: 'Glow', category: 'Light & Flash' },
  { id: 'neon-aura', label: 'Cyberpunk Neon Pulse', badge: 'Neon', category: 'Light & Flash' },
  { id: 'lightning-strike', label: 'Thunder Flash Impact', badge: 'Bolt', category: 'Light & Flash' },
  // Cinema & Optics
  { id: 'blur-in', label: 'Rack Focus Reveal', badge: 'Blur In', category: 'Cinema & Optics' },
  { id: 'dream-haze', label: 'Dream Mist Diffusion', badge: 'Dream', category: 'Cinema & Optics' },
  { id: 'vignette-pulse', label: 'Heartbeat Vignette', badge: 'Pulse', category: 'Cinema & Optics' },
  { id: 'film-damage', label: '16mm Film Flicker', badge: '16mm', category: 'Cinema & Optics' },
  { id: 'mirror-split', label: 'Twin Mirror Split', badge: 'Mirror', category: 'Cinema & Optics' },
  { id: 'freeze-flash', label: 'Snapshot Freeze Pulse', badge: 'Snap', category: 'Cinema & Optics' },
];

export const TIMELINE_CLIP_TRANSITIONS: {
  id: TimelineClipTransition;
  label: string;
  badge: string;
  category: 'Smooth' | 'Kinetic' | 'Stylized';
}[] = [
  { id: 'none', label: 'Hard Cut', badge: 'Cut', category: 'Smooth' },
  { id: 'fade', label: 'Cross Dissolve', badge: 'Fade', category: 'Smooth' },
  { id: 'dip-black', label: 'Dip to Black', badge: 'Black', category: 'Smooth' },
  { id: 'dip-white', label: 'Dip to White', badge: 'White', category: 'Smooth' },
  { id: 'blur-dissolve', label: 'Blur Dissolve', badge: 'Blur', category: 'Smooth' },
  { id: 'zoom', label: 'Zoom In Pop', badge: 'Zoom +', category: 'Kinetic' },
  { id: 'zoom-out', label: 'Zoom Out Drop', badge: 'Zoom −', category: 'Kinetic' },
  { id: 'whip-left', label: 'Whip Pan Left', badge: 'Whip ←', category: 'Kinetic' },
  { id: 'whip-right', label: 'Whip Pan Right', badge: 'Whip →', category: 'Kinetic' },
  { id: 'slide-up', label: 'Vertical Push Up', badge: 'Push ↑', category: 'Kinetic' },
  { id: 'slide-down', label: 'Vertical Push Down', badge: 'Push ↓', category: 'Kinetic' },
  { id: 'spin-in', label: 'Kinetic Spin Whip', badge: 'Spin', category: 'Kinetic' },
  { id: 'flash', label: 'Strobe Flash Cut', badge: 'Flash', category: 'Stylized' },
  { id: 'glitch-cut', label: 'RGB Glitch Cut', badge: 'Glitch', category: 'Stylized' },
  { id: 'film-burn', label: 'Warm Film Burn', badge: 'Burn', category: 'Stylized' },
  { id: 'iris-reveal', label: 'Circular Iris Reveal', badge: 'Iris', category: 'Stylized' },
];

export const TIMELINE_SPEED_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

export interface VideoClockStepResult {
  activeClipIndex: number;
  timelineTime: number;
  seekVideoTo: number | null;
  crossedClipBoundary: boolean;
  looped: boolean;
}

/**
 * Derives the current timeline playhead directly from HTMLVideoElement.currentTime
 * (hardware audio clock) so <video>.currentTime is NEVER overwritten during smooth
 * playback — preventing audio buffer flushes and mobile frame stutter.
 *
 * Only emits a non-null `seekVideoTo` when the video reaches the end of the active
 * clip segment (to jump seamlessly to the next clip or loop back to the first clip).
 */
export function stepPlaybackFromVideoClock(
  clips: VideoTimelineClip[],
  activeClipIndex: number,
  videoCurrentTime: number,
  videoEnded = false
): VideoClockStepResult {
  if (!clips.length) {
    return {
      activeClipIndex: 0,
      timelineTime: 0,
      seekVideoTo: null,
      crossedClipBoundary: false,
      looped: false,
    };
  }

  const spans = getClipTimelineSpans(clips);
  const safeIdx = Math.max(0, Math.min(spans.length - 1, activeClipIndex));
  const span = spans[safeIdx];
  const clip = span.clip;
  const safeVidTime = Number.isFinite(videoCurrentTime) ? videoCurrentTime : clip.sourceStart;

  // Reached end of current clip segment -> advance seamlessly to next clip (or loop to 0)
  if (videoEnded || safeVidTime >= clip.sourceEnd - 0.04) {
    const nextIdx = (safeIdx + 1) % spans.length;
    const nextSpan = spans[nextIdx];
    const looped = nextIdx === 0;
    // If the next clip is immediately contiguous in the source video (e.g. a split clip that wasn't reordered),
    // we don't even need to seek <video>.currentTime! Zero audio glitch across straight splits!
    const nextIsOutro = isOutroClip(nextSpan.clip);
    const isContiguousForward =
      !looped &&
      !videoEnded &&
      !nextIsOutro &&
      Math.abs(nextSpan.clip.sourceStart - clip.sourceEnd) < 0.06;

    return {
      activeClipIndex: nextIdx,
      timelineTime: nextSpan.timelineStart,
      seekVideoTo: nextIsOutro || isContiguousForward ? null : nextSpan.clip.sourceStart,
      crossedClipBoundary: true,
      looped,
    };
  }

  const spd = Math.max(0.25, Math.min(4, clip.speed || 1));
  const srcElapsed = Math.max(0, Math.min(clip.sourceEnd - clip.sourceStart, safeVidTime - clip.sourceStart));
  const timelineTime = Math.min(span.timelineEnd, span.timelineStart + srcElapsed / spd);

  return {
    activeClipIndex: safeIdx,
    timelineTime: Math.round(timelineTime * 100) / 100,
    seekVideoTo: null,
    crossedClipBoundary: false,
    looped: false,
  };
}
