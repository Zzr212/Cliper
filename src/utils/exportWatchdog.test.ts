import test from 'node:test';
import assert from 'node:assert/strict';
import {
  closeAudioContextSafely,
  evaluateClipPlaybackTick,
  finalizeMediaRecorderSafely,
  shouldCaptureAudioInMediaRecorder,
  type RecorderLike,
} from './exportWatchdog';

test('shouldCaptureAudioInMediaRecorder skips fragile WebAudio capture when server holds authoritative media', () => {
  assert.equal(
    shouldCaptureAudioInMediaRecorder({
      videoId: 'vid-123',
      hasSourceAudio: true,
      outroSoundSec: 3,
    }),
    false
  );
  assert.equal(
    shouldCaptureAudioInMediaRecorder({
      youtubeId: 'dQw4w9WgXcQ',
      hasSourceAudio: true,
      outroSoundSec: 3,
    }),
    false
  );
  // Pure local-only blob without server media still captures browser audio
  assert.equal(
    shouldCaptureAudioInMediaRecorder({
      hasSourceAudio: true,
      outroSoundSec: 0,
    }),
    true
  );
  assert.equal(
    shouldCaptureAudioInMediaRecorder({
      hasSourceAudio: false,
      outroSoundSec: 3,
    }),
    true
  );
});

test('evaluateClipPlaybackTick finishes clips cleanly near end or on stall instead of hanging at 68%', () => {
  assert.equal(
    evaluateClipPlaybackTick({
      currentTime: 5.0,
      clipStart: 0,
      clipEnd: 15.0,
      videoEnded: false,
      videoPaused: false,
      elapsedWallMs: 5000,
      expectedDurationMs: 15000,
      stalledMs: 0,
    }),
    'continue'
  );

  // Near nominal clipEnd and video clock stopped advancing -> finish cleanly!
  assert.equal(
    evaluateClipPlaybackTick({
      currentTime: 14.82,
      clipStart: 0,
      clipEnd: 15.0,
      videoEnded: false,
      videoPaused: false,
      elapsedWallMs: 17300,
      expectedDurationMs: 15000,
      stalledMs: 2400,
    }),
    'done'
  );

  // Video unexpectedly paused mid-clip -> nudge playback
  assert.equal(
    evaluateClipPlaybackTick({
      currentTime: 4.0,
      clipStart: 0,
      clipEnd: 15.0,
      videoEnded: false,
      videoPaused: true,
      elapsedWallMs: 4500,
      expectedDurationMs: 15000,
      stalledMs: 300,
    }),
    'nudge'
  );

  // Hard stall mid-clip (>4.5s frozen) -> exit instead of hanging forever
  assert.equal(
    evaluateClipPlaybackTick({
      currentTime: 8.0,
      clipStart: 0,
      clipEnd: 15.0,
      videoEnded: false,
      videoPaused: false,
      elapsedWallMs: 13000,
      expectedDurationMs: 15000,
      stalledMs: 4600,
    }),
    'done'
  );
});

test('finalizeMediaRecorderSafely resolves immediately if recorder is already inactive', async () => {
  const chunks = [new Blob(['abc'], { type: 'video/webm' })];
  let stoppedTracks = 0;
  const recorder: RecorderLike = {
    state: 'inactive',
    onstop: null,
    onerror: null,
    stop: () => {
      throw new Error('Should not call stop on inactive recorder');
    },
  };

  const blob = await finalizeMediaRecorderSafely({
    recorder,
    chunks,
    mimeType: 'video/webm',
    stream: {
      getTracks: () => [{ stop: () => { stoppedTracks += 1; } }],
    },
  });

  assert.equal(blob.size, 3);
  assert.equal(stoppedTracks, 1);
});

test('finalizeMediaRecorderSafely recovers via timeout + track stop when browser onstop never fires (70% hang fix)', async () => {
  const chunks = [new Blob(['frame-data-1234'], { type: 'video/mp4' })];
  let stoppedTracks = 0;
  let requestedData = false;
  const recorder: RecorderLike = {
    state: 'recording',
    onstop: null,
    onerror: null,
    requestData: () => {
      requestedData = true;
    },
    stop: () => {
      // Simulate iOS Safari / Chrome bug: stop() never emits onstop!
    },
  };

  const blob = await finalizeMediaRecorderSafely({
    recorder,
    chunks,
    mimeType: 'video/mp4',
    stream: {
      getTracks: () => [{ stop: () => { stoppedTracks += 1; } }],
    },
    nudgeTracksAfterMs: 100,
    timeoutMs: 260,
  });

  assert.equal(requestedData, true);
  assert.equal(stoppedTracks >= 1, true);
  assert.equal(blob.size, 15);
});

test('closeAudioContextSafely never hangs when AudioContext.close() stays pending', async () => {
  const start = Date.now();
  await closeAudioContextSafely(
    {
      close: () => new Promise<void>(() => {}),
    },
    80
  );
  const elapsed = Date.now() - start;
  assert.ok(elapsed >= 70 && elapsed < 1000);
});
