import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTimelineTimeFromClientX,
  evaluateTimelinePointerDown,
  exceededHoldDriftTolerance,
} from './timelineTouch';

test('trim handles and interactive controls never move the playhead', () => {
  assert.equal(
    evaluateTimelinePointerDown({
      pointerType: 'touch',
      isPlayheadHandle: false,
      isTrimHandle: true,
      isInteractiveControl: false,
      isMultiTouch: false,
    }),
    'ignore'
  );
  assert.equal(
    evaluateTimelinePointerDown({
      pointerType: 'mouse',
      isPlayheadHandle: false,
      isTrimHandle: false,
      isInteractiveControl: true,
      isMultiTouch: false,
    }),
    'ignore'
  );
  assert.equal(
    evaluateTimelinePointerDown({
      pointerType: 'touch',
      isPlayheadHandle: true,
      isTrimHandle: false,
      isInteractiveControl: false,
      isMultiTouch: true,
    }),
    'ignore'
  );
});

test('grabbing the red playhead handle directly scrubs immediately', () => {
  assert.equal(
    evaluateTimelinePointerDown({
      pointerType: 'touch',
      isPlayheadHandle: true,
      isTrimHandle: false,
      isInteractiveControl: false,
      isMultiTouch: false,
    }),
    'scrub-immediate'
  );
  assert.equal(
    evaluateTimelinePointerDown({
      pointerType: 'mouse',
      isPlayheadHandle: true,
      isTrimHandle: false,
      isInteractiveControl: false,
      isMultiTouch: false,
    }),
    'scrub-immediate'
  );
});

test('tapping on the track body requires hold-to-scrub instead of teleporting', () => {
  assert.equal(
    evaluateTimelinePointerDown({
      pointerType: 'touch',
      isPlayheadHandle: false,
      isTrimHandle: false,
      isInteractiveControl: false,
      isMultiTouch: false,
    }),
    'hold-to-scrub'
  );
  assert.equal(
    evaluateTimelinePointerDown({
      pointerType: 'mouse',
      isPlayheadHandle: false,
      isTrimHandle: false,
      isInteractiveControl: false,
      isMultiTouch: false,
    }),
    'hold-to-scrub'
  );
});

test('exceededHoldDriftTolerance cancels hold when finger scrolls', () => {
  assert.equal(exceededHoldDriftTolerance(100, 200, 104, 203), false);
  assert.equal(exceededHoldDriftTolerance(100, 200, 118, 200), true);
  assert.equal(exceededHoldDriftTolerance(100, 200, 100, 215), true);
});

test('computeTimelineTimeFromClientX clamps cleanly to [0, totalDuration]', () => {
  assert.equal(computeTimelineTimeFromClientX(50, 100, 400, 20), 0);
  assert.equal(computeTimelineTimeFromClientX(300, 100, 400, 20), 10);
  assert.equal(computeTimelineTimeFromClientX(600, 100, 400, 20), 20);
});
