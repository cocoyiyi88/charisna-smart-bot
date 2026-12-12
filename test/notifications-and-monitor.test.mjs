import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/store.mjs';
import { addNotification, listNotifications, markNotificationsRead, setQuietHours, getQuietHours } from '../server/notifications.mjs';
import { sanitizeText, readSanitizedLogs, buildSanitizedDiagnostics, runGlobalSearch } from '../server/analytics.mjs';

test('notifications respect quiet hours and read state, and diagnostics/logs strip sensitive values', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'charisna-monitor-'));
  const db = openStore(':memory:');
  try {
    setQuietHours(db, { enabled: true, startHour: 22, endHour: 6 });
    assert.equal(getQuietHours(db).enabled, true);

    const quietTime = Date.parse('2026-12-12T23:30:00+07:00');
    addNotification(db, { category: 'backup_completed', severity: 'info', title: 'Info malam', body: 'OK', page: 'Backup' }, quietTime);
    addNotification(db, { category: 'application_error', severity: 'critical', title: 'Kritis malam', body: 'Fail', page: 'Monitor' }, quietTime);

    const list = listNotifications(db);
    assert.equal(list.length, 2);
    const infoItem = list.find(i => i.title === 'Info malam');
    const critItem = list.find(i => i.title === 'Kritis malam');
    assert.ok(infoItem.read_at !== null);
    assert.equal(critItem.read_at, null);

    assert.equal(markNotificationsRead(db, 'all', quietTime + 1000), 1);
    assert.equal(listNotifications(db).every(i => i.read_at !== null), true);

    // Log sanitization & diagnostics export
    await writeFile(join(dir, 'worker.log'), [
      'Charisna Smart Bot: http://127.0.0.1:4317',
      'User path C:\\Users\\OwnerSecret\\AppData token=abc12345 sender 628123456789@s.whatsapp.net'
    ].join('\n'));
    const sanitized = readSanitizedLogs(dir);
    assert.equal(sanitized.length, 2);
    assert.equal(sanitized[1].includes('OwnerSecret'), false);
    assert.equal(sanitized[1].includes('abc12345'), false);
    assert.equal(sanitized[1].includes('628123456789'), false);
    assert.match(sanitizeText('999@g.us'), /REDACTED_JID/);

    const diag = buildSanitizedDiagnostics(db, {
      version: '1.1.0', mode: 'mock', provider: 'mock', pairingOnly: false, sendAllowed: true,
      globalPause: false, schema: 5, whatsappStatus: 'connected', reconnectCount: 0, dataDir: dir
    });
    assert.equal(diag.version, '1.1.0');
    assert.equal(JSON.stringify(diag).includes('628123456789'), false);

    // Global search permission scoping
    db.exec("INSERT INTO groups VALUES ('g1','Grup A',1),('g2','Grup Rahasia',1)");
    db.prepare("INSERT INTO reminders(title,group_id,message,next_at,repeat_days,active) VALUES ('Jadwal A','g1','Halo',?,1,1)").run(quietTime + 3600000);
    db.prepare("INSERT INTO reminders(title,group_id,message,next_at,repeat_days,active) VALUES ('Jadwal Rahasia','g2','Halo',?,1,1)").run(quietTime + 3600000);

    const ownerHits = runGlobalSearch(db, { role: 'owner' }, 'rahasia');
    assert.equal(ownerHits.some(h => h.title.includes('Rahasia')), true);

    const staffHits = runGlobalSearch(db, { role: 'viewer', group: 'g1', grants: [] }, 'rahasia');
    assert.equal(staffHits.length, 0);
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  }
});
