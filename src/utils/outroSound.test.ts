import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OUTRO_AUDIO_CHANNELS,
  OUTRO_AUDIO_SAMPLE_RATE,
  encodeStereoWavBytes,
  getOutroStingerWavBytes,
  synthesizeOutroStingerPcm,
} from './outroSound';

test('synthesizeOutroStingerPcm generates a punchy, stereo, non-clipping 3.0s stinger', () => {
  const pcm = synthesizeOutroStingerPcm(3.0, OUTRO_AUDIO_SAMPLE_RATE);

  assert.equal(pcm.sampleRate, 44100);
  assert.equal(pcm.left.length, 44100 * 3);
  assert.equal(pcm.right.length, 44100 * 3);

  let peak = 0;
  let stereoDiff = 0;
  for (let i = 0; i < pcm.left.length; i += 1) {
    const l = pcm.left[i];
    const r = pcm.right[i];
    assert.ok(Number.isFinite(l) && Number.isFinite(r), 'samples must be finite');
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
    stereoDiff += Math.abs(l - r);
  }

  // Commercial punchy peak around -0.8 dBFS (~0.91) without clipping
  assert.ok(peak >= 0.85 && peak <= 0.96, `expected peak in [0.85, 0.96], got ${peak}`);
  // Real stereo width (L != R)
  assert.ok(stereoDiff > 1000, 'stinger should have true stereo width');

  // Verify energetic audio across all key choreography phases (slam, shake, slogan, CTA)
  const rmsWindow = (startSec: number, endSec: number) => {
    const s = Math.floor(startSec * pcm.sampleRate);
    const e = Math.floor(endSec * pcm.sampleRate);
    let sumSq = 0;
    for (let i = s; i < e; i += 1) {
      sumSq += 0.5 * (pcm.left[i] * pcm.left[i] + pcm.right[i] * pcm.right[i]);
    }
    return Math.sqrt(sumSq / Math.max(1, e - s));
  };

  assert.ok(rmsWindow(0.0, 0.5) > 0.15, 'logo slam should be punchy');
  assert.ok(rmsWindow(0.62, 0.96) > 0.1, 'logo shake glide should be energetic');
  assert.ok(rmsWindow(1.12, 1.95) > 0.14, 'slogan melody should be punchy');
  assert.ok(rmsWindow(2.14, 2.8) > 0.15, 'CTA resolution drop should be punchy');

  // Verify fluid continuity: no choppy silent gaps anywhere across the 0.08s–2.68s choreography
  for (let t = 0.08; t <= 2.56; t += 0.12) {
    const sliceRms = rmsWindow(t, t + 0.12);
    assert.ok(sliceRms > 0.035, `expected fluid continuity at ${t.toFixed(2)}s, got RMS ${sliceRms.toFixed(4)}`);
  }

  // Click-free start and end
  assert.equal(pcm.left[0], 0);
  assert.equal(pcm.right[0], 0);
  assert.ok(Math.abs(pcm.left[pcm.left.length - 1]) < 0.001);
  assert.ok(Math.abs(pcm.right[pcm.right.length - 1]) < 0.001);
});

test('encodeStereoWavBytes produces a valid RIFF/WAVE 16-bit 44.1kHz stereo file', () => {
  const wav = getOutroStingerWavBytes();
  const header = new TextDecoder().decode(wav.slice(0, 12));
  assert.equal(header.slice(0, 4), 'RIFF');
  assert.equal(header.slice(8, 12), 'WAVE');

  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert.equal(view.getUint16(20, true), 1); // PCM
  assert.equal(view.getUint16(22, true), OUTRO_AUDIO_CHANNELS);
  assert.equal(view.getUint32(24, true), OUTRO_AUDIO_SAMPLE_RATE);
  assert.equal(view.getUint16(34, true), 16); // 16-bit

  const expectedBytes = 44 + OUTRO_AUDIO_SAMPLE_RATE * 3 * OUTRO_AUDIO_CHANNELS * 2;
  assert.equal(wav.byteLength, expectedBytes);

  // Deterministic output
  const wav2 = encodeStereoWavBytes(synthesizeOutroStingerPcm(3.0, OUTRO_AUDIO_SAMPLE_RATE));
  assert.equal(wav2.byteLength, wav.byteLength);
  assert.equal(wav2[1000], wav[1000]);
});
