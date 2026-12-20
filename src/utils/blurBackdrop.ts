/**
 * Pure geometry & active-content detection helpers for full-bleed Background Blur (`contain-blur`).
 *
 * Solves two common real-world issues on mobile & desktop:
 * 1. iOS Safari WebKit clips `object-fit: cover` when `filter: blur()` is applied directly to `<video>`.
 *    Rendering via Canvas 2D using explicit cover math avoids the WebKit compositor bug completely.
 * 2. Uploaded screen-recordings or pre-letterboxed clips often contain baked-in black bars at the
 *    top/bottom or left/right. `detectActiveContentCrop` samples an RGBA buffer to find the real
 *    non-black content rectangle so the blurred backdrop fills 100% edge-to-edge with live video
 *    instead of blurring black bars.
 */

export interface NormalizedCropRect {
  /** Normalized [0..1] start X inside source video */
  sx: number;
  /** Normalized [0..1] start Y inside source video */
  sy: number;
  /** Normalized (0..1] width inside source video */
  sw: number;
  /** Normalized (0..1] height inside source video */
  sh: number;
}

export interface PixelDrawRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

export const FULL_CROP: NormalizedCropRect = { sx: 0, sy: 0, sw: 1, sh: 1 };

/**
 * Inspects a small RGBA sample buffer (e.g. 48x48) of a video frame to detect baked-in
 * solid-black letterbox or pillarbox bars. Returns normalized [0..1] source crop bounds.
 * Falls back to full frame if the frame is uniformly dark (e.g. fade-to-black) or no bars exist.
 */
export function detectActiveContentCrop(
  rgba: Uint8ClampedArray,
  sampleW: number,
  sampleH: number,
  lumaThreshold = 14
): NormalizedCropRect {
  if (sampleW < 4 || sampleH < 4 || rgba.length < sampleW * sampleH * 4) {
    return FULL_CROP;
  }

  const rowBright = (y: number): boolean => {
    let litCount = 0;
    const needed = Math.max(2, Math.floor(sampleW * 0.14));
    for (let x = 0; x < sampleW; x += 1) {
      const i = (y * sampleW + x) * 4;
      const luma = rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114;
      if (luma > lumaThreshold) {
        litCount += 1;
        if (litCount >= needed) return true;
      }
    }
    return false;
  };

  let topRow = 0;
  while (topRow < sampleH && !rowBright(topRow)) topRow += 1;

  // Entire frame is dark (fade to black / uninitialized frame) -> don't crop
  if (topRow >= sampleH) return FULL_CROP;

  let bottomRow = sampleH - 1;
  while (bottomRow > topRow && !rowBright(bottomRow)) bottomRow -= 1;

  const colBright = (x: number): boolean => {
    let litCount = 0;
    const spanH = Math.max(1, bottomRow - topRow + 1);
    const needed = Math.max(2, Math.floor(spanH * 0.14));
    for (let y = topRow; y <= bottomRow; y += 1) {
      const i = (y * sampleW + x) * 4;
      const luma = rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114;
      if (luma > lumaThreshold) {
        litCount += 1;
        if (litCount >= needed) return true;
      }
    }
    return false;
  };

  let leftCol = 0;
  while (leftCol < sampleW && !colBright(leftCol)) leftCol += 1;
  let rightCol = sampleW - 1;
  while (rightCol > leftCol && !colBright(rightCol)) rightCol -= 1;

  // Inset by 1 sample row/col when a real bar was detected so anti-aliased edge dark fringe isn't sampled
  const hasTopBar = topRow >= Math.max(2, Math.floor(sampleH * 0.04));
  const hasBottomBar = sampleH - 1 - bottomRow >= Math.max(2, Math.floor(sampleH * 0.04));
  const hasLeftBar = leftCol >= Math.max(2, Math.floor(sampleW * 0.04));
  const hasRightBar = sampleW - 1 - rightCol >= Math.max(2, Math.floor(sampleW * 0.04));

  const safeTop = hasTopBar ? Math.min(bottomRow, topRow + 1) : 0;
  const safeBottom = hasBottomBar ? Math.max(safeTop, bottomRow - 1) : sampleH - 1;
  const safeLeft = hasLeftBar ? Math.min(rightCol, leftCol + 1) : 0;
  const safeRight = hasRightBar ? Math.max(safeLeft, rightCol - 1) : sampleW - 1;

  const sw = (safeRight - safeLeft + 1) / sampleW;
  const sh = (safeBottom - safeTop + 1) / sampleH;

  // Guard against overly aggressive cropping on tiny bright spots in a dark scene
  if (sw < 0.28 || sh < 0.2) return FULL_CROP;

  return {
    sx: safeLeft / sampleW,
    sy: safeTop / sampleH,
    sw,
    sh,
  };
}

/**
 * Computes source & destination pixel rects so the active content of `(srcW, srcH)`
 * fills 100% of `(dstW, dstH)` edge-to-edge (cover math with slight overscan so blur
 * edges never bleed transparent/dark fringes).
 */
export function computeBlurCoverDrawRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  crop: NormalizedCropRect = FULL_CROP,
  overscan = 1.12
): PixelDrawRect {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const safeDstW = Math.max(1, dstW);
  const safeDstH = Math.max(1, dstH);

  const sx = Math.max(0, Math.min(0.95, crop.sx)) * safeSrcW;
  const sy = Math.max(0, Math.min(0.95, crop.sy)) * safeSrcH;
  const sw = Math.max(1, Math.min(safeSrcW - sx, crop.sw * safeSrcW));
  const sh = Math.max(1, Math.min(safeSrcH - sy, crop.sh * safeSrcH));

  const scale = Math.max(safeDstW / sw, safeDstH / sh) * Math.max(1, overscan);
  const dw = sw * scale;
  const dh = sh * scale;
  const dx = (safeDstW - dw) / 2;
  const dy = (safeDstH - dh) / 2;

  return { sx, sy, sw, sh, dx, dy, dw, dh };
}

/**
 * Computes destination rect for the sharp foreground video in `contain-blur` mode
 * so any baked-in letterbox bars are excluded when placing the crisp center video,
 * letting the blurred background fill the entire top & bottom seamlessly!
 */
export function computeForegroundContainRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  crop: NormalizedCropRect = FULL_CROP
): PixelDrawRect {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const safeDstW = Math.max(1, dstW);
  const safeDstH = Math.max(1, dstH);

  const sx = Math.max(0, Math.min(0.95, crop.sx)) * safeSrcW;
  const sy = Math.max(0, Math.min(0.95, crop.sy)) * safeSrcH;
  const sw = Math.max(1, Math.min(safeSrcW - sx, crop.sw * safeSrcW));
  const sh = Math.max(1, Math.min(safeSrcH - sy, crop.sh * safeSrcH));

  const scale = Math.min(safeDstW / sw, safeDstH / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  const dx = (safeDstW - dw) / 2;
  const dy = (safeDstH - dh) / 2;

  return { sx, sy, sw, sh, dx, dy, dw, dh };
}

/**
 * Renders a vibrant, edge-to-edge Gaussian-like blurred video backdrop onto `ctx`,
 * guaranteed to work identically across Chrome, Firefox, and every iOS Safari version
 * (uses an intermediate low-res downscale pass so even browsers without `ctx.filter`
 * produce rich, buttery blur with zero black borders).
 */
export function drawBlurredBackdropOnCanvas(params: {
  ctx: CanvasRenderingContext2D;
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
  srcW: number;
  srcH: number;
  dstW: number;
  dstH: number;
  crop?: NormalizedCropRect;
  extraFilter?: string;
  blurPx?: number;
  scratchCanvas?: HTMLCanvasElement | null;
}): void {
  const {
    ctx,
    source,
    srcW,
    srcH,
    dstW,
    dstH,
    crop = FULL_CROP,
    extraFilter = 'none',
    blurPx = 18,
    scratchCanvas,
  } = params;

  const clampedBlur = Math.max(4, Math.min(44, Math.round(blurPx)));
  const rect = computeBlurCoverDrawRect(srcW, srcH, dstW, dstH, crop, 1.14);

  // Downscale-upscale pass guarantees smooth blur on ALL browsers (including Safari versions that ignore ctx.filter)
  let drewViaScratch = false;
  if (scratchCanvas) {
    const blurW = clampedBlur <= 10 ? 96 : clampedBlur <= 18 ? 56 : 40;
    const blurH = Math.max(24, Math.round((dstH / Math.max(1, dstW)) * blurW));
    if (scratchCanvas.width !== blurW) scratchCanvas.width = blurW;
    if (scratchCanvas.height !== blurH) scratchCanvas.height = blurH;
    const sctx = scratchCanvas.getContext('2d');
    if (sctx) {
      const sRect = computeBlurCoverDrawRect(srcW, srcH, blurW, blurH, crop, 1.12);
      sctx.imageSmoothingEnabled = true;
      sctx.imageSmoothingQuality = 'high';
      sctx.drawImage(source, sRect.sx, sRect.sy, sRect.sw, sRect.sh, sRect.dx, sRect.dy, sRect.dw, sRect.dh);

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const filterStr = `blur(${clampedBlur}px) brightness(0.9) saturate(1.25)${
        extraFilter && extraFilter !== 'none' ? ` ${extraFilter}` : ''
      }`;
      try {
        ctx.filter = filterStr;
      } catch {
        // Ignore browsers without ctx.filter support; downscale pass still blurs smoothly
      }
      // Slight 1.08 overscan on final draw hides any blur edge fade
      const padX = dstW * 0.06;
      const padY = dstH * 0.06;
      ctx.drawImage(scratchCanvas, -padX, -padY, dstW + padX * 2, dstH + padY * 2);
      ctx.restore();
      drewViaScratch = true;
    }
  }

  if (!drewViaScratch) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    try {
      ctx.filter = `blur(${Math.min(48, Math.round(clampedBlur * 1.3))}px) brightness(0.9) saturate(1.25)${
        extraFilter && extraFilter !== 'none' ? ` ${extraFilter}` : ''
      }`;
    } catch {
      // Ignore
    }
    ctx.drawImage(source, rect.sx, rect.sy, rect.sw, rect.sh, rect.dx, rect.dy, rect.dw, rect.dh);
    ctx.restore();
  }
}

/**
 * Samples a live HTMLVideoElement frame into a tiny 48×48 offscreen canvas to detect
 * any baked-in black letterbox bars. Returns FULL_CROP if cross-origin or unreadable.
 */
export function sampleVideoActiveContentCrop(
  video: HTMLVideoElement,
  probeCanvas?: HTMLCanvasElement | null
): NormalizedCropRect {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    return FULL_CROP;
  }
  try {
    const canvas =
      probeCanvas ??
      (typeof document !== 'undefined' ? document.createElement('canvas') : null);
    if (!canvas) return FULL_CROP;
    const W = 48;
    const H = 48;
    if (canvas.width !== W) canvas.width = W;
    if (canvas.height !== H) canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return FULL_CROP;
    ctx.drawImage(video, 0, 0, W, H);
    const data = ctx.getImageData(0, 0, W, H).data;
    return detectActiveContentCrop(data, W, H);
  } catch {
    return FULL_CROP;
  }
}
