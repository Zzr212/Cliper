import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FULL_CROP,
  computeBlurCoverDrawRect,
  computeForegroundContainRect,
  detectActiveContentCrop,
} from './blurBackdrop';

test('detectActiveContentCrop detects baked-in top and bottom black letterbox bars', () => {
  const W = 48;
  const H = 48;
  const rgba = new Uint8ClampedArray(W * H * 4);
  // Paint bright video content ONLY in middle rows [14..33] (simulating 16:9 inside 9:16 recording)
  for (let y = 14; y <= 33; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const i = (y * W + x) * 4;
      rgba[i] = 180;
      rgba[i + 1] = 150;
      rgba[i + 2] = 120;
      rgba[i + 3] = 255;
    }
  }

  const crop = detectActiveContentCrop(rgba, W, H);
  assert.ok(crop.sy > 0.25 && crop.sy < 0.36, `expected sy near 0.31, got ${crop.sy}`);
  assert.ok(crop.sh > 0.34 && crop.sh < 0.45, `expected sh near 0.38, got ${crop.sh}`);
  assert.equal(crop.sx, 0);
  assert.equal(crop.sw, 1);
});

test('detectActiveContentCrop returns FULL_CROP when there are no black bars or frame is all black', () => {
  const W = 48;
  const H = 48;
  const allBlack = new Uint8ClampedArray(W * H * 4);
  assert.deepEqual(detectActiveContentCrop(allBlack, W, H), FULL_CROP);

  const allBright = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < allBright.length; i += 4) {
    allBright[i] = 120;
    allBright[i + 1] = 120;
    allBright[i + 2] = 120;
    allBright[i + 3] = 255;
  }
  assert.deepEqual(detectActiveContentCrop(allBright, W, H), FULL_CROP);
});

test('computeBlurCoverDrawRect always covers full destination frame edge-to-edge with overscan', () => {
  // 16:9 horizontal video into 9:16 portrait TikTok canvas
  const rect = computeBlurCoverDrawRect(1920, 1080, 1080, 1920, FULL_CROP, 1.12);
  assert.ok(rect.dw >= 1080, `dw must cover width: ${rect.dw}`);
  assert.ok(rect.dh >= 1920, `dh must cover height: ${rect.dh}`);
  assert.ok(rect.dx <= 0 && rect.dx + rect.dw >= 1080);
  assert.ok(rect.dy <= 0 && rect.dy + rect.dh >= 1920);
});

test('computeForegroundContainRect fits active cropped video cleanly centered inside 9:16 frame', () => {
  // Letterboxed 9:16 source (1080x1920) where real 16:9 video occupies middle 32% of height
  const crop = { sx: 0, sy: 0.34, sw: 1, sh: 0.32 };
  const fg = computeForegroundContainRect(1080, 1920, 1080, 1920, crop);
  assert.equal(Math.round(fg.dw), 1080);
  assert.ok(Math.abs(fg.dh - 1920 * 0.32) < 2);
  assert.ok(fg.dy > 600);
});
