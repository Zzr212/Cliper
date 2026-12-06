import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { EncryptedAnalyticsStore, EncryptedSupportStore } from './adminStore';

test('EncryptedSupportStore encrypts tickets, enforces guest lookup, and supports admin replies/status', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'klipstudio-support-'));
  try {
    const store = new EncryptedSupportStore({
      workDir: tmpDir,
      secretKey: 'support-unit-test-secret-32chars!',
    });

    const created = store.createTicket({
      userId: 'CS-1001',
      name: 'Amir Creator',
      email: 'Amir@ClipperBalkan.com',
      category: 'bug',
      subject: 'Export audio timing check',
      message: 'Testing support ticket creation and admin response workflow.',
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.match(created.ticket.id, /^TKT-\d+-[A-F0-9]+$/);
    assert.equal(created.ticket.status, 'open');

    // Guest lookup requires exact email match
    assert.equal(store.lookupGuestTicket(created.ticket.id, 'wrong@email.com'), null);
    assert.ok(store.lookupGuestTicket(created.ticket.id, 'amir@clipperbalkan.com'));

    // Admin replies -> status flips to answered
    const replied = store.replyToTicket({
      ticketId: created.ticket.id,
      senderRole: 'admin',
      senderName: 'ClipStudio Admin',
      body: 'Fixed in latest release! Export is now frame-locked.',
    });
    assert.equal(replied.ok, true);
    if (!replied.ok) return;
    assert.equal(replied.ticket.status, 'answered');
    assert.equal(replied.ticket.messages.length, 2);

    // Reload from encrypted disk
    const reloaded = new EncryptedSupportStore({
      workDir: tmpDir,
      secretKey: 'support-unit-test-secret-32chars!',
    });
    const list = reloaded.listTicketsForUser('CS-1001', 'amir@clipperbalkan.com');
    assert.equal(list.length, 1);
    assert.equal(list[0].messages[1].senderRole, 'admin');

    const closed = reloaded.updateTicketStatus(created.ticket.id, 'closed');
    assert.equal(closed.ok, true);
    if (closed.ok) assert.equal(closed.ticket.status, 'closed');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('EncryptedAnalyticsStore tracks unique visitors, daily stats, and upload/export counters', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'klipstudio-analytics-'));
  try {
    const store = new EncryptedAnalyticsStore({
      workDir: tmpDir,
      secretKey: 'analytics-unit-test-secret-32ch!',
    });

    store.recordVisit({
      ip: '192.168.1.10',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      path: '/home',
      timezone: 'Europe/Sarajevo',
    });
    store.recordVisit({
      ip: '192.168.1.10',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      path: '/studio',
    });
    store.recordVisit({
      ip: '10.0.0.5',
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)',
      path: '/home',
    });
    store.recordEvent('upload');
    store.recordEvent('export');

    const summary = store.getSummary({
      totalUsers: 2,
      adminUsers: 1,
      openTickets: 1,
      totalTickets: 3,
      system: {
        uptimeSec: 120,
        memoryUsedMb: 256,
        memoryTotalMb: 2048,
        cpuLoad1m: 0.42,
        queueActive: 0,
        queuePending: 0,
        ytAuthConnected: true,
        ytAuthMethod: 'device',
      },
    });

    assert.equal(summary.stats.totalUniqueVisitors, 2);
    assert.equal(summary.stats.totalPageViews, 3);
    assert.equal(summary.stats.totalUploads, 1);
    assert.equal(summary.stats.totalExports, 1);
    assert.equal(summary.daily.length, 14);
    const deviceLabels = summary.recentVisitors.map((v) => v.deviceLabel).sort();
    assert.deepEqual(deviceLabels, ['iPhone Mobile', 'macOS Desktop']);

    // Record heartbeat & cookie consent and fetch full visitor dossier
    const vHash = store.recordVisit({
      ip: '::ffff:89.105.90.53',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      path: '/home',
      screenRes: '1920x1080',
      language: 'bs-BA',
      userId: 'CS-1001',
      userName: 'Adnan',
      userEmail: 'adnan@clipperbalkan.com',
    });
    store.recordHeartbeat({
      ip: '89.105.90.53',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      visitorIdCookie: vHash,
      path: '/studio',
      deltaSec: 45,
    });
    store.recordCookieConsent({
      ip: '89.105.90.53',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      visitorIdCookie: vHash,
      consent: 'all',
    });

    const report = store.getVisitorReport(vHash);
    assert.ok(report);
    assert.equal(report?.ipAddress, '89.105.90.53');
    assert.ok((report?.totalDurationSec ?? 0) >= 50);
    assert.equal(report?.cookieConsent, 'all');
    assert.equal(report?.userId, 'CS-1001');
    assert.ok((report?.timeline?.length ?? 0) >= 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

