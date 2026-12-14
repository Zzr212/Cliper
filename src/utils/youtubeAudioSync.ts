import vm from 'node:vm';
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

export type TvPlayerVariant = 'tv_samsung' | 'tv_simply' | 'android_vr';

export interface TvPlayerRequestOptions {
  accessToken?: string;
  visitorData?: string;
  poToken?: string;
  cookie?: string;
}

export interface TvPlayerRequestSpec {
  url: string;
  headers: Record<string, string>;
  body: string;
  clientName: string;
  clientVersion: string;
  userAgent: string;
  isNativeMobile: boolean;
}

/**
 * Evaluates `youtubei.js` player decipher scripts in an isolated Node VM sandbox
 * with standard Web API globals (`URL`, `URLSearchParams`, `atob`, `btoa`, etc.).
 * Supports both `youtubei.js` v18 (`data.output` ending in `return process(...)`)
 * and legacy `exportedVars.nFunction`/`sigFunction` scripts.
 */
export function evaluateYouTubePlayerScript(
  data: { output: string },
  env: Record<string, unknown> = {}
): unknown {
  const sandbox = {
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    atob,
    btoa,
    console,
  };

  const output = String(data?.output ?? '');
  const hasV18ProcessorReturn = /\breturn\s+process\s*\(/.test(output);

  let code = output;
  if (!hasV18ProcessorReturn) {
    const properties: string[] = [];
    if (typeof env.n === 'string') {
      properties.push(`n: exportedVars.nFunction(${JSON.stringify(env.n)})`);
    }
    if (typeof env.sig === 'string') {
      properties.push(`sig: exportedVars.sigFunction(${JSON.stringify(env.sig)})`);
    }
    if (properties.length > 0) {
      code = `${output}\nreturn { ${properties.join(', ')} };`;
    }
  }

  const result = new vm.Script(`(function() {\n${code}\n})()`).runInNewContext(sandbox, {
    timeout: 3000,
  });
  return result && typeof result === 'object' ? { ...(result as Record<string, unknown>) } : result;
}

/**
 * Returns true when an adaptive/progressive format has a direct URL or cipher
 * (filters out SABR-only formats that expose neither `url` nor `signatureCipher`).
 */
export function hasDirectPlayableFormatUrl(format: {
  url?: string;
  signatureCipher?: string;
  signature_cipher?: string;
  cipher?: string;
} | null | undefined): boolean {
  if (!format) return false;
  return Boolean(
    (typeof format.url === 'string' && format.url.trim()) ||
      (typeof format.signatureCipher === 'string' && format.signatureCipher.trim()) ||
      (typeof format.signature_cipher === 'string' && format.signature_cipher.trim()) ||
      (typeof format.cipher === 'string' && format.cipher.trim())
  );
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
    /com\.google\.(ios|android)\.(apps\.)?youtube/i.test(ua) ||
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
 * Builds clean InnerTube `/youtubei/v1/player` payloads for TV & VR profiles without
 * polluting `context.client` with desktop/Cobalt properties from `youtubei.js`.
 */
export function buildTvPlayerRequest(
  videoId: string,
  signatureTimestamp: number,
  variant: TvPlayerVariant,
  accessTokenOrOptions?: string | TvPlayerRequestOptions
): TvPlayerRequestSpec {
  const opts: TvPlayerRequestOptions =
    typeof accessTokenOrOptions === 'string'
      ? { accessToken: accessTokenOrOptions }
      : accessTokenOrOptions ?? {};

  const sts = Number.isFinite(signatureTimestamp) && signatureTimestamp > 0 ? Math.floor(signatureTimestamp) : 20789;

  const profile =
    variant === 'tv_samsung'
      ? {
          clientId: '7',
          clientName: 'TVHTML5',
          clientVersion: '5.20260707',
          userAgent:
            'Mozilla/5.0 (SMART-TV; Linux; Tizen 2.4.0) AppleWebKit/538.1 (KHTML, like Gecko) Version/2.4.0 TV Safari/538.1',
          allowBearerAuth: true,
          isNativeMobile: false,
          extraClient: {
            deviceMake: 'Samsung',
            deviceModel: 'UKS9800',
            osName: 'Tizen',
            osVersion: '2.4.0',
          },
        }
      : variant === 'android_vr'
      ? {
          clientId: '28',
          clientName: 'ANDROID_VR',
          clientVersion: '1.60.19',
          userAgent:
            'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
          allowBearerAuth: false,
          isNativeMobile: true,
          extraClient: {
            deviceMake: 'Oculus',
            deviceModel: 'Quest 3',
            osName: 'Android',
            osVersion: '12L',
            androidSdkVersion: 32,
          },
        }
      : {
          // TVHTML5_SIMPLY is client ID 74 and must NOT send TV OAuth Bearer headers
          clientId: '74',
          clientName: 'TVHTML5_SIMPLY',
          clientVersion: '1.0',
          userAgent: 'Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version',
          allowBearerAuth: false,
          isNativeMobile: false,
          extraClient: {},
        };

  const visitorData = opts.visitorData?.trim() || undefined;
  const poToken = opts.poToken?.trim() || undefined;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': profile.userAgent,
    'X-Youtube-Client-Name': profile.clientId,
    'X-Youtube-Client-Version': profile.clientVersion,
    ...(!profile.isNativeMobile
      ? {
          Origin: 'https://www.youtube.com',
          'X-Origin': 'https://www.youtube.com',
          Referer: 'https://www.youtube.com/tv',
        }
      : {}),
    ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
  };

  if (profile.allowBearerAuth && opts.accessToken?.trim()) {
    headers.Authorization = `Bearer ${opts.accessToken.trim()}`;
  }
  if (!profile.isNativeMobile && opts.cookie?.trim()) {
    headers.Cookie = opts.cookie.trim();
  }

  const clientContext: Record<string, unknown> = {
    clientName: profile.clientName,
    clientVersion: profile.clientVersion,
    userAgent: profile.userAgent,
    hl: 'en',
    gl: 'US',
    ...profile.extraClient,
    ...(visitorData ? { visitorData } : {}),
  };

  const payload: Record<string, unknown> = {
    videoId,
    racyCheckOk: true,
    contentCheckOk: true,
    context: {
      client: clientContext,
    },
    ...(profile.isNativeMobile
      ? {}
      : {
          playbackContext: {
            contentPlaybackContext: {
              signatureTimestamp: sts,
            },
          },
        }),
    ...(poToken ? { serviceIntegrityDimensions: { poToken } } : {}),
  };

  return {
    url: 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
    headers,
    body: JSON.stringify(payload),
    clientName: profile.clientName,
    clientVersion: profile.clientVersion,
    userAgent: profile.userAgent,
    isNativeMobile: profile.isNativeMobile,
  };
}

/**
 * Restores the exact client version (`cver`) on deciphered URLs so `youtubei.js`'s
 * `Player.decipher()` does not overwrite `TVHTML5` `5.20260707` with legacy `7.x`,
 * and optionally attaches a BotGuard PO token (`pot`) for non-SABR CDN streams.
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

export interface KeyframePreRollInput {
  requestedStartSec: number;
  copiedVideoStartPtsSec: number;
  copiedVideoDurationSec?: number;
  targetDurationSec: number;
}

/**
 * Computes how many leading seconds must be trimmed from a stream-copied (`-c copy -copyts`)
 * YouTube video segment whose input seek snapped backward to an earlier keyframe (often 0.5s–5s
 * before `requestedStartSec`). Trimming this exact pre-roll during re-encode guarantees frame 0
 * starts at `requestedStartSec` (±1 frame), eliminating lip-sync drift against separate YouTube
 * audio streams sliced accurately at `requestedStartSec`.
 */
export function computeKeyframePreRollTrimSec(input: KeyframePreRollInput): number {
  const reqStart = Number.isFinite(input.requestedStartSec) ? Math.max(0, input.requestedStartSec) : 0;
  const vStart = Number.isFinite(input.copiedVideoStartPtsSec) ? input.copiedVideoStartPtsSec : 0;
  const targetDur = Number.isFinite(input.targetDurationSec) ? Math.max(1, input.targetDurationSec) : 10;
  const vDur =
    typeof input.copiedVideoDurationSec === 'number' && Number.isFinite(input.copiedVideoDurationSec)
      ? input.copiedVideoDurationSec
      : undefined;

  if (reqStart <= 0.03) return 0;

  const delta = reqStart - vStart;
  // Ignore negligible (<25ms) or implausible (>12s, e.g. stream ignored -copyts and reset PTS to 0)
  if (delta <= 0.025 || delta > 12.0) return 0;

  // If vStart is ~0 while reqStart > 0.05, only trust delta if the copied duration actually includes
  // the extra pre-roll headroom (otherwise FFmpeg already reset PTS to 0 at reqStart).
  if (vStart <= 0.05 && (vDur === undefined || vDur < targetDur + delta - 1.0)) {
    return 0;
  }

  // Never trim away the actual clip content if the copied file is shorter than expected
  if (vDur !== undefined && vDur - delta < Math.min(targetDur * 0.6, 3.0)) {
    return 0;
  }

  return Math.round(delta * 10000) / 10000;
}

/**
 * Prepends exact PTS normalization and optional keyframe pre-roll trimming onto `[0:v]`
 * inside an FFmpeg `filter_complex` string so output frame 0 aligns cleanly to `t = 0.000`.
 */
export function prependVideoTrimToFilterComplex(
  filterComplex: string,
  trimLeadSec: number,
  targetDurationSec: number
): string {
  const safeTrim = Number.isFinite(trimLeadSec) && trimLeadSec > 0.025 ? trimLeadSec : 0;
  const safeDur = Number.isFinite(targetDurationSec) && targetDurationSec > 0.2 ? targetDurationSec : 10;
  const trimExpr =
    safeTrim > 0
      ? `[0:v]setpts=PTS-STARTPTS,trim=start=${safeTrim.toFixed(4)}:duration=${safeDur.toFixed(4)},setpts=PTS-STARTPTS[vtrim];`
      : `[0:v]setpts=PTS-STARTPTS,trim=duration=${safeDur.toFixed(4)},setpts=PTS-STARTPTS[vtrim];`;

  if (filterComplex.includes('[0:v]')) {
    return `${trimExpr}${filterComplex.replace('[0:v]', '[vtrim]')}`;
  }
  return filterComplex;
}

/**
 * Builds a sample-accurate FFmpeg audio filter chain for syncing a separate YouTube audio stream
 * (or embedded audio stream) to a sliced video segment whose video start_time may be slightly offset
 * due to keyframe alignment on remote CDN HTTP seeking.
 */
export function buildSyncedSegmentAudioFilter(opts: {
  inputLabel: string;
  outputLabel: string;
  videoStartOffsetSec: number;
  audioStartOffsetSec?: number;
  trimStartSec?: number;
  maxDurationSec?: number;
  padTailSec?: number;
}): string {
  const vStart = Number.isFinite(opts.videoStartOffsetSec) ? opts.videoStartOffsetSec : 0;
  const aStart = Number.isFinite(opts.audioStartOffsetSec ?? 0) ? (opts.audioStartOffsetSec ?? 0) : 0;
  const explicitTrim = Number.isFinite(opts.trimStartSec ?? 0) ? Math.max(0, opts.trimStartSec ?? 0) : 0;

  const chain: string[] = ['asetpts=PTS-STARTPTS'];

  if (explicitTrim > 0.025) {
    // Embedded stream copied with -copyts: align audio start directly to the same trimmed video start
    const alignedTrim = Math.max(0, explicitTrim + (vStart - aStart));
    if (alignedTrim > 0.012) {
      chain.push(`atrim=start=${alignedTrim.toFixed(4)}`, 'asetpts=PTS-STARTPTS');
    }
  } else {
    // Relative lead/lag between video start PTS and audio start PTS
    const relOffsetSec = vStart - aStart;
    if (relOffsetSec > 0.012 && relOffsetSec < 2.5) {
      // Video starts slightly later than audio (or keyframe shifted forward): delay audio to match
      const delayMs = Math.round(relOffsetSec * 1000);
      chain.push(`adelay=${delayMs}|${delayMs}`);
    } else if (relOffsetSec < -0.012 && relOffsetSec > -2.5) {
      // Audio starts ahead of video: trim leading audio samples so first audible frame aligns with frame 0
      const trimSec = Math.abs(relOffsetSec);
      chain.push(`atrim=start=${trimSec.toFixed(4)}`, 'asetpts=PTS-STARTPTS');
    }
  }

  chain.push('aresample=async=1:first_pts=0:min_hard_comp=0.100');

  if (typeof opts.padTailSec === 'number' && opts.padTailSec > 0) {
    chain.push(`apad=pad_dur=${opts.padTailSec.toFixed(2)}`);
  }
  if (typeof opts.maxDurationSec === 'number' && opts.maxDurationSec > 0.2) {
    chain.push(`atrim=0:${opts.maxDurationSec.toFixed(4)}`, 'asetpts=PTS-STARTPTS');
  }

  return `[${opts.inputLabel}]${chain.join(',')}[${opts.outputLabel}]`;
}

/**
 * Builds an FFmpeg filter_complex that stitches N segments' audio streams while locking
 * EVERY segment's audio duration to its exact probed video duration.
 * This prevents AAC priming/encoder padding (~23-60ms per segment) from accumulating into
 * noticeable lip-sync delay when stitching multiple YouTube clips together.
 *
 * Input index 0 is assumed to be the video concat demuxer (`-f concat -i list.txt`);
 * segment files are passed as inputs `1..N`.
 */
export function buildMultiSegmentSyncAudioFilterGraph(
  segments: Array<{ hasAudio: boolean; videoDurationSec: number }>
): { filterComplex: string; outputMap: string; hasAnyAudio: boolean } {
  const hasAnyAudio = segments.some((s) => s.hasAudio);
  if (!hasAnyAudio || segments.length === 0) {
    return { filterComplex: '', outputMap: '', hasAnyAudio: false };
  }

  const parts: string[] = [];
  const concatInputs: string[] = [];

  segments.forEach((seg, idx) => {
    const inputIdx = idx + 1; // 0 is the video concat list
    const safeDur = Math.max(0.2, Number.isFinite(seg.videoDurationSec) ? seg.videoDurationSec : 1);
    const durStr = safeDur.toFixed(4);
    const label = `sa${idx}`;

    if (seg.hasAudio) {
      parts.push(
        `[${inputIdx}:a]asetpts=PTS-STARTPTS,aresample=48000:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=0:${durStr},asetpts=PTS-STARTPTS[${label}]`
      );
    } else {
      parts.push(
        `anullsrc=r=48000:cl=stereo,atrim=0:${durStr},asetpts=PTS-STARTPTS[${label}]`
      );
    }
    concatInputs.push(`[${label}]`);
  });

  parts.push(
    `${concatInputs.join('')}concat=n=${segments.length}:v=0:a=1[aout]`
  );

  return {
    filterComplex: parts.join(';'),
    outputMap: '[aout]',
    hasAnyAudio: true,
  };
}

