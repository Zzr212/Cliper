import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeInitialOverlayBox,
  computeOverlayPixelRect,
  formatAspectRatioLabel,
  getOverlayUniformSizePct,
  resizeOverlayHeight,
  resizeOverlayWidth,
  scaleOverlayUniform,
} from './overlayMediaLayout';

test('computeInitialOverlayBox preserves exact natural aspect ratio for landscape, portrait, and square media', () => {
  // 16:9 landscape media inside 9:16 TikTok stage (1080x1920)
  const stageRatio = 9 / 16;
  const landscape = computeInitialOverlayBox(1920, 1080, stageRatio, 64);
  const pxL = computeOverlayPixelRect(
    { x: 50, y: 50, fitMode: 'pip', naturalWidth: 1920, naturalHeight: 1080, ...landscape },
    1080,
    1920
  );
  assert.ok(
    Math.abs(pxL.width / pxL.height - 16 / 9) < 0.04,
    `landscape pixel ratio should be ~1.78, got ${pxL.width / pxL.height}`
  );

  // 9:16 portrait media inside 16:9 YouTube stage (1920x1080)
  const portrait = computeInitialOverlayBox(1080, 1920, 16 / 9, 50);
  const pxP = computeOverlayPixelRect(
    { x: 50, y: 50, fitMode: 'pip', naturalWidth: 1080, naturalHeight: 1920, ...portrait },
    1920,
    1080
  );
  assert.ok(
    Math.abs(pxP.width / pxP.height - 9 / 16) < 0.04,
    `portrait pixel ratio should be ~0.5625, got ${pxP.width / pxP.height}`
  );

  // 1:1 square image inside 9:16 stage
  const square = computeInitialOverlayBox(1000, 1000, stageRatio, 50);
  const pxS = computeOverlayPixelRect(
    { x: 50, y: 50, fitMode: 'pip', naturalWidth: 1000, naturalHeight: 1000, ...square },
    1080,
    1920
  );
  assert.ok(Math.abs(pxS.width / pxS.height - 1) < 0.03);
});

test('resizeOverlayWidth and resizeOverlayHeight respect lockAspect=true and allow free sizing when lockAspect=false', () => {
  const stageRatio = 9 / 16;
  const baseClip = {
    widthPct: 60,
    heightPct: 19,
    naturalWidth: 1920,
    naturalHeight: 1080,
    lockAspect: true,
  };

  // Locked width resize -> height updates proportionally
  const wLocked = resizeOverlayWidth(baseClip, 90, stageRatio);
  assert.equal(wLocked.widthPct, 90);
  assert.ok(Math.abs(wLocked.heightPct - 90 * ((9 / 16) / (16 / 9))) < 0.3);

  // Locked height resize -> width updates proportionally
  const hLocked = resizeOverlayHeight(baseClip, 25, stageRatio);
  assert.equal(hLocked.heightPct, 25);
  assert.ok(Math.abs(hLocked.widthPct - 25 / ((9 / 16) / (16 / 9))) < 0.3);

  // Unlocked width resize -> height stays untouched
  const unlockedClip = { ...baseClip, lockAspect: false };
  const wFree = resizeOverlayWidth(unlockedClip, 85, stageRatio);
  assert.equal(wFree.widthPct, 85);
  assert.equal(wFree.heightPct, 19);

  // Unlocked height resize -> width stays untouched
  const hFree = resizeOverlayHeight(unlockedClip, 42, stageRatio);
  assert.equal(hFree.widthPct, 60);
  assert.equal(hFree.heightPct, 42);
});

test('scaleOverlayUniform and formatAspectRatioLabel compute expected sizes and labels', () => {
  const scaled = scaleOverlayUniform(
    { widthPct: 50, heightPct: 50, naturalWidth: 1080, naturalHeight: 1920, lockAspect: true },
    80,
    9 / 16
  );
  assert.equal(scaled.widthPct, 80);
  assert.equal(scaled.heightPct, 80);
  assert.equal(getOverlayUniformSizePct({ ...scaled, naturalWidth: 1080, naturalHeight: 1920 }, 9 / 16), 80);

  assert.equal(formatAspectRatioLabel(1920, 1080), '16:9');
  assert.equal(formatAspectRatioLabel(1080, 1920), '9:16');
  assert.equal(formatAspectRatioLabel(1080, 1350), '4:5');
  assert.equal(formatAspectRatioLabel(800, 800), '1:1');
});
