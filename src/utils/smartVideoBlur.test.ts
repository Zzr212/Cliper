import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectObjectRegionFromRgba,
  extractObjectTemplateFromRgba,
  trackObjectTemplateNccFromRgba,
} from './smartVideoBlur';

function createSyntheticScene(
  w: number,
  h: number,
  obj: { x: number; y: number; w: number; h: number; r: number; g: number; b: number; patterned?: boolean }
): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let py = 0; py < h; py += 1) {
    for (let px = 0; px < w; px += 1) {
      const idx = (py * w + px) * 4;
      // Road/sky gradient background
      const isSky = py < h * 0.45;
      rgba[idx] = isSky ? 180 : 60;
      rgba[idx + 1] = isSky ? 195 : 64;
      rgba[idx + 2] = isSky ? 215 : 68;
      rgba[idx + 3] = 255;

      const inObj =
        px >= obj.x && px < obj.x + obj.w && py >= obj.y && py < obj.y + obj.h;
      if (inObj) {
        const stripe = obj.patterned && (py - obj.y) % 4 === 0 ? -18 : 0;
        const badge =
          obj.patterned &&
          Math.abs(px - (obj.x + obj.w * 0.5)) < obj.w * 0.16 &&
          Math.abs(py - (obj.y + obj.h * 0.35)) < obj.h * 0.12
            ? 30
            : 0;
        rgba[idx] = Math.max(0, Math.min(255, obj.r + stripe + badge));
        rgba[idx + 1] = Math.max(0, Math.min(255, obj.g + stripe + badge));
        rgba[idx + 2] = Math.max(0, Math.min(255, obj.b + stripe + badge));
      }
    }
  }
  return rgba;
}

test('Sobel edge-barrier flood-fill accurately isolates a vehicle silhouette', () => {
  const w = 128;
  const h = 96;
  // Truck centered around (x=54..94 -> ~58%, y=34..74 -> ~56%)
  const frame = createSyntheticScene(w, h, {
    x: 54,
    y: 34,
    w: 40,
    h: 36,
    r: 225,
    g: 42,
    b: 38,
    patterned: true,
  });

  const result = detectObjectRegionFromRgba(frame, w, h, 58, 55);
  assert.ok(Math.abs(result.x - 58) <= 6, `Expected center x ~58, got ${result.x}`);
  assert.ok(Math.abs(result.y - 54) <= 6, `Expected center y ~54, got ${result.y}`);
  assert.ok(result.widthPct >= 25 && result.widthPct <= 42, `Expected width ~33%, got ${result.widthPct}`);
  assert.ok(result.heightPct >= 30 && result.heightPct <= 48, `Expected height ~40%, got ${result.heightPct}`);
});

test('NCC visual template tracker follows a moving vehicle accurately across frames', () => {
  const w = 128;
  const h = 96;
  const frame1 = createSyntheticScene(w, h, {
    x: 24,
    y: 36,
    w: 30,
    h: 26,
    r: 220,
    g: 195,
    b: 50,
    patterned: true,
  });

  const initialBox = {
    x: ((24 + 15) / (w - 1)) * 100,
    y: ((36 + 13) / (h - 1)) * 100,
    widthPct: (30 / w) * 100,
    heightPct: (26 / h) * 100,
  };

  const template = extractObjectTemplateFromRgba(frame1, w, h, initialBox);
  assert.ok(template, 'Template should be extracted');

  // Frame 2: vehicle moved +14 pixels right and +4 pixels down
  const frame2 = createSyntheticScene(w, h, {
    x: 38,
    y: 40,
    w: 30,
    h: 26,
    r: 220,
    g: 195,
    b: 50,
    patterned: true,
  });

  const tracked = trackObjectTemplateNccFromRgba(frame2, w, h, initialBox, template!, 0.5);
  const expectedX = ((38 + 15) / (w - 1)) * 100;
  const expectedY = ((40 + 13) / (h - 1)) * 100;

  assert.ok(tracked.score > 0.65, `Expected strong NCC score > 0.65, got ${tracked.score}`);
  assert.ok(
    Math.abs(tracked.keyframe.x - expectedX) <= 3.5,
    `Expected tracked X ~${expectedX.toFixed(1)}, got ${tracked.keyframe.x}`
  );
  assert.ok(
    Math.abs(tracked.keyframe.y - expectedY) <= 3.5,
    `Expected tracked Y ~${expectedY.toFixed(1)}, got ${tracked.keyframe.y}`
  );
});
