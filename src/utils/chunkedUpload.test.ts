import assert from 'node:assert/strict';
import test from 'node:test';
import { isAbortError, uploadBlobInParallelChunks } from './chunkedUpload';

test('uploadBlobInParallelChunks uploads all chunks concurrently at exact byte offsets and reports accurate byte progress', async () => {
  const payload = new Uint8Array(260 * 1024);
  for (let i = 0; i < payload.length; i += 1) {
    payload[i] = (i * 31 + 7) & 0xff;
  }
  const blob = new Blob([payload], { type: 'video/mp4' });
  const received = new Uint8Array(payload.length);

  let inFlight = 0;
  let maxInFlight = 0;
  let retriedOnce = false;

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost:3000');
    const offset = Number(url.searchParams.get('offset') ?? '0');
    const index = Number(url.searchParams.get('index') ?? '0');

    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, 15));
    inFlight -= 1;

    if (index === 1 && !retriedOnce) {
      retriedOnce = true;
      return new Response(JSON.stringify({ error: 'Temporary gateway busy' }), { status: 503 });
    }

    const bytes = new Uint8Array(init?.body as ArrayBuffer);
    received.set(bytes, offset);
    return new Response(JSON.stringify({ ok: true, bytes: bytes.length }), { status: 200 });
  }) as unknown as typeof fetch;

  const progressEvents: Array<{ done: number; total: number; bytes: number; totalBytes: number }> = [];
  const res = await uploadBlobInParallelChunks({
    blob,
    uploadId: 'up-test-1',
    chunkSizeBytes: 64 * 1024,
    concurrency: 3,
    onProgress: (done, total, bytes, totalBytes) =>
      progressEvents.push({ done, total, bytes, totalBytes }),
    fetchImpl: mockFetch,
  });

  assert.equal(res.totalBytes, payload.length);
  assert.equal(res.totalChunks, 5);
  assert.ok(maxInFlight >= 2, `expected parallel requests, got maxInFlight=${maxInFlight}`);
  assert.equal(progressEvents.length, 5);
  const last = progressEvents[progressEvents.length - 1];
  assert.equal(last.done, 5);
  assert.equal(last.total, 5);
  assert.equal(last.bytes, payload.length);
  assert.equal(last.totalBytes, payload.length);
  assert.deepEqual(received, payload);
});

test('uploadBlobInParallelChunks recovers from a stalled chunk via stallTimeoutMs and aborts immediately on AbortSignal', async () => {
  const payload = new Uint8Array(130 * 1024);
  const blob = new Blob([payload], { type: 'video/mp4' });

  // 1. Stall recovery test: chunk 0 hangs on first attempt, succeeds on second
  let chunk0Attempts = 0;
  const stallingFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost:3000');
    const index = Number(url.searchParams.get('index') ?? '0');
    if (index === 0 && chunk0Attempts === 0) {
      chunk0Attempts += 1;
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as unknown as typeof fetch;

  const recovered = await uploadBlobInParallelChunks({
    blob,
    uploadId: 'up-stall-1',
    chunkSizeBytes: 64 * 1024,
    concurrency: 2,
    stallTimeoutMs: 60,
    fetchImpl: stallingFetch,
  });
  assert.equal(recovered.totalChunks, 3);
  assert.equal(chunk0Attempts, 1);

  // 2. Immediate AbortSignal cancellation test
  const ac = new AbortController();
  const slowFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    return await new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  }) as unknown as typeof fetch;

  setTimeout(() => ac.abort(), 30);
  await assert.rejects(
    () =>
      uploadBlobInParallelChunks({
        blob,
        uploadId: 'up-abort-1',
        chunkSizeBytes: 64 * 1024,
        concurrency: 2,
        stallTimeoutMs: 5000,
        signal: ac.signal,
        fetchImpl: slowFetch,
      }),
    (err) => isAbortError(err)
  );
});
