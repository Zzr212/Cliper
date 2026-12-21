import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { spawn, spawnSync } from 'child_process';
import type { WatermarkSettings } from '../types/studio';
import { computeOutroTimelineState } from './outroRenderer';

export const DEFAULT_SERVER_WATERMARK: WatermarkSettings = {
  enabled: true,
  x: 26,
  y: 10.5,
  scale: 1,
};

const BOLD_FONT_CANDIDATES = [
  '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
  '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/freefont/FreeSansBold.ttf',
  '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf',
];

const REGULAR_FONT_CANDIDATES = [
  '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
  '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/freefont/FreeSans.ttf',
  '/usr/share/fonts/TTF/DejaVuSans.ttf',
];

export function resolveServerBoldFontPath(): string | null {
  for (const candidate of BOLD_FONT_CANDIDATES) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // Try next font
    }
  }
  return null;
}

export function resolveServerRegularFontPath(): string | null {
  for (const candidate of REGULAR_FONT_CANDIDATES) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // Try next font
    }
  }
  return resolveServerBoldFontPath();
}

export function normalizeServerWatermark(raw: unknown): WatermarkSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SERVER_WATERMARK };
  }
  const obj = raw as Record<string, unknown>;
  const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : true;
  const x =
    typeof obj.x === 'number' && Number.isFinite(obj.x)
      ? Math.max(4, Math.min(96, obj.x))
      : DEFAULT_SERVER_WATERMARK.x;
  const y =
    typeof obj.y === 'number' && Number.isFinite(obj.y)
      ? Math.max(4, Math.min(96, obj.y))
      : DEFAULT_SERVER_WATERMARK.y;
  const scale =
    typeof obj.scale === 'number' && Number.isFinite(obj.scale)
      ? Math.max(0.5, Math.min(2.2, obj.scale))
      : DEFAULT_SERVER_WATERMARK.scale;
  return { enabled, x, y, scale };
}

function escapeDrawtextFontPath(fontPath: string): string {
  return fontPath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

function escapeDrawtextValue(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%');
}

type Pt = [number, number];
type PathSegment =
  | { type: 'L'; x: number; y: number }
  | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number };

function flattenCubicPath(start: Pt, segments: PathSegment[], stepsPerCurve = 28): Pt[] {
  const pts: Pt[] = [start];
  let cx = start[0];
  let cy = start[1];
  for (const seg of segments) {
    if (seg.type === 'L') {
      pts.push([seg.x, seg.y]);
      cx = seg.x;
      cy = seg.y;
    } else {
      for (let i = 1; i <= stepsPerCurve; i++) {
        const t = i / stepsPerCurve;
        const mt = 1 - t;
        const mt2 = mt * mt;
        const t2 = t * t;
        const x =
          mt2 * mt * cx +
          3 * mt2 * t * seg.x1 +
          3 * mt * t2 * seg.x2 +
          t2 * t * seg.x;
        const y =
          mt2 * mt * cy +
          3 * mt2 * t * seg.y1 +
          3 * mt * t2 * seg.y2 +
          t2 * t * seg.y;
        pts.push([x, y]);
      }
      cx = seg.x;
      cy = seg.y;
    }
  }
  return pts;
}

// Exact ClipStudio folded rounded play emblem paths (100x100 space) matching ClipStudioLogo.tsx & outroRenderer.ts
const EMBLEM_BASE_POLY = flattenCubicPath([18, 26], [
  { type: 'C', x1: 18, y1: 15, x2: 29, y2: 10, x: 38, y: 15 },
  { type: 'L', x: 77, y: 37 },
  { type: 'C', x1: 87, y1: 43, x2: 87, y2: 57, x: 77, y: 63 },
  { type: 'L', x: 38, y: 85 },
  { type: 'C', x1: 29, y1: 90, x2: 18, y2: 85, x: 18, y: 74 },
]);

const EMBLEM_SHADOW_POLY = flattenCubicPath([77, 37], [
  { type: 'C', x1: 66, y1: 31, x2: 56, y2: 37, x: 51, y: 45 },
  { type: 'C', x1: 46, y1: 53, x2: 45, y2: 72, x: 34, y: 86 },
  { type: 'L', x: 38, y: 85 },
  { type: 'L', x: 77, y: 63 },
  { type: 'C', x1: 87, y1: 57, x2: 87, y2: 43, x: 77, y: 37 },
]);

const EMBLEM_RIBBON_POLY = flattenCubicPath([19, 73], [
  { type: 'C', x1: 19, y1: 84, x2: 29, y2: 89, x: 39, y: 84 },
  { type: 'C', x1: 48, y1: 79, x2: 50, y2: 61, x: 55, y: 46 },
  { type: 'C', x1: 58, y1: 37, x2: 66, y2: 34, x: 73, y: 36 },
  { type: 'C', x1: 64, y1: 33, x2: 56, y2: 36, x: 47, y: 44 },
  { type: 'L', x: 22, y: 66 },
  { type: 'C', x1: 20, y1: 68, x2: 19, y2: 70, x: 19, y: 73 },
]);

function computeScanlineSpans(py: number, poly: ReadonlyArray<Pt>): number[] {
  const xs: number[] = [];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py) {
      xs.push(((xj - xi) * (py - yi)) / (yj - yi) + xi);
    }
  }
  if (xs.length > 2) {
    xs.sort((a, b) => a - b);
  } else if (xs.length === 2 && xs[0] > xs[1]) {
    const tmp = xs[0];
    xs[0] = xs[1];
    xs[1] = tmp;
  }
  return xs;
}

function insideSpans(ux: number, spans: ReadonlyArray<number>): boolean {
  for (let i = 0; i + 1 < spans.length; i += 2) {
    if (ux >= spans[i] && ux <= spans[i + 1]) return true;
  }
  return false;
}

type RgbStop = { offset: number; r: number; g: number; b: number };

function sampleLinearGradient(
  x: number,
  y: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stops: ReadonlyArray<RgbStop>
): [number, number, number] {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / lenSq));
  if (t <= stops[0].offset) return [stops[0].r, stops[0].g, stops[0].b];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (t <= b.offset) {
      const f = (t - a.offset) / Math.max(1e-6, b.offset - a.offset);
      return [
        a.r + (b.r - a.r) * f,
        a.g + (b.g - a.g) * f,
        a.b + (b.b - a.b) * f,
      ];
    }
  }
  const last = stops[stops.length - 1];
  return [last.r, last.g, last.b];
}

const BASE_STOPS_A: RgbStop[] = [
  { offset: 0, r: 0, g: 27, b: 107 }, // #001B6B
  { offset: 0.52, r: 0, g: 59, b: 184 }, // #003BB8
  { offset: 1, r: 4, g: 85, b: 235 }, // #0455EB
];

const BASE_STOPS_B: RgbStop[] = [
  { offset: 0, r: 0, g: 36, b: 138 }, // #00248A
  { offset: 0.52, r: 4, g: 88, b: 235 }, // #0458EB
  { offset: 1, r: 18, g: 112, b: 255 }, // #1270FF
];

const SHADOW_STOPS: RgbStop[] = [
  { offset: 0, r: 0, g: 11, b: 46 }, // #000B2E
  { offset: 1, r: 0, g: 35, b: 122 }, // #00237A
];

const RIBBON_STOPS: RgbStop[] = [
  { offset: 0, r: 0, g: 82, b: 230 }, // #0052E6
  { offset: 0.55, r: 10, g: 132, b: 255 }, // #0A84FF
  { offset: 1, r: 0, g: 62, b: 204 }, // #003ECC
];

/**
 * Rasterizes the exact ClipStudio rounded folded cobalt/royal-blue play emblem into an RGBA buffer
 * (identical cubic bezier paths & linear gradients to ClipStudioLogo.tsx and outroRenderer.ts).
 */
export function rasterizeClipStudioEmblemRgba(
  sizePx = 160,
  options?: { colorShiftHigh?: boolean; supersample?: 2 | 4 }
): { width: number; height: number; rgba: Uint8Array } {
  const size = Math.max(32, Math.min(768, Math.round(sizePx)));
  const rgba = new Uint8Array(size * size * 4);
  const ss = options?.supersample ?? 4;
  const baseStops = options?.colorShiftHigh ? BASE_STOPS_B : BASE_STOPS_A;
  const invSs = 1 / ss;
  const sampleCount = ss * ss;

  // Tight bounding box in 0..100 coordinates: x in [17, 88], y in [9, 91]
  const minPx = Math.max(0, Math.floor((16 / 100) * size));
  const maxPx = Math.min(size - 1, Math.ceil((89 / 100) * size));
  const minPy = Math.max(0, Math.floor((8 / 100) * size));
  const maxPy = Math.min(size - 1, Math.ceil((92 / 100) * size));

  const rowR = new Float32Array(size);
  const rowG = new Float32Array(size);
  const rowB = new Float32Array(size);
  const rowHits = new Uint8Array(size);

  for (let py = minPy; py <= maxPy; py++) {
    rowR.fill(0, minPx, maxPx + 1);
    rowG.fill(0, minPx, maxPx + 1);
    rowB.fill(0, minPx, maxPx + 1);
    rowHits.fill(0, minPx, maxPx + 1);

    for (let sy = 0; sy < ss; sy++) {
      const uy = ((py + (sy + 0.5) * invSs) / size) * 100;
      const baseSpans = computeScanlineSpans(uy, EMBLEM_BASE_POLY);
      if (baseSpans.length < 2) continue;
      const shadowSpans = computeScanlineSpans(uy, EMBLEM_SHADOW_POLY);
      const ribbonSpans = computeScanlineSpans(uy, EMBLEM_RIBBON_POLY);

      const spanStartPx = Math.max(minPx, Math.floor((baseSpans[0] / 100) * size) - 1);
      const spanEndPx = Math.min(maxPx, Math.ceil((baseSpans[baseSpans.length - 1] / 100) * size) + 1);

      for (let px = spanStartPx; px <= spanEndPx; px++) {
        for (let sx = 0; sx < ss; sx++) {
          const ux = ((px + (sx + 0.5) * invSs) / size) * 100;
          if (insideSpans(ux, ribbonSpans)) {
            const [r, g, b] = sampleLinearGradient(ux, uy, 20, 86, 66, 34, RIBBON_STOPS);
            rowR[px] += r;
            rowG[px] += g;
            rowB[px] += b;
            rowHits[px] += 1;
          } else if (insideSpans(ux, shadowSpans)) {
            const [r, g, b] = sampleLinearGradient(ux, uy, 50, 38, 82, 68, SHADOW_STOPS);
            rowR[px] += r;
            rowG[px] += g;
            rowB[px] += b;
            rowHits[px] += 1;
          } else if (insideSpans(ux, baseSpans)) {
            const [r, g, b] = sampleLinearGradient(ux, uy, 14, 14, 78, 78, baseStops);
            rowR[px] += r;
            rowG[px] += g;
            rowB[px] += b;
            rowHits[px] += 1;
          }
        }
      }
    }

    for (let px = minPx; px <= maxPx; px++) {
      const hits = rowHits[px];
      if (hits > 0) {
        const idx = (py * size + px) * 4;
        rgba[idx] = Math.round(rowR[px] / hits);
        rgba[idx + 1] = Math.round(rowG[px] / hits);
        rgba[idx + 2] = Math.round(rowB[px] / hits);
        rgba[idx + 3] = Math.round((hits / sampleCount) * 255);
      }
    }
  }

  return { width: size, height: size, rgba };
}

function crc32Table(): Uint32Array {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = crc32Table();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Generates a crisp 4x4 anti-aliased RGBA PNG of the exact ClipStudio rounded folded play emblem
 * matching ClipStudioLogo.tsx and outroRenderer.ts (pure Node, zero native deps).
 */
export function generateClipStudioLogoPng(sizePx = 160): Buffer {
  const { width, height, rgba } = rasterizeClipStudioEmblemRgba(sizePx, { supersample: 4 });
  return encodeRgbaPng(width, height, rgba);
}

interface TextMaskSprite {
  width: number;
  height: number;
  alpha: Uint8Array;
  color: [number, number, number];
}

function renderTextMaskSprite(params: {
  ffmpegBin: string;
  text: string;
  fontSize: number;
  fontPath: string | null;
  maxWidth: number;
  color: [number, number, number];
}): TextMaskSprite | null {
  const { ffmpegBin, text, fontSize, fontPath, maxWidth, color } = params;
  const canvasW = Math.max(64, Math.min(2048, Math.round(maxWidth / 2) * 2));
  const canvasH = Math.max(32, Math.round((fontSize * 1.95) / 2) * 2);
  const fontArg = fontPath ? `fontfile='${escapeDrawtextFontPath(fontPath)}':` : '';
  const vf = `drawtext=${fontArg}text='${escapeDrawtextValue(text)}':fontsize=${Math.round(
    fontSize
  )}:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2`;

  const res = spawnSync(
    ffmpegBin,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      `color=c=black:s=${canvasW}x${canvasH}:d=0.05`,
      '-vf',
      vf,
      '-frames:v',
      '1',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'gray',
      'pipe:1',
    ],
    {
      maxBuffer: canvasW * canvasH + 65536,
      timeout: 15_000,
    }
  );

  if (res.status !== 0 || !res.stdout || res.stdout.length < canvasW * canvasH) {
    return null;
  }

  const raw = res.stdout.subarray(0, canvasW * canvasH);
  // Find tight horizontal & vertical bounds around rendered glyphs to accelerate per-frame blitting
  let minX = canvasW;
  let maxX = -1;
  let minY = canvasH;
  let maxY = -1;
  for (let y = 0; y < canvasH; y++) {
    const rowOff = y * canvasW;
    for (let x = 0; x < canvasW; x++) {
      if (raw[rowOff + x] > 2) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;

  const pad = 2;
  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const x1 = Math.min(canvasW - 1, maxX + pad);
  const y1 = Math.min(canvasH - 1, maxY + pad);
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;
  const cropped = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) {
    const srcOff = (y0 + y) * canvasW + x0;
    cropped.set(raw.subarray(srcOff, srcOff + cw), y * cw);
  }
  return { width: cw, height: ch, alpha: cropped, color };
}

function buildOutroBackdropRgb(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(width * height * 3);
  const baseDim = Math.min(width, height);
  const cx = width / 2;
  const cy = height / 2;
  const r0 = baseDim * 0.04;
  const r1 = baseDim * 0.62;
  const invSpan = 1 / Math.max(1, r1 - r0);

  // Matches outroRenderer.ts: pure #FFFFFF + radial studio halo rgba(10, 132, 255, 0.075) -> transparent
  for (let y = 0; y < height; y++) {
    const dy = y - cy;
    const dy2 = dy * dy;
    let idx = y * width * 3;
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const dist = Math.sqrt(dx * dx + dy2);
      if (dist >= r1) {
        buf[idx] = 255;
        buf[idx + 1] = 255;
        buf[idx + 2] = 255;
      } else {
        const t = dist <= r0 ? 0 : (dist - r0) * invSpan;
        const a = 0.075 * (1 - t);
        buf[idx] = Math.round(255 - 245 * a); // 255*(1-a) + 10*a
        buf[idx + 1] = Math.round(255 - 123 * a); // 255*(1-a) + 132*a
        buf[idx + 2] = 255; // 255*(1-a) + 255*a
      }
      idx += 3;
    }
  }
  return buf;
}

function compositeRadialContactGlow(
  rgb: Uint8Array,
  width: number,
  height: number,
  cx: number,
  glowY: number,
  glowR: number,
  alphaMul: number
): void {
  if (glowR < 2 || alphaMul <= 0.005) return;
  const x0 = Math.max(0, Math.floor(cx - glowR));
  const x1 = Math.min(width - 1, Math.ceil(cx + glowR));
  const y0 = Math.max(0, Math.floor(glowY - glowR));
  const y1 = Math.min(height - 1, Math.ceil(glowY + glowR));
  const r0 = glowR * 0.1;
  const invSpan = 1 / Math.max(1, glowR - r0);
  const r2Max = glowR * glowR;

  // Matches outroRenderer.ts: rgba(0, 72, 214, 0.24 @ 0 -> 0.09 @ 0.55 -> 0 @ 1.0)
  for (let y = y0; y <= y1; y++) {
    const dy = y - glowY;
    const dy2 = dy * dy;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const d2 = dx * dx + dy2;
      if (d2 >= r2Max) continue;
      const dist = Math.sqrt(d2);
      const t = dist <= r0 ? 0 : (dist - r0) * invSpan;
      const baseAlpha =
        t <= 0.55 ? 0.24 + (0.09 - 0.24) * (t / 0.55) : 0.09 * (1 - (t - 0.55) / 0.45);
      const a = baseAlpha * alphaMul;
      if (a <= 0.002) continue;
      const invA = 1 - a;
      const idx = (y * width + x) * 3;
      rgb[idx] = Math.round(rgb[idx] * invA); // target R = 0
      rgb[idx + 1] = Math.round(rgb[idx + 1] * invA + 72 * a);
      rgb[idx + 2] = Math.round(rgb[idx + 2] * invA + 214 * a);
    }
  }
}

function compositeRgbaSpriteAffine(
  dstRgb: Uint8Array,
  dstW: number,
  dstH: number,
  sprite: { width: number; height: number; rgba: Uint8Array },
  centerX: number,
  centerY: number,
  displaySize: number,
  rotationRad: number,
  alpha: number
): void {
  if (displaySize < 2 || alpha <= 0.005) return;
  const sw = sprite.width;
  const sh = sprite.height;
  const sRgba = sprite.rgba;

  const scaleToSrc = sw / displaySize;
  const cosR = Math.cos(rotationRad);
  const sinR = Math.sin(rotationRad);
  const halfDiag = displaySize * 0.72;

  const x0 = Math.max(0, Math.floor(centerX - halfDiag));
  const x1 = Math.min(dstW - 1, Math.ceil(centerX + halfDiag));
  const y0 = Math.max(0, Math.floor(centerY - halfDiag));
  const y1 = Math.min(dstH - 1, Math.ceil(centerY + halfDiag));

  const halfSw = sw * 0.5;
  const halfSh = sh * 0.5;

  for (let y = y0; y <= y1; y++) {
    const dy = y - centerY;
    for (let x = x0; x <= x1; x++) {
      const dx = x - centerX;
      // Inverse rotation + scale into sprite space
      const sx = (dx * cosR + dy * sinR) * scaleToSrc + halfSw - 0.5;
      const sy = (-dx * sinR + dy * cosR) * scaleToSrc + halfSh - 0.5;
      if (sx < 0 || sy < 0 || sx >= sw - 1 || sy >= sh - 1) continue;

      const ix = sx | 0;
      const iy = sy | 0;
      const fx = sx - ix;
      const fy = sy - iy;
      const ifx = 1 - fx;
      const ify = 1 - fy;

      const i00 = (iy * sw + ix) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + sw * 4;
      const i11 = i01 + 4;

      const w00 = ifx * ify;
      const w10 = fx * ify;
      const w01 = ifx * fy;
      const w11 = fx * fy;

      const a00 = sRgba[i00 + 3];
      const a10 = sRgba[i10 + 3];
      const a01 = sRgba[i01 + 3];
      const a11 = sRgba[i11 + 3];
      const sa = (a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11) / 255;
      const effA = sa * alpha;
      if (effA <= 0.003) continue;

      // Premultiplied bilinear sample avoids dark edges at transparent boundaries
      const pa00 = a00 * w00;
      const pa10 = a10 * w10;
      const pa01 = a01 * w01;
      const pa11 = a11 * w11;
      const paSum = pa00 + pa10 + pa01 + pa11;
      if (paSum <= 0.001) continue;
      const invPa = 1 / paSum;

      const sr = (sRgba[i00] * pa00 + sRgba[i10] * pa10 + sRgba[i01] * pa01 + sRgba[i11] * pa11) * invPa;
      const sg =
        (sRgba[i00 + 1] * pa00 + sRgba[i10 + 1] * pa10 + sRgba[i01 + 1] * pa01 + sRgba[i11 + 1] * pa11) *
        invPa;
      const sb =
        (sRgba[i00 + 2] * pa00 + sRgba[i10 + 2] * pa10 + sRgba[i01 + 2] * pa01 + sRgba[i11 + 2] * pa11) *
        invPa;

      const dstIdx = (y * dstW + x) * 3;
      const invA = 1 - effA;
      dstRgb[dstIdx] = Math.round(dstRgb[dstIdx] * invA + sr * effA);
      dstRgb[dstIdx + 1] = Math.round(dstRgb[dstIdx + 1] * invA + sg * effA);
      dstRgb[dstIdx + 2] = Math.round(dstRgb[dstIdx + 2] * invA + sb * effA);
    }
  }
}

function compositeTextMaskScaled(
  dstRgb: Uint8Array,
  dstW: number,
  dstH: number,
  sprite: TextMaskSprite | null,
  centerX: number,
  centerY: number,
  scale: number,
  alpha: number
): void {
  if (!sprite || scale <= 0.01 || alpha <= 0.005) return;
  const sw = sprite.width;
  const sh = sprite.height;
  const sAlpha = sprite.alpha;
  const [cr, cg, cb] = sprite.color;

  const dw = sw * scale;
  const dh = sh * scale;
  const invScale = 1 / scale;

  const x0 = Math.max(0, Math.floor(centerX - dw * 0.5));
  const x1 = Math.min(dstW - 1, Math.ceil(centerX + dw * 0.5));
  const y0 = Math.max(0, Math.floor(centerY - dh * 0.5));
  const y1 = Math.min(dstH - 1, Math.ceil(centerY + dh * 0.5));

  const halfSw = sw * 0.5;
  const halfSh = sh * 0.5;

  for (let y = y0; y <= y1; y++) {
    const sy = (y - centerY) * invScale + halfSh - 0.5;
    if (sy < 0 || sy >= sh - 1) continue;
    const iy = sy | 0;
    const fy = sy - iy;
    const ify = 1 - fy;
    const row0 = iy * sw;
    const row1 = row0 + sw;

    for (let x = x0; x <= x1; x++) {
      const sx = (x - centerX) * invScale + halfSw - 0.5;
      if (sx < 0 || sx >= sw - 1) continue;
      const ix = sx | 0;
      const fx = sx - ix;
      const ifx = 1 - fx;

      const cov =
        (sAlpha[row0 + ix] * ifx * ify +
          sAlpha[row0 + ix + 1] * fx * ify +
          sAlpha[row1 + ix] * ifx * fy +
          sAlpha[row1 + ix + 1] * fx * fy) /
        255;
      const effA = cov * alpha;
      if (effA <= 0.003) continue;

      const dstIdx = (y * dstW + x) * 3;
      const invA = 1 - effA;
      dstRgb[dstIdx] = Math.round(dstRgb[dstIdx] * invA + cr * effA);
      dstRgb[dstIdx + 1] = Math.round(dstRgb[dstIdx + 1] * invA + cg * effA);
      dstRgb[dstIdx + 2] = Math.round(dstRgb[dstIdx + 2] * invA + cb * effA);
    }
  }
}

const inFlightOutroRenders = new Map<string, Promise<string | null>>();

/**
 * Renders and caches the EXACT default ClipStudio timeline End Scene (`outroRenderer.ts`)
 * as a reusable MP4 for a given (width x height @ fps, durationSec).
 * Uses `computeOutroTimelineState` directly so server exports match the timeline End Scene frame-for-frame.
 */
export async function ensureServerOutroClip(params: {
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  ffmpegBin: string;
}): Promise<string | null> {
  const width = Math.max(64, Math.round(params.width / 2) * 2);
  const height = Math.max(64, Math.round(params.height / 2) * 2);
  const fps = Math.max(15, Math.min(60, Math.round(params.fps || 30)));
  const dur = Math.max(0.5, Math.min(10, Number(params.durationSec.toFixed(2))));
  const durKey = dur.toFixed(2).replace('.', 'p');
  const cachePath = path.join(
    os.tmpdir(),
    `clipstudio-outro-${width}x${height}-${fps}fps-${durKey}s-v4.mp4`
  );

  try {
    if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 4000) {
      return cachePath;
    }
  } catch {
    // Re-render below
  }

  const existing = inFlightOutroRenders.get(cachePath);
  if (existing) return existing;

  const job = (async (): Promise<string | null> => {
    const tmpOut = `${cachePath}.${process.pid}.${Date.now()}.tmp.mp4`;
    try {
      const baseDim = Math.min(width, height);
      const cx = width / 2;
      const cy = height / 2;
      const emblemBaseSize = baseDim * 0.34;
      const oversample = 1.25;
      const emblemSpriteSize = Math.max(96, Math.min(512, Math.round(emblemBaseSize * oversample)));

      // 1. Pre-render static white studio halo backdrop + exact rounded folded emblem bitmaps
      const backdropRgb = buildOutroBackdropRgb(width, height);
      const emblemA = rasterizeClipStudioEmblemRgba(emblemSpriteSize, {
        colorShiftHigh: false,
        supersample: 4,
      });
      const emblemB = rasterizeClipStudioEmblemRgba(emblemSpriteSize, {
        colorShiftHigh: true,
        supersample: 4,
      });

      // 2. Pre-render crisp anti-aliased text sprites once at 1.25x oversampling
      const boldFont = resolveServerBoldFontPath();
      const regularFont = resolveServerRegularFontPath();
      const sloganFontSize = Math.round(baseDim * 0.145);
      const lineGap = sloganFontSize * 1.06;
      const ctaFontSize = Math.round(baseDim * 0.088);
      const urlFontSize = Math.round(baseDim * 0.044);

      const textMaxW = Math.round(width * 1.15);
      const wordSprites = [
        renderTextMaskSprite({
          ffmpegBin: params.ffmpegBin,
          text: 'All',
          fontSize: sloganFontSize * oversample,
          fontPath: boldFont,
          maxWidth: textMaxW,
          color: [11, 18, 32], // #0B1220
        }),
        renderTextMaskSprite({
          ffmpegBin: params.ffmpegBin,
          text: 'in',
          fontSize: sloganFontSize * oversample,
          fontPath: boldFont,
          maxWidth: textMaxW,
          color: [11, 18, 32], // #0B1220
        }),
        renderTextMaskSprite({
          ffmpegBin: params.ffmpegBin,
          text: 'one',
          fontSize: sloganFontSize * oversample,
          fontPath: boldFont,
          maxWidth: textMaxW,
          color: [0, 113, 227], // #0071E3
        }),
      ];

      const ctaSprite = renderTextMaskSprite({
        ffmpegBin: params.ffmpegBin,
        text: 'Create for Free',
        fontSize: ctaFontSize * oversample,
        fontPath: boldFont,
        maxWidth: textMaxW,
        color: [11, 18, 32],
      });

      const urlSprite = renderTextMaskSprite({
        ffmpegBin: params.ffmpegBin,
        text: 'www.clipperbalkan.com',
        fontSize: urlFontSize * oversample,
        fontPath: regularFont,
        maxWidth: textMaxW,
        color: [0, 113, 227],
      });

      // 3. Stream exact computeOutroTimelineState(t) frames into FFmpeg H.264 encoder
      const totalFrames = Math.max(1, Math.round(dur * fps));
      const frameBuf = Buffer.allocUnsafe(width * height * 3);

      const ff = spawn(
        params.ffmpegBin,
        [
          '-y',
          '-hide_banner',
          '-loglevel',
          'error',
          '-f',
          'rawvideo',
          '-pix_fmt',
          'rgb24',
          '-s',
          `${width}x${height}`,
          '-r',
          String(fps),
          '-i',
          'pipe:0',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '19',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          tmpOut,
        ],
        { stdio: ['pipe', 'ignore', 'pipe'] }
      );

      let stderr = '';
      ff.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });

      const exitPromise = new Promise<number | null>((resolve, reject) => {
        ff.once('error', reject);
        ff.once('close', (code) => resolve(code));
      });

      const stdin = ff.stdin;
      if (!stdin) {
        throw new Error('FFmpeg stdin unavailable for outro render');
      }

      for (let f = 0; f < totalFrames; f++) {
        const localSec = Math.min(dur, f / fps);
        const state = computeOutroTimelineState(localSec);

        // Reset frame to pure white + subtle blue radial studio halo
        frameBuf.set(backdropRgb);

        // Phase 1-3: Logo slam-in -> rapid vertical shake -> snappy pop-out vanish
        if (state.logoAlpha > 0.01 && state.logoScale > 0.01) {
          const emblemCenterY = cy + state.logoOffsetY * baseDim;
          const glowR = emblemBaseSize * 0.62 * Math.max(0.35, state.logoScale);
          const glowY = emblemCenterY + baseDim * 0.022;
          compositeRadialContactGlow(
            frameBuf,
            width,
            height,
            cx,
            glowY,
            glowR,
            state.logoAlpha * 0.85
          );

          const shiftHigh = Math.sin(localSec * 7.5) * 0.5 + 0.5 > 0.5;
          compositeRgbaSpriteAffine(
            frameBuf,
            width,
            height,
            shiftHigh ? emblemB : emblemA,
            cx,
            emblemCenterY,
            emblemBaseSize * state.logoScale,
            state.logoRotationRad,
            state.logoAlpha
          );
        }

        // Phase 4: Stacked slogan words ("All" / "in" / "one")
        for (let idx = 0; idx < state.words.length; idx++) {
          const word = state.words[idx];
          if (word.alpha <= 0.01) continue;
          const rowY = cy + (idx - 1) * lineGap + word.offsetY * baseDim;
          compositeTextMaskScaled(
            frameBuf,
            width,
            height,
            wordSprites[idx],
            cx,
            rowY,
            word.scale / oversample,
            word.alpha
          );
        }

        // Phase 5: Final CTA ("Create for Free" + "www.clipperbalkan.com")
        if (state.ctaAlpha > 0.01) {
          const ctaY = cy - baseDim * 0.025 + state.ctaOffsetY * baseDim;
          compositeTextMaskScaled(
            frameBuf,
            width,
            height,
            ctaSprite,
            cx,
            ctaY,
            state.ctaScale / oversample,
            state.ctaAlpha
          );
        }

        if (state.urlAlpha > 0.01) {
          const urlY = cy + baseDim * 0.068 + state.urlOffsetY * baseDim;
          compositeTextMaskScaled(
            frameBuf,
            width,
            height,
            urlSprite,
            cx,
            urlY,
            1 / oversample,
            state.urlAlpha
          );
        }

        if (!stdin.write(frameBuf)) {
          await new Promise<void>((resolve) => stdin.once('drain', resolve));
        }
      }

      stdin.end();
      const exitCode = await exitPromise;
      if (exitCode !== 0 || !fs.existsSync(tmpOut) || fs.statSync(tmpOut).size < 4000) {
        throw new Error(`Outro FFmpeg encode failed (code=${exitCode}): ${stderr.slice(-300)}`);
      }

      fs.renameSync(tmpOut, cachePath);
      return cachePath;
    } catch {
      try {
        if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
      } catch {
        // Ignore cleanup failure
      }
      return null;
    } finally {
      inFlightOutroRenders.delete(cachePath);
    }
  })();

  inFlightOutroRenders.set(cachePath, job);
  return job;
}

export interface ServerBrandingFilterResult {
  filterParts: string[];
  outputVideoLabel: string;
  needsLogoInput: boolean;
  usesOutroVideoInput: boolean;
}

/**
 * Builds the FFmpeg filter_complex video pipeline for /api/export-server:
 * 1. Aspect framing (cover or contain-blur) + optional burned ASS subtitles
 * 2. Exact ClipStudio rounded emblem + "ClipStudio" watermark when enabled on the canvas
 * 3. Exact pre-rendered timeline End Scene clip concatenated ONLY when present on the timeline (`outroDurationSec > 0.1`)
 */
export function buildServerBrandingVideoFilter(params: {
  width: number;
  height: number;
  fps: number;
  fitMode?: 'cover' | 'contain-blur';
  assPath?: string | null;
  watermark: WatermarkSettings;
  outroDurationSec: number;
  logoInputIndex?: number;
  outroVideoInputIndex?: number;
  boldFontPath: string | null;
}): ServerBrandingFilterResult {
  const {
    width,
    height,
    fps,
    fitMode = 'cover',
    assPath,
    watermark,
    outroDurationSec,
    logoInputIndex,
    outroVideoInputIndex,
    boldFontPath,
  } = params;

  const filterParts: string[] = [];
  const hasOutro = outroDurationSec > 0.1;
  const hasWatermark = Boolean(watermark?.enabled);
  const usesOutroVideoInput = hasOutro && outroVideoInputIndex !== undefined;
  const needsLogoInput = hasWatermark && logoInputIndex !== undefined;
  const fontArg = boldFontPath ? `fontfile='${escapeDrawtextFontPath(boldFontPath)}':` : '';
  const baseDim = Math.min(width, height);

  // 1. Frame scaling (cover crop vs contain-blur)
  let curV = '[v_framed]';
  if (fitMode === 'contain-blur') {
    const blurSigma = Math.max(12, Math.round(baseDim * 0.024));
    filterParts.push(
      `[0:v]split=2[bg_src][fg_src]`,
      `[bg_src]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},gblur=sigma=${blurSigma}:steps=2[bg_blur]`,
      `[fg_src]scale=${width}:${height}:force_original_aspect_ratio=decrease[fg_fit]`,
      `[bg_blur][fg_fit]overlay=(W-w)/2:(H-h)/2,fps=${fps},format=yuv420p${curV}`
    );
  } else {
    filterParts.push(
      `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=${fps},format=yuv420p${curV}`
    );
  }

  // 2. Burned-in ASS subtitles
  if (assPath) {
    const nextV = '[v_sub]';
    filterParts.push(`${curV}ass='${assPath}'${nextV}`);
    curV = nextV;
  }

  // 3. ClipStudio Watermark (exact rounded folded blue play emblem + crisp white "ClipStudio" wordmark)
  if (hasWatermark) {
    const scaleFactor = baseDim / 1080;
    const s = Math.max(0.5, Math.min(2.2, watermark.scale)) * scaleFactor;
    const iconSize = Math.max(16, Math.round(42 * s));
    const fontSize = Math.max(12, Math.round(28 * s));
    const gap = Math.max(4, Math.round(10 * s));
    const approxTextW = Math.round(fontSize * 5.2);
    const totalW = iconSize + gap + approxTextW;
    const cx = Math.round((watermark.x / 100) * width);
    const cy = Math.round((watermark.y / 100) * height);
    const startX = Math.max(8, Math.min(width - totalW - 8, Math.round(cx - totalW / 2)));
    const iconY = Math.max(4, Math.min(height - iconSize - 4, Math.round(cy - iconSize / 2)));
    const textX = startX + iconSize + gap;
    const textY = Math.max(4, Math.round(cy - fontSize * 0.52));

    if (logoInputIndex !== undefined) {
      filterParts.push(
        `[${logoInputIndex}:v]scale=${iconSize}:${iconSize}:flags=lanczos[wm_icon]`,
        `${curV}[wm_icon]overlay=x=${startX}:y=${iconY}:shortest=0[v_wm_icon]`
      );
      curV = '[v_wm_icon]';
    }

    const shadowOffset = Math.max(1, Math.round(2 * s));
    filterParts.push(
      `${curV}drawtext=${fontArg}text='${escapeDrawtextValue('ClipStudio')}':fontsize=${fontSize}:fontcolor=white:x=${textX}:y=${textY}:shadowcolor=black@0.75:shadowx=${shadowOffset}:shadowy=${shadowOffset}[v_wm]`
    );
    curV = '[v_wm]';
  }

  // 4. Default timeline End Scene clip (ONLY when present on the timeline!)
  if (hasOutro && outroVideoInputIndex !== undefined) {
    const mainNorm = '[v_main_norm]';
    filterParts.push(
      `${curV}setsar=1,setpts=PTS-STARTPTS,format=yuv420p${mainNorm}`,
      `[${outroVideoInputIndex}:v]scale=${width}:${height},fps=${fps},setsar=1,setpts=PTS-STARTPTS,format=yuv420p[v_outro]`,
      `${mainNorm}[v_outro]concat=n=2:v=1:a=0,format=yuv420p[vout]`
    );
    return {
      filterParts,
      outputVideoLabel: '[vout]',
      needsLogoInput,
      usesOutroVideoInput: true,
    };
  }

  filterParts.push(`${curV}setsar=1,format=yuv420p[vout]`);
  return {
    filterParts,
    outputVideoLabel: '[vout]',
    needsLogoInput,
    usesOutroVideoInput: false,
  };
}
