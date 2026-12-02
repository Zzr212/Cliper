import assert from 'node:assert/strict';
import test from 'node:test';
import { uploadBlobInParallelChunks } from './chunkedUpload';

test('uploadBlobInParallelChunks uploads all chunks concurrently at exact byte offsets and reassembles identically', async () => {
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

  const progressEvents: number[] = [];
  const res = await uploadBlobInParallelChunks({
    blob,
    uploadId: 'up-test-1',
    chunkSizeBytes: 64 * 1024,
    concurrency: 3,
    onProgress: (done) => progressEvents.push(done),
    fetchImpl: mockFetch,
  });

  assert.equal(res.totalBytes, payload.length);
  assert.equal(res.totalChunks, 5);
  assert.ok(maxInFlight >= 2, `expected parallel requests, got maxInFlight=${maxInFlight}`);
  assert.equal(progressEvents.length, 5);
  assert.equal(progressEvents[progressEvents.length - 1], 5);
  assert.deepEqual(received, payload);
});
