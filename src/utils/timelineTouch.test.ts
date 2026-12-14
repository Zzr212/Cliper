import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTimelineRulerTicks,
  classifyTimelineGestureStart,
  computeTimelineTimeFromClientX,
  detectNearTrimEdge,
  resolvePendingTrackGesture,
  shouldTapSeekOnRelease,
} from './timelineTouch';

test('classifyTimelineGestureStart cleanly separates ruler/playhead scrub from clip trim handles', () => {
  // Top ruler or red playhead cap -> immediate scrub (never trims)
  assert.equal(
    classifyTimelineGestureStart({
      isRulerOrPlayhead: true,
      isTrimHandle: false,
      isInteractiveControl: false,
      isMultiTouch: false,
    }),
    'scrub'
  );

  // Trim handle OR edge-guard near selected clip -> exclusive trim (never moves playhead)
  assert.equal(
    classifyTimelineGestureStart({
      isRulerOrPlayhead: false,
      isTrimHandle: true,
      isInteractiveControl: false,
      isMultiTouch: false,
    }),
    'trim'
  );
  assert.equal(
    classifyTimelineGestureStart({
      isRulerOrPlayhead: false,
      isTrimHandle: false,
      isInteractiveControl: false,
      isMultiTouch: false,
      nearSelectedTrimEdge: 'end',
    }),
    'trim'
  );

  // Multi-touch or button -> ignore
  assert.equal(
    classifyTimelineGestureStart({
      isRulerOrPlayhead: true,
      isTrimHandle: false,
      isInteractiveControl: false,
      isMultiTouch: true,
    }),
    'ignore'
  );
  assert.equal(
    classifyTimelineGestureStart({
      isRulerOrPlayhead: false,
      isTrimHandle: false,
      isInteractiveControl: true,
      isMultiTouch: false,
    }),
    'ignore'
  );

  // Track body -> pending (tap-to-seek OR horizontal scrub OR vertical scroll)
  assert.equal(
    classifyTimelineGestureStart({
      isRulerOrPlayhead: false,
      isTrimHandle: false,
      isInteractiveControl: false,
      isMultiTouch: false,
    }),
    'track-pending'
  );
});

test('resolvePendingTrackGesture distinguishes horizontal scrub, vertical scroll, and clean tap', () => {
  assert.equal(resolvePendingTrackGesture(100, 200, 103, 202), 'pending');
  assert.equal(resolvePendingTrackGesture(100, 200, 118, 203), 'scrub');
  assert.equal(resolvePendingTrackGesture(100, 200, 102, 224), 'scroll');
});

test('shouldTapSeekOnRelease allows clean tap on video track to jump playhead without interfering with drags', () => {
  assert.equal(shouldTapSeekOnRelease(120, 200, 123, 201, 'pending'), true);
  assert.equal(shouldTapSeekOnRelease(120, 200, 145, 200, 'scrub'), false);
  assert.equal(shouldTapSeekOnRelease(120, 200, 121, 225, 'scroll'), false);
  assert.equal(shouldTapSeekOnRelease(120, 200, 132, 200, 'pending'), false);
});

test('detectNearTrimEdge protects left/right trim zones on normal clips without swallowing tiny clips', () => {
  assert.equal(detectNearTrimEdge(108, 100, 300), 'start');
  assert.equal(detectNearTrimEdge(292, 100, 300), 'end');
  assert.equal(detectNearTrimEdge(200, 100, 300), null);
  // Tiny clip (30px wide) keeps center tappable
  assert.equal(detectNearTrimEdge(115, 100, 130), null);
});

test('computeTimelineTimeFromClientX clamps and rounds accurately', () => {
  assert.equal(computeTimelineTimeFromClientX(100, 100, 400, 20), 0);
  assert.equal(computeTimelineTimeFromClientX(300, 100, 400, 20), 10);
  assert.equal(computeTimelineTimeFromClientX(600, 100, 400, 20), 20);
  assert.equal(computeTimelineTimeFromClientX(50, 100, 400, 20), 0);
});

test('buildTimelineRulerTicks generates clean non-overlapping major and minor ticks', () => {
  const ticks19 = buildTimelineRulerTicks(19);
  assert.ok(ticks19.length >= 6);
  assert.equal(ticks19[0].label, '00:00');
  assert.ok(ticks19.some((t) => t.major && t.label === '00:05'));
  assert.ok(ticks19.some((t) => t.major && t.label === '00:15'));
});
