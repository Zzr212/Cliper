import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import ffmpegPath from 'ffmpeg-static';
import {
  DEFAULT_SERVER_WATERMARK,
  buildServerBrandingVideoFilter,
  ensureServerOutroClip,
  generateClipStudioLogoPng,
  normalizeServerWatermark,
  rasterizeClipStudioEmblemRgba,
} from './serverBranding';

test('rasterizeClipStudioEmblemRgba reproduces the exact rounded folded ClipStudio emblem geometry & colors', () => {
  const { width, height, rgba } = rasterizeClipStudioEmblemRgba(100, { supersample: 4 });
  assert.equal(width, 100);
  assert.equal(height, 100);

  const pxAt = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return [rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]];
  };

  // Corners outside rounded silhouette must be fully transparent
  assert.equal(pxAt(5, 5)[3], 0);
  assert.equal(pxAt(18, 12)[3], 0, 'Top-left corner must be rounded (not a sharp triangle corner)');
  assert.equal(pxAt(95, 50)[3], 0);

  // Upper-left rounded base body: deep cobalt/royal blue
  const [br, bg, bb, ba] = pxAt(30, 30);
  assert.equal(ba, 255);
  assert.ok(bb > 120 && bb > bg && br < 20, `Base body should be royal blue, got [${br},${bg},${bb}]`);

  // Right recessed navy shadow fold: noticeably darker navy than base
  const [sr, sg, sb, sa] = pxAt(66, 52);
  assert.equal(sa, 255);
  assert.ok(sb < 130 && sg < 45 && sr < 10, `Shadow fold should be deep navy, got [${sr},${sg},${sb}]`);

  // Lower-left sweeping bright-blue foreground ribbon
  const [rr, rg, rb, ra] = pxAt(34, 72);
  assert.equal(ra, 255);
  assert.ok(rb > 200 && rg > 80, `Foreground ribbon should be bright blue, got [${rr},${rg},${rb}]`);
});

test('generateClipStudioLogoPng encodes a valid RGBA PNG with exact dimensions', () => {
  const png = generateClipStudioLogoPng(96);
  assert.deepEqual(
    Array.from(png.subarray(0, 8)),
    [137, 80, 78, 71, 13, 10, 26, 10]
  );
  assert.equal(png.readUInt32BE(16), 96);
  assert.equal(png.readUInt32BE(20), 96);
  assert.ok(png.length > 500, 'PNG should contain compressed rounded emblem data');
});

test('normalizeServerWatermark defaults to enabled ClipStudio watermark and honors explicit disable', () => {
  const def = normalizeServerWatermark(undefined);
  assert.deepEqual(def, DEFAULT_SERVER_WATERMARK);
  assert.equal(def.enabled, true);

  const disabled = normalizeServerWatermark({ enabled: false, x: 50, y: 50, scale: 1 });
  assert.equal(disabled.enabled, false);

  const clamped = normalizeServerWatermark({ enabled: true, x: 150, y: -20, scale: 9 });
  assert.equal(clamped.x, 96);
  assert.equal(clamped.y, 4);
  assert.equal(clamped.scale, 2.2);
});

test('buildServerBrandingVideoFilter overlays watermark and concats exact pre-rendered timeline End Scene when present', () => {
  const res = buildServerBrandingVideoFilter({
    width: 1080,
    height: 1920,
    fps: 30,
    fitMode: 'cover',
    watermark: DEFAULT_SERVER_WATERMARK,
    outroDurationSec: 3.0,
    logoInputIndex: 2,
    outroVideoInputIndex: 3,
    boldFontPath: '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
  });
  const joined = res.filterParts.join(';');
  assert.equal(res.outputVideoLabel, '[vout]');
  assert.equal(res.needsLogoInput, true);
  assert.equal(res.usesOutroVideoInput, true);
  assert.ok(joined.includes('[2:v]scale='));
  assert.ok(joined.includes("text='ClipStudio'"));
  assert.ok(joined.includes('[3:v]scale=1080:1920,fps=30,setsar=1,setpts=PTS-STARTPTS,format=yuv420p[v_outro]'));
  assert.ok(joined.includes('[v_main_norm][v_outro]concat=n=2:v=1:a=0,format=yuv420p[vout]'));
});

test('buildServerBrandingVideoFilter omits watermark and End Scene cleanly when user deletes them from timeline', () => {
  const res = buildServerBrandingVideoFilter({
    width: 1080,
    height: 1920,
    fps: 30,
    fitMode: 'contain-blur',
    watermark: { enabled: false, x: 26, y: 10.5, scale: 1 },
    outroDurationSec: 0,
    logoInputIndex: 2,
    outroVideoInputIndex: 3,
    boldFontPath: '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
  });
  const joined = res.filterParts.join(';');
  assert.equal(res.needsLogoInput, false);
  assert.equal(res.usesOutroVideoInput, false);
  assert.ok(joined.includes('gblur='));
  assert.ok(!joined.includes("text='ClipStudio'"));
  assert.ok(!joined.includes('concat=n=2:v=1:a=0'));
});

test('ensureServerOutroClip renders and caches a valid MP4 matching the exact timeline outroRenderer choreography', async () => {
  const { execFileSync } = await import('child_process');
  const bin = fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : ffmpegPath || 'ffmpeg';
  const t0 = Date.now();
  const outPath = await ensureServerOutroClip({
    width: 360,
    height: 640,
    fps: 24,
    durationSec: 3.0,
    ffmpegBin: bin,
  });
  assert.ok(outPath, 'ensureServerOutroClip should return a rendered MP4 path');
  assert.ok(fs.existsSync(outPath), 'Rendered End Scene MP4 must exist');
  const size = fs.statSync(outPath).size;
  assert.ok(size > 12_000, `Rendered End Scene MP4 should have real animated frames, got ${size} bytes`);

  // Verify all 3 visual beats actually contain dark/blue rendered pixels (not blank white)
  const countDarkOrBluePixels = (sec: number): number => {
    const raw = execFileSync(bin, [
      '-hide_banner',
      '-loglevel',
      'error',
      '-ss',
      sec.toFixed(2),
      '-i',
      outPath,
      '-frames:v',
      '1',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1',
    ]);
    let count = 0;
    for (let i = 0; i + 2 < raw.length; i += 3) {
      if (raw[i] < 160 || raw[i + 1] < 160) count += 1;
    }
    return count;
  };
  assert.ok(countDarkOrBluePixels(0.5) > 2000, 'Logo phase (0.5s) must render the ClipStudio emblem');
  assert.ok(countDarkOrBluePixels(1.75) > 1500, 'Slogan phase (1.75s) must render All / in / one');
  assert.ok(countDarkOrBluePixels(2.65) > 800, 'CTA phase (2.65s) must render Create for Free + URL');

  // Repeat call hits disk cache near-instantly
  const tCacheStart = Date.now();
  const cachedPath = await ensureServerOutroClip({
    width: 360,
    height: 640,
    fps: 24,
    durationSec: 3.0,
    ffmpegBin: bin,
  });
  assert.equal(cachedPath, outPath);
  assert.ok(Date.now() - tCacheStart < 50, `Cached lookup should be instant (first render took ${Date.now() - t0}ms)`);
});
