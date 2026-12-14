import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import {
  buildMimeMessage,
  buildVerificationCodeEmail,
  dotStuffSmtpBody,
  extractEmailAddress,
  resolveMailConfig,
  sanitizeHeaderValue,
  sendAutomatedEmail,
} from './mailer';

test('mailer sanitizes headers and prevents CRLF header injection', () => {
  const dirty = 'Hello\r\nBcc: attacker@evil.com\nSubject: Injected';
  const clean = sanitizeHeaderValue(dirty);
  assert.equal(clean.includes('\r'), false);
  assert.equal(clean.includes('\n'), false);
  assert.equal(extractEmailAddress('ClipStudio <noreply@clipperbalkan.com>'), 'noreply@clipperbalkan.com');
  assert.equal(extractEmailAddress('bad\r\nheader'), 'noreply@clipperbalkan.com');
});

test('buildMimeMessage produces multipart/alternative RFC 5322 email from clipperbalkan.com', () => {
  const tpl = buildVerificationCodeEmail({
    purpose: 'register',
    code: '482913',
    recipientName: 'Edin',
  });
  assert.match(tpl.subject, /482913/);
  assert.match(tpl.text, /482913/);
  assert.match(tpl.html, /482913/);

  const mime = buildMimeMessage({
    from: 'ClipStudio <noreply@clipperbalkan.com>',
    to: 'user@example.com',
    subject: tpl.subject,
    text: tpl.text,
    html: tpl.html,
  });
  assert.match(mime.raw, /From: ClipStudio <noreply@clipperbalkan\.com>/);
  assert.match(mime.raw, /To: user@example\.com/);
  assert.match(mime.raw, /multipart\/alternative/);
  assert.match(mime.messageId, /@clipperbalkan\.com>$/);
});

test('dotStuffSmtpBody escapes leading dots per RFC 5321', () => {
  const stuffed = dotStuffSmtpBody('Line 1\n.Hidden dot\n..Double dot\nNormal');
  assert.equal(stuffed, 'Line 1\r\n..Hidden dot\r\n...Double dot\r\nNormal');
});

test('resolveMailConfig picks smtp, sendmail, or unconfigured accurately', () => {
  const smtp = resolveMailConfig(
    { SMTP_HOST: 'smtp.clipperbalkan.com', SMTP_PORT: '587', MAIL_FROM: 'ClipStudio <noreply@clipperbalkan.com>' },
    null
  );
  assert.equal(smtp.transport, 'smtp');
  assert.equal(smtp.smtpPort, 587);
  assert.equal(smtp.smtpSecure, false);

  const smtps = resolveMailConfig({ SMTP_HOST: 'smtp.clipperbalkan.com', SMTP_PORT: '465' }, null);
  assert.equal(smtps.smtpSecure, true);

  const localSendmail = resolveMailConfig({}, '/usr/sbin/sendmail');
  assert.equal(localSendmail.transport, 'sendmail');

  const none = resolveMailConfig({}, null);
  assert.equal(none.transport, 'unconfigured');
});

test('sendAutomatedEmail delivers over SMTP protocol cleanly to a mock SMTP server', async () => {
  const commands: string[] = [];
  let inData = false;
  let receivedData = '';

  const server = net.createServer((socket) => {
    socket.write('220 mail.clipperbalkan.com ESMTP ready\r\n');
    let buf = '';
    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      if (inData) {
        const endIdx = buf.indexOf('\r\n.\r\n');
        if (endIdx !== -1) {
          receivedData += buf.slice(0, endIdx);
          buf = buf.slice(endIdx + 5);
          inData = false;
          socket.write('250 2.0.0 Ok: queued\r\n');
        }
        return;
      }
      while (true) {
        const idx = buf.indexOf('\r\n');
        if (idx === -1) break;
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        commands.push(line);
        if (line.startsWith('EHLO')) {
          socket.write('250-mail.clipperbalkan.com\r\n250 AUTH PLAIN LOGIN\r\n');
        } else if (line.startsWith('AUTH PLAIN')) {
          socket.write('235 2.7.0 Authentication successful\r\n');
        } else if (line.startsWith('MAIL FROM') || line.startsWith('RCPT TO')) {
          socket.write('250 2.1.0 Ok\r\n');
        } else if (line === 'DATA') {
          inData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
          break;
        } else if (line === 'QUIT') {
          socket.write('221 Bye\r\n');
          socket.end();
        }
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  try {
    const cfg = resolveMailConfig(
      {
        MAIL_FROM: 'ClipStudio <noreply@clipperbalkan.com>',
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: String(address.port),
        SMTP_SECURE: 'false',
        SMTP_USER: 'noreply@clipperbalkan.com',
        SMTP_PASS: 'test-pass-123',
      },
      null
    );
    const tpl = buildVerificationCodeEmail({
      purpose: 'admin-google-setup',
      code: '739104',
      recipientName: 'Admin',
    });
    const res = await sendAutomatedEmail(
      { to: 'admin@clipperbalkan.com', subject: tpl.subject, text: tpl.text, html: tpl.html },
      cfg
    );
    assert.equal(res.ok, true);
    assert.equal(res.transport, 'smtp');
    assert.ok(commands.some((c) => c === 'MAIL FROM:<noreply@clipperbalkan.com>'));
    assert.ok(commands.some((c) => c === 'RCPT TO:<admin@clipperbalkan.com>'));
    assert.ok(commands.some((c) => c.startsWith('AUTH PLAIN ')));
    assert.match(receivedData, /From: ClipStudio <noreply@clipperbalkan\.com>/);
  } finally {
    server.close();
  }
});
