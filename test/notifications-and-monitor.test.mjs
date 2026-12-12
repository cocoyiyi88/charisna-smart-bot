import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/store.mjs';
import { addNotification, listNotifications, markNotificationsRead, setQuietHours, getQuietHours, isQuietNow } from '../server/notifications.mjs';
import { sanitizeText, readSanitizedLogs, buildSanitizedDiagnostics, runGlobalSearch } from '../server/analytics.mjs';

test('notifications respect quiet hours across midnight WIB and diagnostics/logs read bounded tails with full secret redaction', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'charisna-monitor-'));
  const db = openStore(':memory:');
  try {
    const quiet = setQuietHours(db, { enabled: true, startHour: 22, endHour: 6 });
    assert.equal(getQuietHours(db).enabled, true);

    // Midnight boundary coverage in WIB
    assert.equal(isQuietNow(quiet, Date.parse('2026-12-12T21:59:00+07:00')), false);
    assert.equal(isQuietNow(quiet, Date.parse('2026-12-12T22:00:00+07:00')), true);
    assert.equal(isQuietNow(quiet, Date.parse('2026-12-13T00:15:00+07:00')), true);
    assert.equal(isQuietNow(quiet, Date.parse('2026-12-13T05:59:00+07:00')), true);
    assert.equal(isQuietNow(quiet, Date.parse('2026-12-13T06:00:00+07:00')), false);

    const midnightQuiet = Date.parse('2026-12-13T00:15:00+07:00');
    addNotification(db, { category: 'backup_completed', severity: 'info', title: 'Info tengah malam', body: 'OK', page: 'Backup' }, midnightQuiet);
    addNotification(db, { category: 'whatsapp_disconnected', severity: 'warning', title: 'Warn tengah malam', body: 'Reconnect', page: 'WhatsApp' }, midnightQuiet);
    addNotification(db, { category: 'application_error', severity: 'critical', title: 'Kritis tengah malam', body: 'Fail', page: 'Monitor' }, midnightQuiet);

    const list = listNotifications(db);
    assert.equal(list.length, 3);
    assert.ok(list.find(i => i.title === 'Info tengah malam').read_at !== null);
    assert.ok(list.find(i => i.title === 'Warn tengah malam').read_at !== null);
    assert.equal(list.find(i => i.title === 'Kritis tengah malam').read_at, null);

    assert.equal(markNotificationsRead(db, 'all', midnightQuiet + 1000), 1);
    assert.equal(listNotifications(db).every(i => i.read_at !== null), true);

    // Oversized >200 KiB log tail + redaction of Authorization, secret JSON, Cookie/Set-Cookie, JIDs, and user profile paths
    const filler = Array.from({ length: 1800 }, (_, idx) => `OLD_FILLER_LINE_${idx} healthy heartbeat sample`.padEnd(115, '.')).join('\n');
    const tailFixtures = [
      'Charisna Smart Bot: http://127.0.0.1:4317',
      'Authorization: Bearer super-secret-jwt-token-99999',
      'Cookie: charisna_session=deadbeefcafe123456; theme=dark',
      'Set-Cookie: charisna_session=newsecret98765; HttpOnly',
      '{"password":"MyPassword!123","token":"tok-abc-123","signedIdentityKey":"priv-xyz-789","normal":"safe"}',
      'User path C:\\Users\\ZENN Laptop\\AppData\\Local\\Charisna and /home/alice/sessions',
      'Group 120363998877@g.us sender 628123456789:14@s.whatsapp.net alt 5544332211@lid'
    ].join('\n');
    await writeFile(join(dir, 'worker.log'), filler + '\n' + tailFixtures);

    const sanitized = readSanitizedLogs(dir, 20, 65_536);
    assert.equal(sanitized.length <= 20, true);
    const joined = sanitized.join('\n');
    for (const secret of [
      'OLD_FILLER_LINE_0',
      'super-secret-jwt-token-99999',
      'deadbeefcafe123456',
      'newsecret98765',
      'MyPassword!123',
      'tok-abc-123',
      'priv-xyz-789',
      'ZENN Laptop',
      '/home/alice',
      '120363998877',
      '628123456789',
      '5544332211'
    ]) {
      assert.equal(joined.includes(secret), false, `Expected secret ${secret} redacted/truncated`);
    }
    assert.match(sanitizeText('Authorization: Basic dXNlcjpwYXNz'), /REDACTED_AUTH/);

    const diag = buildSanitizedDiagnostics(db, {
      version: '1.1.0', mode: 'mock', provider: 'mock', pairingOnly: false, sendAllowed: true,
      globalPause: false, schema: 5, whatsappStatus: 'connected', reconnectCount: 0,
      dataDir: dir, rawSecretInjected: 'MUST_NOT_LEAK'
    });
    assert.equal(diag.version, '1.1.0');
    assert.equal('rawSecretInjected' in diag, false);
    assert.equal(JSON.stringify(diag).includes('MUST_NOT_LEAK'), false);
    assert.equal(JSON.stringify(diag).includes('628123456789'), false);
    assert.equal(JSON.stringify(diag).includes('super-secret-jwt-token-99999'), false);

    // Global search permission scoping
    db.exec("INSERT INTO groups VALUES ('g1','Grup A',1),('g2','Grup Rahasia',1)");
    db.prepare("INSERT INTO reminders(title,group_id,message,next_at,repeat_days,active) VALUES ('Jadwal A','g1','Halo',?,1,1)").run(midnightQuiet + 3600000);
    db.prepare("INSERT INTO reminders(title,group_id,message,next_at,repeat_days,active) VALUES ('Jadwal Rahasia','g2','Halo',?,1,1)").run(midnightQuiet + 3600000);

    const ownerHits = runGlobalSearch(db, { role: 'owner' }, 'rahasia');
    assert.equal(ownerHits.some(h => h.title.includes('Rahasia')), true);

    const staffHits = runGlobalSearch(db, { role: 'viewer', group: 'g1', grants: [] }, 'rahasia');
    assert.equal(staffHits.length, 0);
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  }
});
