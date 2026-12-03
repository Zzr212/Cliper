import fs from 'fs';
import http from 'http';
import https from 'https';
import zlib from 'zlib';

export const DEFAULT_MAX_HEADER_SIZE = 512 * 1024; // 512 KB (Node default is only 16 KB, which YouTube EU consent/CSP headers often exceed)
export const DEFAULT_FETCH_TIMEOUT_MS = 20000;

export function formatFetchError(err: unknown): string {
  if (!(err instanceof Error)) return String(err ?? 'Network request failed.');
  const cause = (err as { cause?: { code?: string; message?: string } }).cause;
  const causeCode = cause?.code ? ` (${cause.code})` : '';
  const causeMsg =
    cause?.message && cause.message !== err.message ? `: ${cause.message}` : '';
  return `${err.message}${causeCode}${causeMsg}`;
}

export interface Ipv4NodeFetchOptions {
  maxHeaderSize?: number;
  timeoutMs?: number;
  maxRedirects?: number;
}

export async function ipv4NodeFetch(
  input: string | URL | Request,
  init?: RequestInit,
  options?: Ipv4NodeFetchOptions,
  redirectCount = 0
): Promise<Response> {
  const maxHeaderSize = options?.maxHeaderSize ?? DEFAULT_MAX_HEADER_SIZE;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const maxRedirects = options?.maxRedirects ?? 5;

  const rawUrl =
    typeof input === 'string'
      ? input
      : input instanceof URL
      ? input.toString()
      : input.url;
  const parsedUrl = new URL(rawUrl);
  const method = (
    init?.method ||
    (input instanceof Request ? input.method : 'GET')
  ).toUpperCase();
  const redirectMode =
    init?.redirect || (input instanceof Request ? input.redirect : 'follow');

  const headers: Record<string, string> = {};
  const appendHeaders = (src?: HeadersInit) => {
    if (!src) return;
    if (src instanceof Headers) {
      src.forEach((v, k) => {
        headers[k] = v;
      });
    } else if (Array.isArray(src)) {
      for (const [k, v] of src) headers[k] = v;
    } else {
      for (const [k, v] of Object.entries(src)) {
        if (v !== undefined) headers[k] = String(v);
      }
    }
  };
  if (input instanceof Request) appendHeaders(input.headers);
  appendHeaders(init?.headers);

  let bodyBuf: Buffer | undefined;
  const rawBody = init?.body;
  if (rawBody !== undefined && rawBody !== null) {
    if (typeof rawBody === 'string') {
      bodyBuf = Buffer.from(rawBody, 'utf8');
    } else if (rawBody instanceof URLSearchParams) {
      bodyBuf = Buffer.from(rawBody.toString(), 'utf8');
    } else if (Buffer.isBuffer(rawBody)) {
      bodyBuf = rawBody;
    } else if (rawBody instanceof ArrayBuffer) {
      bodyBuf = Buffer.from(rawBody);
    } else if (ArrayBuffer.isView(rawBody)) {
      bodyBuf = Buffer.from(rawBody.buffer, rawBody.byteOffset, rawBody.byteLength);
    } else if (typeof Blob !== 'undefined' && rawBody instanceof Blob) {
      bodyBuf = Buffer.from(await rawBody.arrayBuffer());
    }
  } else if (input instanceof Request && method !== 'GET' && method !== 'HEAD') {
    const ab = await input.clone().arrayBuffer();
    if (ab.byteLength > 0) bodyBuf = Buffer.from(ab);
  }

  if (
    bodyBuf &&
    !Object.keys(headers).some((k) => k.toLowerCase() === 'content-length')
  ) {
    headers['Content-Length'] = String(bodyBuf.length);
  }
  if (
    !Object.keys(headers).some((k) => k.toLowerCase() === 'accept-encoding')
  ) {
    headers['Accept-Encoding'] = 'gzip, deflate, br';
  }

  return await new Promise<Response>((resolve, reject) => {
    const transport = parsedUrl.protocol === 'http:' ? http : https;
    const req = transport.request(
      parsedUrl,
      {
        method,
        headers,
        family: 4,
        timeout: timeoutMs,
        maxHeaderSize,
      },
      (res) => {
        const status = res.statusCode || 500;
        const location = res.headers.location;
        if (
          redirectMode !== 'manual' &&
          location &&
          redirectCount < maxRedirects &&
          (status === 301 ||
            status === 302 ||
            status === 303 ||
            status === 307 ||
            status === 308)
        ) {
          res.resume();
          const nextUrl = new URL(location, parsedUrl).toString();
          const switchToGet =
            status === 303 || ((status === 301 || status === 302) && method === 'POST');
          const nextMethod = switchToGet ? 'GET' : method;
          const nextHeaders: Record<string, string> = { ...headers };
          if (switchToGet) {
            for (const key of Object.keys(nextHeaders)) {
              const lower = key.toLowerCase();
              if (lower === 'content-length' || lower === 'content-type') {
                delete nextHeaders[key];
              }
            }
          }
          const nextInit: RequestInit = {
            ...init,
            method: nextMethod,
            headers: nextHeaders,
            body: switchToGet || !bodyBuf ? undefined : new Uint8Array(bodyBuf),
          };
          ipv4NodeFetch(nextUrl, nextInit, options, redirectCount + 1).then(
            resolve,
            reject
          );
          return;
        }

        const nullBodyStatus =
          status === 204 || status === 205 || status === 304 || method === 'HEAD';
        const chunks: Buffer[] = [];
        const encoding = String(res.headers['content-encoding'] || '')
          .trim()
          .toLowerCase();
        let stream: NodeJS.ReadableStream = res;
        if (!nullBodyStatus) {
          if (encoding === 'gzip') {
            res.on('error', reject);
            stream = res.pipe(zlib.createGunzip());
          } else if (encoding === 'deflate') {
            res.on('error', reject);
            stream = res.pipe(zlib.createInflate());
          } else if (encoding === 'br') {
            res.on('error', reject);
            stream = res.pipe(zlib.createBrotliDecompress());
          }
        }

        stream.on('data', (chunk: Buffer | string) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        stream.on('error', reject);
        stream.on('end', () => {
          const outHeaders = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (v === undefined) continue;
            const lower = k.toLowerCase();
            if (
              lower === 'content-encoding' ||
              lower === 'content-length' ||
              lower === 'transfer-encoding'
            ) {
              continue;
            }
            if (Array.isArray(v)) {
              for (const item of v) outHeaders.append(k, item);
            } else {
              outHeaders.set(k, v);
            }
          }
          const bodyData = Buffer.concat(chunks);
          const response = new Response(
            status === 204 || status === 205 || status === 304 ? null : bodyData,
            {
              status,
              statusText: res.statusMessage || '',
              headers: outHeaders,
            }
          );
          try {
            Object.defineProperty(response, 'url', {
              value: parsedUrl.toString(),
              configurable: true,
            });
          } catch {
            // Ignore if runtime freezes response.url
          }
          resolve(response);
        });
      }
    );

    const signal = init?.signal || (input instanceof Request ? input.signal : undefined);
    if (signal) {
      if (signal.aborted) {
        req.destroy(new Error('Request aborted'));
        return;
      }
      signal.addEventListener(
        'abort',
        () => {
          req.destroy(new Error('Request aborted'));
        },
        { once: true }
      );
    }

    req.on('timeout', () => {
      req.destroy(new Error('IPv4 HTTPS request timed out'));
    });
    req.on('error', reject);
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

/**
 * Resilient server-side fetch:
 * 1. Uses native Node IPv4 HTTP/HTTPS with 512 KB maxHeaderSize first (avoids Node undici's
 *    16 KB UND_ERR_HEADERS_OVERFLOW on YouTube EU responses and avoids broken IPv6 routes on VPS).
 * 2. Falls back to globalThis.fetch if IPv4 fails (e.g., IPv6-only networks).
 */
export async function resilientServerFetch(
  input: string | URL | Request,
  init?: RequestInit
): Promise<Response> {
  const fallbackInput = input instanceof Request ? input.clone() : input;
  try {
    return await ipv4NodeFetch(input, init);
  } catch (firstErr) {
    try {
      return await globalThis.fetch(fallbackInput, init);
    } catch (secondErr) {
      throw new Error(
        `IPv4 fetch: ${formatFetchError(firstErr)} | fallback: ${formatFetchError(secondErr)}`
      );
    }
  }
}

export interface DownloadUrlToFileOptions {
  headers?: Record<string, string>;
  outPath: string;
  maxBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
  signal?: AbortSignal;
}

/**
 * Streams a remote URL straight to disk over forced IPv4 with a 512 KB header limit,
 * keeping RAM usage flat on 1 GB VPS servers and bypassing FFmpeg IPv6 stalls.
 */
export async function downloadUrlToFileIpv4(
  url: string,
  opts: DownloadUrlToFileOptions,
  redirectCount = 0
): Promise<{ ok: boolean; bytes: number; status: number }> {
  if (opts.signal?.aborted) {
    return { ok: false, bytes: 0, status: 499 };
  }
  const maxBytes = opts.maxBytes ?? 35 * 1024 * 1024;
  const timeoutMs = opts.timeoutMs ?? 20000;
  const maxRedirects = opts.maxRedirects ?? 5;
  const parsedUrl = new URL(url);
  const transport = parsedUrl.protocol === 'http:' ? http : https;

  return await new Promise<{ ok: boolean; bytes: number; status: number }>((resolve) => {
    let settled = false;
    let wallTimer: ReturnType<typeof setTimeout> | null = null;
    let onAbort: (() => void) | null = null;
    const finish = (result: { ok: boolean; bytes: number; status: number }) => {
      if (settled) return;
      settled = true;
      if (wallTimer) {
        clearTimeout(wallTimer);
        wallTimer = null;
      }
      if (onAbort && opts.signal) {
        opts.signal.removeEventListener('abort', onAbort);
      }
      resolve(result);
    };

    const cleanupFile = () => {
      try {
        if (fs.existsSync(opts.outPath)) fs.unlinkSync(opts.outPath);
      } catch {
        // Ignore cleanup failure
      }
    };

    const req = transport.request(
      parsedUrl,
      {
        method: 'GET',
        headers: {
          Connection: 'close',
          ...(opts.headers ?? {}),
        },
        family: 4,
        timeout: timeoutMs,
        maxHeaderSize: DEFAULT_MAX_HEADER_SIZE,
      },
      (res) => {
        const status = res.statusCode || 500;
        const location = res.headers.location;
        if (
          location &&
          redirectCount < maxRedirects &&
          (status === 301 ||
            status === 302 ||
            status === 303 ||
            status === 307 ||
            status === 308)
        ) {
          res.resume();
          if (wallTimer) {
            clearTimeout(wallTimer);
            wallTimer = null;
          }
          if (onAbort && opts.signal) {
            opts.signal.removeEventListener('abort', onAbort);
          }
          const nextUrl = new URL(location, parsedUrl).toString();
          void downloadUrlToFileIpv4(nextUrl, opts, redirectCount + 1).then(finish);
          return;
        }

        if (status < 200 || status >= 300) {
          res.resume();
          cleanupFile();
          finish({ ok: false, bytes: 0, status });
          return;
        }

        const ws = fs.createWriteStream(opts.outPath);
        let bytes = 0;
        let overflowed = false;

        res.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > maxBytes) {
            overflowed = true;
            req.destroy();
            ws.destroy();
            cleanupFile();
            finish({ ok: false, bytes, status });
          }
        });

        res.on('error', () => {
          ws.destroy();
          cleanupFile();
          finish({ ok: false, bytes, status });
        });

        ws.on('error', () => {
          req.destroy();
          cleanupFile();
          finish({ ok: false, bytes, status });
        });

        ws.on('finish', () => {
          if (overflowed) return;
          finish({ ok: bytes > 0, bytes, status });
        });

        res.pipe(ws);
      }
    );

    if (opts.signal) {
      onAbort = () => {
        req.destroy();
        cleanupFile();
        finish({ ok: false, bytes: 0, status: 499 });
      };
      opts.signal.addEventListener('abort', onAbort, { once: true });
    }

    wallTimer = setTimeout(() => {
      req.destroy();
      cleanupFile();
      finish({ ok: false, bytes: 0, status: 408 });
    }, timeoutMs);

    req.on('timeout', () => {
      req.destroy();
      cleanupFile();
      finish({ ok: false, bytes: 0, status: 408 });
    });

    req.on('error', () => {
      cleanupFile();
      finish({ ok: false, bytes: 0, status: 0 });
    });

    req.end();
  });
}

export interface Ipv4StreamProxyHandle {
  proxyUrl: string;
  close: () => Promise<void>;
}

/**
 * Starts an ephemeral 127.0.0.1 HTTP relay that forwards FFmpeg's Range requests upstream
 * strictly over IPv4 (`family: 4`). Prevents FFmpeg from resolving IPv6 AAAA records on cloud
 * VPS servers and getting 403 / 18s TLS stalls on IP-locked `googlevideo.com` URLs.
 */
export async function createIpv4StreamProxy(
  targetUrl: string,
  opts?: {
    headers?: Record<string, string>;
    timeoutMs?: number;
    maxRedirects?: number;
  }
): Promise<Ipv4StreamProxyHandle> {
  const timeoutMs = opts?.timeoutMs ?? 12000;
  const maxRedirects = opts?.maxRedirects ?? 5;
  const activeUpstreams = new Set<http.ClientRequest>();

  const forwardUpstream = (
    remoteUrl: string,
    method: 'GET' | 'HEAD',
    rangeHeader: string | undefined,
    clientRes: http.ServerResponse,
    redirectCount = 0
  ) => {
    const parsedUrl = new URL(remoteUrl);
    const transport = parsedUrl.protocol === 'http:' ? http : https;
    const reqHeaders: Record<string, string> = {
      ...(opts?.headers ?? {}),
      Connection: 'close',
    };
    if (rangeHeader) {
      reqHeaders.Range = rangeHeader;
    }

    const upstreamReq = transport.request(
      parsedUrl,
      {
        method,
        headers: reqHeaders,
        family: 4,
        timeout: timeoutMs,
        maxHeaderSize: DEFAULT_MAX_HEADER_SIZE,
      },
      (upRes) => {
        const status = upRes.statusCode || 502;
        const location = upRes.headers.location;
        if (
          location &&
          redirectCount < maxRedirects &&
          (status === 301 ||
            status === 302 ||
            status === 303 ||
            status === 307 ||
            status === 308)
        ) {
          upRes.resume();
          activeUpstreams.delete(upstreamReq);
          const nextUrl = new URL(location, parsedUrl).toString();
          forwardUpstream(nextUrl, method, rangeHeader, clientRes, redirectCount + 1);
          return;
        }

        const relayHeaders: Record<string, string | string[]> = {};
        for (const h of [
          'content-type',
          'content-length',
          'content-range',
          'accept-ranges',
          'cache-control',
        ]) {
          const val = upRes.headers[h];
          if (val !== undefined) relayHeaders[h] = val;
        }

        if (!clientRes.headersSent) {
          clientRes.writeHead(status, relayHeaders);
        }
        if (method === 'HEAD') {
          upRes.resume();
          clientRes.end();
          return;
        }

        upRes.on('error', () => {
          if (!clientRes.destroyed) clientRes.destroy();
        });
        clientRes.on('close', () => {
          upRes.destroy();
          upstreamReq.destroy();
        });
        upRes.pipe(clientRes);
      }
    );

    activeUpstreams.add(upstreamReq);
    upstreamReq.on('close', () => {
      activeUpstreams.delete(upstreamReq);
    });
    upstreamReq.on('timeout', () => {
      upstreamReq.destroy(new Error('Upstream IPv4 stream request timed out'));
    });
    upstreamReq.on('error', () => {
      activeUpstreams.delete(upstreamReq);
      if (!clientRes.headersSent) {
        clientRes.writeHead(502);
        clientRes.end();
      } else if (!clientRes.destroyed) {
        clientRes.destroy();
      }
    });
    upstreamReq.end();
  };

  const server = http.createServer((req, res) => {
    const method = req.method === 'HEAD' ? 'HEAD' : 'GET';
    const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;
    forwardUpstream(targetUrl, method, rangeHeader, res, 0);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const port = addr && typeof addr === 'object' ? addr.port : 0;
  return {
    proxyUrl: `http://127.0.0.1:${port}/stream`,
    close: async () => {
      for (const req of activeUpstreams) {
        try {
          req.destroy();
        } catch {
          // Ignore
        }
      }
      activeUpstreams.clear();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}

