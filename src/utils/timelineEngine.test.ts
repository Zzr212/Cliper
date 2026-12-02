import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultTextOverlay } from '../data/textOverlays';
import {
  computeClipEffectStyle,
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
  // Make second clip [4..10] play at 2x -> timeline duration becomes 3s, and swap it first!
  const withSpeed = split.map((c, idx) =>
    idx === 1 ? { ...c, speed: 2, filterId: 'cinema-teal-orange', effect: 'zoom-in' as const } : c
  );
  const reordered = reorderTimelineClips(withSpeed, 1, 0);

  assert.equal(getClipTimelineDuration(reordered[0]), 3);
  assert.equal(getClipTimelineDuration(reordered[1]), 4);
  assert.equal(getTotalTimelineDuration(reordered), 7);

  // At t=1.5s into timeline, we're halfway through clip 0 ([4..10] @ 2x) -> sourceTime = 7.0s
  const m1 = mapTimelineTimeToClip(reordered, 1.5);
  assert.ok(m1);
  assert.equal(m1.clipIndex, 0);
  assert.equal(m1.sourceTime, 7);
  assert.equal(m1.clip.filterId, 'cinema-teal-orange');

  // At t=5.0s into timeline, we're 2.0s into clip 1 ([0..4] @ 1x) -> sourceTime = 2.0s
  const m2 = mapTimelineTimeToClip(reordered, 5.0);
  assert.ok(m2);
  assert.equal(m2.clipIndex, 1);
  assert.equal(m2.sourceTime, 2);
});

test('duplicateTimelineClip, deleteTimelineClip, and trimTimelineClipEdge preserve invariants', () => {
  const initial = createInitialTimelineClips(0, 10);
  // Cannot delete last clip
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

test('computeClipEffectStyle produces distinct transforms for timeline effects', () => {
  const zoomInStart = computeClipEffectStyle('zoom-in', 0, 4);
  const zoomInEnd = computeClipEffectStyle('zoom-in', 4, 4);
  assert.ok(zoomInEnd.scale > zoomInStart.scale);

  const flashStart = computeClipEffectStyle('flash', 0.05, 4);
  assert.ok(flashStart.flashAlpha > 0.3);

  const shake = computeClipEffectStyle('shake', 0.25, 4);
  assert.ok(shake.scale > 1);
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

  // Mid-clip playback: NEVER seeks video (prevents audio buffer flush & stutter)
  const mid = stepPlaybackFromVideoClock(split, 0, 2.35, false);
  assert.equal(mid.activeClipIndex, 0);
  assert.equal(mid.timelineTime, 2.35);
  assert.equal(mid.seekVideoTo, null);
  assert.equal(mid.crossedClipBoundary, false);

  // Contiguous split boundary (clip 0 [0..4] -> clip 1 [4..10]): advances clip index with ZERO seek!
  const seam = stepPlaybackFromVideoClock(split, 0, 3.98, false);
  assert.equal(seam.activeClipIndex, 1);
  assert.equal(seam.timelineTime, 4);
  assert.equal(seam.seekVideoTo, null);
  assert.equal(seam.crossedClipBoundary, true);
  assert.equal(seam.looped, false);

  // Reordered clip boundary (clip 0 [4..10]@2x -> clip 1 [0..4]@1x): seeks ONCE to 0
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

  // Loop wrap at end of final clip seeks cleanly back to first clip start (4)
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

  // Cannot delete the only real video clip when outro is still present
  const tryDeleteMain = mod.deleteTimelineClip(clips, clips[0].id);
  assert.equal(tryDeleteMain.length, 2);

  // Cannot split or duplicate the outro clip
  const splitOutro = mod.splitClipAtTimelineTime(clips, 13.5);
  assert.equal(splitOutro.newClipId, null);
  assert.equal(splitOutro.clips.length, 2);

  const dupOutro = mod.duplicateTimelineClip(clips, clips[1].id);
  assert.equal(dupOutro.duplicatedId, null);

  // Stepping across end of main clip transitions smoothly into outro with seekVideoTo: null
  const toOutro = mod.stepPlaybackFromVideoClock(clips, 0, 11.98, false);
  assert.equal(toOutro.activeClipIndex, 1);
  assert.equal(toOutro.timelineTime, 12);
  assert.equal(toOutro.seekVideoTo, null);
  assert.equal(toOutro.crossedClipBoundary, true);

  // Deleting the outro clip succeeds and leaves only the main clip
  const afterDeleteOutro = mod.deleteTimelineClip(clips, clips[1].id);
  assert.equal(afterDeleteOutro.length, 1);
  assert.equal(afterDeleteOutro[0].id, clips[0].id);
  assert.equal(mod.getTotalTimelineDuration(afterDeleteOutro), 12);
});


