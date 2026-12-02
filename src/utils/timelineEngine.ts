import type {
  TimelineClipEffect,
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
}

export interface ClipEffectComputedStyle {
  scale: number;
  translateX: number; // px relative to 1080 reference
  translateY: number; // px relative to 1080 reference
  blurPx: number;
  brightnessMult: number;
  saturateMult: number;
  hueShiftDeg: number;
  flashAlpha: number;
  vignetteBoost: number;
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

  // Subtle transition progress at start of clip (when transition != 'none' and index > 0)
  let transitionOpacity = 1;
  let transitionScale = 1;
  const transDur = Math.min(0.35, active.duration * 0.35);
  if (active.index > 0 && active.clip.transition !== 'none' && transDur > 0.02 && clipLocalTime < transDur) {
    const p = clipLocalTime / transDur;
    if (active.clip.transition === 'fade') {
      transitionOpacity = 0.15 + 0.85 * p;
    } else if (active.clip.transition === 'zoom') {
      transitionScale = 1.18 - 0.18 * p;
      transitionOpacity = 0.4 + 0.6 * p;
    } else if (active.clip.transition === 'flash') {
      transitionOpacity = 0.55 + 0.45 * p;
    }
  }

  return {
    clip: active.clip,
    clipIndex: active.index,
    timelineStart: active.timelineStart,
    timelineEnd: active.timelineEnd,
    clipLocalTime,
    clipDuration: active.duration,
    sourceTime: Math.round(sourceTime * 1000) / 1000,
    transitionOpacity,
    transitionScale,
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
  };
  const rightClip: VideoTimelineClip = {
    ...clip,
    id: newClipId,
    sourceStart: splitPoint,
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
    blurPx: 0,
    brightnessMult: 1,
    saturateMult: 1,
    hueShiftDeg: 0,
    flashAlpha: 0,
    vignetteBoost: 0,
  };

  if (effect === 'none') return base;
  const dur = Math.max(0.2, clipDuration);
  const progress = Math.max(0, Math.min(1, localTime / dur));

  switch (effect) {
    case 'zoom-in':
      base.scale = 1 + 0.22 * progress;
      break;
    case 'zoom-out':
      base.scale = 1.22 - 0.22 * progress;
      break;
    case 'shake':
      base.scale = 1.07;
      base.translateX = Math.sin(localTime * 34) * 10;
      base.translateY = Math.cos(localTime * 29) * 8;
      break;
    case 'flash': {
      const flashDecay = Math.max(0, 1 - localTime / 0.35);
      base.flashAlpha = flashDecay * 0.72;
      base.brightnessMult = 1 + flashDecay * 0.35;
      break;
    }
    case 'glitch': {
      const pulse = Math.sin(localTime * 28) > 0.65 ? 1 : 0;
      base.scale = 1.04;
      base.translateX = pulse ? (Math.sin(localTime * 117) > 0 ? 14 : -14) : 0;
      base.hueShiftDeg = pulse ? 35 : 0;
      base.saturateMult = pulse ? 1.55 : 1.08;
      break;
    }
    case 'blur-in': {
      const blurDecay = Math.max(0, 1 - localTime / Math.min(0.6, dur * 0.5));
      base.blurPx = Math.round(blurDecay * 12 * 10) / 10;
      base.scale = 1 + blurDecay * 0.08;
      break;
    }
    case 'warm-glow':
      base.brightnessMult = 1.08 + Math.sin(localTime * 3) * 0.04;
      base.saturateMult = 1.22;
      base.hueShiftDeg = -6;
      break;
    case 'vignette-pulse':
      base.vignetteBoost = 24 + Math.round((Math.sin(localTime * 4) * 0.5 + 0.5) * 26);
      base.scale = 1.02 + Math.sin(localTime * 4) * 0.015;
      break;
  }

  return base;
}

export const TIMELINE_CLIP_EFFECTS: { id: TimelineClipEffect; label: string; badge: string }[] = [
  { id: 'none', label: 'None', badge: 'Off' },
  { id: 'zoom-in', label: 'Zoom In', badge: 'Zoom +' },
  { id: 'zoom-out', label: 'Zoom Out', badge: 'Zoom −' },
  { id: 'shake', label: 'Camera Shake', badge: 'Shake' },
  { id: 'flash', label: 'Flash Cut', badge: 'Flash' },
  { id: 'glitch', label: 'Cyber Glitch', badge: 'Glitch' },
  { id: 'blur-in', label: 'Focus Blur In', badge: 'Blur In' },
  { id: 'warm-glow', label: 'Warm Glow', badge: 'Glow' },
  { id: 'vignette-pulse', label: 'Pulse Vignette', badge: 'Pulse' },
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

