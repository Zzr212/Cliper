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
  /**
   * When true, stopping once `maxBytes` have been downloaded is treated as a successful
   * prefix download rather than an overflow failure (ideal for slicing the first N minutes of a long stream).
   */
  stopAtMaxBytes?: boolean;
  /**
   * Size of each bounded HTTP Range request chunk (default 1.5 MB) to bypass YouTube CDN
   * throttling on open-ended GET streams (> 256 KB). Set to 0 to disable chunked Range fetching.
   */
  chunkBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
  signal?: AbortSignal;
}

export function parseByteRangeRequest(
  rangeHeader?: string
): { start: number; end: number | null } | null {
  if (!rangeHeader) return null;
  const m = rangeHeader.trim().match(/^bytes=(\d+)-(\d*)$/i);
  if (!m) return null;
  const start = Number.parseInt(m[1], 10);
  const end = m[2] ? Number.parseInt(m[2], 10) : null;
  if (!Number.isFinite(start) || start < 0) return null;
  if (end !== null && (!Number.isFinite(end) || end < start)) return null;
  return { start, end };
}

export function parseContentRangeHeader(
  contentRange?: string | string[]
): { start: number; end: number; total: number | null } | null {
  const raw = Array.isArray(contentRange) ? contentRange[0] : contentRange;
  if (!raw) return null;
  const m = raw.trim().match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
  if (!m) return null;
  const start = Number.parseInt(m[1], 10);
  const end = Number.parseInt(m[2], 10);
  const total = m[3] === '*' ? null : Number.parseInt(m[3], 10);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return {
    start,
    end,
    total: total !== null && Number.isFinite(total) && total > 0 ? total : null,
  };
}

/**
 * Streams a remote URL straight to disk over forced IPv4 with a 512 KB header limit,
 * using bounded 1.5 MB Range chunks by default so `googlevideo.com` never throttles
 * 1–3 minute audio downloads after the initial 256 KB burst.
 */
export async function downloadUrlToFileIpv4(
  url: string,
  opts: DownloadUrlToFileOptions
): Promise<{ ok: boolean; bytes: number; status: number }> {
  if (opts.signal?.aborted) {
    return { ok: false, bytes: 0, status: 499 };
  }
  const maxBytes = opts.maxBytes ?? 45 * 1024 * 1024;
  const stopAtMaxBytes = Boolean(opts.stopAtMaxBytes);
  const chunkBytes = opts.chunkBytes ?? 1536 * 1024;
  const timeoutMs = opts.timeoutMs ?? 24000;
  const maxRedirects = opts.maxRedirects ?? 5;
  const startedAt = Date.now();

  const cleanupFile = () => {
    try {
      if (fs.existsSync(opts.outPath)) fs.unlinkSync(opts.outPath);
    } catch {
      // Ignore cleanup failure
    }
  };

  cleanupFile();

  const fetchSingleChunk = async (
    targetUrl: string,
    rangeHeader: string | undefined,
    appendMode: boolean,
    remainingBudgetBytes: number,
    chunkTimeoutMs: number,
    redirectCount = 0
  ): Promise<{
    ok: boolean;
    bytesWritten: number;
    status: number;
    totalSize: number | null;
    rangeEnd: number | null;
    effectiveUrl: string;
    hitBudgetLimit: boolean;
  }> => {
    if (opts.signal?.aborted) {
      return {
        ok: false,
        bytesWritten: 0,
        status: 499,
        totalSize: null,
        rangeEnd: null,
        effectiveUrl: targetUrl,
        hitBudgetLimit: false,
      };
    }
    const parsedUrl = new URL(targetUrl);
    const transport = parsedUrl.protocol === 'http:' ? http : https;

    return await new Promise((resolve) => {
      let settled = false;
      let wallTimer: ReturnType<typeof setTimeout> | null = null;
      let onAbort: (() => void) | null = null;
      const finish = (resObj: {
        ok: boolean;
        bytesWritten: number;
        status: number;
        totalSize: number | null;
        rangeEnd: number | null;
        effectiveUrl: string;
        hitBudgetLimit: boolean;
      }) => {
        if (settled) return;
        settled = true;
        if (wallTimer) {
          clearTimeout(wallTimer);
          wallTimer = null;
        }
        if (onAbort && opts.signal) {
          opts.signal.removeEventListener('abort', onAbort);
        }
        resolve(resObj);
      };

      const reqHeaders: Record<string, string> = {
        Connection: 'close',
        ...(opts.headers ?? {}),
      };
      if (rangeHeader && !opts.headers?.Range && !opts.headers?.range) {
        reqHeaders.Range = rangeHeader;
      }

      const req = transport.request(
        parsedUrl,
        {
          method: 'GET',
          headers: reqHeaders,
          family: 4,
          timeout: chunkTimeoutMs,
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
            void fetchSingleChunk(
              nextUrl,
              rangeHeader,
              appendMode,
              remainingBudgetBytes,
              chunkTimeoutMs,
              redirectCount + 1
            ).then(finish);
            return;
          }

          if (status < 200 || status >= 300) {
            res.resume();
            finish({
              ok: false,
              bytesWritten: 0,
              status,
              totalSize: null,
              rangeEnd: null,
              effectiveUrl: targetUrl,
              hitBudgetLimit: false,
            });
            return;
          }

          const cr = parseContentRangeHeader(res.headers['content-range']);
          const ws = fs.createWriteStream(opts.outPath, {
            flags: appendMode ? 'a' : 'w',
          });
          let bytesWritten = 0;
          let overflowed = false;
          let truncatedToBudget = false;

          res.on('data', (chunk: Buffer) => {
            if (overflowed || truncatedToBudget) return;
            if (bytesWritten + chunk.length > remainingBudgetBytes) {
              if (stopAtMaxBytes) {
                const sliceLen = Math.max(0, remainingBudgetBytes - bytesWritten);
                if (sliceLen > 0) {
                  ws.write(chunk.subarray(0, sliceLen));
                  bytesWritten += sliceLen;
                }
                truncatedToBudget = true;
                req.destroy();
                ws.end();
                return;
              }
              overflowed = true;
              req.destroy();
              ws.destroy();
              finish({
                ok: false,
                bytesWritten,
                status,
                totalSize: cr?.total ?? null,
                rangeEnd: cr?.end ?? null,
                effectiveUrl: targetUrl,
                hitBudgetLimit: true,
              });
              return;
            }
            bytesWritten += chunk.length;
            ws.write(chunk);
          });

          res.on('end', () => {
            if (!overflowed && !truncatedToBudget) {
              ws.end();
            }
          });

          res.on('error', () => {
            if (truncatedToBudget) return;
            ws.destroy();
            finish({
              ok: false,
              bytesWritten,
              status,
              totalSize: cr?.total ?? null,
              rangeEnd: cr?.end ?? null,
              effectiveUrl: targetUrl,
              hitBudgetLimit: false,
            });
          });

          ws.on('error', () => {
            req.destroy();
            finish({
              ok: false,
              bytesWritten,
              status,
              totalSize: cr?.total ?? null,
              rangeEnd: cr?.end ?? null,
              effectiveUrl: targetUrl,
              hitBudgetLimit: false,
            });
          });

          ws.on('finish', () => {
            if (overflowed) return;
            finish({
              ok: bytesWritten > 0,
              bytesWritten,
              status,
              totalSize: cr?.total ?? null,
              rangeEnd: cr?.end ?? null,
              effectiveUrl: targetUrl,
              hitBudgetLimit: truncatedToBudget,
            });
          });
        }
      );

      if (opts.signal) {
        onAbort = () => {
          req.destroy();
          finish({
            ok: false,
            bytesWritten: 0,
            status: 499,
            totalSize: null,
            rangeEnd: null,
            effectiveUrl: targetUrl,
            hitBudgetLimit: false,
          });
        };
        opts.signal.addEventListener('abort', onAbort, { once: true });
      }

      wallTimer = setTimeout(() => {
        req.destroy();
        finish({
          ok: false,
          bytesWritten: 0,
          status: 408,
          totalSize: null,
          rangeEnd: null,
          effectiveUrl: targetUrl,
          hitBudgetLimit: false,
        });
      }, chunkTimeoutMs);

      req.on('timeout', () => {
        req.destroy();
        finish({
          ok: false,
          bytesWritten: 0,
          status: 408,
          totalSize: null,
          rangeEnd: null,
          effectiveUrl: targetUrl,
          hitBudgetLimit: false,
        });
      });

      req.on('error', () => {
        finish({
          ok: false,
          bytesWritten: 0,
          status: 0,
          totalSize: null,
          rangeEnd: null,
          effectiveUrl: targetUrl,
          hitBudgetLimit: false,
        });
      });

      req.end();
    });
  };

  let totalBytes = 0;
  let currentUrl = url;
  let lastStatus = 200;
  const useChunkedRanges =
    chunkBytes > 0 && !opts.headers?.Range && !opts.headers?.range;

  while (totalBytes < maxBytes) {
    const elapsed = Date.now() - startedAt;
    const remainingTimeMs = timeoutMs - elapsed;
    if (remainingTimeMs <= 800 || opts.signal?.aborted) {
      if (totalBytes > 0 && stopAtMaxBytes) {
        return { ok: true, bytes: totalBytes, status: lastStatus };
      }
      cleanupFile();
      return { ok: false, bytes: totalBytes, status: opts.signal?.aborted ? 499 : 408 };
    }

    const remainingBudget = maxBytes - totalBytes;
    const thisChunkLen = useChunkedRanges
      ? Math.min(chunkBytes, remainingBudget)
      : remainingBudget;
    const rangeEndTarget = totalBytes + thisChunkLen - 1;
    const rangeHeader = useChunkedRanges
      ? `bytes=${totalBytes}-${rangeEndTarget}`
      : undefined;

    const perChunkTimeout = useChunkedRanges
      ? Math.min(remainingTimeMs, Math.max(4500, Math.round(timeoutMs * 0.6)))
      : remainingTimeMs;

    const chunkRes = await fetchSingleChunk(
      currentUrl,
      rangeHeader,
      totalBytes > 0,
      remainingBudget,
      perChunkTimeout
    );

    lastStatus = chunkRes.status;
    currentUrl = chunkRes.effectiveUrl;

    if (!chunkRes.ok) {
      cleanupFile();
      return { ok: false, bytes: 0, status: chunkRes.status };
    }

    totalBytes += chunkRes.bytesWritten;

    // If server returned 200 OK (full non-ranged response) or we disabled chunked ranges, we're done
    if (!useChunkedRanges || chunkRes.status === 200 || chunkRes.hitBudgetLimit) {
      break;
    }

    // If Content-Range tells us the total stream length and we've reached the end, stop
    if (chunkRes.totalSize !== null && totalBytes >= chunkRes.totalSize) {
      break;
    }

    // If the server returned fewer bytes than requested in this chunk, we reached EOF
    if (chunkRes.bytesWritten < thisChunkLen) {
      break;
    }
  }

  if (totalBytes <= 0) {
    cleanupFile();
    return { ok: false, bytes: 0, status: lastStatus };
  }

  return { ok: true, bytes: totalBytes, status: lastStatus };
}

export interface Ipv4StreamProxyHandle {
  proxyUrl: string;
  close: () => Promise<void>;
}

/**
 * Starts an ephemeral 127.0.0.1 HTTP relay that forwards FFmpeg's Range requests upstream
 * strictly over IPv4 (`family: 4`) and automatically breaks open-ended or large Range
 * requests into sequential 1.5 MB bounded chunks so `googlevideo.com` never throttles
 * 1–3 minute audio streams after 256 KB.
 */
export async function createIpv4StreamProxy(
  targetUrl: string,
  opts?: {
    headers?: Record<string, string>;
    timeoutMs?: number;
    maxRedirects?: number;
    chunkBytes?: number;
  }
): Promise<Ipv4StreamProxyHandle> {
  const timeoutMs = opts?.timeoutMs ?? 15000;
  const maxRedirects = opts?.maxRedirects ?? 5;
  const chunkBytes = opts?.chunkBytes ?? 1536 * 1024;
  const activeUpstreams = new Set<http.ClientRequest>();

  const streamChunkedUpstream = (
    initialRemoteUrl: string,
    method: 'GET' | 'HEAD',
    clientRangeHeader: string | undefined,
    clientRes: http.ServerResponse
  ) => {
    const parsedClientRange = parseByteRangeRequest(clientRangeHeader);
    const requestedStart = parsedClientRange ? parsedClientRange.start : 0;
    let requestedEnd = parsedClientRange ? parsedClientRange.end : null;
    const useChunking = method === 'GET' && chunkBytes > 0;

    let currentOffset = requestedStart;
    let currentUrl = initialRemoteUrl;
    let isFirstChunk = true;
    const maxChunkRetries = 2;

    const fetchNextChunk = (redirectCount = 0, retryAttempt = 0) => {
      if (clientRes.destroyed || clientRes.writableEnded) return;

      const parsedUrl = new URL(currentUrl);
      const transport = parsedUrl.protocol === 'http:' ? http : https;
      const reqHeaders: Record<string, string> = {
        ...(opts?.headers ?? {}),
        Connection: 'close',
      };

      let chunkEndTarget: number | null = null;
      if (useChunking) {
        chunkEndTarget =
          requestedEnd !== null
            ? Math.min(requestedEnd, currentOffset + chunkBytes - 1)
            : currentOffset + chunkBytes - 1;
        reqHeaders.Range = `bytes=${currentOffset}-${chunkEndTarget}`;
      } else if (clientRangeHeader) {
        reqHeaders.Range = clientRangeHeader;
      }

      let chunkBytesEmitted = 0;
      const scheduleChunkRetry = (): boolean => {
        if (retryAttempt >= maxChunkRetries || clientRes.destroyed || clientRes.writableEnded) {
          return false;
        }
        // Only retry if we haven't already pushed partial bytes of this chunk (or advance offset cleanly!)
        if (chunkBytesEmitted > 0 && useChunking) {
          currentOffset += chunkBytesEmitted;
        } else if (chunkBytesEmitted > 0 && !useChunking) {
          return false;
        }
        const delayMs = retryAttempt === 0 ? 350 : 900;
        setTimeout(() => {
          if (!clientRes.destroyed && !clientRes.writableEnded) {
            fetchNextChunk(0, retryAttempt + 1);
          }
        }, delayMs);
        return true;
      };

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
            currentUrl = new URL(location, parsedUrl).toString();
            fetchNextChunk(redirectCount + 1, retryAttempt);
            return;
          }

          // Automatically retry transient CDN 502/503/429/500 blips before failing the FFmpeg stream!
          if ((status === 502 || status === 503 || status === 429 || status === 500) && retryAttempt < maxChunkRetries) {
            upRes.resume();
            activeUpstreams.delete(upstreamReq);
            if (scheduleChunkRetry()) return;
          }

          const cr = parseContentRangeHeader(upRes.headers['content-range']);
          const isChunked206 = useChunking && status === 206 && cr !== null;

          if (isFirstChunk) {
            isFirstChunk = false;
            const relayHeaders: Record<string, string | string[]> = {};
            for (const h of ['content-type', 'accept-ranges', 'cache-control']) {
              const val = upRes.headers[h];
              if (val !== undefined) relayHeaders[h] = val;
            }

            if (isChunked206 && cr && cr.total !== null) {
              const total = cr.total;
              const finalEnd =
                requestedEnd !== null ? Math.min(requestedEnd, total - 1) : total - 1;
              requestedEnd = finalEnd;
              const totalSliceLen = Math.max(0, finalEnd - requestedStart + 1);
              if (clientRangeHeader) {
                relayHeaders['content-range'] = `bytes ${requestedStart}-${finalEnd}/${total}`;
                relayHeaders['content-length'] = String(totalSliceLen);
                if (!clientRes.headersSent) {
                  clientRes.writeHead(206, relayHeaders);
                }
              } else {
                relayHeaders['content-length'] = String(totalSliceLen);
                if (!clientRes.headersSent) {
                  clientRes.writeHead(200, relayHeaders);
                }
              }
            } else {
              for (const h of ['content-length', 'content-range']) {
                const val = upRes.headers[h];
                if (val !== undefined) relayHeaders[h] = val;
              }
              if (!clientRes.headersSent) {
                clientRes.writeHead(status, relayHeaders);
              }
            }
          }

          if (method === 'HEAD') {
            upRes.resume();
            clientRes.end();
            return;
          }

          // If upstream did not return a chunked 206 Content-Range response, pipe directly and finish
          if (!isChunked206 || !cr) {
            upRes.on('error', () => {
              if (!clientRes.destroyed) clientRes.destroy();
            });
            upRes.pipe(clientRes);
            return;
          }

          let chunkBytesReceived = 0;
          const expectedChunkBytes = cr.end - cr.start + 1;

          upRes.on('data', (chunk: Buffer) => {
            if (clientRes.destroyed) return;
            chunkBytesReceived += chunk.length;
            chunkBytesEmitted += chunk.length;
            const canContinue = clientRes.write(chunk);
            if (!canContinue) {
              upRes.pause();
              clientRes.once('drain', () => {
                if (!upRes.destroyed) upRes.resume();
              });
            }
          });

          upRes.on('end', () => {
            activeUpstreams.delete(upstreamReq);
            if (clientRes.destroyed || clientRes.writableEnded) return;
            currentOffset = cr.start + chunkBytesReceived;
            const reachedTargetEnd =
              (requestedEnd !== null && currentOffset > requestedEnd) ||
              (cr.total !== null && currentOffset >= cr.total) ||
              chunkBytesReceived < expectedChunkBytes;
            if (reachedTargetEnd) {
              clientRes.end();
              return;
            }
            fetchNextChunk(0, 0);
          });

          upRes.on('error', () => {
            activeUpstreams.delete(upstreamReq);
            if (scheduleChunkRetry()) return;
            if (!clientRes.destroyed) clientRes.destroy();
          });
        }
      );

      activeUpstreams.add(upstreamReq);
      clientRes.once('close', () => {
        activeUpstreams.delete(upstreamReq);
        upstreamReq.destroy();
      });
      upstreamReq.on('close', () => {
        activeUpstreams.delete(upstreamReq);
      });
      upstreamReq.on('timeout', () => {
        upstreamReq.destroy(new Error('Upstream IPv4 stream request timed out'));
      });
      upstreamReq.on('error', () => {
        activeUpstreams.delete(upstreamReq);
        if (scheduleChunkRetry()) return;
        if (!clientRes.headersSent) {
          clientRes.writeHead(502);
          clientRes.end();
        } else if (!clientRes.destroyed) {
          clientRes.destroy();
        }
      });
      upstreamReq.end();
    };

    fetchNextChunk(0, 0);
  };

  const server = http.createServer((req, res) => {
    const method = req.method === 'HEAD' ? 'HEAD' : 'GET';
    const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;
    streamChunkedUpstream(targetUrl, method, rangeHeader, res);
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

