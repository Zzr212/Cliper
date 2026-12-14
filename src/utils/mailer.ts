import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import tls from 'node:tls';
import { execFile } from 'node:child_process';

export const DEFAULT_MAIL_DOMAIN = 'clipperbalkan.com';
export const DEFAULT_MAIL_FROM = `ClipStudio <noreply@${DEFAULT_MAIL_DOMAIN}>`;

export type MailTransportKind = 'smtp' | 'sendmail' | 'unconfigured';

export interface MailConfig {
  from: string;
  envelopeFrom: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  sendmailPath: string | null;
  transport: MailTransportKind;
}

export interface SendMailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface SendMailResult {
  ok: true;
  transport: 'smtp' | 'sendmail';
  messageId: string;
  from: string;
}

/**
 * Strips CR/LF and control characters from header values to prevent SMTP header injection.
 */
export function sanitizeHeaderValue(value: string): string {
  return String(value ?? '')
    .replace(/[\r\n\0]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts a bare email address from either `Name <addr@domain>` or `addr@domain`.
 */
export function extractEmailAddress(raw: string): string {
  const cleaned = sanitizeHeaderValue(raw);
  const angleMatch = cleaned.match(/<([^<>\s]+@[^<>\s]+)>/);
  const candidate = (angleMatch ? angleMatch[1] : cleaned).trim().toLowerCase();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(candidate)) {
    return `noreply@${DEFAULT_MAIL_DOMAIN}`;
  }
  return candidate;
}

export function detectSendmailBinary(): string | null {
  const candidates = ['/usr/sbin/sendmail', '/usr/lib/sendmail', '/sbin/sendmail'];
  for (const bin of candidates) {
    try {
      if (fs.existsSync(bin)) {
        fs.accessSync(bin, fs.constants.X_OK);
        return bin;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export function resolveMailConfig(
  env: Record<string, string | undefined> = process.env,
  sendmailOverride?: string | null
): MailConfig {
  const rawFrom = sanitizeHeaderValue(env['MAIL_FROM'] || '') || DEFAULT_MAIL_FROM;
  const envelopeFrom = extractEmailAddress(rawFrom);
  const smtpHost = sanitizeHeaderValue(env['SMTP_HOST'] || '');
  const rawPort = Number.parseInt(String(env['SMTP_PORT'] || ''), 10);
  const smtpSecureRaw = String(env['SMTP_SECURE'] || '').trim().toLowerCase();
  const smtpPort = Number.isFinite(rawPort) && rawPort > 0 && rawPort <= 65535
    ? rawPort
    : smtpSecureRaw === 'true' || smtpSecureRaw === '1'
      ? 465
      : 587;
  const smtpSecure =
    smtpSecureRaw === 'true' || smtpSecureRaw === '1' || smtpPort === 465;
  const smtpUser = sanitizeHeaderValue(env['SMTP_USER'] || '');
  const smtpPass = String(env['SMTP_PASS'] || '');
  const sendmailPath =
    sendmailOverride !== undefined ? sendmailOverride : detectSendmailBinary();

  const transport: MailTransportKind = smtpHost
    ? 'smtp'
    : sendmailPath
      ? 'sendmail'
      : 'unconfigured';

  return {
    from: rawFrom,
    envelopeFrom,
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPass,
    sendmailPath,
    transport,
  };
}

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function encodeMimeWordUtf8(value: string): string {
  const clean = sanitizeHeaderValue(value);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

function wrapBase64Lines(base64: string): string {
  return base64.replace(/.{1,76}/g, '$&\r\n').replace(/\r\n$/, '');
}

/**
 * Builds a standards-compliant RFC 5322 multipart/alternative MIME message.
 */
export function buildMimeMessage(input: {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  messageId?: string;
}): { raw: string; messageId: string } {
  const safeFrom = sanitizeHeaderValue(input.from) || DEFAULT_MAIL_FROM;
  const safeTo = extractEmailAddress(input.to);
  const domain = extractEmailAddress(safeFrom).split('@')[1] || DEFAULT_MAIL_DOMAIN;
  const messageId =
    input.messageId ||
    `<${Date.now()}.${crypto.randomBytes(8).toString('hex')}@${domain}>`;
  const boundary = `cs_alt_${crypto.randomBytes(12).toString('hex')}`;
  const dateHeader = new Date().toUTCString();

  const headers = [
    `From: ${safeFrom}`,
    `To: ${safeTo}`,
    `Subject: ${encodeMimeWordUtf8(input.subject)}`,
    `Date: ${dateHeader}`,
    `Message-ID: ${messageId}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];

  const textB64 = wrapBase64Lines(Buffer.from(input.text, 'utf8').toString('base64'));
  const htmlB64 = wrapBase64Lines(Buffer.from(input.html, 'utf8').toString('base64'));

  const body = [
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    textB64,
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    htmlB64,
    `--${boundary}--`,
    '',
  ].join('\r\n');

  return {
    raw: `${headers.join('\r\n')}\r\n\r\n${body}`,
    messageId,
  };
}

/**
 * Dot-stuffs SMTP DATA payload lines per RFC 5321 Section 4.5.2.
 */
export function dotStuffSmtpBody(rawMessage: string): string {
  return rawMessage
    .replace(/\r?\n/g, '\r\n')
    .split('\r\n')
    .map((line) => (line.startsWith('.') ? `.${line}` : line))
    .join('\r\n');
}

export function buildVerificationCodeEmail(params: {
  purpose: 'register' | 'admin-google-setup' | 'test';
  code?: string;
  recipientName?: string;
  expiresMinutes?: number;
}): { subject: string; text: string; html: string } {
  const safeName = sanitizeHeaderValue(params.recipientName || '') || 'there';
  const expiresMin = Math.max(1, Math.round(params.expiresMinutes ?? 10));

  if (params.purpose === 'test') {
    const subject = 'ClipStudio Mail Delivery Confirmed (clipperbalkan.com)';
    const text = [
      `Hi ${safeName},`,
      '',
      'Your ClipStudio automated email sender on clipperbalkan.com is configured and working properly.',
      'Verification codes for new user registrations and administrator actions will be sent from this address.',
      '',
      '— ClipStudio (https://clipperbalkan.com)',
    ].join('\n');
    const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#F5F5F7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1D1D1F;">
    <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border-radius:16px;padding:32px;border:1px solid rgba(0,0,0,0.08);">
      <p style="margin:0 0 12px;font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#0071E3;">ClipStudio · clipperbalkan.com</p>
      <h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#1D1D1F;">Email delivery is active</h1>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#48484A;">Hi ${escapeHtml(safeName)}, automated mail delivery from <strong>clipperbalkan.com</strong> is working and ready for registration verification codes and administrator Google Sign-In setup.</p>
      <p style="margin:0;font-size:12px;color:#6E6E73;">Sent automatically by ClipStudio · https://clipperbalkan.com</p>
    </div>
  </body>
</html>`;
    return { subject, text, html };
  }

  const code = sanitizeHeaderValue(params.code || '');
  const isAdmin = params.purpose === 'admin-google-setup';
  const subject = isAdmin
    ? `${code} — ClipStudio Admin Google Sign-In Setup Code`
    : `${code} is your ClipStudio verification code`;

  const headline = isAdmin
    ? 'Confirm Google Sign-In Setup'
    : 'Verify your email address';

  const intro = isAdmin
    ? `Hi ${safeName}, enter the verification code below in the ClipStudio Admin Console to unlock Google Sign-In setup for clipperbalkan.com.`
    : `Hi ${safeName}, enter this 6-digit verification code to finish creating your ClipStudio account.`;

  const footerNote = isAdmin
    ? 'If you did not request to configure Google Sign-In from the Admin Console, you can ignore this email and review your administrator sessions.'
    : 'If you did not request a ClipStudio account, you can safely ignore this email.';

  const text = [
    intro,
    '',
    `Verification code: ${code}`,
    `This code expires in ${expiresMin} minutes.`,
    '',
    footerNote,
    '',
    '— ClipStudio (https://clipperbalkan.com)',
  ].join('\n');

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#F5F5F7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1D1D1F;">
    <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border-radius:16px;padding:32px;border:1px solid rgba(0,0,0,0.08);">
      <p style="margin:0 0 12px;font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#0071E3;">ClipStudio · clipperbalkan.com</p>
      <h1 style="margin:0 0 12px;font-size:24px;line-height:1.2;color:#1D1D1F;">${escapeHtml(headline)}</h1>
      <p style="margin:0 0 24px;font-size:15px;line-height:1.55;color:#48484A;">${escapeHtml(intro)}</p>
      <div style="margin:0 0 24px;padding:20px;background:#F5F5F7;border-radius:12px;text-align:center;border:1px solid rgba(0,0,0,0.06);">
        <span style="font-family:'SF Mono',ui-monospace,Menlo,Consolas,monospace;font-size:34px;font-weight:800;letter-spacing:0.28em;color:#1D1D1F;">${escapeHtml(code)}</span>
      </div>
      <p style="margin:0 0 10px;font-size:13px;color:#6E6E73;">This code expires in <strong>${expiresMin} minutes</strong> and can only be used once.</p>
      <p style="margin:0;font-size:12px;line-height:1.5;color:#86868B;">${escapeHtml(footerNote)}</p>
    </div>
  </body>
</html>`;

  return { subject, text, html };
}

class SmtpLineReader {
  private buffer = '';
  private socket: net.Socket | tls.TLSSocket;
  private waiter: {
    resolve: (res: { code: number; lines: string[] }) => void;
    reject: (err: Error) => void;
    lines: string[];
  } | null = null;
  private closedError: Error | null = null;

  constructor(socket: net.Socket | tls.TLSSocket) {
    this.socket = socket;
    this.attach(socket);
  }

  attach(socket: net.Socket | tls.TLSSocket): void {
    this.socket = socket;
    socket.on('data', (chunk: Buffer) => {
      this.buffer += chunk.toString('utf8');
      this.drain();
    });
    socket.on('error', (err: Error) => {
      this.fail(err);
    });
    socket.on('close', () => {
      this.fail(new Error('SMTP connection closed unexpectedly.'));
    });
  }

  private fail(err: Error): void {
    if (!this.closedError) this.closedError = err;
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w.reject(err);
    }
  }

  private drain(): void {
    if (!this.waiter) return;
    while (true) {
      const idx = this.buffer.indexOf('\r\n');
      if (idx === -1) break;
      const line = this.buffer.slice(0, idx);
      this.buffer = this.buffer.slice(idx + 2);
      this.waiter.lines.push(line);
      if (/^\d{3} /.test(line)) {
        const code = Number.parseInt(line.slice(0, 3), 10);
        const w = this.waiter;
        this.waiter = null;
        w.resolve({ code, lines: w.lines });
        return;
      }
    }
  }

  readResponse(timeoutMs = 15_000): Promise<{ code: number; lines: string[] }> {
    if (this.closedError) return Promise.reject(this.closedError);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.waiter) {
          this.waiter = null;
          reject(new Error('SMTP server response timed out.'));
        }
      }, timeoutMs);

      this.waiter = {
        lines: [],
        resolve: (res) => {
          clearTimeout(timer);
          resolve(res);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };
      this.drain();
    });
  }

  async command(cmd: string, expectedCodes: number[]): Promise<{ code: number; lines: string[] }> {
    this.socket.write(`${cmd}\r\n`);
    const resp = await this.readResponse();
    if (!expectedCodes.includes(resp.code)) {
      throw new Error(`SMTP error ${resp.code}: ${resp.lines.join(' ')}`);
    }
    return resp;
  }
}

async function sendViaSmtp(
  config: MailConfig,
  toEmail: string,
  rawMessage: string
): Promise<void> {
  const heloDomain = config.envelopeFrom.split('@')[1] || DEFAULT_MAIL_DOMAIN;

  const baseSocket: net.Socket | tls.TLSSocket = config.smtpSecure
    ? tls.connect({
        host: config.smtpHost,
        port: config.smtpPort,
        servername: config.smtpHost,
        minVersion: 'TLSv1.2',
      })
    : net.createConnection({
        host: config.smtpHost,
        port: config.smtpPort,
      });

  baseSocket.setTimeout(15_000, () => {
    baseSocket.destroy(new Error('SMTP socket timeout.'));
  });

  await new Promise<void>((resolve, reject) => {
    const onConnect = () => {
      baseSocket.off('error', onErr);
      resolve();
    };
    const onErr = (err: Error) => {
      baseSocket.off(config.smtpSecure ? 'secureConnect' : 'connect', onConnect);
      reject(err);
    };
    baseSocket.once(config.smtpSecure ? 'secureConnect' : 'connect', onConnect);
    baseSocket.once('error', onErr);
  });

  let activeSocket: net.Socket | tls.TLSSocket = baseSocket;
  const reader = new SmtpLineReader(activeSocket);

  try {
    const greeting = await reader.readResponse();
    if (greeting.code !== 220) {
      throw new Error(`SMTP greeting rejected (${greeting.code}).`);
    }

    let ehlo = await reader.command(`EHLO ${heloDomain}`, [250]);
    const supportsStartTls = ehlo.lines.some((l) => /STARTTLS/i.test(l));

    if (!config.smtpSecure && supportsStartTls) {
      await reader.command('STARTTLS', [220]);
      activeSocket.removeAllListeners('data');
      activeSocket.removeAllListeners('error');
      activeSocket.removeAllListeners('close');

      const tlsSock = tls.connect({
        socket: activeSocket as net.Socket,
        servername: config.smtpHost,
        minVersion: 'TLSv1.2',
      });
      await new Promise<void>((resolve, reject) => {
        tlsSock.once('secureConnect', () => resolve());
        tlsSock.once('error', reject);
      });
      activeSocket = tlsSock;
      reader.attach(activeSocket);
      ehlo = await reader.command(`EHLO ${heloDomain}`, [250]);
    }

    if (config.smtpUser && config.smtpPass) {
      const supportsPlain = ehlo.lines.some((l) => /AUTH.*\bPLAIN\b/i.test(l));
      if (supportsPlain) {
        const authPayload = Buffer.from(
          `\u0000${config.smtpUser}\u0000${config.smtpPass}`,
          'utf8'
        ).toString('base64');
        await reader.command(`AUTH PLAIN ${authPayload}`, [235]);
      } else {
        await reader.command('AUTH LOGIN', [334]);
        await reader.command(Buffer.from(config.smtpUser, 'utf8').toString('base64'), [334]);
        await reader.command(Buffer.from(config.smtpPass, 'utf8').toString('base64'), [235]);
      }
    }

    await reader.command(`MAIL FROM:<${config.envelopeFrom}>`, [250]);
    await reader.command(`RCPT TO:<${toEmail}>`, [250, 251]);
    await reader.command('DATA', [354]);

    const stuffed = dotStuffSmtpBody(rawMessage);
    activeSocket.write(`${stuffed}\r\n.\r\n`);
    const dataResp = await reader.readResponse();
    if (dataResp.code !== 250) {
      throw new Error(`SMTP DATA rejected (${dataResp.code}): ${dataResp.lines.join(' ')}`);
    }

    try {
      await reader.command('QUIT', [221, 250]);
    } catch {
      // Some servers drop immediately after DATA 250
    }
  } finally {
    try {
      activeSocket.end();
      activeSocket.destroy();
    } catch {
      // Ignore cleanup errors
    }
  }
}

async function sendViaSendmail(
  sendmailPath: string,
  envelopeFrom: string,
  rawMessage: string
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = execFile(
      sendmailPath,
      ['-t', '-i', '-f', envelopeFrom],
      { timeout: 15_000, maxBuffer: 512 * 1024 },
      (err, _stdout, stderr) => {
        if (err) {
          reject(new Error(`Local mail delivery failed: ${stderr?.trim() || err.message}`));
          return;
        }
        resolve();
      }
    );
    child.stdin?.end(rawMessage, 'utf8');
  });
}

export async function sendAutomatedEmail(
  input: SendMailInput,
  configOverride?: MailConfig
): Promise<SendMailResult> {
  const config = configOverride ?? resolveMailConfig();
  const toEmail = extractEmailAddress(input.to);
  if (!toEmail || toEmail === `noreply@${DEFAULT_MAIL_DOMAIN}` && !input.to.toLowerCase().includes(`noreply@${DEFAULT_MAIL_DOMAIN}`)) {
    throw new Error('Invalid recipient email address.');
  }

  const { raw, messageId } = buildMimeMessage({
    from: config.from,
    to: toEmail,
    subject: input.subject,
    text: input.text,
    html: input.html,
  });

  if (config.transport === 'smtp') {
    await sendViaSmtp(config, toEmail, raw);
    return { ok: true, transport: 'smtp', messageId, from: config.from };
  }

  if (config.transport === 'sendmail' && config.sendmailPath) {
    await sendViaSendmail(config.sendmailPath, config.envelopeFrom, raw);
    return { ok: true, transport: 'sendmail', messageId, from: config.from };
  }

  throw new Error(
    `Automated email transport is not configured yet on this server. Configure SMTP_HOST / SMTP_USER / SMTP_PASS (or install Postfix sendmail) for ${DEFAULT_MAIL_DOMAIN}.`
  );
}
