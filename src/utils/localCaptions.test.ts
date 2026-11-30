import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateWhisperLanguageLogits,
  buildSegmentsFromTimedWords,
  computeSpeechRmsFrames,
  encodePcm16MonoWav,
  isWhisperHallucinationText,
  normalizeAudioPeakLinear,
  normalizeCaptionLanguageParam,
  normalizeChunkSegmentsToWindow,
  normalizeGroqLanguageNameToIso,
  pickBestLanguageWindowIndex,
  sanitizeTimedWords,
  selectBestWhisperLanguageFromLogits,
  selectLanguageDetectionWindows,
  snapSegmentToAcousticBounds,
  splitAudioIntoSpeechWindows,
  splitCaptionSegmentByPace,
} from './localCaptions';

test('computeSpeechRmsFrames measures energy per 50ms frame', () => {
  const sr = 16000;
  const samples = new Float32Array(sr * 2); // 2 seconds
  // First second: silent; second second: 0.4 amplitude sine wave
  for (let i = sr; i < sr * 2; i++) {
    samples[i] = 0.4 * Math.sin((2 * Math.PI * 440 * i) / sr);
  }
  const frames = computeSpeechRmsFrames(samples, sr, 0.05);
  assert.equal(frames.length, 40);
  assert.ok(frames[5] < 0.001);
  assert.ok(frames[25] > 0.25);
});

test('selectLanguageDetectionWindows skips flat car-rumble/silence intro and picks modulated speech', () => {
  const sr = 16000;
  const totalSec = 58;
  const samples = new Float32Array(sr * totalSec);

  // 0..16s: steady flat low hum (simulates driving car engine noise with zero syllable modulation)
  for (let i = 0; i < sr * 16; i++) {
    samples[i] = 0.04 * Math.sin((2 * Math.PI * 80 * i) / sr);
  }

  // 18..48s: syllable-modulated bursts (speech/singing cadence: 200ms active, 120ms pause)
  for (let i = sr * 18; i < sr * 48; i++) {
    const t = i / sr;
    const cycle = t % 0.32;
    if (cycle < 0.2) {
      samples[i] = 0.22 * Math.sin((2 * Math.PI * 520 * i) / sr);
    }
  }

  const windows = selectLanguageDetectionWindows(samples, sr, 16, 3);
  assert.ok(windows.length >= 1 && windows.length <= 3);
  // Every selected window should overlap the speech region (>= 14s), not the flat 0..16s hum
  assert.ok(windows.some((w) => w.startSec >= 14 && w.endSec <= 50));
  assert.ok(windows.every((w) => w.score > 0));
});

test('aggregateWhisperLanguageLogits resolves consensus across multiple windows and prefers hr Latin', () => {
  const langToId = {
    '<|en|>': 0,
    '<|el|>': 1,
    '<|hr|>': 2,
    '<|bs|>': 3,
    '<|sr|>': 4,
    '<|de|>': 5,
  };

  // Window 0 (noisy): Greek slightly ahead
  const w0 = [1.0, 4.2, 3.8, 3.5, 3.4, 0.5];
  // Window 1 & 2 (clear speech): Bosnian/Croatian strongly wins
  const w1 = [1.0, 0.2, 8.9, 9.1, 8.5, 0.3];
  const w2 = [0.8, 0.1, 9.0, 8.8, 8.6, 0.4];

  const singleNoisy = selectBestWhisperLanguageFromLogits(w0, langToId);
  assert.equal(singleNoisy.isoCode, 'el');

  const multi = aggregateWhisperLanguageLogits([w0, w1, w2], langToId);
  assert.equal(multi.isoCode, 'hr');
  assert.equal(multi.whisperLanguage, 'croatian');
  assert.equal(multi.displayLabel, 'Bosnian / Croatian');
});

test('splitAudioIntoSpeechWindows splits 60s timeline at natural pauses into <= 22s windows and marks silence', () => {
  // 60s @ 20 frames/s = 1200 frames
  const frameSec = 0.05;
  const frames = new Array<number>(1200).fill(0.08);

  // Make 0..6s silent
  for (let f = 0; f < 120; f++) frames[f] = 0.0005;
  // Carve clear pauses around 18.0s and 37.5s
  for (let f = 355; f < 370; f++) frames[f] = 0.001; // ~18s
  for (let f = 745; f < 760; f++) frames[f] = 0.001; // ~37.5s

  const windows = splitAudioIntoSpeechWindows(frames, 0, 60, frameSec, 18, 9, 22);
  assert.ok(windows.length >= 3);
  assert.equal(windows[0].start, 0);
  assert.equal(windows[windows.length - 1].end, 60);

  for (let i = 0; i < windows.length; i++) {
    const dur = windows[i].end - windows[i].start;
    assert.ok(dur <= 22.1, `Window ${i} duration ${dur} exceeded 22s`);
    if (i > 0) {
      assert.equal(windows[i].start, windows[i - 1].end);
    }
  }
  assert.ok(windows.every((w) => w.hasSpeech));

  // Pure silence clip flags hasSpeech = false
  const silentFrames = new Array<number>(400).fill(0.0004);
  const silentWins = splitAudioIntoSpeechWindows(silentFrames, 0, 20, frameSec);
  assert.equal(silentWins.length, 1);
  assert.equal(silentWins[0].hasSpeech, false);
});

test('isWhisperHallucinationText rejects known silence hallucinations, consonant soup, and repetition loops', () => {
  assert.equal(isWhisperHallucinationText('Music'), true);
  assert.equal(isWhisperHallucinationText('[foreign]'), true);
  assert.equal(isWhisperHallucinationText("We'll be right back."), true);
  assert.equal(isWhisperHallucinationText('Hvala što pratite kanal!'), true);
  assert.equal(isWhisperHallucinationText('tebi tebi tebi tebi'), true);
  assert.equal(isWhisperHallucinationText('ZDNJK ZDnjk'), true);
  assert.equal(isWhisperHallucinationText('ZD NJK'), true);
  assert.equal(isWhisperHallucinationText('NJKE'), true);
  assert.equal(isWhisperHallucinationText('trg krv prst'), false);
  assert.equal(isWhisperHallucinationText('Danas snimamo novi video klip'), false);
});

test('snapSegmentToAcousticBounds trims leading/trailing silence and flags dead-silence segments', () => {
  const frameSec = 0.05;
  const frames = new Array<number>(100).fill(0.0005); // 5s silent
  // Active speech only from 1.5s..3.0s (frames 30..60)
  for (let f = 30; f < 60; f++) frames[f] = 0.12;

  const snapped = snapSegmentToAcousticBounds(0.2, 4.5, frames, 0, frameSec);
  assert.equal(snapped.hasEnergy, true);
  assert.ok(snapped.start >= 1.3 && snapped.start <= 1.55);
  assert.ok(snapped.end >= 2.95 && snapped.end <= 3.25);

  const dead = snapSegmentToAcousticBounds(0.0, 1.0, frames, 0, frameSec);
  assert.equal(dead.hasEnergy, false);
});

test('normalizeChunkSegmentsToWindow shifts chunk-relative offsets and removes hallucinations', () => {
  const frameSec = 0.05;
  const frames = new Array<number>(800).fill(0.1); // 40s active audio

  const segs = normalizeChunkSegmentsToWindow(
    [
      { start: 0.2, end: 2.1, text: 'Music' },
      { start: 2.4, end: 5.0, text: 'Ovo je drugi dio videa' },
      { start: 5.2, end: 8.1, text: 'i sve radi bez problema' },
    ],
    20,
    40,
    0,
    40,
    frames,
    frameSec
  );

  assert.equal(segs.length, 2);
  assert.equal(segs[0].text, 'Ovo je drugi dio videa');
  assert.ok(segs[0].start >= 22.0 && segs[0].end <= 25.5);
  assert.equal(segs[1].text, 'i sve radi bez problema');
  assert.ok(segs[1].start >= 25.0 && segs[1].end <= 28.5);
});

test('normalizeCaptionLanguageParam maps Bosnian to Latin Croatian Whisper code while preserving auto', () => {
  assert.equal(normalizeCaptionLanguageParam('auto').isAuto, true);
  const bs = normalizeCaptionLanguageParam('bs-BA');
  assert.equal(bs.isAuto, false);
  assert.equal(bs.isoCode, 'hr');
  assert.equal(bs.whisperName, 'croatian');
});

test('buildSegmentsFromTimedWords groups timed words into synced CaptionSegments', () => {
  const words = [
    { word: 'Prvi', start: 0.1, end: 0.4 },
    { word: 'kratki', start: 0.45, end: 0.8 },
    { word: 'test', start: 0.85, end: 1.2 },
    { word: 'drugi', start: 2.2, end: 2.6 },
    { word: 'dio', start: 2.65, end: 3.0 },
  ];
  const segs = buildSegmentsFromTimedWords(words, 20, 40, 'short');
  assert.equal(segs.length, 2);
  assert.equal(segs[0].text, 'Prvi kratki test');
  assert.equal(segs[0].start, 20.1);
  assert.equal(segs[1].text, 'drugi dio');
  assert.equal(segs[1].start, 22.2);
});

test('splitCaptionSegmentByPace breaks overly long segments into <= maxWords while preserving timing', () => {
  const longSeg = {
    id: 'seg-long',
    start: 10,
    end: 19,
    text: 'Ovo je jedna jako duga rečenica koja treba biti podijeljena u kraće linije',
    words: [
      { word: 'Ovo', start: 10.0, end: 10.5 },
      { word: 'je', start: 10.5, end: 11.0 },
      { word: 'jedna', start: 11.0, end: 11.7 },
      { word: 'jako', start: 11.7, end: 12.4 },
      { word: 'duga', start: 12.4, end: 13.1 },
      { word: 'rečenica', start: 13.1, end: 14.0 },
      { word: 'koja', start: 14.0, end: 14.8 },
      { word: 'treba', start: 14.8, end: 15.6 },
      { word: 'biti', start: 15.6, end: 16.4 },
      { word: 'podijeljena', start: 16.4, end: 17.4 },
      { word: 'u', start: 17.4, end: 17.8 },
      { word: 'kraće', start: 17.8, end: 18.4 },
      { word: 'linije', start: 18.4, end: 19.0 },
    ],
  };

  const splitShort = splitCaptionSegmentByPace(longSeg, 'short');
  assert.equal(splitShort.length, 4);
  assert.ok(splitShort.every((s) => s.text.split(/\s+/).length <= 4));
  assert.equal(splitShort[0].start, 10.0);
  assert.equal(splitShort[3].end, 19.0);
});

test('sanitizeTimedWords enforces monotonic word timestamps and strips noise tokens', () => {
  const clean = sanitizeTimedWords(
    [
      { word: '  Zdravo ', start: 1.2, end: 1.5 },
      { word: '[music]', start: 1.6, end: 1.9 },
      { word: 'svima', start: 1.0, end: 1.0 }, // out-of-order + zero span
      { word: 'danas', start: 1.8, end: 2.3 },
    ],
    5
  );
  assert.equal(clean.length, 3);
  assert.equal(clean[0].word, 'Zdravo');
  assert.equal(clean[1].word, 'svima');
  assert.ok(clean[1].start >= clean[0].start);
  assert.ok(clean[1].end > clean[1].start);
  assert.equal(clean[2].word, 'danas');
});

test('normalizeGroqLanguageNameToIso maps Groq language names consistently', () => {
  const bs = normalizeGroqLanguageNameToIso('bosnian');
  assert.equal(bs.isoCode, 'hr');
  assert.equal(bs.displayLabel, 'Bosnian / Croatian');

  const en = normalizeGroqLanguageNameToIso('english');
  assert.equal(en.isoCode, 'en');
  assert.equal(en.displayLabel, 'English');
});

test('encodePcm16MonoWav produces valid RIFF/WAVE header and 16-bit samples', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 1.0]);
  const wav = encodePcm16MonoWav(samples, 0, 4, 16000);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt16LE(22), 1); // mono
  assert.equal(wav.readUInt32LE(24), 16000); // sampleRate
  assert.equal(wav.readUInt32LE(40), 8); // 4 samples * 2 bytes
  assert.equal(wav.length, 52);
  assert.equal(wav.readInt16LE(44), 0);
  assert.ok(wav.readInt16LE(46) > 16000);
  assert.ok(wav.readInt16LE(48) < -16000);
});

test('normalizeAudioPeakLinear scales quiet audio cleanly without distorting normal audio', () => {
  const quiet = new Float32Array([0.02, -0.04, 0.01]);
  const boosted = normalizeAudioPeakLinear(quiet, 0.72, 8);
  assert.ok(Math.abs(boosted[1] - -0.32) < 0.001);

  const normal = new Float32Array([0.4, -0.5]);
  assert.equal(normalizeAudioPeakLinear(normal), normal);
});

test('pickBestLanguageWindowIndex picks window with highest speech overlap', () => {
  const wins = [
    { start: 0, end: 18, hasSpeech: true },
    { start: 18, end: 36, hasSpeech: true },
    { start: 36, end: 52, hasSpeech: true },
  ];
  const idx = pickBestLanguageWindowIndex(wins, { startSec: 20, endSec: 36 }, 0);
  assert.equal(idx, 1);
});

