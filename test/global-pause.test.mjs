import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.mjs';
import { fillQueue, deliver } from '../server/scheduler.mjs';
import { planHomestay, homestayDue, deliverHomestay, routeCommand } from '../server/homestay.mjs';
import { createWhatsApp } from '../server/whatsapp.mjs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('global pause stops regular queue, Homestay queue, overdue bursts, and WhatsApp command replies even when activated mid-flight', async () => {
  const db = openStore(':memory:');
  const waDir = await mkdtemp(join(tmpdir(), 'charisna-wa-pause-'));
  try {
    const now = Date.parse('2026-12-12T10:00:00+07:00'); // 10:00 WIB Saturday (non-cleaning day for auto, manual queue fine)
    db.exec("INSERT INTO groups VALUES ('khusus@g.us', 'Khusus', 1)");
    planHomestay(db, 'khusus@g.us', '628111111111@s.whatsapp.net', ['628222222222@s.whatsapp.net']);
    const todayWib = '2026-12-12';
    db.prepare("INSERT INTO homestay_tasks(group_id,day,title,checklist,status) VALUES (?,?,?,'[\"Cek\"]','menunggu')")
      .run('khusus@g.us', todayWib, 'Kos Uji');

    // Regular #1 and Regular #2 waiting in queue; plus 1 overdue reminder for burst check after resume.
    db.prepare("INSERT INTO reminders(id,title,group_id,message,next_at,repeat_days,active) VALUES (1,'Reg 1','khusus@g.us','Pesan 1',?,0,1)").run(now - 5000);
    db.prepare("INSERT INTO reminders(id,title,group_id,message,next_at,repeat_days,active) VALUES (2,'Reg 2','khusus@g.us','Pesan 2',?,0,1)").run(now - 2000);
    db.prepare("INSERT INTO reminders(id,title,group_id,message,next_at,repeat_days,active) VALUES (3,'Lama Terlewat','khusus@g.us','Jangan burst',?,0,1)").run(now - 180_000);
    db.prepare("INSERT INTO queue(id,reminder_id,due_at,status) VALUES (1,1,?,'waiting'),(2,2,?,'waiting')").run(now - 5000, now - 2000);
    db.prepare("INSERT INTO homestay_queue(id,group_id,day,kind,message,status) VALUES (1,'khusus@g.us',?,'start','Checklist Homestay','waiting')").run(todayWib);

    const isGlobalPause = () => db.prepare("SELECT value FROM app_settings WHERE key='global_pause'").get()?.value === '1';

    let signalFirstInFlight;
    const firstInFlight = new Promise(r => { signalFirstInFlight = r; });
    let releaseFirstSend;
    const gateFirstSend = new Promise(r => { releaseFirstSend = r; });

    const sentPayloads = [];
    const provider = {
      connected: true,
      pairingOnly: false,
      canSend: true,
      get sendCalls() { return sentPayloads.length; },
      async send(jid, message) {
        if (sentPayloads.length === 0) {
          signalFirstInFlight();
          await gateFirstSend;
        }
        sentPayloads.push({ jid, message });
      }
    };

    // Start delivery cycle; provider holds on Regular #1.
    const cycle = (async () => {
      await deliver(db, provider, { isGlobalPause });
      await deliverHomestay(db, provider, { isGlobalPause });
    })();

    await firstInFlight;
    assert.equal(db.prepare('SELECT status FROM queue WHERE id=1').get().status, 'sending');

    // Activate global pause while Regular #1 is in flight.
    db.prepare("INSERT INTO app_settings(key,value) VALUES ('global_pause','1') ON CONFLICT(key) DO UPDATE SET value=excluded.value").run();

    // Release first send -> Regular #1 finishes, but Regular #2 and Homestay #1 MUST NOT start!
    releaseFirstSend();
    await cycle;
    await deliver(db, provider, { isGlobalPause });
    await deliverHomestay(db, provider, { isGlobalPause });

    assert.equal(sentPayloads.length, 1);
    assert.equal(sentPayloads[0].message, 'Pesan 1');
    assert.equal(db.prepare('SELECT status FROM queue WHERE id=1').get().status, 'sent');
    assert.equal(db.prepare('SELECT status FROM queue WHERE id=2').get().status, 'waiting');
    assert.equal(db.prepare('SELECT status FROM homestay_queue WHERE id=1').get().status, 'waiting');

    // Incoming commands & direct WhatsApp sends must also be blocked while globally paused.
    assert.equal(routeCommand(db, { id: 'cmd-1', group: 'khusus@g.us', sender: '628111111111@s.whatsapp.net', text: '!ping', fromMe: false }, now, { isGlobalPause }), null);
    assert.deepEqual(homestayDue(db, now, { isGlobalPause }), []);

    const waSent = [];
    const waHandlers = {};
    const wa = createWhatsApp(
      waDir,
      ev => routeCommand(db, ev, now, { pairingOnly: false, sendAllowed: true, isGlobalPause }),
      null,
      {
        deliveryMode: 'live',
        isPaused: isGlobalPause,
        loadBaileys: async () => ({
          default: () => ({
            user: { id: '628000000000@s.whatsapp.net' },
            ev: {
              on(evt, fn) { waHandlers[evt] = fn; }
            },
            async sendMessage(jid, payload) { waSent.push({ jid, payload }); },
            end() {}
          }),
          useMultiFileAuthState: async () => ({ state: {}, saveCreds: async () => {} }),
          DisconnectReason: { loggedOut: 401 },
          downloadContentFromMessage: async () => []
        })
      }
    );
    await wa.connect();
    waHandlers['connection.update']({ connection: 'open' });
    await assert.rejects(() => wa.send('khusus@g.us', 'Blocked'), { code: 'GLOBAL_PAUSE_ACTIVE' });
    waHandlers['messages.upsert']({
      type: 'notify',
      messages: [{ key: { id: 'm1', remoteJid: 'khusus@g.us', participant: '628111111111@s.whatsapp.net', fromMe: false }, message: { conversation: '!ping' } }]
    });
    await new Promise(r => setTimeout(r, 40));
    assert.equal(waSent.length, 0);
    assert.equal(wa.sendCalls, 0);

    // Resume sending: overdue reminder goes missed (no burst), Regular #1 stays sent (no duplicate), Regular #2 & Homestay #1 send once.
    db.prepare("INSERT INTO app_settings(key,value) VALUES ('global_pause','0') ON CONFLICT(key) DO UPDATE SET value=excluded.value").run();
    fillQueue(db, now, { isGlobalPause });
    assert.equal(db.prepare('SELECT status FROM queue WHERE reminder_id=3').get().status, 'missed');

    await deliver(db, provider, { isGlobalPause });
    await deliver(db, provider, { isGlobalPause });
    await deliverHomestay(db, provider, { isGlobalPause });

    assert.equal(sentPayloads.length, 3);
    assert.deepEqual(sentPayloads.map(x => x.message), ['Pesan 1', 'Pesan 2', 'Checklist Homestay']);
    assert.equal(db.prepare('SELECT status FROM queue WHERE id=1').get().status, 'sent');
    assert.equal(db.prepare('SELECT status FROM queue WHERE id=2').get().status, 'sent');
    assert.equal(db.prepare('SELECT status FROM homestay_queue WHERE id=1').get().status, 'sent');
    assert.equal(db.prepare('SELECT count(*) AS c FROM queue WHERE reminder_id=1').get().c, 1);

    wa.stop();
  } finally {
    db.close();
    await rm(waDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  }
});
