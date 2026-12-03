import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCaptionPcmFilterComplex,
  normalizeCaptionTimelineClips,
  remapSourceCaptionsToTimeline,
} from './captionTimelineMap';
import type { CaptionSegment } from '../types/studio';

test('normalizeCaptionTimelineClips strips End Scene outro and shifts trimmed start to timeline 0', () => {
  const res = normalizeCaptionTimelineClips(
    [
      { kind: 'video', sourceStart: 6.5, sourceEnd: 18.5, speed: 1, muted: false },
      { kind: 'outro', sourceStart: 0, sourceEnd: 3, speed: 1, muted: true },
    ],
    1,
    0,
    30
  );

  assert.equal(res.spans.length, 1);
  assert.equal(res.spans[0].sourceStart, 6.5);
  assert.equal(res.spans[0].sourceEnd, 18.5);
  assert.equal(res.spans[0].timelineStart, 0);
  assert.equal(res.spans[0].timelineEnd, 12);
  assert.equal(res.totalTimelineDuration, 12);
  assert.equal(res.minSourceStart, 6.5);
  assert.equal(res.maxSourceEnd, 18.5);
});

test('normalizeCaptionTimelineClips handles split + deleted middle clip and speed multiplier', () => {
  const res = normalizeCaptionTimelineClips(
    [
      { kind: 'video', sourceStart: 2, sourceEnd: 6, speed: 1 },
      { kind: 'video', sourceStart: 12, sourceEnd: 18, speed: 1.5 },
    ],
    1
  );

  assert.equal(res.spans.length, 2);
  assert.equal(res.spans[0].timelineStart, 0);
  assert.equal(res.spans[0].timelineEnd, 4);
  assert.equal(res.spans[1].timelineStart, 4);
  assert.equal(res.spans[1].timelineEnd, 8);
  assert.equal(res.totalTimelineDuration, 8);
});

test('buildCaptionPcmFilterComplex trims single clip without concat and concatenates split clips cleanly', () => {
  const single = normalizeCaptionTimelineClips([
    { kind: 'video', sourceStart: 4.25, sourceEnd: 14.75, speed: 1 },
  ]);
  const singleFilter = buildCaptionPcmFilterComplex(single.spans, 'highpass=f=70');
  assert.equal(
    singleFilter,
    '[0:a]atrim=start=4.250:end=14.750,asetpts=PTS-STARTPTS,highpass=f=70[aout]'
  );

  const multi = normalizeCaptionTimelineClips([
    { kind: 'video', sourceStart: 1, sourceEnd: 5, speed: 1 },
    { kind: 'video', sourceStart: 10, sourceEnd: 14, speed: 1.5, muted: true },
  ]);
  const multiFilter = buildCaptionPcmFilterComplex(multi.spans, 'highpass=f=70');
  assert.ok(multiFilter.includes('atrim=start=1.000:end=5.000'));
  assert.ok(multiFilter.includes('atrim=start=10.000:end=14.000'));
  assert.ok(multiFilter.includes('atempo=1.5000'));
  assert.ok(multiFilter.includes('volume=0'));
  assert.ok(multiFilter.includes('concat=n=2:v=0:a=1'));
  assert.ok(multiFilter.endsWith('highpass=f=70[aout]'));
});

test('remapSourceCaptionsToTimeline drops cut-out intro/outro words and removes timestamp lag', () => {
  const sourceCaptions: CaptionSegment[] = [
    {
      id: 's1',
      start: 0.5,
      end: 3.5,
      text: 'Cut out intro',
      words: [
        { word: 'Cut', start: 0.5, end: 1.2 },
        { word: 'out', start: 1.2, end: 2.0 },
        { word: 'intro', start: 2.0, end: 3.5 },
      ],
    },
    {
      id: 's2',
      start: 5.0,
      end: 8.0,
      text: 'Kept main speech',
      words: [
        { word: 'Kept', start: 5.0, end: 6.0 },
        { word: 'main', start: 6.0, end: 7.0 },
        { word: 'speech', start: 7.0, end: 8.0 },
      ],
    },
    {
      id: 's3',
      start: 12.0,
      end: 15.0,
      text: 'Cut out ending',
      words: [
        { word: 'Cut', start: 12.0, end: 13.0 },
        { word: 'out', start: 13.0, end: 14.0 },
        { word: 'ending', start: 14.0, end: 15.0 },
      ],
    },
  ];

  // User trimmed the clip to [5.0, 10.0] -> edited timeline is [0.0, 5.0]
  const timeline = normalizeCaptionTimelineClips([
    { kind: 'video', sourceStart: 5.0, sourceEnd: 10.0, speed: 1 },
  ]);
  const remapped = remapSourceCaptionsToTimeline(sourceCaptions, timeline.spans);

  assert.equal(remapped.length, 1);
  assert.equal(remapped[0].text, 'Kept main speech');
  assert.equal(remapped[0].start, 0);
  assert.equal(remapped[0].end, 3);
  assert.equal(remapped[0].words[0].start, 0);
  assert.equal(remapped[0].words[2].end, 3);
});

test('remapSourceCaptionsToTimeline stitches split clips seamlessly after deleting middle section', () => {
  const sourceCaptions: CaptionSegment[] = [
    {
      id: 's1',
      start: 1.0,
      end: 3.0,
      text: 'First part',
      words: [
        { word: 'First', start: 1.0, end: 2.0 },
        { word: 'part', start: 2.0, end: 3.0 },
      ],
    },
    {
      id: 's2',
      start: 4.5,
      end: 7.5,
      text: 'Deleted middle',
      words: [
        { word: 'Deleted', start: 4.5, end: 6.0 },
        { word: 'middle', start: 6.0, end: 7.5 },
      ],
    },
    {
      id: 's3',
      start: 10.0,
      end: 12.0,
      text: 'Second part',
      words: [
        { word: 'Second', start: 10.0, end: 11.0 },
        { word: 'part', start: 11.0, end: 12.0 },
      ],
    },
  ];

  const timeline = normalizeCaptionTimelineClips([
    { kind: 'video', sourceStart: 0.0, sourceEnd: 4.0, speed: 1 },
    { kind: 'video', sourceStart: 9.0, sourceEnd: 13.0, speed: 1 },
  ]);
  const remapped = remapSourceCaptionsToTimeline(sourceCaptions, timeline.spans);

  assert.equal(remapped.length, 2);
  assert.equal(remapped[0].text, 'First part');
  assert.equal(remapped[0].start, 1);
  assert.equal(remapped[0].end, 3);
  assert.equal(remapped[1].text, 'Second part');
  // source 10.0 - 9.0 + timelineStart 4.0 = 5.0
  assert.equal(remapped[1].start, 5);
  assert.equal(remapped[1].end, 7);
});
