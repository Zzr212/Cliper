import { BotGuardClient, getChallenge } from 'bgutils-js/botguard';
import { WebPoMinter } from 'bgutils-js/webpo';
import { buildURL, getHeaders } from 'bgutils-js/utils';
import type { IntegrityTokenData, WebPoSignalOutput } from 'bgutils-js/shared-types';
import { JSDOM } from 'jsdom';

const YT_WEB_PO_REQUEST_KEY = 'O43z0dpjhgX20SCx4KAo';
const MAX_MINTER_TTL_MS = 6 * 60 * 60 * 1000;
const MIN_MINTER_TTL_MS = 10 * 60 * 1000;
const TOKEN_CACHE_TTL_MS = 30 * 60 * 1000;
const TOKEN_CACHE_MAX_ENTRIES = 100;

export interface MintedYouTubePoTokens {
  sessionPoToken: string;
  contentPoToken?: string;
  visitorData: string;
}

interface CachedMinterState {
  minter: WebPoMinter;
  dom: JSDOM;
  botguard: BotGuardClient;
  expiresAt: number;
}

interface CachedTokenEntry {
  token: string;
  expiresAt: number;
}

let cachedMinterState: CachedMinterState | null = null;
let inFlightMinterInit: Promise<WebPoMinter | null> | null = null;
const mintedTokenCache = new Map<string, CachedTokenEntry>();

function disposeMinterStateQuietly(state: Pick<CachedMinterState, 'dom' | 'botguard'> | null | undefined): void {
  if (!state) return;
  try {
    void state.botguard?.shutdown().catch(() => undefined);
  } catch {
    // Ignore BotGuard teardown error
  }
  try {
    state.dom?.window.close();
  } catch {
    // Ignore JSDOM teardown error
  }
}

function pruneTokenCache(nowMs: number): void {
  for (const [key, entry] of mintedTokenCache.entries()) {
    if (entry.expiresAt <= nowMs) {
      mintedTokenCache.delete(key);
    }
  }
  while (mintedTokenCache.size > TOKEN_CACHE_MAX_ENTRIES) {
    const oldestKey = mintedTokenCache.keys().next().value;
    if (oldestKey === undefined) break;
    mintedTokenCache.delete(oldestKey);
  }
}

async function createWebPoMinter(
  fetchFn: typeof fetch,
  signal?: AbortSignal
): Promise<CachedMinterState | null> {
  if (signal?.aborted) return null;

  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', {
    url: 'https://www.youtube.com/',
    pretendToBeVisual: false,
  });

  const g = globalThis as unknown as Record<string, unknown>;
  let handedOff = false;
  let botguard: BotGuardClient | null = null;

  try {
    Object.assign(g, {
      window: dom.window,
      document: dom.window.document,
    });

    const bgChallenge = await getChallenge({
      fetchFunction: fetchFn,
      requestKey: YT_WEB_PO_REQUEST_KEY,
      useYouTubeAPI: true,
    });

    if (signal?.aborted) return null;

    const interpreterJavascript =
      bgChallenge.interpreterJavascript?.privateDoNotAccessOrElseSafeScriptWrappedValue;
    if (!interpreterJavascript || !bgChallenge.program || !bgChallenge.globalName) {
      return null;
    }

    // Run in the main Node realm so WebPoMinter's instanceof Function / Uint8Array checks match
    new Function(interpreterJavascript)();

    botguard = await BotGuardClient.create({
      globalObject: g,
      globalName: bgChallenge.globalName,
      program: bgChallenge.program,
    });

    if (signal?.aborted) return null;

    const webPoSignalOutput: WebPoSignalOutput = [];
    const botguardResponse = await botguard.snapshot({ webPoSignalOutput });

    if (!botguardResponse || webPoSignalOutput.length === 0 || signal?.aborted) {
      return null;
    }

    const integrityRes = await fetchFn(buildURL('GenerateIT', true), {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify([YT_WEB_PO_REQUEST_KEY, botguardResponse]),
      signal,
    });

    if (!integrityRes.ok) {
      return null;
    }

    const rawIntegrity = (await integrityRes.json()) as unknown[];
    const integrityToken = typeof rawIntegrity?.[0] === 'string' ? rawIntegrity[0] : '';
    const estimatedTtlSecs = typeof rawIntegrity?.[1] === 'number' ? rawIntegrity[1] : 43200;
    const mintRefreshThreshold = typeof rawIntegrity?.[2] === 'number' ? rawIntegrity[2] : 1800;

    if (!integrityToken) {
      return null;
    }

    const integrityTokenData: IntegrityTokenData = {
      integrityToken,
      estimatedTtlSecs,
      mintRefreshThreshold,
    };

    const minter = await WebPoMinter.create(integrityTokenData, webPoSignalOutput);
    const ttlMs = Math.max(
      MIN_MINTER_TTL_MS,
      Math.min(MAX_MINTER_TTL_MS, (estimatedTtlSecs - 300) * 1000)
    );

    handedOff = true;
    return {
      minter,
      dom,
      botguard,
      expiresAt: Date.now() + ttlMs,
    };
  } catch {
    return null;
  } finally {
    if (!handedOff) {
      if (botguard) {
        void botguard.shutdown().catch(() => undefined);
      }
      try {
        dom.window.close();
      } catch {
        // Ignore JSDOM teardown error
      }
    }
  }
}

async function getOrInitWebPoMinter(
  fetchFn: typeof fetch,
  signal?: AbortSignal
): Promise<WebPoMinter | null> {
  const now = Date.now();
  if (cachedMinterState && cachedMinterState.expiresAt > now) {
    return cachedMinterState.minter;
  }
  if (!inFlightMinterInit) {
    inFlightMinterInit = createWebPoMinter(fetchFn, signal)
      .then((state) => {
        if (state) {
          disposeMinterStateQuietly(cachedMinterState);
          cachedMinterState = state;
          return state.minter;
        }
        return null;
      })
      .finally(() => {
        inFlightMinterInit = null;
      });
  }
  return inFlightMinterInit;
}

async function mintCachedToken(minter: WebPoMinter, identifier: string): Promise<string | null> {
  const clean = identifier.trim();
  if (!clean) return null;
  const now = Date.now();
  const cached = mintedTokenCache.get(clean);
  if (cached && cached.expiresAt > now) {
    return cached.token;
  }
  try {
    const token = await minter.mintAsWebsafeString(clean);
    if (!token) return null;
    pruneTokenCache(now);
    mintedTokenCache.set(clean, {
      token,
      expiresAt: now + TOKEN_CACHE_TTL_MS,
    });
    return token;
  } catch {
    return null;
  }
}

/**
 * Mints and caches real BotGuard Web Proof-of-Origin (PO) tokens bound to a
 * YouTube `visitorData` session identifier (and optionally `videoId`).
 * Returns `null` cleanly on any failure so audio extraction never breaks.
 */
export async function mintYouTubePoTokens(params: {
  visitorData: string;
  videoId?: string;
  fetchFn?: typeof fetch;
  signal?: AbortSignal;
}): Promise<MintedYouTubePoTokens | null> {
  const visitorData = params.visitorData?.trim();
  if (!visitorData || params.signal?.aborted) return null;

  const fetchFn = params.fetchFn ?? fetch;
  const minter = await getOrInitWebPoMinter(fetchFn, params.signal);
  if (!minter || params.signal?.aborted) return null;

  const sessionPoToken = await mintCachedToken(minter, visitorData);
  if (!sessionPoToken) return null;

  let contentPoToken: string | undefined;
  if (params.videoId?.trim()) {
    const mintedVideo = await mintCachedToken(minter, params.videoId.trim());
    if (mintedVideo) {
      contentPoToken = mintedVideo;
    }
  }

  return {
    sessionPoToken,
    contentPoToken,
    visitorData,
  };
}

export function resetPoTokenCacheForTests(): void {
  disposeMinterStateQuietly(cachedMinterState);
  cachedMinterState = null;
  inFlightMinterInit = null;
  mintedTokenCache.clear();
}
