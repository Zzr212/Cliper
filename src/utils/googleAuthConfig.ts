import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const GOOGLE_STATE_COOKIE_NAME = 'cs_google_oauth_nonce';
export const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
export const GOOGLE_CALLBACK_PATH = '/auth/google/callback';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const TICKET_TTL_MS = 60 * 1000;
const MAX_PENDING_TICKETS = 1000;
const ADMIN_SETUP_TTL_MS = 15 * 60 * 1000;

interface EncryptedConfigEnvelope {
  version: 1;
  alg: 'aes-256-gcm';
  iv: string;
  tag: string;
  ciphertext: string;
}

export interface StoredGoogleOAuthConfig {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  updatedAt?: number;
  updatedBy?: string;
}

export interface ResolvedGoogleOAuthConfig {
  enabled: boolean;
  configured: boolean;
  source: 'admin' | 'env' | 'none';
  clientId: string;
  clientSecret: string;
  clientIdMasked: string;
  updatedAt?: number;
  updatedBy?: string;
}

export interface PendingGoogleState {
  nonceHash: string;
  codeVerifier: string;
  redirectUri: string;
  expiresAt: number;
}

export interface PendingGoogleLoginTicket {
  userId: string;
  sessionToken: string;
  expiresAt: number;
}

export interface AdminSetupUnlockSession {
  token: string;
  adminUserId: string;
  expiresAt: number;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function sha256Base64Url(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('base64url');
}

export function maskClientId(clientId: string): string {
  const clean = clientId.trim();
  if (!clean) return '';
  if (clean.length <= 16) return `${clean.slice(0, 4)}••••`;
  return `${clean.slice(0, 12)}••••••${clean.slice(-12)}`;
}

export function resolveGoogleRedirectUri(options?: {
  envAppUrl?: string;
  requestOrigin?: string;
}): string {
  const rawAppUrl = (options?.envAppUrl ?? process.env['APP_URL'] ?? '').trim();
  if (rawAppUrl) {
    return `${rawAppUrl.replace(/\/+$/, '')}${GOOGLE_CALLBACK_PATH}`;
  }
  const reqOrigin = (options?.requestOrigin ?? '').trim();
  if (reqOrigin && /^https?:\/\/[^/\s]+$/i.test(reqOrigin)) {
    return `${reqOrigin.replace(/\/+$/, '')}${GOOGLE_CALLBACK_PATH}`;
  }
  return `http://localhost:3000${GOOGLE_CALLBACK_PATH}`;
}

export function buildRecommendedRedirectUris(currentOrigin?: string): string[] {
  const set = new Set<string>();
  const envUrl = (process.env['APP_URL'] || '').trim().replace(/\/+$/, '');
  if (envUrl) set.add(`${envUrl}${GOOGLE_CALLBACK_PATH}`);
  set.add(`https://clipperbalkan.com${GOOGLE_CALLBACK_PATH}`);
  set.add(`https://www.clipperbalkan.com${GOOGLE_CALLBACK_PATH}`);
  if (currentOrigin && /^https?:\/\/[^/\s]+$/i.test(currentOrigin.trim())) {
    set.add(`${currentOrigin.trim().replace(/\/+$/, '')}${GOOGLE_CALLBACK_PATH}`);
  }
  return Array.from(set);
}

export function renderGoogleOAuthCallbackHtml(
  params: { success: true; ticket: string } | { success: false; error: string }
): string {
  const payload = params.success
    ? { type: 'OAUTH_AUTH_SUCCESS', ticket: params.ticket }
    : { type: 'OAUTH_AUTH_ERROR', error: params.error || 'Google sign-in failed.' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = params.success
    ? 'Signed in with Google. Returning to ClipStudio...'
    : 'Google sign-in could not be completed. You can close this window and try again.';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>ClipStudio — Google Sign-In</title>
  </head>
  <body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#F5F5F7;color:#1D1D1F;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
    <div>
      <p style="font-size:15px;font-weight:600;margin:0;">${statusText}</p>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(msg, window.location.origin);
            window.close();
            return;
          }
        } catch (e) {}
        window.location.href = '/';
      })();
    </script>
  </body>
</html>`;
}

function resolveEncryptionKey(workDir: string, envSecret?: string): Buffer {
  const cleanedEnv = envSecret?.trim();
  if (cleanedEnv && cleanedEnv.length >= 16) {
    return crypto.createHash('sha256').update(`google-oauth:${cleanedEnv}`, 'utf8').digest();
  }
  fs.mkdirSync(workDir, { recursive: true });
  const keyFile = path.join(workDir, '.db-master.key');
  if (fs.existsSync(keyFile)) {
    const existing = fs.readFileSync(keyFile, 'utf8').trim();
    if (/^[a-f0-9]{64}$/i.test(existing)) {
      return crypto
        .createHash('sha256')
        .update(`google-oauth:${existing}`, 'utf8')
        .digest();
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
  return crypto
    .createHash('sha256')
    .update(`google-oauth:${generated.toString('hex')}`, 'utf8')
    .digest();
}

export class GoogleOAuthConfigStore {
  private readonly filePath: string;
  private readonly key: Buffer;
  private stored: StoredGoogleOAuthConfig | null = null;
  private readonly pendingStates = new Map<string, PendingGoogleState>();
  private readonly pendingTickets = new Map<string, PendingGoogleLoginTicket>();
  private readonly adminUnlockSessions = new Map<string, AdminSetupUnlockSession>();

  constructor(options: { workDir: string; secretKey?: string }) {
    const resolvedDir = path.resolve(options.workDir);
    fs.mkdirSync(resolvedDir, { recursive: true });
    this.filePath = path.join(resolvedDir, 'google-oauth.enc.json');
    this.key = resolveEncryptionKey(resolvedDir, options.secretKey);
    this.loadFromDisk();
  }

  get configPath(): string {
    return this.filePath;
  }

  private loadFromDisk(): void {
    if (!fs.existsSync(this.filePath)) {
      this.stored = null;
      return;
    }
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<EncryptedConfigEnvelope>;
      if (
        parsed.version !== 1 ||
        parsed.alg !== 'aes-256-gcm' ||
        typeof parsed.iv !== 'string' ||
        typeof parsed.tag !== 'string' ||
        typeof parsed.ciphertext !== 'string'
      ) {
        this.stored = null;
        return;
      }
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        this.key,
        Buffer.from(parsed.iv, 'base64')
      );
      decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
      const plaintext = Buffer.concat([
        decipher.update(Buffer.from(parsed.ciphertext, 'base64')),
        decipher.final(),
      ]).toString('utf8');
      const data = JSON.parse(plaintext) as Partial<StoredGoogleOAuthConfig>;
      this.stored = {
        enabled: Boolean(data.enabled),
        clientId: typeof data.clientId === 'string' ? data.clientId.trim() : '',
        clientSecret: typeof data.clientSecret === 'string' ? data.clientSecret.trim() : '',
        ...(data.updatedAt ? { updatedAt: Number(data.updatedAt) } : {}),
        ...(data.updatedBy ? { updatedBy: String(data.updatedBy) } : {}),
      };
    } catch {
      this.stored = null;
    }
  }

  private saveToDisk(config: StoredGoogleOAuthConfig): void {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify(config), 'utf8'),
      cipher.final(),
    ]);
    const envelope: EncryptedConfigEnvelope = {
      version: 1,
      alg: 'aes-256-gcm',
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      ciphertext: ciphertext.toString('base64'),
    };
    const tmpPath = `${this.filePath}.tmp-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    fs.writeFileSync(tmpPath, JSON.stringify(envelope), { mode: 0o600 });
    fs.renameSync(tmpPath, this.filePath);
    try {
      fs.chmodSync(this.filePath, 0o600);
    } catch {
      // Ignore chmod failure
    }
    this.stored = config;
  }

  resolve(env: Record<string, string | undefined> = process.env): ResolvedGoogleOAuthConfig {
    const envClientId = (env['GOOGLE_CLIENT_ID'] || '').trim();
    const envClientSecret = (env['GOOGLE_CLIENT_SECRET'] || '').trim();

    if (this.stored && (this.stored.clientId || this.stored.clientSecret)) {
      const clientId = this.stored.clientId || envClientId;
      const clientSecret = this.stored.clientSecret || envClientSecret;
      const configured = Boolean(clientId && clientSecret);
      return {
        enabled: Boolean(this.stored.enabled && configured),
        configured,
        source: 'admin',
        clientId,
        clientSecret,
        clientIdMasked: maskClientId(clientId),
        updatedAt: this.stored.updatedAt,
        updatedBy: this.stored.updatedBy,
      };
    }

    if (envClientId && envClientSecret) {
      const explicitlyDisabled = this.stored ? this.stored.enabled === false : false;
      return {
        enabled: !explicitlyDisabled,
        configured: true,
        source: 'env',
        clientId: envClientId,
        clientSecret: envClientSecret,
        clientIdMasked: maskClientId(envClientId),
        updatedAt: this.stored?.updatedAt,
        updatedBy: this.stored?.updatedBy,
      };
    }

    return {
      enabled: false,
      configured: false,
      source: 'none',
      clientId: '',
      clientSecret: '',
      clientIdMasked: '',
    };
  }

  saveAdminConfig(
    input: {
      enabled: boolean;
      clientId?: string;
      clientSecret?: string;
      updatedBy: string;
    },
    env: Record<string, string | undefined> = process.env
  ): { ok: true; resolved: ResolvedGoogleOAuthConfig } | { ok: false; error: string } {
    const current = this.resolve(env);
    const nextClientId =
      typeof input.clientId === 'string' && input.clientId.trim()
        ? input.clientId.trim()
        : current.clientId;
    const nextClientSecret =
      typeof input.clientSecret === 'string' && input.clientSecret.trim()
        ? input.clientSecret.trim()
        : current.clientSecret;

    if (input.enabled) {
      if (!nextClientId || nextClientId.length < 10 || /\s/.test(nextClientId)) {
        return {
          ok: false,
          error: 'Please enter a valid Google OAuth Client ID (ends with .apps.googleusercontent.com).',
        };
      }
      if (!nextClientSecret || nextClientSecret.length < 8 || /\s/.test(nextClientSecret)) {
        return {
          ok: false,
          error: 'Please enter a valid Google OAuth Client Secret.',
        };
      }
    }

    this.saveToDisk({
      enabled: Boolean(input.enabled),
      clientId: nextClientId,
      clientSecret: nextClientSecret,
      updatedAt: Date.now(),
      updatedBy: input.updatedBy,
    });

    return { ok: true, resolved: this.resolve(env) };
  }

  // ── Admin Setup Email-Verified Unlock Sessions ──
  createAdminSetupUnlock(adminUserId: string, now = Date.now()): AdminSetupUnlockSession {
    for (const [tok, rec] of this.adminUnlockSessions.entries()) {
      if (rec.expiresAt <= now || rec.adminUserId === adminUserId) {
        this.adminUnlockSessions.delete(tok);
      }
    }
    const token = `gsetup_${crypto.randomBytes(24).toString('base64url')}`;
    const session: AdminSetupUnlockSession = {
      token,
      adminUserId,
      expiresAt: now + ADMIN_SETUP_TTL_MS,
    };
    this.adminUnlockSessions.set(token, session);
    return session;
  }

  verifyAdminSetupUnlock(
    token: string | undefined,
    adminUserId: string,
    now = Date.now()
  ): AdminSetupUnlockSession | null {
    if (!token) return null;
    const rec = this.adminUnlockSessions.get(token.trim());
    if (!rec) return null;
    if (rec.expiresAt <= now) {
      this.adminUnlockSessions.delete(token.trim());
      return null;
    }
    if (rec.adminUserId !== adminUserId) return null;
    return rec;
  }

  getActiveAdminUnlock(adminUserId: string, now = Date.now()): AdminSetupUnlockSession | null {
    for (const [tok, rec] of this.adminUnlockSessions.entries()) {
      if (rec.expiresAt <= now) {
        this.adminUnlockSessions.delete(tok);
        continue;
      }
      if (rec.adminUserId === adminUserId) return rec;
    }
    return null;
  }

  // ── Browser-Bound OAuth State + PKCE ──
  createOAuthState(redirectUri: string, now = Date.now()): {
    state: string;
    nonce: string;
    codeChallenge: string;
  } {
    for (const [key, entry] of this.pendingStates.entries()) {
      if (entry.expiresAt <= now) this.pendingStates.delete(key);
    }
    while (this.pendingStates.size >= MAX_PENDING_STATES) {
      const oldest = this.pendingStates.keys().next().value;
      if (!oldest) break;
      this.pendingStates.delete(oldest);
    }

    const state = crypto.randomBytes(32).toString('hex');
    const nonce = crypto.randomBytes(32).toString('hex');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = sha256Base64Url(codeVerifier);

    this.pendingStates.set(state, {
      nonceHash: sha256Hex(nonce),
      codeVerifier,
      redirectUri,
      expiresAt: now + STATE_TTL_MS,
    });

    return { state, nonce, codeChallenge };
  }

  consumeOAuthState(
    incomingState: string | undefined,
    cookieNonce: string | undefined,
    now = Date.now()
  ): { codeVerifier: string; redirectUri: string } | null {
    if (!incomingState || !cookieNonce) return null;
    const entry = this.pendingStates.get(incomingState);
    if (!entry) return null;
    this.pendingStates.delete(incomingState); // Single-use
    if (entry.expiresAt <= now) return null;

    const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
    const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
    if (
      expectedBuf.length !== actualBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, actualBuf)
    ) {
      return null;
    }
    return {
      codeVerifier: entry.codeVerifier,
      redirectUri: entry.redirectUri,
    };
  }

  // ── Single-Use Short-Lived Login Exchange Tickets (for popup -> opener) ──
  createLoginTicket(userId: string, sessionToken: string, now = Date.now()): string {
    for (const [key, entry] of this.pendingTickets.entries()) {
      if (entry.expiresAt <= now) this.pendingTickets.delete(key);
    }
    while (this.pendingTickets.size >= MAX_PENDING_TICKETS) {
      const oldest = this.pendingTickets.keys().next().value;
      if (!oldest) break;
      this.pendingTickets.delete(oldest);
    }
    const ticket = `gtkt_${crypto.randomBytes(24).toString('base64url')}`;
    this.pendingTickets.set(ticket, {
      userId,
      sessionToken,
      expiresAt: now + TICKET_TTL_MS,
    });
    return ticket;
  }

  consumeLoginTicket(
    ticket: string | undefined,
    now = Date.now()
  ): { userId: string; sessionToken: string } | null {
    if (!ticket) return null;
    const entry = this.pendingTickets.get(ticket.trim());
    if (!entry) return null;
    this.pendingTickets.delete(ticket.trim()); // Single-use
    if (entry.expiresAt <= now) return null;
    return { userId: entry.userId, sessionToken: entry.sessionToken };
  }
}
