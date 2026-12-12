import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTextMotionFrame,
  getTextFillVisualSpec,
  TEXT_FILL_STYLE_OPTIONS,
  TEXT_GRADIENT_PALETTES,
} from './textMotionEngine';

const baseItem = {
  text: 'ClipStudio Pro',
  uppercase: false,
  animation: 'typewriter' as const,
  animationDuration: 1.2,
  animationLoop: true,
  start: 0,
  end: 8,
};

test('typewriter types progressively character-by-character with cursor and loops when enabled', () => {
  const f0 = computeTextMotionFrame(baseItem, 0);
  const fMid = computeTextMotionFrame(baseItem, 0.55);
  const fDone = computeTextMotionFrame(baseItem, 1.5);

  assert.equal(f0.visibleCount, 1);
  assert.equal(f0.displayText, 'C');
  assert.equal(f0.showCursor, true);

  assert.ok(fMid.visibleCount > 1 && fMid.visibleCount < baseItem.text.length);
  assert.equal(fMid.displayText, baseItem.text.slice(0, fMid.visibleCount));

  assert.equal(fDone.visibleCount, baseItem.text.length);
  assert.equal(fDone.displayText, baseItem.text);

  // After full cycle (typing + hold), loop restarts typing from beginning
  const fRestart = computeTextMotionFrame(baseItem, 2.78);
  assert.ok(fRestart.visibleCount < baseItem.text.length);
});

test('typewriter stays fully typed when animationLoop is false', () => {
  const noLoop = { ...baseItem, animationLoop: false };
  const fLater = computeTextMotionFrame(noLoop, 4.5);
  assert.equal(fLater.visibleCount, baseItem.text.length);
  assert.equal(fLater.displayText, baseItem.text);
});

test('per-letter animations populate letters array with dynamic motion offsets', () => {
  for (const anim of ['letter-wave', 'letter-drop', 'letter-pop', 'karaoke-sweep'] as const) {
    const frame = computeTextMotionFrame({ ...baseItem, animation: anim }, 0.45, 1);
    assert.equal(frame.usesPerLetterMotion, true);
    assert.equal(frame.letters.length, baseItem.text.length);
  }
});

test('split-reveal and kinetic-tracking animate smoothly from start to settled state', () => {
  const splitStart = computeTextMotionFrame({ ...baseItem, animation: 'split-reveal' }, 0.1);
  const splitEnd = computeTextMotionFrame({ ...baseItem, animation: 'split-reveal' }, 1.25);
  assert.ok(splitStart.clipRevealPct < 50);
  assert.equal(splitEnd.clipRevealPct, 100);

  const trackStart = computeTextMotionFrame({ ...baseItem, animation: 'kinetic-tracking' }, 0.05);
  const trackEnd = computeTextMotionFrame({ ...baseItem, animation: 'kinetic-tracking', animationLoop: false }, 1.4);
  assert.ok(trackStart.letterSpacingDeltaEm > 0.15);
  assert.equal(trackEnd.letterSpacingDeltaEm, 0);
});

test('getTextFillVisualSpec ensures crisp default strokes for hollow-outline, neon-hollow and frosted-glass', () => {
  const hollow = getTextFillVisualSpec({
    fillStyle: 'hollow-outline',
    color: '#FFE600',
    strokeColor: '#000000',
    strokeWidth: 0,
  });
  assert.equal(hollow.fillStyle, 'hollow-outline');
  assert.ok(hollow.effectiveStrokeWidth >= 2);
  assert.equal(hollow.effectiveStrokeColor, '#FFE600');

  const frosted = getTextFillVisualSpec({
    fillStyle: 'frosted-glass',
    color: '#FFFFFF',
    strokeColor: '#000000',
    strokeWidth: 0,
  });
  assert.ok(frosted.effectiveStrokeWidth > 0);

  const multi = getTextFillVisualSpec({
    fillStyle: 'multi-letter',
    color: '#FFFFFF',
    strokeColor: '#000000',
    strokeWidth: 0,
  });
  assert.ok(multi.palette.length >= 4);
  assert.ok(TEXT_FILL_STYLE_OPTIONS.length >= 8);
  assert.ok(TEXT_GRADIENT_PALETTES.length >= 6);
});
