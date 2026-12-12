import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addYouTubeSegment,
  buildDisplayMediaOptions,
  buildStandaloneCaptureUrl,
  clampTimeRange,
  clampYouTubeWindow,
  classifyDisplayCaptureError,
  computeCaptureCropRect,
  computeCleanSwitchPreRoll,
  computeTimelinePointerStartSec,
  detectCalibrationBoxFromImageData,
  evaluateYouTubeAudioSyncAction,
  extractYouTubeId,
  formatTimecode,
  getTotalSegmentsDuration,
  isIosPlatform,
  normalizeYouTubeSegments,
  parseTimecode,
  removeYouTubeSegment,
  resolveYouTubeAudioSyncTime,
  validateYouTubeClipRange,
} from './youtube';

test('extractYouTubeId handles standard, short, shorts, embed, and raw IDs', () => {
  assert.equal(extractYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://youtu.be/dQw4w9WgXcQ?t=12'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://youtube.com/shorts/abcDEF12345'), 'abcDEF12345');
  assert.equal(extractYouTubeId('m.youtube.com/watch?v=xyz12345678&list=PL1'), 'xyz12345678');
  assert.equal(extractYouTubeId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://vimeo.com/123456'), null);
  assert.equal(extractYouTubeId(''), null);
});

test('formatTimecode and parseTimecode roundtrip accurately', () => {
  assert.equal(formatTimecode(0), '00:00.0');
  assert.equal(formatTimecode(65.4), '01:05.4');
  assert.equal(formatTimecode(3661, false), '01:01:01');

  assert.equal(parseTimecode('01:05.4'), 65.4);
  assert.equal(parseTimecode('12.5'), 12.5);
  assert.equal(parseTimecode('01:01:01'), 3661);
  assert.equal(parseTimecode('01:75'), null);
  assert.equal(parseTimecode('abc'), null);
});

test('clampTimeRange enforces bounds and minimum clip gap', () => {
  assert.deepEqual(clampTimeRange(-5, 200, 60, 1), { start: 0, end: 60 });
  assert.deepEqual(clampTimeRange(25, 25.2, 60, 1), { start: 25, end: 26 });
  assert.deepEqual(clampTimeRange(59.5, 60, 60, 1), { start: 59, end: 60 });
});

test('validateYouTubeClipRange enforces URL validity, bounds, and 3-minute max', () => {
  const valid = validateYouTubeClipRange(
    'https://www.youtube.com/watch?v=jNQXAC9IVRw',
    '00:10',
    '03:10'
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.videoId, 'jNQXAC9IVRw');
    assert.equal(valid.startSec, 10);
    assert.equal(valid.endSec, 190);
    assert.equal(valid.durationSec, 180);
  }

  const tooLong = validateYouTubeClipRange('https://youtu.be/jNQXAC9IVRw', '00:00', '03:01');
  assert.equal(tooLong.ok, false);
  if (!tooLong.ok) {
    assert.match(tooLong.error, /3 minute/);
  }

  const inverted = validateYouTubeClipRange('https://youtu.be/jNQXAC9IVRw', '01:00', '00:30');
  assert.equal(inverted.ok, false);

  const badUrl = validateYouTubeClipRange('https://example.com/video', '00:00', '00:20');
  assert.equal(badUrl.ok, false);
});

test('classifyDisplayCaptureError detects iframe blocks vs genuine user cancellation', () => {
  const iframeInstant = classifyDisplayCaptureError('NotAllowedError', 'Permission denied', 45, true);
  assert.equal(iframeInstant.kind, 'iframe-blocked');

  const policyExplicit = classifyDisplayCaptureError(
    'NotAllowedError',
    'Access to the feature "display-capture" is disallowed by permissions policy.',
    12,
    false
  );
  assert.equal(policyExplicit.kind, 'iframe-blocked');

  const standaloneCancel = classifyDisplayCaptureError('NotAllowedError', 'Permission denied', 1800, false);
  assert.equal(standaloneCancel.kind, 'cancelled');

  const url = buildStandaloneCaptureUrl('https://clip.example', '/', 'jNQXAC9IVRw', 15, 45, {
    auto: true,
    frame: '9:16',
  });
  assert.equal(url, 'https://clip.example/?yt=jNQXAC9IVRw&start=15&end=45&auto=1&frame=9%3A16');
});

test('computeCaptureCropRect crops strictly inside player stage on desktop tab and mobile monitor', () => {
  // Desktop 1:1 browser tab capture (1440x900)
  const tabCrop = computeCaptureCropRect({
    videoWidth: 1440,
    videoHeight: 900,
    viewportWidth: 1440,
    viewportHeight: 900,
    targetRect: { left: 360, top: 180, width: 720, height: 405 },
    stageRect: { left: 360, top: 180, width: 720, height: 405 },
    displaySurface: 'browser',
  });
  assert.equal(tabCrop.sx, 360);
  assert.equal(tabCrop.sy, 180);
  assert.equal(tabCrop.outWidth, 720);
  assert.equal(tabCrop.outHeight, 404); // Even dimension for H.264 yuv420p

  // Browser tab capture with taller stream aspect ratio must NOT add OS chrome top offset
  const letterboxedTab = computeCaptureCropRect({
    videoWidth: 1280,
    videoHeight: 960,
    viewportWidth: 1280,
    viewportHeight: 720,
    targetRect: { left: 320, top: 120, width: 640, height: 360 },
    stageRect: { left: 320, top: 120, width: 640, height: 360 },
    displaySurface: 'browser',
  });
  // Centered vertically: offsetY = (960 - 720) / 2 = 120 -> sy = 240
  assert.equal(letterboxedTab.sx, 320);
  assert.equal(letterboxedTab.sy, 240);
  assert.equal(letterboxedTab.outWidth, 640);
  assert.equal(letterboxedTab.outHeight, 360);

  // Target rect accidentally exceeding stageRect is strictly clamped inside player stage
  const clampedCrop = computeCaptureCropRect({
    videoWidth: 1440,
    videoHeight: 900,
    viewportWidth: 1440,
    viewportHeight: 900,
    targetRect: { left: 340, top: 170, width: 760, height: 440 },
    stageRect: { left: 360, top: 180, width: 720, height: 405 },
    displaySurface: 'browser',
  });
  assert.equal(clampedCrop.sx, 360);
  assert.equal(clampedCrop.sy, 180);
  assert.equal(clampedCrop.outWidth, 720);
  assert.equal(clampedCrop.outHeight, 404);

  // Mobile full-screen capture (1080x2400) with 360x680 viewport (3x DPR + top & bottom bars)
  const mobileCrop = computeCaptureCropRect({
    videoWidth: 1080,
    videoHeight: 2400,
    viewportWidth: 360,
    viewportHeight: 680,
    targetRect: { left: 100, top: 150, width: 160, height: 284 },
    displaySurface: 'monitor',
  });
  assert.equal(mobileCrop.sx, 300);
  assert.equal(mobileCrop.outWidth, 480);
  assert.equal(mobileCrop.outHeight, 826);
});

test('detectCalibrationBoxFromImageData optically locks exact 9:16 player box on iOS top-bar capture without leaking buttons above it', () => {
  // Simulate a 360x780 probe of an iPhone 1170x2532 screen where status bar + top URL bar
  // + "9:16 TikTok | 4:5" blue pill buttons sit ABOVE the magenta calibration box
  const pw = 360;
  const ph = 780;
  const rgba = new Uint8ClampedArray(pw * ph * 4);
  // Fill light app background (#F5F5F7)
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = 245;
    rgba[i + 1] = 245;
    rgba[i + 2] = 247;
    rgba[i + 3] = 255;
  }
  // Draw blue "9:16 TikTok" pill right above the player (y=230..255) — MUST be ignored
  for (let y = 230; y < 255; y += 1) {
    for (let x = 90; x < 210; x += 1) {
      const idx = (y * pw + x) * 4;
      rgba[idx] = 0;
      rgba[idx + 1] = 113;
      rgba[idx + 2] = 227;
    }
  }
  // Draw solid #FF00FF calibration target inside the 9:16 crop box (x=122..238, y=270..476 -> 116x206)
  for (let y = 270; y < 476; y += 1) {
    for (let x = 122; x < 238; x += 1) {
      const idx = (y * pw + x) * 4;
      rgba[idx] = 252;
      rgba[idx + 1] = 4;
      rgba[idx + 2] = 250;
    }
  }

  const res = detectCalibrationBoxFromImageData({
    rgba,
    probeWidth: pw,
    probeHeight: ph,
    videoWidth: 1170,
    videoHeight: 2532,
    expectedAspect: 9 / 16,
    insetVideoPx: 4,
  });

  assert.ok(res, 'should detect magenta calibration box');
  assert.ok(res.confidence > 0.95);
  // Verify sy starts strictly at or below y=270 scaled to 2532 (~876px), NEVER leaking y=255 buttons above!
  const expectedTopPx = Math.round((270 / ph) * 2532) + 4;
  assert.ok(Math.abs(res.crop.sy - expectedTopPx) <= 4, `sy=${res.crop.sy} expected ~${expectedTopPx}`);
  const expectedLeftPx = Math.round((122 / pw) * 1170) + 4;
  assert.ok(Math.abs(res.crop.sx - expectedLeftPx) <= 4, `sx=${res.crop.sx} expected ~${expectedLeftPx}`);
  assert.equal(res.crop.outWidth % 2, 0);
  assert.equal(res.crop.outHeight % 2, 0);

  // Blank screen without calibration box returns null
  const blank = new Uint8ClampedArray(pw * ph * 4);
  assert.equal(
    detectCalibrationBoxFromImageData({
      rgba: blank,
      probeWidth: pw,
      probeHeight: ph,
      videoWidth: 1170,
      videoHeight: 2532,
      expectedAspect: 9 / 16,
    }),
    null
  );
});

test('clampYouTubeWindow and computeTimelinePointerStartSec bound draggable 3-min selection cleanly', () => {
  assert.deepEqual(clampYouTubeWindow(500, 180, 600), {
    startSec: 420,
    endSec: 600,
    clipLenSec: 180,
  });
  assert.deepEqual(clampYouTubeWindow(10, 240, 600), {
    startSec: 10,
    endSec: 190,
    clipLenSec: 180,
  });
  assert.deepEqual(clampYouTubeWindow(5, 180, 90), {
    startSec: 0,
    endSec: 90,
    clipLenSec: 90,
  });
  assert.equal(computeTimelinePointerStartSec(0.5, 60, 600), 270);
  assert.equal(computeTimelinePointerStartSec(0, 60, 600), 0);
  assert.equal(computeTimelinePointerStartSec(1, 60, 600), 540);
});

test('buildDisplayMediaOptions keeps local audio audible and resolveYouTubeAudioSyncTime aligns offsets', () => {
  const opts = buildDisplayMediaOptions();
  assert.equal(opts.audio.suppressLocalAudioPlayback, false);
  assert.equal(opts.audio.echoCancellation, false);
  assert.equal(opts.systemAudio, 'include');
  assert.equal(opts.preferCurrentTab, true);

  assert.equal(resolveYouTubeAudioSyncTime(4.25, 30, 45), 34.25);
  assert.equal(resolveYouTubeAudioSyncTime(20, 30, 45), 45);
  assert.equal(resolveYouTubeAudioSyncTime(-2, 12), 12);
});

test('evaluateYouTubeAudioSyncAction never spams seekTo while buffering or within cooldown', () => {
  // Buffering (state 3) with huge drift must NOT seek or re-trigger playVideo
  assert.deepEqual(
    evaluateYouTubeAudioSyncAction({
      playerState: 3,
      currentYtTime: 0,
      targetYtTime: 35,
      nowMs: 5000,
      lastSeekWallMs: 0,
      lastPlayWallMs: 0,
      clipChangedOrLooped: false,
    }),
    { shouldSeek: false, shouldPlay: false }
  );

  // Within 2000ms settle cooldown after a seek must NOT seek again
  assert.deepEqual(
    evaluateYouTubeAudioSyncAction({
      playerState: 1,
      currentYtTime: 30,
      targetYtTime: 32,
      nowMs: 2500,
      lastSeekWallMs: 1000,
      lastPlayWallMs: 1000,
      clipChangedOrLooped: false,
    }),
    { shouldSeek: false, shouldPlay: false }
  );

  // Playing smoothly with minor drift (<1.25s) must NOT seek
  assert.deepEqual(
    evaluateYouTubeAudioSyncAction({
      playerState: 1,
      currentYtTime: 30.8,
      targetYtTime: 31.6,
      nowMs: 6000,
      lastSeekWallMs: 1000,
      lastPlayWallMs: 1000,
      clipChangedOrLooped: false,
    }),
    { shouldSeek: false, shouldPlay: false }
  );

  // Large drift (>1.25s) after cooldown while playing DOES seek once
  assert.deepEqual(
    evaluateYouTubeAudioSyncAction({
      playerState: 1,
      currentYtTime: 30,
      targetYtTime: 32,
      nowMs: 6000,
      lastSeekWallMs: 1000,
      lastPlayWallMs: 1000,
      clipChangedOrLooped: false,
    }),
    { shouldSeek: true, shouldPlay: false }
  );

  // Clip seam change / loop wrap seeks immediately (after 350ms guard)
  assert.deepEqual(
    evaluateYouTubeAudioSyncAction({
      playerState: 1,
      currentYtTime: 45,
      targetYtTime: 30,
      nowMs: 2000,
      lastSeekWallMs: 1000,
      lastPlayWallMs: 1000,
      clipChangedOrLooped: true,
    }),
    { shouldSeek: true, shouldPlay: false }
  );
});

test('isIosPlatform detects iPhone/iPadOS vs Desktop browsers', () => {
  assert.equal(
    isIosPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15', 5),
    true
  );
  assert.equal(
    isIosPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 5),
    true
  );
  assert.equal(
    isIosPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36', 0),
    false
  );
  assert.equal(
    isIosPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0', 0),
    false
  );
});

test('multi-segment YouTube helpers add, normalize, remove and enforce 3-minute total cap', () => {
  const initial = [{ id: 's1', startSec: 10, endSec: 25 }];
  const added = addYouTubeSegment(initial, 300);
  assert.ok(added);
  assert.equal(added.segments.length, 2);
  assert.equal(getTotalSegmentsDuration(added.segments), 30);
  assert.ok(added.segments[1].startSec >= 25);

  const normalized = normalizeYouTubeSegments(
    [
      { id: 'b', startSec: 120, endSec: 240 },
      { id: 'a', startSec: 10, endSec: 100 },
    ],
    300,
    180
  );
  assert.equal(normalized[0].id, 'a');
  assert.ok(getTotalSegmentsDuration(normalized) <= 180);

  const afterRemove = removeYouTubeSegment(added.segments, added.addedId);
  assert.equal(afterRemove.length, 1);
  // Cannot remove the last remaining segment
  assert.equal(removeYouTubeSegment(afterRemove, afterRemove[0].id).length, 1);
});

test('computeCleanSwitchPreRoll computes UI-hiding pre-roll before segment start', () => {
  const mid = computeCleanSwitchPreRoll(45, 3.2);
  assert.equal(mid.seekToSec, 41.8);
  assert.equal(mid.preRollActualSec, 3.2);
  assert.equal(mid.extraHudFadeMs, 0);

  const nearZero = computeCleanSwitchPreRoll(1, 3.2);
  assert.equal(nearZero.seekToSec, 0);
  assert.equal(nearZero.preRollActualSec, 1);
  assert.ok(nearZero.extraHudFadeMs > 0);
});



