export const DEFAULT_UPLOAD_CHUNK_BYTES = 512 * 1024; // 512 KB — proxy-safe, fast feedback, low mobile RAM
export const DEFAULT_UPLOAD_CONCURRENCY = 2; // 2 parallel streams balance speed vs weak-VPS / mobile uplink stability
export const DEFAULT_CHUNK_STALL_TIMEOUT_MS = 22_000;

export interface ParallelChunkUploadOptions {
  blob: Blob;
  uploadId: string;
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
 * never freeze silently, supports immediate AbortSignal cancellation, and retries transient errors.
 */
export async function uploadBlobInParallelChunks(
  opts: ParallelChunkUploadOptions
): Promise<{ totalChunks: number; totalBytes: number }> {
  const {
    blob,
    uploadId,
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
  const workerCount = Math.max(1, Math.min(3, Math.min(totalChunks, Math.floor(concurrency))));
  const useXhr = !fetchImpl && typeof XMLHttpRequest !== 'undefined';
  const activeFetch = fetchImpl ?? fetch;

  let nextChunkIndex = 0;
  let completedChunks = 0;
  let firstError: Error | null = null;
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
    const url = `/api/upload/chunk?uploadId=${encodeURIComponent(
      uploadId
    )}&index=${index}&offset=${start}`;

    let lastErr: Error | null = null;
    for (let attempt = 0; attempt < maxRetries; attempt += 1) {
      if (signal?.aborted) throw createAbortError();
      if (firstError) return;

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
          lastErr = new Error(result.errorMessage || `Error uploading video chunk (${result.status}).`);
          if (!retriable) {
            throw lastErr;
          }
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

  const workers = Array.from({ length: workerCount }, async () => {
    while (!firstError && !signal?.aborted) {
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
