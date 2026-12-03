import { isValidOAuthTokens, type StoredYouTubeOAuthTokens } from './youtubeAuth';

export interface CachedYouTubeAudioSlice {
  videoId: string;
  startSec: number;
  endSec: number;
  filePath: string;
  createdAt: number;
}

export interface ReusableAudioCacheMatch {
  entry: CachedYouTubeAudioSlice;
  kind: 'exact' | 'slice';
  offsetInCachedSec: number;
}

export type TvPlayerVariant = 'tv_samsung' | 'tv_cobalt' | 'tv_simply';

export interface TvPlayerRequestOptions {
  visitorData?: string;
  poToken?: string;
  includeAuth?: boolean;
}

export interface TvPlayerRequestSpec {
  url: string;
  headers: Record<string, string>;
  body: string;
  clientName: string;
  clientVersion: string;
  userAgent: string;
}

/**
 * Merges refreshed OAuth2 tokens with previously persisted tokens so the
 * YouTube TV `client: { client_id, client_secret }` credentials are never lost
 * when `update-credentials` fires during an access_token refresh.
 */
export function mergeOAuthTokensPreservingClient(
  nextTokens: unknown,
  existingTokens: StoredYouTubeOAuthTokens | null
): StoredYouTubeOAuthTokens | null {
  if (!isValidOAuthTokens(nextTokens)) return null;
  if (nextTokens.client?.client_id && nextTokens.client?.client_secret) {
    return nextTokens;
  }
  if (existingTokens?.client?.client_id && existingTokens?.client?.client_secret) {
    return {
      ...nextTokens,
      client: existingTokens.client,
    };
  }
  return nextTokens;
}

/**
 * Checks whether an OAuth access token is expired or within `bufferMs` of expiry.
 */
export function isOAuthTokenNearExpiry(
  expiryDate: string | undefined,
  nowMs = Date.now(),
  bufferMs = 60_000
): boolean {
  if (!expiryDate) return true;
  const expMs = Date.parse(expiryDate);
  if (!Number.isFinite(expMs)) return true;
  return nowMs + bufferMs >= expMs;
}

/**
 * Builds upstream CDN request headers appropriate for the client type.
 * Native mobile clients (`iOS`, `ANDROID`, `ANDROID_VR`) do not send browser
 * `Referer`/`Origin` headers and some YouTube CDN edges reject them with 403 if added.
 */
export function buildYouTubeStreamRequestHeaders(
  clientUserAgent?: string,
  forceNoWebHeaders?: boolean
): Record<string, string> {
  const ua = (clientUserAgent || '').trim();
  const isNativeMobileApp =
    forceNoWebHeaders === true ||
    /com\.google\.(ios|android)\.youtube/i.test(ua) ||
    /dalvik|okhttp/i.test(ua);

  return {
    ...(ua ? { 'User-Agent': ua } : {}),
    ...(!isNativeMobileApp
      ? {
          Referer: 'https://www.youtube.com/',
          Origin: 'https://www.youtube.com',
        }
      : {}),
  };
}

/**
 * Builds clean InnerTube `/youtubei/v1/player` payloads for TV profiles without
 * polluting `context.client` with mismatched device properties from other clients.
 */
export function buildTvPlayerRequest(
  videoId: string,
  signatureTimestamp: number,
  variant: TvPlayerVariant,
  accessToken?: string,
  options?: TvPlayerRequestOptions
): TvPlayerRequestSpec {
  const sts = Number.isFinite(signatureTimestamp) && signatureTimestamp > 0 ? Math.floor(signatureTimestamp) : 20788;
  const visitorData = options?.visitorData?.trim();
  const poToken = options?.poToken?.trim();

  const profile =
    variant === 'tv_samsung'
      ? {
          clientId: '7',
          clientName: 'TVHTML5',
          clientVersion: '5.20260707',
          userAgent:
            'Mozilla/5.0 (SMART-TV; Linux; Tizen 2.4.0) AppleWebKit/538.1 (KHTML, like Gecko) Version/2.4.0 TV Safari/538.1',
          defaultIncludeAuth: true,
          extraClient: {
            deviceMake: 'Samsung',
            deviceModel: 'UKS9800',
            osName: 'Tizen',
            osVersion: '2.4.0',
          },
        }
      : variant === 'tv_cobalt'
      ? {
          clientId: '7',
          clientName: 'TVHTML5',
          clientVersion: '7.20260311.12.00',
          userAgent: 'Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version',
          defaultIncludeAuth: true,
          extraClient: {},
        }
      : {
          clientId: '74',
          clientName: 'TVHTML5_SIMPLY',
          clientVersion: '1.0',
          userAgent: 'Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version',
          // YouTube rejects TV OAuth bearer tokens on TVHTML5_SIMPLY (client ID 74)
          defaultIncludeAuth: false,
          extraClient: {},
        };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': profile.userAgent,
    'X-Youtube-Client-Name': profile.clientId,
    'X-Youtube-Client-Version': profile.clientVersion,
    Origin: 'https://www.youtube.com',
    'X-Origin': 'https://www.youtube.com',
    Referer: 'https://www.youtube.com/tv',
  };
  if (visitorData) {
    headers['X-Goog-Visitor-Id'] = visitorData;
  }
  const sendAuth = options?.includeAuth ?? profile.defaultIncludeAuth;
  if (sendAuth && accessToken?.trim()) {
    headers.Authorization = `Bearer ${accessToken.trim()}`;
  }

  const clientObj: Record<string, unknown> = {
    clientName: profile.clientName,
    clientVersion: profile.clientVersion,
    userAgent: profile.userAgent,
    hl: 'en',
    gl: 'US',
    ...profile.extraClient,
  };
  if (visitorData) {
    clientObj.visitorData = visitorData;
  }

  const payload: Record<string, unknown> = {
    videoId,
    racyCheckOk: true,
    contentCheckOk: true,
    context: {
      client: clientObj,
    },
    playbackContext: {
      contentPlaybackContext: {
        signatureTimestamp: sts,
      },
    },
  };
  if (poToken) {
    payload.serviceIntegrityDimensions = { poToken };
  }

  return {
    url: 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
    headers,
    body: JSON.stringify(payload),
    clientName: profile.clientName,
    clientVersion: profile.clientVersion,
    userAgent: profile.userAgent,
  };
}

/**
 * Checks whether an InnerTube format actually carries a direct URL or decipherable cipher
 * (filters out URL-less SABR-only entries returned by WEB/MWEB/ANDROID in youtubei.js v18).
 */
export function hasDirectPlayableFormatUrl(fmt: {
  url?: unknown;
  signature_cipher?: unknown;
  signatureCipher?: unknown;
  cipher?: unknown;
} | null | undefined): boolean {
  if (!fmt) return false;
  return (
    (typeof fmt.url === 'string' && fmt.url.trim().length > 0) ||
    (typeof fmt.signature_cipher === 'string' && fmt.signature_cipher.trim().length > 0) ||
    (typeof fmt.signatureCipher === 'string' && fmt.signatureCipher.trim().length > 0) ||
    (typeof fmt.cipher === 'string' && fmt.cipher.trim().length > 0)
  );
}

/**
 * Restores the exact client version (`cver`) on deciphered URLs so `youtubei.js`'s
 * `Player.decipher()` does not overwrite `TVHTML5` `5.20260707` with legacy `7.x`,
 * and optionally attaches the BotGuard PO Token (`pot`) when not already present.
 */
export function applyDecipheredUrlClientVersion(
  decipheredUrl: string,
  expectedClientName: string,
  expectedClientVersion: string,
  poToken?: string
): string {
  try {
    const parsed = new URL(decipheredUrl);
    const urlClient = parsed.searchParams.get('c');
    if (!urlClient || urlClient === expectedClientName) {
      parsed.searchParams.set('cver', expectedClientVersion);
    }
    const cleanPot = poToken?.trim();
    if (cleanPot && parsed.searchParams.get('sabr') !== '1' && !parsed.searchParams.get('pot')) {
      parsed.searchParams.set('pot', cleanPot);
    }
    return parsed.toString();
  } catch {
    return decipheredUrl;
  }
}

/**
 * YouTube TV streams with pre-roll `adPlacements` return HTTP 403 on `googlevideo.com`
 * for the first ~5 seconds (matching skippable ad hold) before returning HTTP 206.
 */
export function detectAdHoldDelayMs(playerResponse: {
  adPlacements?: unknown[];
  playerAds?: unknown[];
} | null | undefined): number {
  if (!playerResponse) return 0;
  const hasAds =
    (Array.isArray(playerResponse.adPlacements) && playerResponse.adPlacements.length > 0) ||
    (Array.isArray(playerResponse.playerAds) && playerResponse.playerAds.length > 0);
  return hasAds ? 5200 : 0;
}

/**
 * Parses `yt-dlp --dump-single-json` output and extracts the direct stream URL,
 * upstream HTTP headers, and whether an ad hold may apply.
 */
export function parseYtDlpSingleJson(stdout: string): {
  url: string | null;
  httpHeaders: Record<string, string>;
  hasAds: boolean;
} {
  const trimmed = stdout.trim();
  if (!trimmed) {
    return { url: null, httpHeaders: {}, hasAds: false };
  }
  try {
    const data = JSON.parse(trimmed) as {
      url?: unknown;
      http_headers?: Record<string, unknown>;
      requested_formats?: Array<{
        url?: unknown;
        vcodec?: unknown;
        acodec?: unknown;
        http_headers?: Record<string, unknown>;
      }>;
    };

    const audioFormat = Array.isArray(data.requested_formats)
      ? data.requested_formats.find(
          (f) =>
            typeof f?.url === 'string' &&
            f.url.startsWith('http') &&
            (f.vcodec === 'none' || (typeof f.acodec === 'string' && f.acodec !== 'none'))
        ) ?? data.requested_formats.find((f) => typeof f?.url === 'string' && f.url.startsWith('http'))
      : undefined;

    const rawUrl =
      typeof audioFormat?.url === 'string' && audioFormat.url.startsWith('http')
        ? audioFormat.url
        : typeof data.url === 'string' && data.url.startsWith('http')
        ? data.url
        : null;

    const rawHeaders = audioFormat?.http_headers ?? data.http_headers ?? {};
    const httpHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawHeaders)) {
      if (typeof v === 'string' && v.trim()) {
        httpHeaders[k] = v.trim();
      }
    }

    const hasAds = Boolean(rawUrl && /[?&]c=TVHTML5(?:&|$)/.test(rawUrl));
    return { url: rawUrl, httpHeaders, hasAds };
  } catch {
    const fallbackUrl =
      trimmed
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l.startsWith('http')) ?? null;
    return { url: fallbackUrl, httpHeaders: {}, hasAds: false };
  }
}

export function classifyPlayerFailureReason(params: {
  httpStatus?: number;
  playabilityStatus?: string;
  playabilityReason?: string;
  stderr?: string;
}): string {
  const statusText = `${params.playabilityStatus || ''} ${params.playabilityReason || ''} ${params.stderr || ''}`.toLowerCase();
  if (params.httpStatus === 401 || statusText.includes('invalid_grant') || statusText.includes('unauthenticated')) {
    return 'oauth_token_expired';
  }
  if (
    statusText.includes('not a bot') ||
    statusText.includes('confirm you’re not a bot') ||
    statusText.includes("confirm you're not a bot") ||
    params.playabilityStatus === 'LOGIN_REQUIRED'
  ) {
    return 'bot_check';
  }
  if (
    statusText.includes('private video') ||
    statusText.includes('video unavailable') ||
    statusText.includes('this video is unavailable') ||
    statusText.includes('sign in to confirm your age')
  ) {
    return 'unavailable';
  }
  if (params.httpStatus === 403 || statusText.includes('http error 403') || statusText.includes('status 403')) {
    return 'http_403';
  }
  if (params.playabilityStatus === 'UNPLAYABLE' || params.playabilityStatus === 'ERROR') {
    return 'unplayable';
  }
  return 'unknown';
}

export function classifyYouTubeExtractionFailure(reasons: string[]): string {
  const set = new Set(reasons);
  if (set.has('oauth_token_expired') || set.has('oauth_unauthorized')) {
    return 'Your Google Device Link authorization expired or was revoked. Click Relink Device below to authorize again.';
  }
  if (set.has('unavailable')) {
    return 'This video is private, age-restricted, or unavailable for server audio extraction.';
  }
  if (set.has('bot_check')) {
    return 'YouTube requested human verification (bot check) for this server IP. Click Relink Device to refresh your Google link, or paste YouTube cookies if needed.';
  }
  if (set.has('http_403')) {
    return 'YouTube CDN returned HTTP 403 for the audio stream (possible ad hold or IP rate limit). Click Retry Sync Audio to try again.';
  }
  return 'YouTube blocked audio extraction for this video session. Try Relink Device in Audio Sync and retry.';
}

/**
 * Finds a cached audio slice that either directly matches `[reqStartSec, reqEndSec]`
 * or spans it cleanly so FFmpeg can slice out the exact sub-range locally in ~30ms
 * without re-downloading from YouTube when recording jitter shifts startSec by 0.5-1.5s.
 */
export function findReusableYtAudioCacheEntry(
  entries: Iterable<CachedYouTubeAudioSlice>,
  videoId: string,
  reqStartSec: number,
  reqEndSec: number,
  nowMs = Date.now(),
  ttlMs = 15 * 60 * 1000
): ReusableAudioCacheMatch | null {
  let bestSlice: ReusableAudioCacheMatch | null = null;

  for (const entry of entries) {
    if (entry.videoId !== videoId) continue;
    if (nowMs - entry.createdAt >= ttlMs) continue;

    // Direct reuse when start is within 200ms and cached slice covers requested end
    if (Math.abs(entry.startSec - reqStartSec) <= 0.2 && entry.endSec >= reqEndSec - 0.5) {
      return {
        entry,
        kind: 'exact',
        offsetInCachedSec: 0,
      };
    }

    // Local trim reuse when cached slice starts before (or <= 0.15s after) reqStartSec and covers reqEndSec
    if (entry.startSec <= reqStartSec + 0.15 && entry.endSec >= reqEndSec - 0.5) {
      const offsetInCachedSec = Math.max(0, Math.round((reqStartSec - entry.startSec) * 1000) / 1000);
      if (!bestSlice || offsetInCachedSec < bestSlice.offsetInCachedSec) {
        bestSlice = {
          entry,
          kind: 'slice',
          offsetInCachedSec,
        };
      }
    }
  }

  return bestSlice;
}

/**
 * Computes a slightly padded probe-audio slice window so minor player seek latency (0.5-1.5s)
 * when clicking "Take clip" still hits the cached audio slice locally.
 */
export function computeProbeAudioSliceWindow(
  sliceStart: number,
  sliceDur: number
): { startSec: number; durationSec: number } {
  const safeStart = Math.max(0, Number.isFinite(sliceStart) ? sliceStart : 0);
  const safeDur = Math.max(1, Math.min(240, Number.isFinite(sliceDur) ? sliceDur : 15));
  const prePad = Math.min(1.5, safeStart);
  const paddedStart = Math.round((safeStart - prePad) * 100) / 100;
  const paddedDur = Math.min(240, Math.round((safeDur + prePad + 2.5) * 100) / 100);
  return {
    startSec: paddedStart,
    durationSec: paddedDur,
  };
}
