import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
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

function fakeBaileysHarness() {
  const sockets = [];
  const sentMessages = [];
  let saveCredsCalls = 0;

  const loadBaileys = async () => ({
    default: () => {
      const ev = new EventEmitter();
      const sock = {
        ev,
        end() {},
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
