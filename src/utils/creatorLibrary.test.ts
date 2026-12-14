import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectNewlyPublishedCreatorVideos,
  extractChannelMetaFromYouTubeHtml,
  parseYouTubeAtomFeedXml,
  parseYouTubeCreatorInput,
  type FavoriteYouTubeCreator,
} from './creatorLibrary';

test('parseYouTubeCreatorInput accepts handles, channel URLs, video URLs, and blocks non-YouTube hosts', () => {
  const h = parseYouTubeCreatorInput('@MrBeast');
  assert.equal(h?.kind, 'handle');
  assert.equal(h?.safeFetchUrl, 'https://www.youtube.com/@MrBeast');

  const c = parseYouTubeCreatorInput('https://www.youtube.com/channel/UCX6OQ3DkcsbYNE6H8uQQuVA');
  assert.equal(c?.kind, 'channel-id');
  assert.equal(c?.value, 'UCX6OQ3DkcsbYNE6H8uQQuVA');

  const v = parseYouTubeCreatorInput('https://youtu.be/dQw4w9WgXcQ');
  assert.equal(v?.kind, 'video-id');
  assert.equal(v?.value, 'dQw4w9WgXcQ');

  // SSRF safety checks
  assert.equal(parseYouTubeCreatorInput('http://127.0.0.1:8080/admin'), null);
  assert.equal(parseYouTubeCreatorInput('http://169.254.169.254/latest/meta-data'), null);
  assert.equal(parseYouTubeCreatorInput('https://evil.com/@MrBeast'), null);
  assert.equal(parseYouTubeCreatorInput('javascript:alert(1)'), null);
});

test('parseYouTubeAtomFeedXml extracts videos sorted newest first', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
    <title>Test &amp; Creator</title>
    <entry>
      <yt:videoId>abcDEF12345</yt:videoId>
      <title>Older Video &amp; Clip</title>
      <published>2026-12-10T10:00:00+00:00</published>
      <media:thumbnail url="https://i2.ytimg.com/vi/abcDEF12345/hqdefault.jpg" />
    </entry>
    <entry>
      <yt:videoId>xyz98765432</yt:videoId>
      <title>Brand New Upload</title>
      <published>2026-12-14T12:00:00+00:00</published>
      <media:thumbnail url="https://i1.ytimg.com/vi/xyz98765432/hqdefault.jpg" />
    </entry>
  </feed>`;

  const parsed = parseYouTubeAtomFeedXml(xml, 'UC1234567890123456789012', 'Fallback', '@test');
  assert.equal(parsed.channelTitle, 'Test & Creator');
  assert.equal(parsed.videos.length, 2);
  assert.equal(parsed.videos[0].videoId, 'xyz98765432');
  assert.equal(parsed.videos[0].title, 'Brand New Upload');
  assert.equal(parsed.videos[1].title, 'Older Video & Clip');
});

test('detectNewlyPublishedCreatorVideos flags only unseen videos after addedAt', () => {
  const baseTime = Date.parse('2026-12-14T10:00:00Z');
  const creator: FavoriteYouTubeCreator = {
    channelId: 'UC1234567890123456789012',
    title: 'Creator',
    channelUrl: 'https://www.youtube.com/channel/UC1234567890123456789012',
    addedAt: baseTime,
    lastCheckedAt: baseTime,
    autoClipEnabled: true,
    autoClipCount: 5,
    autoClipDurationSec: 35,
    autoClipAspect: '9:16',
    autoClipFitMode: 'blur',
    knownVideoIds: ['known000001'],
    autoClippedVideoIds: [],
  };

  const newly = detectNewlyPublishedCreatorVideos(creator, [
    {
      videoId: 'known000001',
      channelId: creator.channelId,
      channelTitle: 'Creator',
      title: 'Already Seen',
      url: 'https://www.youtube.com/watch?v=known000001',
      thumbnailUrl: 'https://i.ytimg.com/vi/known000001/hqdefault.jpg',
      publishedAt: baseTime + 60_000,
    },
    {
      videoId: 'oldvideo002',
      channelId: creator.channelId,
      channelTitle: 'Creator',
      title: 'Old Upload',
      url: 'https://www.youtube.com/watch?v=oldvideo002',
      thumbnailUrl: 'https://i.ytimg.com/vi/oldvideo002/hqdefault.jpg',
      publishedAt: baseTime - 3600_000,
    },
    {
      videoId: 'freshvid003',
      channelId: creator.channelId,
      channelTitle: 'Creator',
      title: 'Fresh Upload',
      url: 'https://www.youtube.com/watch?v=freshvid003',
      thumbnailUrl: 'https://i.ytimg.com/vi/freshvid003/hqdefault.jpg',
      publishedAt: baseTime + 120_000,
    },
  ]);

  assert.equal(newly.length, 1);
  assert.equal(newly[0].videoId, 'freshvid003');
});

test('extractChannelMetaFromYouTubeHtml extracts channel ID, title, handle, and avatar', () => {
  const html = `
    <meta property="og:title" content="Balkan Cars">
    <meta property="og:image" content="https://yt3.googleusercontent.com/abc123=s900">
    <link rel="canonical" href="https://www.youtube.com/channel/UC1234567890123456789012">
    <script>var x = {"vanityChannelUrl":"https://www.youtube.com/@BalkanCars"};</script>
  `;
  const meta = extractChannelMetaFromYouTubeHtml(html);
  assert.equal(meta.channelId, 'UC1234567890123456789012');
  assert.equal(meta.title, 'Balkan Cars');
  assert.equal(meta.handle, '@BalkanCars');
  assert.equal(meta.avatarUrl, 'https://yt3.googleusercontent.com/abc123=s900');
});
