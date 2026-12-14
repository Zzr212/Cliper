import type { AutoClipAspect, AutoClipFitMode } from '../types/studio';

export interface FavoriteYouTubeCreator {
  channelId: string;
  title: string;
  handle?: string;
  channelUrl: string;
  avatarUrl?: string;
  addedAt: number;
  lastCheckedAt: number;
  autoClipEnabled: boolean;
  autoClipCount: number; // 1..10
  autoClipDurationSec: number; // 15..90
  autoClipAspect: AutoClipAspect;
  autoClipFitMode: AutoClipFitMode;
  knownVideoIds: string[];
  autoClippedVideoIds: string[];
}

export interface CreatorVideoEntry {
  videoId: string;
  channelId: string;
  channelTitle: string;
  channelHandle?: string;
  title: string;
  url: string;
  thumbnailUrl: string;
  publishedAt: number;
  isNew?: boolean;
  autoClipTriggered?: boolean;
}

export interface CreatorNotificationItem {
  id: string;
  channelId: string;
  channelTitle: string;
  videoId: string;
  videoTitle: string;
  videoUrl: string;
  thumbnailUrl: string;
  publishedAt: number;
  createdAt: number;
  read: boolean;
  autoClipJobId?: string;
  autoClipCount?: number;
}

export interface UserCreatorLibraryData {
  creators: FavoriteYouTubeCreator[];
  videos: CreatorVideoEntry[];
  notifications: CreatorNotificationItem[];
}

export interface ParsedCreatorInput {
  kind: 'channel-id' | 'handle' | 'custom-url' | 'video-id';
  value: string;
  safeFetchUrl: string;
}

const YOUTUBE_ALLOWED_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
]);

export const CHANNEL_ID_REGEX = /^UC[a-zA-Z0-9_-]{20,26}$/;
const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Strictly parses a user-supplied YouTube creator input (channel URL, @handle, UC... channel ID,
 * or any YouTube video URL) and constructs an SSRF-safe YouTube HTTPS URL.
 * Rejects all non-YouTube hosts, private IPs, and non-HTTPS schemes.
 */
export function parseYouTubeCreatorInput(rawInput: string): ParsedCreatorInput | null {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed || trimmed.length > 300) return null;

  // Bare channel ID (UC...)
  if (CHANNEL_ID_REGEX.test(trimmed)) {
    return {
      kind: 'channel-id',
      value: trimmed,
      safeFetchUrl: `https://www.youtube.com/channel/${trimmed}`,
    };
  }

  // Bare @handle (e.g., "@MrBeast")
  if (/^@[a-zA-Z0-9._-]{2,60}$/.test(trimmed)) {
    return {
      kind: 'handle',
      value: trimmed,
      safeFetchUrl: `https://www.youtube.com/${trimmed}`,
    };
  }

  // Normalize URL without scheme if starts with youtube.com / youtu.be
  const normalized =
    /^https?:\/\//i.test(trimmed)
      ? trimmed
      : /^(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(trimmed)
        ? `https://${trimmed}`
        : null;

  if (!normalized) return null;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_ALLOWED_HOSTS.has(host)) return null;

  const segments = parsed.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be') {
    const vid = segments[0] ?? '';
    if (VIDEO_ID_REGEX.test(vid)) {
      return {
        kind: 'video-id',
        value: vid,
        safeFetchUrl: `https://www.youtube.com/watch?v=${vid}`,
      };
    }
    return null;
  }

  // youtube.com/watch?v=...
  const watchVid = parsed.searchParams.get('v');
  if (watchVid && VIDEO_ID_REGEX.test(watchVid)) {
    return {
      kind: 'video-id',
      value: watchVid,
      safeFetchUrl: `https://www.youtube.com/watch?v=${watchVid}`,
    };
  }

  // youtube.com/shorts/<id> or /live/<id>
  if ((segments[0] === 'shorts' || segments[0] === 'live') && segments[1] && VIDEO_ID_REGEX.test(segments[1])) {
    return {
      kind: 'video-id',
      value: segments[1],
      safeFetchUrl: `https://www.youtube.com/watch?v=${segments[1]}`,
    };
  }

  // youtube.com/channel/UC...
  if (segments[0] === 'channel' && segments[1] && CHANNEL_ID_REGEX.test(segments[1])) {
    return {
      kind: 'channel-id',
      value: segments[1],
      safeFetchUrl: `https://www.youtube.com/channel/${segments[1]}`,
    };
  }

  // youtube.com/@handle
  if (segments[0] && /^@[a-zA-Z0-9._-]{2,60}$/.test(segments[0])) {
    return {
      kind: 'handle',
      value: segments[0],
      safeFetchUrl: `https://www.youtube.com/${segments[0]}`,
    };
  }

  // youtube.com/c/<name> or youtube.com/user/<name>
  if ((segments[0] === 'c' || segments[0] === 'user') && segments[1] && /^[a-zA-Z0-9._-]{2,80}$/.test(segments[1])) {
    return {
      kind: 'custom-url',
      value: `${segments[0]}/${segments[1]}`,
      safeFetchUrl: `https://www.youtube.com/${segments[0]}/${segments[1]}`,
    };
  }

  return null;
}

/**
 * Decodes basic XML entities cleanly without DOM/innerHTML.
 */
function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

/**
 * Parses official YouTube Atom RSS XML (`https://www.youtube.com/feeds/videos.xml?channel_id=...`)
 * into a clean list of latest CreatorVideoEntry records sorted newest-first.
 */
export function parseYouTubeAtomFeedXml(
  xml: string,
  fallbackChannelId: string,
  fallbackChannelTitle = 'YouTube Creator',
  channelHandle?: string
): { channelTitle: string; videos: CreatorVideoEntry[] } {
  const safeXml = String(xml || '');
  const feedTitleMatch = safeXml.match(/<feed[\s\S]*?<title>([\s\S]*?)<\/title>/i);
  const channelTitle = feedTitleMatch
    ? decodeXmlEntities(feedTitleMatch[1].trim()) || fallbackChannelTitle
    : fallbackChannelTitle;

  const videos: CreatorVideoEntry[] = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/gi;
  let match: RegExpExecArray | null;

  while ((match = entryRegex.exec(safeXml)) !== null) {
    const block = match[1];
    const vidMatch = block.match(/<yt:videoId>([a-zA-Z0-9_-]{11})<\/yt:videoId>/i);
    if (!vidMatch) continue;
    const videoId = vidMatch[1];

    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? decodeXmlEntities(titleMatch[1].trim()) : 'New Video';

    const pubMatch = block.match(/<published>([\s\S]*?)<\/published>/i);
    const publishedMs = pubMatch ? Date.parse(pubMatch[1].trim()) : Date.now();
    const publishedAt = Number.isFinite(publishedMs) ? publishedMs : Date.now();

    const thumbMatch = block.match(/<media:thumbnail[^>]+url="([^"]+)"/i);
    const thumbnailUrl =
      thumbMatch && /^https:\/\/i\d?\.ytimg\.com\//i.test(thumbMatch[1])
        ? thumbMatch[1]
        : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    videos.push({
      videoId,
      channelId: fallbackChannelId,
      channelTitle,
      channelHandle,
      title,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      thumbnailUrl,
      publishedAt,
    });
  }

  videos.sort((a, b) => b.publishedAt - a.publishedAt);
  return { channelTitle, videos: videos.slice(0, 15) };
}

/**
 * Extracts channelId, channel title, handle, and avatar URL from a YouTube HTML page.
 */
export function extractChannelMetaFromYouTubeHtml(html: string): {
  channelId: string | null;
  title: string | null;
  handle: string | null;
  avatarUrl: string | null;
} {
  const safe = String(html || '');

  // Priority patterns for canonical channelId on channel & watch pages
  const idPatterns = [
    /"externalId":"(UC[a-zA-Z0-9_-]{20,26})"/,
    /"browseId":"(UC[a-zA-Z0-9_-]{20,26})"/,
    /<meta\s+itemprop="identifier"\s+content="(UC[a-zA-Z0-9_-]{20,26})"/i,
    /<link\s+rel="canonical"\s+href="https:\/\/www\.youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{20,26})"/i,
    /"channelId":"(UC[a-zA-Z0-9_-]{20,26})"/,
  ];
  let channelId: string | null = null;
  for (const rx of idPatterns) {
    const m = safe.match(rx);
    if (m && CHANNEL_ID_REGEX.test(m[1])) {
      channelId = m[1];
      break;
    }
  }

  const titleMatch =
    safe.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i) ||
    safe.match(/"author":"([^"]+)"/) ||
    safe.match(/<title>([^<]+?)\s*-\s*YouTube<\/title>/i);
  const title = titleMatch ? decodeXmlEntities(titleMatch[1].trim()) : null;

  const handleMatch =
    safe.match(/https:\/\/www\.youtube\.com\/(@[a-zA-Z0-9._-]{2,60})/i) ||
    safe.match(/"vanityChannelUrl":"https?:\\\/\\\/www\.youtube\.com\\\/(@[a-zA-Z0-9._-]{2,60})"/i);
  const handle = handleMatch ? handleMatch[1] : null;

  const avatarMatch =
    safe.match(/<meta\s+property="og:image"\s+content="(https:\/\/yt3\.(?:googleusercontent|ggpht)\.com\/[^"]+)"/i) ||
    safe.match(/"avatar":\{"thumbnails":\[\{"url":"(https:\/\/yt3\.(?:googleusercontent|ggpht)\.com\/[^"]+)"/);
  const avatarUrl = avatarMatch ? avatarMatch[1].replace(/\\u0026/g, '&') : null;

  return { channelId, title, handle, avatarUrl };
}

/**
 * Computes which fetched videos are genuinely brand-new uploads for a creator
 * (not previously in `knownVideoIds` and published after or near `creator.addedAt` window).
 */
export function detectNewlyPublishedCreatorVideos(
  creator: FavoriteYouTubeCreator,
  fetchedVideos: CreatorVideoEntry[]
): CreatorVideoEntry[] {
  const known = new Set(creator.knownVideoIds);
  // Grace window of 10 min before addedAt in case RSS timestamps lag slightly
  const cutoffMs = creator.addedAt - 10 * 60 * 1000;
  return fetchedVideos.filter(
    (v) => !known.has(v.videoId) && v.publishedAt >= cutoffMs
  );
}
