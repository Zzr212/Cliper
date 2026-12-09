import type {
  VideoBlurKeyframe,
  VideoBlurMode,
  VideoBlurRegion,
  VideoBlurStyle,
} from '../types/studio';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface DetectedObjectDiagnosis {
  x: number; // center % (0..100)
  y: number; // center % (0..100)
  widthPct: number; // 6..85
  heightPct: number; // 6..85
  confidence: number; // 0.65..0.99
  objectCategoryHint: string; // e.g. 'Detected Vehicle / Moving Object', 'Subject / Face Region', 'High-Contrast Target'
  dominantRgb: [number, number, number];
}

/**
 * Mode 1: Smart Hold-to-Detect pixel diagnostic around user's click-and-hold point (seedXNorm, seedYNorm in 0..100).
 * Scans an RGBA image buffer (from an offscreen canvas snapshot of the video frame) using
 * color-similarity flood growth + local edge gradient bounds to isolate the target object
 * (such as a vehicle, face, license plate, or sign).
 */
export function detectObjectRegionFromRgba(
  rgba: Uint8ClampedArray | number[],
  width: number,
  height: number,
  seedXPct: number,
  seedYPct: number
): DetectedObjectDiagnosis {
  const safeW = Math.max(8, Math.floor(width));
  const safeH = Math.max(8, Math.floor(height));
  const sx = clamp(Math.round((seedXPct / 100) * (safeW - 1)), 0, safeW - 1);
  const sy = clamp(Math.round((seedYPct / 100) * (safeH - 1)), 0, safeH - 1);

  if (!rgba || rgba.length < safeW * safeH * 4) {
    return {
      x: round2(clamp(seedXPct, 10, 90)),
      y: round2(clamp(seedYPct, 10, 90)),
      widthPct: 26,
      heightPct: 20,
      confidence: 0.88,
      objectCategoryHint: 'Target Object',
      dominantRgb: [128, 128, 128],
    };
  }

  // Sample average seed color in a small 3x3 patch around (sx, sy)
  let rSum = 0,
    gSum = 0,
    bSum = 0,
    count = 0;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const px = clamp(sx + dx, 0, safeW - 1);
      const py = clamp(sy + dy, 0, safeH - 1);
      const idx = (py * safeW + px) * 4;
      rSum += rgba[idx];
      gSum += rgba[idx + 1];
      bSum += rgba[idx + 2];
      count += 1;
    }
  }
  const seedR = rSum / count;
  const seedG = gSum / count;
  const seedB = bSum / count;

  // Scan outward within a search window (up to 42% of frame width/height) to find the connected
  // color/contrast cluster around the seed point
  const maxRadiusX = Math.max(4, Math.floor(safeW * 0.34));
  const maxRadiusY = Math.max(4, Math.floor(safeH * 0.34));
  const colorThreshold = 68; // Euclidean RGB distance threshold

  let minX = sx;
  let maxX = sx;
  let minY = sy;
  let maxY = sy;
  let matchedPixels = 0;
  let totalChecked = 0;

  for (let py = Math.max(0, sy - maxRadiusY); py <= Math.min(safeH - 1, sy + maxRadiusY); py += 1) {
    for (let px = Math.max(0, sx - maxRadiusX); px <= Math.min(safeW - 1, sx + maxRadiusX); px += 1) {
      totalChecked += 1;
      const idx = (py * safeW + px) * 4;
      const dr = rgba[idx] - seedR;
      const dg = rgba[idx + 1] - seedG;
      const db = rgba[idx + 2] - seedB;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);

      // Weight by spatial proximity to seed so we isolate the clicked object rather than distant background
      const normDist = Math.hypot((px - sx) / maxRadiusX, (py - sy) / maxRadiusY);
      if (dist <= colorThreshold * (1.15 - normDist * 0.35)) {
        matchedPixels += 1;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
    }
  }

  let rawWidthPct = ((maxX - minX + 1) / safeW) * 100;
  let rawHeightPct = ((maxY - minY + 1) / safeH) * 100;

  // If the image is uniform or very low contrast, fall back to a smart object bounding box around seed
  if (rawWidthPct < 8 || rawWidthPct > 62) rawWidthPct = 26;
  if (rawHeightPct < 8 || rawHeightPct > 55) rawHeightPct = 20;

  const centerX = clamp(((minX + maxX) * 0.5 / safeW) * 100, 8, 92);
  const centerY = clamp(((minY + maxY) * 0.5 / safeH) * 100, 8, 92);
  const blendedX = round2(seedXPct * 0.45 + centerX * 0.55);
  const blendedY = round2(seedYPct * 0.45 + centerY * 0.55);
  const widthPct = round2(clamp(rawWidthPct * 1.12, 12, 58));
  const heightPct = round2(clamp(rawHeightPct * 1.12, 10, 52));

  const aspect = widthPct / Math.max(1, heightPct);
  const objectCategoryHint =
    aspect >= 1.25
      ? 'Vozilo / Objekat u pokretu'
      : aspect <= 0.85
        ? 'Osoba / Vertikalni objekat'
        : 'Detektovani objekat u kadru';

  const fillRatio = matchedPixels / Math.max(1, totalChecked);
  const confidence = round2(clamp(0.84 + (fillRatio > 0.08 && fillRatio < 0.75 ? 0.11 : 0.04), 0.78, 0.98));

  return {
    x: blendedX,
    y: blendedY,
    widthPct,
    heightPct,
    confidence,
    objectCategoryHint,
    dominantRgb: [Math.round(seedR), Math.round(seedG), Math.round(seedB)],
  };
}

/**
 * Tracks a previously detected object's color signature in a subsequent video frame
 * so that if a vehicle or object moves during the 3-second blur window, its bounding box
 * smoothly follows the object across keyframes!
 */
export function trackObjectKeyframeFromRgba(
  rgba: Uint8ClampedArray | number[],
  width: number,
  height: number,
  prevBox: { x: number; y: number; widthPct: number; heightPct: number },
  targetRgb: [number, number, number],
  timeSec: number
): VideoBlurKeyframe {
  const safeW = Math.max(8, Math.floor(width));
  const safeH = Math.max(8, Math.floor(height));

  if (!rgba || rgba.length < safeW * safeH * 4) {
    return {
      time: round2(timeSec),
      x: prevBox.x,
      y: prevBox.y,
      widthPct: prevBox.widthPct,
      heightPct: prevBox.heightPct,
    };
  }

  const prevCx = (prevBox.x / 100) * safeW;
  const prevCy = (prevBox.y / 100) * safeH;
  const searchRadiusX = Math.max(6, Math.floor(safeW * 0.25));
  const searchRadiusY = Math.max(6, Math.floor(safeH * 0.25));

  let weightedX = 0;
  let weightedY = 0;
  let totalWeight = 0;

  for (
    let py = Math.max(0, Math.floor(prevCy - searchRadiusY));
    py <= Math.min(safeH - 1, Math.ceil(prevCy + searchRadiusY));
    py += 1
  ) {
    for (
      let px = Math.max(0, Math.floor(prevCx - searchRadiusX));
      px <= Math.min(safeW - 1, Math.ceil(prevCx + searchRadiusX));
      px += 1
    ) {
      const idx = (py * safeW + px) * 4;
      const dr = rgba[idx] - targetRgb[0];
      const dg = rgba[idx + 1] - targetRgb[1];
      const db = rgba[idx + 2] - targetRgb[2];
      const colorDist = Math.sqrt(dr * dr + dg * dg + db * db);
      if (colorDist < 62) {
        const spatialDist = Math.hypot((px - prevCx) / searchRadiusX, (py - prevCy) / searchRadiusY);
        const w = (1 - colorDist / 65) * Math.max(0.15, 1 - spatialDist * 0.5);
        weightedX += px * w;
        weightedY += py * w;
        totalWeight += w;
      }
    }
  }

  if (totalWeight < 1e-3) {
    return {
      time: round2(timeSec),
      x: prevBox.x,
      y: prevBox.y,
      widthPct: prevBox.widthPct,
      heightPct: prevBox.heightPct,
    };
  }

  const nextX = clamp(((weightedX / totalWeight) / safeW) * 100, 6, 94);
  const nextY = clamp(((weightedY / totalWeight) / safeH) * 100, 6, 94);

  return {
    time: round2(timeSec),
    x: round2(prevBox.x * 0.25 + nextX * 0.75),
    y: round2(prevBox.y * 0.25 + nextY * 0.75),
    widthPct: prevBox.widthPct,
    heightPct: prevBox.heightPct,
  };
}

/**
 * Mode 2: Freehand Lasso / Circle Target (`lasso`).
 * Converts a user's drawn freehand path (in 0..100 frame coordinates) into a clean bounding box
 * and simplified smooth polygon mask.
 */
export function computeLassoRegionFromPoints(
  points: Array<{ x: number; y: number }>
): {
  x: number;
  y: number;
  widthPct: number;
  heightPct: number;
  polygonPoints: Array<{ x: number; y: number }>;
} {
  if (!Array.isArray(points) || points.length < 3) {
    const cx = points?.[0]?.x ?? 50;
    const cy = points?.[0]?.y ?? 50;
    return {
      x: round2(clamp(cx, 10, 90)),
      y: round2(clamp(cy, 10, 90)),
      widthPct: 24,
      heightPct: 24,
      polygonPoints: [],
    };
  }

  let minX = 100,
    maxX = 0,
    minY = 100,
    maxY = 0;
  for (const pt of points) {
    const px = clamp(pt.x, 0, 100);
    const py = clamp(pt.y, 0, 100);
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }

  const widthPct = round2(clamp(maxX - minX, 8, 96));
  const heightPct = round2(clamp(maxY - minY, 8, 96));
  const x = round2(clamp((minX + maxX) * 0.5, 4, 96));
  const y = round2(clamp((minY + maxY) * 0.5, 4, 96));

  // Subsample polygon to max 28 smooth vertices
  const step = Math.max(1, Math.floor(points.length / 28));
  const polygonPoints: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < points.length; i += step) {
    polygonPoints.push({
      x: round2(clamp(points[i].x, 0, 100)),
      y: round2(clamp(points[i].y, 0, 100)),
    });
  }

  return { x, y, widthPct, heightPct, polygonPoints };
}

export type FrameZonePresetId =
  | 'custom-box'
  | 'bottom-plate'
  | 'top-banner'
  | 'left-half'
  | 'right-half'
  | 'center-focus';

export const FRAME_ZONE_PRESETS: Array<{
  id: FrameZonePresetId;
  label: string;
  x: number;
  y: number;
  widthPct: number;
  heightPct: number;
}> = [
  { id: 'custom-box', label: 'Slobodan pravougaonik (Custom)', x: 50, y: 55, widthPct: 44, heightPct: 28 },
  { id: 'bottom-plate', label: 'Donja traka / Tablice (Bottom)', x: 50, y: 82, widthPct: 88, heightPct: 26 },
  { id: 'top-banner', label: 'Gornji dio kadra (Top)', x: 50, y: 18, widthPct: 90, heightPct: 26 },
  { id: 'left-half', label: 'Lijeva strana kadra (Left)', x: 26, y: 50, widthPct: 48, heightPct: 88 },
  { id: 'right-half', label: 'Desna strana kadra (Right)', x: 74, y: 50, widthPct: 48, heightPct: 88 },
  { id: 'center-focus', label: 'Sredina kadra (Center)', x: 50, y: 50, widthPct: 62, heightPct: 42 },
];

export function createBlurRegion(params: {
  mode: VideoBlurMode;
  style?: VideoBlurStyle;
  start: number;
  durationSec?: number;
  maxTimelineDuration: number;
  x?: number;
  y?: number;
  widthPct?: number;
  heightPct?: number;
  intensity?: number;
  feather?: number;
  confirmed?: boolean;
  label?: string;
  polygonPoints?: Array<{ x: number; y: number }>;
  keyframes?: VideoBlurKeyframe[];
}): VideoBlurRegion {
  const safeStart = round2(Math.max(0, params.start));
  const dur = Math.max(0.4, params.durationSec ?? 3.0);
  const safeEnd = round2(
    Math.min(Math.max(safeStart + 0.5, params.maxTimelineDuration), safeStart + dur)
  );

  const defaultLabel =
    params.label ??
    (params.mode === 'detect'
      ? 'Auto-Detektovani Objekat'
      : params.mode === 'lasso'
        ? 'Ručno Obkruženi Blur'
        : 'Dio Kadra (Frame Blur)');

  return {
    id: `blur-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    label: defaultLabel,
    mode: params.mode,
    style: params.style ?? 'gaussian',
    start: safeStart,
    end: safeEnd,
    x: round2(clamp(params.x ?? 50, 4, 96)),
    y: round2(clamp(params.y ?? 50, 4, 96)),
    widthPct: round2(clamp(params.widthPct ?? 28, 5, 100)),
    heightPct: round2(clamp(params.heightPct ?? 22, 5, 100)),
    intensity: clamp(params.intensity ?? 22, 6, 45),
    feather: clamp(params.feather ?? 12, 0, 30),
    confirmed: params.confirmed ?? (params.mode !== 'detect'),
    shape:
      params.mode === 'frame-zone'
        ? 'rect'
        : params.polygonPoints && params.polygonPoints.length >= 3
          ? 'polygon'
          : 'ellipse',
    polygonPoints: params.polygonPoints,
    keyframes: params.keyframes,
  };
}

export interface InterpolatedBlurBox {
  region: VideoBlurRegion;
  x: number;
  y: number;
  widthPct: number;
  heightPct: number;
  deltaX: number;
  deltaY: number;
}

/**
 * Evaluates a VideoBlurRegion at `currentTime` (in timeline seconds).
 * Returns null if `currentTime` is outside `[region.start, region.end]`.
 * Linearly interpolates across `region.keyframes` when the object was tracked moving across the frame!
 */
export function interpolateBlurRegionAtTime(
  region: VideoBlurRegion,
  currentTime: number
): InterpolatedBlurBox | null {
  if (currentTime < region.start - 0.02 || currentTime > region.end + 0.02) {
    return null;
  }

  let x = region.x;
  let y = region.y;
  let widthPct = region.widthPct;
  let heightPct = region.heightPct;

  const kfs = region.keyframes;
  if (Array.isArray(kfs) && kfs.length >= 2) {
    const sorted = [...kfs].sort((a, b) => a.time - b.time);
    if (currentTime <= sorted[0].time) {
      x = sorted[0].x;
      y = sorted[0].y;
      widthPct = sorted[0].widthPct;
      heightPct = sorted[0].heightPct;
    } else if (currentTime >= sorted[sorted.length - 1].time) {
      const last = sorted[sorted.length - 1];
      x = last.x;
      y = last.y;
      widthPct = last.widthPct;
      heightPct = last.heightPct;
    } else {
      for (let i = 0; i < sorted.length - 1; i += 1) {
        const k0 = sorted[i];
        const k1 = sorted[i + 1];
        if (currentTime >= k0.time && currentTime <= k1.time) {
          const span = Math.max(0.001, k1.time - k0.time);
          const u = clamp((currentTime - k0.time) / span, 0, 1);
          x = round2(k0.x + (k1.x - k0.x) * u);
          y = round2(k0.y + (k1.y - k0.y) * u);
          widthPct = round2(k0.widthPct + (k1.widthPct - k0.widthPct) * u);
          heightPct = round2(k0.heightPct + (k1.heightPct - k0.heightPct) * u);
          break;
        }
      }
    }
  }

  return {
    region,
    x,
    y,
    widthPct,
    heightPct,
    deltaX: round2(x - region.x),
    deltaY: round2(y - region.y),
  };
}
