import assert from 'node:assert/strict';
import test from 'node:test';
import {
  VOICE_OVER_PRESETS,
  buildSyncedCaptionsFromVoiceOver,
  buildVoiceOverFfmpegFilter,
  computeVoiceOverWordTimings,
  formatEdgePitch,
  formatEdgeRate,
  getVoiceOverPresetById,
  parseWavDurationSec,
} from './voiceOverEngine';
import { encodeStereoWavBytes } from './outroSound';

test('VOICE_OVER_PRESETS contains 24 balanced male and female voices mapped to real neural TTS models', () => {
  assert.equal(VOICE_OVER_PRESETS.length, 24);
  const maleVoices = VOICE_OVER_PRESETS.filter((v) => v.gender === 'male');
  const femaleVoices = VOICE_OVER_PRESETS.filter((v) => v.gender === 'female');
  assert.equal(maleVoices.length, 12);
  assert.equal(femaleVoices.length, 12);

  const allowedGemini = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
  for (const preset of VOICE_OVER_PRESETS) {
    assert.ok(allowedGemini.has(preset.geminiVoiceName), `Invalid Gemini voice for ${preset.id}`);
    assert.ok(preset.geminiStylePrompt.length > 20, `Missing style prompt for ${preset.id}`);
    assert.ok(preset.edgeVoiceName.endsWith('Neural'), `Invalid neural voice for ${preset.id}`);
    assert.ok(preset.previewSampleText.length > 12, `Missing preview text for ${preset.id}`);
  }

  assert.equal(getVoiceOverPresetById('vo-ana-warm').gender, 'female');
  assert.equal(getVoiceOverPresetById('vo-nikola-cinema').edgeVoiceName, 'bs-BA-GoranNeural');
});

test('computeVoiceOverWordTimings and buildSyncedCaptionsFromVoiceOver calibrate to exact real neural audio duration', () => {
  const script = 'Dobrodošli u ClipStudio! Ovo je profesionalni Voice Over alat za vaše short klipove.';
  const timings = computeVoiceOverWordTimings(script, 1.0);
  assert.equal(timings.words.length, 13);
  assert.ok(timings.totalDurationSec > 2.5);

  const faster = computeVoiceOverWordTimings(script, 1.4);
  assert.ok(faster.totalDurationSec < timings.totalDurationSec);

  // Calibrate captions to an exact 4.80s neural audio file starting at 1.5s
  const synced = buildSyncedCaptionsFromVoiceOver(script, 1.5, 1.0, 5, 4.8);
  assert.equal(synced.durationSec, 4.8);
  assert.ok(synced.segments.length >= 3);
  assert.ok(synced.segments[0].start >= 1.5);
  assert.equal(synced.segments[0].words[0].word, 'Dobrodošli');
  const lastEnd = synced.segments[synced.segments.length - 1].end;
  assert.ok(lastEnd <= 1.5 + 4.85 && lastEnd >= 1.5 + 4.2);
});

test('SSML formatting, WAV duration parsing, and FFmpeg mastering filter behave cleanly', () => {
  assert.equal(formatEdgeRate(1.0), '+0%');
  assert.equal(formatEdgeRate(1.25), '+25%');
  assert.equal(formatEdgeRate(0.8), '-20%');
  assert.equal(formatEdgePitch(0, -4), '-4Hz');
  assert.equal(formatEdgePitch(10, 0), '+9Hz');

  const sampleRate = 24000;
  const dur = 2.5;
  const n = Math.round(sampleRate * dur);
  const wav = encodeStereoWavBytes({
    sampleRate,
    durationSec: dur,
    left: new Float32Array(n),
    right: new Float32Array(n),
  });
  assert.equal(parseWavDurationSec(wav), 2.5);

  const filterNeutral = buildVoiceOverFfmpegFilter({
    speed: 1.0,
    pitchShiftPct: 0,
    applySpeedAndPitch: true,
  });
  assert.ok(filterNeutral.includes('highpass=f=75'));
  assert.ok(!filterNeutral.includes('asetrate='));

  const filterShifted = buildVoiceOverFfmpegFilter({
    speed: 1.2,
    pitchShiftPct: -10,
    applySpeedAndPitch: true,
  });
  assert.ok(filterShifted.includes('asetrate='));
  assert.ok(filterShifted.includes('atempo='));
});
