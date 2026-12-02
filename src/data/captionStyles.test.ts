import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANIMATION_CATEGORIES,
  ANIMATION_OPTIONS,
  CAPTION_STYLES,
  FRAME_STYLES,
  STYLE_CATEGORIES,
  getStylePresetById,
} from './captionStyles';

test('CAPTION_STYLES contains at least 100 unique one-tap styles', () => {
  assert.ok(CAPTION_STYLES.length >= 120, `Expected >= 120 styles, got ${CAPTION_STYLES.length}`);
  const ids = new Set(CAPTION_STYLES.map((s) => s.id));
  assert.equal(ids.size, CAPTION_STYLES.length, 'Style IDs must be unique');
  const names = new Set(CAPTION_STYLES.map((s) => s.name));
  assert.equal(names.size, CAPTION_STYLES.length, 'Style names must be unique');
});

test('ANIMATION_OPTIONS contains at least 50 unique animations across categories', () => {
  assert.ok(ANIMATION_OPTIONS.length >= 50, `Expected >= 50 animations, got ${ANIMATION_OPTIONS.length}`);
  const ids = new Set(ANIMATION_OPTIONS.map((a) => a.id));
  assert.equal(ids.size, ANIMATION_OPTIONS.length, 'Animation IDs must be unique');
  for (const cat of ANIMATION_CATEGORIES) {
    assert.ok(
      ANIMATION_OPTIONS.some((a) => a.category === cat),
      `Animation category ${cat} must be populated`
    );
  }
});

test('FRAME_STYLES contains at least 30 unique caption frame & backdrop styles', () => {
  assert.ok(FRAME_STYLES.length >= 30, `Expected >= 30 frame styles, got ${FRAME_STYLES.length}`);
  const ids = new Set(FRAME_STYLES.map((f) => f.id));
  assert.equal(ids.size, FRAME_STYLES.length, 'Frame style IDs must be unique');
  for (const required of ['speech-bubble', 'notched-cyber', 'parallelogram-skew', 'ticket-stub', 'torn-ribbon']) {
    assert.ok(ids.has(required as never), `Missing required frame style ${required}`);
  }
});

test('ANIMATION_OPTIONS includes all new speech-tracking & creative animations', () => {
  const ids = new Set(ANIMATION_OPTIONS.map((a) => a.id));
  for (const required of [
    'cube-hop',
    'dot-bounce',
    'beam-slide',
    'ring-focus',
    'spark-jump',
    'hollow-glass',
    'word-conveyor',
    'wavy-trail',
  ]) {
    assert.ok(ids.has(required as never), `Missing required animation ${required}`);
  }
});

test('All style categories are populated and lookup falls back safely', () => {
  for (const category of STYLE_CATEGORIES) {
    const count = CAPTION_STYLES.filter((s) => s.category === category).length;
    assert.ok(count >= 10, `Category ${category} should have at least 10 styles`);
  }
  const fallback = getStylePresetById('non-existent');
  assert.equal(fallback.id, CAPTION_STYLES[0].id);
});
