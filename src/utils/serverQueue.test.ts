import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AsyncTaskQueue,
  buildUploadScaleFilter,
  buildYouTubeAudioMuxPlan,
  canDirectAcceptWebmUpload,
  canStreamCopyExportVideo,
  canStreamCopyUploadedVideo,
  computeFfmpegResourceProfile,
  sanitizeExportQuality,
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

test('canDirectAcceptWebmUpload skips heavy upload transcode on low-resource VPS for VP8/VP9 WebM', () => {
  assert.equal(
    canDirectAcceptWebmUpload({
      ext: '.webm',
      vCodec: 'vp8',
      isLowResource: true,
      hasMuxedYtAudio: false,
    }),
    true
  );
  assert.equal(
    canDirectAcceptWebmUpload({
      ext: '.webm',
      vCodec: 'vp9',
      isLowResource: true,
      hasMuxedYtAudio: true,
    }),
    false
  );
  assert.equal(
    canDirectAcceptWebmUpload({
      ext: '.webm',
      vCodec: 'vp8',
      isLowResource: false,
      hasMuxedYtAudio: false,
    }),
    false
  );
});

test('canStreamCopyExportVideo enables zero-CPU video copy for matching H.264 MP4/MOV exports', () => {
  assert.equal(
    canStreamCopyExportVideo({
      safeExt: 'mp4',
      vCodec: 'h264',
      isStandard8Bit420: true,
      inputWidth: 1080,
      inputHeight: 1920,
      targetWidth: 1080,
      targetHeight: 1920,
    }),
    true
  );
  assert.equal(
    canStreamCopyExportVideo({
      safeExt: 'mp4',
      vCodec: 'vp8',
      isStandard8Bit420: true,
      inputWidth: 1080,
      inputHeight: 1920,
      targetWidth: 1080,
      targetHeight: 1920,
    }),
    false
  );
  assert.equal(
    canStreamCopyExportVideo({
      safeExt: 'mp4',
      vCodec: 'h264',
      isStandard8Bit420: true,
      inputWidth: 720,
      inputHeight: 1280,
      targetWidth: 1080,
      targetHeight: 1920,
    }),
    false
  );
});

test('buildUploadScaleFilter caps large resolutions cleanly and preserves even dimensions', () => {
  const f = buildUploadScaleFilter(1280);
  assert.ok(f.includes('min(1280,iw)'));
  assert.ok(f.includes('min(1280,ih)'));
  assert.ok(f.includes('force_original_aspect_ratio=decrease'));
  assert.ok(f.includes('format=yuv420p'));
});

test('buildYouTubeAudioMuxPlan preserves zero-CPU WebM muxing for VP8/VP9 and MP4 copy for H.264', () => {
  const webmPlan = buildYouTubeAudioMuxPlan({
    mediaExt: '.webm',
    vCodec: 'vp8',
    isStandard8Bit420: true,
    isLowResource: true,
    uploadScaleFilter: 'scale=1280:720',
    x264Preset: 'ultrafast',
    x264MemoryArgs: ['-threads', '1'],
  });
  assert.equal(webmPlan.outExt, '.webm');
  assert.deepEqual(webmPlan.videoArgs, ['-c:v', 'copy']);
  assert.equal(webmPlan.audioCodec, 'libopus');
  assert.equal(webmPlan.faststart, false);

  const mp4Plan = buildYouTubeAudioMuxPlan({
    mediaExt: '.mp4',
    vCodec: 'h264',
    isStandard8Bit420: true,
    isLowResource: true,
    uploadScaleFilter: 'scale=1280:720',
    x264Preset: 'ultrafast',
    x264MemoryArgs: ['-threads', '1'],
  });
  assert.equal(mp4Plan.outExt, '.mp4');
  assert.deepEqual(mp4Plan.videoArgs, ['-c:v', 'copy']);
  assert.equal(mp4Plan.audioCodec, 'aac');
  assert.equal(mp4Plan.faststart, true);

  const hevcPlan = buildYouTubeAudioMuxPlan({
    mediaExt: '.mov',
    vCodec: 'hevc',
    isStandard8Bit420: false,
    isLowResource: true,
    uploadScaleFilter: 'scale=1280:720',
    x264Preset: 'ultrafast',
    x264MemoryArgs: ['-threads', '1'],
  });
  assert.equal(hevcPlan.outExt, '.mp4');
  assert.ok(hevcPlan.videoArgs.includes('libx264'));
  assert.equal(hevcPlan.audioCodec, 'aac');
});

test('sanitizeJobId rejects path traversal and invalid characters', () => {
  assert.equal(sanitizeJobId('job-1733000000-ab12cd'), 'job-1733000000-ab12cd');
  assert.equal(sanitizeJobId('../etc/passwd'), null);
  assert.equal(sanitizeJobId('short'), null);
  assert.equal(sanitizeJobId('bad/id?x=1'), null);
  assert.equal(sanitizeJobId(12345), null);
});

test('sanitizeExportQuality removes 4K 2160p and normalizes to supported qualities', () => {
  assert.equal(sanitizeExportQuality('2160p'), '1080p');
  assert.equal(sanitizeExportQuality('1080p'), '1080p');
  assert.equal(sanitizeExportQuality('720p'), '720p');
  assert.equal(sanitizeExportQuality('480p'), '480p');
  assert.equal(sanitizeExportQuality('unknown'), '1080p');
});

test('AsyncTaskQueue enforces maxConcurrency=1 strictly in FIFO order and reports live queue positions', async () => {
  const queue = new AsyncTaskQueue(1);
  let active = 0;
  let maxActive = 0;
  const order: number[] = [];

  let releaseFirst!: () => void;
  const firstDone = new Promise<void>((r) => {
    releaseFirst = r;
  });

  const p1 = queue.enqueueWithId('job-1', async () => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await firstDone;
    order.push(1);
    active -= 1;
    return 10;
  });

  const p2 = queue.enqueueWithId('job-2', async () => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 10));
    order.push(2);
    active -= 1;
    return 20;
  });

  const p3 = queue.enqueueWithId('job-3', async () => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 5));
    order.push(3);
    active -= 1;
    return 30;
  });

  assert.deepEqual(queue.getQueuePosition('job-1'), { waiting: false, position: 1, total: 3 });
  assert.deepEqual(queue.getQueuePosition('job-2'), { waiting: true, position: 2, total: 3 });
  assert.deepEqual(queue.getQueuePosition('job-3'), { waiting: true, position: 3, total: 3 });

  releaseFirst();
  const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
  assert.equal(maxActive, 1);
  assert.deepEqual(order, [1, 2, 3]);
  assert.deepEqual([r1, r2, r3], [10, 20, 30]);
  assert.equal(queue.activeCount, 0);
  assert.equal(queue.pendingCount, 0);
  assert.equal(queue.getQueuePosition('job-1'), null);
});

test('AsyncTaskQueue.cancel removes waiting tasks immediately and invokes onAbort on active tasks', async () => {
  const queue = new AsyncTaskQueue(1);
  let activeAborted = false;
  let releaseFirst!: () => void;
  const firstDone = new Promise<void>((r) => {
    releaseFirst = r;
  });

  const p1 = queue.enqueueWithId(
    'job-a',
    async () => {
      await firstDone;
      return 'done-a';
    },
    {
      onAbort: () => {
        activeAborted = true;
        releaseFirst();
      },
    }
  );

  let jobBRan = false;
  const p2 = queue.enqueueWithId('job-b', async () => {
    jobBRan = true;
    return 'done-b';
  });

  const p3 = queue.enqueueWithId('job-c', async () => 'done-c');

  // Cancel job-b while queued: it must never run and job-c moves up to position 2/2
  assert.equal(queue.cancel('job-b'), 'queued');
  await assert.rejects(() => p2, (err: unknown) => (err as Error)?.name === 'AbortError');
  assert.equal(jobBRan, false);
  assert.deepEqual(queue.getQueuePosition('job-c'), { waiting: true, position: 2, total: 2 });

  // Cancel active job-a: onAbort fires immediately and lets job-c finish
  assert.equal(queue.cancel('job-a'), 'active');
  assert.equal(activeAborted, true);
  assert.equal(await p1, 'done-a');
  assert.equal(await p3, 'done-c');
  assert.equal(queue.totalCount, 0);
});
