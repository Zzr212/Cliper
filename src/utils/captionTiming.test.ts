import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeExportDimensions,
  distributeWordTimings,
  generateSrt,
  getActiveCaptionState,
} from './captionTiming';
import {
  buildSegmentsFromTimedWords,
  normalizeCaptionLanguageParam,
  selectBestWhisperLanguageFromLogits,
} from './localCaptions';

test('distributeWordTimings splits segment smoothly across words', () => {
  const words = distributeWordTimings('Zdravo svima dobrodošli', 2, 5);
  assert.equal(words.length, 3);
  assert.equal(words[0].start, 2);
  assert.equal(words[2].end, 5);
  assert.ok(words[0].end <= words[1].start + 0.01);
  assert.ok(words[1].end <= words[2].start + 0.01);
});

test('getActiveCaptionState resolves active segment and word index', () => {
  const segments = [
    {
      id: 's1',
      start: 1,
      end: 3,
      text: 'Prvi dio klipa',
      words: [
        { word: 'Prvi', start: 1.0, end: 1.6 },
        { word: 'dio', start: 1.6, end: 2.2 },
        { word: 'klipa', start: 2.2, end: 3.0 },
      ],
    },
  ];

  assert.equal(getActiveCaptionState(segments, 0.5).segment, null);
  const mid = getActiveCaptionState(segments, 1.8);
  assert.equal(mid.segment?.id, 's1');
  assert.equal(mid.activeWordIndex, 1);
  assert.ok(mid.wordProgress > 0.3 && mid.wordProgress < 0.5);
});

test('computeExportDimensions computes exact aspect ratios for TikTok, IG, and YouTube', () => {
  assert.deepEqual(
    computeExportDimensions('tiktok', '1080p'),
    { width: 1080, height: 1920, aspectLabel: '9:16', bitrate: '8M' }
  );
  assert.deepEqual(
    computeExportDimensions('instagram-post', '1080p'),
    { width: 1080, height: 1350, aspectLabel: '4:5', bitrate: '8M' }
  );
  assert.deepEqual(
    computeExportDimensions('instagram-square', '720p'),
    { width: 720, height: 720, aspectLabel: '1:1', bitrate: '4.5M' }
  );
  assert.deepEqual(
    computeExportDimensions('youtube-landscape', '2160p'),
    { width: 3840, height: 2160, aspectLabel: '16:9', bitrate: '24M' }
  );
});

test('generateSrt formats relative subtitle timestamps cleanly', () => {
  const srt = generateSrt(
    [{ id: '1', start: 10.5, end: 12.75, text: 'Test titl', words: [] }],
    10
  );
  assert.ok(srt.includes('00:00:00,500 --> 00:00:02,750'));
  assert.ok(srt.includes('Test titl'));
});

test('selectBestWhisperLanguageFromLogits accurately auto-detects Croatian/Bosnian and English', () => {
  const logits = new Float32Array(20).fill(-5);
  const langToId = {
    '<|en|>': 1,
    '<|de|>': 2,
    '<|hr|>': 3,
    '<|bs|>': 4,
    '<|sr|>': 5,
    '<|it|>': 6,
  };

  // Bosnian/Croatian speech logits (mirrors real Whisper Small output)
  logits[1] = 11.2;
  logits[3] = 17.47;
  logits[4] = 16.98;
  logits[5] = 13.37;
  logits[6] = 15.97;

  const detectedBalkan = selectBestWhisperLanguageFromLogits(logits, langToId);
  assert.equal(detectedBalkan.isoCode, 'hr');
  assert.equal(detectedBalkan.whisperLanguage, 'croatian');
  assert.equal(detectedBalkan.displayLabel, 'Bosnian / Croatian');

  // If sr is slightly ahead of hr by <= 2.5, prefers Latin-script croatian
  logits[5] = 18.2;
  logits[3] = 17.47;
  const detectedLatinPref = selectBestWhisperLanguageFromLogits(logits, langToId);
  assert.equal(detectedLatinPref.whisperLanguage, 'croatian');

  // Pure English speech logits
  logits.fill(-5);
  logits[1] = 19.5;
  logits[2] = 10.1;
  const detectedEn = selectBestWhisperLanguageFromLogits(logits, langToId);
  assert.equal(detectedEn.isoCode, 'en');
  assert.equal(detectedEn.whisperLanguage, 'english');
});

test('normalizeCaptionLanguageParam handles auto and regional BCP-47 tags', () => {
  assert.equal(normalizeCaptionLanguageParam('auto').isAuto, true);
  assert.equal(normalizeCaptionLanguageParam(undefined).isAuto, true);
  assert.equal(normalizeCaptionLanguageParam('bs-BA').whisperName, 'croatian');
  assert.equal(normalizeCaptionLanguageParam('hr-HR').whisperName, 'croatian');
  assert.equal(normalizeCaptionLanguageParam('en-US').whisperName, 'english');
  assert.equal(normalizeCaptionLanguageParam('de-DE').isoCode, 'de');
});

test('buildSegmentsFromTimedWords groups timed words by pace and speech pauses', () => {
  const segments = buildSegmentsFromTimedWords(
    [
      { word: 'Narode', start: 0.1, end: 0.6 },
      { word: 'nacijo', start: 0.65, end: 1.1 },
      { word: 'gledaj', start: 1.15, end: 1.5 },
      { word: 'ovo.', start: 1.55, end: 1.9 },
      { word: 'Idemo', start: 2.8, end: 3.2 },
      { word: 'dalje', start: 3.25, end: 3.7 },
    ],
    10,
    20,
    'short'
  );
  assert.equal(segments.length, 2);
  assert.equal(segments[0].text, 'Narode nacijo gledaj ovo.');
  assert.equal(segments[0].start, 10.1);
  assert.equal(segments[0].end, 11.9);
  assert.equal(segments[0].words.length, 4);
  assert.equal(segments[1].text, 'Idemo dalje');
  assert.equal(segments[1].start, 12.8);
});

