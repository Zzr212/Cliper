import crypto from 'node:crypto';
import { normalizeEmail } from './userDb';

export type VerificationScope = 'register' | 'admin-google-setup';

export interface PendingRegistrationPayload {
  name: string;
  email: string;
  passwordSalt: string;
  passwordHash: string;
}

interface VerificationChallengeRecord {
  id: string;
  scope: VerificationScope;
  email: string;
  codeHash: string;
  createdAt: number;
  expiresAt: number;
  attempts: number;
  maxAttempts: number;
  adminUserId?: string;
  registrationPayload?: PendingRegistrationPayload;
}

const DEFAULT_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_COOLDOWN_MS = 60 * 1000; // 60 seconds
const DEFAULT_MAX_ATTEMPTS = 5;
const MAX_CHALLENGES = 2000;

export function maskEmailAddress(email: string): string {
  const clean = normalizeEmail(email);
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(2, Math.min(6, local.length - visible.length)))}@${domain}`;
}

export class EmailVerificationStore {
  private readonly secret: Buffer;
  private readonly ttlMs: number;
  private readonly cooldownMs: number;
  private readonly maxAttempts: number;
  private readonly challenges = new Map<string, VerificationChallengeRecord>();
  private readonly lastSentByKey = new Map<string, number>();

  constructor(options?: {
    secret?: string;
    ttlMs?: number;
    cooldownMs?: number;
    maxAttempts?: number;
  }) {
    const rawSecret = options?.secret?.trim();
    this.secret = rawSecret
      ? crypto.createHash('sha256').update(rawSecret, 'utf8').digest()
      : crypto.randomBytes(32);
    this.ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
    this.cooldownMs = options?.cooldownMs ?? DEFAULT_COOLDOWN_MS;
    this.maxAttempts = options?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  }

  private hashCode(challengeId: string, scope: VerificationScope, email: string, code: string): string {
    return crypto
      .createHmac('sha256', this.secret)
      .update(`${challengeId}|${scope}|${email}|${code}`, 'utf8')
      .digest('hex');
  }

  private pruneExpired(now: number): void {
    for (const [id, rec] of this.challenges.entries()) {
      if (rec.expiresAt <= now) this.challenges.delete(id);
    }
    for (const [key, sentAt] of this.lastSentByKey.entries()) {
      if (now - sentAt > this.ttlMs) this.lastSentByKey.delete(key);
    }
    while (this.challenges.size >= MAX_CHALLENGES) {
      const oldest = this.challenges.keys().next().value;
      if (!oldest) break;
      this.challenges.delete(oldest);
    }
  }

  createChallenge(input: {
    scope: VerificationScope;
    email: string;
    adminUserId?: string;
    registrationPayload?: PendingRegistrationPayload;
    now?: number;
  }):
    | {
        ok: true;
        challengeId: string;
        code: string;
        email: string;
        emailMasked: string;
        expiresAt: number;
        expiresInSec: number;
        cooldownSec: number;
      }
    | { ok: false; status: number; error: string; retryAfterSec?: number } {
    const now = input.now ?? Date.now();
    this.pruneExpired(now);

    const email = normalizeEmail(input.email);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return { ok: false, status: 400, error: 'Please enter a valid email address.' };
    }

    const cooldownKey = `${input.scope}:${email}`;
    const lastSent = this.lastSentByKey.get(cooldownKey);
    if (lastSent && now - lastSent < this.cooldownMs) {
      const retryAfterSec = Math.max(1, Math.ceil((this.cooldownMs - (now - lastSent)) / 1000));
      return {
        ok: false,
        status: 429,
        retryAfterSec,
        error: `Please wait ${retryAfterSec} seconds before requesting another verification code.`,
      };
    }

    // Invalidate any previous active challenge for the same email + scope
    for (const [id, rec] of this.challenges.entries()) {
      if (rec.scope === input.scope && rec.email === email) {
        this.challenges.delete(id);
      }
    }

    const challengeId = `otp_${crypto.randomBytes(16).toString('base64url')}`;
    const code = String(crypto.randomInt(100000, 1000000));
    const expiresAt = now + this.ttlMs;

    this.challenges.set(challengeId, {
      id: challengeId,
      scope: input.scope,
      email,
      codeHash: this.hashCode(challengeId, input.scope, email, code),
      createdAt: now,
      expiresAt,
      attempts: 0,
      maxAttempts: this.maxAttempts,
      ...(input.adminUserId ? { adminUserId: input.adminUserId } : {}),
      ...(input.registrationPayload ? { registrationPayload: input.registrationPayload } : {}),
    });
    this.lastSentByKey.set(cooldownKey, now);

    return {
      ok: true,
      challengeId,
      code,
      email,
      emailMasked: maskEmailAddress(email),
      expiresAt,
      expiresInSec: Math.round(this.ttlMs / 1000),
      cooldownSec: Math.round(this.cooldownMs / 1000),
    };
  }

  /**
   * Cancels a freshly created challenge (e.g. if outbound email sending failed),
   * freeing the cooldown so the user can retry cleanly once mail is ready.
   */
  rollbackChallenge(challengeId: string): void {
    const rec = this.challenges.get(challengeId);
    if (!rec) return;
    this.challenges.delete(challengeId);
    this.lastSentByKey.delete(`${rec.scope}:${rec.email}`);
  }

  verifyChallenge(input: {
    scope: VerificationScope;
    challengeId: unknown;
    code: unknown;
    email?: unknown;
    adminUserId?: string;
    now?: number;
  }):
    | {
        ok: true;
        email: string;
        adminUserId?: string;
        registrationPayload?: PendingRegistrationPayload;
      }
    | { ok: false; status: number; error: string } {
    const now = input.now ?? Date.now();
    this.pruneExpired(now);

    const challengeId = typeof input.challengeId === 'string' ? input.challengeId.trim() : '';
    const rawCode = typeof input.code === 'string' ? input.code.replace(/\s+/g, '') : '';
    if (!challengeId) {
      return { ok: false, status: 400, error: 'Missing verification session. Please request a new code.' };
    }
    if (!/^\d{6}$/.test(rawCode)) {
      return { ok: false, status: 400, error: 'Please enter the 6-digit verification code from your email.' };
    }

    const rec = this.challenges.get(challengeId);
    if (!rec || rec.scope !== input.scope) {
      return {
        ok: false,
        status: 400,
        error: 'Verification code expired or invalid. Please request a new code.',
      };
    }

    if (rec.expiresAt <= now) {
      this.challenges.delete(challengeId);
      return {
        ok: false,
        status: 400,
        error: 'Verification code has expired. Please request a new code.',
      };
    }

    if (input.email !== undefined) {
      const normalized = normalizeEmail(input.email);
      if (normalized && normalized !== rec.email) {
        return { ok: false, status: 400, error: 'Email does not match the verification request.' };
      }
    }

    if (input.adminUserId && rec.adminUserId && rec.adminUserId !== input.adminUserId) {
      return { ok: false, status: 403, error: 'Verification session does not belong to this administrator.' };
    }

    const expectedBuf = Buffer.from(rec.codeHash, 'hex');
    const actualBuf = Buffer.from(this.hashCode(rec.id, rec.scope, rec.email, rawCode), 'hex');
    const matches =
      expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!matches) {
      rec.attempts += 1;
      if (rec.attempts >= rec.maxAttempts) {
        this.challenges.delete(challengeId);
        return {
          ok: false,
          status: 429,
          error: 'Too many incorrect code attempts. Please request a new verification code.',
        };
      }
      const remaining = rec.maxAttempts - rec.attempts;
      return {
        ok: false,
        status: 400,
        error: `Incorrect verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      };
    }

    // Single-use: consume immediately upon verification
    this.challenges.delete(challengeId);
    this.lastSentByKey.delete(`${rec.scope}:${rec.email}`);

    return {
      ok: true,
      email: rec.email,
      ...(rec.adminUserId ? { adminUserId: rec.adminUserId } : {}),
      ...(rec.registrationPayload ? { registrationPayload: rec.registrationPayload } : {}),
    };
  }
}
