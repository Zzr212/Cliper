import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeLassoRegionFromPoints,
  createBlurRegion,
  detectObjectRegionFromRgba,
  interpolateBlurRegionAtTime,
  trackObjectKeyframeFromRgba,
} from './smartVideoBlur';

test('Mode 1 (detect): detectObjectRegionFromRgba isolates a colored object (e.g. vehicle) around seed point', () => {
  const width = 40;
  const height = 40;
  const rgba = new Uint8ClampedArray(width * height * 4);

  // Fill background dark gray (30, 35, 40)
  for (let i = 0; i < width * height; i += 1) {
    rgba[i * 4] = 30;
    rgba[i * 4 + 1] = 35;
    rgba[i * 4 + 2] = 40;
    rgba[i * 4 + 3] = 255;
  }

  // Paint a bright red car rectangle from x=12..24, y=16..24
  for (let y = 16; y <= 24; y += 1) {
    for (let x = 12; x <= 24; x += 1) {
      const idx = (y * width + x) * 4;
      rgba[idx] = 230;
      rgba[idx + 1] = 45;
      rgba[idx + 2] = 45;
    }
  }

  // User clicks & holds at (45%, 50%) which lands inside the red vehicle
  const diag = detectObjectRegionFromRgba(rgba, width, height, 45, 50);
  assert.ok(diag.confidence >= 0.8);
  assert.ok(diag.widthPct >= 20 && diag.widthPct <= 48);
  assert.ok(diag.heightPct >= 15 && diag.heightPct <= 38);
  assert.ok(diag.dominantRgb[0] > 180);

  // Move the red vehicle to the right (x=20..32) at t=1.5s and verify tracker follows it!
  const rgbaFrame2 = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    rgbaFrame2[i * 4] = 30;
    rgbaFrame2[i * 4 + 1] = 35;
    rgbaFrame2[i * 4 + 2] = 40;
    rgbaFrame2[i * 4 + 3] = 255;
  }
  for (let y = 16; y <= 24; y += 1) {
    for (let x = 20; x <= 32; x += 1) {
      const idx = (y * width + x) * 4;
      rgbaFrame2[idx] = 230;
      rgbaFrame2[idx + 1] = 45;
      rgbaFrame2[idx + 2] = 45;
    }
  }

  const tracked = trackObjectKeyframeFromRgba(
    rgbaFrame2,
    width,
    height,
    diag,
    diag.dominantRgb,
    1.5
  );
  assert.ok(tracked.x > diag.x + 5, `expected tracked x (${tracked.x}) > initial x (${diag.x})`);
});

test('Mode 2 (lasso) and Mode 3 (frame-zone) + interpolateBlurRegionAtTime work across 3s window', () => {
  const lasso = computeLassoRegionFromPoints([
    { x: 20, y: 30 },
    { x: 45, y: 28 },
    { x: 48, y: 55 },
    { x: 22, y: 58 },
  ]);
  assert.ok(lasso.widthPct >= 25);
  assert.ok(lasso.heightPct >= 25);
  assert.equal(lasso.polygonPoints.length, 4);

  const region = createBlurRegion({
    mode: 'detect',
    start: 2.0,
    durationSec: 3.0,
    maxTimelineDuration: 12,
    x: 25,
    y: 50,
    widthPct: 24,
    heightPct: 18,
    confirmed: false,
    keyframes: [
      { time: 2.0, x: 25, y: 50, widthPct: 24, heightPct: 18 },
      { time: 5.0, x: 75, y: 50, widthPct: 24, heightPct: 18 },
    ],
  });

  // Unconfirmed by default in detect mode until user clicks Confirm
  assert.equal(region.confirmed, false);
  assert.equal(region.start, 2.0);
  assert.equal(region.end, 5.0);

  // Outside [2.0, 5.0] -> null
  assert.equal(interpolateBlurRegionAtTime(region, 1.0), null);
  assert.equal(interpolateBlurRegionAtTime(region, 6.0), null);

  // Midpoint at t=3.5s -> x interpolated cleanly to 50%!
  const mid = interpolateBlurRegionAtTime(region, 3.5);
  assert.ok(mid);
  assert.equal(mid.x, 50);
  assert.equal(mid.deltaX, 25);
});
