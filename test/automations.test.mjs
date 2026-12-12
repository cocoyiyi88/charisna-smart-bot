import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/store.mjs';
import { fillQueue, deliver } from '../server/scheduler.mjs';
import { planHomestay } from '../server/homestay.mjs';
import {
  saveAutomation,
  assertAutomationActivatable,
  duplicateAutomation,
  dryRunAutomation,
  evaluateAutomations,
  triggerCommandAutomations,
  markAutomationDeliveredByMessageId
} from '../server/automations.mjs';

test('automation studio rejects unsupported options, enforces active targets, and tracks evaluated->queued->provider_called->delivered across restart', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'charisna-auto-'));
  const dbPath = join(dir, 'charisna.sqlite');
  let db = openStore(dbPath);
  try {
    db.exec("INSERT INTO groups VALUES ('khusus@g.us','Khusus',1),('off@g.us','Nonaktif',0)");
    planHomestay(db, 'khusus@g.us', '628111111111@s.whatsapp.net', ['628222222222@s.whatsapp.net']);
    const now = Date.parse('2026-12-12T08:00:00+07:00'); // 08:00 WIB

    // Unsupported options are rejected explicitly
    assert.throws(() => saveAutomation(db, {
      name: 'Belum siap trigger',
      enabled: false,
      triggerType: 'integration_event',
      actionType: 'create_notification',
      actionConfig: { message: 'Tes' }
    }, now), /belum tersedia/i);

    assert.throws(() => saveAutomation(db, {
      name: 'Belum siap action',
      enabled: false,
      triggerType: 'schedule_time',
      triggerConfig: { time: '08:00' },
      actionType: 'send_attachment',
      actionConfig: { groupId: 'khusus@g.us', message: 'Tes' }
    }, now), /belum aktif/i);

    // Enabling with empty target / inactive group / missing template must fail validation
    assert.throws(() => saveAutomation(db, {
      name: 'Kosong target',
      enabled: true,
      triggerType: 'schedule_time',
      triggerConfig: { time: '08:00' },
      actionType: 'send_reminder',
      actionConfig: { message: 'Halo' }
    }, now), /grup aktif/i);

    assert.throws(() => saveAutomation(db, {
      name: 'Grup nonaktif',
      enabled: true,
      triggerType: 'schedule_time',
      triggerConfig: { time: '08:00' },
      actionType: 'send_reminder',
      actionConfig: { groupId: 'off@g.us', message: 'Halo' }
    }, now), /tidak aktif/i);

    const draftBadId = saveAutomation(db, {
      name: 'Draft kosong',
      enabled: false,
      triggerType: 'schedule_time',
      triggerConfig: { time: '08:00' },
      actionType: 'send_reminder',
      actionConfig: { message: 'Halo' }
    }, now);
    assert.throws(() => assertAutomationActivatable(db, db.prepare('SELECT * FROM automations WHERE id=?').get(draftBadId)), /grup aktif/i);

    // If group becomes inactive AFTER rule activation, runtime logs explicit failed status
    const disabledLaterId = saveAutomation(db, {
      name: 'Target Akan Mati',
      enabled: true,
      triggerType: 'schedule_time',
      triggerConfig: { time: '08:00' },
      actionType: 'send_reminder',
      actionConfig: { groupId: 'khusus@g.us', message: 'Halo {{nama_grup}}' }
    }, now);
    db.exec("UPDATE groups SET active=0 WHERE id='khusus@g.us'");
    assert.deepEqual(evaluateAutomations(db, now, { pairingOnly: false, sendAllowed: true }), []);
    const failRun = db.prepare('SELECT status, detail FROM automation_runs WHERE automation_id=? ORDER BY id DESC LIMIT 1').get(disabledLaterId);
    assert.equal(failRun.status, 'failed');
    assert.match(failRun.detail, /tidak aktif/i);
    db.exec("UPDATE groups SET active=1 WHERE id='khusus@g.us'");
    db.prepare('DELETE FROM automations WHERE id=?').run(disabledLaterId);

    // Full schedule_time rule -> Dry run -> Live queue -> Deliver without receipt -> Receipt ACK -> Restart idempotency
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

    // Dry run logs 'evaluated' without queuing
    const dry = dryRunAutomation(db, id, now);
    assert.equal(dry.status, 'would_run');
    assert.equal(dry.runStatus, 'evaluated');
    assert.equal(dry.preview, 'Halo Khusus');
    assert.equal(db.prepare('SELECT count(*) AS c FROM queue').get().c, 0);
    assert.equal(db.prepare("SELECT status FROM automation_runs WHERE automation_id=? AND mode='dry-run'").get(id).status, 'evaluated');

    // Pairing, globalPause, and activeRunIds loop guard block execution
    assert.deepEqual(evaluateAutomations(db, now, { pairingOnly: true, sendAllowed: false }), []);
    assert.deepEqual(evaluateAutomations(db, now, { pairingOnly: false, sendAllowed: true, globalPause: true }), []);
    assert.deepEqual(evaluateAutomations(db, now, { pairingOnly: false, sendAllowed: true, activeRunIds: new Set([id]) }), []);

    // Live evaluate queues directly into queue (status='queued')
    const ran1 = evaluateAutomations(db, now, { pairingOnly: false, sendAllowed: true });
    assert.deepEqual(ran1, [id]);
    assert.equal(db.prepare("SELECT status FROM automation_runs WHERE automation_id=? AND mode='live'").get(id).status, 'queued');
    assert.equal(db.prepare("SELECT count(*) AS c FROM queue WHERE status='waiting'").get().c, 1);

    // Reopen SQLite file (simulating restart) -> idempotency still holds for same WIB slot
    db.close();
    db = openStore(dbPath);
    assert.deepEqual(evaluateAutomations(db, now + 5000, { pairingOnly: false, sendAllowed: true }), []);

    // Deliver without receipt -> provider_called, then Baileys messages.update ACK upgrades to delivered
    const sentMsgs = [];
    const mockProvider = {
      connected: true,
      pairingOnly: false,
      canSend: true,
      async send(jid, msg) {
        sentMsgs.push({ jid, msg });
        return { key: { id: 'wa-msg-42' } };
      }
    };
    await deliver(db, mockProvider, {});
    assert.equal(sentMsgs.length, 1);
    assert.equal(db.prepare("SELECT status FROM automation_runs WHERE automation_id=? AND mode='live'").get(id).status, 'provider_called');
    assert.equal(markAutomationDeliveredByMessageId(db, 'wa-msg-42'), 1);
    assert.equal(db.prepare("SELECT status FROM automation_runs WHERE automation_id=? AND mode='live'").get(id).status, 'delivered');

    // Complete whatsapp_command automation flow + schedule_followup transition
    const cmdAutoId = saveAutomation(db, {
      name: 'Balas Perintah',
      enabled: true,
      triggerType: 'whatsapp_command',
      triggerConfig: { command: 'cekstatus', groupId: 'khusus@g.us' },
      conditions: { groupId: 'khusus@g.us', role: 'any' },
      actionType: 'send_reminder',
      actionConfig: { groupId: 'khusus@g.us', message: 'Status grup {{nama_grup}} oke' },
      cooldownMinutes: 0,
      rateLimitPerDay: 5
    }, now);

    // Unlisted sender or fromMe must not trigger
    assert.deepEqual(triggerCommandAutomations(db, { id: 'e0', group: 'khusus@g.us', sender: '628999999@s.whatsapp.net', text: '!cekstatus', fromMe: false }, now, { sendAllowed: true }), []);
    assert.deepEqual(triggerCommandAutomations(db, { id: 'e1', group: 'khusus@g.us', sender: '628222222222@s.whatsapp.net', text: '!cekstatus', fromMe: true }, now, { sendAllowed: true }), []);

    // Authorized member triggers once; duplicate event ID blocked
    assert.deepEqual(triggerCommandAutomations(db, { id: 'e2', group: 'khusus@g.us', sender: '628222222222@s.whatsapp.net', text: '!cekstatus', fromMe: false }, now, { sendAllowed: true }), [cmdAutoId]);
    assert.deepEqual(triggerCommandAutomations(db, { id: 'e2', group: 'khusus@g.us', sender: '628222222222@s.whatsapp.net', text: '!cekstatus', fromMe: false }, now + 1000, { sendAllowed: true }), []);
    await deliver(db, {
      connected: true,
      pairingOnly: false,
      canSend: true,
      async send() { return { delivered: true, messageId: 'wa-msg-99' }; }
    }, {});
    assert.equal(db.prepare('SELECT status FROM automation_runs WHERE automation_id=? ORDER BY id DESC LIMIT 1').get(cmdAutoId).status, 'delivered');

    // Follow-up transitions: evaluated -> fillQueue -> queued
    const followId = saveAutomation(db, {
      name: 'Followup',
      enabled: true,
      triggerType: 'schedule_recurring',
      triggerConfig: { intervalMinutes: 30 },
      conditions: { groupId: 'khusus@g.us' },
      actionType: 'schedule_followup',
      actionConfig: { groupId: 'khusus@g.us', message: 'Follow up', delayMinutes: 1 },
      cooldownMinutes: 0,
      rateLimitPerDay: 1
    }, now);
    assert.equal(evaluateAutomations(db, now, { sendAllowed: true }).includes(followId), true);
    assert.equal(db.prepare('SELECT status FROM automation_runs WHERE automation_id=? ORDER BY id DESC LIMIT 1').get(followId).status, 'evaluated');
    fillQueue(db, now + 60_000, {});
    assert.equal(db.prepare('SELECT status FROM automation_runs WHERE automation_id=? ORDER BY id DESC LIMIT 1').get(followId).status, 'queued');

    // Duplicate creates disabled copy
    const copyId = duplicateAutomation(db, id, now);
    const copy = db.prepare('SELECT name, enabled FROM automations WHERE id=?').get(copyId);
    assert.match(copy.name, /Salinan/);
    assert.equal(copy.enabled, 0);
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  }
});
