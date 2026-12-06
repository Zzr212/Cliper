import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AdminDailyStat,
  AdminOverviewData,
  AdminVisitorEntry,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketMessage,
  SupportTicketStatus,
  VisitorTimelineEvent,
} from '../types/studio';

interface EncryptedFileEnvelope {
  version: 1;
  alg: 'aes-256-gcm';
  iv: string;
  tag: string;
  ciphertext: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeIpAddress(rawIp?: string | null): string {
  if (!rawIp || typeof rawIp !== 'string') return 'unknown';
  const first = rawIp.split(',')[0]?.trim() || 'unknown';
  if (first.startsWith('::ffff:')) {
    return first.slice(7);
  }
  if (first === '::1') {
    return '127.0.0.1';
  }
  return first.slice(0, 64);
}

function resolveSharedMasterKey(workDir: string, envSecret?: string): Buffer {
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
    // Ignore on platforms without chmod
  }
  return generated;
}

function writeEncryptedJsonAtomic(filePath: string, key: Buffer, data: unknown): void {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(data);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const envelope: EncryptedFileEnvelope = {
    version: 1,
    alg: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
  const tmp = `${filePath}.tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  fs.writeFileSync(tmp, JSON.stringify(envelope), { mode: 0o600 });
  fs.renameSync(tmp, filePath);
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Ignore
  }
}

function readEncryptedJson<T>(filePath: string, key: Buffer): T | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<EncryptedFileEnvelope>;
    if (
      parsed.version !== 1 ||
      parsed.alg !== 'aes-256-gcm' ||
      typeof parsed.iv !== 'string' ||
      typeof parsed.tag !== 'string' ||
      typeof parsed.ciphertext !== 'string'
    ) {
      return null;
    }
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(parsed.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(parsed.ciphertext, 'base64')),
      decipher.final(),
    ]).toString('utf8');
    return JSON.parse(decrypted) as T;
  } catch {
    return null;
  }
}

export const SUPPORT_CATEGORIES: SupportTicketCategory[] = [
  'bug',
  'account',
  'feature',
  'billing',
  'other',
];

export const SUPPORT_STATUSES: SupportTicketStatus[] = ['open', 'answered', 'closed'];

export function sanitizeSupportTicketInput(input: {
  name: unknown;
  email: unknown;
  category: unknown;
  subject: unknown;
  message: unknown;
}):
  | {
      ok: true;
      name: string;
      email: string;
      category: SupportTicketCategory;
      subject: string;
      message: string;
    }
  | { ok: false; error: string } {
  const name = typeof input.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const rawCat = typeof input.category === 'string' ? input.category.trim().toLowerCase() : 'other';
  const category: SupportTicketCategory = SUPPORT_CATEGORIES.includes(
    rawCat as SupportTicketCategory
  )
    ? (rawCat as SupportTicketCategory)
    : 'other';
  const subject = typeof input.subject === 'string' ? input.subject.trim().replace(/\s+/g, ' ') : '';
  const message = typeof input.message === 'string' ? input.message.trim() : '';

  if (name.length < 2 || name.length > 80) {
    return { ok: false, error: 'Please enter your name (2 to 80 characters).' };
  }
  if (!EMAIL_REGEX.test(email) || email.length > 160) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (subject.length < 3 || subject.length > 140) {
    return { ok: false, error: 'Please enter a subject (3 to 140 characters).' };
  }
  if (message.length < 8 || message.length > 2500) {
    return { ok: false, error: 'Please write a clear message (8 to 2500 characters).' };
  }
  return { ok: true, name, email, category, subject, message };
}

export class EncryptedSupportStore {
  private readonly dbPath: string;
  private readonly key: Buffer;
  private tickets: SupportTicket[] = [];
  private loadedMtimeMs = 0;

  constructor(options: { workDir: string; secretKey?: string }) {
    const resolvedDir = path.resolve(options.workDir);
    fs.mkdirSync(resolvedDir, { recursive: true });
    this.dbPath = path.join(resolvedDir, 'support-tickets.enc.db');
    this.key = resolveSharedMasterKey(resolvedDir, options.secretKey);
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!fs.existsSync(this.dbPath)) {
      this.tickets = [];
      this.loadedMtimeMs = 0;
      return;
    }
    try {
      const stat = fs.statSync(this.dbPath);
      this.loadedMtimeMs = stat.mtimeMs;
    } catch {
      this.loadedMtimeMs = 0;
    }
    const data = readEncryptedJson<{ tickets?: SupportTicket[] }>(this.dbPath, this.key);
    this.tickets = Array.isArray(data?.tickets) ? data.tickets : [];
  }

  private syncIfUpdated(): void {
    try {
      if (!fs.existsSync(this.dbPath)) return;
      const stat = fs.statSync(this.dbPath);
      if (stat.mtimeMs !== this.loadedMtimeMs) {
        this.loadFromDisk();
      }
    } catch {
      // Ignore
    }
  }

  private save(): void {
    writeEncryptedJsonAtomic(this.dbPath, this.key, { tickets: this.tickets });
    try {
      this.loadedMtimeMs = fs.statSync(this.dbPath).mtimeMs;
    } catch {
      // Ignore
    }
  }

  private nextTicketId(): string {
    const num = 1001 + this.tickets.length;
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    return `TKT-${num}-${suffix}`;
  }

  createTicket(input: {
    userId?: string;
    name: unknown;
    email: unknown;
    category: unknown;
    subject: unknown;
    message: unknown;
  }): { ok: true; ticket: SupportTicket } | { ok: false; status: number; error: string } {
    this.syncIfUpdated();
    const validated = sanitizeSupportTicketInput(input);
    if (!validated.ok) {
      return { ok: false, status: 400, error: validated.error };
    }
    const now = Date.now();
    const firstMsg: SupportTicketMessage = {
      id: `msg_${crypto.randomBytes(6).toString('hex')}`,
      senderRole: 'user',
      senderName: validated.name,
      body: validated.message,
      createdAt: now,
    };
    const ticket: SupportTicket = {
      id: this.nextTicketId(),
      ...(input.userId ? { userId: input.userId } : {}),
      name: validated.name,
      email: validated.email,
      category: validated.category,
      subject: validated.subject,
      status: 'open',
      createdAt: now,
      updatedAt: now,
      messages: [firstMsg],
    };
    this.tickets.unshift(ticket);
    this.save();
    return { ok: true, ticket };
  }

  listAllTickets(): SupportTicket[] {
    this.syncIfUpdated();
    return [...this.tickets].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  listTicketsForUser(userId: string, email: string): SupportTicket[] {
    this.syncIfUpdated();
    const normEmail = email.trim().toLowerCase();
    return this.tickets
      .filter((t) => (t.userId && t.userId === userId) || t.email === normEmail)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  lookupGuestTicket(ticketId: string, email: string): SupportTicket | null {
    this.syncIfUpdated();
    const cleanId = ticketId.trim().toUpperCase();
    const normEmail = email.trim().toLowerCase();
    if (!cleanId || !normEmail) return null;
    return (
      this.tickets.find((t) => t.id.toUpperCase() === cleanId && t.email === normEmail) ?? null
    );
  }

  replyToTicket(input: {
    ticketId: string;
    senderRole: 'user' | 'admin';
    senderName: string;
    body: unknown;
  }): { ok: true; ticket: SupportTicket } | { ok: false; status: number; error: string } {
    this.syncIfUpdated();
    const cleanId = input.ticketId.trim().toUpperCase();
    const body = typeof input.body === 'string' ? input.body.trim() : '';
    if (body.length < 2 || body.length > 2500) {
      return { ok: false, status: 400, error: 'Reply message must be 2 to 2500 characters.' };
    }
    const ticket = this.tickets.find((t) => t.id.toUpperCase() === cleanId);
    if (!ticket) {
      return { ok: false, status: 404, error: 'Support ticket not found.' };
    }
    const now = Date.now();
    ticket.messages.push({
      id: `msg_${crypto.randomBytes(6).toString('hex')}`,
      senderRole: input.senderRole,
      senderName: input.senderName.trim() || (input.senderRole === 'admin' ? 'Admin' : ticket.name),
      body,
      createdAt: now,
    });
    ticket.status = input.senderRole === 'admin' ? 'answered' : 'open';
    ticket.updatedAt = now;
    this.save();
    return { ok: true, ticket };
  }

  updateTicketStatus(
    ticketId: string,
    status: SupportTicketStatus
  ): { ok: true; ticket: SupportTicket } | { ok: false; status: number; error: string } {
    this.syncIfUpdated();
    if (!SUPPORT_STATUSES.includes(status)) {
      return { ok: false, status: 400, error: 'Invalid status.' };
    }
    const cleanId = ticketId.trim().toUpperCase();
    const ticket = this.tickets.find((t) => t.id.toUpperCase() === cleanId);
    if (!ticket) {
      return { ok: false, status: 404, error: 'Support ticket not found.' };
    }
    ticket.status = status;
    ticket.updatedAt = Date.now();
    this.save();
    return { ok: true, ticket };
  }
}

interface StoredAnalyticsState {
  totalPageViews: number;
  totalUploads: number;
  totalExports: number;
  totalYtSyncs: number;
  visitors: Record<string, AdminVisitorEntry>;
  daily: Record<
    string,
    {
      visitorHashes: string[];
      pageViews: number;
      uploads: number;
      exports: number;
    }
  >;
}

function todayKey(ts = Date.now()): string {
  return new Date(ts).toISOString().slice(0, 10);
}

export function classifyDeviceLabel(userAgent: string): string {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return /ipad/.test(ua) ? 'iPad Safari' : 'iPhone Mobile';
  if (/android/.test(ua)) return 'Android Mobile';
  if (/macintosh|mac os x/.test(ua)) return 'macOS Desktop';
  if (/windows/.test(ua)) return 'Windows Desktop';
  if (/linux/.test(ua)) return 'Linux Desktop';
  return 'Browser';
}

const MAX_TIMELINE_EVENTS = 40;

export class EncryptedAnalyticsStore {
  private readonly dbPath: string;
  private readonly key: Buffer;
  private state: StoredAnalyticsState = {
    totalPageViews: 0,
    totalUploads: 0,
    totalExports: 0,
    totalYtSyncs: 0,
    visitors: {},
    daily: {},
  };
  private dirty = false;

  constructor(options: { workDir: string; secretKey?: string }) {
    const resolvedDir = path.resolve(options.workDir);
    fs.mkdirSync(resolvedDir, { recursive: true });
    this.dbPath = path.join(resolvedDir, 'analytics.enc.db');
    this.key = resolveSharedMasterKey(resolvedDir, options.secretKey);
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    const data = readEncryptedJson<Partial<StoredAnalyticsState>>(this.dbPath, this.key);
    if (!data) return;
    this.state = {
      totalPageViews: Number(data.totalPageViews || 0),
      totalUploads: Number(data.totalUploads || 0),
      totalExports: Number(data.totalExports || 0),
      totalYtSyncs: Number(data.totalYtSyncs || 0),
      visitors: data.visitors && typeof data.visitors === 'object' ? data.visitors : {},
      daily: data.daily && typeof data.daily === 'object' ? data.daily : {},
    };
  }

  flush(): void {
    if (!this.dirty) return;
    this.pruneOldBuckets();
    writeEncryptedJsonAtomic(this.dbPath, this.key, this.state);
    this.dirty = false;
  }

  private pruneOldBuckets(): void {
    const keys = Object.keys(this.state.daily).sort();
    if (keys.length > 35) {
      for (const oldKey of keys.slice(0, keys.length - 35)) {
        delete this.state.daily[oldKey];
      }
    }
    const visitorIds = Object.keys(this.state.visitors);
    if (visitorIds.length > 1500) {
      visitorIds
        .sort((a, b) => this.state.visitors[a].lastSeenAt - this.state.visitors[b].lastSeenAt)
        .slice(0, visitorIds.length - 1200)
        .forEach((id) => delete this.state.visitors[id]);
    }
  }

  private ensureDailyBucket(day: string) {
    if (!this.state.daily[day]) {
      this.state.daily[day] = {
        visitorHashes: [],
        pageViews: 0,
        uploads: 0,
        exports: 0,
      };
    }
    return this.state.daily[day];
  }

  computeVisitorHash(ip: string, userAgent: string, cookieVisitorId?: string): string {
    if (cookieVisitorId && /^[A-Z0-9_-]{8,24}$/i.test(cookieVisitorId.trim())) {
      return cookieVisitorId.trim().toUpperCase().slice(0, 12);
    }
    const cleanIp = normalizeIpAddress(ip);
    const rawFingerprint = `${cleanIp}|${userAgent || ''}`;
    return crypto
      .createHmac('sha256', this.key)
      .update(rawFingerprint)
      .digest('hex')
      .slice(0, 12)
      .toUpperCase();
  }

  private pushTimelineEvent(entry: AdminVisitorEntry, evt: VisitorTimelineEvent): void {
    if (!Array.isArray(entry.timeline)) {
      entry.timeline = [];
    }
    entry.timeline.unshift(evt);
    if (entry.timeline.length > MAX_TIMELINE_EVENTS) {
      entry.timeline.length = MAX_TIMELINE_EVENTS;
    }
  }

  recordVisit(params: {
    ip: string;
    userAgent: string;
    visitorIdCookie?: string;
    path?: string;
    timezone?: string;
    screenRes?: string;
    language?: string;
    referrer?: string;
    cookieConsent?: 'all' | 'essential' | 'custom';
    userId?: string;
    userName?: string;
    userEmail?: string;
    incrementPageView?: boolean;
  }): string {
    const now = Date.now();
    const cleanIp = normalizeIpAddress(params.ip);
    const visitorHash = this.computeVisitorHash(cleanIp, params.userAgent, params.visitorIdCookie);
    const cleanPath = (params.path || '/').slice(0, 80);
    const deviceLabel = classifyDeviceLabel(params.userAgent || '');
    const tz = typeof params.timezone === 'string' ? params.timezone.slice(0, 48) : undefined;
    const screenRes =
      typeof params.screenRes === 'string' ? params.screenRes.slice(0, 24) : undefined;
    const language =
      typeof params.language === 'string' ? params.language.slice(0, 24) : undefined;
    const referrer =
      typeof params.referrer === 'string' && params.referrer.trim()
        ? params.referrer.trim().slice(0, 140)
        : undefined;

    const existing = this.state.visitors[visitorHash];
    if (existing) {
      // Estimate elapsed active time if returning within 3 minutes
      const elapsedSec = Math.round((now - existing.lastSeenAt) / 1000);
      if (elapsedSec > 0 && elapsedSec <= 180) {
        existing.totalDurationSec = (existing.totalDurationSec || 0) + elapsedSec;
      }
      existing.lastSeenAt = now;
      existing.ipAddress = cleanIp;
      if (params.incrementPageView !== false) existing.visitsCount += 1;
      existing.lastPath = cleanPath;
      existing.deviceLabel = deviceLabel;
      if (params.userAgent) existing.userAgent = params.userAgent.slice(0, 180);
      if (tz) existing.countryOrTz = tz;
      if (screenRes) existing.screenRes = screenRes;
      if (language) existing.language = language;
      if (referrer) existing.referrer = referrer;
      if (params.cookieConsent) existing.cookieConsent = params.cookieConsent;
      if (params.userId) existing.userId = params.userId;
      if (params.userName) existing.userName = params.userName;
      if (params.userEmail) existing.userEmail = params.userEmail;
      this.pushTimelineEvent(existing, {
        timestamp: now,
        type: 'page_view',
        path: cleanPath,
        detail: `Visited ${cleanPath} (${deviceLabel})`,
      });
    } else {
      const created: AdminVisitorEntry = {
        visitorHash,
        ipAddress: cleanIp,
        firstSeenAt: now,
        lastSeenAt: now,
        visitsCount: 1,
        totalDurationSec: 5,
        lastPath: cleanPath,
        deviceLabel,
        ...(params.userAgent ? { userAgent: params.userAgent.slice(0, 180) } : {}),
        ...(tz ? { countryOrTz: tz } : {}),
        ...(screenRes ? { screenRes } : {}),
        ...(language ? { language } : {}),
        ...(referrer ? { referrer } : {}),
        ...(params.cookieConsent ? { cookieConsent: params.cookieConsent } : {}),
        ...(params.userId ? { userId: params.userId } : {}),
        ...(params.userName ? { userName: params.userName } : {}),
        ...(params.userEmail ? { userEmail: params.userEmail } : {}),
        timeline: [
          {
            timestamp: now,
            type: 'page_view',
            path: cleanPath,
            detail: `Session started on ${cleanPath} from IP ${cleanIp}`,
          },
        ],
      };
      this.state.visitors[visitorHash] = created;
    }

    const bucket = this.ensureDailyBucket(todayKey(now));
    if (!bucket.visitorHashes.includes(visitorHash)) {
      bucket.visitorHashes.push(visitorHash);
    }
    if (params.incrementPageView !== false) {
      this.state.totalPageViews += 1;
      bucket.pageViews += 1;
    }

    this.dirty = true;
    this.flush();
    return visitorHash;
  }

  recordHeartbeat(params: {
    ip: string;
    userAgent: string;
    visitorIdCookie?: string;
    path?: string;
    deltaSec?: number;
    timezone?: string;
    screenRes?: string;
    language?: string;
    cookieConsent?: 'all' | 'essential' | 'custom';
    userId?: string;
    userName?: string;
    userEmail?: string;
  }): AdminVisitorEntry {
    const now = Date.now();
    const cleanIp = normalizeIpAddress(params.ip);
    const visitorHash = this.computeVisitorHash(cleanIp, params.userAgent, params.visitorIdCookie);
    const cleanPath = (params.path || '/').slice(0, 80);
    const delta = Math.max(1, Math.min(120, Math.round(Number(params.deltaSec) || 15)));

    let record = this.state.visitors[visitorHash];
    if (!record) {
      this.recordVisit({
        ...params,
        incrementPageView: true,
      });
      record = this.state.visitors[visitorHash];
    }

    record.lastSeenAt = now;
    record.ipAddress = cleanIp;
    record.lastPath = cleanPath;
    record.totalDurationSec = (record.totalDurationSec || 0) + delta;
    if (params.timezone) record.countryOrTz = params.timezone.slice(0, 48);
    if (params.screenRes) record.screenRes = params.screenRes.slice(0, 24);
    if (params.language) record.language = params.language.slice(0, 24);
    if (params.cookieConsent) record.cookieConsent = params.cookieConsent;
    if (params.userId) record.userId = params.userId;
    if (params.userName) record.userName = params.userName;
    if (params.userEmail) record.userEmail = params.userEmail;

    // Only log heartbeat timeline event if last event was > 45s ago or path changed
    const lastEvt = record.timeline?.[0];
    if (!lastEvt || lastEvt.path !== cleanPath || now - lastEvt.timestamp > 45_000) {
      this.pushTimelineEvent(record, {
        timestamp: now,
        type: 'heartbeat',
        path: cleanPath,
        detail: `Active on ${cleanPath} (+${delta}s · total ${record.totalDurationSec}s)`,
      });
    }

    this.dirty = true;
    this.flush();
    return record;
  }

  recordCookieConsent(params: {
    ip: string;
    userAgent: string;
    visitorIdCookie?: string;
    consent: 'all' | 'essential' | 'custom';
  }): string {
    const now = Date.now();
    const cleanIp = normalizeIpAddress(params.ip);
    const visitorHash = this.computeVisitorHash(cleanIp, params.userAgent, params.visitorIdCookie);
    let record = this.state.visitors[visitorHash];
    if (!record) {
      this.recordVisit({
        ip: cleanIp,
        userAgent: params.userAgent,
        visitorIdCookie: params.visitorIdCookie,
        cookieConsent: params.consent,
        incrementPageView: false,
      });
      record = this.state.visitors[visitorHash];
    }
    record.cookieConsent = params.consent;
    record.lastSeenAt = now;
    this.pushTimelineEvent(record, {
      timestamp: now,
      type: 'cookie_consent',
      path: record.lastPath || '/',
      detail: `Cookie preference saved: ${params.consent}`,
    });
    this.dirty = true;
    this.flush();
    return visitorHash;
  }

  getVisitorReport(visitorHash: string): AdminVisitorEntry | null {
    const key = visitorHash.trim().toUpperCase();
    return this.state.visitors[key] ?? null;
  }

  recordEvent(kind: 'upload' | 'export' | 'yt-sync'): void {
    const bucket = this.ensureDailyBucket(todayKey());
    if (kind === 'upload') {
      this.state.totalUploads += 1;
      bucket.uploads += 1;
    } else if (kind === 'export') {
      this.state.totalExports += 1;
      bucket.exports += 1;
    } else {
      this.state.totalYtSyncs += 1;
    }
    this.dirty = true;
    this.flush();
  }

  getSummary(extra: {
    totalUsers: number;
    adminUsers: number;
    bannedUsers?: number;
    openTickets: number;
    totalTickets: number;
    system: AdminOverviewData['system'];
  }): AdminOverviewData {
    const now = Date.now();
    const dayAgo = now - 24 * 60 * 60 * 1000;
    const allVisitors = Object.values(this.state.visitors);
    const activeVisitors24h = allVisitors.filter((v) => v.lastSeenAt >= dayAgo).length;

    const daily: AdminDailyStat[] = [];
    for (let i = 13; i >= 0; i -= 1) {
      const dateStr = todayKey(now - i * 24 * 60 * 60 * 1000);
      const b = this.state.daily[dateStr];
      daily.push({
        date: dateStr,
        uniqueVisitors: b ? b.visitorHashes.length : 0,
        pageViews: b ? b.pageViews : 0,
        uploads: b ? b.uploads : 0,
        exports: b ? b.exports : 0,
      });
    }

    const recentVisitors = [...allVisitors]
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
      .slice(0, 80);

    return {
      stats: {
        totalUsers: extra.totalUsers,
        adminUsers: extra.adminUsers,
        bannedUsers: extra.bannedUsers ?? 0,
        totalUniqueVisitors: allVisitors.length,
        totalPageViews: this.state.totalPageViews,
        activeVisitors24h,
        totalUploads: this.state.totalUploads,
        totalExports: this.state.totalExports,
        totalYtSyncs: this.state.totalYtSyncs,
        openTickets: extra.openTickets,
        totalTickets: extra.totalTickets,
      },
      system: extra.system,
      daily,
      recentVisitors,
    };
  }
}
