import fs from 'fs';
import zlib from 'zlib';
import type { WatermarkSettings } from '../types/studio';

export const DEFAULT_SERVER_WATERMARK: WatermarkSettings = {
  enabled: true,
  x: 26,
  y: 10.5,
  scale: 1,
};

const BOLD_FONT_CANDIDATES = [
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
  '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf',
  '/usr/share/fonts/truetype/freefont/FreeSansBold.ttf',
  '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf',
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

function pointInPolygon(px: number, py: number, poly: ReadonlyArray<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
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
 * Generates a crisp anti-aliased RGBA PNG of the ClipStudio folded cobalt/sky-blue play emblem
 * matching drawWatermarkOnCanvas & ClipStudioLogo (pure Node, zero native deps).
 */
export function generateClipStudioLogoPng(sizePx = 160): Buffer {
  const size = Math.max(32, Math.min(512, Math.round(sizePx)));
  const rgba = new Uint8Array(size * size * 4);

  // Polygons in 64x64 coordinate space matching drawWatermarkOnCanvas
  const backRibbon: ReadonlyArray<[number, number]> = [
    [13, 10],
    [55, 32],
    [28, 37],
    [13, 25],
  ];
  const foldShadow: ReadonlyArray<[number, number]> = [
    [55, 32],
    [29, 36],
    [22, 47],
    [55, 32],
  ];
  const frontRibbon: ReadonlyArray<[number, number]> = [
    [13, 24],
    [55, 32],
    [13, 55],
  ];

  // 2x2 supersampling for smooth anti-aliased edges
  const offsets = [0.25, 0.75];

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (const oy of offsets) {
        for (const ox of offsets) {
          const ux = ((px + ox) / size) * 64;
          const uy = ((py + oy) / size) * 64;

          let sr = 0;
          let sg = 0;
          let sb = 0;
          let sa = 0;

          if (pointInPolygon(ux, uy, frontRibbon)) {
            // Front ribbon: #0071E3 -> #004BB5 diagonal gradient
            const t = Math.max(0, Math.min(1, ((ux - 13) + (uy - 24)) / 66));
            sr = 0 + t * 0;
            sg = 113 + t * (75 - 113);
            sb = 227 + t * (181 - 227);
            sa = 1;
            // Subtle darker inner fold near upper-right edge
            if (ux > 34 && uy < 38) {
              const foldMix = Math.max(0, Math.min(0.45, (ux - 34) / 28));
              sr *= 1 - foldMix;
              sg *= 1 - foldMix * 0.6;
              sb *= 1 - foldMix * 0.3;
            }
          } else if (pointInPolygon(ux, uy, backRibbon)) {
            // Back ribbon: #38BDF8 -> #0284C7 diagonal gradient
            const t = Math.max(0, Math.min(1, ((ux - 13) + (uy - 10)) / 56));
            sr = 56 + t * (2 - 56);
            sg = 189 + t * (132 - 189);
            sb = 248 + t * (199 - 248);
            sa = 1;
          } else if (pointInPolygon(ux, uy, foldShadow)) {
            sr = 0;
            sg = 45;
            sb = 135;
            sa = 0.85;
          }

          accR += sr * sa;
          accG += sg * sa;
          accB += sb * sa;
          accA += sa;
        }
      }

      const idx = (py * size + px) * 4;
      if (accA > 0) {
        const avgA = accA / 4;
        rgba[idx] = Math.round(accR / accA);
        rgba[idx + 1] = Math.round(accG / accA);
        rgba[idx + 2] = Math.round(accB / accA);
        rgba[idx + 3] = Math.round(avgA * 255);
      }
    }
  }

  return encodeRgbaPng(size, size, rgba);
}

export interface ServerBrandingFilterResult {
  filterParts: string[];
  outputVideoLabel: string;
  needsLogoInput: boolean;
}

/**
 * Builds the FFmpeg filter_complex video pipeline for /api/export-server:
 * 1. Aspect framing (cover or contain-blur) + optional burned ASS subtitles
 * 2. ClipStudio logo + wordmark watermark (matching drawWatermarkOnCanvas) when enabled
 * 3. Default 3.0s animated ClipStudio End-Scene Outro concatenated onto the video when outroDurationSec > 0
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
    boldFontPath,
  } = params;

  const filterParts: string[] = [];
  const hasOutro = outroDurationSec > 0.1;
  const hasWatermark = Boolean(watermark?.enabled);
  const needsLogoInput = (hasWatermark || hasOutro) && logoInputIndex !== undefined;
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

  // Split logo stream if both watermark AND outro need it
  let wmLogoLabel: string | null = null;
  let outroLogoLabel: string | null = null;
  if (logoInputIndex !== undefined) {
    if (hasWatermark && hasOutro) {
      filterParts.push(`[${logoInputIndex}:v]split=2[logo_wm_raw][logo_outro_raw]`);
      wmLogoLabel = '[logo_wm_raw]';
      outroLogoLabel = '[logo_outro_raw]';
    } else if (hasWatermark) {
      wmLogoLabel = `[${logoInputIndex}:v]`;
    } else if (hasOutro) {
      outroLogoLabel = `[${logoInputIndex}:v]`;
    }
  }

  // 3. ClipStudio Watermark (blue play emblem + crisp white "ClipStudio" wordmark at exact x%, y%, scale)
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

    if (wmLogoLabel) {
      filterParts.push(
        `${wmLogoLabel}scale=${iconSize}:${iconSize}:flags=lanczos[wm_icon]`,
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

  // Normalize main video timestamps before concat
  if (hasOutro) {
    const dur = Math.max(0.5, Math.min(10, Number(outroDurationSec.toFixed(2))));
    const mainNorm = '[v_main_norm]';
    filterParts.push(`${curV}setsar=1,setpts=PTS-STARTPTS${mainNorm}`);

    // 4. Default 3.0s ClipStudio End-Scene Outro matching outroRenderer.ts choreography:
    //    0.00–1.08s: Pure white backdrop + ClipStudio blue play emblem with vertical energy bounce
    //    1.12–2.10s: Stacked bold slogan "All" / "in" / "one" (#0071E3 accent)
    //    2.14–3.00s: Bold "Create for Free" + "www.clipperbalkan.com" (#0071E3)
    const outroBg = '[outro_bg]';
    filterParts.push(
      `color=c=white:s=${width}x${height}:r=${fps}:d=${dur},format=yuv420p${outroBg}`
    );

    let outroCur = outroBg;
    if (outroLogoLabel) {
      const emblemSize = Math.max(64, Math.round(baseDim * 0.34));
      const shakeAmp = Math.max(6, Math.round(baseDim * 0.032));
      filterParts.push(
        `${outroLogoLabel}scale=${emblemSize}:${emblemSize}:flags=lanczos[outro_icon]`,
        `${outroCur}[outro_icon]overlay=x='(W-w)/2':y='(H-h)/2+${shakeAmp}*sin(t*32)*between(t,0.52,0.96)':enable='between(t,0,1.08)'[outro_l]`
      );
      outroCur = '[outro_l]';
    }

    const sloganSize = Math.max(28, Math.round(baseDim * 0.145));
    const lineGap = Math.round(sloganSize * 1.08);
    const ctaSize = Math.max(22, Math.round(baseDim * 0.088));
    const urlSize = Math.max(14, Math.round(baseDim * 0.044));

    const drawSteps = [
      // Stacked slogan ("All" / "in" / "one")
      `drawtext=${fontArg}text='${escapeDrawtextValue('All')}':fontsize=${sloganSize}:fontcolor=0x0B1220:x='(w-text_w)/2':y='(h-text_h)/2-${lineGap}':enable='between(t,1.12,2.10)'`,
      `drawtext=${fontArg}text='${escapeDrawtextValue('in')}':fontsize=${sloganSize}:fontcolor=0x0B1220:x='(w-text_w)/2':y='(h-text_h)/2':enable='between(t,1.34,2.10)'`,
      `drawtext=${fontArg}text='${escapeDrawtextValue('one')}':fontsize=${sloganSize}:fontcolor=0x0071E3:x='(w-text_w)/2':y='(h-text_h)/2+${lineGap}':enable='between(t,1.56,2.10)'`,
      // Final CTA ("Create for Free" + "www.clipperbalkan.com")
      `drawtext=${fontArg}text='${escapeDrawtextValue('Create for Free')}':fontsize=${ctaSize}:fontcolor=0x0B1220:x='(w-text_w)/2':y='(h-text_h)/2-${Math.round(baseDim * 0.03)}':enable='gte(t,2.14)'`,
      `drawtext=${fontArg}text='${escapeDrawtextValue('www.clipperbalkan.com')}':fontsize=${urlSize}:fontcolor=0x0071E3:x='(w-text_w)/2':y='(h-text_h)/2+${Math.round(baseDim * 0.068)}':enable='gte(t,2.30)'`,
    ];

    filterParts.push(
      `${outroCur}${drawSteps.join(',')},setsar=1,setpts=PTS-STARTPTS[v_outro]`,
      `${mainNorm}[v_outro]concat=n=2:v=1:a=0,format=yuv420p[vout]`
    );
    return { filterParts, outputVideoLabel: '[vout]', needsLogoInput };
  }

  filterParts.push(`${curV}setsar=1,format=yuv420p[vout]`);
  return { filterParts, outputVideoLabel: '[vout]', needsLogoInput };
}
