export const DEFAULT_UPLOAD_CHUNK_BYTES = 768 * 1024; // 768 KB — safely below default 1 MB Nginx client_max_body_size
export const DEFAULT_UPLOAD_CONCURRENCY = 3; // 3 parallel chunk uploads cut network RTT overhead by ~3x

export interface ParallelChunkUploadOptions {
  blob: Blob;
  uploadId: string;
  chunkSizeBytes?: number;
  concurrency?: number;
  maxRetries?: number;
  onProgress?: (completedChunks: number, totalChunks: number) => void;
  fetchImpl?: typeof fetch;
}

/**
 * Splits a video Blob into proxy-safe chunks and uploads them in parallel
 * using idempotent byte-offset writes (`/api/upload/chunk?uploadId=...&index=...&offset=...`).
 * Retries transient 502/503/504/network errors with short exponential backoff.
 */
export async function uploadBlobInParallelChunks(
  opts: ParallelChunkUploadOptions
): Promise<{ totalChunks: number; totalBytes: number }> {
  const {
    blob,
    uploadId,
    chunkSizeBytes = DEFAULT_UPLOAD_CHUNK_BYTES,
    concurrency = DEFAULT_UPLOAD_CONCURRENCY,
    maxRetries = 3,
    onProgress,
    fetchImpl = fetch,
  } = opts;

  const safeChunkSize = Math.max(64 * 1024, Math.min(900 * 1024, Math.floor(chunkSizeBytes)));
  const totalChunks = Math.max(1, Math.ceil(blob.size / safeChunkSize));
  const workerCount = Math.max(1, Math.min(4, Math.min(totalChunks, Math.floor(concurrency))));

  let nextChunkIndex = 0;
  let completedChunks = 0;
  let firstError: Error | null = null;

  const uploadSingleChunk = async (index: number): Promise<void> => {
    const start = index * safeChunkSize;
    const end = Math.min(blob.size, start + safeChunkSize);
    const slice = blob.slice(start, end);
    const chunkBuf = await slice.arrayBuffer();

    let lastErr: Error | null = null;
    for (let attempt = 0; attempt < maxRetries; attempt += 1) {
      if (firstError) return;
      try {
        const res = await fetchImpl(
          `/api/upload/chunk?uploadId=${encodeURIComponent(
            uploadId
          )}&index=${index}&offset=${start}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: chunkBuf,
          }
        );

        if (res.ok) {
          completedChunks += 1;
          onProgress?.(completedChunks, totalChunks);
          return;
        }

        let errMsg = `Error uploading video chunk (${res.status}).`;
        try {
          const parsed = (await res.json()) as { error?: string };
          if (parsed?.error) errMsg = parsed.error;
        } catch {
          // Ignore non-JSON error body
        }

        const retriable = res.status === 502 || res.status === 503 || res.status === 504;
        lastErr = new Error(errMsg);
        if (!retriable) {
          throw lastErr;
        }
      } catch (err) {
        lastErr =
          err instanceof Error ? err : new Error('Network interrupted while uploading chunk.');
        if (attempt === maxRetries - 1) {
          throw lastErr;
        }
      }

      await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
    }

    throw lastErr ?? new Error('Error uploading video chunk.');
  };

  const workers = Array.from({ length: workerCount }, async () => {
    while (!firstError) {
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

  if (firstError) {
    throw firstError;
  }

  return { totalChunks, totalBytes: blob.size };
}
