import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AsyncTaskQueue,
  buildUploadScaleFilter,
  canStreamCopyUploadedVideo,
  computeFfmpegResourceProfile,
  sanitizeJobId,
} from './serverQueue';

test('computeFfmpegResourceProfile enables strict low-RAM/low-CPU mode on 1GB / 1-2 vCPU VPS', () => {
  const micro = computeFfmpegResourceProfile({ totalMemMb: 980, cpuCount: 2 });
  assert.equal(micro.isLowResource, true);
  assert.equal(micro.maxConcurrency, 1);
  assert.equal(micro.ffmpegThreads, 1);
  assert.equal(micro.x264Preset, 'ultrafast');
  assert.equal(micro.maxUploadDimension, 1280);
  assert.equal(micro.sequentialProbing, true);
  assert.ok(micro.x264MemoryArgs.includes('-threads'));
  assert.ok(micro.x264MemoryArgs.includes('1'));
  assert.ok(micro.x264MemoryArgs.includes('-bf'));
  assert.equal(micro.ffmpegTimeoutMs, 600000);

  const beefy = computeFfmpegResourceProfile({ totalMemMb: 8192, cpuCount: 4 });
  assert.equal(beefy.isLowResource, false);
  assert.equal(beefy.maxConcurrency, 2);
  assert.equal(beefy.x264Preset, 'veryfast');
  assert.equal(beefy.maxUploadDimension, 1920);
  assert.equal(beefy.sequentialProbing, false);

  const forced = computeFfmpegResourceProfile({
    totalMemMb: 16384,
    cpuCount: 8,
    forceLowResource: true,
  });
  assert.equal(forced.isLowResource, true);
  assert.equal(forced.maxConcurrency, 1);
});

test('canStreamCopyUploadedVideo allows zero-CPU remux for standard H.264 MP4/MOV/M4V', () => {
  assert.equal(
    canStreamCopyUploadedVideo({
      ext: '.MOV',
      vCodec: 'h264',
      isStandard8Bit420: true,
      hasMuxedYtAudio: false,
    }),
    true
  );
  assert.equal(
    canStreamCopyUploadedVideo({
      ext: '.mp4',
      vCodec: 'hevc',
      isStandard8Bit420: true,
      hasMuxedYtAudio: false,
    }),
    false
  );
  assert.equal(
    canStreamCopyUploadedVideo({
      ext: '.webm',
      vCodec: 'h264',
      isStandard8Bit420: true,
      hasMuxedYtAudio: false,
    }),
    false
  );
});

test('buildUploadScaleFilter caps large resolutions cleanly and preserves even dimensions', () => {
  const f = buildUploadScaleFilter(1280);
  assert.ok(f.includes("min(1280,iw)"));
  assert.ok(f.includes("min(1280,ih)"));
  assert.ok(f.includes('force_original_aspect_ratio=decrease'));
  assert.ok(f.includes('format=yuv420p'));
});

test('sanitizeJobId rejects path traversal and invalid characters', () => {
  assert.equal(sanitizeJobId('job-1733000000-ab12cd'), 'job-1733000000-ab12cd');
  assert.equal(sanitizeJobId('../etc/passwd'), null);
  assert.equal(sanitizeJobId('short'), null);
  assert.equal(sanitizeJobId('bad/id?x=1'), null);
  assert.equal(sanitizeJobId(12345), null);
});

test('AsyncTaskQueue enforces maxConcurrency=1 strictly in FIFO order', async () => {
  const queue = new AsyncTaskQueue(1);
  let active = 0;
  let maxActive = 0;
  const order: number[] = [];

  const makeTask = (id: number, delayMs: number) =>
    queue.enqueue(async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, delayMs));
      order.push(id);
      active -= 1;
      return id * 10;
    });

  const [r1, r2, r3] = await Promise.all([makeTask(1, 25), makeTask(2, 10), makeTask(3, 5)]);
  assert.equal(maxActive, 1);
  assert.deepEqual(order, [1, 2, 3]);
  assert.deepEqual([r1, r2, r3], [10, 20, 30]);
  assert.equal(queue.activeCount, 0);
  assert.equal(queue.pendingCount, 0);
});
