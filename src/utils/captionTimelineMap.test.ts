import assert from 'node:assert/strict';
import test from 'node:test';
import type { CaptionSegment } from '../types/studio';
import {
  projectSourceCaptionsToTimeline,
  remapCaptionsAcrossTimelineEdit,
  unprojectTimelineCaptionsToSource,
} from './captionTimelineMap';
import {
  createInitialTimelineClipsWithOutro,
  deleteTimelineClip,
  splitClipAtTimelineTime,
  trimTimelineClipEdge,
} from './timelineEngine';

const sampleSourceSegments: CaptionSegment[] = [
  {
    id: 's1',
    start: 0.2,
    end: 2.8,
    text: 'Intro part that gets cut',
    words: [
      { word: 'Intro', start: 0.2, end: 0.8 },
      { word: 'part', start: 0.8, end: 1.4 },
      { word: 'that', start: 1.4, end: 2.0 },
      { word: 'gets', start: 2.0, end: 2.4 },
      { word: 'cut', start: 2.4, end: 2.8 },
    ],
  },
  {
    id: 's2',
    start: 3.2,
    end: 6.0,
    text: 'Second part stays in video',
    words: [
      { word: 'Second', start: 3.2, end: 3.8 },
      { word: 'part', start: 3.8, end: 4.3 },
      { word: 'stays', start: 4.3, end: 4.9 },
      { word: 'in', start: 4.9, end: 5.3 },
      { word: 'video', start: 5.3, end: 6.0 },
    ],
  },
  {
    id: 's3',
    start: 6.4,
    end: 9.0,
    text: 'Middle cut section removed',
    words: [
      { word: 'Middle', start: 6.4, end: 7.0 },
      { word: 'cut', start: 7.0, end: 7.6 },
      { word: 'section', start: 7.6, end: 8.3 },
      { word: 'removed', start: 8.3, end: 9.0 },
    ],
  },
  {
    id: 's4',
    start: 9.4,
    end: 11.8,
    text: 'Final punchline perfectly synced',
    words: [
      { word: 'Final', start: 9.4, end: 10.0 },
      { word: 'punchline', start: 10.0, end: 10.7 },
      { word: 'perfectly', start: 10.7, end: 11.2 },
      { word: 'synced', start: 11.2, end: 11.8 },
    ],
  },
];

test('projectSourceCaptionsToTimeline drops trimmed start and shifts remaining titles earlier', () => {
  const initial = createInitialTimelineClipsWithOutro(0, 12);
  // Trim the first 3.0s off the main clip so clip starts at sourceStart = 3.0s
  const trimmed = trimTimelineClipEdge(initial, initial[0].id, 'start', 3.0, 12);
  assert.equal(trimmed[0].sourceStart, 3);

  const projected = projectSourceCaptionsToTimeline(sampleSourceSegments, trimmed);

  // s1 (0.2..2.8s) was in the cut-out 0..3s region -> MUST NOT appear in projected titles!
  assert.equal(projected.some((s) => s.text.includes('Intro')), false);

  // s2 (source 3.2..6.0s) is now at timeline 0.2..3.0s!
  assert.equal(projected[0].text, 'Second part stays in video');
  assert.equal(projected[0].start, 0.2);
  assert.equal(projected[0].end, 3.0);
  assert.equal(projected[0].words[0].start, 0.2);
});

test('remapCaptionsAcrossTimelineEdit removes middle cut section and shifts subsequent titles forward', () => {
  const initial = createInitialTimelineClipsWithOutro(0, 12);
  const initialTitles = projectSourceCaptionsToTimeline(sampleSourceSegments, initial);
  assert.equal(initialTitles.length, 4);

  // Split at 6.2s and 9.2s, then delete the middle clip (6.2..9.2s)
  const split1 = splitClipAtTimelineTime(initial, 6.2).clips;
  const split2 = splitClipAtTimelineTime(split1, 9.2).clips;
  const middleClipId = split2[1].id;
  const afterDeleteMiddle = deleteTimelineClip(split2, middleClipId);

  const remapped = remapCaptionsAcrossTimelineEdit(
    initialTitles,
    initial,
    afterDeleteMiddle,
    sampleSourceSegments
  );

  // Middle segment ("Middle cut section removed") is gone!
  assert.equal(remapped.timelineSegments.length, 3);
  assert.equal(remapped.timelineSegments.some((s) => s.text.includes('Middle cut')), false);

  // Final segment (originally 9.4..11.8s) is shifted earlier by 3.0s (the deleted 6.2..9.2s gap) -> 6.4..8.8s!
  const finalSeg = remapped.timelineSegments[2];
  assert.equal(finalSeg.text, 'Final punchline perfectly synced');
  assert.equal(finalSeg.start, 6.4);
  assert.equal(finalSeg.end, 8.8);
});

test('unprojectTimelineCaptionsToSource and remap work even without canonicalSourceSegments', () => {
  const initial = createInitialTimelineClipsWithOutro(0, 12);
  const initialTitles = projectSourceCaptionsToTimeline(sampleSourceSegments, initial);

  // Trim 3.0s from start without passing canonicalSourceSegments
  const trimmed = trimTimelineClipEdge(initial, initial[0].id, 'start', 3.0, 12);
  const unprojected = unprojectTimelineCaptionsToSource(initialTitles, initial);
  assert.equal(unprojected.length, 4);

  const remapped = remapCaptionsAcrossTimelineEdit(initialTitles, initial, trimmed, null);
  assert.equal(remapped.timelineSegments.length, 3);
  assert.equal(remapped.timelineSegments[0].text, 'Second part stays in video');
  assert.equal(remapped.timelineSegments[0].start, 0.2);
});
