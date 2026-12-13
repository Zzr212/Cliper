import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  AutoClipStore,
  buildAutoClipFfmpegFilter,
  pickAutoClipSegments,
  scoreTranscriptWindowZeroCost,
  snapWindowToTranscriptSentences,
} from './autoClipper';

test('pickAutoClipSegments selects up to 10 non-overlapping heatmap peaks in chronological order', () => {
  const heatmap = Array.from({ length: 40 }, (_, i) => ({
    start_time: i * 15,
    end_time: (i + 1) * 15,
    value: i % 4 === 1 ? 0.95 : 0.15,
  }));

  const { segments, detectionSummary } = pickAutoClipSegments({
    totalDurationSec: 600,
    clipCount: 10,
    targetDurationSec: 30,
    selectionMode: 'auto',
    heatmap,
  });

  assert.equal(segments.length, 10);
  assert.match(detectionSummary, /Heatmap/i);
  for (let i = 1; i < segments.length; i += 1) {
    assert.ok(
      segments[i].startSec >= segments[i - 1].endSec,
      `Clip #${i + 1} (${segments[i].startSec}) should not overlap clip #${i} (${segments[i - 1].endSec})`
    );
  }
});

test('snapWindowToTranscriptSentences aligns clip edges to sentence boundaries', () => {
  const transcript = [
    { start: 10.0, end: 14.5, text: 'First sentence ends right here.' },
    { start: 15.0, end: 22.0, text: 'Why do 90% of creators miss this secret?' },
    { start: 22.5, end: 36.0, text: 'Because pacing matters more than gear.' },
    { start: 36.5, end: 44.0, text: 'And that changes everything.' },
  ];

  const snapped = snapWindowToTranscriptSentences(16.2, 43.0, transcript, 120);
  assert.equal(snapped.startSec, 15.0);
  assert.equal(snapped.endSec, 44.0);
  assert.match(snapped.headlineSnippet || '', /90%/);

  const score = scoreTranscriptWindowZeroCost(transcript.slice(1, 3));
  assert.ok(score >= 0.65, `Expected high hook score, got ${score}`);
});

test('pickAutoClipSegments supports manual timestamp batch and clamps to 10 clips', () => {
  const manualSegments = Array.from({ length: 12 }, (_, i) => ({
    startSec: i * 20,
    endSec: i * 20 + 15,
    label: `Part ${i + 1}`,
  }));

  const { segments } = pickAutoClipSegments({
    totalDurationSec: 300,
    clipCount: 12,
    targetDurationSec: 30,
    selectionMode: 'manual',
    manualSegments,
  });

  assert.equal(segments.length, 10);
  assert.equal(segments[0].signal, 'manual');
  assert.equal(segments[0].title, 'Part 1');
});

test('buildAutoClipFfmpegFilter builds ambient blur-fill for 9:16 and center crop for cover', () => {
  const blur916 = buildAutoClipFfmpegFilter('9:16', 'blur');
  assert.equal(blur916.width, 720);
  assert.equal(blur916.height, 1280);
  assert.match(blur916.filterComplex, /gblur=sigma=24/);

  const cover11 = buildAutoClipFfmpegFilter('1:1', 'cover');
  assert.equal(cover11.width, 720);
  assert.equal(cover11.height, 720);
  assert.match(cover11.filterComplex, /crop=720:720/);
});

test('AutoClipStore persists jobs, updates clips, and prunes expired files', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'autoclip-test-'));
  const storePath = path.join(tmpDir, 'autoclips.json');
  const dummyClipPath = path.join(tmpDir, 'clip-1.mp4');
  fs.writeFileSync(dummyClipPath, 'fake-mp4');

  const store = new AutoClipStore(storePath);
  const now = Date.now();
  store.createJob({
    id: 'job-1',
    userId: 'CS-1001',
    youtubeId: 'dQw4w9WgXcQ',
    sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    sourceTitle: 'Test Video',
    sourceAuthor: 'Channel',
    sourceDurationSec: 214,
    thumbnailUrl: '',
    selectionMode: 'auto',
    detectionSummary: 'Heatmap',
    clipCount: 1,
    requestedCount: 1,
    completedClips: 1,
    failedClips: 0,
    targetClipDurationSec: 30,
    aspect: '9:16',
    fitMode: 'blur',
    status: 'completed',
    progressPct: 100,
    statusMessage: 'Done',
    createdAt: now,
    updatedAt: now,
    clips: [
      {
        id: 'clip-1',
        jobId: 'job-1',
        userId: 'CS-1001',
        index: 1,
        title: 'Peak #1',
        sourceTitle: 'Test Video',
        youtubeId: 'dQw4w9WgXcQ',
        sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        startSec: 10,
        endSec: 40,
        durationSec: 30,
        aspect: '9:16',
        fitMode: 'blur',
        signal: 'heatmap',
        signalLabel: 'Most Replayed Peak',
        status: 'ready',
        progressPct: 100,
        fileName: 'clip-1.mp4',
        streamUrl: '/api/media/clip-1.mp4',
        hasAudio: true,
        createdAt: now,
        completedAt: now,
        expiresAt: now - 1000, // already expired
      },
    ],
  });

  // Reload from disk to verify persistence
  const reloaded = new AutoClipStore(storePath);
  assert.equal(reloaded.listClipsForUser('CS-1001').length, 1);

  const pruned = reloaded.pruneExpired(now + 5000, tmpDir);
  assert.equal(pruned, 1);
  assert.equal(fs.existsSync(dummyClipPath), false);
  assert.equal(reloaded.listClipsForUser('CS-1001').length, 0);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
