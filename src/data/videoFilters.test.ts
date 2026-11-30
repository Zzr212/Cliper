import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_VIDEO_EDIT,
  FILTER_CATEGORIES,
  VIDEO_FILTERS,
  buildCombinedVideoCssFilter,
  computeVideoClipPathCss,
  computeVideoTransformCss,
  getVideoFilterById,
} from './videoFilters';
import {
  alignScriptToIntervals,
  nextPlayerHeightMode,
  parseSilenceDetectOutput,
  parseSrtOrVtt,
} from '../utils/localCaptions';

test('VIDEO_FILTERS provides 50+ unique filters across all categories', () => {
  const realFilters = VIDEO_FILTERS.filter((f) => f.id !== 'none');
  assert.ok(realFilters.length >= 50, `Expected >= 50 filters, got ${realFilters.length}`);

  const ids = new Set(VIDEO_FILTERS.map((f) => f.id));
  assert.equal(ids.size, VIDEO_FILTERS.length, 'Filter IDs must be unique');

  const names = new Set(VIDEO_FILTERS.map((f) => f.name));
  assert.equal(names.size, VIDEO_FILTERS.length, 'Filter names must be unique');

  for (const cat of FILTER_CATEGORIES) {
    assert.ok(
      VIDEO_FILTERS.some((f) => f.category === cat),
      `Category ${cat} must have at least one filter`
    );
  }
});

test('buildCombinedVideoCssFilter scales filter intensity and combines edits accurately', () => {
  const noir = getVideoFilterById('bw-noir-35mm');
  assert.equal(buildCombinedVideoCssFilter(DEFAULT_VIDEO_EDIT, noir, 0), 'none');

  const fullNoir = buildCombinedVideoCssFilter(DEFAULT_VIDEO_EDIT, noir, 100);
  assert.match(fullNoir, /grayscale\(100%\)/);
  assert.match(fullNoir, /contrast\(142%\)/);

  const halfNoir = buildCombinedVideoCssFilter(DEFAULT_VIDEO_EDIT, noir, 50);
  assert.match(halfNoir, /grayscale\(50%\)/);

  const transform = computeVideoTransformCss({
    ...DEFAULT_VIDEO_EDIT,
    zoom: 1.5,
    panX: 10,
    panY: -5,
    rotation: 90,
    flipH: true,
  });
  assert.match(transform, /translate\(10\.00%, -5\.00%\)/);
  assert.match(transform, /rotate\(90deg\)/);
  assert.match(transform, /scale\(-1\.500, 1\.500\)/);

  assert.equal(computeVideoClipPathCss(DEFAULT_VIDEO_EDIT), undefined);
  assert.equal(
    computeVideoClipPathCss({ ...DEFAULT_VIDEO_EDIT, cropTop: 5, cropBottom: 10 }),
    'inset(5% 0% 10% 0%)'
  );
});

test('nextPlayerHeightMode transitions 50% -> 70% -> 100% on pull down and single pull up returns to default', () => {
  assert.equal(nextPlayerHeightMode('default', 60), 'expanded70');
  assert.equal(nextPlayerHeightMode('expanded70', 60), 'full100');
  assert.equal(nextPlayerHeightMode('full100', 60), 'full100');

  // Single pull up always collapses straight back to default
  assert.equal(nextPlayerHeightMode('full100', -60), 'default');
  assert.equal(nextPlayerHeightMode('expanded70', -60), 'default');
  assert.equal(nextPlayerHeightMode('default', -60), 'default');

  // Small jitter below threshold leaves state unchanged
  assert.equal(nextPlayerHeightMode('expanded70', 18), 'expanded70');
  assert.equal(nextPlayerHeightMode('expanded70', -20), 'expanded70');
});

test('parseSrtOrVtt parses both SRT and VTT subtitles with word timings', () => {
  const srt = `1
00:00:00,500 --> 00:00:02,400
Welcome to ClipStudio

2
00:00:02,600 --> 00:00:05,100
No API keys required`;

  const parsedSrt = parseSrtOrVtt(srt);
  assert.equal(parsedSrt.length, 2);
  assert.equal(parsedSrt[0].start, 0.5);
  assert.equal(parsedSrt[0].end, 2.4);
  assert.equal(parsedSrt[0].text, 'Welcome to ClipStudio');
  assert.equal(parsedSrt[0].words.length, 3);

  const vtt = `WEBVTT

00:01.000 --> 00:03.500
<i>Clean</i> local captions`;

  const parsedVtt = parseSrtOrVtt(vtt);
  assert.equal(parsedVtt.length, 1);
  assert.equal(parsedVtt[0].text, 'Clean local captions');
  assert.equal(parsedVtt[0].start, 1);
  assert.equal(parsedVtt[0].end, 3.5);
});

test('parseSilenceDetectOutput and alignScriptToIntervals map script lines onto voice windows', () => {
  const ffmpegLog = `
[silencedetect @ 0x1] silence_start: 0.0
[silencedetect @ 0x1] silence_end: 0.5 | silence_duration: 0.5
[silencedetect @ 0x1] silence_start: 2.5
[silencedetect @ 0x1] silence_end: 3.1 | silence_duration: 0.6
`;
  const intervals = parseSilenceDetectOutput(ffmpegLog, 0, 5.5);
  assert.ok(intervals.length >= 2);
  assert.equal(intervals[0].start, 0.5);
  assert.equal(intervals[0].end, 2.5);

  const aligned = alignScriptToIntervals(
    'First three seconds decide everything. Keep your hooks punchy and clear.',
    intervals,
    'short'
  );
  assert.ok(aligned.length >= 3);
  assert.ok(aligned[0].start >= 0.5);
  assert.ok(aligned[aligned.length - 1].end <= 5.5);
  assert.ok(aligned.every((seg) => seg.words.length > 0));
});
