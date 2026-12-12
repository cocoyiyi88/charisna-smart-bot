import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';
import { SCHEMA_VERSION } from '../server/store.mjs';

const [tool, previous, next] = process.argv.slice(2);
if (!tool || !previous || !next) {
  throw new Error('Use: node scripts/verify-nsis-upgrade.mjs 7za.exe old-setup.exe new-setup.exe');
}

const sandbox = await mkdtemp(join(tmpdir(), 'charisna-nsis-upgrade-'));
const data = join(sandbox, 'data');
await mkdir(data);

const reservation = createServer().listen(0, '127.0.0.1');
await once(reservation, 'listening');
const port = reservation.address().port;
await new Promise(resolveClose => reservation.close(resolveClose));

const origin = 'http://127.0.0.1:' + port;
const password = 'isolated-upgrade-fixture';

function extract(installer, name) {
  const directory = join(sandbox, name);
  const result = spawnSync(tool, ['x', '-y', '-o' + directory, resolve(installer)], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.error?.message || result.stderr);
  return directory;
}

async function run(directory, operation, { expectFailureLog = false } = {}) {
  const archive = join(directory, 'resources', 'app.asar');
  let stderr = '';
  const worker = spawn(join(directory, 'Charisna Smart Bot.exe'), [join(archive, 'server', 'index.mjs')], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      CHARISNA_MODE: 'production',
      CHARISNA_REAL_WHATSAPP: '0',
      CHARISNA_NETWORK_IP: '',
      CHARISNA_DATA: data,
      CHARISNA_PORT: String(port),
      CHARISNA_WEB: join(archive, 'dist')
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  worker.stderr.on('data', chunk => {
    stderr += chunk.toString();
    if (!expectFailureLog) process.stderr.write(chunk);
  });
  try {
    await Promise.race([
      once(worker.stdout, 'data'),
      once(worker, 'exit').then(() => { throw new Error('Worker belum siap.'); })
    ]);
    await operation();
  } finally {
    if (worker.exitCode === null) {
      const stopped = once(worker, 'exit');
      worker.kill();
      await stopped;
    }
  }
  return stderr;
}

const post = (name, body, cookie) => fetch(origin + '/api/' + name, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(body)
});

function checkSqlite(filePath, expectedSchema) {
  const db = new DatabaseSync(filePath, { readOnly: true });
  try {
    const version = db.prepare('PRAGMA user_version').get().user_version;
    const integrity = db.prepare('PRAGMA integrity_check').get().integrity_check;
    const fkCount = db.prepare('PRAGMA foreign_key_check').all().length;
    assert.equal(version, expectedSchema);
    assert.equal(integrity, 'ok');
    assert.equal(fkCount, 0);
    return { version, integrity, fkCount };
  } finally {
    db.close();
  }
}

try {
  const oldDir = extract(previous, 'old');
  const newDir = extract(next, 'new');

  // Phase A: Setup v1.0 Schema 4 fixture with group, reminder, queue, Homestay, and WhatsApp creds
  await run(oldDir, async () => {
    assert.equal((await post('setup', { name: 'Owner Fixture', password })).status, 200);
  });
  const file = join(data, 'charisna.sqlite');
  const nextSend = Date.now() + 3_600_000;
  const store = new DatabaseSync(file);
  try {
    store.exec("INSERT INTO groups VALUES ('upgrade-test@g.us','Grup Uji Upgrade',1)");
    store.prepare("INSERT INTO reminders(id,title,group_id,message,next_at,repeat_days,active) VALUES (1,'Pengingat lama','upgrade-test@g.us','Fixture',?,1,1)").run(nextSend);
    store.prepare("INSERT INTO queue(id,reminder_id,due_at,status) VALUES (1,1,?,'waiting')").run(nextSend - 60_000);
    store.exec("INSERT INTO homestay_groups(group_id) VALUES ('upgrade-test@g.us')");
    store.exec("INSERT INTO homestay_tasks VALUES ('upgrade-test@g.us','2026-12-12','Kos Depan','[\"Sapu\"]','menunggu')");
  } finally {
    store.close();
  }
  await mkdir(join(data, 'whatsapp'));
  const fixtureSession = join(data, 'whatsapp', 'creds.json');
  await writeFile(fixtureSession, '{"fixture":"not-a-real-session"}');
  const v4Audit = checkSqlite(file, 4);

  // Phase B & C: Upgrade to v1.1 (Schema 5) + verify preservation + perform post-upgrade edits
  let postUpgradeCookie = '';
  await run(newDir, async () => {
    const session = await (await fetch(origin + '/api/session')).json();
    assert.equal(session.mode, 'production');
    assert.equal(session.setup, false);

    const login = await post('login', { password });
    assert.equal(login.status, 200);
    postUpgradeCookie = login.headers.get('set-cookie').split(';')[0];

    const result = await (await fetch(origin + '/api/dashboard', { headers: { cookie: postUpgradeCookie } })).json();
    assert.equal(result.groups[0].id, 'upgrade-test@g.us');
    assert.equal(result.reminders[0].next_at, nextSend);
    assert.equal(result.reminders[0].active, 1);
    assert.equal(result.queue.length, 1);
    assert.equal(result.queue[0].status, 'waiting');
    assert.equal(result.tasks[0].status, 'menunggu');
    assert.equal(result.diagnostics.database, file);
    assert.equal(result.diagnostics.schema, SCHEMA_VERSION);
    assert.equal(result.diagnostics.provider, 'disabled');
    assert.equal((await fetch(origin)).status, 200);

    // Post-upgrade mutations + reconciliation export checks
    assert.equal((await post('automation', {
      name: 'Pasca Upgrade Auto',
      enabled: true,
      triggerType: 'schedule_time',
      triggerConfig: { time: '09:00' },
      actionType: 'send_reminder',
      actionConfig: { groupId: 'upgrade-test@g.us', message: 'Pesan Pasca Upgrade' }
    }, postUpgradeCookie)).status, 200);
    assert.equal((await post('reminder', {
      group: 'upgrade-test@g.us',
      title: 'Pengingat Pasca Upgrade',
      message: 'Jadwal baru di v1.1',
      next: nextSend + 3_600_000,
      days: 1
    }, postUpgradeCookie)).status, 200);
    assert.equal((await fetch(origin + '/api/export?format=json', { headers: { cookie: postUpgradeCookie } })).status, 200);
    assert.equal((await fetch(origin + '/api/diagnostics/export', { headers: { cookie: postUpgradeCookie } })).status, 200);
  });

  const v5Audit = checkSqlite(file, SCHEMA_VERSION);
  const recoveryDir = join(data, 'recovery');
  const snapshots = (await readdir(recoveryDir)).filter(f => f.startsWith(`before-schema-${SCHEMA_VERSION}-`) && f.endsWith('.sqlite'));
  assert.equal(snapshots.length, 1, 'Expected automatic pre-migration Schema 4 snapshot');
  const preMigrationSnapshot = join(recoveryDir, snapshots[0]);
  checkSqlite(preMigrationSnapshot, 4);

  // Archive Schema 5 copy via WAL checkpoint + SQLite Online Backup API before rollback
  const preservedV5Path = join(recoveryDir, 'preserved-schema-5.sqlite');
  const activeV5 = new DatabaseSync(file);
  try {
    activeV5.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    await backup(activeV5, preservedV5Path);
  } finally {
    activeV5.close();
  }
  const compatStderr = await run(oldDir, async () => {
    const res = await fetch(origin + '/api/session');
    assert.equal(res.status, 503);
  }, { expectFailureLog: true });
  assert.match(compatStderr, /Database gagal dibuka/);

  // Phase D: Rollback DB from pre-migration Schema 4 snapshot & boot v1.0 installer payload
  await rm(file, { force: true });
  await rm(file + '-wal', { force: true });
  await rm(file + '-shm', { force: true });
  const snapDb = new DatabaseSync(preMigrationSnapshot, { readOnly: true });
  try {
    await backup(snapDb, file);
  } finally {
    snapDb.close();
  }
  const rollbackAudit = checkSqlite(file, 4);

  await run(oldDir, async () => {
    const session = await (await fetch(origin + '/api/session')).json();
    assert.equal(session.setup, false);
    const login = await post('login', { password });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const dash = await (await fetch(origin + '/api/dashboard', { headers: { cookie } })).json();
    assert.equal(dash.diagnostics.schema, 4);
    assert.equal(dash.groups[0].id, 'upgrade-test@g.us');
    assert.equal(dash.reminders.length, 1);
    assert.equal(dash.reminders[0].next_at, nextSend);
    assert.equal(dash.queue.length, 1);
    assert.equal(dash.tasks[0].status, 'menunggu');
  });

  // Verify preserved Schema 5 archive retains post-upgrade changes intact
  const archivedDb = new DatabaseSync(preservedV5Path, { readOnly: true });
  try {
    assert.equal(archivedDb.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION);
    assert.equal(archivedDb.prepare('SELECT count(*) AS c FROM automations').get().c, 1);
    assert.equal(archivedDb.prepare('SELECT count(*) AS c FROM reminders').get().c, 2);
  } finally {
    archivedDb.close();
  }

  assert.equal(await readFile(fixtureSession, 'utf8'), '{"fixture":"not-a-real-session"}');
  console.log(JSON.stringify({ v4Audit, v5Audit, rollbackAudit, snapshot: snapshots[0], preservedV5: 'preserved-schema-5.sqlite' }));
  console.log('NSIS payload upgrade passed: original login, group, reminder, fixture session, schema ' + SCHEMA_VERSION + ', provider paused, rollback verified.');
} finally {
  await rm(sandbox, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 });
}
