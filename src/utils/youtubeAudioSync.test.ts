import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyDecipheredUrlClientVersion,
  buildTvPlayerRequest,
  buildYouTubeStreamRequestHeaders,
  classifyPlayerFailureReason,
  classifyYouTubeExtractionFailure,
  computeProbeAudioSliceWindow,
  detectAdHoldDelayMs,
  findReusableYtAudioCacheEntry,
  hasDirectPlayableFormatUrl,
  isOAuthTokenNearExpiry,
  mergeOAuthTokensPreservingClient,
  parseYtDlpSingleJson,
} from './youtubeAudioSync';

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

test('buildYouTubeStreamRequestHeaders omits Referer/Origin for native mobile user agents', () => {
  const iosHeaders = buildYouTubeStreamRequestHeaders(
    'com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)'
  );
  assert.ok(iosHeaders['User-Agent']);
  assert.equal(iosHeaders.Referer, undefined);
  assert.equal(iosHeaders.Origin, undefined);

  const tvHeaders = buildYouTubeStreamRequestHeaders(
    'Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version'
  );
  assert.equal(tvHeaders.Referer, 'https://www.youtube.com/');
  assert.equal(tvHeaders.Origin, 'https://www.youtube.com');
});

test('buildTvPlayerRequest builds clean Samsung Tizen, Cobalt TV, and unauth TVHTML5_SIMPLY (74) payloads', () => {
  const samsung = buildTvPlayerRequest('dQw4w9WgXcQ', 20788, 'tv_samsung', 'ya29.token123', {
    visitorData: 'Cgvisitor123',
    poToken: 'MnQPO_token_abc',
  });
  assert.equal(samsung.headers.Authorization, 'Bearer ya29.token123');
  assert.equal(samsung.headers['X-Youtube-Client-Name'], '7');
  assert.equal(samsung.headers['X-Youtube-Client-Version'], '5.20260707');
  assert.equal(samsung.headers['X-Goog-Visitor-Id'], 'Cgvisitor123');
  const samsungBody = JSON.parse(samsung.body);
  assert.equal(samsungBody.context.client.clientVersion, '5.20260707');
  assert.equal(samsungBody.context.client.deviceMake, 'Samsung');
  assert.equal(samsungBody.context.client.visitorData, 'Cgvisitor123');
  assert.equal(samsungBody.context.client.mainAppWebInfo, undefined);
  assert.equal(samsungBody.serviceIntegrityDimensions.poToken, 'MnQPO_token_abc');
  assert.equal(samsungBody.racyCheckOk, true);
  assert.equal(samsungBody.contentCheckOk, true);
  assert.equal(samsungBody.playbackContext.contentPlaybackContext.signatureTimestamp, 20788);

  const cobalt = buildTvPlayerRequest('dQw4w9WgXcQ', 20788, 'tv_cobalt', 'ya29.token123');
  assert.equal(cobalt.headers.Authorization, 'Bearer ya29.token123');
  assert.equal(cobalt.headers['X-Youtube-Client-Name'], '7');
  assert.equal(cobalt.headers['X-Youtube-Client-Version'], '7.20260311.12.00');

  const simply = buildTvPlayerRequest('dQw4w9WgXcQ', 20788, 'tv_simply', 'ya29.token123', {
    poToken: 'MnQPO_token_abc',
  });
  assert.equal(simply.headers['X-Youtube-Client-Name'], '74');
  assert.equal(simply.headers.Authorization, undefined);
  assert.equal(JSON.parse(simply.body).serviceIntegrityDimensions.poToken, 'MnQPO_token_abc');
});

test('applyDecipheredUrlClientVersion restores 5.20260707 and attaches pot without overriding SABR URLs', () => {
  const overridden = 'https://rr1.googlevideo.com/videoplayback?itag=140&c=TVHTML5&cver=7.20260311.12.00';
  const fixed = applyDecipheredUrlClientVersion(overridden, 'TVHTML5', '5.20260707', 'po_abc123');
  const parsed = new URL(fixed);
  assert.equal(parsed.searchParams.get('cver'), '5.20260707');
  assert.equal(parsed.searchParams.get('pot'), 'po_abc123');

  const sabr = 'https://rr1.googlevideo.com/videoplayback?itag=140&sabr=1&c=WEB&cver=2.2026';
  const fixedSabr = applyDecipheredUrlClientVersion(sabr, 'WEB', '2.2026', 'po_abc123');
  assert.equal(new URL(fixedSabr).searchParams.get('pot'), null);
});

test('hasDirectPlayableFormatUrl rejects URL-less SABR formats and accepts decipherable formats', () => {
  assert.equal(hasDirectPlayableFormatUrl({ url: undefined, signature_cipher: undefined }), false);
  assert.equal(hasDirectPlayableFormatUrl({ url: '', signatureCipher: '' }), false);
  assert.equal(hasDirectPlayableFormatUrl({ url: 'https://rr1.googlevideo.com/videoplayback?itag=140' }), true);
  assert.equal(hasDirectPlayableFormatUrl({ signature_cipher: 's=abc&sp=sig&url=https://...' }), true);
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
