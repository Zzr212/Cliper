export const DEFAULT_UPLOAD_CHUNK_BYTES = 512 * 1024; // 512 KB — proxy-safe, fast feedback, low mobile RAM
export const DEFAULT_UPLOAD_CONCURRENCY = 2; // 2 parallel streams balance speed vs weak-VPS / mobile uplink stability
export const DEFAULT_CHUNK_STALL_TIMEOUT_MS = 22_000;
export const CLIENT_UPLOAD_ID_REGEX = /^up-\d{10,16}-[a-z0-9]{6,12}$/;

export interface ParallelChunkUploadOptions {
  blob: Blob;
  uploadId: string;
  filename?: string;
  chunkSizeBytes?: number;
  concurrency?: number;
  maxRetries?: number;
  stallTimeoutMs?: number;
  signal?: AbortSignal;
  /**
   * Called as bytes upload (live via XHR upload progress in browsers) and as chunks finish.
   * `(completedChunks, totalChunks, uploadedBytes, totalBytes)`
   */
  onProgress?: (
    completedChunks: number,
    totalChunks: number,
    uploadedBytes: number,
    totalBytes: number
  ) => void;
  fetchImpl?: typeof fetch;
}

export interface InitUploadSessionOptions {
  filename?: string;
  signal?: AbortSignal;
  attemptTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  onStatus?: (message: string) => void;
}

export interface InitUploadSessionResult {
  uploadId: string;
  autoInitOnChunk: boolean;
}

export function createAbortError(message = 'Upload canceled.'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

export function isAbortError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof Error && err.name === 'AbortError') return true;
  if (
    typeof DOMException !== 'undefined' &&
    err instanceof DOMException &&
    err.name === 'AbortError'
  ) {
    return true;
  }
  return false;
}

export function isValidClientUploadId(id: unknown): id is string {
  return typeof id === 'string' && CLIENT_UPLOAD_ID_REGEX.test(id);
}

/**
 * Generates a collision-resistant upload session ID matching the server's strict allowlist.
 * Used as a zero-stall fallback if `/api/upload/init` hits a mobile/proxy keep-alive glitch
 * so chunk 0 can seamlessly auto-initialize the session without ever hanging at 4%.
 */
export function generateClientUploadId(): string {
  let suffix = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i += 1) {
      suffix += (bytes[i] % 36).toString(36);
    }
  } else {
    suffix = Math.random().toString(36).slice(2, 10).padEnd(8, '0').slice(0, 8);
  }
  return `up-${Date.now()}-${suffix}`;
}

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(createAbortError());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function initUploadViaXhr(params: {
  url: string;
  filename: string;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<{ ok: boolean; status: number; uploadId?: string; error?: string }> {
  const { url, filename, timeoutMs, signal } = params;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }

    const xhr = new XMLHttpRequest();
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      try {
        xhr.abort();
      } catch {
        // Ignore abort race
      }
      reject(createAbortError('Init request timed out.'));
    }, timeoutMs);

    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        xhr.abort();
      } catch {
        // Ignore abort race
      }
      reject(createAbortError());
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    xhr.open('POST', url, true);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      let parsed: { uploadId?: string; error?: string } = {};
      try {
        parsed = JSON.parse(xhr.responseText || '{}') as { uploadId?: string; error?: string };
      } catch {
        // Ignore non-JSON body
      }
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300 && Boolean(parsed.uploadId),
        status: xhr.status,
        uploadId: parsed.uploadId,
        error: parsed.error,
      });
    };
    xhr.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Network error while starting upload.'));
    };
    xhr.onabort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(createAbortError());
    };
    xhr.send(JSON.stringify({ filename }));
  });
}

/**
 * Resiliently initializes an upload session across mobile browsers (especially iOS WKWebView
 * resuming from the native Photo Library picker, where a pooled HTTP/2 POST socket can stall).
 *
 * Strategy:
 * 1. Fast bodyless `GET /api/upload/init?filename=...&_t=...` with `cache: 'no-store'` (avoids POST body stall).
 * 2. Fallback to a separate `XMLHttpRequest` `POST /api/upload/init?_t=...` (fresh transport path).
 * 3. Zero-blocking fallback: if both init probes stall due to transient mobile/proxy jitter,
 *    generates a validated client upload ID so chunk 0 auto-initializes the session immediately
 *    instead of failing at 4%.
 */
export async function initializeUploadSession(
  opts: InitUploadSessionOptions = {}
): Promise<InitUploadSessionResult> {
  const {
    filename = 'video.mp4',
    signal,
    attemptTimeoutMs = 6000,
    fetchImpl,
    onStatus,
  } = opts;

  if (signal?.aborted) {
    throw createAbortError();
  }

  const safeFilename = filename.trim() || 'video.mp4';
  const activeFetch = fetchImpl ?? fetch;
  const useBrowserXhr = !fetchImpl && typeof XMLHttpRequest !== 'undefined';

  // Attempt 1: Fast bodyless GET init (immune to iOS WKWebView half-closed POST socket hangs)
  {
    const attemptCtrl = new AbortController();
    const onOuterAbort = () => attemptCtrl.abort();
    signal?.addEventListener('abort', onOuterAbort, { once: true });
    const timer = setTimeout(() => attemptCtrl.abort(), attemptTimeoutMs);
    try {
      const url = `/api/upload/init?filename=${encodeURIComponent(
        safeFilename
      )}&_t=${Date.now()}`;
      const res = await activeFetch(url, {
        method: 'GET',
        cache: 'no-store',
        signal: attemptCtrl.signal,
      });
      const data = (await res.json().catch(() => ({}))) as {
        uploadId?: string;
        error?: string;
      };
      if (res.ok && data.uploadId) {
        return { uploadId: data.uploadId, autoInitOnChunk: false };
      }
      // Hard 4xx error (e.g., 401/403/400) should surface immediately except 404/405/408/429
      if (
        res.status >= 400 &&
        res.status < 500 &&
        res.status !== 404 &&
        res.status !== 405 &&
        res.status !== 408 &&
        res.status !== 429
      ) {
        throw new Error(data.error || `Could not start upload (${res.status}).`);
      }
    } catch (err) {
      if (signal?.aborted) throw createAbortError();
      // Non-retriable client error rethrown above
      if (err instanceof Error && !isAbortError(err) && err.message.startsWith('Could not start upload (')) {
        throw err;
      }
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onOuterAbort);
    }
  }

  if (signal?.aborted) throw createAbortError();
  onStatus?.('Reconnecting to upload server...');

  // Attempt 2: Alternate transport (XHR POST in browser, or POST fetch in test/Node env)
  try {
    const postUrl = `/api/upload/init?_t=${Date.now()}`;
    if (useBrowserXhr) {
      const xhrRes = await initUploadViaXhr({
        url: postUrl,
        filename: safeFilename,
        timeoutMs: attemptTimeoutMs + 1000,
        signal,
      });
      if (xhrRes.ok && xhrRes.uploadId) {
        return { uploadId: xhrRes.uploadId, autoInitOnChunk: false };
      }
      if (
        xhrRes.status >= 400 &&
        xhrRes.status < 500 &&
        xhrRes.status !== 408 &&
        xhrRes.status !== 429
      ) {
        throw new Error(xhrRes.error || `Could not start upload (${xhrRes.status}).`);
      }
    } else {
      const attemptCtrl = new AbortController();
      const onOuterAbort = () => attemptCtrl.abort();
      signal?.addEventListener('abort', onOuterAbort, { once: true });
      const timer = setTimeout(() => attemptCtrl.abort(), attemptTimeoutMs + 1000);
      try {
        const res = await activeFetch(postUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({ filename: safeFilename }),
          signal: attemptCtrl.signal,
        });
        const data = (await res.json().catch(() => ({}))) as {
          uploadId?: string;
          error?: string;
        };
        if (res.ok && data.uploadId) {
          return { uploadId: data.uploadId, autoInitOnChunk: false };
        }
        if (
          res.status >= 400 &&
          res.status < 500 &&
          res.status !== 408 &&
          res.status !== 429
        ) {
          throw new Error(data.error || `Could not start upload (${res.status}).`);
        }
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onOuterAbort);
      }
    }
  } catch (err) {
    if (signal?.aborted) throw createAbortError();
    if (err instanceof Error && !isAbortError(err) && err.message.startsWith('Could not start upload (')) {
      throw err;
    }
  }

  if (signal?.aborted) throw createAbortError();

  // Attempt 3: Zero-blocking fallback — proceed directly to chunk 0 where the server auto-initializes
  // the validated upload session on receipt of the first chunk.
  return {
    uploadId: generateClientUploadId(),
    autoInitOnChunk: true,
  };
}

function uploadChunkViaXhr(params: {
  url: string;
  slice: Blob;
  stallTimeoutMs: number;
  signal?: AbortSignal;
  onBytesSent: (loadedBytes: number) => void;
}): Promise<{ ok: boolean; status: number; errorMessage?: string }> {
  const { url, slice, stallTimeoutMs, signal, onBytesSent } = params;

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }

    const xhr = new XMLHttpRequest();
    let settled = false;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
      signal?.removeEventListener('abort', handleAbort);
    };

    const armStallWatchdog = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          xhr.abort();
        } catch {
          // Ignore abort race
        }
        reject(new Error('Upload chunk stalled — retrying...'));
      }, stallTimeoutMs);
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        xhr.abort();
      } catch {
        // Ignore abort race
      }
      reject(createAbortError());
    };

    signal?.addEventListener('abort', handleAbort, { once: true });

    xhr.open('POST', url, true);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');

    xhr.upload.onprogress = (ev) => {
      if (settled) return;
      armStallWatchdog();
      if (ev.lengthComputable && ev.total > 0) {
        const clamped = Math.min(slice.size, Math.max(0, ev.loaded));
        onBytesSent(clamped);
      }
    };

    xhr.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        onBytesSent(slice.size);
        resolve({ ok: true, status: xhr.status });
        return;
      }
      let errorMessage = `Error uploading video chunk (${xhr.status}).`;
      try {
        const parsed = JSON.parse(xhr.responseText || '{}') as { error?: string };
        if (parsed?.error) errorMessage = parsed.error;
      } catch {
        // Ignore non-JSON body
      }
      resolve({ ok: false, status: xhr.status, errorMessage });
    };

    xhr.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Network interrupted while uploading chunk.'));
    };

    xhr.onabort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(createAbortError());
    };

    armStallWatchdog();
    // Send Blob slice directly without copying to an ArrayBuffer (prevents iOS Safari RAM spikes)
    xhr.send(slice);
  });
}

/**
 * Splits a video Blob into proxy-safe chunks and uploads them in parallel
 * using idempotent byte-offset writes (`/api/upload/chunk?uploadId=...&index=...&offset=...`).
 * Uses XMLHttpRequest in browsers for live byte-level progress + stall detection so uploads
 * never freeze silently, supports immediate AbortSignal cancellation, adapts concurrency down
 * to 1 on congested mobile uplinks, and retries transient errors cleanly.
 */
export async function uploadBlobInParallelChunks(
  opts: ParallelChunkUploadOptions
): Promise<{ totalChunks: number; totalBytes: number }> {
  const {
    blob,
    uploadId,
    filename,
    chunkSizeBytes = DEFAULT_UPLOAD_CHUNK_BYTES,
    concurrency = DEFAULT_UPLOAD_CONCURRENCY,
    maxRetries = 4,
    stallTimeoutMs = DEFAULT_CHUNK_STALL_TIMEOUT_MS,
    signal,
    onProgress,
    fetchImpl,
  } = opts;

  if (signal?.aborted) {
    throw createAbortError();
  }
  if (!blob || blob.size <= 0) {
    throw new Error('Selected video file is empty. Please choose a valid video.');
  }

  const safeChunkSize = Math.max(64 * 1024, Math.min(900 * 1024, Math.floor(chunkSizeBytes)));
  const totalChunks = Math.max(1, Math.ceil(blob.size / safeChunkSize));
  const initialWorkerCount = Math.max(
    1,
    Math.min(3, Math.min(totalChunks, Math.floor(concurrency)))
  );
  const useXhr = !fetchImpl && typeof XMLHttpRequest !== 'undefined';
  const activeFetch = fetchImpl ?? fetch;
  const encodedFilename = filename ? `&filename=${encodeURIComponent(filename)}` : '';

  let nextChunkIndex = 0;
  let completedChunks = 0;
  let firstError: Error | null = null;
  let throttledToSingleWorker = false;
  const inFlightBytes = new Map<number, number>();
  let committedBytes = 0;
  let lastProgressEmitAt = 0;

  const emitProgress = (force: boolean) => {
    if (!onProgress) return;
    const now = Date.now();
    if (!force && now - lastProgressEmitAt < 80) return;
    lastProgressEmitAt = now;
    let activeExtra = 0;
    for (const v of inFlightBytes.values()) activeExtra += v;
    const uploadedBytes = Math.min(blob.size, committedBytes + activeExtra);
    onProgress(completedChunks, totalChunks, uploadedBytes, blob.size);
  };

  const uploadSingleChunk = async (index: number): Promise<void> => {
    const start = index * safeChunkSize;
    const end = Math.min(blob.size, start + safeChunkSize);
    const slice = blob.slice(start, end);
    const baseUrl = `/api/upload/chunk?uploadId=${encodeURIComponent(
      uploadId
    )}&index=${index}&offset=${start}${encodedFilename}`;

    let lastErr: Error | null = null;
    for (let attempt = 0; attempt < maxRetries; attempt += 1) {
      if (signal?.aborted) throw createAbortError();
      if (firstError) return;

      const url = attempt > 0 ? `${baseUrl}&_r=${attempt}_${Date.now()}` : baseUrl;
      inFlightBytes.set(index, 0);

      try {
        if (useXhr) {
          const result = await uploadChunkViaXhr({
            url,
            slice,
            stallTimeoutMs,
            signal,
            onBytesSent: (loaded) => {
              inFlightBytes.set(index, loaded);
              emitProgress(false);
            },
          });

          if (result.ok) {
            inFlightBytes.delete(index);
            committedBytes += slice.size;
            completedChunks += 1;
            emitProgress(true);
            return;
          }

          inFlightBytes.delete(index);
          const retriable =
            result.status === 408 ||
            result.status === 429 ||
            result.status === 502 ||
            result.status === 503 ||
            result.status === 504;
          lastErr = new Error(
            result.errorMessage || `Error uploading video chunk (${result.status}).`
          );
          if (!retriable) {
            throw lastErr;
          }
          throttledToSingleWorker = true;
        } else {
          const chunkBuf = await slice.arrayBuffer();
          const attemptController = new AbortController();
          const onOuterAbort = () => attemptController.abort();
          signal?.addEventListener('abort', onOuterAbort, { once: true });
          const timer = setTimeout(() => attemptController.abort(), stallTimeoutMs);

          try {
            const res = await activeFetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/octet-stream' },
              cache: 'no-store',
              body: chunkBuf,
              signal: attemptController.signal,
            });

            if (res.ok) {
              inFlightBytes.delete(index);
              committedBytes += slice.size;
              completedChunks += 1;
              emitProgress(true);
              return;
            }

            let errMsg = `Error uploading video chunk (${res.status}).`;
            try {
              const parsed = (await res.json()) as { error?: string };
              if (parsed?.error) errMsg = parsed.error;
            } catch {
              // Ignore non-JSON error body
            }

            const retriable =
              res.status === 408 ||
              res.status === 429 ||
              res.status === 502 ||
              res.status === 503 ||
              res.status === 504;
            lastErr = new Error(errMsg);
            if (!retriable) {
              throw lastErr;
            }
            throttledToSingleWorker = true;
          } finally {
            clearTimeout(timer);
            signal?.removeEventListener('abort', onOuterAbort);
          }
        }
      } catch (err) {
        inFlightBytes.delete(index);
        if (signal?.aborted) {
          throw createAbortError();
        }
        throttledToSingleWorker = true;
        if (isAbortError(err)) {
          // Per-chunk stall timeout fired (not outer user cancel) -> retry
          lastErr = new Error('Upload chunk timed out — retrying...');
        } else {
          lastErr =
            err instanceof Error ? err : new Error('Network interrupted while uploading chunk.');
        }
        if (attempt === maxRetries - 1) {
          throw lastErr;
        }
      }

      await sleepWithSignal(400 * (attempt + 1), signal);
    }

    throw lastErr ?? new Error('Error uploading video chunk.');
  };

  const workers = Array.from({ length: initialWorkerCount }, async (_unused, workerId) => {
    while (!firstError && !signal?.aborted) {
      // If mobile/VPS uplink experienced stalls or 5xx, retire extra workers so 1 steady stream finishes cleanly
      if (throttledToSingleWorker && workerId > 0) return;
      const idx = nextChunkIndex;
      if (idx >= totalChunks) return;
      nextChunkIndex += 1;
      try {
        await uploadSingleChunk(idx);
      } catch (err) {
        if (!firstError) {
          firstError = err instanceof Error ? err : new Error('Failed to upload video chunk.');
        }
        return;
      }
    }
  });

  await Promise.all(workers);

  if (signal?.aborted) {
    throw createAbortError();
  }
  if (firstError) {
    throw firstError;
  }

  return { totalChunks, totalBytes: blob.size };
}

export interface FetchWithTimeoutOptions extends RequestInit {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Wraps `fetch` with a per-attempt deadline while preserving any outer `AbortSignal`
 * so a stalled 5G/Wi-Fi socket fails cleanly and can be retried instead of spinning forever.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  opts: FetchWithTimeoutOptions = {}
): Promise<Response> {
  const { timeoutMs = 18_000, signal: outerSignal, fetchImpl, ...rest } = opts;
  if (outerSignal?.aborted) {
    throw createAbortError();
  }
  const activeFetch = fetchImpl ?? fetch;
  const attemptCtrl = new AbortController();
  let timedOut = false;

  const onOuterAbort = () => attemptCtrl.abort();
  outerSignal?.addEventListener('abort', onOuterAbort, { once: true });

  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          attemptCtrl.abort();
        }, timeoutMs)
      : null;

  try {
    return await activeFetch(input, {
      ...rest,
      signal: attemptCtrl.signal,
    });
  } catch (err) {
    if (outerSignal?.aborted) {
      throw createAbortError();
    }
    if (timedOut) {
      throw new Error('Request timed out on slow connection.');
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
    outerSignal?.removeEventListener('abort', onOuterAbort);
  }
}

export interface PostJsonRetryOptions {
  body?: unknown;
  headers?: Record<string, string>;
  maxRetries?: number;
  attemptTimeoutMs?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

/**
 * Sends a POST JSON (or empty-body) request with per-attempt timeout and exponential backoff
 * across transient mobile/proxy glitches (timeout, network drop, 408/429/502/503/504).
 */
export async function postJsonWithRetry<T = Record<string, unknown>>(
  url: string,
  opts: PostJsonRetryOptions = {}
): Promise<{ status: number; ok: boolean; data: T }> {
  const {
    body,
    headers = {},
    maxRetries = 3,
    attemptTimeoutMs = 20_000,
    signal,
    fetchImpl,
  } = opts;

  let lastErr: Error | null = null;

  for (let attempt = 0; attempt < Math.max(1, maxRetries); attempt += 1) {
    if (signal?.aborted) {
      throw createAbortError();
    }

    try {
      const requestHeaders: Record<string, string> = { ...headers };
      const encodedBody =
        body === undefined
          ? undefined
          : typeof body === 'string' || body instanceof Uint8Array || body instanceof Blob
          ? body
          : JSON.stringify(body);
      if (encodedBody !== undefined && typeof encodedBody === 'string' && !requestHeaders['Content-Type']) {
        requestHeaders['Content-Type'] = 'application/json';
      }

      const res = await fetchWithTimeout(url, {
        method: 'POST',
        cache: 'no-store',
        headers: requestHeaders,
        ...(encodedBody !== undefined ? { body: encodedBody as BodyInit } : {}),
        timeoutMs: attemptTimeoutMs,
        signal,
        fetchImpl,
      });

      const text = await res.text();
      let parsed = {} as T;
      if (text) {
        try {
          parsed = JSON.parse(text) as T;
        } catch {
          if (!res.ok) {
            const retriableHttp =
              res.status === 408 ||
              res.status === 429 ||
              res.status === 502 ||
              res.status === 503 ||
              res.status === 504;
            if (retriableHttp && attempt < maxRetries - 1) {
              lastErr = new Error(`Server temporarily busy (${res.status}).`);
              await sleepWithSignal(500 * (attempt + 1), signal);
              continue;
            }
            throw new Error(`Server error (${res.status}). Please try again.`);
          }
          throw new Error('Unexpected server response.');
        }
      }

      const retriableHttp =
        res.status === 408 ||
        res.status === 429 ||
        res.status === 502 ||
        res.status === 503 ||
        res.status === 504;
      if (retriableHttp && attempt < maxRetries - 1) {
        const errMsg =
          (parsed as { error?: string } | null)?.error ||
          `Server temporarily busy (${res.status}).`;
        lastErr = new Error(errMsg);
        await sleepWithSignal(500 * (attempt + 1), signal);
        continue;
      }

      return { status: res.status, ok: res.ok, data: parsed };
    } catch (err) {
      if (signal?.aborted || isAbortError(err)) {
        throw createAbortError();
      }
      lastErr = err instanceof Error ? err : new Error('Network error. Please try again.');
      if (attempt < maxRetries - 1) {
        await sleepWithSignal(500 * (attempt + 1), signal);
        continue;
      }
      throw lastErr;
    }
  }

  throw lastErr ?? new Error('Request failed. Please try again.');
}

