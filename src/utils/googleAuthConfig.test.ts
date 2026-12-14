import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  GoogleOAuthConfigStore,
  renderGoogleOAuthCallbackHtml,
  resolveGoogleRedirectUri,
} from './googleAuthConfig';

test('GoogleOAuthConfigStore encrypts Client Secret at rest with AES-256-GCM and persists across restarts', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'klipstudio-google-oauth-'));
  try {
    const store1 = new GoogleOAuthConfigStore({
      workDir: tmpDir,
      secretKey: 'google-oauth-unit-test-key-32bytes!',
    });

    assert.equal(store1.resolve({}).enabled, false);
    assert.equal(store1.resolve({}).configured, false);

    const saved = store1.saveAdminConfig(
      {
        enabled: true,
        clientId: '1234567890-abc.apps.googleusercontent.com',
        clientSecret: 'GOCSPX-super-secret-value-999',
        updatedBy: 'CS-1001',
      },
      {}
    );
    assert.equal(saved.ok, true);

    const rawDisk = fs.readFileSync(store1.configPath, 'utf8');
    assert.equal(rawDisk.includes('GOCSPX-super-secret-value-999'), false);
    assert.equal(rawDisk.includes('1234567890-abc'), false);
    assert.equal(rawDisk.includes('aes-256-gcm'), true);

    // Reload from disk in fresh instance
    const store2 = new GoogleOAuthConfigStore({
      workDir: tmpDir,
      secretKey: 'google-oauth-unit-test-key-32bytes!',
    });
    const resolved = store2.resolve({});
    assert.equal(resolved.enabled, true);
    assert.equal(resolved.configured, true);
    assert.equal(resolved.source, 'admin');
    assert.equal(resolved.clientId, '1234567890-abc.apps.googleusercontent.com');
    assert.equal(resolved.clientSecret, 'GOCSPX-super-secret-value-999');

    // Disabling keeps encrypted credentials intact
    const disabled = store2.saveAdminConfig({ enabled: false, updatedBy: 'CS-1001' }, {});
    assert.equal(disabled.ok, true);
    assert.equal(store2.resolve({}).enabled, false);
    assert.equal(store2.resolve({}).configured, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('GoogleOAuthConfigStore enforces browser-bound state/nonce, single-use login tickets, and admin unlock sessions', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'klipstudio-google-state-'));
  try {
    const store = new GoogleOAuthConfigStore({
      workDir: tmpDir,
      secretKey: 'google-oauth-state-test-secret-ok!',
    });

    const { state, nonce, codeChallenge } = store.createOAuthState(
      'https://clipperbalkan.com/auth/google/callback'
    );
    assert.ok(state.length >= 32);
    assert.ok(nonce.length >= 32);
    assert.ok(codeChallenge.length >= 32);

    // Wrong nonce rejects and burns the state
    const bad = store.consumeOAuthState(state, 'wrong-nonce');
    assert.equal(bad, null);

    // Fresh state + matching nonce succeeds once
    const s2 = store.createOAuthState('https://clipperbalkan.com/auth/google/callback');
    const ok = store.consumeOAuthState(s2.state, s2.nonce);
    assert.ok(ok);
    assert.equal(ok.redirectUri, 'https://clipperbalkan.com/auth/google/callback');
    assert.equal(store.consumeOAuthState(s2.state, s2.nonce), null);

    // Single-use login ticket
    const ticket = store.createLoginTicket('CS-1001', 'sess-tok-abc');
    const consumed = store.consumeLoginTicket(ticket);
    assert.deepEqual(consumed, { userId: 'CS-1001', sessionToken: 'sess-tok-abc' });
    assert.equal(store.consumeLoginTicket(ticket), null);

    // Admin setup unlock session bound to adminUserId
    const unlock = store.createAdminSetupUnlock('CS-1001');
    assert.ok(store.verifyAdminSetupUnlock(unlock.token, 'CS-1001'));
    assert.equal(store.verifyAdminSetupUnlock(unlock.token, 'CS-1002'), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('resolveGoogleRedirectUri strips trailing slashes and callback HTML posts safely to window.location.origin', () => {
  assert.equal(
    resolveGoogleRedirectUri({ envAppUrl: 'https://clipperbalkan.com///' }),
    'https://clipperbalkan.com/auth/google/callback'
  );
  const html = renderGoogleOAuthCallbackHtml({ success: true, ticket: 'gtkt_123' });
  assert.match(html, /window\.opener\.postMessage\(msg, window\.location\.origin\)/);
  assert.equal(html.includes("'*'"), false);
});
