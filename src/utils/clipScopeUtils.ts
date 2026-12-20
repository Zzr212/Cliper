import { DEFAULT_VIDEO_EDIT } from '../data/videoFilters';
import type {
  CaptionPosition,
  KenBurnsMode,
  VideoEditSettings,
  VideoTimelineClip,
} from '../types/studio';

export type ClipEditScope = 'clip' | 'all';

export function countEditableVideoClips(clips: VideoTimelineClip[]): number {
  return clips.filter((c) => c.kind !== 'outro').length;
}

export function isTimelineSplit(clips: VideoTimelineClip[]): boolean {
  return countEditableVideoClips(clips) > 1;
}

export function resolveEffectiveClipEdit(
  globalEdit: VideoEditSettings,
  clip?: VideoTimelineClip | null
): VideoEditSettings {
  const base: VideoEditSettings = {
    ...DEFAULT_VIDEO_EDIT,
    ...globalEdit,
  };
  if (!clip || clip.kind === 'outro' || !clip.edit) {
    return base;
  }
  return {
    ...base,
    ...clip.edit,
  };
}

export function resolveEffectiveCaptionPosition(
  globalPosition: CaptionPosition,
  clip?: VideoTimelineClip | null
): CaptionPosition {
  if (!clip || clip.kind === 'outro' || !clip.captionPosition) {
    return globalPosition;
  }
  return {
    ...globalPosition,
    ...clip.captionPosition,
  };
}

export function applyEditChangeWithScope(params: {
  clips: VideoTimelineClip[];
  targetClipId: string | null;
  globalEdit: VideoEditSettings;
  nextEdit: VideoEditSettings;
  scope: ClipEditScope;
}): { clips: VideoTimelineClip[]; globalEdit: VideoEditSettings } {
  const { clips, targetClipId, globalEdit, nextEdit, scope } = params;
  const splitActive = isTimelineSplit(clips);

  if (scope === 'all' || !splitActive || !targetClipId) {
    const cleanedClips = clips.map((c) => {
      if (c.kind === 'outro' || !c.edit) return c;
      const copy = { ...c };
      delete copy.edit;
      return copy;
    });
    return {
      clips: cleanedClips,
      globalEdit: { ...DEFAULT_VIDEO_EDIT, ...nextEdit },
    };
  }

  const targetExists = clips.some((c) => c.id === targetClipId && c.kind !== 'outro');
  if (!targetExists) {
    return {
      clips,
      globalEdit: { ...DEFAULT_VIDEO_EDIT, ...nextEdit },
    };
  }

  const updatedClips = clips.map((c) =>
    c.id === targetClipId
      ? {
          ...c,
          edit: { ...DEFAULT_VIDEO_EDIT, ...nextEdit },
        }
      : c
  );

  return {
    clips: updatedClips,
    globalEdit,
  };
}

export function applyCaptionPositionWithScope(params: {
  clips: VideoTimelineClip[];
  targetClipId: string | null;
  globalPosition: CaptionPosition;
  nextPosition: CaptionPosition;
  scope: ClipEditScope;
}): { clips: VideoTimelineClip[]; globalPosition: CaptionPosition } {
  const { clips, targetClipId, globalPosition, nextPosition, scope } = params;
  const splitActive = isTimelineSplit(clips);

  if (scope === 'all' || !splitActive || !targetClipId) {
    const cleanedClips = clips.map((c) => {
      if (c.kind === 'outro' || !c.captionPosition) return c;
      const copy = { ...c };
      delete copy.captionPosition;
      return copy;
    });
    return {
      clips: cleanedClips,
      globalPosition: { ...nextPosition },
    };
  }

  const targetExists = clips.some((c) => c.id === targetClipId && c.kind !== 'outro');
  if (!targetExists) {
    return {
      clips,
      globalPosition: { ...nextPosition },
    };
  }

  const updatedClips = clips.map((c) =>
    c.id === targetClipId
      ? {
          ...c,
          captionPosition: { ...nextPosition },
        }
      : c
  );

  return {
    clips: updatedClips,
    globalPosition,
  };
}

export interface KenBurnsFrameTransform {
  scaleMult: number;
  panXPctDelta: number;
  panYPctDelta: number;
}

/**
 * Computes smooth Ken Burns camera motion transform given progress [0..1] within a clip.
 */
export function computeKenBurnsTransform(
  mode: KenBurnsMode | undefined,
  progress01: number
): KenBurnsFrameTransform {
  const p = Math.max(0, Math.min(1, Number.isFinite(progress01) ? progress01 : 0));
  switch (mode) {
    case 'zoom-in':
      return {
        scaleMult: 1 + 0.16 * p,
        panXPctDelta: 0,
        panYPctDelta: 0,
      };
    case 'zoom-out':
      return {
        scaleMult: 1.16 - 0.16 * p,
        panXPctDelta: 0,
        panYPctDelta: 0,
      };
    case 'pan-left':
      return {
        scaleMult: 1.14,
        panXPctDelta: 5.5 - 11 * p,
        panYPctDelta: 0,
      };
    case 'pan-right':
      return {
        scaleMult: 1.14,
        panXPctDelta: -5.5 + 11 * p,
        panYPctDelta: 0,
      };
    default:
      return {
        scaleMult: 1,
        panXPctDelta: 0,
        panYPctDelta: 0,
      };
  }
}

/**
 * Computes clip-level smooth video fade-in / fade-out opacity multiplier [0..1].
 */
export function computeClipFadeOpacity(
  localTime: number,
  clipDuration: number,
  fadeInSec = 0,
  fadeOutSec = 0
): number {
  const dur = Math.max(0.1, clipDuration);
  const t = Math.max(0, Math.min(dur, localTime));
  let opacity = 1;
  if (fadeInSec > 0.02) {
    const effIn = Math.min(fadeInSec, dur * 0.48);
    if (t < effIn) {
      opacity = Math.min(opacity, Math.max(0, t / effIn));
    }
  }
  if (fadeOutSec > 0.02) {
    const effOut = Math.min(fadeOutSec, dur * 0.48);
    const rem = dur - t;
    if (rem < effOut) {
      opacity = Math.min(opacity, Math.max(0, rem / effOut));
    }
  }
  return Math.max(0, Math.min(1, opacity));
}

/**
 * Returns cinematic letterbox bar height as a percentage of frame height (0, 6.5, or 11.5%).
 */
export function getLetterboxBarPct(letterbox: 0 | 1 | 2 | undefined): number {
  if (letterbox === 1) return 6.5;
  if (letterbox === 2) return 11.5;
  return 0;
}
