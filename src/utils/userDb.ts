import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { AdminDirectMessage, UserSecurityLogEntry } from '../types/studio';

export type UserRole = 'user' | 'admin';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  createdAt: number;
  role: UserRole;
  emailVerified?: boolean;
  authProvider?: 'password' | 'google';
  lastActiveAt: number;
  uploadsCount: number;
  exportsCount: number;
  banned?: boolean;
  banReason?: string;
  bannedAt?: number;
  lastIp?: string;
  messages?: AdminDirectMessage[];
}

interface StoredUserRecord extends PublicUser {
  passwordSalt: string;
  passwordHash: string;
  googleSub?: string;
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
const MAX_SECURITY_LOGS = 400;
const BRUTE_FORCE_WINDOW_MS = 10 * 60 * 1000;
const BRUTE_FORCE_LOCKOUT_MS = 3 * 60 * 1000;
const BRUTE_FORCE_MAX_FAILS = 5;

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

export function hashPasswordAsync(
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
  private securityLogs: UserSecurityLogEntry[] = [];
  private loadedMtimeMs = 0;
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly loginFailures = new Map<
    string,
    { timestamps: number[]; lockedUntil: number }
  >();
  private writeChain: Promise<void> = Promise.resolve();

  constructor(options: { workDir: string; secretKey?: string }) {
    const resolvedDir = path.resolve(options.workDir);
    fs.mkdirSync(resolvedDir, { recursive: true });
    this.dbPath = path.join(resolvedDir, 'users.enc.db');
    this.key = resolveMasterKey(resolvedDir, options.secretKey);
    this.loadFromDisk();
  }

  private normalizeStoredRecord(raw: Partial<StoredUserRecord>): StoredUserRecord {
    const createdAt = Number(raw.createdAt) || Date.now();
    const messages: AdminDirectMessage[] = Array.isArray(raw.messages)
      ? raw.messages
          .filter((m) => m && typeof m.body === 'string')
          .map((m) => ({
            id: String(m.id || `msg_${crypto.randomBytes(4).toString('hex')}`),
            title: String(m.title || 'System Notice'),
            body: String(m.body || ''),
            senderName: String(m.senderName || 'Administrator'),
            createdAt: Number(m.createdAt) || createdAt,
            read: Boolean(m.read),
          }))
      : [];
    return {
      id: String(raw.id || ''),
      name: String(raw.name || 'User'),
      email: normalizeEmail(raw.email),
      createdAt,
      role: raw.role === 'admin' ? 'admin' : 'user',
      emailVerified: raw.emailVerified !== undefined ? Boolean(raw.emailVerified) : true,
      authProvider: raw.authProvider === 'google' ? 'google' : 'password',
      ...(raw.googleSub ? { googleSub: String(raw.googleSub) } : {}),
      lastActiveAt: Number(raw.lastActiveAt) || createdAt,
      uploadsCount: Math.max(0, Number(raw.uploadsCount) || 0),
      exportsCount: Math.max(0, Number(raw.exportsCount) || 0),
      banned: Boolean(raw.banned),
      ...(raw.banReason ? { banReason: String(raw.banReason) } : {}),
      ...(raw.bannedAt ? { bannedAt: Number(raw.bannedAt) } : {}),
      ...(raw.lastIp ? { lastIp: String(raw.lastIp) } : {}),
      messages,
      passwordSalt: String(raw.passwordSalt || ''),
      passwordHash: String(raw.passwordHash || ''),
    };
  }

  private encryptPayload(users: StoredUserRecord[], securityLogs: UserSecurityLogEntry[]): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const plaintext = JSON.stringify({
      users,
      securityLogs: securityLogs.slice(0, MAX_SECURITY_LOGS),
    });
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

  private decryptPayload(raw: string): {
    users: StoredUserRecord[];
    securityLogs: UserSecurityLogEntry[];
  } {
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
    const data = JSON.parse(decrypted) as {
      users?: Partial<StoredUserRecord>[];
      securityLogs?: UserSecurityLogEntry[];
    };
    return {
      users: Array.isArray(data.users) ? data.users.map((u) => this.normalizeStoredRecord(u)) : [],
      securityLogs: Array.isArray(data.securityLogs)
        ? data.securityLogs.slice(0, MAX_SECURITY_LOGS)
        : [],
    };
  }

  private loadFromDisk(): void {
    if (!fs.existsSync(this.dbPath)) {
      this.users = [];
      this.securityLogs = [];
      this.loadedMtimeMs = 0;
      return;
    }
    try {
      const stat = fs.statSync(this.dbPath);
      this.loadedMtimeMs = stat.mtimeMs;
      const raw = fs.readFileSync(this.dbPath, 'utf8');
      const loaded = this.decryptPayload(raw);
      this.users = loaded.users;
      this.securityLogs = loaded.securityLogs;
    } catch {
      this.users = [];
      this.securityLogs = [];
    }
  }

  /**
   * Reloads encrypted DB automatically if an external CLI process (e.g. `setadmin`)
   * modified `users.enc.db`, applying promotions immediately without server restart.
   */
  syncFromDiskIfUpdated(): void {
    try {
      if (!fs.existsSync(this.dbPath)) return;
      const stat = fs.statSync(this.dbPath);
      if (stat.mtimeMs !== this.loadedMtimeMs) {
        this.loadFromDisk();
      }
    } catch {
      // Ignore stat race
    }
  }

  private saveToDisk(): void {
    const serialized = this.encryptPayload(this.users, this.securityLogs);
    const tmpPath = `${this.dbPath}.tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    fs.writeFileSync(tmpPath, serialized, { mode: 0o600 });
    fs.renameSync(tmpPath, this.dbPath);
    try {
      fs.chmodSync(this.dbPath, 0o600);
      this.loadedMtimeMs = fs.statSync(this.dbPath).mtimeMs;
    } catch {
      // Ignore chmod failure
    }
  }

  private saveToDiskAsync(): Promise<void> {
    const serialized = this.encryptPayload(this.users, this.securityLogs);
    const task = async () => {
      const tmpPath = `${this.dbPath}.tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await fs.promises.writeFile(tmpPath, serialized, { mode: 0o600 });
      await fs.promises.rename(tmpPath, this.dbPath);
      try {
        await fs.promises.chmod(this.dbPath, 0o600);
        const st = await fs.promises.stat(this.dbPath);
        this.loadedMtimeMs = st.mtimeMs;
      } catch {
        // Ignore chmod failure
      }
    };
    this.writeChain = this.writeChain.then(task, task);
    return this.writeChain;
  }

  private generateAccountId(): string {
    let maxNum = 1000;
    for (const u of this.users) {
      const m = u.id.match(/^CS-(\d+)$/i);
      if (m) {
        const n = Number.parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    }
    let next = maxNum + 1;
    while (this.users.some((u) => u.id.toUpperCase() === `CS-${next}`)) {
      next += 1;
    }
    return `CS-${next}`;
  }

  private toPublicUser(user: StoredUserRecord): PublicUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
      role: user.role === 'admin' ? 'admin' : 'user',
      emailVerified: user.emailVerified !== undefined ? Boolean(user.emailVerified) : true,
      authProvider: user.authProvider === 'google' ? 'google' : 'password',
      lastActiveAt: user.lastActiveAt || user.createdAt,
      uploadsCount: user.uploadsCount || 0,
      exportsCount: user.exportsCount || 0,
      banned: Boolean(user.banned),
      ...(user.banReason ? { banReason: user.banReason } : {}),
      ...(user.bannedAt ? { bannedAt: user.bannedAt } : {}),
      ...(user.lastIp ? { lastIp: user.lastIp } : {}),
      messages: Array.isArray(user.messages) ? [...user.messages] : [],
    };
  }

  private findInternalUser(idOrEmail: string): StoredUserRecord | undefined {
    const raw = idOrEmail.trim();
    if (!raw) return undefined;
    const upper = raw.toUpperCase();
    const lower = raw.toLowerCase();
    const numericId = /^\d+$/.test(raw) ? `CS-${raw}` : '';
    return this.users.find(
      (u) =>
        u.id.toUpperCase() === upper ||
        (numericId && u.id.toUpperCase() === numericId) ||
        u.email === lower
    );
  }

  private pushSecurityLogInternal(
    entry: Omit<UserSecurityLogEntry, 'id' | 'timestamp'> & { timestamp?: number }
  ): UserSecurityLogEntry {
    const logItem: UserSecurityLogEntry = {
      id: `log_${crypto.randomBytes(5).toString('hex')}`,
      timestamp: entry.timestamp ?? Date.now(),
      event: entry.event,
      ...(entry.userId ? { userId: entry.userId } : {}),
      ...(entry.email ? { email: entry.email } : {}),
      ...(entry.ip ? { ip: entry.ip } : {}),
      ...(entry.userAgent ? { userAgent: entry.userAgent.slice(0, 140) } : {}),
      ...(entry.detail ? { detail: entry.detail.slice(0, 280) } : {}),
    };
    this.securityLogs.unshift(logItem);
    if (this.securityLogs.length > MAX_SECURITY_LOGS) {
      this.securityLogs.length = MAX_SECURITY_LOGS;
    }
    return logItem;
  }

  recordSecurityLog(
    entry: Omit<UserSecurityLogEntry, 'id' | 'timestamp'> & { timestamp?: number }
  ): UserSecurityLogEntry {
    this.syncFromDiskIfUpdated();
    const item = this.pushSecurityLogInternal(entry);
    this.saveToDisk();
    return item;
  }

  listSecurityLogs(filter?: { userId?: string; limit?: number }): UserSecurityLogEntry[] {
    this.syncFromDiskIfUpdated();
    const targetId = filter?.userId?.trim().toUpperCase();
    const limit = Math.max(1, Math.min(300, filter?.limit ?? 100));
    const list = targetId
      ? this.securityLogs.filter((l) => l.userId?.toUpperCase() === targetId)
      : this.securityLogs;
    return list.slice(0, limit);
  }

  private checkBruteForceLock(email: string): { locked: boolean; retryAfterSec: number } {
    const now = Date.now();
    const rec = this.loginFailures.get(email);
    if (!rec) return { locked: false, retryAfterSec: 0 };
    if (rec.lockedUntil > now) {
      return {
        locked: true,
        retryAfterSec: Math.max(1, Math.ceil((rec.lockedUntil - now) / 1000)),
      };
    }
    return { locked: false, retryAfterSec: 0 };
  }

  private recordLoginFailure(email: string): boolean {
    const now = Date.now();
    const cutoff = now - BRUTE_FORCE_WINDOW_MS;
    const rec = this.loginFailures.get(email) ?? { timestamps: [], lockedUntil: 0 };
    const fresh = rec.timestamps.filter((t) => t > cutoff);
    fresh.push(now);
    const locked = fresh.length >= BRUTE_FORCE_MAX_FAILS;
    this.loginFailures.set(email, {
      timestamps: fresh,
      lockedUntil: locked ? now + BRUTE_FORCE_LOCKOUT_MS : rec.lockedUntil,
    });
    return locked;
  }

  private clearLoginFailures(email: string): void {
    this.loginFailures.delete(email);
  }

  private createSession(userId: string): string {
    const now = Date.now();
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
    this.syncFromDiskIfUpdated();
    return this.users.length;
  }

  listPublicUsers(): PublicUser[] {
    this.syncFromDiskIfUpdated();
    return this.users
      .map((u) => this.toPublicUser(u))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  findUserByQuery(idOrEmail: string): PublicUser | null {
    this.syncFromDiskIfUpdated();
    const found = this.findInternalUser(idOrEmail);
    return found ? this.toPublicUser(found) : null;
  }

  hasEmail(email: string): boolean {
    this.syncFromDiskIfUpdated();
    const normalized = normalizeEmail(email);
    if (!normalized) return false;
    return this.users.some((u) => u.email === normalized);
  }

  promoteAdminById(
    idOrEmail: string,
    targetRole: UserRole = 'admin',
    meta?: { ip?: string; actorId?: string }
  ): { ok: true; user: PublicUser; changed: boolean } | { ok: false; error: string } {
    this.syncFromDiskIfUpdated();
    const raw = idOrEmail.trim();
    if (!raw) {
      return { ok: false, error: 'Please specify a user Account ID (e.g. CS-1001) or email.' };
    }
    const found = this.findInternalUser(raw);
    if (!found) {
      return { ok: false, error: `No registered account matches "${raw}".` };
    }
    const changed = found.role !== targetRole;
    found.role = targetRole;
    if (changed) {
      this.pushSecurityLogInternal({
        userId: found.id,
        email: found.email,
        event: 'role_change',
        ip: meta?.ip,
        detail: `Role updated to ${targetRole}${meta?.actorId ? ` by ${meta.actorId}` : ''}`,
      });
      this.saveToDisk();
    }
    return { ok: true, user: this.toPublicUser(found), changed };
  }

  setBanStatus(
    idOrEmail: string,
    banned: boolean,
    reason?: string,
    meta?: { ip?: string; actorId?: string }
  ): { ok: true; user: PublicUser } | { ok: false; error: string } {
    this.syncFromDiskIfUpdated();
    const found = this.findInternalUser(idOrEmail);
    if (!found) {
      return { ok: false, error: `No registered account matches "${idOrEmail}".` };
    }
    const cleanReason =
      typeof reason === 'string' && reason.trim()
        ? reason.trim().slice(0, 220)
        : 'Violation of terms or security policy';
    found.banned = Boolean(banned);
    if (banned) {
      found.banReason = cleanReason;
      found.bannedAt = Date.now();
      // Immediately terminate all active sessions for banned user
      for (const [tok, sess] of this.sessions.entries()) {
        if (sess.userId === found.id) {
          this.sessions.delete(tok);
        }
      }
    } else {
      delete found.banReason;
      delete found.bannedAt;
    }

    this.pushSecurityLogInternal({
      userId: found.id,
      email: found.email,
      event: banned ? 'ban' : 'unban',
      ip: meta?.ip,
      detail: banned
        ? `Account suspended (${cleanReason})${meta?.actorId ? ` by ${meta.actorId}` : ''}`
        : `Account suspension lifted${meta?.actorId ? ` by ${meta.actorId}` : ''}`,
    });
    this.saveToDisk();
    return { ok: true, user: this.toPublicUser(found) };
  }

  sendAdminMessage(
    idOrEmail: string,
    input: { title: unknown; body: unknown; senderName?: string; ip?: string; actorId?: string }
  ):
    | { ok: true; user: PublicUser; message: AdminDirectMessage }
    | { ok: false; status: number; error: string } {
    this.syncFromDiskIfUpdated();
    const found = this.findInternalUser(idOrEmail);
    if (!found) {
      return { ok: false, status: 404, error: 'Target user account not found.' };
    }
    const title =
      typeof input.title === 'string' && input.title.trim()
        ? input.title.trim().slice(0, 120)
        : 'Message from ClipStudio Administrator';
    const body = typeof input.body === 'string' ? input.body.trim() : '';
    if (body.length < 2 || body.length > 2000) {
      return {
        ok: false,
        status: 400,
        error: 'Message body must be between 2 and 2000 characters.',
      };
    }
    const msg: AdminDirectMessage = {
      id: `adm_${crypto.randomBytes(5).toString('hex')}`,
      title,
      body,
      senderName: (input.senderName || 'Administrator').trim(),
      createdAt: Date.now(),
      read: false,
    };
    const existing = Array.isArray(found.messages) ? found.messages : [];
    found.messages = [msg, ...existing].slice(0, 30);

    this.pushSecurityLogInternal({
      userId: found.id,
      email: found.email,
      event: 'admin_message',
      ip: input.ip,
      detail: `Direct message sent: "${title}"`,
    });
    this.saveToDisk();
    return { ok: true, user: this.toPublicUser(found), message: msg };
  }

  markUserMessagesRead(userId: string, messageId?: string): PublicUser | null {
    this.syncFromDiskIfUpdated();
    const found = this.users.find((u) => u.id === userId);
    if (!found) return null;
    if (Array.isArray(found.messages)) {
      let changed = false;
      for (const m of found.messages) {
        if (!messageId || m.id === messageId) {
          if (!m.read) {
            m.read = true;
            changed = true;
          }
        }
      }
      if (changed) {
        this.saveToDisk();
      }
    }
    return this.toPublicUser(found);
  }

  revokeUserSessions(
    idOrEmail: string,
    meta?: { ip?: string; actorId?: string }
  ): { ok: true; revokedCount: number; user: PublicUser } | { ok: false; error: string } {
    this.syncFromDiskIfUpdated();
    const found = this.findInternalUser(idOrEmail);
    if (!found) {
      return { ok: false, error: 'User account not found.' };
    }
    let revokedCount = 0;
    for (const [tok, sess] of this.sessions.entries()) {
      if (sess.userId === found.id) {
        this.sessions.delete(tok);
        revokedCount += 1;
      }
    }
    this.pushSecurityLogInternal({
      userId: found.id,
      email: found.email,
      event: 'session_revoke',
      ip: meta?.ip,
      detail: `Revoked ${revokedCount} active session(s)${meta?.actorId ? ` by ${meta.actorId}` : ''}`,
    });
    this.saveToDisk();
    return { ok: true, revokedCount, user: this.toPublicUser(found) };
  }

  resetUserStats(
    idOrEmail: string,
    meta?: { ip?: string; actorId?: string }
  ): { ok: true; user: PublicUser } | { ok: false; error: string } {
    this.syncFromDiskIfUpdated();
    const found = this.findInternalUser(idOrEmail);
    if (!found) {
      return { ok: false, error: 'User account not found.' };
    }
    found.uploadsCount = 0;
    found.exportsCount = 0;
    this.pushSecurityLogInternal({
      userId: found.id,
      email: found.email,
      event: 'stats_reset',
      ip: meta?.ip,
      detail: `Upload & export counters reset to 0${meta?.actorId ? ` by ${meta.actorId}` : ''}`,
    });
    this.saveToDisk();
    return { ok: true, user: this.toPublicUser(found) };
  }

  deleteUser(
    idOrEmail: string,
    meta?: { ip?: string; actorId?: string }
  ): { ok: true; deletedId: string } | { ok: false; error: string } {
    this.syncFromDiskIfUpdated();
    const found = this.findInternalUser(idOrEmail);
    if (!found) {
      return { ok: false, error: 'User account not found.' };
    }
    for (const [tok, sess] of this.sessions.entries()) {
      if (sess.userId === found.id) {
        this.sessions.delete(tok);
      }
    }
    this.users = this.users.filter((u) => u.id !== found.id);
    this.pushSecurityLogInternal({
      userId: found.id,
      email: found.email,
      event: 'account_delete',
      ip: meta?.ip,
      detail: `Account ${found.id} (${found.email}) deleted${meta?.actorId ? ` by ${meta.actorId}` : ''}`,
    });
    this.saveToDisk();
    return { ok: true, deletedId: found.id };
  }

  touchUserActivity(userId: string, ip?: string): void {
    this.syncFromDiskIfUpdated();
    const found = this.users.find((u) => u.id === userId);
    if (!found) return;
    found.lastActiveAt = Date.now();
    if (ip && ip !== 'unknown') {
      found.lastIp = ip;
    }
    this.saveToDisk();
  }

  incrementUserStat(userId: string, field: 'uploads' | 'exports', ip?: string): void {
    this.syncFromDiskIfUpdated();
    const found = this.users.find((u) => u.id === userId);
    if (!found) return;
    if (field === 'uploads') {
      found.uploadsCount = (found.uploadsCount || 0) + 1;
    } else {
      found.exportsCount = (found.exportsCount || 0) + 1;
    }
    found.lastActiveAt = Date.now();
    if (ip && ip !== 'unknown') {
      found.lastIp = ip;
    }
    this.pushSecurityLogInternal({
      userId: found.id,
      email: found.email,
      event: field === 'uploads' ? 'upload' : 'export',
      ip,
      detail: field === 'uploads' ? 'Clip uploaded to studio' : 'Clip rendered and exported',
    });
    this.saveToDisk();
  }

  register(input: {
    name: unknown;
    email: unknown;
    password: unknown;
    ip?: string;
    userAgent?: string;
  }):
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; error: string } {
    this.syncFromDiskIfUpdated();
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

    const now = Date.now();
    const { salt, hash } = hashPassword(validated.password);
    const record: StoredUserRecord = {
      id: this.generateAccountId(),
      name: validated.name,
      email: validated.email,
      createdAt: now,
      role: 'user',
      lastActiveAt: now,
      uploadsCount: 0,
      exportsCount: 0,
      banned: false,
      ...(input.ip ? { lastIp: input.ip } : {}),
      messages: [],
      passwordSalt: salt,
      passwordHash: hash,
    };
    this.users.push(record);
    this.pushSecurityLogInternal({
      userId: record.id,
      email: record.email,
      event: 'register',
      ip: input.ip,
      userAgent: input.userAgent,
      detail: `Registered account ${record.id}`,
    });
    this.saveToDisk();

    const token = this.createSession(record.id);
    return { ok: true, user: this.toPublicUser(record), token };
  }

  async registerAsync(input: {
    name: unknown;
    email: unknown;
    password: unknown;
    ip?: string;
    userAgent?: string;
  }): Promise<
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; error: string }
  > {
    this.syncFromDiskIfUpdated();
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
    this.syncFromDiskIfUpdated();
    if (this.users.some((u) => u.email === validated.email)) {
      return {
        ok: false,
        status: 409,
        error: 'An account with this email already exists. Please sign in instead.',
      };
    }

    const now = Date.now();
    const record: StoredUserRecord = {
      id: this.generateAccountId(),
      name: validated.name,
      email: validated.email,
      createdAt: now,
      role: 'user',
      lastActiveAt: now,
      uploadsCount: 0,
      exportsCount: 0,
      banned: false,
      ...(input.ip ? { lastIp: input.ip } : {}),
      messages: [],
      passwordSalt: salt,
      passwordHash: hash,
    };
    this.users.push(record);
    this.pushSecurityLogInternal({
      userId: record.id,
      email: record.email,
      event: 'register',
      ip: input.ip,
      userAgent: input.userAgent,
      detail: `Registered account ${record.id}`,
    });
    await this.saveToDiskAsync();

    const token = this.createSession(record.id);
    return { ok: true, user: this.toPublicUser(record), token };
  }

  async registerVerifiedAccount(input: {
    name: string;
    email: string;
    passwordSalt: string;
    passwordHash: string;
    ip?: string;
    userAgent?: string;
  }): Promise<
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; error: string }
  > {
    this.syncFromDiskIfUpdated();
    const email = normalizeEmail(input.email);
    const name = input.name.trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!EMAIL_REGEX.test(email) || name.length < 2 || !input.passwordSalt || !input.passwordHash) {
      return { ok: false, status: 400, error: 'Invalid verified registration payload.' };
    }
    if (this.users.some((u) => u.email === email)) {
      return {
        ok: false,
        status: 409,
        error: 'An account with this email already exists. Please sign in instead.',
      };
    }

    const now = Date.now();
    const record: StoredUserRecord = {
      id: this.generateAccountId(),
      name,
      email,
      createdAt: now,
      role: 'user',
      emailVerified: true,
      authProvider: 'password',
      lastActiveAt: now,
      uploadsCount: 0,
      exportsCount: 0,
      banned: false,
      ...(input.ip ? { lastIp: input.ip } : {}),
      messages: [],
      passwordSalt: input.passwordSalt,
      passwordHash: input.passwordHash,
    };
    this.users.push(record);
    this.pushSecurityLogInternal({
      userId: record.id,
      email: record.email,
      event: 'register',
      ip: input.ip,
      userAgent: input.userAgent,
      detail: `Registered email-verified account ${record.id}`,
    });
    await this.saveToDiskAsync();

    const token = this.createSession(record.id);
    return { ok: true, user: this.toPublicUser(record), token };
  }

  async loginOrRegisterGoogleUser(input: {
    name: string;
    email: string;
    googleSub: string;
    ip?: string;
    userAgent?: string;
  }): Promise<
    | { ok: true; user: PublicUser; token: string; isNewUser: boolean }
    | { ok: false; status: number; error: string }
  > {
    this.syncFromDiskIfUpdated();
    const email = normalizeEmail(input.email);
    const googleSub = String(input.googleSub || '').trim();
    if (!EMAIL_REGEX.test(email) || !googleSub) {
      return { ok: false, status: 400, error: 'Google account did not return a verified email.' };
    }

    const existing = this.users.find(
      (u) => (u.googleSub && u.googleSub === googleSub) || u.email === email
    );

    if (existing) {
      if (existing.banned) {
        this.pushSecurityLogInternal({
          userId: existing.id,
          email: existing.email,
          event: 'login_blocked',
          ip: input.ip,
          userAgent: input.userAgent,
          detail: `Banned account attempted Google sign-in (${existing.banReason || 'suspended'})`,
        });
        await this.saveToDiskAsync();
        return {
          ok: false,
          status: 403,
          error: existing.banReason
            ? `Account suspended by administrator: ${existing.banReason}`
            : 'Your account has been suspended by an administrator.',
        };
      }

      this.clearLoginFailures(existing.email);
      existing.lastActiveAt = Date.now();
      existing.emailVerified = true;
      if (!existing.googleSub) {
        existing.googleSub = googleSub;
      }
      if (input.ip && input.ip !== 'unknown') {
        existing.lastIp = input.ip;
      }
      this.pushSecurityLogInternal({
        userId: existing.id,
        email: existing.email,
        event: 'google_login',
        ip: input.ip,
        userAgent: input.userAgent,
        detail: 'Signed in with Google',
      });
      await this.saveToDiskAsync();

      const token = this.createSession(existing.id);
      return { ok: true, user: this.toPublicUser(existing), token, isNewUser: false };
    }

    const cleanName =
      (input.name || email.split('@')[0] || 'Creator')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 60) || 'Creator';
    const randomPassword = crypto.randomBytes(32).toString('hex');
    const { salt, hash } = await hashPasswordAsync(randomPassword);
    const now = Date.now();

    const record: StoredUserRecord = {
      id: this.generateAccountId(),
      name: cleanName.length >= 2 ? cleanName : `${cleanName} User`,
      email,
      createdAt: now,
      role: 'user',
      emailVerified: true,
      authProvider: 'google',
      googleSub,
      lastActiveAt: now,
      uploadsCount: 0,
      exportsCount: 0,
      banned: false,
      ...(input.ip ? { lastIp: input.ip } : {}),
      messages: [],
      passwordSalt: salt,
      passwordHash: hash,
    };

    this.users.push(record);
    this.pushSecurityLogInternal({
      userId: record.id,
      email: record.email,
      event: 'google_login',
      ip: input.ip,
      userAgent: input.userAgent,
      detail: `Created account ${record.id} via Google Sign-In`,
    });
    await this.saveToDiskAsync();

    const token = this.createSession(record.id);
    return { ok: true, user: this.toPublicUser(record), token, isNewUser: true };
  }

  login(input: {
    email: unknown;
    password: unknown;
    ip?: string;
    userAgent?: string;
  }):
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; error: string } {
    this.syncFromDiskIfUpdated();
    const validated = validateLoginInput(input);
    if (!validated.ok) {
      return { ok: false, status: 400, error: validated.error };
    }

    const lock = this.checkBruteForceLock(validated.email);
    if (lock.locked) {
      this.pushSecurityLogInternal({
        email: validated.email,
        event: 'login_blocked',
        ip: input.ip,
        userAgent: input.userAgent,
        detail: `Temporary brute-force lockout (${lock.retryAfterSec}s remaining)`,
      });
      this.saveToDisk();
      return {
        ok: false,
        status: 429,
        error: `Too many failed sign-in attempts. Please wait ${lock.retryAfterSec} seconds and try again.`,
      };
    }

    const found = this.users.find((u) => u.email === validated.email);
    if (!found || !verifyPassword(validated.password, found.passwordSalt, found.passwordHash)) {
      const triggeredLock = this.recordLoginFailure(validated.email);
      this.pushSecurityLogInternal({
        userId: found?.id,
        email: validated.email,
        event: triggeredLock ? 'login_blocked' : 'login_failed',
        ip: input.ip,
        userAgent: input.userAgent,
        detail: triggeredLock
          ? 'Incorrect password triggered temporary account protection lock'
          : 'Incorrect email or password attempt',
      });
      this.saveToDisk();
      return { ok: false, status: 401, error: 'Incorrect email or password.' };
    }

    if (found.banned) {
      this.pushSecurityLogInternal({
        userId: found.id,
        email: found.email,
        event: 'login_blocked',
        ip: input.ip,
        userAgent: input.userAgent,
        detail: `Banned account attempted login (${found.banReason || 'suspended'})`,
      });
      this.saveToDisk();
      return {
        ok: false,
        status: 403,
        error: found.banReason
          ? `Account suspended by administrator: ${found.banReason}`
          : 'Your account has been suspended by an administrator.',
      };
    }

    this.clearLoginFailures(validated.email);
    found.lastActiveAt = Date.now();
    if (input.ip && input.ip !== 'unknown') {
      found.lastIp = input.ip;
    }
    this.pushSecurityLogInternal({
      userId: found.id,
      email: found.email,
      event: 'login_success',
      ip: input.ip,
      userAgent: input.userAgent,
      detail: 'Signed in successfully',
    });
    this.saveToDisk();

    const token = this.createSession(found.id);
    return { ok: true, user: this.toPublicUser(found), token };
  }

  async loginAsync(input: {
    email: unknown;
    password: unknown;
    ip?: string;
    userAgent?: string;
  }): Promise<
    | { ok: true; user: PublicUser; token: string }
    | { ok: false; status: number; error: string }
  > {
    this.syncFromDiskIfUpdated();
    const validated = validateLoginInput(input);
    if (!validated.ok) {
      return { ok: false, status: 400, error: validated.error };
    }

    const lock = this.checkBruteForceLock(validated.email);
    if (lock.locked) {
      this.pushSecurityLogInternal({
        email: validated.email,
        event: 'login_blocked',
        ip: input.ip,
        userAgent: input.userAgent,
        detail: `Temporary brute-force lockout (${lock.retryAfterSec}s remaining)`,
      });
      await this.saveToDiskAsync();
      return {
        ok: false,
        status: 429,
        error: `Too many failed sign-in attempts. Please wait ${lock.retryAfterSec} seconds and try again.`,
      };
    }

    const found = this.users.find((u) => u.email === validated.email);
    if (
      !found ||
      !(await verifyPasswordAsync(validated.password, found.passwordSalt, found.passwordHash))
    ) {
      const triggeredLock = this.recordLoginFailure(validated.email);
      this.pushSecurityLogInternal({
        userId: found?.id,
        email: validated.email,
        event: triggeredLock ? 'login_blocked' : 'login_failed',
        ip: input.ip,
        userAgent: input.userAgent,
        detail: triggeredLock
          ? 'Incorrect password triggered temporary account protection lock'
          : 'Incorrect email or password attempt',
      });
      await this.saveToDiskAsync();
      return { ok: false, status: 401, error: 'Incorrect email or password.' };
    }

    if (found.banned) {
      this.pushSecurityLogInternal({
        userId: found.id,
        email: found.email,
        event: 'login_blocked',
        ip: input.ip,
        userAgent: input.userAgent,
        detail: `Banned account attempted login (${found.banReason || 'suspended'})`,
      });
      await this.saveToDiskAsync();
      return {
        ok: false,
        status: 403,
        error: found.banReason
          ? `Account suspended by administrator: ${found.banReason}`
          : 'Your account has been suspended by an administrator.',
      };
    }

    this.clearLoginFailures(validated.email);
    found.lastActiveAt = Date.now();
    if (input.ip && input.ip !== 'unknown') {
      found.lastIp = input.ip;
    }
    this.pushSecurityLogInternal({
      userId: found.id,
      email: found.email,
      event: 'login_success',
      ip: input.ip,
      userAgent: input.userAgent,
      detail: 'Signed in successfully',
    });
    await this.saveToDiskAsync();

    const token = this.createSession(found.id);
    return { ok: true, user: this.toPublicUser(found), token };
  }

  verifySession(token: string | undefined | null): PublicUser | null {
    this.syncFromDiskIfUpdated();
    if (!token || typeof token !== 'string') return null;
    const cleaned = token.trim();
    const rec = this.sessions.get(cleaned);
    if (!rec) return null;
    if (rec.expiresAt <= Date.now()) {
      this.sessions.delete(cleaned);
      return null;
    }
    const user = this.users.find((u) => u.id === rec.userId);
    if (!user || user.banned) {
      this.sessions.delete(cleaned);
      return null;
    }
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
