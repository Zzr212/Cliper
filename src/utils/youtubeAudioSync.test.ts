import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyDecipheredUrlClientVersion,
  buildMultiSegmentSyncAudioFilterGraph,
  buildSyncedSegmentAudioFilter,
  buildTvPlayerRequest,
  buildYouTubeStreamRequestHeaders,
  classifyPlayerFailureReason,
  classifyYouTubeExtractionFailure,
  computeKeyframePreRollTrimSec,
  computeProbeAudioSliceWindow,
  detectAdHoldDelayMs,
  evaluateYouTubePlayerScript,
  findReusableYtAudioCacheEntry,
  hasDirectPlayableFormatUrl,
  isOAuthTokenNearExpiry,
  mergeOAuthTokensPreservingClient,
  parseYtDlpSingleJson,
  prependVideoTrimToFilterComplex,
} from './youtubeAudioSync';

test('evaluateYouTubePlayerScript supports youtubei.js v18 process() with Web URL globals and legacy exports', () => {
  const v18Output = `
    function process(n, sp, s) {
      const u = new URL('https://example.com/v?n=' + encodeURIComponent(n));
      return { n: u.searchParams.get('n') + '_dec', sig: btoa(s) };
    }
    return process("abc123", "sig", "hello");
  `;
  assert.deepEqual(evaluateYouTubePlayerScript({ output: v18Output }, { n: 'abc123', sig: 'hello' }), {
    n: 'abc123_dec',
    sig: btoa('hello'),
  });

  const legacyOutput = `
    const exportedVars = {
      nFunction: (x) => x + '_n',
      sigFunction: (x) => x + '_s',
    };
  `;
  assert.deepEqual(evaluateYouTubePlayerScript({ output: legacyOutput }, { n: 'foo', sig: 'bar' }), {
    n: 'foo_n',
    sig: 'bar_s',
  });
});

test('hasDirectPlayableFormatUrl filters out URL-less SABR formats', () => {
  assert.equal(hasDirectPlayableFormatUrl({ url: 'https://rr1.googlevideo.com/videoplayback' }), true);
  assert.equal(hasDirectPlayableFormatUrl({ signatureCipher: 's=abc&sp=sig&url=https%3A%2F%2Fexample.com' }), true);
  assert.equal(hasDirectPlayableFormatUrl({ signature_cipher: 's=abc&url=https%3A%2F%2Fexample.com' }), true);
  assert.equal(hasDirectPlayableFormatUrl({ url: '', signatureCipher: '' }), false);
  assert.equal(hasDirectPlayableFormatUrl({}), false);
});

test('mergeOAuthTokensPreservingClient retains TV client credentials during token refresh', () => {
  const existing = {
    access_token: 'ya29.old_access_token_value',
    refresh_token: '1//0g_refresh_token_value',
    expiry_date: '2026-12-01T00:00:00.000Z',
    client: {
      client_id: 'tv-client-id.apps.googleusercontent.com',
      client_secret: 'tv-client-secret',
    },
  };

  const refreshed = {
    access_token: 'ya29.new_access_token_value',
    refresh_token: '1//0g_refresh_token_value',
    expiry_date: '2026-12-03T01:00:00.000Z',
  };

  const merged = mergeOAuthTokensPreservingClient(refreshed, existing);
  assert.ok(merged);
  assert.equal(merged.access_token, 'ya29.new_access_token_value');
  assert.deepEqual(merged.client, existing.client);
});

test('isOAuthTokenNearExpiry flags expired, invalid, and near-expiry tokens', () => {
  const now = Date.parse('2026-12-03T01:00:00.000Z');
  assert.equal(isOAuthTokenNearExpiry('2026-12-03T00:59:00.000Z', now), true);
  assert.equal(isOAuthTokenNearExpiry('2026-12-03T01:00:30.000Z', now), true);
  assert.equal(isOAuthTokenNearExpiry('2026-12-03T01:15:00.000Z', now), false);
  assert.equal(isOAuthTokenNearExpiry(undefined, now), true);
});

test('buildYouTubeStreamRequestHeaders omits Referer/Origin for native mobile & VR user agents', () => {
  const iosHeaders = buildYouTubeStreamRequestHeaders(
    'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)'
  );
  assert.ok(iosHeaders['User-Agent']);
  assert.equal(iosHeaders.Referer, undefined);
  assert.equal(iosHeaders.Origin, undefined);

  const vrHeaders = buildYouTubeStreamRequestHeaders(
    'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L) gzip'
  );
  assert.equal(vrHeaders.Referer, undefined);
  assert.equal(vrHeaders.Origin, undefined);

  const tvHeaders = buildYouTubeStreamRequestHeaders(
    'Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version'
  );
  assert.equal(tvHeaders.Referer, 'https://www.youtube.com/');
  assert.equal(tvHeaders.Origin, 'https://www.youtube.com');
});

test('buildTvPlayerRequest builds clean Samsung Tizen, unauthenticated TVHTML5_SIMPLY (74), and ANDROID_VR (28) payloads', () => {
  const samsung = buildTvPlayerRequest('dQw4w9WgXcQ', 20789, 'tv_samsung', {
    accessToken: 'ya29.token123',
    visitorData: 'CgtVisitor123',
    poToken: 'MnPoToken123',
  });
  assert.equal(samsung.headers.Authorization, 'Bearer ya29.token123');
  assert.equal(samsung.headers['X-Youtube-Client-Name'], '7');
  assert.equal(samsung.headers['X-Youtube-Client-Version'], '5.20260707');
  assert.equal(samsung.headers['X-Goog-Visitor-Id'], 'CgtVisitor123');
  assert.equal(samsung.headers.Referer, 'https://www.youtube.com/tv');
  const samsungBody = JSON.parse(samsung.body);
  assert.equal(samsungBody.context.client.clientVersion, '5.20260707');
  assert.equal(samsungBody.context.client.deviceMake, 'Samsung');
  assert.equal(samsungBody.context.client.visitorData, 'CgtVisitor123');
  assert.equal(samsungBody.serviceIntegrityDimensions.poToken, 'MnPoToken123');
  assert.equal(samsungBody.racyCheckOk, true);
  assert.equal(samsungBody.contentCheckOk, true);
  assert.equal(samsungBody.playbackContext.contentPlaybackContext.signatureTimestamp, 20789);

  // TVHTML5_SIMPLY must use client ID 74 and must NOT attach OAuth Bearer tokens
  const simply = buildTvPlayerRequest('dQw4w9WgXcQ', 20789, 'tv_simply', {
    accessToken: 'ya29.shouldNotBeSent',
    poToken: 'MnPoToken123',
  });
  assert.equal(simply.headers['X-Youtube-Client-Name'], '74');
  assert.equal(simply.headers.Authorization, undefined);

  // ANDROID_VR uses client ID 28, native mobile headers (no web Referer/Origin)
  const vr = buildTvPlayerRequest('dQw4w9WgXcQ', 0, 'android_vr', {
    visitorData: 'CgtVisitor123',
  });
  assert.equal(vr.headers['X-Youtube-Client-Name'], '28');
  assert.equal(vr.headers.Referer, undefined);
  assert.equal(vr.headers.Origin, undefined);
  assert.equal(vr.isNativeMobile, true);
});

test('applyDecipheredUrlClientVersion restores cver and appends pot only for non-SABR streams', () => {
  const overridden = 'https://rr1.googlevideo.com/videoplayback?itag=140&c=TVHTML5&cver=7.20260311.12.00';
  const fixed = applyDecipheredUrlClientVersion(overridden, 'TVHTML5', '5.20260707', 'MnTokenXYZ');
  const parsed = new URL(fixed);
  assert.equal(parsed.searchParams.get('cver'), '5.20260707');
  assert.equal(parsed.searchParams.get('pot'), 'MnTokenXYZ');

  const sabrUrl = 'https://rr1.googlevideo.com/videoplayback?itag=140&c=WEB&sabr=1';
  const sabrOut = applyDecipheredUrlClientVersion(sabrUrl, 'WEB', '2.2026', 'MnTokenXYZ');
  assert.equal(new URL(sabrOut).searchParams.get('pot'), null);
});

test('detectAdHoldDelayMs flags 5.2s ad hold delay when adPlacements are present', () => {
  assert.equal(detectAdHoldDelayMs({ adPlacements: [{ adSlotRenderer: {} }] }), 5200);
  assert.equal(detectAdHoldDelayMs({ adPlacements: [] }), 0);
});

test('parseYtDlpSingleJson extracts audio URL, HTTP headers, and TVHTML5 ad flag', () => {
  const sample = JSON.stringify({
    url: 'https://rr5.googlevideo.com/videoplayback?itag=140&c=TVHTML5&sig=abc',
    http_headers: {
      'User-Agent': 'Mozilla/5.0 Chrome/154.0.0.0',
      Accept: 'text/html',
    },
  });
  const parsed = parseYtDlpSingleJson(sample);
  assert.equal(parsed.url, 'https://rr5.googlevideo.com/videoplayback?itag=140&c=TVHTML5&sig=abc');
  assert.equal(parsed.httpHeaders['User-Agent'], 'Mozilla/5.0 Chrome/154.0.0.0');
  assert.equal(parsed.hasAds, true);
});

test('classifyPlayerFailureReason and classifyYouTubeExtractionFailure produce accurate messages', () => {
  assert.equal(
    classifyPlayerFailureReason({ httpStatus: 401, playabilityReason: 'UNAUTHENTICATED' }),
    'oauth_token_expired'
  );
  assert.equal(
    classifyPlayerFailureReason({
      playabilityStatus: 'LOGIN_REQUIRED',
      playabilityReason: "Sign in to confirm you're not a bot",
    }),
    'bot_check'
  );
  assert.match(classifyYouTubeExtractionFailure(['bot_check', 'oauth_token_expired']), /Relink Device/i);
  assert.match(classifyYouTubeExtractionFailure(['bot_check']), /bot check/i);
  assert.match(classifyYouTubeExtractionFailure(['http_403']), /403/);
});

test('findReusableYtAudioCacheEntry matches exact and padded-slice hits even with seek jitter', () => {
  const now = 1_000_000;
  const entries = [
    {
      videoId: 'dQw4w9WgXcQ',
      startSec: 28.5,
      endSec: 63.0,
      filePath: '/tmp/yt-audio-cached.m4a',
      createdAt: now - 10_000,
    },
  ];

  // Player seek landed 0.8s after configured 30s mark -> cache still covers 30.8..60.8 via local slice!
  const sliceMatch = findReusableYtAudioCacheEntry(entries, 'dQw4w9WgXcQ', 30.8, 60.8, now);
  assert.ok(sliceMatch);
  assert.equal(sliceMatch.kind, 'slice');
  assert.equal(sliceMatch.offsetInCachedSec, 2.3);

  // Exact match within 200ms
  const exactMatch = findReusableYtAudioCacheEntry(entries, 'dQw4w9WgXcQ', 28.6, 61.0, now);
  assert.ok(exactMatch);
  assert.equal(exactMatch.kind, 'exact');

  // Expired or out-of-bounds miss
  const missEnd = findReusableYtAudioCacheEntry(entries, 'dQw4w9WgXcQ', 30.0, 90.0, now);
  assert.equal(missEnd, null);
});

test('computeProbeAudioSliceWindow pads start and end safely within [0, 240]', () => {
  assert.deepEqual(computeProbeAudioSliceWindow(30, 20), {
    startSec: 28.5,
    durationSec: 24,
  });
  assert.deepEqual(computeProbeAudioSliceWindow(0.5, 10), {
    startSec: 0,
    durationSec: 13,
  });
});

test('buildSyncedSegmentAudioFilter compensates positive and negative stream start offsets', () => {
  const delayed = buildSyncedSegmentAudioFilter({
    inputLabel: '1:a:0',
    outputLabel: 'aout',
    videoStartOffsetSec: 0.14,
    audioStartOffsetSec: 0,
    maxDurationSec: 12.5,
  });
  assert.match(delayed, /adelay=140\|140/);
  assert.match(delayed, /aresample=async=1:first_pts=0/);
  assert.match(delayed, /atrim=0:12\.5000/);

  const trimmed = buildSyncedSegmentAudioFilter({
    inputLabel: '1:a:0',
    outputLabel: 'aout',
    videoStartOffsetSec: 0,
    audioStartOffsetSec: 0.08,
  });
  assert.match(trimmed, /atrim=start=0\.0800/);
  assert.doesNotMatch(trimmed, /adelay=/);
});

test('buildMultiSegmentSyncAudioFilterGraph locks every segment audio duration to video duration and pads silent clips', () => {
  const graph = buildMultiSegmentSyncAudioFilterGraph([
    { hasAudio: true, videoDurationSec: 10.0333 },
    { hasAudio: false, videoDurationSec: 6.5 },
    { hasAudio: true, videoDurationSec: 8.2 },
  ]);
  assert.equal(graph.hasAnyAudio, true);
  assert.equal(graph.outputMap, '[aout]');
  assert.match(graph.filterComplex, /\[1:a\]asetpts=PTS-STARTPTS,aresample=48000:async=1:first_pts=0.*atrim=0:10\.0333.*\[sa0\]/);
  assert.match(graph.filterComplex, /anullsrc=r=48000:cl=stereo,atrim=0:6\.5000,asetpts=PTS-STARTPTS\[sa1\]/);
  assert.match(graph.filterComplex, /\[3:a\].*atrim=0:8\.2000.*\[sa2\]/);
  assert.match(graph.filterComplex, /\[sa0\]\[sa1\]\[sa2\]concat=n=3:v=0:a=1\[aout\]$/);
});

test('computeKeyframePreRollTrimSec detects backward keyframe snap and rejects reset-to-zero streams', () => {
  // Normal YouTube DASH copy: asked for 42.30s, nearest prior keyframe was 40.00s -> trim 2.30s
  assert.equal(
    computeKeyframePreRollTrimSec({
      requestedStartSec: 42.3,
      copiedVideoStartPtsSec: 40.0,
      copiedVideoDurationSec: 39.3,
      targetDurationSec: 35,
    }),
    2.3
  );

  // Near start of video (3.5s) where keyframe is at 0.00s and file has full pre-roll duration (40.5s)
  assert.equal(
    computeKeyframePreRollTrimSec({
      requestedStartSec: 3.5,
      copiedVideoStartPtsSec: 0,
      copiedVideoDurationSec: 40.5,
      targetDurationSec: 35,
    }),
    3.5
  );

  // Stream that ignored -copyts and reset PTS to 0 with duration=35s -> must NOT trim 6s
  assert.equal(
    computeKeyframePreRollTrimSec({
      requestedStartSec: 6.0,
      copiedVideoStartPtsSec: 0,
      copiedVideoDurationSec: 35.0,
      targetDurationSec: 35,
    }),
    0
  );

  // Large requestedStartSec where stream reset PTS to 0 -> delta > 12s rejected safely
  assert.equal(
    computeKeyframePreRollTrimSec({
      requestedStartSec: 120.0,
      copiedVideoStartPtsSec: 0,
      copiedVideoDurationSec: 35.0,
      targetDurationSec: 35,
    }),
    0
  );
});

test('prependVideoTrimToFilterComplex trims keyframe pre-roll cleanly and aligns embedded audio trimStartSec', () => {
  const filter = prependVideoTrimToFilterComplex(
    '[0:v]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1[vout]',
    2.3,
    15
  );
  assert.match(
    filter,
    /^\[0:v\]setpts=PTS-STARTPTS,trim=start=2\.3000:duration=15\.0000,setpts=PTS-STARTPTS\[vtrim\];\[vtrim\]scale=720:1280/
  );

  const embeddedAudio = buildSyncedSegmentAudioFilter({
    inputLabel: '0:a:0',
    outputLabel: 'aout',
    videoStartOffsetSec: 40.0,
    audioStartOffsetSec: 39.96,
    trimStartSec: 2.3,
    maxDurationSec: 15,
  });
  assert.match(embeddedAudio, /atrim=start=2\.3400/);
  assert.match(embeddedAudio, /atrim=0:15\.0000/);
});


