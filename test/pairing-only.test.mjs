import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { request as httpRequest } from 'node:http';
import { createServer } from 'node:net';
import { mkdtemp, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import settings from '../server/runtime.cjs';
import { createWhatsApp } from '../server/whatsapp.mjs';
import { createMockWhatsApp } from '../server/mock.mjs';
import { openStore } from '../server/store.mjs';
import { fillQueue, deliver } from '../server/scheduler.mjs';
import { planHomestay, homestayDue, deliverHomestay, routeCommand } from '../server/homestay.mjs';
import { renderReminder } from '../server/templates.mjs';
import { createServeBridge } from '../scripts/tailscale-bridge.mjs';

function fakeBaileysHarness(options = {}) {
  const sockets = [];
  const sentMessages = [];
  let saveCredsCalls = 0;

  const loadBaileys = async () => ({
    default: () => {
      const ev = new EventEmitter();
      const sock = {
        ev,
        end() {},
        signalRepository: {
          lidMapping: {
            async getPNForLID(lid) {
              return options.lidMap?.[lid] ?? null;
            }
          }
        },
        async groupFetchAllParticipating() {
          return {
            'khusus@g.us': { id: 'khusus@g.us', subject: 'Khusus' },
            'lain@g.us': { id: 'lain@g.us', subject: 'Grup Lain' }
          };
        },
        async sendMessage(jid, payload) {
          sentMessages.push({ jid, payload });
          return { key: { id: 'out-' + sentMessages.length } };
        },
        async relayMessage(jid, message) {
          sentMessages.push({ jid, payload: message });
          return 'relay-' + sentMessages.length;
        }
      };
      sockets.push(sock);
      return sock;
    },
    useMultiFileAuthState: async () => ({
      state: { creds: {}, keys: {} },
      saveCreds: async () => { saveCredsCalls += 1; }
    }),
    DisconnectReason: { loggedOut: 401 },
    downloadContentFromMessage: async () => {
      throw new Error('downloadContentFromMessage must not run in pairing mode');
    }
  });

  return {
    loadBaileys,
    sockets,
    sentMessages,
    get saveCredsCalls() { return saveCredsCalls; }
  };
}

test('pairing-only WhatsApp allows QR, session persistence, and group sync while blocking direct, media, document, and command sends including after reconnect', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'charisna-wa-pairing-'));
  const harness = fakeBaileysHarness();
  let commandCalls = 0;
  let photoCalls = 0;
  const provider = createWhatsApp(
    folder,
    () => { commandCalls += 1; return 'Balasan dilarang'; },
    async () => { photoCalls += 1; return true; },
    { deliveryMode: 'pairing', loadBaileys: harness.loadBaileys, reconnectDelay: () => 15 }
  );

  try {
    assert.equal(provider.pairingOnly, true);
    assert.equal(provider.canSend, false);
    assert.equal(provider.connected, false);
    assert.equal(provider.sendCalls, 0);

    // Direct send blocked even before connect
    await assert.rejects(
      provider.send('khusus@g.us', 'Halo sebelum konek'),
      error => error.code === 'PAIRING_ONLY_BLOCKED'
    );

    await provider.connect();
    assert.equal(harness.sockets.length, 1);
    const firstSocket = harness.sockets[0];

    // 1. QR pairing flow
    firstSocket.ev.emit('connection.update', { qr: 'qr-pairing-fixture' });
    assert.equal(provider.status, 'qr');
    assert.equal(provider.qr, 'qr-pairing-fixture');

    // Session persistence callback
    firstSocket.ev.emit('creds.update');
    assert.equal(harness.saveCredsCalls, 1);

    // Connection opens
    firstSocket.ev.emit('connection.update', { connection: 'open' });
    assert.equal(provider.connected, true);
    assert.equal(provider.qr, null);

    // 2. Group sync succeeds on fixture
    const groups = await provider.listGroups();
    assert.deepEqual(groups, [
      { id: 'khusus@g.us', name: 'Khusus' },
      { id: 'lain@g.us', name: 'Grup Lain' }
    ]);

    // 3 & 7. Direct text, image media, PDF document, and raw socket sendMessage/relayMessage are rejected
    await assert.rejects(
      provider.send('khusus@g.us', 'Pesan teks langsung'),
      error => error.code === 'PAIRING_ONLY_BLOCKED'
    );
    await assert.rejects(
      firstSocket.sendMessage('khusus@g.us', { text: 'Direct socket bypass' }),
      error => error.code === 'PAIRING_ONLY_BLOCKED'
    );
    await assert.rejects(
      firstSocket.relayMessage('khusus@g.us', { conversation: 'Relay bypass' }, {}),
      error => error.code === 'PAIRING_ONLY_BLOCKED'
    );
    await assert.rejects(
      provider.send('khusus@g.us', 'Caption gambar', {
        mime: 'image/png',
        name: 'foto.png',
        content: Buffer.from([137, 80, 78, 71])
      }),
      error => error.code === 'PAIRING_ONLY_BLOCKED'
    );
    await assert.rejects(
      provider.send('khusus@g.us', 'Caption dokumen', {
        mime: 'application/pdf',
        name: 'laporan.pdf',
        content: Buffer.from('%PDF-1.7')
      }),
      error => error.code === 'PAIRING_ONLY_BLOCKED'
    );
    assert.equal(provider.sendCalls, 0);

    // 6 & 7. Incoming commands (!menu, !ping, !selesai) and photo callback (!foto) do not execute or send replies
    for (const [idx, cmd] of ['!menu', '!ping', '!selesai'].entries()) {
      firstSocket.ev.emit('messages.upsert', {
        type: 'notify',
        messages: [{
          key: { id: 'cmd-' + idx, remoteJid: 'khusus@g.us', participant: '628111111@s.whatsapp.net', fromMe: false },
          message: { conversation: cmd }
        }]
      });
    }
    firstSocket.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [{
        key: { id: 'img-1', remoteJid: 'khusus@g.us', participant: '628111111@s.whatsapp.net', fromMe: false },
        messageTimestamp: Math.floor(Date.now() / 1000),
        message: { imageMessage: { caption: '!foto', mimetype: 'image/png', fileLength: 100 } }
      }]
    });
    assert.equal(commandCalls, 0);
    assert.equal(photoCalls, 0);

    // 8. Reconnect must NOT switch pairing to live or send messages
    firstSocket.ev.emit('connection.update', { connection: 'close', lastDisconnect: {} });
    assert.equal(provider.status, 'reconnecting');
    for (let attempt = 0; attempt < 50 && harness.sockets.length < 2; attempt++) {
      await delay(10);
    }
    assert.equal(harness.sockets.length, 2);
    const secondSocket = harness.sockets[1];
    secondSocket.ev.emit('connection.update', { connection: 'open' });
    assert.equal(provider.connected, true);
    assert.equal(provider.pairingOnly, true);
    assert.equal(provider.canSend, false);

    secondSocket.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [{
        key: { id: 'cmd-after-reconnect', remoteJid: 'khusus@g.us', participant: '628111111@s.whatsapp.net', fromMe: false },
        message: { conversation: '!ping' }
      }]
    });
    await assert.rejects(
      provider.send('khusus@g.us', 'Setelah reconnect'),
      error => error.code === 'PAIRING_ONLY_BLOCKED'
    );
    assert.equal(commandCalls, 0);
    assert.equal(harness.sentMessages.length, 0);

    // Mock pairing provider also blocks send() while permitting group sync when connected
    const mockPairing = createMockWhatsApp({ pairingOnly: true });
    assert.equal(mockPairing.pairingOnly, true);
    assert.equal(mockPairing.canSend, false);
    await assert.rejects(mockPairing.listGroups(), /Hubungkan WhatsApp/);
    await mockPairing.connect();
    assert.equal((await mockPairing.listGroups()).length, 2);
    await assert.rejects(
      mockPairing.send('homestay-mock@g.us', 'Pesan mock'),
      error => error.code === 'PAIRING_ONLY_BLOCKED'
    );
  } finally {
    provider.stop();
    await rm(folder, { recursive: true, force: true });
  }
});

test('scheduler, existing queue, homestay queue, and command router preserve state without sending or false marking in pairing mode', async () => {
  const db = openStore(':memory:');
  try {
    db.exec("INSERT INTO groups VALUES ('khusus@g.us', 'Khusus', 1)");
    planHomestay(db, 'khusus@g.us', '628111111@s.whatsapp.net', ['628222222@s.whatsapp.net']);

    const dueAt = Date.parse('2026-12-07T07:00:00+07:00');
    const overdueNextAt = dueAt - 120_000;
    db.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (1, 'Rutin', 'khusus@g.us', 'Cek kos', ?, 1, 1)")
      .run(overdueNextAt);
    db.prepare("INSERT INTO queue(id, reminder_id, due_at, status) VALUES (1, 1, ?, 'waiting')")
      .run(overdueNextAt);
    db.prepare("INSERT INTO homestay_tasks(group_id, day, title, checklist, status) VALUES ('khusus@g.us', '2026-12-06', 'Kos', '[\"Sapu\"]', 'menunggu')")
      .run();
    db.prepare("INSERT INTO homestay_queue(id, group_id, day, kind, message, status) VALUES (1, 'khusus@g.us', '2026-12-06', 'start', 'Pesan lama', 'waiting')")
      .run();

    let sendAttempts = 0;
    const pairingProvider = {
      connected: true,
      pairingOnly: true,
      canSend: false,
      async send() { sendAttempts += 1; throw new Error('must not be called'); }
    };

    // 4 & 5. Scheduler and queue deliverers skip cleanly without touching waiting items or marking missed/sent/cancelled
    fillQueue(db, dueAt, { pairingOnly: true, sendAllowed: false });
    assert.deepEqual(homestayDue(db, dueAt, { pairingOnly: true, sendAllowed: false }), []);
    await deliver(db, pairingProvider);
    await deliverHomestay(db, pairingProvider);
    await deliver(db, pairingProvider);
    await deliverHomestay(db, pairingProvider);

    // 6. Commands !menu, !ping, !selesai return null and leave tasks/command history untouched
    for (const [idx, text] of ['!menu', '!ping', '!selesai'].entries()) {
      assert.equal(
        routeCommand(db, { id: 'cmd-' + idx, group: 'khusus@g.us', sender: '628111111@s.whatsapp.net', text }, dueAt, { pairingOnly: true, sendAllowed: false }),
        null
      );
    }

    assert.equal(sendAttempts, 0);
    assert.equal(db.prepare('SELECT count(*) AS n FROM queue').get().n, 1);
    assert.equal(db.prepare('SELECT status FROM queue WHERE id=1').get().status, 'waiting');
    assert.equal(db.prepare('SELECT status FROM homestay_queue WHERE id=1').get().status, 'waiting');
    const reminder = db.prepare('SELECT active, next_at FROM reminders WHERE id=1').get();
    assert.equal(reminder.active, 1);
    assert.equal(reminder.next_at, overdueNextAt);
    assert.equal(db.prepare('SELECT count(*) AS n FROM homestay_commands').get().n, 0);
    assert.equal(db.prepare("SELECT status FROM homestay_tasks WHERE day='2026-12-06'").get().status, 'menunggu');
  } finally {
    db.close();
  }

  // Defense-in-depth: even if a stub throws PAIRING_ONLY_BLOCKED directly, waiting rows remain waiting (not uncertain/sent)
  const fallbackDb = openStore(':memory:');
  try {
    let fallbackAttempts = 0;
    const todayWib = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    fallbackDb.exec("INSERT INTO groups VALUES ('khusus@g.us', 'Khusus', 1)");
    planHomestay(fallbackDb, 'khusus@g.us', '628111111@s.whatsapp.net', []);
    fallbackDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (1, 'Rutin', 'khusus@g.us', 'Cek kos', 1000, 1, 1)").run();
    fallbackDb.prepare("INSERT INTO queue(id, reminder_id, due_at, status) VALUES (1, 1, 1000, 'waiting')").run();
    fallbackDb.prepare("INSERT INTO homestay_tasks(group_id, day, title, checklist, status) VALUES ('khusus@g.us', ?, 'Kos', '[\"Sapu\"]', 'menunggu')").run(todayWib);
    fallbackDb.prepare("INSERT INTO homestay_queue(id, group_id, day, kind, message, status) VALUES (1, 'khusus@g.us', ?, 'start', 'Hari ini', 'waiting')").run(todayWib);

    const fallbackBlockedProvider = {
      connected: true,
      async send() {
        fallbackAttempts += 1;
        throw Object.assign(new Error('Blocked'), { code: 'PAIRING_ONLY_BLOCKED' });
      }
    };
    await deliver(fallbackDb, fallbackBlockedProvider);
    await deliverHomestay(fallbackDb, fallbackBlockedProvider);
    assert.equal(fallbackAttempts, 2);
    assert.equal(fallbackDb.prepare('SELECT status FROM queue WHERE id=1').get().status, 'waiting');
    assert.equal(fallbackDb.prepare('SELECT status FROM homestay_queue WHERE id=1').get().status, 'waiting');
  } finally {
    fallbackDb.close();
  }
});

test('watchdog restart preserves pairing-only mode without sending queued messages and dashboard exposes pairing banner', { timeout: 30000 }, async () => {
  const folder = await mkdtemp(join(tmpdir(), 'charisna-pairing-restart-'));
  const reservation = createServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const origin = 'http://127.0.0.1:' + port;

  const watchdog = spawn(process.execPath, ['server/watchdog.mjs'], {
    env: {
      ...process.env,
      CHARISNA_DATA: folder,
      CHARISNA_PORT: String(port),
      CHARISNA_MODE: 'mock',
      CHARISNA_REAL_WHATSAPP: 'pairing',
      CHARISNA_NETWORK_IP: ''
    },
    stdio: 'ignore'
  });

  let workerPid;
  async function awaitWorker(previous) {
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        const health = await (await fetch(origin + '/api/health', { signal: AbortSignal.timeout(500) })).json();
        if (health.ready && health.pid && health.pid !== previous) return health;
      } catch {}
      await delay(100);
    }
    throw new Error('Worker pairing tidak siap.');
  }

  async function awaitNextHeartbeat(previousBeat) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const health = await (await fetch(origin + '/api/health', { signal: AbortSignal.timeout(500) })).json();
      if (health.heartbeat > previousBeat) return health;
      await delay(200);
    }
    throw new Error('Heartbeat worker tidak bertambah.');
  }

  try {
    const initialHealth = await awaitWorker();
    workerPid = initialHealth.pid;
    assert.equal(initialHealth.pairingOnly, true);
    assert.equal(initialHealth.sendAllowed, false);
    assert.equal(initialHealth.provider, 'mock-pairing');

    const setup = await fetch(origin + '/api/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Owner Pairing', password: 'pairing-test-password-123' })
    });
    assert.equal(setup.status, 200);
    const cookie = setup.headers.get('set-cookie').split(';')[0];

    assert.equal((await fetch(origin + '/api/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ acknowledge: true })
    })).status, 200);
    assert.equal((await fetch(origin + '/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: '{}'
    })).status, 200);
    assert.equal((await fetch(origin + '/api/group', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ id: 'homestay-mock@g.us', active: true })
    })).status, 200);

    const dashboardBefore = await (await fetch(origin + '/api/dashboard', { headers: { cookie } })).json();
    assert.equal(dashboardBefore.diagnostics.pairingOnly, true);
    assert.equal(dashboardBefore.diagnostics.sendAllowed, false);
    assert.equal(dashboardBefore.diagnostics.provider, 'mock-pairing');
    assert.equal(dashboardBefore.diagnostics.providerSendCalls, 0);

    // Untrusted proxy / remote identity headers cannot bypass localhost-only guards
    for (const spoofed of [
      { 'X-Charisna-Proxy': 'tailscale-bridge' },
      { 'Tailscale-User-Login': 'attacker@example.com' },
      { 'X-Forwarded-For': '100.64.0.10' },
      { 'X-Forwarded-Host': 'csb-server.tail139a83.ts.net' }
    ]) {
      assert.equal((await fetch(origin + '/api/health', { headers: spoofed })).status, 403);
      for (const localOnly of ['/api/setup', '/api/connect', '/api/backup/restore', '/api/system/maintenance']) {
        const res = await fetch(origin + localOnly, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie, ...spoofed },
          body: JSON.stringify({ acknowledge: true, name: 'Spoof', password: 'pairing-test-password-123' })
        });
        assert.equal(res.status, 403, `${localOnly} should reject spoofed headers`);
      }
    }

    // Verify built dashboard bundle includes the exact status banner string
    const html = await (await fetch(origin)).text();
    const asset = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
    assert.ok(asset);
    const bundle = await (await fetch(origin + asset)).text();
    assert.ok(bundle.includes('Pairing Only — Pengiriman Diblokir'));

    // Seed active overdue reminder and waiting items in queue and homestay_queue
    const db = new DatabaseSync(join(folder, 'charisna.sqlite'));
    const overdueAt = Date.now() - 120_000;
    const todayWib = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    try {
      db.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (1, 'Antrean Tertahan', 'homestay-mock@g.us', 'Jangan kirim', ?, 1, 1)")
        .run(overdueAt);
      db.prepare("INSERT INTO queue(id, reminder_id, due_at, status) VALUES (1, 1, ?, 'waiting')")
        .run(overdueAt);
      db.prepare("INSERT INTO homestay_groups(group_id, paused) VALUES ('homestay-mock@g.us', 0)")
        .run();
      db.prepare("INSERT INTO homestay_tasks(group_id, day, title, checklist, status) VALUES ('homestay-mock@g.us', ?, 'Kos', '[\"Cek\"]', 'menunggu')")
        .run(todayWib);
      db.prepare("INSERT INTO homestay_queue(id, group_id, day, kind, message, status) VALUES (1, 'homestay-mock@g.us', ?, 'start', 'Jangan kirim homestay', 'waiting')")
        .run(todayWib);
    } finally {
      db.close();
    }

    // Wait for at least one full worker interval tick before killing
    await awaitNextHeartbeat(initialHealth.heartbeat);

    // 9. Kill worker and verify watchdog restarts in pairing-only mode without sending
    process.kill(workerPid);
    const restartedHealth = await awaitWorker(workerPid);
    workerPid = restartedHealth.pid;
    assert.equal(restartedHealth.pairingOnly, true);
    assert.equal(restartedHealth.sendAllowed, false);
    assert.equal(restartedHealth.provider, 'mock-pairing');

    await awaitNextHeartbeat(restartedHealth.heartbeat);

    const login = await fetch(origin + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'pairing-test-password-123' })
    });
    assert.equal(login.status, 200);
    const afterCookie = login.headers.get('set-cookie').split(';')[0];
    const dashboardAfter = await (await fetch(origin + '/api/dashboard', { headers: { cookie: afterCookie } })).json();
    assert.equal(dashboardAfter.diagnostics.pairingOnly, true);
    assert.equal(dashboardAfter.diagnostics.sendAllowed, false);
    assert.equal(dashboardAfter.diagnostics.provider, 'mock-pairing');
    assert.equal(dashboardAfter.diagnostics.providerSendCalls, 0);

    const checkDb = new DatabaseSync(join(folder, 'charisna.sqlite'), { readOnly: true });
    try {
      assert.equal(checkDb.prepare("SELECT count(*) AS n FROM queue WHERE status<>'waiting'").get().n, 0);
      assert.equal(checkDb.prepare("SELECT status FROM queue WHERE id=1").get().status, 'waiting');
      assert.equal(checkDb.prepare("SELECT count(*) AS n FROM homestay_queue WHERE status<>'waiting'").get().n, 0);
      assert.equal(checkDb.prepare("SELECT status FROM homestay_queue WHERE id=1").get().status, 'waiting');
      const r = checkDb.prepare('SELECT active, next_at FROM reminders WHERE id=1').get();
      assert.equal(r.active, 1);
      assert.equal(r.next_at, overdueAt);
    } finally {
      checkDb.close();
    }
  } finally {
    if (watchdog.exitCode === null && watchdog.signalCode === null) {
      const exited = once(watchdog, 'exit');
      watchdog.kill();
      await exited;
    }
    if (workerPid) {
      try { process.kill(workerPid); } catch {}
    }
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('invalid configuration fails safely and normal mock and isolated live modes remain functional', async () => {
  const baseEnv = { LOCALAPPDATA: tmpdir(), CHARISNA_MODE: 'production' };

  // Missing env defaults fail-closed to disabled without allowing sends
  const missingEnvRuntime = settings.runtime({ LOCALAPPDATA: tmpdir() });
  assert.equal(missingEnvRuntime.mode, 'production');
  assert.equal(missingEnvRuntime.provider, 'disabled');
  assert.equal(missingEnvRuntime.pairingOnly, false);
  assert.equal(missingEnvRuntime.sendAllowed, false);

  // 10. Invalid CHARISNA_REAL_WHATSAPP values fail closed
  for (const invalid of ['true', 'live', '2', 'PAIRING', ' pairing ', 'yes']) {
    assert.throws(
      () => settings.runtime({ ...baseEnv, CHARISNA_REAL_WHATSAPP: invalid }),
      /CHARISNA_REAL_WHATSAPP/
    );
  }
  assert.throws(
    () => createWhatsApp(tmpdir(), null, null, { deliveryMode: 'invalid' }),
    /Mode pengiriman WhatsApp tidak valid/
  );
  // Default deliveryMode without option is fail-closed pairing
  const defaultWa = createWhatsApp(tmpdir(), null, null);
  assert.equal(defaultWa.pairingOnly, true);
  assert.equal(defaultWa.canSend, false);

  // Worker refuses to start and does not create SQLite on invalid CHARISNA_REAL_WHATSAPP
  const badDir = await mkdtemp(join(tmpdir(), 'charisna-invalid-env-'));
  try {
    const child = spawn(process.execPath, ['server/index.mjs'], {
      env: { ...process.env, CHARISNA_DATA: badDir, CHARISNA_MODE: 'production', CHARISNA_REAL_WHATSAPP: 'true' },
      stdio: 'ignore'
    });
    const [code] = await once(child, 'exit');
    assert.notEqual(code, 0);
    await assert.rejects(access(join(badDir, 'charisna.sqlite')));
  } finally {
    await rm(badDir, { recursive: true, force: true });
  }

  // Profile separation & compatibility
  const prodDisabled = settings.runtime(baseEnv);
  const prodPairing = settings.runtime({ ...baseEnv, CHARISNA_REAL_WHATSAPP: 'pairing' });
  const prodLive = settings.runtime({ ...baseEnv, CHARISNA_REAL_WHATSAPP: '1' });
  assert.equal(prodDisabled.provider, 'disabled');
  assert.equal(prodDisabled.pairingOnly, false);
  assert.equal(prodDisabled.sendAllowed, false);
  assert.equal(prodPairing.provider, 'pairing');
  assert.equal(prodPairing.pairingOnly, true);
  assert.equal(prodPairing.sendAllowed, false);
  assert.equal(prodLive.provider, 'whatsapp');
  assert.equal(prodLive.pairingOnly, false);
  assert.equal(prodLive.sendAllowed, true);
  assert.notEqual(prodPairing.profile, prodDisabled.profile);
  assert.notEqual(prodPairing.profile, prodLive.profile);

  // 11. Normal mock and isolated live mode remain functional
  const mockNormal = createMockWhatsApp();
  assert.equal(mockNormal.pairingOnly, false);
  assert.equal(mockNormal.canSend, true);
  assert.equal(mockNormal.sendCalls, 0);
  await mockNormal.connect();
  await mockNormal.send('homestay-mock@g.us', 'Halo mock');
  assert.equal(mockNormal.sendCalls, 1);

  const harness = fakeBaileysHarness();
  const liveWa = createWhatsApp(
    tmpdir(),
    event => event.text === '!ping' ? 'Bot aktif.' : null,
    null,
    { deliveryMode: 'live', loadBaileys: harness.loadBaileys }
  );
  try {
    assert.equal(liveWa.pairingOnly, false);
    assert.equal(liveWa.canSend, true);
    assert.equal(liveWa.sendCalls, 0);
    await liveWa.connect();
    const sock = harness.sockets[0];
    sock.ev.emit('connection.update', { connection: 'open' });
    await liveWa.send('khusus@g.us', 'Teks live');
    await liveWa.send('khusus@g.us', 'Gambar live', {
      mime: 'image/png',
      name: 'a.png',
      content: Buffer.from([137, 80, 78, 71])
    });
    await liveWa.send('khusus@g.us', 'PDF live', {
      mime: 'application/pdf',
      name: 'a.pdf',
      content: Buffer.from('%PDF-')
    });
    sock.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [{
        key: { id: 'live-ping', remoteJid: 'khusus@g.us', participant: '628111111@s.whatsapp.net', fromMe: false },
        message: { conversation: '!ping' }
      }]
    });
    await delay(10);
    assert.equal(liveWa.sendCalls, 4);
    assert.equal(harness.sentMessages.length, 4);
    assert.deepEqual(harness.sentMessages[0], { jid: 'khusus@g.us', payload: { text: 'Teks live' } });
    assert.equal(harness.sentMessages[1].payload.caption, 'Gambar live');
    assert.equal(harness.sentMessages[2].payload.fileName, 'a.pdf');
    assert.deepEqual(harness.sentMessages[3], { jid: 'khusus@g.us', payload: { text: 'Bot aktif.' } });
  } finally {
    liveWa.stop();
  }
});

test('schedules missed during pairing do not burst when live mode starts with notBefore guard', async () => {
  const db = openStore(':memory:');
  try {
    db.exec("INSERT INTO groups VALUES ('khusus@g.us', 'Khusus', 1)");
    const liveStartTime = Date.parse('2026-12-10T09:00:00+07:00');
    const recentMissedAt = liveStartTime - 10_000; // within 60s window before live transition
    const olderMissedAt = liveStartTime - 1_800_000; // 30 minutes before live transition
    const futureAt = liveStartTime + 10_000; // scheduled after live transition

    db.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (1, 'Terlewat dekat', 'khusus@g.us', 'Msg 1', ?, 1, 1)").run(recentMissedAt);
    db.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (2, 'Terlewat sekali', 'khusus@g.us', 'Msg 2', ?, 0, 1)").run(olderMissedAt);
    db.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (3, 'Mendatang', 'khusus@g.us', 'Msg 3', ?, 0, 1)").run(futureAt);

    // During pairing: nothing queued or marked missed
    fillQueue(db, liveStartTime - 5000, { pairingOnly: true, sendAllowed: false });
    assert.equal(db.prepare('SELECT count(*) AS n FROM queue').get().n, 0);

    // Immediately after switching to live with notBefore = liveStartTime
    const sent = [];
    const liveProvider = {
      connected: true,
      pairingOnly: false,
      canSend: true,
      async send(jid, message) { sent.push({ jid, message }); }
    };
    fillQueue(db, liveStartTime + 2000, { pairingOnly: false, sendAllowed: true, notBefore: liveStartTime });
    await deliver(db, liveProvider);

    // Both missed reminders are marked 'missed' (never queued as 'waiting' or burst-sent)
    assert.equal(sent.length, 0);
    assert.equal(db.prepare('SELECT status FROM queue WHERE reminder_id=1').get().status, 'missed');
    assert.equal(db.prepare('SELECT status FROM queue WHERE reminder_id=2').get().status, 'missed');
    assert.equal(db.prepare('SELECT next_at, active FROM reminders WHERE id=1').get().next_at, recentMissedAt + 86_400_000);
    assert.equal(db.prepare('SELECT active FROM reminders WHERE id=2').get().active, 0);

    // Future schedule fires normally once due
    fillQueue(db, liveStartTime + 15_000, { pairingOnly: false, sendAllowed: true, notBefore: liveStartTime });
    await deliver(db, liveProvider);
    assert.deepEqual(sent, [{ jid: 'khusus@g.us', message: 'Msg 3' }]);
    assert.equal(db.prepare('SELECT status FROM queue WHERE reminder_id=3').get().status, 'sent');
  } finally {
    db.close();
  }
});

test('notBefore handles exact boundary, pairing-to-live transition, legacy queue, restart crash recovery, WIB date boundary, and clock jumps', async () => {
  // A. Exact notBefore boundaries (<, ===, >), legacy rows, and pairing -> live transition
  const memDb = openStore(':memory:');
  try {
    memDb.exec("INSERT INTO groups VALUES ('khusus@g.us', 'Khusus', 1)");
    const liveStart = Date.parse('2026-12-10T10:00:00+07:00');
    const day = 86_400_000;

    // Legacy historical rows + pre-pairing waiting queue row
    memDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (1, 'Riwayat Sent', 'khusus@g.us', 'Old Sent', ?, 1, 1)").run(liveStart + day);
    memDb.prepare("INSERT INTO queue(id, reminder_id, due_at, status) VALUES (101, 1, ?, 'sent')").run(liveStart - day);
    memDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (2, 'Riwayat Uncertain', 'khusus@g.us', 'Old Uncertain', ?, 0, 0)").run(liveStart - 7_200_000);
    memDb.prepare("INSERT INTO queue(id, reminder_id, due_at, status) VALUES (102, 2, ?, 'uncertain')").run(liveStart - 7_200_000);
    memDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (3, 'Antrean Pra-Pairing', 'khusus@g.us', 'Legacy Waiting', ?, 1, 1)").run(liveStart - 120_000);
    memDb.prepare("INSERT INTO queue(id, reminder_id, due_at, status) VALUES (103, 3, ?, 'waiting')").run(liveStart - 120_000);

    // Overdue during pairing (< liveStart), exact === liveStart, and future > liveStart
    memDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (4, 'Less 1ms', 'khusus@g.us', 'Overdue -1ms', ?, 1, 1)").run(liveStart - 1);
    memDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (5, 'Less 10s', 'khusus@g.us', 'Overdue -10s', ?, 1, 1)").run(liveStart - 10_000);
    memDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (6, 'Less 45s once', 'khusus@g.us', 'Overdue -45s', ?, 0, 1)").run(liveStart - 45_000);
    memDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (7, 'Less 30m', 'khusus@g.us', 'Overdue -30m', ?, 1, 1)").run(liveStart - 1_800_000);
    memDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (8, 'Less 2h once', 'khusus@g.us', 'Overdue -2h', ?, 0, 1)").run(liveStart - 7_200_000);
    memDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (9, 'Exact Boundary', 'khusus@g.us', 'Exact Boundary', ?, 0, 1)").run(liveStart);
    memDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (10, 'After Live', 'khusus@g.us', 'Future +5s', ?, 1, 1)").run(liveStart + 5_000);

    const blockedProvider = {
      connected: true,
      pairingOnly: true,
      canSend: false,
      async send() { assert.fail('must not send during pairing'); }
    };
    for (const tick of [liveStart - 500, liveStart, liveStart + 2_000]) {
      fillQueue(memDb, tick, { pairingOnly: true, sendAllowed: false });
      await deliver(memDb, blockedProvider);
    }
    assert.equal(memDb.prepare('SELECT count(*) AS n FROM queue').get().n, 3);
    assert.equal(memDb.prepare('SELECT status FROM queue WHERE id=101').get().status, 'sent');
    assert.equal(memDb.prepare('SELECT status FROM queue WHERE id=102').get().status, 'uncertain');
    assert.equal(memDb.prepare('SELECT status FROM queue WHERE id=103').get().status, 'waiting');
    assert.equal(memDb.prepare('SELECT next_at FROM reminders WHERE id=4').get().next_at, liveStart - 1);

    const sentA = [];
    const liveProviderA = {
      connected: true,
      pairingOnly: false,
      canSend: true,
      async send(jid, message) { sentA.push({ jid, message }); }
    };
    fillQueue(memDb, liveStart + 2_000, { pairingOnly: false, sendAllowed: true, notBefore: liveStart });
    for (let i = 0; i < 10; i++) await deliver(memDb, liveProviderA);

    assert.deepEqual(sentA.map(item => item.message), ['Legacy Waiting', 'Exact Boundary']);
    assert.equal(memDb.prepare('SELECT status FROM queue WHERE id=101').get().status, 'sent');
    assert.equal(memDb.prepare('SELECT status FROM queue WHERE id=102').get().status, 'uncertain');
    assert.equal(memDb.prepare('SELECT status FROM queue WHERE id=103').get().status, 'sent');
    for (const missedId of [4, 5, 6, 7, 8]) {
      assert.equal(memDb.prepare('SELECT status FROM queue WHERE reminder_id=?').get(missedId).status, 'missed');
    }
    assert.equal(memDb.prepare('SELECT next_at, active FROM reminders WHERE id=4').get().next_at, liveStart - 1 + day);
    assert.equal(memDb.prepare('SELECT next_at FROM reminders WHERE id=5').get().next_at, liveStart - 10_000 + day);
    assert.equal(memDb.prepare('SELECT active FROM reminders WHERE id=6').get().active, 0);
    assert.equal(memDb.prepare('SELECT next_at FROM reminders WHERE id=7').get().next_at, liveStart - 1_800_000 + day);
    assert.equal(memDb.prepare('SELECT active FROM reminders WHERE id=8').get().active, 0);
    assert.equal(memDb.prepare('SELECT status FROM queue WHERE reminder_id=9').get().status, 'sent');
    assert.equal(memDb.prepare('SELECT active FROM reminders WHERE id=9').get().active, 0);
    assert.equal(memDb.prepare('SELECT status FROM queue WHERE reminder_id=10').get(), undefined);

    fillQueue(memDb, liveStart + 6_000, { pairingOnly: false, sendAllowed: true, notBefore: liveStart });
    await deliver(memDb, liveProviderA);
    assert.equal(sentA.length, 3);
    assert.equal(sentA[2].message, 'Future +5s');
    assert.equal(memDb.prepare('SELECT status FROM queue WHERE reminder_id=10').get().status, 'sent');
    assert.equal(memDb.prepare('SELECT next_at FROM reminders WHERE id=10').get().next_at, liveStart + 5_000 + day);
  } finally {
    memDb.close();
  }

  // B. Restart & crash recovery across SQLite reopen
  const diskDir = await mkdtemp(join(tmpdir(), 'charisna-notbefore-disk-'));
  const diskFile = join(diskDir, 'charisna.sqlite');
  try {
    const restartAt = Date.parse('2026-12-10T12:00:00+07:00');
    const day = 86_400_000;
    const preDb = openStore(diskFile);
    try {
      preDb.exec("INSERT INTO groups VALUES ('khusus@g.us', 'Khusus', 1)");
      preDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (1, 'Crash Sending', 'khusus@g.us', 'Do Not Resend', ?, 1, 1)").run(restartAt - 10_000 + day);
      preDb.prepare("INSERT INTO queue(id, reminder_id, due_at, status) VALUES (1, 1, ?, 'sending')").run(restartAt - 10_000);
      preDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (2, 'Waiting Before Crash', 'khusus@g.us', 'Recover Waiting', ?, 1, 1)").run(restartAt - 20_000 + day);
      preDb.prepare("INSERT INTO queue(id, reminder_id, due_at, status) VALUES (2, 2, ?, 'waiting')").run(restartAt - 20_000);
      preDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (3, 'Overdue Before Restart', 'khusus@g.us', 'Missed Restart', ?, 1, 1)").run(restartAt - 5_000);
      preDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (4, 'After Restart', 'khusus@g.us', 'Post Restart', ?, 0, 1)").run(restartAt + 4_000);
      preDb.exec("INSERT INTO homestay_groups(group_id, paused) VALUES ('khusus@g.us', 0)");
      preDb.exec("INSERT INTO homestay_queue(id, group_id, day, kind, message, status) VALUES (1, 'khusus@g.us', '2026-12-10', 'start', 'Homestay Sending', 'sending')");
    } finally {
      preDb.close();
    }

    const postDb = openStore(diskFile);
    try {
      postDb.exec("UPDATE queue SET status='uncertain' WHERE status='sending'; UPDATE homestay_queue SET status='uncertain' WHERE status='sending'");
      const sentB = [];
      const liveProviderB = {
        connected: true,
        pairingOnly: false,
        canSend: true,
        async send(jid, message) { sentB.push({ jid, message }); }
      };
      fillQueue(postDb, restartAt + 1_000, { pairingOnly: false, sendAllowed: true, notBefore: restartAt });
      for (let i = 0; i < 5; i++) await deliver(postDb, liveProviderB);

      assert.deepEqual(sentB.map(item => item.message), ['Recover Waiting']);
      assert.equal(postDb.prepare('SELECT status FROM queue WHERE id=1').get().status, 'uncertain');
      assert.equal(postDb.prepare('SELECT status FROM homestay_queue WHERE id=1').get().status, 'uncertain');
      assert.equal(postDb.prepare('SELECT status FROM queue WHERE id=2').get().status, 'sent');
      assert.equal(postDb.prepare('SELECT status FROM queue WHERE reminder_id=3').get().status, 'missed');
      assert.equal(postDb.prepare('SELECT next_at FROM reminders WHERE id=3').get().next_at, restartAt - 5_000 + day);

      fillQueue(postDb, restartAt + 4_500, { pairingOnly: false, sendAllowed: true, notBefore: restartAt });
      await deliver(postDb, liveProviderB);
      assert.equal(sentB.length, 2);
      assert.equal(sentB[1].message, 'Post Restart');
      assert.equal(postDb.prepare('SELECT status FROM queue WHERE reminder_id=4').get().status, 'sent');
    } finally {
      postDb.close();
    }
  } finally {
    await rm(diskDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }

  // C. WIB midnight boundary (23:59:55 -> 00:00:00 -> 00:00:05) and clock jumps
  const wibDb = openStore(':memory:');
  try {
    wibDb.exec("INSERT INTO groups VALUES ('khusus@g.us', 'Khusus', 1)");
    const beforeMidnight = Date.parse('2026-12-10T23:59:55+07:00');
    const midnightWib = Date.parse('2026-12-11T00:00:00+07:00');
    const afterMidnight = Date.parse('2026-12-11T00:30:00+07:00');

    wibDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (1, 'Pra Tengah Malam', 'khusus@g.us', 'Pre Midnight', ?, 1, 1)").run(beforeMidnight);
    wibDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (2, 'Tepat Tengah Malam', 'khusus@g.us', '{{nama_grup}} {{tanggal}} {{jam}}', ?, 0, 1)").run(midnightWib);
    wibDb.prepare('INSERT INTO dynamic_reminders VALUES (2)').run();
    wibDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (3, 'Dini Hari', 'khusus@g.us', 'After Midnight', ?, 1, 1)").run(afterMidnight);

    const sentC = [];
    const liveProviderC = {
      connected: true,
      pairingOnly: false,
      canSend: true,
      async send(jid, message) { sentC.push({ jid, message }); }
    };

    fillQueue(wibDb, midnightWib + 5_000, { pairingOnly: false, sendAllowed: true, notBefore: midnightWib });
    await deliver(wibDb, liveProviderC);
    await deliver(wibDb, liveProviderC);

    assert.equal(wibDb.prepare('SELECT status FROM queue WHERE reminder_id=1').get().status, 'missed');
    assert.equal(wibDb.prepare('SELECT next_at FROM reminders WHERE id=1').get().next_at, Date.parse('2026-12-11T23:59:55+07:00'));
    assert.equal(wibDb.prepare('SELECT status FROM queue WHERE reminder_id=2').get().status, 'sent');
    const expectedText = renderReminder('{{nama_grup}} {{tanggal}} {{jam}}', { name: 'Khusus', time: midnightWib });
    assert.match(expectedText, /11 Desember 2026/);
    assert.deepEqual(sentC, [{ jid: 'khusus@g.us', message: expectedText }]);

    // Clock jumps backwards before midnight, then forwards past midnight again -> zero duplicates or resends
    fillQueue(wibDb, Date.parse('2026-12-10T23:59:58+07:00'), { pairingOnly: false, sendAllowed: true, notBefore: midnightWib });
    fillQueue(wibDb, midnightWib, { pairingOnly: false, sendAllowed: true, notBefore: midnightWib });
    await deliver(wibDb, liveProviderC);
    assert.equal(wibDb.prepare('SELECT count(*) AS n FROM queue').get().n, 2);
    assert.equal(sentC.length, 1);

    // Clock jumps forwards +2h -> overdue schedule marked missed without burst
    fillQueue(wibDb, Date.parse('2026-12-11T02:00:00+07:00'), { pairingOnly: false, sendAllowed: true, notBefore: midnightWib });
    await deliver(wibDb, liveProviderC);
    assert.equal(wibDb.prepare('SELECT status FROM queue WHERE reminder_id=3').get().status, 'missed');
    assert.equal(wibDb.prepare('SELECT next_at FROM reminders WHERE id=3').get().next_at, Date.parse('2026-12-12T00:30:00+07:00'));
    assert.equal(sentC.length, 1);
  } finally {
    wibDb.close();
  }
});

test('proxy guard blocks spoofed localhost, Forwarded/X-Forwarded-For, invalid Host/Origin, bridge bypass, and unauthenticated/unauthorized connect', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'charisna-proxy-guard-'));
  const reservation = createServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const localOrigin = 'http://127.0.0.1:' + port;
  const remoteOrigin = 'https://csb-server.tail139a83.ts.net';

  const rawHttp = ({ targetPort, method = 'GET', path, headers = {}, body }) => new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    const reqHeaders = {
      ...headers,
      ...(payload !== undefined ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(payload)) } : {})
    };
    const req = httpRequest({ host: '127.0.0.1', port: targetPort, path, method, headers: reqHeaders }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        text: Buffer.concat(chunks).toString('utf8')
      }));
    });
    req.on('error', reject);
    req.end(payload);
  });

  const worker = spawn(process.execPath, ['server/index.mjs'], {
    env: {
      ...process.env,
      CHARISNA_DATA: folder,
      CHARISNA_PORT: String(port),
      CHARISNA_MODE: 'mock',
      CHARISNA_REAL_WHATSAPP: 'pairing',
      CHARISNA_NETWORK_IP: ''
    },
    stdio: ['ignore', 'pipe', 'inherit']
  });
  const bridge = createServeBridge({ origin: remoteOrigin, allowedLogin: 'owner@tailnet.test', backendPort: port });
  let bridgePort = 0;

  try {
    await Promise.race([
      once(worker.stdout, 'data'),
      once(worker, 'exit').then(([code]) => { throw new Error('Worker berhenti prematur: ' + code); })
    ]);
    bridge.listen(0, '127.0.0.1');
    await once(bridge, 'listening');
    bridgePort = bridge.address().port;

    const ownerPassword = 'proxy-guard-owner-password-123';
    const staffPassword = 'proxy-guard-staff-password-123';
    const setupRes = await rawHttp({
      targetPort: port,
      method: 'POST',
      path: '/api/setup',
      headers: { host: '127.0.0.1:' + port },
      body: { name: 'Owner Guard', password: ownerPassword }
    });
    assert.equal(setupRes.status, 200);
    const ownerCookie = setupRes.headers['set-cookie'][0].split(';')[0];

    // 1. Unauthenticated direct requests
    assert.equal((await rawHttp({ targetPort: port, method: 'POST', path: '/api/connect', headers: { host: '127.0.0.1:' + port }, body: { acknowledge: true } })).status, 401);
    assert.equal((await rawHttp({ targetPort: port, method: 'GET', path: '/api/dashboard', headers: { host: '127.0.0.1:' + port } })).status, 401);
    assert.equal((await rawHttp({ targetPort: port, method: 'GET', path: '/api/export?format=csv', headers: { host: '127.0.0.1:' + port } })).status, 401);

    // 2. Valid localhost connect + sync + group activation + staff roles
    assert.equal((await rawHttp({ targetPort: port, method: 'GET', path: '/api/health', headers: { host: '127.0.0.1:' + port } })).status, 200);
    assert.equal((await rawHttp({
      targetPort: port,
      method: 'POST',
      path: '/api/connect',
      headers: { host: '127.0.0.1:' + port, origin: localOrigin, cookie: ownerCookie },
      body: { acknowledge: true }
    })).status, 200);
    assert.equal((await rawHttp({
      targetPort: port,
      method: 'POST',
      path: '/api/sync',
      headers: { host: '127.0.0.1:' + port, origin: localOrigin, cookie: ownerCookie },
      body: {}
    })).status, 200);
    assert.equal((await rawHttp({
      targetPort: port,
      method: 'POST',
      path: '/api/group',
      headers: { host: '127.0.0.1:' + port, origin: localOrigin, cookie: ownerCookie },
      body: { id: 'homestay-mock@g.us', active: true }
    })).status, 200);

    for (const [username, role] of [['viewer1', 'viewer'], ['operator1', 'operator']]) {
      assert.equal((await rawHttp({
        targetPort: port,
        method: 'POST',
        path: '/api/account',
        headers: { host: '127.0.0.1:' + port, origin: localOrigin, cookie: ownerCookie },
        body: { username, group: 'homestay-mock@g.us', password: staffPassword, role }
      })).status, 200);
    }

    const viewerLogin = await rawHttp({
      targetPort: port,
      method: 'POST',
      path: '/api/login',
      headers: { host: '127.0.0.1:' + port, origin: localOrigin },
      body: { username: 'viewer1', password: staffPassword }
    });
    assert.equal(viewerLogin.status, 200);
    const viewerCookie = viewerLogin.headers['set-cookie'][0].split(';')[0];

    const operatorLogin = await rawHttp({
      targetPort: port,
      method: 'POST',
      path: '/api/login',
      headers: { host: '127.0.0.1:' + port, origin: localOrigin },
      body: { username: 'operator1', password: staffPassword }
    });
    assert.equal(operatorLogin.status, 200);
    const operatorCookie = operatorLogin.headers['set-cookie'][0].split(';')[0];

    // Unauthorized role connect/dashboard/export rejection
    for (const staffCookie of [viewerCookie, operatorCookie]) {
      assert.equal((await rawHttp({
        targetPort: port,
        method: 'POST',
        path: '/api/connect',
        headers: { host: '127.0.0.1:' + port, origin: localOrigin, cookie: staffCookie },
        body: { acknowledge: true }
      })).status, 403);
      assert.equal((await rawHttp({
        targetPort: port,
        method: 'GET',
        path: '/api/dashboard',
        headers: { host: '127.0.0.1:' + port, cookie: staffCookie }
      })).status, 403);
      assert.equal((await rawHttp({
        targetPort: port,
        method: 'GET',
        path: '/api/export?format=csv',
        headers: { host: '127.0.0.1:' + port, cookie: staffCookie }
      })).status, 403);
    }

    // 3. Spoofed proxy headers directly against worker (even with valid Owner cookie)
    const spoofedSets = [
      { 'x-forwarded-for': '100.64.0.10' },
      { forwarded: 'for=100.64.0.10;proto=https;host=csb-server.tail139a83.ts.net' },
      { 'x-forwarded-host': 'csb-server.tail139a83.ts.net' },
      { 'x-forwarded-proto': 'https' },
      { 'x-charisna-proxy': 'tailscale-bridge' },
      { 'tailscale-user-login': 'owner@tailnet.test' }
    ];
    for (const spoofed of spoofedSets) {
      assert.equal((await rawHttp({
        targetPort: port,
        method: 'GET',
        path: '/api/health',
        headers: { host: '127.0.0.1:' + port, ...spoofed }
      })).status, 403);
      for (const localPath of ['/api/connect', '/api/setup', '/api/backup/restore', '/api/system/maintenance']) {
        const res = await rawHttp({
          targetPort: port,
          method: 'POST',
          path: localPath,
          headers: { host: '127.0.0.1:' + port, origin: localOrigin, cookie: ownerCookie, ...spoofed },
          body: { acknowledge: true, name: 'Spoof', password: ownerPassword, confirm: 'PULIHKAN' }
        });
        assert.equal(res.status, 403, `${localPath} must block spoofed headers`);
      }
    }

    // 4. Invalid Host and invalid Origin headers directly against worker
    assert.equal((await rawHttp({
      targetPort: port,
      method: 'GET',
      path: '/api/session',
      headers: { host: 'csb-server.tail139a83.ts.net' }
    })).status, 403);
    assert.equal((await rawHttp({
      targetPort: port,
      method: 'GET',
      path: '/api/session',
      headers: { host: 'evil.example' }
    })).status, 403);
    assert.equal((await rawHttp({
      targetPort: port,
      method: 'POST',
      path: '/api/connect',
      headers: { host: '127.0.0.1:' + port, origin: 'https://evil.example', cookie: ownerCookie },
      body: { acknowledge: true }
    })).status, 403);
    assert.equal((await rawHttp({
      targetPort: port,
      method: 'POST',
      path: '/api/connect',
      headers: { host: '127.0.0.1:' + port, origin: remoteOrigin, cookie: ownerCookie },
      body: { acknowledge: true }
    })).status, 403);

    // 5. Real Serve bridge checks
    const trustedServe = {
      host: '127.0.0.1:' + bridgePort,
      'x-forwarded-host': 'csb-server.tail139a83.ts.net',
      'x-forwarded-proto': 'https',
      'tailscale-user-login': 'owner@tailnet.test'
    };
    const bridgeDash = await rawHttp({
      targetPort: bridgePort,
      method: 'GET',
      path: '/api/dashboard',
      headers: { ...trustedServe, cookie: ownerCookie }
    });
    assert.equal(bridgeDash.status, 200);
    const bridgePayload = JSON.parse(bridgeDash.text);
    assert.equal(bridgePayload.diagnostics.pairingOnly, true);
    assert.equal(bridgePayload.diagnostics.providerSendCalls, 0);
    assert.equal(bridgePayload.qr, null);
    assert.equal(bridgePayload.network.url, remoteOrigin);

    assert.equal((await rawHttp({ targetPort: bridgePort, method: 'GET', path: '/api/dashboard', headers: trustedServe })).status, 401);
    assert.equal((await rawHttp({ targetPort: bridgePort, method: 'GET', path: '/api/export?format=csv', headers: trustedServe })).status, 401);
    assert.equal((await rawHttp({ targetPort: bridgePort, method: 'GET', path: '/api/dashboard', headers: { ...trustedServe, cookie: viewerCookie } })).status, 403);
    assert.equal((await rawHttp({
      targetPort: bridgePort,
      method: 'POST',
      path: '/api/connect',
      headers: { ...trustedServe, origin: remoteOrigin, cookie: operatorCookie },
      body: { acknowledge: true }
    })).status, 403);

    for (const bypass of ['/api/connect', '/api/connect/', '/api/%63onnect', '/API/CONNECT', '/api/setup', '/api/backup/restore', '/api/system/maintenance']) {
      assert.equal((await rawHttp({
        targetPort: bridgePort,
        method: 'POST',
        path: bypass,
        headers: { ...trustedServe, origin: remoteOrigin, cookie: ownerCookie },
        body: { acknowledge: true, name: 'Remote', password: ownerPassword, confirm: 'PULIHKAN' }
      })).status, 403);
    }
    assert.equal((await rawHttp({ targetPort: bridgePort, method: 'GET', path: '/api/health', headers: { ...trustedServe, cookie: ownerCookie } })).status, 403);
    assert.equal((await rawHttp({ targetPort: bridgePort, method: 'POST', path: '/api/group', headers: { ...trustedServe, origin: 'https://evil.example', cookie: ownerCookie }, body: { id: 'homestay-mock@g.us', active: true } })).status, 403);
    assert.equal((await rawHttp({ targetPort: bridgePort, method: 'GET', path: '/api/dashboard', headers: { ...trustedServe, 'x-forwarded-host': 'evil.ts.net', cookie: ownerCookie } })).status, 403);
    assert.equal((await rawHttp({ targetPort: bridgePort, method: 'GET', path: '/api/dashboard', headers: { ...trustedServe, 'x-forwarded-proto': 'http', cookie: ownerCookie } })).status, 403);
    assert.equal((await rawHttp({ targetPort: bridgePort, method: 'GET', path: '/api/dashboard', headers: { ...trustedServe, 'tailscale-user-login': 'attacker@tailnet.test', cookie: ownerCookie } })).status, 403);
  } finally {
    await new Promise(resolve => bridge.close(resolve));
    if (worker.exitCode === null && worker.signalCode === null) {
      const exited = once(worker, 'exit');
      worker.kill();
      await exited;
    }
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('live WhatsApp resolves participantAlt, device suffix, lidMapping, and ephemeral messages for registered members', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'charisna-wa-lid-'));
  const db = openStore(':memory:');
  db.exec("INSERT INTO groups VALUES ('khusus@g.us', 'Khusus', 1)");
  planHomestay(db, 'khusus@g.us', '8617157857604@s.whatsapp.net');
  const harness = fakeBaileysHarness({
    lidMap: { '555666@lid': '8617157857604:2@s.whatsapp.net' }
  });
  const provider = createWhatsApp(
    folder,
    event => routeCommand(db, event, Date.parse('2026-12-12T08:00:00+07:00'), { pairingOnly: false, sendAllowed: true }),
    null,
    { deliveryMode: 'live', loadBaileys: harness.loadBaileys }
  );

  try {
    await provider.connect();
    const sock = harness.sockets[0];
    sock.ev.emit('connection.update', { connection: 'open' });

    sock.ev.emit('messages.upsert', {
      type: 'notify',
      messages: [
        {
          key: {
            id: 'msg-alt-1',
            remoteJid: 'khusus@g.us',
            participant: '111222@lid',
            participantAlt: '8617157857604:12@s.whatsapp.net',
            fromMe: false
          },
          message: { conversation: '!ping' }
        },
        {
          key: {
            id: 'msg-lidmap-2',
            remoteJid: 'khusus@g.us',
            participant: '555666@lid',
            fromMe: false
          },
          message: { ephemeralMessage: { message: { extendedTextMessage: { text: '!ping' } } } }
        },
        {
          key: {
            id: 'msg-unknown-3',
            remoteJid: 'khusus@g.us',
            participant: '999999@lid',
            fromMe: false
          },
          message: { conversation: '!ping' }
        }
      ]
    });

    await delay(50);
    assert.equal(provider.sendCalls, 2);
    assert.deepEqual(harness.sentMessages, [
      { jid: 'khusus@g.us', payload: { text: 'Bot aktif.' } },
      { jid: 'khusus@g.us', payload: { text: 'Bot aktif.' } }
    ]);
  } finally {
    provider.stop();
    db.close();
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
