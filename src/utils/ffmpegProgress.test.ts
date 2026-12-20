import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceResumedProgressPct,
  computeFfmpegProgressPct,
  parseFfmpegTimeSeconds,
} from './ffmpegProgress';

test('parseFfmpegTimeSeconds extracts the latest time= timestamp from stderr chunks', () => {
  const chunk =
    'frame=  42 fps= 24 q=28.0 size= 256kB time=00:00:01.75 bitrate=1198.2kbits/s speed=1.4x\r' +
    'frame=  90 fps= 26 q=28.0 size= 512kB time=00:00:03.75 bitrate=1118.0kbits/s speed=1.5x\r';
  assert.equal(parseFfmpegTimeSeconds(chunk), 3.75);
});

test('parseFfmpegTimeSeconds handles hours, minutes, and ignores N/A', () => {
  assert.equal(parseFfmpegTimeSeconds('frame=0 time=N/A bitrate=N/A'), null);
  assert.equal(parseFfmpegTimeSeconds('time=01:02:03.50'), 3723.5);
  assert.equal(parseFfmpegTimeSeconds('out_time_us=12500000\n'), 12.5);
});

test('computeFfmpegProgressPct maps real encoded duration smoothly across stage bounds', () => {
  const p0 = computeFfmpegProgressPct({
    encodedSec: 0,
    durationSec: 20,
    elapsedWallMs: 500,
    minPct: 18,
    maxPct: 96,
  });
  const pHalf = computeFfmpegProgressPct({
    encodedSec: 10,
    durationSec: 20,
    elapsedWallMs: 5000,
    minPct: 18,
    maxPct: 96,
  });
  const pEnd = computeFfmpegProgressPct({
    encodedSec: 22,
    durationSec: 20,
    elapsedWallMs: 12000,
    minPct: 18,
    maxPct: 96,
  });
  assert.equal(p0, 18);
  assert.equal(pHalf, 57);
  assert.equal(pEnd, 96);
});

test('computeFfmpegProgressPct uses smooth wall-clock fallback when duration is unknown', () => {
  const early = computeFfmpegProgressPct({
    encodedSec: null,
    durationSec: null,
    elapsedWallMs: 3000,
    minPct: 20,
    maxPct: 95,
    estimatedWallMs: 20000,
  });
  const later = computeFfmpegProgressPct({
    encodedSec: null,
    durationSec: null,
    elapsedWallMs: 18000,
    minPct: 20,
    maxPct: 95,
    estimatedWallMs: 20000,
  });
  assert.ok(early > 20 && early < later && later <= 95);
});

test('advanceResumedProgressPct never freezes at 70% and never moves backwards', () => {
  // Server advances from 35 -> 58
  assert.equal(
    advanceResumedProgressPct({ currentPct: 35, serverPct: 58, isQueued: false }),
    58
  );
  // Server temporarily reports same value (e.g. 70): smoothly nudges forward instead of stalling
  assert.equal(
    advanceResumedProgressPct({ currentPct: 70, serverPct: 70, isQueued: false }),
    71
  );
  // Server reports stale lower value: never regresses
  assert.equal(
    advanceResumedProgressPct({ currentPct: 74, serverPct: 70, isQueued: false }),
    75
  );
  // Caps cleanly at 97% until status === 'ready'
  assert.equal(
    advanceResumedProgressPct({ currentPct: 97, serverPct: 70, isQueued: false }),
    97
  );
});
