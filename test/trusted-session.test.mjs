import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword, hashSessionToken, sessionManager } from '../server/auth.mjs';
import { openStore, SCHEMA_VERSION } from '../server/store.mjs';
import { prepareDatabase } from '../server/data-recovery.mjs';
import { createServeBridge } from '../scripts/tailscale-bridge.mjs';

async function freePort() {
  const srv = createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const port = srv.address().port;
  await new Promise(resolve => srv.close(resolve));
  return port;
}

async function startWorker(dataDir, port) {
  const child = spawn(process.execPath, ['server/index.mjs'], {
    env: {
      ...process.env,
      CHARISNA_PORT: String(port),
      CHARISNA_DATA: dataDir,
      CHARISNA_MODE: 'mock',
      CHARISNA_REAL_WHATSAPP: '0',
      CHARISNA_NETWORK_IP: '203.0.113.1'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(([code]) => { throw new Error('Worker exited prematurely: ' + code); })
  ]);
  return child;
}

async function stopWorker(child) {
  if (child && child.exitCode === null && child.signalCode === null) {
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  }
}

test('trusted persistent session survives worker restart, stores only token hashes, and supports revocation and password rotation', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'charisna-trusted-'));
  const port1 = await freePort();
  let worker = await startWorker(dir, port1);
  let base = 'http://127.0.0.1:' + port1;
  const password = 'owner-trusted-password-123';

  try {
    assert.equal((await fetch(base + '/api/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Owner Trusted', password })
    })).status, 200);

    // Login Device A with "Ingat perangkat ini" (90 days)
    const loginA = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'owner', password, remember: true, durationDays: 90, deviceLabel: 'Laptop Owner' })
    });
    assert.equal(loginA.status, 200);
    const setCookieA = loginA.headers.get('set-cookie');
    assert.match(setCookieA, /HttpOnly/);
    assert.match(setCookieA, /SameSite=Strict/);
    assert.match(setCookieA, /Max-Age=7776000/);
    const cookieA = setCookieA.split(';')[0];
    const rawTokenA = cookieA.split('=')[1];

    // Login Device B with 30 days
    const loginB = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'owner', password, remember: true, durationDays: 30, deviceLabel: 'Infinix' })
    });
    assert.equal(loginB.status, 200);
    const cookieB = loginB.headers.get('set-cookie').split(';')[0];

    // Cross-origin CSRF attempt rejected
    assert.equal((await fetch(base + '/api/sessions/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example', cookie: cookieA },
      body: JSON.stringify({ all: true })
    })).status, 403);

    // Stop worker completely & restart on a new port to simulate desktop/server restart
    await stopWorker(worker);
    const port2 = await freePort();
    worker = await startWorker(dir, port2);
    base = 'http://127.0.0.1:' + port2;

    // Session A and B both work immediately after restart without password
    const sessA = await (await fetch(base + '/api/session', { headers: { cookie: cookieA } })).json();
    assert.equal(sessA.signedIn, true);
    assert.equal(sessA.persistent, true);
    assert.equal(sessA.durationDays, 90);
    assert.equal(sessA.role, 'owner');

    const sessB = await (await fetch(base + '/api/session', { headers: { cookie: cookieB } })).json();
    assert.equal(sessB.signedIn, true);
    assert.equal(sessB.durationDays, 30);

    // Hijacked/forged token rejected
    const forged = await (await fetch(base + '/api/session', { headers: { cookie: 'charisna_session=0000deadbeef' } })).json();
    assert.equal(forged.signedIn, false);
    assert.equal((await fetch(base + '/api/dashboard', { headers: { cookie: 'charisna_session=0000deadbeef' } })).status, 401);

    // Verify SQLite stores ONLY hash, never raw token or plaintext password
    const db = new DatabaseSync(join(dir, 'charisna.sqlite'), { readOnly: true });
    try {
      const rows = db.prepare('SELECT id, token_hash, device_label FROM trusted_sessions').all();
      assert.equal(rows.some(r => r.token_hash === hashSessionToken(rawTokenA)), true);
      assert.equal(rows.some(r => r.token_hash === rawTokenA), false);
    } finally {
      db.close();
    }

    // Revoke single Device B using Device A
    const sessionsList = await (await fetch(base + '/api/sessions', { headers: { cookie: cookieA } })).json();
    const targetB = sessionsList.sessions.find(s => s.deviceLabel === 'Infinix');
    assert.ok(targetB);
    assert.equal((await fetch(base + '/api/sessions/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ id: targetB.id })
    })).status, 200);
    assert.equal((await fetch(base + '/api/dashboard', { headers: { cookie: cookieB } })).status, 401);

    // Create a Viewer staff account and verify cross-role isolation
    assert.equal((await fetch(base + '/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: cookieA }, body: '{}' })).status, 409);
    assert.equal((await fetch(base + '/api/connect', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: cookieA }, body: '{"acknowledge":true}' })).status, 200);
    assert.equal((await fetch(base + '/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: cookieA }, body: '{}' })).status, 200);
    assert.equal((await fetch(base + '/api/group', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: cookieA }, body: '{"id":"homestay-mock@g.us","active":true}' })).status, 200);
    assert.equal((await fetch(base + '/api/account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ username: 'staf1', password: 'staf-password-123', role: 'viewer', group: 'homestay-mock@g.us' })
    })).status, 200);

    const loginStaff = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'staf1', password: 'staf-password-123', remember: true })
    });
    const cookieStaff = loginStaff.headers.get('set-cookie').split(';')[0];
    assert.equal((await fetch(base + '/api/dashboard', { headers: { cookie: cookieStaff } })).status, 403);
    assert.equal((await fetch(base + '/api/account/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cookieStaff },
      body: JSON.stringify({ currentPassword: password, newPassword: 'new-owner-password-999' })
    })).status, 403);

    // Another Owner session C, then Owner changes password -> C gets revoked while A stays valid
    const loginC = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'owner', password, remember: true, deviceLabel: 'Device C' })
    });
    const cookieC = loginC.headers.get('set-cookie').split(';')[0];
    assert.equal((await fetch(base + '/api/account/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ currentPassword: password, newPassword: 'new-owner-password-999', revokeOthers: true })
    })).status, 200);
    assert.equal((await fetch(base + '/api/dashboard', { headers: { cookie: cookieC } })).status, 401);
    assert.equal((await fetch(base + '/api/dashboard', { headers: { cookie: cookieA } })).status, 200);
  } finally {
    await stopWorker(worker);
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('sliding renewal rotates token and rejects expired session, and schema 4 migrates cleanly to 5', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'charisna-migrate5-'));
  const file = join(dir, 'charisna.sqlite');
  const legacy = new DatabaseSync(file);
  legacy.exec('PRAGMA user_version = 4; CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, password TEXT NOT NULL);');
  legacy.prepare('INSERT INTO users VALUES (1,?,?)').run('Legacy Owner', hashPassword('legacy-password-123'));
  legacy.close();

  const db = await prepareDatabase(file);
  try {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION);
    assert.equal(db.prepare('SELECT name FROM users WHERE id=1').get().name, 'Legacy Owner');

    const mgr = sessionManager(() => db);
    const headers = {};
    const res = { setHeader(k, v) { headers[k.toLowerCase()] = v; } };
    const created = mgr.create(res, true, 'owner', { remember: true, durationDays: 90, userAgent: 'Mozilla/5.0 Android' });
    const rawCookie = headers['set-cookie'].split(';')[0];
    assert.match(headers['set-cookie'], /; Secure/);

    // Age last_seen by 2 days to trigger sliding token rotation
    const twoDaysAgo = Date.now() - 2 * 86_400_000;
    db.prepare('UPDATE trusted_sessions SET last_seen=? WHERE id=?').run(twoDaysAgo, created.id);
    const rotateHeaders = {};
    const rotated = mgr.touchAndMaybeRenew(
      { headers: { cookie: rawCookie } },
      { setHeader(k, v) { rotateHeaders[k.toLowerCase()] = v; } },
      true
    );
    assert.ok(rotated);
    assert.ok(rotateHeaders['set-cookie']);
    const newCookie = rotateHeaders['set-cookie'].split(';')[0];
    assert.notEqual(newCookie, rawCookie);
    assert.equal(mgr.account({ headers: { cookie: rawCookie } }, Date.now() + 10_000), 'owner');
    assert.equal(mgr.account({ headers: { cookie: rawCookie } }, Date.now() + 65_000), null);
    assert.equal(mgr.account({ headers: { cookie: newCookie } }), 'owner');

    // Expire token and confirm rejection
    db.prepare('UPDATE trusted_sessions SET expires_at=? WHERE id=?').run(Date.now() - 1000, created.id);
    assert.equal(mgr.account({ headers: { cookie: newCookie } }), null);
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }

  const memDb = openStore(':memory:');
  memDb.close();
});

test('two-tab concurrent 24h rotation, remote bridge Secure cookies & route guards, and self-session revocation work safely', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'charisna-rot-bridge-'));
  const port = await freePort();
  const bridgePort = await freePort();
  const worker = await startWorker(dir, port);
  const localOrigin = 'http://127.0.0.1:' + port;
  const remoteOrigin = 'https://charisna-test.ts.net';
  const bridge = createServeBridge({
    origin: remoteOrigin,
    allowedLogin: 'owner@ts.example',
    backendPort: port
  });
  await new Promise(resolve => bridge.listen(bridgePort, '127.0.0.1', resolve));
  const bridgeBase = 'http://127.0.0.1:' + bridgePort;
  const bridgeHeaders = {
    'x-forwarded-host': 'charisna-test.ts.net',
    'x-forwarded-proto': 'https',
    'tailscale-user-login': 'owner@ts.example',
    Origin: remoteOrigin
  };

  try {
    const password = 'owner-bridge-password-123';
    // Setup rejected via remote bridge (403)
    assert.equal((await fetch(bridgeBase + '/api/setup', {
      method: 'POST',
      headers: { ...bridgeHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Hacker', password })
    })).status, 403);

    // Local setup succeeds
    assert.equal((await fetch(localOrigin + '/api/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Owner', password })
    })).status, 200);

    // Remote login via Tailscale bridge sets HttpOnly; SameSite=Strict; Secure
    const remoteLogin = await fetch(bridgeBase + '/api/login', {
      method: 'POST',
      headers: { ...bridgeHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'owner', password, remember: true, durationDays: 90 })
    });
    assert.equal(remoteLogin.status, 200);
    const remoteSetCookie = remoteLogin.headers.get('set-cookie');
    assert.match(remoteSetCookie, /HttpOnly/);
    assert.match(remoteSetCookie, /SameSite=Strict/);
    assert.match(remoteSetCookie, /; Secure/);
    const remoteCookie = remoteSetCookie.split(';')[0];

    // Sensitive routes stay blocked through remote bridge even with valid Owner session
    for (const [m, p, b] of [
      ['GET', '/api/health', null],
      ['POST', '/api/connect', { acknowledge: true }],
      ['POST', '/api/whatsapp/reconnect', {}],
      ['POST', '/api/account/password', { currentPassword: password, newPassword: 'new-password-1234' }],
      ['POST', '/api/backup/restore', { confirm: 'PULIHKAN', password, created: 1 }],
      ['POST', '/api/system/maintenance', { confirm: 'HENTIKAN', password }]
    ]) {
      const r = await fetch(bridgeBase + p, {
        method: m,
        headers: { ...bridgeHeaders, cookie: remoteCookie, ...(b ? { 'Content-Type': 'application/json' } : {}) },
        body: b ? JSON.stringify(b) : undefined
      });
      assert.equal(r.status, 403, `Expected 403 on remote ${p}`);
    }

    // Age session past 24h to trigger sliding rotation across TWO concurrent tabs
    const db = new DatabaseSync(join(dir, 'charisna.sqlite'));
    try {
      db.exec('PRAGMA busy_timeout=5000');
      db.prepare('UPDATE trusted_sessions SET last_seen=?').run(Date.now() - 25 * 3600_000);
    } finally {
      db.close();
    }

    const [tab1, tab2] = await Promise.all([
      fetch(bridgeBase + '/api/session', { headers: { 'x-forwarded-host': 'charisna-test.ts.net', 'x-forwarded-proto': 'https', 'tailscale-user-login': 'owner@ts.example', cookie: remoteCookie } }),
      fetch(bridgeBase + '/api/session', { headers: { 'x-forwarded-host': 'charisna-test.ts.net', 'x-forwarded-proto': 'https', 'tailscale-user-login': 'owner@ts.example', cookie: remoteCookie } })
    ]);
    assert.equal(tab1.status, 200);
    assert.equal(tab2.status, 200);
    assert.equal((await tab1.json()).signedIn, true);
    assert.equal((await tab2.json()).signedIn, true);
    const setCookies = [tab1.headers.get('set-cookie'), tab2.headers.get('set-cookie')].filter(Boolean);
    assert.equal(setCookies.length, 1, 'Exactly one tab wins atomic CAS rotation');
    assert.match(setCookies[0], /; Secure/);
    const rotatedCookie = setCookies[0].split(';')[0];
    assert.notEqual(rotatedCookie, remoteCookie);

    // Pre-rotation cookie still works inside 60s grace, expires when prev_valid_until passes
    assert.equal((await fetch(localOrigin + '/api/dashboard', { headers: { cookie: remoteCookie } })).status, 200);
    const dbExpireGrace = new DatabaseSync(join(dir, 'charisna.sqlite'));
    try {
      dbExpireGrace.exec('PRAGMA busy_timeout=5000');
      dbExpireGrace.prepare('UPDATE trusted_sessions SET prev_valid_until=?').run(Date.now() - 1000);
    } finally {
      dbExpireGrace.close();
    }
    assert.equal((await fetch(localOrigin + '/api/dashboard', { headers: { cookie: remoteCookie } })).status, 401);
    assert.equal((await fetch(localOrigin + '/api/dashboard', { headers: { cookie: rotatedCookie } })).status, 200);

    // Current device self-revocation clears cookie and locks out immediately
    const listRes = await (await fetch(localOrigin + '/api/sessions', { headers: { cookie: rotatedCookie } })).json();
    assert.ok(listRes.currentId);
    const revokeSelf = await fetch(localOrigin + '/api/sessions/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: rotatedCookie },
      body: JSON.stringify({ id: listRes.currentId })
    });
    assert.equal(revokeSelf.status, 200);
    assert.match(revokeSelf.headers.get('set-cookie'), /Max-Age=0/);
    assert.equal((await fetch(localOrigin + '/api/dashboard', { headers: { cookie: rotatedCookie } })).status, 401);
  } finally {
    await new Promise(resolve => bridge.close(resolve));
    await stopWorker(worker);
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
