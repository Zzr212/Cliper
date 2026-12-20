import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BackgroundUserJobStore, toClientJobView } from './backgroundJobStore';

function makeTempStorePath(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `bg-job-test-${name}-`));
  return path.join(dir, 'background-jobs.json');
}

test('BackgroundUserJobStore persists upload & export jobs across restarts and isolates users', () => {
  const storePath = makeTempStorePath('persist');
  const store = new BackgroundUserJobStore(storePath);

  const now = Date.now();
  store.upsertJob({
    id: 'ujob-1',
    userId: 'user-alice',
    kind: 'upload',
    status: 'processing',
    title: 'vacation.mp4',
    progressPct: 88,
    message: 'Optimizing video...',
    createdAt: now,
    updatedAt: now,
    acknowledged: false,
  });

  store.upsertJob({
    id: 'ejob-1',
    userId: 'user-bob',
    kind: 'export',
    status: 'ready',
    title: 'bob-clip.mp4',
    progressPct: 100,
    message: 'Your video is ready to download!',
    createdAt: now,
    updatedAt: now,
    completedAt: now,
    acknowledged: false,
    exportResult: {
      jobId: 'ejob-1',
      filename: 'klipstudio-tiktok-1080p.mp4',
      mimeType: 'video/mp4',
      outPath: '/tmp/exports/klipstudio-123.mp4',
      audioStatus: 'included',
      format: 'mp4',
      quality: '1080p',
      platform: 'tiktok',
    },
  });

  // Mark Alice's upload ready
  store.updateJob('ujob-1', {
    status: 'ready',
    progressPct: 100,
    message: 'Ready',
    completedAt: now + 500,
    uploadSource: {
      id: 'upload-99',
      kind: 'upload',
      title: 'vacation.mp4',
      author: 'Test User',
      embedOnly: false,
      duration: 18,
      streamUrl: '/api/media/upload-99',
      hasAudio: true,
    },
  });

  // Strict user isolation
  assert.equal(store.listPendingForUser('user-alice').length, 1);
  assert.equal(store.listPendingForUser('user-alice')[0].id, 'ujob-1');
  assert.equal(store.listPendingForUser('user-bob').length, 1);
  assert.equal(store.listPendingForUser('user-bob')[0].id, 'ejob-1');
  assert.equal(store.getJobForUser('ejob-1', 'user-alice'), null);
  assert.equal(store.acknowledgeJob('ejob-1', 'user-alice'), false);

  // Reload from disk to verify persistence across restarts
  const reloaded = new BackgroundUserJobStore(storePath);
  const alicePending = reloaded.listPendingForUser('user-alice');
  assert.equal(alicePending.length, 1);
  assert.equal(alicePending[0].uploadSource?.id, 'upload-99');

  // Protected filenames include both export file and upload media file
  const protectedFiles = reloaded.getProtectedFileNames();
  assert.ok(protectedFiles.has('klipstudio-123.mp4'));
  assert.ok(protectedFiles.has('upload-99.mp4'));

  // Client view never leaks internal server outPath
  const bobView = toClientJobView(reloaded.listPendingForUser('user-bob')[0]);
  assert.equal(bobView.exportResult?.downloadUrl, '/api/export/download/ejob-1');
  assert.equal('outPath' in (bobView.exportResult ?? {}), false);

  // Acknowledge hides ready job from pending list
  assert.equal(reloaded.acknowledgeJob('ejob-1', 'user-bob'), true);
  assert.equal(reloaded.listPendingForUser('user-bob').length, 0);
});

test('BackgroundUserJobStore prunes expired jobs and removes their export files safely', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bg-job-prune-'));
  const exportDir = path.join(dir, 'exports');
  fs.mkdirSync(exportDir, { recursive: true });
  const exportFile = path.join(exportDir, 'old-export.mp4');
  fs.writeFileSync(exportFile, 'video-bytes');

  const store = new BackgroundUserJobStore(path.join(dir, 'jobs.json'), 1000);
  const oldTs = Date.now() - 5000;
  store.upsertJob({
    id: 'ejob-old',
    userId: 'user-1',
    kind: 'export',
    status: 'ready',
    title: 'old',
    progressPct: 100,
    message: 'Done',
    createdAt: oldTs,
    updatedAt: oldTs,
    completedAt: oldTs,
    acknowledged: false,
    exportResult: {
      jobId: 'ejob-old',
      filename: 'old.mp4',
      mimeType: 'video/mp4',
      outPath: exportFile,
      audioStatus: 'included',
      format: 'mp4',
      quality: '720p',
      platform: 'tiktok',
    },
  });

  const removed = store.pruneExpired(Date.now(), exportDir);
  assert.equal(removed, 1);
  assert.equal(fs.existsSync(exportFile), false);
});
