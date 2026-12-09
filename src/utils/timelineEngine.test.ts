import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultTextOverlay } from '../data/textOverlays';
import {
  TIMELINE_CLIP_EFFECTS,
  TIMELINE_CLIP_TRANSITIONS,
  computeClipEffectStyle,
  computeTransitionState,
  createInitialTimelineClips,
  deleteTimelineClip,
  duplicateTimelineClip,
  getClipTimelineDuration,
  getTotalTimelineDuration,
  mapTimelineTimeToClip,
  reorderTimelineClips,
  splitClipAtTimelineTime,
  stepPlaybackFromVideoClock,
  trimTimelineClipEdge,
} from './timelineEngine';

test('createInitialTimelineClips and splitClipAtTimelineTime divide clips cleanly', () => {
  const initial = createInitialTimelineClips(0, 12);
  assert.equal(initial.length, 1);
  assert.equal(getTotalTimelineDuration(initial), 12);

  const split = splitClipAtTimelineTime(initial, 5);
  assert.equal(split.clips.length, 2);
  assert.ok(split.newClipId);
  assert.equal(split.clips[0].sourceStart, 0);
  assert.equal(split.clips[0].sourceEnd, 5);
  assert.equal(split.clips[1].sourceStart, 5);
  assert.equal(split.clips[1].sourceEnd, 12);
  assert.equal(getTotalTimelineDuration(split.clips), 12);
});

test('reorderTimelineClips, speed scaling, and mapTimelineTimeToClip map playback accurately', () => {
  const initial = createInitialTimelineClips(0, 10);
  const { clips: split } = splitClipAtTimelineTime(initial, 4);
  const withSpeed = split.map((c, idx) =>
    idx === 1 ? { ...c, speed: 2, filterId: 'cinema-teal-orange', effect: 'zoom-in' as const } : c
  );
  const reordered = reorderTimelineClips(withSpeed, 1, 0);

  assert.equal(getClipTimelineDuration(reordered[0]), 3);
  assert.equal(getClipTimelineDuration(reordered[1]), 4);
  assert.equal(getTotalTimelineDuration(reordered), 7);

  const m1 = mapTimelineTimeToClip(reordered, 1.5);
  assert.ok(m1);
  assert.equal(m1.clipIndex, 0);
  assert.equal(m1.sourceTime, 7);
  assert.equal(m1.clip.filterId, 'cinema-teal-orange');

  const m2 = mapTimelineTimeToClip(reordered, 5.0);
  assert.ok(m2);
  assert.equal(m2.clipIndex, 1);
  assert.equal(m2.sourceTime, 2);
});

test('duplicateTimelineClip, deleteTimelineClip, and trimTimelineClipEdge preserve invariants', () => {
  const initial = createInitialTimelineClips(0, 10);
  assert.equal(deleteTimelineClip(initial, initial[0].id).length, 1);

  const dup = duplicateTimelineClip(initial, initial[0].id);
  assert.equal(dup.clips.length, 2);
  assert.equal(getTotalTimelineDuration(dup.clips), 20);

  const trimmed = trimTimelineClipEdge(dup.clips, dup.clips[0].id, 'end', -4, 10);
  assert.equal(trimmed[0].sourceEnd, 6);
  assert.equal(getTotalTimelineDuration(trimmed), 16);

  const afterDel = deleteTimelineClip(trimmed, trimmed[0].id);
  assert.equal(afterDel.length, 1);
  assert.equal(afterDel[0].sourceEnd, 10);
});

test('computeClipEffectStyle supports all 24 categorized VFX effects', () => {
  assert.ok(TIMELINE_CLIP_EFFECTS.length >= 24);
  const zoomInStart = computeClipEffectStyle('zoom-in', 0, 4);
  const zoomInEnd = computeClipEffectStyle('zoom-in', 4, 4);
  assert.ok(zoomInEnd.scale > zoomInStart.scale);

  const flashStart = computeClipEffectStyle('flash', 0.05, 4);
  assert.ok(flashStart.flashAlpha > 0.3);

  const shake = computeClipEffectStyle('shake', 0.25, 4);
  assert.ok(shake.scale > 1);

  const rgbSplit = computeClipEffectStyle('rgb-split', 0.3, 4);
  assert.ok(rgbSplit.rgbSplitPx > 0);

  const vhs = computeClipEffectStyle('vhs-retro', 0.3, 4);
  assert.ok(vhs.scanlineAlpha > 0);

  const mirror = computeClipEffectStyle('mirror-split', 0.5, 4);
  assert.equal(mirror.mirrorMode, true);
});

test('computeTransitionState supports all 16 transitions with smooth ease-out', () => {
  assert.equal(TIMELINE_CLIP_TRANSITIONS.length, 16);
  const whip = computeTransitionState('whip-left', 0.05, 3);
  assert.ok(whip.transitionTranslateX > 50);
  assert.ok(whip.transitionBlurPx > 2);

  const spin = computeTransitionState('spin-in', 0.05, 3);
  assert.ok(spin.transitionRotateDeg < -5);

  const iris = computeTransitionState('iris-reveal', 0.05, 3);
  assert.ok(iris.transitionClipRadiusPct < 50);

  const done = computeTransitionState('whip-left', 1.2, 3);
  assert.equal(done.transitionTranslateX, 0);
  assert.equal(done.transitionOpacity, 1);
});

test('createDefaultTextOverlay spans entire clip duration by default', () => {
  const overlay = createDefaultTextOverlay(0, 16);
  assert.equal(overlay.start, 0);
  assert.equal(overlay.end, 16);
  assert.equal(overlay.scale, 1);
});

test('stepPlaybackFromVideoClock never seeks mid-clip and transitions seamlessly across splits and reorders', () => {
  const initial = createInitialTimelineClips(0, 10);
  const { clips: split } = splitClipAtTimelineTime(initial, 4);

  const mid = stepPlaybackFromVideoClock(split, 0, 2.35, false);
  assert.equal(mid.activeClipIndex, 0);
  assert.equal(mid.timelineTime, 2.35);
  assert.equal(mid.seekVideoTo, null);
  assert.equal(mid.crossedClipBoundary, false);

  const seam = stepPlaybackFromVideoClock(split, 0, 3.98, false);
  assert.equal(seam.activeClipIndex, 1);
  assert.equal(seam.timelineTime, 4);
  assert.equal(seam.seekVideoTo, null);
  assert.equal(seam.crossedClipBoundary, true);
  assert.equal(seam.looped, false);

  const reordered = reorderTimelineClips(
    split.map((c, idx) => (idx === 1 ? { ...c, speed: 2 } : c)),
    1,
    0
  );
  const midFast = stepPlaybackFromVideoClock(reordered, 0, 7.0, false);
  assert.equal(midFast.timelineTime, 1.5);
  assert.equal(midFast.seekVideoTo, null);

  const jump = stepPlaybackFromVideoClock(reordered, 0, 9.98, false);
  assert.equal(jump.activeClipIndex, 1);
  assert.equal(jump.timelineTime, 3);
  assert.equal(jump.seekVideoTo, 0);
  assert.equal(jump.crossedClipBoundary, true);
  assert.equal(jump.looped, false);

  const loop = stepPlaybackFromVideoClock(reordered, 1, 3.99, false);
  assert.equal(loop.activeClipIndex, 0);
  assert.equal(loop.timelineTime, 0);
  assert.equal(loop.seekVideoTo, 4);
  assert.equal(loop.looped, true);
});

test('createInitialTimelineClipsWithOutro appends deletable 3s End Scene clip while protecting main clip', async () => {
  const mod = await import('./timelineEngine');
  const clips = mod.createInitialTimelineClipsWithOutro(0, 12);
  assert.equal(clips.length, 2);
  assert.equal(clips[0].kind, 'video');
  assert.equal(clips[1].kind, 'outro');
  assert.equal(mod.isOutroClip(clips[1]), true);
  assert.equal(mod.getTotalTimelineDuration(clips), 15);

  const tryDeleteMain = mod.deleteTimelineClip(clips, clips[0].id);
  assert.equal(tryDeleteMain.length, 2);

  const splitOutro = mod.splitClipAtTimelineTime(clips, 13.5);
  assert.equal(splitOutro.newClipId, null);
  assert.equal(splitOutro.clips.length, 2);

  const dupOutro = mod.duplicateTimelineClip(clips, clips[1].id);
  assert.equal(dupOutro.duplicatedId, null);

  const toOutro = mod.stepPlaybackFromVideoClock(clips, 0, 11.98, false);
  assert.equal(toOutro.activeClipIndex, 1);
  assert.equal(toOutro.timelineTime, 12);
  assert.equal(toOutro.seekVideoTo, null);
  assert.equal(toOutro.crossedClipBoundary, true);

  const afterDeleteOutro = mod.deleteTimelineClip(clips, clips[1].id);
  assert.equal(afterDeleteOutro.length, 1);
  assert.equal(afterDeleteOutro[0].id, clips[0].id);
  assert.equal(mod.getTotalTimelineDuration(afterDeleteOutro), 12);
});
