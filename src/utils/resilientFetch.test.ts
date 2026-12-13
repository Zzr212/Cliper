import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import zlib from 'node:zlib';
import {
  createIpv4StreamProxy,
  downloadUrlToFileIpv4,
  formatFetchError,
  ipv4NodeFetch,
  resilientServerFetch,
} from './resilientFetch';

test('resilientServerFetch handles >32KB response headers that trigger UND_ERR_HEADERS_OVERFLOW in default fetch', async () => {
  const server = http.createServer((req, res) => {
    const hugeHeaders: Record<string, string | string[]> = {
      'Content-Type': 'application/json',
      'Set-Cookie': Array.from({ length: 12 }, (_, i) => `yt_eu_${i}=${'a'.repeat(2800)}; Path=/`),
    };
    res.writeHead(200, hugeHeaders);
    res.end(JSON.stringify({ ok: true, method: req.method }));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const url = `http://127.0.0.1:${address.port}/tv`;

  try {
    // Confirm native undici fetch fails with UND_ERR_HEADERS_OVERFLOW on >32KB headers
    await assert.rejects(() => globalThis.fetch(url));

    // Confirm resilientServerFetch succeeds effortlessly with full response body & headers
    const res = await resilientServerFetch(url);
    assert.equal(res.status, 200);
    assert.equal(res.url, url);
    const data = (await res.json()) as { ok: boolean; method: string };
    assert.deepEqual(data, { ok: true, method: 'GET' });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('ipv4NodeFetch handles POST JSON bodies, gzip responses, and 307 redirects', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/redirect') {
      res.writeHead(307, { Location: '/target' });
      res.end();
      return;
    }
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const payload = JSON.stringify({
        path: req.url,
        method: req.method,
        received: Buffer.concat(chunks).toString('utf8'),
      });
      const gz = zlib.gzipSync(payload);
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Content-Encoding': 'gzip',
      });
      res.end(gz);
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const req = new Request(`${baseUrl}/redirect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client: 'TV' }),
    });
    const res = await ipv4NodeFetch(req);
    assert.equal(res.status, 200);
    const data = (await res.json()) as { path: string; method: string; received: string };
    assert.equal(data.path, '/target');
    assert.equal(data.method, 'POST');
    assert.equal(data.received, JSON.stringify({ client: 'TV' }));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('formatFetchError unwraps cause code and message cleanly', () => {
  const err = new TypeError('fetch failed');
  (err as unknown as { cause: { code: string; message: string } }).cause = {
    code: 'UND_ERR_HEADERS_OVERFLOW',
    message: 'Headers Overflow Error',
  };
  assert.equal(
    formatFetchError(err),
    'fetch failed (UND_ERR_HEADERS_OVERFLOW): Headers Overflow Error'
  );
});

test('downloadUrlToFileIpv4 streams redirected binary audio to disk and enforces maxBytes cap', async () => {
  const payload = Buffer.alloc(64 * 1024, 0xab);
  const server = http.createServer((req, res) => {
    if (req.url === '/redir') {
      res.writeHead(302, { Location: '/audio.m4a' });
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'audio/mp4' });
    res.end(payload);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const outPath = path.join(os.tmpdir(), `ipv4-dl-test-${Date.now()}.m4a`);

  try {
    const okRes = await downloadUrlToFileIpv4(`${baseUrl}/redir`, {
      outPath,
      maxBytes: 128 * 1024,
      timeoutMs: 5000,
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.status, 200);
    assert.equal(okRes.bytes, payload.length);
    assert.deepEqual(fs.readFileSync(outPath), payload);

    const cappedRes = await downloadUrlToFileIpv4(`${baseUrl}/audio.m4a`, {
      outPath,
      maxBytes: 1024,
      timeoutMs: 5000,
    });
    assert.equal(cappedRes.ok, false);
  } finally {
    if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('createIpv4StreamProxy forwards HTTP Range seeks, headers, and redirects cleanly', async () => {
  const fullData = Buffer.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  let seenUa = '';
  const server = http.createServer((req, res) => {
    if (req.url === '/redir') {
      res.writeHead(302, { Location: '/media.m4a' });
      res.end();
      return;
    }
    seenUa = String(req.headers['user-agent'] || '');
    const range = String(req.headers.range || '');
    const m = range.match(/^bytes=(\d+)-(\d*)$/);
    if (m) {
      const start = Number(m[1]);
      const end = m[2] ? Math.min(fullData.length - 1, Number(m[2])) : fullData.length - 1;
      const slice = fullData.subarray(start, end + 1);
      res.writeHead(206, {
        'Content-Type': 'audio/mp4',
        'Content-Range': `bytes ${start}-${end}/${fullData.length}`,
        'Content-Length': String(slice.length),
        'Accept-Ranges': 'bytes',
      });
      res.end(slice);
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'audio/mp4',
      'Content-Length': String(fullData.length),
      'Accept-Ranges': 'bytes',
    });
    res.end(fullData);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const proxy = await createIpv4StreamProxy(`http://127.0.0.1:${address.port}/redir`, {
    headers: { 'User-Agent': 'ClipStudioTestUA/1.0' },
  });

  try {
    const r = await fetch(proxy.proxyUrl, { headers: { Range: 'bytes=10-15' } });
    assert.equal(r.status, 206);
    assert.equal(await r.text(), 'ABCDEF');
    assert.equal(seenUa, 'ClipStudioTestUA/1.0');
  } finally {
    await proxy.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('createIpv4StreamProxy breaks open-ended Range requests into bounded chunks to defeat YouTube CDN throttling', async () => {
  const fullData = Buffer.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  const upstreamRanges: string[] = [];

  const server = http.createServer((req, res) => {
    const range = String(req.headers.range || '');
    upstreamRanges.push(range);
    const m = range.match(/^bytes=(\d+)-(\d+)$/);
    assert.ok(m, `Expected bounded Range header from proxy, got: ${range}`);
    const start = Number(m[1]);
    const end = Math.min(fullData.length - 1, Number(m[2]));
    const slice = fullData.subarray(start, end + 1);
    res.writeHead(206, {
      'Content-Type': 'audio/mp4',
      'Content-Range': `bytes ${start}-${end}/${fullData.length}`,
      'Content-Length': String(slice.length),
      'Accept-Ranges': 'bytes',
    });
    res.end(slice);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const proxy = await createIpv4StreamProxy(`http://127.0.0.1:${address.port}/stream.m4a`, {
    chunkBytes: 10,
  });

  try {
    // FFmpeg sends open-ended Range: bytes=6-
    const r = await fetch(proxy.proxyUrl, { headers: { Range: 'bytes=6-' } });
    assert.equal(r.status, 206);
    assert.equal(r.headers.get('content-range'), `bytes 6-35/${fullData.length}`);
    assert.equal(await r.text(), '6789ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    // Proxy must have fetched 3 bounded 10-byte chunks upstream
    assert.deepEqual(upstreamRanges, ['bytes=6-15', 'bytes=16-25', 'bytes=26-35']);
  } finally {
    await proxy.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('downloadUrlToFileIpv4 downloads in bounded Range chunks and supports stopAtMaxBytes prefix cap', async () => {
  const fullData = Buffer.alloc(90 * 1024);
  for (let i = 0; i < fullData.length; i += 1) {
    fullData[i] = i % 251;
  }
  const seenRanges: string[] = [];

  const server = http.createServer((req, res) => {
    const range = String(req.headers.range || '');
    seenRanges.push(range);
    const m = range.match(/^bytes=(\d+)-(\d+)$/);
    if (m) {
      const start = Number(m[1]);
      const end = Math.min(fullData.length - 1, Number(m[2]));
      const slice = fullData.subarray(start, end + 1);
      res.writeHead(206, {
        'Content-Type': 'audio/mp4',
        'Content-Range': `bytes ${start}-${end}/${fullData.length}`,
        'Content-Length': String(slice.length),
      });
      res.end(slice);
      return;
    }
    res.writeHead(200);
    res.end(fullData);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const outPath = path.join(os.tmpdir(), `ipv4-chunked-${Date.now()}.m4a`);

  try {
    const res = await downloadUrlToFileIpv4(`http://127.0.0.1:${address.port}/long-audio.m4a`, {
      outPath,
      chunkBytes: 16 * 1024,
      maxBytes: 40 * 1024,
      stopAtMaxBytes: true,
      timeoutMs: 5000,
    });
    assert.equal(res.ok, true);
    assert.equal(res.bytes, 40 * 1024);
    assert.equal(seenRanges.length, 3); // 16KB + 16KB + 8KB bounded chunks
    assert.deepEqual(fs.readFileSync(outPath), fullData.subarray(0, 40 * 1024));
  } finally {
    if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('createIpv4StreamProxy automatically retries transient 503 mid-stream chunk without dropping client', async () => {
  const fullData = Buffer.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  let failedChunk2Once = false;

  const server = http.createServer((req, res) => {
    const range = String(req.headers.range || '');
    const m = range.match(/^bytes=(\d+)-(\d+)$/);
    assert(m, `Expected bounded Range header, got ${range}`);
    const start = Number(m[1]);
    const end = Math.min(fullData.length - 1, Number(m[2]));
    if (start === 10 && !failedChunk2Once) {
      failedChunk2Once = true;
      res.writeHead(503);
      res.end('Transient CDN busy');
      return;
    }
    const slice = fullData.subarray(start, end + 1);
    res.writeHead(206, {
      'Content-Type': 'video/mp4',
      'Content-Range': `bytes ${start}-${end}/${fullData.length}`,
      'Content-Length': String(slice.length),
      'Accept-Ranges': 'bytes',
    });
    res.end(slice);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const proxy = await createIpv4StreamProxy(`http://127.0.0.1:${address.port}/video.mp4`, {
    chunkBytes: 10,
  });

  try {
    const r = await fetch(proxy.proxyUrl, { headers: { Range: 'bytes=0-' } });
    assert.equal(r.status, 206);
    assert.equal(await r.text(), fullData.toString());
    assert.equal(failedChunk2Once, true);
  } finally {
    await proxy.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});


