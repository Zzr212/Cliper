import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildYouTubeStreamRequestHeaders,
  computeProbeAudioSliceWindow,
  findReusableYtAudioCacheEntry,
  isOAuthTokenNearExpiry,
  mergeOAuthTokensPreservingClient,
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
