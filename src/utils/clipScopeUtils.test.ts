import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_VIDEO_EDIT } from '../data/videoFilters';
import type { CaptionPosition, VideoTimelineClip } from '../types/studio';
import { splitClipAtTimelineTime } from './timelineEngine';
import {
  applyCaptionPositionWithScope,
  applyEditChangeWithScope,
  computeClipFadeOpacity,
  computeKenBurnsTransform,
  isTimelineSplit,
  resolveEffectiveCaptionPosition,
  resolveEffectiveClipEdit,
} from './clipScopeUtils';

const BASE_POS: CaptionPosition = {
  preset: 'bottom',
  align: 'center',
  offsetY: 78,
  offsetX: 50,
  maxWidthPct: 86,
};

function makeTwoSplitClips(): VideoTimelineClip[] {
  const initial: VideoTimelineClip[] = [
    {
      id: 'clip-1',
      kind: 'video',
      sourceStart: 0,
      sourceEnd: 10,
      speed: 1,
      volume: 100,
      muted: false,
      filterId: null,
      filterIntensity: 100,
      effect: 'none',
      transition: 'none',
    },
  ];
  return splitClipAtTimelineTime(initial, 5).clips;
}

test('moving caption position on one split clip affects ONLY that split clip', () => {
  const clips = makeTwoSplitClips();
  assert.equal(isTimelineSplit(clips), true);
  assert.equal(clips.length, 2);

  const movedPos: CaptionPosition = {
    ...BASE_POS,
    preset: 'top',
    offsetY: 22,
    offsetX: 35,
  };

  const res = applyCaptionPositionWithScope({
    clips,
    targetClipId: clips[0].id,
    globalPosition: BASE_POS,
    nextPosition: movedPos,
    scope: 'clip',
  });

  // Clip #1 gets new position, Clip #2 stays at original BASE_POS!
  const pos1 = resolveEffectiveCaptionPosition(res.globalPosition, res.clips[0]);
  const pos2 = resolveEffectiveCaptionPosition(res.globalPosition, res.clips[1]);
  assert.equal(pos1.offsetY, 22);
  assert.equal(pos1.offsetX, 35);
  assert.equal(pos2.offsetY, 78);
  assert.equal(pos2.offsetX, 50);

  // Applying to 'all' unifies both clips and clears per-clip overrides
  const unified = applyCaptionPositionWithScope({
    clips: res.clips,
    targetClipId: clips[0].id,
    globalPosition: res.globalPosition,
    nextPosition: { ...BASE_POS, offsetY: 60 },
    scope: 'all',
  });
  assert.equal(resolveEffectiveCaptionPosition(unified.globalPosition, unified.clips[0]).offsetY, 60);
  assert.equal(resolveEffectiveCaptionPosition(unified.globalPosition, unified.clips[1]).offsetY, 60);
  assert.equal(unified.clips[0].captionPosition, undefined);
});

test('editing video settings on one split clip isolates zoom/color/motion to that clip', () => {
  const clips = makeTwoSplitClips();
  const customEdit = {
    ...DEFAULT_VIDEO_EDIT,
    zoom: 1.45,
    exposure: 20,
    kenBurns: 'zoom-in' as const,
    letterbox: 2 as const,
  };

  const res = applyEditChangeWithScope({
    clips,
    targetClipId: clips[1].id,
    globalEdit: DEFAULT_VIDEO_EDIT,
    nextEdit: customEdit,
    scope: 'clip',
  });

  const edit1 = resolveEffectiveClipEdit(res.globalEdit, res.clips[0]);
  const edit2 = resolveEffectiveClipEdit(res.globalEdit, res.clips[1]);
  assert.equal(edit1.zoom, 1);
  assert.equal(edit1.exposure, 0);
  assert.equal(edit2.zoom, 1.45);
  assert.equal(edit2.exposure, 20);
  assert.equal(edit2.kenBurns, 'zoom-in');
  assert.equal(edit2.letterbox, 2);
});

test('Ken Burns and clip fade opacity compute smooth expected values', () => {
  const kbStart = computeKenBurnsTransform('zoom-in', 0);
  const kbEnd = computeKenBurnsTransform('zoom-in', 1);
  assert.equal(kbStart.scaleMult, 1);
  assert.ok(kbEnd.scaleMult > 1.15);

  const kbPanStart = computeKenBurnsTransform('pan-left', 0);
  const kbPanEnd = computeKenBurnsTransform('pan-left', 1);
  assert.ok(kbPanStart.panXPctDelta > 0);
  assert.ok(kbPanEnd.panXPctDelta < 0);

  assert.equal(computeClipFadeOpacity(0, 10, 1, 1), 0);
  assert.equal(computeClipFadeOpacity(0.5, 10, 1, 1), 0.5);
  assert.equal(computeClipFadeOpacity(5, 10, 1, 1), 1);
  assert.equal(computeClipFadeOpacity(9.5, 10, 1, 1), 0.5);
  assert.equal(computeClipFadeOpacity(10, 10, 1, 1), 0);
});
