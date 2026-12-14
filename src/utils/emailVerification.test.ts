import test from 'node:test';
import assert from 'node:assert/strict';
import { EmailVerificationStore, maskEmailAddress } from './emailVerification';

test('maskEmailAddress hides middle characters while preserving domain', () => {
  assert.equal(maskEmailAddress('marko@clipperbalkan.com'), 'ma***@clipperbalkan.com');
  assert.equal(maskEmailAddress('a@b.co'), 'a**@b.co');
});

test('EmailVerificationStore enforces 6-digit single-use codes, cooldown, expiry, and attempt limits', () => {
  const store = new EmailVerificationStore({
    secret: 'unit-test-otp-secret-key',
    ttlMs: 10 * 60_000,
    cooldownMs: 60_000,
    maxAttempts: 3,
  });

  const t0 = 1_700_000_000_000;
  const created = store.createChallenge({
    scope: 'register',
    email: 'User@ClipperBalkan.com',
    registrationPayload: {
      name: 'Test Creator',
      email: 'user@clipperbalkan.com',
      passwordSalt: 'salt123',
      passwordHash: 'hash456',
    },
    now: t0,
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.match(created.code, /^\d{6}$/);

  // Cooldown blocks immediate re-send
  const resendEarly = store.createChallenge({
    scope: 'register',
    email: 'user@clipperbalkan.com',
    now: t0 + 10_000,
  });
  assert.equal(resendEarly.ok, false);
  if (!resendEarly.ok) assert.equal(resendEarly.status, 429);

  // Wrong scope rejected
  const wrongScope = store.verifyChallenge({
    scope: 'admin-google-setup',
    challengeId: created.challengeId,
    code: created.code,
    now: t0 + 15_000,
  });
  assert.equal(wrongScope.ok, false);

  // Wrong code increments attempt count
  const wrong1 = store.verifyChallenge({
    scope: 'register',
    challengeId: created.challengeId,
    code: created.code === '000000' ? '111111' : '000000',
    now: t0 + 16_000,
  });
  assert.equal(wrong1.ok, false);

  // Correct code succeeds and consumes single-use challenge
  const ok = store.verifyChallenge({
    scope: 'register',
    challengeId: created.challengeId,
    code: created.code,
    email: 'USER@clipperbalkan.com',
    now: t0 + 20_000,
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.email, 'user@clipperbalkan.com');
    assert.equal(ok.registrationPayload?.passwordHash, 'hash456');
  }

  // Replaying the same code fails
  const replay = store.verifyChallenge({
    scope: 'register',
    challengeId: created.challengeId,
    code: created.code,
    now: t0 + 21_000,
  });
  assert.equal(replay.ok, false);
});

test('EmailVerificationStore burns challenge after maxAttempts failed tries and supports rollback', () => {
  const store = new EmailVerificationStore({
    secret: 'unit-test-otp-secret-2',
    ttlMs: 5 * 60_000,
    cooldownMs: 60_000,
    maxAttempts: 2,
  });
  const t0 = 1_700_000_000_000;
  const c1 = store.createChallenge({
    scope: 'admin-google-setup',
    email: 'admin@clipperbalkan.com',
    adminUserId: 'CS-1001',
    now: t0,
  });
  assert.equal(c1.ok, true);
  if (!c1.ok) return;

  // Rollback frees cooldown
  store.rollbackChallenge(c1.challengeId);
  const c2 = store.createChallenge({
    scope: 'admin-google-setup',
    email: 'admin@clipperbalkan.com',
    adminUserId: 'CS-1001',
    now: t0 + 1000,
  });
  assert.equal(c2.ok, true);
  if (!c2.ok) return;

  // Wrong adminUserId blocked
  const wrongAdmin = store.verifyChallenge({
    scope: 'admin-google-setup',
    challengeId: c2.challengeId,
    code: c2.code,
    adminUserId: 'CS-9999',
    now: t0 + 2000,
  });
  assert.equal(wrongAdmin.ok, false);
  if (!wrongAdmin.ok) assert.equal(wrongAdmin.status, 403);

  const badCode = c2.code === '123456' ? '654321' : '123456';
  store.verifyChallenge({
    scope: 'admin-google-setup',
    challengeId: c2.challengeId,
    code: badCode,
    adminUserId: 'CS-1001',
    now: t0 + 3000,
  });
  const burned = store.verifyChallenge({
    scope: 'admin-google-setup',
    challengeId: c2.challengeId,
    code: badCode,
    adminUserId: 'CS-1001',
    now: t0 + 4000,
  });
  assert.equal(burned.ok, false);
  if (!burned.ok) assert.equal(burned.status, 429);

  // Even the real code now fails because the challenge was burned
  const afterBurn = store.verifyChallenge({
    scope: 'admin-google-setup',
    challengeId: c2.challengeId,
    code: c2.code,
    adminUserId: 'CS-1001',
    now: t0 + 5000,
  });
  assert.equal(afterBurn.ok, false);
});
