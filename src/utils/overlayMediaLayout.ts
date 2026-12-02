import type { OverlayMediaClip } from '../types/studio';

export interface OverlayBoxPct {
  widthPct: number;
  heightPct: number;
}

export interface OverlayPixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MIN_OVERLAY_PCT = 10;
export const MAX_OVERLAY_PCT = 100;

function clampPct(v: number): number {
  if (!Number.isFinite(v)) return 44;
  return Math.round(Math.max(MIN_OVERLAY_PCT, Math.min(MAX_OVERLAY_PCT, v)) * 10) / 10;
}

/**
 * Returns the natural aspect ratio (width / height) of an overlay media item,
 * defaulting to 16:9 when natural dimensions haven't loaded yet.
 */
export function getMediaAspectRatio(naturalWidth?: number, naturalHeight?: number): number {
  if (
    typeof naturalWidth === 'number' &&
    typeof naturalHeight === 'number' &&
    naturalWidth > 0 &&
    naturalHeight > 0
  ) {
    return naturalWidth / naturalHeight;
  }
  return 16 / 9;
}

/**
 * Formats a clean human-readable aspect ratio label (e.g. "16:9", "9:16", "1:1", "4:3").
 */
export function formatAspectRatioLabel(naturalWidth?: number, naturalHeight?: number): string {
  if (!naturalWidth || !naturalHeight || naturalWidth <= 0 || naturalHeight <= 0) {
    return '16:9';
  }
  const r = naturalWidth / naturalHeight;
  const presets: Array<[number, string]> = [
    [16 / 9, '16:9'],
    [9 / 16, '9:16'],
    [4 / 5, '4:5'],
    [5 / 4, '5:4'],
    [4 / 3, '4:3'],
    [3 / 4, '3:4'],
    [1, '1:1'],
    [21 / 9, '21:9'],
    [3 / 2, '3:2'],
    [2 / 3, '2:3'],
  ];
  for (const [val, label] of presets) {
    if (Math.abs(r - val) < 0.04) return label;
  }
  return r >= 1 ? `${r.toFixed(2)}:1` : `1:${(1 / r).toFixed(2)}`;
}

/**
 * Computes the initial `{ widthPct, heightPct }` for a newly inserted overlay media clip
 * inside a stage with aspect ratio `stageRatio` (`stageW / stageH`), preserving the media's
 * exact native resolution aspect ratio and capping so it fits comfortably inside the stage.
 *
 * Math:
 *   boxPixelW = (widthPct / 100) * stageW
 *   boxPixelH = (heightPct / 100) * stageH
 *   boxPixelW / boxPixelH = mediaRatio
 *   => heightPct = widthPct * (stageRatio / mediaRatio)
 */
export function computeInitialOverlayBox(
  naturalWidth: number | undefined,
  naturalHeight: number | undefined,
  stageRatio: number,
  preferredWidthPct = 56
): OverlayBoxPct {
  const safeStageRatio = Number.isFinite(stageRatio) && stageRatio > 0 ? stageRatio : 9 / 16;
  const mediaRatio = getMediaAspectRatio(naturalWidth, naturalHeight);
  const ratioFactor = safeStageRatio / mediaRatio;

  let widthPct = Math.max(20, Math.min(84, preferredWidthPct));
  let heightPct = widthPct * ratioFactor;

  // For tall vertical media inside a wider stage, cap heightPct to 72% and derive widthPct
  if (heightPct > 72) {
    heightPct = 72;
    widthPct = heightPct / ratioFactor;
  }
  // Ensure neither dimension drops below minimum visible size
  if (widthPct < 18) {
    widthPct = 18;
    heightPct = Math.min(MAX_OVERLAY_PCT, widthPct * ratioFactor);
  }
  if (heightPct < 14) {
    heightPct = 14;
    widthPct = Math.min(MAX_OVERLAY_PCT, heightPct / ratioFactor);
  }

  return {
    widthPct: clampPct(widthPct),
    heightPct: clampPct(heightPct),
  };
}

/**
 * Resolves the effective `heightPct` for a clip, deriving it cleanly from its natural resolution
 * when legacy clips do not yet have an explicit `heightPct`.
 */
export function resolveOverlayHeightPct(
  clip: Pick<OverlayMediaClip, 'widthPct' | 'heightPct' | 'naturalWidth' | 'naturalHeight'>,
  stageRatio: number
): number {
  if (typeof clip.heightPct === 'number' && Number.isFinite(clip.heightPct) && clip.heightPct > 0) {
    return clampPct(clip.heightPct);
  }
  const safeStageRatio = Number.isFinite(stageRatio) && stageRatio > 0 ? stageRatio : 9 / 16;
  const mediaRatio = getMediaAspectRatio(clip.naturalWidth, clip.naturalHeight);
  return clampPct(clip.widthPct * (safeStageRatio / mediaRatio));
}

/**
 * Updates `widthPct` and, when `lockAspect` is active (default true), proportionally updates
 * `heightPct` according to the media's native resolution so it never distorts.
 */
export function resizeOverlayWidth(
  clip: Pick<OverlayMediaClip, 'widthPct' | 'heightPct' | 'naturalWidth' | 'naturalHeight' | 'lockAspect'>,
  nextWidthPct: number,
  stageRatio: number
): OverlayBoxPct {
  const safeStageRatio = Number.isFinite(stageRatio) && stageRatio > 0 ? stageRatio : 9 / 16;
  const locked = clip.lockAspect !== false;
  let widthPct = clampPct(nextWidthPct);

  if (!locked) {
    return {
      widthPct,
      heightPct: resolveOverlayHeightPct(clip, safeStageRatio),
    };
  }

  const mediaRatio = getMediaAspectRatio(clip.naturalWidth, clip.naturalHeight);
  const ratioFactor = safeStageRatio / mediaRatio;
  let heightPct = widthPct * ratioFactor;

  if (heightPct > MAX_OVERLAY_PCT) {
    heightPct = MAX_OVERLAY_PCT;
    widthPct = heightPct / ratioFactor;
  } else if (heightPct < MIN_OVERLAY_PCT) {
    heightPct = MIN_OVERLAY_PCT;
    widthPct = heightPct / ratioFactor;
  }

  return {
    widthPct: clampPct(widthPct),
    heightPct: clampPct(heightPct),
  };
}

/**
 * Updates `heightPct` and, when `lockAspect` is active (default true), proportionally updates
 * `widthPct` according to the media's native resolution.
 */
export function resizeOverlayHeight(
  clip: Pick<OverlayMediaClip, 'widthPct' | 'heightPct' | 'naturalWidth' | 'naturalHeight' | 'lockAspect'>,
  nextHeightPct: number,
  stageRatio: number
): OverlayBoxPct {
  const safeStageRatio = Number.isFinite(stageRatio) && stageRatio > 0 ? stageRatio : 9 / 16;
  const locked = clip.lockAspect !== false;
  let heightPct = clampPct(nextHeightPct);

  if (!locked) {
    return {
      widthPct: clampPct(clip.widthPct),
      heightPct,
    };
  }

  const mediaRatio = getMediaAspectRatio(clip.naturalWidth, clip.naturalHeight);
  const ratioFactor = safeStageRatio / mediaRatio;
  let widthPct = heightPct / ratioFactor;

  if (widthPct > MAX_OVERLAY_PCT) {
    widthPct = MAX_OVERLAY_PCT;
    heightPct = widthPct * ratioFactor;
  } else if (widthPct < MIN_OVERLAY_PCT) {
    widthPct = MIN_OVERLAY_PCT;
    heightPct = widthPct * ratioFactor;
  }

  return {
    widthPct: clampPct(widthPct),
    heightPct: clampPct(heightPct),
  };
}

/**
 * Uniformly scales an overlay clip from a 10..100 "Size" slider, preserving its current
 * aspect ratio (or native ratio when locked) without exceeding 100% of stage bounds.
 */
export function scaleOverlayUniform(
  clip: Pick<OverlayMediaClip, 'widthPct' | 'heightPct' | 'naturalWidth' | 'naturalHeight' | 'lockAspect'>,
  sizePct: number,
  stageRatio: number
): OverlayBoxPct {
  const safeStageRatio = Number.isFinite(stageRatio) && stageRatio > 0 ? stageRatio : 9 / 16;
  const target = clampPct(sizePct);
  const locked = clip.lockAspect !== false;

  const boxRatioFactor = locked
    ? safeStageRatio / getMediaAspectRatio(clip.naturalWidth, clip.naturalHeight)
    : resolveOverlayHeightPct(clip, safeStageRatio) / Math.max(1, clip.widthPct);

  // Interpret `target` as percentage of the limiting axis (whichever hits 100% first)
  if (boxRatioFactor <= 1) {
    // Width is limiting axis
    const widthPct = target;
    const heightPct = widthPct * boxRatioFactor;
    return { widthPct: clampPct(widthPct), heightPct: clampPct(heightPct) };
  }
  // Height is limiting axis
  const heightPct = target;
  const widthPct = heightPct / boxRatioFactor;
  return { widthPct: clampPct(widthPct), heightPct: clampPct(heightPct) };
}

/**
 * Returns the current uniform Size slider value (10..100) representing the larger axis fraction.
 */
export function getOverlayUniformSizePct(
  clip: Pick<OverlayMediaClip, 'widthPct' | 'heightPct' | 'naturalWidth' | 'naturalHeight'>,
  stageRatio: number
): number {
  const h = resolveOverlayHeightPct(clip, stageRatio);
  return Math.round(Math.max(clip.widthPct, h));
}

/**
 * Computes exact pixel bounding rect inside `(stageW, stageH)` for both live preview & export.
 */
export function computeOverlayPixelRect(
  clip: Pick<OverlayMediaClip, 'x' | 'y' | 'widthPct' | 'heightPct' | 'naturalWidth' | 'naturalHeight' | 'fitMode'>,
  stageW: number,
  stageH: number
): OverlayPixelRect {
  if (clip.fitMode === 'cover') {
    return { x: 0, y: 0, width: stageW, height: stageH };
  }
  const stageRatio = stageW / Math.max(1, stageH);
  const wPct = clampPct(clip.widthPct);
  const hPct = resolveOverlayHeightPct(clip, stageRatio);
  const width = (wPct / 100) * stageW;
  const height = (hPct / 100) * stageH;
  const x = (clip.x / 100) * stageW - width / 2;
  const y = (clip.y / 100) * stageH - height / 2;
  return { x, y, width, height };
}
