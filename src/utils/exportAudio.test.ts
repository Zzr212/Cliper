import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAtempoChain,
  buildTimelineAudioFilterGraph,
  encodeExportAudioPlanHeader,
  parseExportAudioPlanHeader,
  parseMaxVolumeDb,
} from './exportAudio';

test('buildAtempoChain splits extreme speeds into valid [0.5, 2.0] FFmpeg stages', () => {
  assert.deepEqual(buildAtempoChain(1), []);
  assert.deepEqual(buildAtempoChain(1.5), ['atempo=1.5']);
  assert.deepEqual(buildAtempoChain(0.5), ['atempo=0.5']);
  assert.deepEqual(buildAtempoChain(0.25), ['atempo=0.5', 'atempo=0.5']);
  assert.deepEqual(buildAtempoChain(3), ['atempo=2', 'atempo=1.5']);
  assert.deepEqual(buildAtempoChain(4), ['atempo=2', 'atempo=2']);
});

test('buildTimelineAudioFilterGraph builds single clip filter with apad', () => {
  const graph = buildTimelineAudioFilterGraph({
    clips: [{ sourceStart: 2.5, sourceEnd: 12.5, speed: 1, volume: 100, muted: false }],
    masterSpeed: 1,
    masterVolume: 80,
    inputIndex: 1,
  });

  assert.ok(graph);
  assert.equal(graph.outputLabel, '[aout]');
  assert.equal(graph.totalDurationSec, 10);
  assert.equal(graph.minSourceStart, 2.5);
  assert.equal(graph.maxSourceEnd, 12.5);
  assert.match(graph.filterComplex, /\[1:a\]atrim=start=2\.500:end=12\.500,asetpts=PTS-STARTPTS,volume=0\.800/);
  assert.match(graph.filterComplex, /\[a0\]apad=pad_dur=0\.5\[aout\]$/);
});

test('buildTimelineAudioFilterGraph handles split, reordered, muted, and sped-up clips with baseOffsetSec', () => {
  const graph = buildTimelineAudioFilterGraph({
    clips: [
      { sourceStart: 10, sourceEnd: 14, speed: 2, volume: 100, muted: false },
      { sourceStart: 4, sourceEnd: 8, speed: 1, volume: 100, muted: true },
      { sourceStart: 14, sourceEnd: 18, speed: 0.25, volume: 50, muted: false },
    ],
    masterSpeed: 1,
    masterVolume: 100,
    inputIndex: 1,
    baseOffsetSec: 4,
  });

  assert.ok(graph);
  // Clip 0: (14-10)/2 = 2s, Clip 1: (8-4)/1 = 4s (muted), Clip 2: (18-14)/0.25 = 16s -> total 22s
  assert.equal(graph.totalDurationSec, 22);
  assert.equal(graph.minSourceStart, 4);
  assert.equal(graph.maxSourceEnd, 18);
  assert.match(graph.filterComplex, /atrim=start=6\.000:end=10\.000.*atempo=2.*volume=1\.000.*\[a0\]/);
  assert.match(graph.filterComplex, /atrim=start=0\.000:end=4\.000.*volume=0\.000.*\[a1\]/);
  assert.match(graph.filterComplex, /atrim=start=10\.000:end=14\.000.*atempo=0\.5,atempo=0\.5.*volume=0\.500.*\[a2\]/);
  assert.match(graph.filterComplex, /\[a0\]\[a1\]\[a2\]concat=n=3:v=0:a=1\[aconcat\];\[aconcat\]apad=pad_dur=0\.5\[aout\]$/);
});

test('parseMaxVolumeDb detects audible vs silent FFmpeg volumedetect output', () => {
  assert.equal(parseMaxVolumeDb('[Parsed_volumedetect_0] max_volume: -12.4 dB'), -12.4);
  assert.equal(parseMaxVolumeDb('[Parsed_volumedetect_0] max_volume: -91.0 dB'), -91);
  assert.equal(parseMaxVolumeDb('[Parsed_volumedetect_0] max_volume: -inf dB'), Number.NEGATIVE_INFINITY);
  assert.equal(parseMaxVolumeDb('no volume info here'), null);
});

test('buildTimelineAudioFilterGraph concatenates End Scene stinger audio when outroInputIndex is provided', () => {
  const graph = buildTimelineAudioFilterGraph({
    clips: [{ sourceStart: 0, sourceEnd: 8, speed: 1, volume: 100, muted: false }],
    masterSpeed: 1,
    masterVolume: 90,
    inputIndex: 1,
    outroInputIndex: 2,
    outroDurationSec: 3.0,
    padTail: true,
    tailPadSec: 0.5,
  });

  assert.ok(graph);
  assert.equal(graph.totalDurationSec, 11);
  assert.match(graph.filterComplex, /\[2:a\]atrim=start=0\.000:end=3\.000,asetpts=PTS-STARTPTS,volume=0\.900/);
  assert.match(graph.filterComplex, /\[a0\]\[aoutro\]concat=n=2:v=0:a=1\[aconcat\];\[aconcat\]apad=pad_dur=0\.5\[aout\]$/);
});

test('encodeExportAudioPlanHeader & parseExportAudioPlanHeader round-trip and sanitize', () => {
  const encoded = encodeExportAudioPlanHeader({
    videoId: 'upload-12345',
    youtubeId: 'dQw4w9WgXcQ',
    clipStartOffset: 30.5,
    masterSpeed: 1.25,
    masterVolume: 90,
    outroSoundDurationSec: 3.0,
    clips: [
      { sourceStart: 0, sourceEnd: 10, speed: 1, volume: 100, muted: false },
      { sourceStart: 12, sourceEnd: 18, speed: 1.5, volume: 75, muted: true },
    ],
  });

  const decoded = parseExportAudioPlanHeader(encoded);
  assert.ok(decoded);
  assert.equal(decoded.videoId, 'upload-12345');
  assert.equal(decoded.youtubeId, 'dQw4w9WgXcQ');
  assert.equal(decoded.clipStartOffset, 30.5);
  assert.equal(decoded.masterSpeed, 1.25);
  assert.equal(decoded.masterVolume, 90);
  assert.equal(decoded.outroSoundDurationSec, 3.0);
  assert.equal(decoded.clips.length, 2);
  assert.equal(decoded.clips[1].muted, true);

  assert.equal(parseExportAudioPlanHeader('not-valid-base64!!!'), null);
  assert.equal(parseExportAudioPlanHeader(undefined), null);
});
