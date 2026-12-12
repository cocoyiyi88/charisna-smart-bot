import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.mjs';
import { saveAutomation, duplicateAutomation, dryRunAutomation, evaluateAutomations } from '../server/automations.mjs';

test('automation studio enforces WHEN-IF-THEN, dry-run, cooldown, rate limit, idempotency, loop, pairing, and global pause guards', () => {
  const db = openStore(':memory:');
  try {
    db.exec("INSERT INTO groups VALUES ('khusus@g.us','Khusus',1),('off@g.us','Nonaktif',0)");
    const now = Date.parse('2026-12-12T08:00:00+07:00'); // 08:00 WIB

    const id = saveAutomation(db, {
      name: 'Pagi Khusus',
      enabled: true,
      triggerType: 'schedule_time',
      triggerConfig: { time: '08:00' },
      conditions: { days: [6], groupId: 'khusus@g.us' },
      actionType: 'send_reminder',
      actionConfig: { groupId: 'khusus@g.us', message: 'Halo {{nama_grup}}' },
      cooldownMinutes: 10,
      rateLimitPerDay: 2
    }, now);

    // Dry run must NOT enqueue any reminder or live execution
    const dry = dryRunAutomation(db, id, now);
    assert.equal(dry.status, 'would_run');
    assert.equal(dry.preview, 'Halo Khusus');
    assert.equal(db.prepare('SELECT count(*) AS c FROM reminders').get().c, 0);

    // Pairing-only blocks live execution
    assert.deepEqual(evaluateAutomations(db, now, { pairingOnly: true, sendAllowed: false }), []);
    // Global pause blocks live execution
    assert.deepEqual(evaluateAutomations(db, now, { pairingOnly: false, sendAllowed: true, globalPause: true }), []);

    // Loop prevention blocks re-entrant automation ID
    assert.deepEqual(evaluateAutomations(db, now, { pairingOnly: false, sendAllowed: true, activeRunIds: new Set([id]) }), []);

    // Live execution runs once and respects idempotency key for same slot
    const ran1 = evaluateAutomations(db, now, { pairingOnly: false, sendAllowed: true });
    assert.deepEqual(ran1, [id]);
    assert.equal(db.prepare('SELECT count(*) AS c FROM reminders').get().c, 1);

    // Re-running in same minute is blocked by cooldown and idempotency
    const ran2 = evaluateAutomations(db, now + 5000, { pairingOnly: false, sendAllowed: true });
    assert.deepEqual(ran2, []);

    // Duplicate creates disabled copy
    const copyId = duplicateAutomation(db, id, now);
    const copy = db.prepare('SELECT name, enabled FROM automations WHERE id=?').get(copyId);
    assert.match(copy.name, /Salinan/);
    assert.equal(copy.enabled, 0);

    // Recurring automation hits daily rate limit of 1
    const recId = saveAutomation(db, {
      name: 'Rate Limit Test',
      enabled: true,
      triggerType: 'schedule_recurring',
      triggerConfig: { intervalMinutes: 15 },
      conditions: {},
      actionType: 'create_notification',
      actionConfig: { message: 'Ping internal' },
      cooldownMinutes: 0,
      rateLimitPerDay: 1
    }, now);
    const notifications = [];
    assert.deepEqual(evaluateAutomations(db, now, { sendAllowed: true }, n => notifications.push(n)), [recId]);
    assert.equal(notifications.length, 1);
    assert.deepEqual(evaluateAutomations(db, now + 20 * 60_000, { sendAllowed: true }, n => notifications.push(n)), []);
    assert.equal(notifications.length, 1);
  } finally {
    db.close();
  }
});
