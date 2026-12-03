import type { BotGuardClient } from 'bgutils-js/botguard';
import type { WebPoMinter } from 'bgutils-js/webpo';
import type { IntegrityTokenData, WebPoSignalOutput } from 'bgutils-js/shared-types';
import type { JSDOM } from 'jsdom';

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
let inFlightMinterInit: Promise<CachedMinterState | null> | null = null;
const mintedTokenCache = new Map<string, CachedTokenEntry>();

let activeDomDepth = 0;
let savedHadWindow = false;
let savedHadDocument = false;
let savedWindow: unknown = undefined;
let savedDocument: unknown = undefined;

async function withDomGlobals<T>(dom: JSDOM, fn: () => Promise<T>): Promise<T> {
  const g = globalThis as unknown as Record<string, unknown>;
  if (activeDomDepth === 0) {
    savedHadWindow = Object.prototype.hasOwnProperty.call(g, 'window');
    savedHadDocument = Object.prototype.hasOwnProperty.call(g, 'document');
    savedWindow = g.window;
    savedDocument = g.document;
  }
  activeDomDepth += 1;
  g.window = dom.window;
  g.document = dom.window.document;
  try {
    return await fn();
  } finally {
    activeDomDepth = Math.max(0, activeDomDepth - 1);
    if (activeDomDepth === 0) {
      if (savedHadWindow) {
        g.window = savedWindow;
      } else {
        delete g.window;
      }
      if (savedHadDocument) {
        g.document = savedDocument;
      } else {
        delete g.document;
      }
      savedWindow = undefined;
      savedDocument = undefined;
    }
  }
}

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

  let dom: JSDOM | null = null;
  let handedOff = false;
  const holder: { botguard: BotGuardClient | null } = { botguard: null };

  try {
    const [{ BotGuardClient: BgClient, getChallenge }, { WebPoMinter: PoMinter }, { buildURL, getHeaders }, { JSDOM: JsDomCtor }] =
      await Promise.all([
        import('bgutils-js/botguard'),
        import('bgutils-js/webpo'),
        import('bgutils-js/utils'),
        import('jsdom'),
      ]);

    if (signal?.aborted) return null;

    const createdDom = new JsDomCtor('<!DOCTYPE html><html><head></head><body></body></html>', {
      url: 'https://www.youtube.com/',
      pretendToBeVisual: false,
    });
    dom = createdDom;

    return await withDomGlobals(createdDom, async () => {
      const g = globalThis as unknown as Record<string, unknown>;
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

      const createdBg = await BgClient.create({
        globalObject: g,
        globalName: bgChallenge.globalName,
        program: bgChallenge.program,
      });
      holder.botguard = createdBg;

      if (signal?.aborted) return null;

      const webPoSignalOutput: WebPoSignalOutput = [];
      const botguardResponse = await createdBg.snapshot({ webPoSignalOutput });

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

      const minter = await PoMinter.create(integrityTokenData, webPoSignalOutput);
      const ttlMs = Math.max(
        MIN_MINTER_TTL_MS,
        Math.min(MAX_MINTER_TTL_MS, (estimatedTtlSecs - 300) * 1000)
      );

      handedOff = true;
      return {
        minter,
        dom: createdDom,
        botguard: createdBg,
        expiresAt: Date.now() + ttlMs,
      };
    });
  } catch {
    return null;
  } finally {
    if (!handedOff) {
      if (holder.botguard) {
        void holder.botguard.shutdown().catch(() => undefined);
      }
      if (dom) {
        try {
          dom.window.close();
        } catch {
          // Ignore JSDOM teardown error
        }
      }
    }
  }
}

async function getOrInitWebPoMinter(
  fetchFn: typeof fetch,
  signal?: AbortSignal
): Promise<CachedMinterState | null> {
  const now = Date.now();
  if (cachedMinterState && cachedMinterState.expiresAt > now) {
    return cachedMinterState;
  }
  if (!inFlightMinterInit) {
    inFlightMinterInit = createWebPoMinter(fetchFn, signal)
      .then((state) => {
        if (state) {
          disposeMinterStateQuietly(cachedMinterState);
          cachedMinterState = state;
          return state;
        }
        return null;
      })
      .finally(() => {
        inFlightMinterInit = null;
      });
  }
  return inFlightMinterInit;
}

async function mintCachedToken(
  state: CachedMinterState,
  identifier: string
): Promise<string | null> {
  const clean = identifier.trim();
  if (!clean) return null;
  const now = Date.now();
  const cached = mintedTokenCache.get(clean);
  if (cached && cached.expiresAt > now) {
    return cached.token;
  }
  try {
    const token = await withDomGlobals(state.dom, () => state.minter.mintAsWebsafeString(clean));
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
  const state = await getOrInitWebPoMinter(fetchFn, params.signal);
  if (!state || params.signal?.aborted) return null;

  const sessionPoToken = await mintCachedToken(state, visitorData);
  if (!sessionPoToken) return null;

  let contentPoToken: string | undefined;
  if (params.videoId?.trim()) {
    const mintedVideo = await mintCachedToken(state, params.videoId.trim());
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
