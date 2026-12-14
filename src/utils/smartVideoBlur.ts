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
  objectCategoryHint: string;
  dominantRgb: [number, number, number];
}

export interface ObjectVisualTemplate {
  gridW: number;
  gridH: number;
  luma: Float32Array;
  chromaR: Float32Array;
  chromaB: Float32Array;
  boxWidthPct: number;
  boxHeightPct: number;
}

export interface NccTrackResult {
  keyframe: VideoBlurKeyframe;
  score: number;
  velocityX: number;
  velocityY: number;
}

/**
 * Computes luminance (0..255) and Sobel gradient edge magnitude arrays for an RGBA frame.
 */
function computeLumaAndSobel(
  rgba: Uint8ClampedArray | number[],
  width: number,
  height: number
): { luma: Float32Array; edge: Float32Array } {
  const n = width * height;
  const luma = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    luma[i] = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
  }

  const edge = new Float32Array(n);
  for (let y = 1; y < height - 1; y += 1) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += 1) {
      const tl = luma[row - width + x - 1];
      const tc = luma[row - width + x];
      const tr = luma[row - width + x + 1];
      const ml = luma[row + x - 1];
      const mr = luma[row + x + 1];
      const bl = luma[row + width + x - 1];
      const bc = luma[row + width + x];
      const br = luma[row + width + x + 1];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      edge[row + x] = Math.hypot(gx, gy) * 0.25;
    }
  }

  return { luma, edge };
}

/**
 * Mode 1: Smart Hold-to-Detect object segmentation around user's click-and-hold point.
 * Uses Sobel edge-barrier connected-component flood-fill + perceptual color distance +
 * quantile bounding-box tightening so vehicles (trucks, cars), people, faces, and license
 * plates are isolated accurately along real structural silhouettes instead of spilling into
 * asphalt/sky or falling back to a misplaced generic pill.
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
      x: round2(clamp(seedXPct, 8, 92)),
      y: round2(clamp(seedYPct, 8, 92)),
      widthPct: 22,
      heightPct: 18,
      confidence: 0.85,
      objectCategoryHint: 'Target Object',
      dominantRgb: [128, 128, 128],
    };
  }

  const { luma, edge } = computeLumaAndSobel(rgba, safeW, safeH);

  // 1. Sample 3x3 patch around seed to compute seed color & local contrast variance
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let lSum = 0;
  let count = 0;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const px = clamp(sx + dx, 0, safeW - 1);
      const py = clamp(sy + dy, 0, safeH - 1);
      const idx = (py * safeW + px) * 4;
      rSum += rgba[idx];
      gSum += rgba[idx + 1];
      bSum += rgba[idx + 2];
      lSum += luma[py * safeW + px];
      count += 1;
    }
  }
  const seedR = rSum / count;
  const seedG = gSum / count;
  const seedB = bSum / count;
  const seedL = lSum / count;

  // Estimate frame-wide edge scale (75th percentile of gradient) for adaptive edge-barrier threshold
  const edgeSamples: number[] = [];
  const step = Math.max(1, Math.floor((safeW * safeH) / 600));
  for (let i = 0; i < edge.length; i += step) {
    if (edge[i] > 1) edgeSamples.push(edge[i]);
  }
  edgeSamples.sort((a, b) => a - b);
  const p75Edge = edgeSamples.length > 0 ? edgeSamples[Math.floor(edgeSamples.length * 0.78)] : 28;
  const edgeBarrier = clamp(p75Edge * 1.15, 22, 72);

  // 2. Bounded 4-neighbor BFS flood-fill starting from (sx, sy)
  // Stops at strong structural edges OR significant perceptual color jump from seed/neighbor
  const maxRx = Math.max(6, Math.floor(safeW * 0.42));
  const maxRy = Math.max(6, Math.floor(safeH * 0.44));
  const minBoundX = Math.max(0, sx - maxRx);
  const maxBoundX = Math.min(safeW - 1, sx + maxRx);
  const minBoundY = Math.max(0, sy - maxRy);
  const maxBoundY = Math.min(safeH - 1, sy + maxRy);

  const visited = new Uint8Array(safeW * safeH);
  const queueX = new Int16Array(safeW * safeH);
  const queueY = new Int16Array(safeW * safeH);
  let head = 0;
  let tail = 0;

  const xs: number[] = [];
  const ys: number[] = [];
  let regionRSum = 0;
  let regionGSum = 0;
  let regionBSum = 0;

  const seedOffset = sy * safeW + sx;
  visited[seedOffset] = 1;
  queueX[tail] = sx;
  queueY[tail] = sy;
  tail += 1;

  const perceptualColorDist = (r1: number, g1: number, b1: number, r2: number, g2: number, b2: number) => {
    const rMean = (r1 + r2) * 0.5;
    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;
    return Math.sqrt(
      (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
    );
  };

  // Max pixels an object can claim before we assume it leaked into background (36% of frame)
  const maxRegionPixels = Math.max(24, Math.floor(safeW * safeH * 0.36));

  while (head < tail && xs.length < maxRegionPixels) {
    const cx = queueX[head];
    const cy = queueY[head];
    head += 1;

    const cIdx = (cy * safeW + cx) * 4;
    const cr = rgba[cIdx];
    const cg = rgba[cIdx + 1];
    const cb = rgba[cIdx + 2];

    xs.push(cx);
    ys.push(cy);
    regionRSum += cr;
    regionGSum += cg;
    regionBSum += cb;

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let d = 0; d < 4; d += 1) {
      const nx = cx + dirs[d][0];
      const ny = cy + dirs[d][1];
      if (nx < minBoundX || nx > maxBoundX || ny < minBoundY || ny > maxBoundY) continue;
      const nPos = ny * safeW + nx;
      if (visited[nPos]) continue;

      const nIdx = nPos * 4;
      const nr = rgba[nIdx];
      const ng = rgba[nIdx + 1];
      const nb = rgba[nIdx + 2];

      const distSeed = perceptualColorDist(nr, ng, nb, seedR, seedG, seedB);
      const distNeighbor = perceptualColorDist(nr, ng, nb, cr, cg, cb);
      const edgeMag = edge[nPos];

      // Allow crossing minor internal texture (e.g., truck grille slats or clothing folds)
      // when pixel still matches seed color closely, but stop sharply at external silhouettes
      const withinSeed = distSeed <= 118;
      const smoothStep = distNeighbor <= 56 && edgeMag < edgeBarrier;
      const closeTexture = distSeed <= 72 && edgeMag < edgeBarrier * 1.45;

      if (withinSeed && (smoothStep || closeTexture)) {
        visited[nPos] = 1;
        queueX[tail] = nx;
        queueY[tail] = ny;
        tail += 1;
      }
    }
  }

  // 3. Also run a tight local edge-enclosed box refinement if flood-fill was too tiny
  // (e.g., user tapped a sharp badge/headlight/logo on a multi-colored vehicle/person)
  let boxMinX = sx;
  let boxMaxX = sx;
  let boxMinY = sy;
  let boxMaxY = sy;

  const floodedWell = xs.length >= Math.max(10, Math.floor(safeW * safeH * 0.004));
  const leaked = xs.length >= maxRegionPixels;

  if (floodedWell && !leaked) {
    xs.sort((a, b) => a - b);
    ys.sort((a, b) => a - b);
    // Trim extreme 3% outlier wisps so thin shadows/lines don't stretch the box
    const loIdx = Math.floor(xs.length * 0.03);
    const hiIdx = Math.max(loIdx, Math.floor(xs.length * 0.97) - 1);
    boxMinX = xs[loIdx];
    boxMaxX = xs[hiIdx];
    boxMinY = ys[loIdx];
    boxMaxY = ys[hiIdx];
  } else {
    // Ray-cast outward in 4 directions until hitting a strong edge silhouette or contrast shift
    const castLimitX = Math.max(4, Math.floor(safeW * 0.24));
    const castLimitY = Math.max(4, Math.floor(safeH * 0.24));
    const rayStop = (px: number, py: number) => {
      const pos = py * safeW + px;
      const dl = Math.abs(luma[pos] - seedL);
      return edge[pos] > edgeBarrier * 1.1 && dl > 24;
    };

    let left = sx;
    for (let dx = 1; dx <= castLimitX && sx - dx >= 0; dx += 1) {
      left = sx - dx;
      if (dx > 2 && rayStop(left, sy)) break;
    }
    let right = sx;
    for (let dx = 1; dx <= castLimitX && sx + dx < safeW; dx += 1) {
      right = sx + dx;
      if (dx > 2 && rayStop(right, sy)) break;
    }
    let top = sy;
    for (let dy = 1; dy <= castLimitY && sy - dy >= 0; dy += 1) {
      top = sy - dy;
      if (dy > 2 && rayStop(sx, top)) break;
    }
    let bottom = sy;
    for (let dy = 1; dy <= castLimitY && sy + dy < safeH; dy += 1) {
      bottom = sy + dy;
      if (dy > 2 && rayStop(sx, bottom)) break;
    }
    boxMinX = left;
    boxMaxX = right;
    boxMinY = top;
    boxMaxY = bottom;
  }

  const rawWidthPct = ((boxMaxX - boxMinX + 1) / safeW) * 100;
  const rawHeightPct = ((boxMaxY - boxMinY + 1) / safeH) * 100;

  // Keep slight comfortable padding (+8%) around detected object silhouette
  const widthPct = round2(clamp(rawWidthPct * 1.08, 7, 74));
  const heightPct = round2(clamp(rawHeightPct * 1.08, 7, 72));

  const detectedCx = ((boxMinX + boxMaxX) * 0.5 / Math.max(1, safeW - 1)) * 100;
  const detectedCy = ((boxMinY + boxMaxY) * 0.5 / Math.max(1, safeH - 1)) * 100;

  // Anchor tightly to detected object centroid while keeping the clicked point inside the box
  const halfW = widthPct * 0.5;
  const halfH = heightPct * 0.5;
  const x = round2(
    clamp(
      clamp(detectedCx, seedXPct - halfW * 0.78, seedXPct + halfW * 0.78),
      Math.max(4, halfW * 0.5),
      Math.min(96, 100 - halfW * 0.5)
    )
  );
  const y = round2(
    clamp(
      clamp(detectedCy, seedYPct - halfH * 0.78, seedYPct + halfH * 0.78),
      Math.max(4, halfH * 0.5),
      Math.min(96, 100 - halfH * 0.5)
    )
  );

  const aspect = widthPct / Math.max(1, heightPct);
  const areaPct = (widthPct * heightPct) / 100;
  let objectCategoryHint = 'Detected Object';
  if (aspect >= 2.0 && areaPct < 14) {
    objectCategoryHint = 'License Plate / Sign';
  } else if (aspect >= 1.2) {
    objectCategoryHint = 'Vehicle / Horizontal Subject';
  } else if (aspect <= 0.82 && heightPct >= 22) {
    objectCategoryHint = 'Person / Standing Subject';
  } else if (areaPct <= 12) {
    objectCategoryHint = 'Face / Compact Object';
  } else {
    objectCategoryHint = 'Vehicle / Subject in Frame';
  }

  const avgR = xs.length > 0 ? Math.round(regionRSum / xs.length) : Math.round(seedR);
  const avgG = xs.length > 0 ? Math.round(regionGSum / xs.length) : Math.round(seedG);
  const avgB = xs.length > 0 ? Math.round(regionBSum / xs.length) : Math.round(seedB);

  const confidence = round2(
    clamp(floodedWell && !leaked ? 0.91 + Math.min(0.07, xs.length / (safeW * safeH)) : 0.82, 0.78, 0.98)
  );

  return {
    x,
    y,
    widthPct,
    heightPct,
    confidence,
    objectCategoryHint,
    dominantRgb: [avgR, avgG, avgB],
  };
}

/**
 * Extracts a normalized 14x14 visual patch template (luma + chroma) from a video frame
 * inside the selected blur bounding box so Normalized Cross-Correlation (NCC) can track
 * the exact object structure across subsequent frames even on complex backgrounds!
 */
export function extractObjectTemplateFromRgba(
  rgba: Uint8ClampedArray | number[],
  width: number,
  height: number,
  box: { x: number; y: number; widthPct: number; heightPct: number },
  gridW = 14,
  gridH = 14
): ObjectVisualTemplate | null {
  const safeW = Math.max(8, Math.floor(width));
  const safeH = Math.max(8, Math.floor(height));
  if (!rgba || rgba.length < safeW * safeH * 4) return null;

  const n = gridW * gridH;
  const luma = new Float32Array(n);
  const chromaR = new Float32Array(n);
  const chromaB = new Float32Array(n);

  const x0 = ((box.x - box.widthPct * 0.46) / 100) * (safeW - 1);
  const y0 = ((box.y - box.heightPct * 0.46) / 100) * (safeH - 1);
  const spanW = Math.max(2, (box.widthPct * 0.92 / 100) * (safeW - 1));
  const spanH = Math.max(2, (box.heightPct * 0.92 / 100) * (safeH - 1));

  for (let gy = 0; gy < gridH; gy += 1) {
    const py = clamp(Math.round(y0 + (gy / Math.max(1, gridH - 1)) * spanH), 0, safeH - 1);
    for (let gx = 0; gx < gridW; gx += 1) {
      const px = clamp(Math.round(x0 + (gx / Math.max(1, gridW - 1)) * spanW), 0, safeW - 1);
      const o = (py * safeW + px) * 4;
      const r = rgba[o];
      const g = rgba[o + 1];
      const b = rgba[o + 2];
      const yVal = 0.299 * r + 0.587 * g + 0.114 * b;
      const i = gy * gridW + gx;
      luma[i] = yVal;
      chromaR[i] = r - yVal;
      chromaB[i] = b - yVal;
    }
  }

  return {
    gridW,
    gridH,
    luma,
    chromaR,
    chromaB,
    boxWidthPct: box.widthPct,
    boxHeightPct: box.heightPct,
  };
}

function scorePatchAt(
  rgba: Uint8ClampedArray | number[],
  width: number,
  height: number,
  cxPx: number,
  cyPx: number,
  spanW: number,
  spanH: number,
  template: ObjectVisualTemplate
): number {
  const { gridW, gridH, luma: tL, chromaR: tR, chromaB: tB } = template;
  const n = gridW * gridH;
  const x0 = cxPx - spanW * 0.5;
  const y0 = cyPx - spanH * 0.5;

  // Compute zero-mean Normalized Cross-Correlation on luma + SAD chroma similarity
  let sumT = 0;
  let sumC = 0;
  let chromaAbsErr = 0;
  const cL = new Float32Array(n);

  for (let gy = 0; gy < gridH; gy += 1) {
    const py = clamp(Math.round(y0 + (gy / Math.max(1, gridH - 1)) * spanH), 0, height - 1);
    for (let gx = 0; gx < gridW; gx += 1) {
      const px = clamp(Math.round(x0 + (gx / Math.max(1, gridW - 1)) * spanW), 0, width - 1);
      const o = (py * width + px) * 4;
      const r = rgba[o];
      const g = rgba[o + 1];
      const b = rgba[o + 2];
      const yVal = 0.299 * r + 0.587 * g + 0.114 * b;
      const i = gy * gridW + gx;
      cL[i] = yVal;
      sumT += tL[i];
      sumC += yVal;
      chromaAbsErr += Math.abs((r - yVal) - tR[i]) + Math.abs((b - yVal) - tB[i]);
    }
  }

  const meanT = sumT / n;
  const meanC = sumC / n;

  let num = 0;
  let denT = 0;
  let denC = 0;
  let lumaAbsErr = 0;
  for (let i = 0; i < n; i += 1) {
    const dt = tL[i] - meanT;
    const dc = cL[i] - meanC;
    num += dt * dc;
    denT += dt * dt;
    denC += dc * dc;
    lumaAbsErr += Math.abs(cL[i] - tL[i]);
  }

  const ncc = denT > 1e-2 && denC > 1e-2 ? num / Math.sqrt(denT * denC) : 0;
  const lumaSim = 1 - Math.min(1, lumaAbsErr / (n * 110));
  const chromaSim = 1 - Math.min(1, chromaAbsErr / (n * 180));

  // Weighted blend: structure (NCC) + brightness stability + color signature
  return ncc * 0.58 + lumaSim * 0.24 + chromaSim * 0.18;
}

/**
 * Coarse-to-fine Normalized Cross-Correlation (NCC) visual patch tracker with velocity
 * prediction. Keeps the blur tightly locked onto moving vehicles, people, or plates across frames.
 */
export function trackObjectTemplateNccFromRgba(
  rgba: Uint8ClampedArray | number[],
  width: number,
  height: number,
  prevBox: { x: number; y: number; widthPct: number; heightPct: number },
  template: ObjectVisualTemplate,
  timeSec: number,
  velocity: { vx: number; vy: number } = { vx: 0, vy: 0 }
): NccTrackResult {
  const safeW = Math.max(8, Math.floor(width));
  const safeH = Math.max(8, Math.floor(height));

  if (!rgba || rgba.length < safeW * safeH * 4) {
    return {
      keyframe: {
        time: round2(timeSec),
        x: prevBox.x,
        y: prevBox.y,
        widthPct: prevBox.widthPct,
        heightPct: prevBox.heightPct,
      },
      score: 0,
      velocityX: 0,
      velocityY: 0,
    };
  }

  // Predict center using damped velocity from previous step
  const predXPct = clamp(prevBox.x + velocity.vx * 0.65, 4, 96);
  const predYPct = clamp(prevBox.y + velocity.vy * 0.65, 4, 96);
  const predCx = (predXPct / 100) * (safeW - 1);
  const predCy = (predYPct / 100) * (safeH - 1);

  const spanW = Math.max(3, (prevBox.widthPct * 0.92 / 100) * (safeW - 1));
  const spanH = Math.max(3, (prevBox.heightPct * 0.92 / 100) * (safeH - 1));

  // Search window adapts to frame dimensions (handles fast-moving vehicles cleanly)
  const searchRx = Math.max(10, Math.round(safeW * 0.2));
  const searchRy = Math.max(8, Math.round(safeH * 0.16));
  const coarseStep = Math.max(2, Math.round(Math.min(safeW, safeH) / 48));

  const minCx = Math.max(spanW * 0.3, predCx - searchRx);
  const maxCx = Math.min(safeW - 1 - spanW * 0.3, predCx + searchRx);
  const minCy = Math.max(spanH * 0.3, predCy - searchRy);
  const maxCy = Math.min(safeH - 1 - spanH * 0.3, predCy + searchRy);

  let bestScore = -2;
  let bestCx = predCx;
  let bestCy = predCy;

  // Stage 1: Coarse grid search
  for (let cy = minCy; cy <= maxCy; cy += coarseStep) {
    for (let cx = minCx; cx <= maxCx; cx += coarseStep) {
      const distPenalty =
        Math.hypot((cx - predCx) / Math.max(1, searchRx), (cy - predCy) / Math.max(1, searchRy)) *
        0.045;
      const sc = scorePatchAt(rgba, safeW, safeH, cx, cy, spanW, spanH, template) - distPenalty;
      if (sc > bestScore) {
        bestScore = sc;
        bestCx = cx;
        bestCy = cy;
      }
    }
  }

  // Stage 2: Fine 1-pixel refinement around best coarse match
  let fineBest = bestScore;
  let fineCx = bestCx;
  let fineCy = bestCy;
  for (let dy = -coarseStep; dy <= coarseStep; dy += 1) {
    for (let dx = -coarseStep; dx <= coarseStep; dx += 1) {
      const cx = clamp(bestCx + dx, minCx, maxCx);
      const cy = clamp(bestCy + dy, minCy, maxCy);
      const distPenalty =
        Math.hypot((cx - predCx) / Math.max(1, searchRx), (cy - predCy) / Math.max(1, searchRy)) *
        0.03;
      const sc = scorePatchAt(rgba, safeW, safeH, cx, cy, spanW, spanH, template) - distPenalty;
      if (sc > fineBest) {
        fineBest = sc;
        fineCx = cx;
        fineCy = cy;
      }
    }
  }

  // Confidence gate: if target is momentarily occluded (low correlation), coast smoothly instead of jumping
  if (fineBest < 0.28) {
    const coastX = round2(clamp(prevBox.x + velocity.vx * 0.35, 4, 96));
    const coastY = round2(clamp(prevBox.y + velocity.vy * 0.35, 4, 96));
    return {
      keyframe: {
        time: round2(timeSec),
        x: coastX,
        y: coastY,
        widthPct: prevBox.widthPct,
        heightPct: prevBox.heightPct,
      },
      score: round2(fineBest),
      velocityX: round2(velocity.vx * 0.5),
      velocityY: round2(velocity.vy * 0.5),
    };
  }

  const rawX = clamp((fineCx / Math.max(1, safeW - 1)) * 100, 3, 97);
  const rawY = clamp((fineCy / Math.max(1, safeH - 1)) * 100, 3, 97);

  // Smooth slight jitter while preserving rapid true motion
  const nextX = round2(prevBox.x * 0.14 + rawX * 0.86);
  const nextY = round2(prevBox.y * 0.14 + rawY * 0.86);

  return {
    keyframe: {
      time: round2(timeSec),
      x: nextX,
      y: nextY,
      widthPct: prevBox.widthPct,
      heightPct: prevBox.heightPct,
    },
    score: round2(fineBest),
    velocityX: round2(nextX - prevBox.x),
    velocityY: round2(nextY - prevBox.y),
  };
}

/**
 * Legacy color-signature tracker retained for backwards compatibility.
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
  const searchRadiusX = Math.max(6, Math.floor(safeW * 0.22));
  const searchRadiusY = Math.max(6, Math.floor(safeH * 0.22));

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
      if (colorDist < 58) {
        const spatialDist = Math.hypot((px - prevCx) / searchRadiusX, (py - prevCy) / searchRadiusY);
        const w = (1 - colorDist / 60) * Math.max(0.15, 1 - spatialDist * 0.5);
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

  let minX = 100;
  let maxX = 0;
  let minY = 100;
  let maxY = 0;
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
  { id: 'custom-box', label: 'Custom Rectangle', x: 50, y: 55, widthPct: 44, heightPct: 28 },
  { id: 'bottom-plate', label: 'Bottom Strip / License Plate', x: 50, y: 82, widthPct: 88, heightPct: 26 },
  { id: 'top-banner', label: 'Top Frame Banner', x: 50, y: 18, widthPct: 90, heightPct: 26 },
  { id: 'left-half', label: 'Left Half of Frame', x: 26, y: 50, widthPct: 48, heightPct: 88 },
  { id: 'right-half', label: 'Right Half of Frame', x: 74, y: 50, widthPct: 48, heightPct: 88 },
  { id: 'center-focus', label: 'Center Frame Area', x: 50, y: 50, widthPct: 62, heightPct: 42 },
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
      ? 'Auto-Detected Object'
      : params.mode === 'lasso'
        ? 'Freehand Lasso Blur'
        : 'Frame Region Blur');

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
          : 'rect',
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
 * Linearly interpolates across `region.keyframes` when the object is tracked moving across the frame!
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
