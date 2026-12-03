import { JSDOM } from 'jsdom';
import { BotGuardClient, getChallenge } from 'bgutils-js/botguard';
import { WebPoMinter } from 'bgutils-js/webpo';
import { buildURL, getHeaders } from 'bgutils-js/utils';
import { resilientServerFetch } from './resilientFetch';

const YT_BOTGUARD_REQUEST_KEY = 'O43z0dpjhgX20SCx4KAo';
const MINTER_TTL_FALLBACK_MS = 6 * 60 * 60 * 1000;
const INIT_TIMEOUT_MS = 5500;

interface CachedPoMinter {
  minter: WebPoMinter;
  expiresAt: number;
}

let cachedMinter: CachedPoMinter | null = null;
let pendingMinterInit: Promise<WebPoMinter | null> | null = null;
let persistentDom: JSDOM | null = null;

function ensureServerDomGlobals(): void {
  if (!persistentDom) {
    persistentDom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', {
      url: 'https://www.youtube.com/',
      referrer: 'https://www.youtube.com/',
      pretendToBeVisual: true,
    });
  }
  const g = globalThis as Record<string, unknown>;
  if (!g.window) {
    g.window = persistentDom.window;
  }
  if (!g.document) {
    g.document = persistentDom.window.document;
  }
  if (!g.navigator) {
    try {
      Object.defineProperty(globalThis, 'navigator', {
        value: persistentDom.window.navigator,
        configurable: true,
        writable: true,
      });
    } catch {
      // Ignore read-only navigator on newer Node runtimes
    }
  }
}

async function createWebPoMinter(): Promise<WebPoMinter | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), INIT_TIMEOUT_MS);

  try {
    ensureServerDomGlobals();

    const fetchWithAbort = ((input: RequestInfo | URL, init?: RequestInit) =>
      resilientServerFetch(input, {
        ...init,
        signal: init?.signal ?? controller.signal,
      })) as typeof fetch;

    const challenge = await getChallenge({
      requestKey: YT_BOTGUARD_REQUEST_KEY,
      useYouTubeAPI: true,
      fetchFunction: fetchWithAbort,
    });

    if (!challenge?.globalName || !challenge?.program) {
      return null;
    }

    let vmCode = challenge.interpreterJavascript?.privateDoNotAccessOrElseSafeScriptWrappedValue;
    if (!vmCode && challenge.interpreterUrl?.privateDoNotAccessOrElseTrustedResourceUrlWrappedValue) {
      const rawUrl = challenge.interpreterUrl.privateDoNotAccessOrElseTrustedResourceUrlWrappedValue;
      const scriptUrl = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
      const scriptRes = await fetchWithAbort(scriptUrl);
      if (scriptRes.ok) {
        vmCode = await scriptRes.text();
      }
    }
    if (!vmCode) {
      return null;
    }

    const globalObj = globalThis as Record<string, unknown>;
    if (!globalObj[challenge.globalName]) {
      new Function(vmCode)();
    }

    const bg = await BotGuardClient.create({
      globalObject: globalObj,
      globalName: challenge.globalName,
      program: challenge.program,
    });

    const webPoSignalOutput: Array<(integrityToken: Uint8Array) => Promise<unknown>> = [];
    const bgResponse = await bg.snapshot({ webPoSignalOutput: webPoSignalOutput as never });

    const integrityRes = await fetchWithAbort(buildURL('GenerateIT', true), {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify([YT_BOTGUARD_REQUEST_KEY, bgResponse]),
    });
    if (!integrityRes.ok) {
      return null;
    }

    const json = (await integrityRes.json()) as [string?, number?, number?, string?];
    const [integrityToken, estimatedTtlSecs, mintRefreshThreshold, websafeFallbackToken] = json;
    if (!integrityToken) {
      return null;
    }

    const minter = await WebPoMinter.create(
      {
        integrityToken,
        estimatedTtlSecs: Number(estimatedTtlSecs || 43200),
        mintRefreshThreshold: Number(mintRefreshThreshold || 3600),
        websafeFallbackToken,
      },
      webPoSignalOutput as never
    );

    const effectiveTtlSecs = Math.max(
      300,
      Math.min(
        Number(estimatedTtlSecs || 43200) - Math.min(3600, Number(mintRefreshThreshold || 1800)),
        8 * 3600
      )
    );
    cachedMinter = {
      minter,
      expiresAt: Date.now() + (Number.isFinite(effectiveTtlSecs) ? effectiveTtlSecs * 1000 : MINTER_TTL_FALLBACK_MS),
    };
    return minter;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function getOrInitPoMinter(signal?: AbortSignal): Promise<WebPoMinter | null> {
  if (signal?.aborted) return null;
  if (cachedMinter && Date.now() < cachedMinter.expiresAt) {
    return cachedMinter.minter;
  }
  if (!pendingMinterInit) {
    pendingMinterInit = createWebPoMinter().finally(() => {
      pendingMinterInit = null;
    });
  }
  if (!signal) {
    return await pendingMinterInit;
  }
  return await Promise.race([
    pendingMinterInit,
    new Promise<null>((resolve) => {
      if (signal.aborted) {
        resolve(null);
        return;
      }
      signal.addEventListener('abort', () => resolve(null), { once: true });
    }),
  ]);
}

export interface MintedYouTubePoTokens {
  contentPoToken?: string;
  sessionPoToken?: string;
}

/**
 * Mints content-bound (`videoId`) and optional session-bound (`visitorData`) Web PO Tokens
 * using a cached in-process BotGuard VM (`bgutils-js` + JSDOM). Non-fatal: returns `{}` if
 * BotGuard initialization fails or times out so direct extraction fallbacks continue uninterrupted.
 */
export async function mintYouTubePoTokens(params: {
  videoId: string;
  visitorData?: string;
  signal?: AbortSignal;
}): Promise<MintedYouTubePoTokens> {
  try {
    const minter = await getOrInitPoMinter(params.signal);
    if (!minter || params.signal?.aborted) {
      return {};
    }
    const contentPoToken = await minter.mintAsWebsafeString(params.videoId);
    const visitor = params.visitorData?.trim();
    const sessionPoToken = visitor
      ? await minter.mintAsWebsafeString(visitor).catch(() => undefined)
      : undefined;
    return {
      contentPoToken,
      ...(sessionPoToken ? { sessionPoToken } : {}),
    };
  } catch {
    // Invalidate cached minter on mint failure so next attempt refreshes cleanly
    cachedMinter = null;
    return {};
  }
}
