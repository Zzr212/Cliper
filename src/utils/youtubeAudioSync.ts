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
