import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compactSegmentsForHandoff,
  resolveUploadJobStatusUrl,
  selectPrimaryPendingJob,
  shouldPreserveUploadOnPageLeave,
} from './backgroundJobResume';
import type { BackgroundJobClientView } from './backgroundJobStore';
import type { CaptionSegment } from '../types/studio';

test('compactSegmentsForHandoff strips heavy word arrays so sendBeacon stays well under 64KB', () => {
  const heavySegments: CaptionSegment[] = Array.from({ length: 180 }, (_, i) => ({
    id: `s-${i}`,
    start: i * 1.0,
    end: i * 1.0 + 0.9,
    text: `Caption segment number ${i} with several spoken words`,
    words: Array.from({ length: 12 }, (__, w) => ({
      word: `word${w}`,
      start: i + w * 0.07,
      end: i + (w + 1) * 0.07,
    })),
  }));

  const rawBytes = Buffer.byteLength(JSON.stringify(heavySegments), 'utf8');
  const compact = compactSegmentsForHandoff(heavySegments);
  const compactBytes = Buffer.byteLength(JSON.stringify(compact), 'utf8');

  assert.equal(compact.length, 180);
  assert.ok(compactBytes < rawBytes / 2, 'compact payload should be significantly smaller');
  assert.ok(compactBytes < 32_000, 'compact payload should stay safely below 64KB beacon limit');
  assert.equal('words' in (compact[0] as unknown as Record<string, unknown>), false);
});

test('resolveUploadJobStatusUrl strips ytclip- prefix for YouTube capture jobs and preserves ujob IDs', () => {
  assert.equal(
    resolveUploadJobStatusUrl('ytclip-abc123def456'),
    '/api/youtube/vps-clip/abc123def456'
  );
  assert.equal(
    resolveUploadJobStatusUrl('ujob-1700000000-xyz999'),
    '/api/upload/status/ujob-1700000000-xyz999'
  );
});

test('shouldPreserveUploadOnPageLeave cancels during file transfer and preserves once on server', () => {
  // Still uploading file chunks from device -> cancel on page leave
  assert.equal(
    shouldPreserveUploadOnPageLeave({
      isSignedIn: true,
      uploadedToServer: false,
      jobId: undefined,
    }),
    false
  );
  // Uploaded to server (even before /api/upload/complete returns jobId) -> preserve!
  assert.equal(
    shouldPreserveUploadOnPageLeave({
      isSignedIn: true,
      uploadedToServer: true,
      jobId: undefined,
    }),
    true
  );
  // Server processing jobId exists -> preserve!
  assert.equal(
    shouldPreserveUploadOnPageLeave({
      isSignedIn: true,
      uploadedToServer: true,
      jobId: 'ujob-123',
    }),
    true
  );
  // Unsigned guest -> cancel cleanly
  assert.equal(
    shouldPreserveUploadOnPageLeave({
      isSignedIn: false,
      uploadedToServer: true,
      jobId: 'ujob-123',
    }),
    false
  );
});

test('selectPrimaryPendingJob prioritizes ready jobs over processing jobs and ignores acknowledged ones', () => {
  const jobs: BackgroundJobClientView[] = [
    {
      id: 'ujob-processing',
      kind: 'upload',
      status: 'processing',
      title: 'Still processing',
      progressPct: 92,
      message: 'Optimizing...',
      createdAt: 1000,
      updatedAt: 5000,
      acknowledged: false,
    },
    {
      id: 'ejob-ready',
      kind: 'export',
      status: 'ready',
      title: 'Finished export',
      progressPct: 100,
      message: 'Ready',
      createdAt: 1000,
      updatedAt: 4000,
      completedAt: 4000,
      acknowledged: false,
    },
    {
      id: 'ejob-acked',
      kind: 'export',
      status: 'ready',
      title: 'Already dismissed',
      progressPct: 100,
      message: 'Ready',
      createdAt: 1000,
      updatedAt: 9000,
      completedAt: 9000,
      acknowledged: true,
    },
  ];

  const picked = selectPrimaryPendingJob(jobs);
  assert.equal(picked?.id, 'ejob-ready');
});
