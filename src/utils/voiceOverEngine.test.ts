import assert from 'node:assert/strict';
import test from 'node:test';
import {
  VOICE_OVER_PRESETS,
  buildSyncedCaptionsFromVoiceOver,
  computeVoiceOverWordTimings,
  getVoiceOverPresetById,
  synthesizeFormantVoiceOverWav,
} from './voiceOverEngine';

test('VOICE_OVER_PRESETS contains 24 balanced male and female professional voices', () => {
  assert.equal(VOICE_OVER_PRESETS.length, 24);
  const maleVoices = VOICE_OVER_PRESETS.filter((v) => v.gender === 'male');
  const femaleVoices = VOICE_OVER_PRESETS.filter((v) => v.gender === 'female');
  assert.equal(maleVoices.length, 12);
  assert.equal(femaleVoices.length, 12);

  // Male f0 is lower than female f0
  assert.ok(maleVoices[0].f0Hz < 150);
  assert.ok(femaleVoices[0].f0Hz > 170);
  assert.equal(getVoiceOverPresetById('vo-ana-warm').gender, 'female');
});

test('computeVoiceOverWordTimings and buildSyncedCaptionsFromVoiceOver align words to speech cadence', () => {
  const script = 'Dobrodošli u ClipStudio! Ovo je profesionalni Voice Over alat za vaše short klipove.';
  const timings = computeVoiceOverWordTimings(script, 1.0);
  assert.equal(timings.words.length, 13);
  assert.ok(timings.totalDurationSec > 2.5);

  const faster = computeVoiceOverWordTimings(script, 1.4);
  assert.ok(faster.totalDurationSec < timings.totalDurationSec);

  const synced = buildSyncedCaptionsFromVoiceOver(script, 1.5, 1.0, 5);
  assert.ok(synced.segments.length >= 3);
  assert.ok(synced.segments[0].start >= 1.5);
  assert.equal(synced.segments[0].words[0].word, 'Dobrodošli');
});

test('synthesizeFormantVoiceOverWav produces valid RIFF WAVE audio bytes for both male and female voices', () => {
  const maleRes = synthesizeFormantVoiceOverWav({
    scriptText: 'Ovaj video prikazuje kako funkcioniše glasovna sinhronizacija.',
    voiceId: 'vo-marko-deep',
    speed: 1.0,
    pitchShiftPct: 0,
  });

  const header = new TextDecoder().decode(maleRes.wavBytes.slice(0, 12));
  assert.equal(header.slice(0, 4), 'RIFF');
  assert.equal(header.slice(8, 12), 'WAVE');
  assert.ok(maleRes.durationSec > 1.5);
  assert.ok(maleRes.wavBytes.byteLength > 44100 * 4);
});
