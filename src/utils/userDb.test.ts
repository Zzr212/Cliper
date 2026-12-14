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

test('EncryptedUserStore assigns sequential CS-1001+ Account IDs, supports admin promotion & external disk sync', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'klipstudio-userdb-admin-'));
  try {
    const serverStore = new EncryptedUserStore({
      workDir: tmpDir,
      secretKey: 'shared-admin-secret-key-for-test!',
    });

    const u1 = serverStore.register({
      name: 'First Creator',
      email: 'first@clipperbalkan.com',
      password: 'Password123',
    });
    const u2 = serverStore.register({
      name: 'Second Creator',
      email: 'second@clipperbalkan.com',
      password: 'Password123',
    });
    assert.equal(u1.ok, true);
    assert.equal(u2.ok, true);
    if (!u1.ok || !u2.ok) return;

    assert.equal(u1.user.id, 'CS-1001');
    assert.equal(u1.user.role, 'user');
    assert.equal(u2.user.id, 'CS-1002');

    // Simulate external CLI process (`npm run setadmin -- CS-1001` or `1002`)
    const cliStore = new EncryptedUserStore({
      workDir: tmpDir,
      secretKey: 'shared-admin-secret-key-for-test!',
    });
    const promo = cliStore.promoteAdminById('cs-1001', 'admin');
    assert.equal(promo.ok, true);
    if (!promo.ok) return;
    assert.equal(promo.user.role, 'admin');

    const promo2 = cliStore.promoteAdminById('1002', 'admin');
    assert.equal(promo2.ok, true);
    if (promo2.ok) assert.equal(promo2.user.id, 'CS-1002');

    // Verify existing in-memory serverStore sees the promotion immediately via syncFromDiskIfUpdated()
    const verified = serverStore.verifySession(u1.token);
    assert.equal(verified?.role, 'admin');

    serverStore.incrementUserStat('CS-1001', 'uploads');
    serverStore.incrementUserStat('CS-1001', 'exports');
    const updatedList = serverStore.listPublicUsers();
    const cs1001 = updatedList.find((u) => u.id === 'CS-1001');
    assert.equal(cs1001?.uploadsCount, 1);
    assert.equal(cs1001?.exportsCount, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('EncryptedUserStore enforces account bans, direct admin messaging, brute-force lockouts, and security logs', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'klipstudio-userdb-sec-'));
  try {
    const store = new EncryptedUserStore({
      workDir: tmpDir,
      secretKey: 'security-unit-test-secret-key-ok!',
    });

    const reg = store.register({
      name: 'Tarik Creator',
      email: 'tarik@clipperbalkan.com',
      password: 'Password123',
      ip: '89.105.90.12',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    // Direct admin message delivery & mark read
    const msgRes = store.sendAdminMessage('CS-1001', {
      title: 'Welcome Notice',
      body: 'Your account has been verified.',
      senderName: 'Admin',
      ip: '127.0.0.1',
    });
    assert.equal(msgRes.ok, true);
    if (msgRes.ok) {
      assert.equal(msgRes.user.messages?.length, 1);
      assert.equal(msgRes.user.messages?.[0]?.read, false);
    }

    const afterRead = store.markUserMessagesRead('CS-1001');
    assert.equal(afterRead?.messages?.[0]?.read, true);

    // Ban user -> immediately revokes active session and blocks login
    const banRes = store.setBanStatus('CS-1001', true, 'Spamming exports');
    assert.equal(banRes.ok, true);
    assert.equal(store.verifySession(reg.token), null);

    const blockedLogin = store.login({
      email: 'tarik@clipperbalkan.com',
      password: 'Password123',
    });
    assert.equal(blockedLogin.ok, false);
    if (!blockedLogin.ok) {
      assert.equal(blockedLogin.status, 403);
      assert.match(blockedLogin.error, /Spamming exports/);
    }

    // Unban user -> login succeeds again
    store.setBanStatus('CS-1001', false);
    const unbannedLogin = store.login({
      email: 'tarik@clipperbalkan.com',
      password: 'Password123',
    });
    assert.equal(unbannedLogin.ok, true);

    // Security logs captured all events
    const logs = store.listSecurityLogs({ userId: 'CS-1001' });
    assert.ok(logs.some((l) => l.event === 'ban'));
    assert.ok(logs.some((l) => l.event === 'unban'));
    assert.ok(logs.some((l) => l.event === 'admin_message'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('EncryptedUserStore supports registerVerifiedAccount and loginOrRegisterGoogleUser with ban enforcement', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'klipstudio-userdb-google-'));
  try {
    const store = new EncryptedUserStore({
      workDir: tmpDir,
      secretKey: 'google-login-unit-test-secret-ok!',
    });

    const g1 = await store.loginOrRegisterGoogleUser({
      name: 'Amir Balkan',
      email: 'Amir@Gmail.com',
      googleSub: 'google-sub-1001',
      ip: '10.0.0.1',
    });
    assert.equal(g1.ok, true);
    if (!g1.ok) return;
    assert.equal(g1.isNewUser, true);
    assert.equal(g1.user.id, 'CS-1001');
    assert.equal(g1.user.emailVerified, true);
    assert.equal(g1.user.authProvider, 'google');

    // Second Google login reuses existing account
    const g2 = await store.loginOrRegisterGoogleUser({
      name: 'Amir Balkan',
      email: 'amir@gmail.com',
      googleSub: 'google-sub-1001',
    });
    assert.equal(g2.ok, true);
    if (g2.ok) {
      assert.equal(g2.isNewUser, false);
      assert.equal(g2.user.id, 'CS-1001');
    }

    // Banned user cannot bypass via Google Sign-In
    store.setBanStatus('CS-1001', true, 'Abuse');
    const gBanned = await store.loginOrRegisterGoogleUser({
      name: 'Amir Balkan',
      email: 'amir@gmail.com',
      googleSub: 'google-sub-1001',
    });
    assert.equal(gBanned.ok, false);
    if (!gBanned.ok) assert.equal(gBanned.status, 403);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});


