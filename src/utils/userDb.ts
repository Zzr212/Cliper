import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  createdAt: number;
}

interface StoredUserRecord extends PublicUser {
  passwordSalt: string;
  passwordHash: string;
}

interface EncryptedDbFile {
  version: 1;
  alg: 'aes-256-gcm';
  iv: string;
  tag: string;
  ciphertext: string;
}

interface SessionRecord {
  token: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export function validateRegistrationInput(input: {
  name: unknown;
  email: unknown;
  password: unknown;
}): { ok: true; name: string; email: string; password: string } | { ok: false; error: string } {
  const name = typeof input.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
  const email = normalizeEmail(input.email);
  const password = typeof input.password === 'string' ? input.password : '';

  if (name.length < 2 || name.length > 60) {
    return { ok: false, error: 'Please enter your name (2 to 60 characters).' };
  }
  if (!EMAIL_REGEX.test(email) || email.length > 160) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (password.length < 6 || password.length > 128) {
    return { ok: false, error: 'Password must be at least 6 characters long.' };
  }
  return { ok: true, name, email, password };
}

export function validateLoginInput(input: {
  email: unknown;
  password: unknown;
}): { ok: true; email: string; password: string } | { ok: false; error: string } {
  const email = normalizeEmail(input.email);
  const password = typeof input.password === 'string' ? input.password : '';
  if (!EMAIL_REGEX.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (!password || password.length > 128) {
    return { ok: false, error: 'Please enter your password.' };
  }
  return { ok: true, email, password };
}

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return { salt, hash: derived.toString('hex') };
}

function hashPasswordAsync(
  password: string,
  saltHex?: string
): Promise<{ salt: string; hash: string }> {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, derived) => {
      if (err) {
        reject(err);
        return;
      }
      resolve({ salt, hash: derived.toString('hex') });
    });
  });
}

function verifyPassword(password: string, salt: string, expectedHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

async function verifyPasswordAsync(
  password: string,
  salt: string,
  expectedHashHex: string
): Promise<boolean> {
  try {
    const { hash } = await hashPasswordAsync(password, salt);
    const derived = Buffer.from(hash, 'hex');
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function resolveMasterKey(workDir: string, envSecret?: string): Buffer {
  const cleanedEnv = envSecret?.trim();
  if (cleanedEnv && cleanedEnv.length >= 16) {
    return crypto.createHash('sha256').update(cleanedEnv, 'utf8').digest();
  }

  fs.mkdirSync(workDir, { recursive: true });
  const keyFile = path.join(workDir, '.db-master.key');
  if (fs.existsSync(keyFile)) {
    const existing = fs.readFileSync(keyFile, 'utf8').trim();
    if (/^[a-f0-9]{64}$/i.test(existing)) {
      return Buffer.from(existing, 'hex');
    }
  }
  const generated = crypto.randomBytes(32);
  const tmpKey = `${keyFile}.tmp-${process.pid}`;
  fs.writeFileSync(tmpKey, generated.toString('hex'), { mode: 0o600 });
  fs.renameSync(tmpKey, keyFile);
  try {
    fs.chmodSync(keyFile, 0o600);
  } catch {
    // Ignore on platforms that don't support chmod
  }
  return generated;
}

export class EncryptedUserStore {
  private readonly dbPath: string;
  private readonly key: Buffer;
  private users: StoredUserRecord[] = [];
  private readonly sessions = new Map<string, SessionRecord>();
  private writeChain: Promise<void> = Promise.resolve();

  constructor(options: { workDir: string; secretKey?: string }) {
    const resolvedDir = path.resolve(options.workDir);
    fs.mkdirSync(resolvedDir, { recursive: true });
    this.dbPath = path.join(resolvedDir, 'users.enc.db');
    this.key = resolveMasterKey(resolvedDir, options.secretKey);
    this.loadFromDisk();
  }

  private encryptPayload(users: StoredUserRecord[]): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const plaintext = JSON.stringify({ users });
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const envelope: EncryptedDbFile = {
      version: 1,
      alg: 'aes-256-gcm',
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      ciphertext: encrypted.toString('base64'),
    };
    return JSON.stringify(envelope);
  }

  private decryptPayload(raw: string): StoredUserRecord[] {
    const parsed = JSON.parse(raw) as Partial<EncryptedDbFile>;
    if (
      parsed.version !== 1 ||
      parsed.alg !== 'aes-256-gcm' ||
      typeof parsed.iv !== 'string' ||
      typeof parsed.tag !== 'string' ||
      typeof parsed.ciphertext !== 'string'
    ) {
      throw new Error('Encrypted user database header is invalid.');
    }
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      this.key,
      Buffer.from(parsed.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(parsed.ciphertext, 'base64')),
      decipher.final(),
    ]).toString('utf8');
    const data = JSON.parse(decrypted) as { users?: StoredUserRecord[] };
    return Array.isArray(data.users) ? data.users : [];
  }

  private loadFromDisk(): void {
    if (!fs.existsSync(this.dbPath)) {
      this.users = [];
      return;
    }
    try {
      const raw = fs.readFileSync(this.dbPath, 'utf8');
      this.users = this.decryptPayload(raw);
    } catch {
      this.users = [];
    }
  }

  private saveToDisk(): void {
    const serialized = this.encryptPayload(this.users);
    const tmpPath = `${this.dbPath}.tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    fs.writeFileSync(tmpPath, serialized, { mode: 0o600 });
    fs.renameSync(tmpPath, this.dbPath);
    try {
      fs.chmodSync(this.dbPath, 0o600);
    } catch {
      // Ignore chmod failure
    }
  }

  private saveToDiskAsync(): Promise<void> {
    const serialized = this.encryptPayload(this.users);
    const task = async () => {
      const tmpPath = `${this.dbPath}.tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await fs.promises.writeFile(tmpPath, serialized, { mode: 0o600 });
      await fs.promises.rename(tmpPath, this.dbPath);
      try {
        await fs.promises.chmod(this.dbPath, 0o600);
      } catch {
        // Ignore chmod failure
      }
    };
    this.writeChain = this.writeChain.then(task, task);
    return this.writeChain;
  }

  private toPublicUser(user: StoredUserRecord): PublicUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
    };
  }

  private createSession(userId: string): string {
    const now = Date.now();
    // Prune expired sessions occasionally
    if (this.sessions.size > 500) {
      for (const [tok, rec] of this.sessions.entries()) {
        if (rec.expiresAt <= now) this.sessions.delete(tok);
      }
    }
    const token = crypto.randomBytes(32).toString('base64url');
    this.sessions.set(token, {
      token,
      userId,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    });
    return token;
  }

  get databasePath(): string {
    return this.dbPath;
  }

  get userCount(): number {
    return this.users.length;
  }

  register(input: {
    name: unknown;
    email: unknown;
    password: unknown;
  }):
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; error: string } {
    const validated = validateRegistrationInput(input);
    if (!validated.ok) {
      return { ok: false, status: 400, error: validated.error };
    }
    if (this.users.some((u) => u.email === validated.email)) {
      return {
        ok: false,
        status: 409,
        error: 'An account with this email already exists. Please sign in instead.',
      };
    }

    const { salt, hash } = hashPassword(validated.password);
    const record: StoredUserRecord = {
      id: `usr_${crypto.randomBytes(8).toString('hex')}`,
      name: validated.name,
      email: validated.email,
      createdAt: Date.now(),
      passwordSalt: salt,
      passwordHash: hash,
    };
    this.users.push(record);
    this.saveToDisk();

    const token = this.createSession(record.id);
    return { ok: true, user: this.toPublicUser(record), token };
  }

  async registerAsync(input: {
    name: unknown;
    email: unknown;
    password: unknown;
  }): Promise<
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; error: string }
  > {
    const validated = validateRegistrationInput(input);
    if (!validated.ok) {
      return { ok: false, status: 400, error: validated.error };
    }
    if (this.users.some((u) => u.email === validated.email)) {
      return {
        ok: false,
        status: 409,
        error: 'An account with this email already exists. Please sign in instead.',
      };
    }

    const { salt, hash } = await hashPasswordAsync(validated.password);
    // Re-check after async scrypt in case two concurrent registrations used the same email
    if (this.users.some((u) => u.email === validated.email)) {
      return {
        ok: false,
        status: 409,
        error: 'An account with this email already exists. Please sign in instead.',
      };
    }

    const record: StoredUserRecord = {
      id: `usr_${crypto.randomBytes(8).toString('hex')}`,
      name: validated.name,
      email: validated.email,
      createdAt: Date.now(),
      passwordSalt: salt,
      passwordHash: hash,
    };
    this.users.push(record);
    await this.saveToDiskAsync();

    const token = this.createSession(record.id);
    return { ok: true, user: this.toPublicUser(record), token };
  }

  login(input: {
    email: unknown;
    password: unknown;
  }):
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; error: string } {
    const validated = validateLoginInput(input);
    if (!validated.ok) {
      return { ok: false, status: 400, error: validated.error };
    }

    const found = this.users.find((u) => u.email === validated.email);
    if (!found || !verifyPassword(validated.password, found.passwordSalt, found.passwordHash)) {
      return { ok: false, status: 401, error: 'Incorrect email or password.' };
    }

    const token = this.createSession(found.id);
    return { ok: true, user: this.toPublicUser(found), token };
  }

  async loginAsync(input: {
    email: unknown;
    password: unknown;
  }): Promise<
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; error: string }
  > {
    const validated = validateLoginInput(input);
    if (!validated.ok) {
      return { ok: false, status: 400, error: validated.error };
    }

    const found = this.users.find((u) => u.email === validated.email);
    if (
      !found ||
      !(await verifyPasswordAsync(validated.password, found.passwordSalt, found.passwordHash))
    ) {
      return { ok: false, status: 401, error: 'Incorrect email or password.' };
    }

    const token = this.createSession(found.id);
    return { ok: true, user: this.toPublicUser(found), token };
  }

  verifySession(token: string | undefined | null): PublicUser | null {
    if (!token || typeof token !== 'string') return null;
    const cleaned = token.trim();
    const rec = this.sessions.get(cleaned);
    if (!rec) return null;
    if (rec.expiresAt <= Date.now()) {
      this.sessions.delete(cleaned);
      return null;
    }
    const user = this.users.find((u) => u.id === rec.userId);
    if (!user) return null;
    return this.toPublicUser(user);
  }

  revokeSession(token: string | undefined | null): void {
    if (!token || typeof token !== 'string') return;
    this.sessions.delete(token.trim());
  }
}

export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly maxHits: number;
  private readonly windowMs: number;

  constructor(maxHits = 25, windowMs = 60_000) {
    this.maxHits = maxHits;
    this.windowMs = windowMs;
  }

  check(key: string): boolean {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    // Periodically evict stale keys so memory stays flat under bot traffic
    if (this.hits.size > 500) {
      for (const [k, list] of this.hits.entries()) {
        const fresh = list.filter((ts) => ts > cutoff);
        if (fresh.length === 0) this.hits.delete(k);
        else this.hits.set(k, fresh);
      }
    }
    const recent = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= this.maxHits) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }
}
