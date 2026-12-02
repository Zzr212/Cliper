import test from 'node:test';
import assert from 'node:assert/strict';
import { OUTRO_DURATION_SEC, computeOutroTimelineState } from './outroRenderer';

test('computeOutroTimelineState transitions cleanly through logo slam, shake, vanish, stacked All/in/one, and final CTA', () => {
  const enter = computeOutroTimelineState(0.25);
  assert.equal(enter.phase, 'logo-enter');
  assert.ok(enter.logoAlpha > 0.8);
  assert.ok(enter.logoScale > 0.5);

  // Rapid vertical up-down shake produces non-zero vertical oscillation
  const shakeA = computeOutroTimelineState(0.68);
  const shakeB = computeOutroTimelineState(0.73);
  assert.equal(shakeA.phase, 'logo-shake');
  assert.equal(shakeA.logoAlpha, 1);
  assert.notEqual(shakeA.logoOffsetY, shakeB.logoOffsetY);

  // Logo vanishes cleanly before stacked slogan pops in
  const vanished = computeOutroTimelineState(1.13);
  assert.equal(vanished.logoAlpha, 0);
  assert.equal(vanished.phase, 'slogan');

  // Words pop in sequentially one below another: "All" -> "in" -> "one"
  const afterAll = computeOutroTimelineState(1.22);
  assert.ok(afterAll.words[0].alpha > 0.5, 'All should be visible first');
  assert.equal(afterAll.words[1].alpha, 0, 'in should not appear yet');
  assert.equal(afterAll.words[2].alpha, 0, 'one should not appear yet');

  const allThree = computeOutroTimelineState(1.75);
  assert.deepEqual(
    allThree.words.map((w) => w.text),
    ['All', 'in', 'one']
  );
  assert.ok(allThree.words.every((w) => w.alpha > 0.9), 'All three slogan words should be visible');

  // Final CTA shows "Create for Free" + "www.clipperbalkan.com"
  const cta = computeOutroTimelineState(OUTRO_DURATION_SEC - 0.15);
  assert.equal(cta.phase, 'cta');
  assert.ok(cta.ctaAlpha > 0.95);
  assert.ok(cta.urlAlpha > 0.95);
});
