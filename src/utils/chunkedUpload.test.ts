import assert from 'node:assert/strict';
import test from 'node:test';
import {
  fetchWithTimeout,
  generateClientUploadId,
  initializeUploadSession,
  isAbortError,
  isValidClientUploadId,
  postJsonWithRetry,
  uploadBlobInParallelChunks,
} from './chunkedUpload';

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
  let sawFilenameParam = false;
  let sawRetryParam = false;

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost:3000');
    const offset = Number(url.searchParams.get('offset') ?? '0');
    const index = Number(url.searchParams.get('index') ?? '0');
    if (url.searchParams.get('filename') === 'clip.mov') sawFilenameParam = true;
    if (url.searchParams.has('_r')) sawRetryParam = true;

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
    filename: 'clip.mov',
    chunkSizeBytes: 64 * 1024,
    concurrency: 3,
    onProgress: (done, total, bytes, totalBytes) =>
      progressEvents.push({ done, total, bytes, totalBytes }),
    fetchImpl: mockFetch,
  });

  assert.equal(res.totalBytes, payload.length);
  assert.equal(res.totalChunks, 5);
  assert.ok(maxInFlight >= 2, `expected parallel requests, got maxInFlight=${maxInFlight}`);
  assert.equal(sawFilenameParam, true);
  assert.equal(sawRetryParam, true);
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

test('initializeUploadSession uses fast GET first, falls back to POST, and never stalls at 4% when init hangs', async () => {
  // 1. Strict client upload ID validation
  const generated = generateClientUploadId();
  assert.equal(isValidClientUploadId(generated), true);
  assert.equal(isValidClientUploadId('../etc/passwd'), false);
  assert.equal(isValidClientUploadId('up-123-bad!'), false);

  // 2. Fast GET succeeds immediately
  const methodsSeen: string[] = [];
  const okGetFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    methodsSeen.push(init?.method || 'GET');
    const u = new URL(String(input), 'http://localhost:3000');
    assert.equal(u.searchParams.get('filename'), 'iphone.mov');
    return new Response(JSON.stringify({ uploadId: 'up-1700000000000-abc12345' }), { status: 200 });
  }) as unknown as typeof fetch;

  const res1 = await initializeUploadSession({ filename: 'iphone.mov', fetchImpl: okGetFetch });
  assert.equal(res1.uploadId, 'up-1700000000000-abc12345');
  assert.equal(res1.autoInitOnChunk, false);
  assert.deepEqual(methodsSeen, ['GET']);

  // 3. GET times out -> POST succeeds cleanly
  let callCount = 0;
  const getHangsPostOk = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    callCount += 1;
    if (callCount === 1) {
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    }
    return new Response(JSON.stringify({ uploadId: 'up-1700000000000-post9876' }), { status: 200 });
  }) as unknown as typeof fetch;

  const res2 = await initializeUploadSession({
    filename: 'reel.mp4',
    attemptTimeoutMs: 40,
    fetchImpl: getHangsPostOk,
  });
  assert.equal(res2.uploadId, 'up-1700000000000-post9876');
  assert.equal(res2.autoInitOnChunk, false);

  // 4. Both GET and POST hang -> falls back to validated client uploadId instead of throwing at 4%
  const bothHang = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    return await new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  }) as unknown as typeof fetch;

  const res3 = await initializeUploadSession({
    filename: 'mobile.mp4',
    attemptTimeoutMs: 35,
    fetchImpl: bothHang,
  });
  assert.equal(res3.autoInitOnChunk, true);
  assert.equal(isValidClientUploadId(res3.uploadId), true);
});

test('fetchWithTimeout and postJsonWithRetry handle transient timeouts/503s and respect outer AbortSignal', async () => {
  // 1. Timeout error on stall
  const hangingFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    return await new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });
  }) as unknown as typeof fetch;

  await assert.rejects(
    () => fetchWithTimeout('/api/test', { timeoutMs: 30, fetchImpl: hangingFetch }),
    /timed out/i
  );

  // 2. postJsonWithRetry recovers from timeout + 503 and resolves JSON payload
  let attempts = 0;
  const flakyFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    attempts += 1;
    if (attempts === 1) {
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    }
    if (attempts === 2) {
      return new Response(JSON.stringify({ error: 'Proxy busy' }), { status: 503 });
    }
    return new Response(JSON.stringify({ jobId: 'ujob-retry-ok' }), { status: 202 });
  }) as unknown as typeof fetch;

  const retried = await postJsonWithRetry<{ jobId?: string }>('/api/upload/complete?async=1', {
    body: { uploadId: 'up-1', async: true },
    attemptTimeoutMs: 40,
    maxRetries: 3,
    fetchImpl: flakyFetch,
  });
  assert.equal(attempts, 3);
  assert.equal(retried.status, 202);
  assert.equal(retried.data.jobId, 'ujob-retry-ok');

  // 3. Hard 409/400 returns immediately without extra retries
  let hardCalls = 0;
  const conflictFetch = (async () => {
    hardCalls += 1;
    return new Response(JSON.stringify({ error: 'Upload was canceled.' }), { status: 409 });
  }) as unknown as typeof fetch;
  const hardRes = await postJsonWithRetry<{ error?: string }>('/api/upload/complete?async=1', {
    body: { uploadId: 'up-canceled' },
    maxRetries: 3,
    fetchImpl: conflictFetch,
  });
  assert.equal(hardCalls, 1);
  assert.equal(hardRes.status, 409);
  assert.equal(hardRes.ok, false);

  // 4. Outer signal abort throws AbortError immediately
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 25);
  await assert.rejects(
    () =>
      postJsonWithRetry('/api/upload/complete?async=1', {
        body: { uploadId: 'up-abort' },
        attemptTimeoutMs: 5000,
        signal: ac.signal,
        fetchImpl: hangingFetch,
      }),
    (err) => isAbortError(err)
  );
});
