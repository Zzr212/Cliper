import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SERVER_WATERMARK,
  buildServerBrandingVideoFilter,
  generateClipStudioLogoPng,
  normalizeServerWatermark,
} from './serverBranding';

test('generateClipStudioLogoPng produces a valid RGBA PNG with ClipStudio blue emblem', () => {
  const png = generateClipStudioLogoPng(96);
  // PNG magic header
  assert.deepEqual(
    Array.from(png.subarray(0, 8)),
    [137, 80, 78, 71, 13, 10, 26, 10]
  );
  // IHDR width & height = 96
  assert.equal(png.readUInt32BE(16), 96);
  assert.equal(png.readUInt32BE(20), 96);
  assert.ok(png.length > 300, 'PNG should contain compressed logo image data');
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

test('buildServerBrandingVideoFilter includes both logo watermark and 3s End Scene outro by default', () => {
  const res = buildServerBrandingVideoFilter({
    width: 1080,
    height: 1920,
    fps: 30,
    fitMode: 'cover',
    watermark: DEFAULT_SERVER_WATERMARK,
    outroDurationSec: 3.0,
    logoInputIndex: 2,
    boldFontPath: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  });
  const joined = res.filterParts.join(';');
  assert.equal(res.outputVideoLabel, '[vout]');
  assert.equal(res.needsLogoInput, true);
  // Splits logo for both watermark and outro
  assert.ok(joined.includes('[2:v]split=2[logo_wm_raw][logo_outro_raw]'));
  // Watermark wordmark
  assert.ok(joined.includes("text='ClipStudio'"));
  // End Scene white backdrop + slogan + CTA + concat
  assert.ok(joined.includes('color=c=white:s=1080x1920:r=30:d=3'));
  assert.ok(joined.includes("text='All'"));
  assert.ok(joined.includes("text='Create for Free'"));
  assert.ok(joined.includes("text='www.clipperbalkan.com'"));
  assert.ok(joined.includes('concat=n=2:v=1:a=0'));
});

test('buildServerBrandingVideoFilter omits watermark and outro cleanly when user removes them', () => {
  const res = buildServerBrandingVideoFilter({
    width: 1080,
    height: 1920,
    fps: 30,
    fitMode: 'contain-blur',
    watermark: { enabled: false, x: 26, y: 10.5, scale: 1 },
    outroDurationSec: 0,
    logoInputIndex: 2,
    boldFontPath: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  });
  const joined = res.filterParts.join(';');
  assert.equal(res.needsLogoInput, false);
  assert.ok(joined.includes('gblur='));
  assert.ok(!joined.includes("text='ClipStudio'"));
  assert.ok(!joined.includes('concat=n=2:v=1:a=0'));
});
