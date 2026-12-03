import test from 'node:test';
import assert from 'node:assert/strict';
import { AUDIO_LIBRARY_CATALOG, synthesizeAudioLibraryTrack } from './audioSynth';

test('audio catalog has 32 royalty-free music tracks and 32 popular sound effects', () => {
  const music = AUDIO_LIBRARY_CATALOG.filter((i) => i.kind === 'music');
  const sfx = AUDIO_LIBRARY_CATALOG.filter((i) => i.kind === 'sfx');
  assert.equal(music.length, 32);
  assert.equal(sfx.length, 32);
});

test('synthesizeAudioLibraryTrack generates valid non-silent 44.1kHz stereo WAV for every catalog item', () => {
  for (const item of AUDIO_LIBRARY_CATALOG) {
    const wav = synthesizeAudioLibraryTrack(item.id);
    assert.ok(wav, `Expected WAV bytes for ${item.id}`);
    assert.ok(wav.length > 44, `Expected PCM samples for ${item.id}`);

    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    const riff = String.fromCharCode(wav[0], wav[1], wav[2], wav[3]);
    const wave = String.fromCharCode(wav[8], wav[9], wav[10], wav[11]);
    assert.equal(riff, 'RIFF');
    assert.equal(wave, 'WAVE');
    assert.equal(view.getUint16(22, true), 2); // stereo
    assert.equal(view.getUint32(24, true), 44100); // 44.1kHz

    let peak = 0;
    const sampleStep = Math.max(1, Math.floor((wav.length - 44) / 2000));
    for (let pos = 44; pos + 1 < wav.length; pos += 2 * sampleStep) {
      const sample = Math.abs(view.getInt16(pos, true));
      if (sample > peak) peak = sample;
    }
    assert.ok(peak > 150, `Track ${item.id} appears silent (peak=${peak})`);
  }

  assert.equal(synthesizeAudioLibraryTrack('non-existent-id'), null);
});
