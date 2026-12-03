import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { EncryptedUserStore, SlidingWindowRateLimiter } from './userDb';

test('EncryptedUserStore encrypts user records at rest with AES-256-GCM and persists across restarts', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'klipstudio-userdb-'));
  try {
    const store1 = new EncryptedUserStore({ workDir: tmpDir, secretKey: 'unit-test-secret-key-32bytes-ok!' });
    const reg = store1.register({
      name: 'Marko Creator',
      email: 'Marko@ClipperBalkan.com',
      password: 'StrongPassword123',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;
    assert.equal(reg.user.email, 'marko@clipperbalkan.com');
    assert.ok(reg.token.length >= 32);

    // Raw file on disk must be encrypted (no plaintext email, name, or password)
    const rawDisk = fs.readFileSync(store1.databasePath, 'utf8');
    assert.equal(rawDisk.includes('marko@clipperbalkan.com'), false);
    assert.equal(rawDisk.includes('Marko Creator'), false);
    assert.equal(rawDisk.includes('StrongPassword123'), false);
    assert.equal(rawDisk.includes('aes-256-gcm'), true);

    // Duplicate email rejected
    const dup = store1.register({
      name: 'Other',
      email: 'marko@clipperbalkan.com',
      password: 'AnotherPassword1',
    });
    assert.equal(dup.ok, false);
    if (!dup.ok) assert.equal(dup.status, 409);

    // Reload from disk in a fresh store instance
    const store2 = new EncryptedUserStore({ workDir: tmpDir, secretKey: 'unit-test-secret-key-32bytes-ok!' });
    assert.equal(store2.userCount, 1);

    const badLogin = store2.login({
      email: 'marko@clipperbalkan.com',
      password: 'WrongPassword',
    });
    assert.equal(badLogin.ok, false);

    const goodLogin = store2.login({
      email: 'MARKO@clipperbalkan.com',
      password: 'StrongPassword123',
    });
    assert.equal(goodLogin.ok, true);
    if (!goodLogin.ok) return;

    const verified = store2.verifySession(goodLogin.token);
    assert.equal(verified?.id, reg.user.id);
    store2.revokeSession(goodLogin.token);
    assert.equal(store2.verifySession(goodLogin.token), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SlidingWindowRateLimiter enforces max attempts per key', () => {
  const limiter = new SlidingWindowRateLimiter(3, 60_000);
  assert.equal(limiter.check('1.2.3.4'), true);
  assert.equal(limiter.check('1.2.3.4'), true);
  assert.equal(limiter.check('1.2.3.4'), true);
  assert.equal(limiter.check('1.2.3.4'), false);
  assert.equal(limiter.check('5.6.7.8'), true);
});

test('EncryptedUserStore registerAsync and loginAsync hash off the event loop and persist encrypted data', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'klipstudio-userdb-async-'));
  try {
    const store = new EncryptedUserStore({ workDir: tmpDir, secretKey: 'async-unit-test-secret-key-ok!' });
    const reg = await store.registerAsync({
      name: 'Lejla Editor',
      email: 'Lejla@ClipperBalkan.com',
      password: 'AsyncPassword99',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    const dup = await store.registerAsync({
      name: 'Lejla Dup',
      email: 'lejla@clipperbalkan.com',
      password: 'AsyncPassword99',
    });
    assert.equal(dup.ok, false);
    if (!dup.ok) assert.equal(dup.status, 409);

    const storeReloaded = new EncryptedUserStore({
      workDir: tmpDir,
      secretKey: 'async-unit-test-secret-key-ok!',
    });
    const bad = await storeReloaded.loginAsync({
      email: 'lejla@clipperbalkan.com',
      password: 'WrongPassword',
    });
    assert.equal(bad.ok, false);

    const ok = await storeReloaded.loginAsync({
      email: 'LEJLA@clipperbalkan.com',
      password: 'AsyncPassword99',
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(storeReloaded.verifySession(ok.token)?.id, reg.user.id);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
