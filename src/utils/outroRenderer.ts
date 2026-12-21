/**
 * Pure choreography & Canvas 2D renderer for the default ClipStudio Watermark End-Scene Outro.
 *
 * Timeline (3.0 seconds):
 *  0.00–0.62s: Crisp white backdrop + punchy, energetic ClipStudio logo slam-in
 *  0.62–0.96s: Rapid up-down vertical shake
 *  0.96–1.12s: Snappy logo pop-out vanish
 *  1.12–2.14s: Stacked English slogan words ("All" / "in" / "one") popping in one below another, then clearing
 *  2.14–3.00s: Bold "Create for Free" + smaller "www.clipperbalkan.com" underneath
 */

export const OUTRO_DURATION_SEC = 3.0;

export interface OutroWordState {
  text: string;
  alpha: number;
  scale: number;
  offsetY: number; // normalized in units of baseDim
  accent: boolean;
}

export interface OutroTimelineState {
  phase: 'logo-enter' | 'logo-shake' | 'logo-vanish' | 'slogan' | 'cta';
  logoAlpha: number;
  logoScale: number;
  logoOffsetY: number; // normalized fraction of baseDim
  logoRotationRad: number;
  words: OutroWordState[];
  ctaAlpha: number;
  ctaScale: number;
  ctaOffsetY: number;
  urlAlpha: number;
  urlOffsetY: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutBack(t: number, overshoot = 2.1): number {
  const x = clamp01(t);
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + overshoot * Math.pow(x - 1, 2);
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

export function computeOutroTimelineState(localSec: number): OutroTimelineState {
  const t = Math.max(0, Math.min(OUTRO_DURATION_SEC, Number.isFinite(localSec) ? localSec : 0));

  let phase: OutroTimelineState['phase'] = 'logo-enter';
  let logoAlpha = 0;
  let logoScale = 1;
  let logoOffsetY = 0;
  let logoRotationRad = 0;

  if (t < 0.62) {
    phase = 'logo-enter';
    const p = clamp01(t / 0.42);
    logoAlpha = clamp01(t / 0.14);
    // Aggressive fast slam + punchy settle
    logoScale = 0.22 + 0.78 * easeOutBack(p, 2.4);
    logoRotationRad = ((1 - easeOutCubic(p)) * -20 * Math.PI) / 180;
    // Energetic micro-recoil right after landing
    if (t >= 0.42) {
      const settle = (t - 0.42) / 0.2;
      logoScale = 1 + Math.sin(settle * Math.PI) * 0.06;
    }
  } else if (t < 0.96) {
    phase = 'logo-shake';
    const p = clamp01((t - 0.62) / 0.34);
    logoAlpha = 1;
    // Fast, crisp up-down vertical shake with high frequency
    const freq = 5.5;
    const envelope = Math.sin(p * Math.PI);
    logoOffsetY = Math.sin(p * Math.PI * 2 * freq) * 0.052 * (0.45 + 0.55 * envelope);
    logoScale = 1 + Math.abs(Math.sin(p * Math.PI * 2 * freq)) * 0.045;
  } else if (t < 1.12) {
    phase = 'logo-vanish';
    const p = clamp01((t - 0.96) / 0.16);
    logoAlpha = 1 - easeOutCubic(p);
    logoScale = p < 0.35 ? 1 + (p / 0.35) * 0.22 : 1.22 * (1 - (p - 0.35) / 0.65);
    logoOffsetY = -p * 0.05;
  } else if (t < 2.14) {
    phase = 'slogan';
  } else {
    phase = 'cta';
  }

  // Stacked slogan words: "All", "in", "one" popping one below another
  const sloganSpecs: Array<{ text: string; start: number; accent: boolean }> = [
    { text: 'All', start: 1.12, accent: false },
    { text: 'in', start: 1.34, accent: false },
    { text: 'one', start: 1.56, accent: true },
  ];

  const sloganExit = t >= 1.98 ? clamp01((t - 1.98) / 0.16) : 0;

  const words: OutroWordState[] = sloganSpecs.map((spec) => {
    if (t < spec.start || t >= 2.16) {
      return { text: spec.text, alpha: 0, scale: 0.5, offsetY: 0.04, accent: spec.accent };
    }
    const enter = clamp01((t - spec.start) / 0.2);
    const alpha = clamp01(enter * 1.4) * (1 - sloganExit);
    const scale = (0.42 + 0.58 * easeOutBack(enter, 2.2)) * (1 - sloganExit * 0.12);
    const offsetY = (1 - easeOutCubic(enter)) * 0.045 - sloganExit * 0.04;
    return { text: spec.text, alpha, scale, offsetY, accent: spec.accent };
  });

  // Final CTA: "Create for Free" + smaller "www.clipperbalkan.com"
  let ctaAlpha = 0;
  let ctaScale = 0.85;
  let ctaOffsetY = 0.03;
  let urlAlpha = 0;
  let urlOffsetY = 0.025;

  if (t >= 2.14) {
    const ctaP = clamp01((t - 2.14) / 0.26);
    ctaAlpha = easeOutCubic(ctaP);
    ctaScale = 0.78 + 0.22 * easeOutBack(ctaP, 1.5);
    ctaOffsetY = (1 - easeOutCubic(ctaP)) * 0.035;

    const urlP = clamp01((t - 2.34) / 0.26);
    urlAlpha = easeOutCubic(urlP);
    urlOffsetY = (1 - easeOutCubic(urlP)) * 0.022;
  }

  return {
    phase,
    logoAlpha,
    logoScale,
    logoOffsetY,
    logoRotationRad,
    words,
    ctaAlpha,
    ctaScale,
    ctaOffsetY,
    urlAlpha,
    urlOffsetY,
  };
}

/**
 * Draws the exact ClipStudio folded cobalt/royal-blue rounded play emblem (100×100 local space)
 * centered at (0, 0).
 */
export function drawClipStudioEmblemVector(ctx: CanvasRenderingContext2D, emblemSize: number, t = 0) {
  const s = emblemSize / 100;
  ctx.save();
  ctx.scale(s, s);
  ctx.translate(-50, -50);

  // Subtle living color shift across gradients during the punch-in & shake
  const shift = Math.sin(t * 7.5) * 0.5 + 0.5;

  // 1. Outer rounded play-triangle silhouette
  const baseGrad = ctx.createLinearGradient(14, 14, 78, 78);
  baseGrad.addColorStop(0, shift > 0.5 ? '#00248A' : '#001B6B');
  baseGrad.addColorStop(0.52, shift > 0.5 ? '#0458EB' : '#003BB8');
  baseGrad.addColorStop(1, shift > 0.5 ? '#1270FF' : '#0455EB');

  ctx.beginPath();
  ctx.moveTo(18, 26);
  ctx.bezierCurveTo(18, 15, 29, 10, 38, 15);
  ctx.lineTo(77, 37);
  ctx.bezierCurveTo(87, 43, 87, 57, 77, 63);
  ctx.lineTo(38, 85);
  ctx.bezierCurveTo(29, 90, 18, 85, 18, 74);
  ctx.closePath();
  ctx.fillStyle = baseGrad;
  ctx.fill();

  // 2. Recessed curled navy fold on right side
  const shadowGrad = ctx.createLinearGradient(50, 38, 82, 68);
  shadowGrad.addColorStop(0, '#000B2E');
  shadowGrad.addColorStop(1, '#00237A');

  ctx.beginPath();
  ctx.moveTo(77, 37);
  ctx.bezierCurveTo(66, 31, 56, 37, 51, 45);
  ctx.bezierCurveTo(46, 53, 45, 72, 34, 86);
  ctx.lineTo(38, 85);
  ctx.lineTo(77, 63);
  ctx.bezierCurveTo(87, 57, 87, 43, 77, 37);
  ctx.closePath();
  ctx.fillStyle = shadowGrad;
  ctx.fill();

  // 3. Foreground curled bright-blue ribbon sweeping up from bottom-left
  const ribbonGrad = ctx.createLinearGradient(20, 86, 66, 34);
  ribbonGrad.addColorStop(0, '#0052E6');
  ribbonGrad.addColorStop(0.55, '#0A84FF');
  ribbonGrad.addColorStop(1, '#003ECC');

  ctx.beginPath();
  ctx.moveTo(19, 73);
  ctx.bezierCurveTo(19, 84, 29, 89, 39, 84);
  ctx.bezierCurveTo(48, 79, 50, 61, 55, 46);
  ctx.bezierCurveTo(58, 37, 66, 34, 73, 36);
  ctx.bezierCurveTo(64, 33, 56, 36, 47, 44);
  ctx.lineTo(22, 66);
  ctx.bezierCurveTo(20, 68, 19, 70, 19, 73);
  ctx.closePath();
  ctx.fillStyle = ribbonGrad;
  ctx.fill();

  ctx.restore();
}

/**
 * Renders one frame of the default ClipStudio Watermark End-Scene Outro onto a Canvas 2D context.
 */
export function drawOutroFrameOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  localSec: number
): void {
  const state = computeOutroTimelineState(localSec);
  const baseDim = Math.min(width, height);
  const cx = width / 2;
  const cy = height / 2;

  // 1. Crisp pure white backdrop
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle cool studio halo behind center
  const halo = ctx.createRadialGradient(cx, cy, baseDim * 0.04, cx, cy, baseDim * 0.62);
  halo.addColorStop(0, 'rgba(10, 132, 255, 0.075)');
  halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);

  // 2. Energetic ClipStudio Logo (Phase 1–2: Slam-in -> Fast Up-Down Shake -> Snappy Vanish)
  if (state.logoAlpha > 0.01 && state.logoScale > 0.01) {
    const emblemSize = baseDim * 0.34;
    const emblemCenterY = cy + state.logoOffsetY * baseDim;

    // Fast soft contact glow ellipse (avoids expensive per-frame 48px Gaussian shadowBlur on mobile/export)
    ctx.save();
    ctx.globalAlpha = state.logoAlpha * 0.85;
    const glowR = emblemSize * 0.62 * Math.max(0.35, state.logoScale);
    const glowY = emblemCenterY + baseDim * 0.022;
    const glow = ctx.createRadialGradient(cx, glowY, glowR * 0.1, cx, glowY, glowR);
    glow.addColorStop(0, 'rgba(0, 72, 214, 0.24)');
    glow.addColorStop(0.55, 'rgba(0, 72, 214, 0.09)');
    glow.addColorStop(1, 'rgba(0, 72, 214, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, glowY, glowR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = state.logoAlpha;
    ctx.translate(cx, emblemCenterY);
    if (state.logoRotationRad !== 0) {
      ctx.rotate(state.logoRotationRad);
    }
    ctx.scale(state.logoScale, state.logoScale);
    drawClipStudioEmblemVector(ctx, emblemSize, localSec);
    ctx.restore();
  }

  // 3. Stacked English Slogan ("All" / "in" / "one") popping in one below another
  const sloganFontSize = Math.round(baseDim * 0.145);
  const lineGap = sloganFontSize * 1.06;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  state.words.forEach((word, idx) => {
    if (word.alpha <= 0.01) return;
    const rowY = cy + (idx - 1) * lineGap + word.offsetY * baseDim;
    ctx.save();
    ctx.globalAlpha = word.alpha;
    ctx.translate(cx, rowY);
    ctx.scale(word.scale, word.scale);
    ctx.font = `900 ${sloganFontSize}px -apple-system, BlinkMacSystemFont, "SF Pro Display", "Space Grotesk", Inter, sans-serif`;
    ctx.fillStyle = word.accent ? '#0071E3' : '#0B1220';
    ctx.fillText(word.text, 0, 0);
    ctx.restore();
  });

  // 4. Final CTA: "Create for Free" + smaller "www.clipperbalkan.com" underneath
  if (state.ctaAlpha > 0.01) {
    const ctaFontSize = Math.round(baseDim * 0.088);
    ctx.save();
    ctx.globalAlpha = state.ctaAlpha;
    ctx.translate(cx, cy - baseDim * 0.025 + state.ctaOffsetY * baseDim);
    ctx.scale(state.ctaScale, state.ctaScale);
    ctx.font = `800 ${ctaFontSize}px -apple-system, BlinkMacSystemFont, "SF Pro Display", "Space Grotesk", Inter, sans-serif`;
    ctx.fillStyle = '#0B1220';
    ctx.fillText('Create for Free', 0, 0);
    ctx.restore();
  }

  if (state.urlAlpha > 0.01) {
    const urlFontSize = Math.round(baseDim * 0.044);
    ctx.save();
    ctx.globalAlpha = state.urlAlpha;
    ctx.translate(cx, cy + baseDim * 0.068 + state.urlOffsetY * baseDim);
    ctx.font = `600 ${urlFontSize}px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, sans-serif`;
    ctx.fillStyle = '#0071E3';
    ctx.fillText('www.clipperbalkan.com', 0, 0);
    ctx.restore();
  }

  ctx.restore();
}
