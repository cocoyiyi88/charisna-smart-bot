import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { appendFile, mkdtemp, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';
import { readSoakDashboard } from './soak-session.mjs';

const duration = Number(process.env.CHARISNA_SOAK_SECONDS || 3600);
if (!Number.isInteger(duration) || duration < 12 || duration > 86400) {
  throw new Error('Durasi harus 12–86400 detik.');
}
const sampleMs = duration < 120 ? 2000 : 60000;
const data = await mkdtemp(join(tmpdir(), 'charisna-soak-pairing-'));
const samples = join(data, 'samples.jsonl');
const reservation = createServer().listen(0, '127.0.0.1');
await once(reservation, 'listening');
const port = reservation.address().port;
await new Promise(resolve => reservation.close(resolve));
if (port === 4317 || port === 4319) {
  throw new Error('Port soak harus terisolasi dari port produksi 4317/4319.');
}
const origin = 'http://127.0.0.1:' + port;
const packaged = process.env.CHARISNA_PACKAGED ? resolve(process.env.CHARISNA_PACKAGED) : '';
const archive = packaged ? join(dirname(packaged), 'resources', 'app.asar') : '';
const normalizePath = value => process.platform === 'win32' ? value.toLowerCase() : value;
if (packaged) {
  if (!existsSync(packaged)) throw new Error('Executable CHARISNA_PACKAGED tidak ditemukan: ' + packaged);
  if (!existsSync(archive)) throw new Error('Arsip app.asar tidak ditemukan: ' + archive);
  if (normalizePath(packaged) === normalizePath(resolve(process.execPath))) {
    throw new Error('CHARISNA_PACKAGED tidak boleh mengarah ke node dev runtime.');
  }
}
async function sha256File(file) {
  const hash = createHash('sha256');
  const stream = createReadStream(file);
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest('hex');
}
const runtimeProof = {
  mode: packaged ? 'packaged-electron' : 'node-source',
  executable: packaged || process.execPath,
  executableSha256: await sha256File(packaged || process.execPath),
  asar: packaged ? archive : null,
  asarSha256: packaged ? await sha256File(archive) : null,
  watchdogEntry: packaged ? join(archive, 'server', 'watchdog.mjs') : resolve('server/watchdog.mjs'),
  webDir: packaged ? join(archive, 'dist') : resolve('dist'),
  electronRunAsNode: Boolean(packaged),
  isolatedData: data,
  isolatedPort: port
};

const watchdog = spawn(packaged || process.execPath, [packaged ? join(archive, 'server', 'watchdog.mjs') : 'server/watchdog.mjs'], {
  ...(packaged ? { cwd: dirname(packaged) } : {}),
  windowsHide: true,
  stdio: 'ignore',
  env: {
    ...process.env,
    CHARISNA_DATA: data,
    CHARISNA_MODE: 'mock',
    CHARISNA_REAL_WHATSAPP: 'pairing',
    CHARISNA_NETWORK_IP: '',
    CHARISNA_PHOTO_RETENTION_DAYS: '',
    CHARISNA_PORT: String(port),
    ...(packaged ? { ELECTRON_RUN_AS_NODE: '1', CHARISNA_WEB: join(archive, 'dist') } : {})
  }
});

const pids = new Set();
let stopping = false;
let interrupted = false;
process.once('SIGINT', () => { stopping = true; interrupted = true; });
process.once('SIGTERM', () => { stopping = true; interrupted = true; });

console.log(JSON.stringify({
  data,
  samples,
  hours: duration / 3600,
  sampleIntervalMs: sampleMs,
  port,
  mode: 'mock',
  whatsapp: 'pairing',
  packaged: packaged || null,
  runtimeProof,
  watchdog: watchdog.pid,
  runner: process.pid
}));

let token;
const password = randomBytes(20).toString('hex');

async function call(endpoint, body) {
  const response = await fetch(origin + '/api/' + endpoint, {
    signal: AbortSignal.timeout(2500),
    method: body ? 'POST' : 'GET',
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { cookie: token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!response.ok) throw Object.assign(new Error(endpoint + ' HTTP ' + response.status), { status: response.status });
  const cookie = response.headers.get('set-cookie');
  if (cookie) token = cookie.split(';')[0];
  return response.json();
}

async function ready() {
  for (let attempt = 0; attempt < 60 && !stopping; attempt++) {
    const state = await call('health').catch(() => null);
    if (state?.ready) return state;
    await delay(250);
  }
  throw new Error('Worker pairing mock tidak siap.');
}

async function login() {
  if (watchdog.exitCode !== null) throw new Error('Watchdog berhenti.');
  token = undefined;
  await call('login', { password });
}

async function bytes(filename) {
  return (await stat(join(data, filename)).catch(() => null))?.size ?? 0;
}

const all = [];
let totalViolations = 0;

try {
  const first = await ready();
  pids.add(first.pid);
  const home = await fetch(origin, { signal: AbortSignal.timeout(2500) });
  if (!home.ok) throw new Error('Dashboard HTML HTTP ' + home.status);
  const homeHttpStatus = home.status;
  const homeHtml = await home.text();
  const assetPath = homeHtml.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  if (!assetPath) throw new Error('Bundle asset dashboard tidak ditemukan.');
  const assetRes = await fetch(origin + assetPath, { signal: AbortSignal.timeout(2500) });
  if (!assetRes.ok) throw new Error('Dashboard asset HTTP ' + assetRes.status);
  const homeAssetHttpStatus = assetRes.status;
  await assetRes.arrayBuffer();
  await call('setup', { name: 'Pairing soak fixture', password });
  await call('connect', { acknowledge: true });
  await call('sync', {});
  await call('group', { id: 'homestay-mock@g.us', active: true });
  await call('homestay', { group: 'homestay-mock@g.us', owner: '62800000001@s.whatsapp.net' });

  const seededNextAt = Date.now() - 5000;
  const todayWib = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const seedDb = new DatabaseSync(join(data, 'charisna.sqlite'));
  try {
    seedDb.prepare("INSERT INTO reminders(id, title, group_id, message, next_at, repeat_days, active) VALUES (1, 'Pairing soak overdue', 'homestay-mock@g.us', 'Jangan kirim', ?, 1, 1)")
      .run(seededNextAt);
    seedDb.prepare("INSERT INTO queue(id, reminder_id, due_at, status) VALUES (1, 1, ?, 'waiting')")
      .run(seededNextAt);
    seedDb.prepare("INSERT INTO homestay_tasks(group_id, day, title, checklist, status) VALUES ('homestay-mock@g.us', ?, 'Kos', '[\"Cek\"]', 'menunggu')")
      .run(todayWib);
    seedDb.prepare("INSERT INTO homestay_queue(id, group_id, day, kind, message, status) VALUES (1, 'homestay-mock@g.us', ?, 'start', 'Jangan kirim homestay', 'waiting')")
      .run(todayWib);
  } finally {
    seedDb.close();
  }

  const started = Date.now();
  const began = performance.now();
  const until = began + duration * 1000;
  const expectedDb = normalizePath(join(data, 'charisna.sqlite'));

  while (!stopping && performance.now() < until) {
    let sample;
    try {
      const health = await call('health');
      const restarted = !pids.has(health.pid);
      pids.add(health.pid);
      const dashboard = await readSoakDashboard(() => call('dashboard'), login);
      if (!dashboard.mock) throw new Error('Profil bukan mock.');
      if (normalizePath(dashboard.diagnostics?.database || '') !== expectedDb) {
        throw new Error('Database soak tidak terisolasi: ' + dashboard.diagnostics?.database);
      }
      if (restarted || dashboard.whatsapp === 'disconnected') await call('connect', { acknowledge: true });

      const db = new DatabaseSync(join(data, 'charisna.sqlite'), { readOnly: true });
      try {
        const queueCounts = db.prepare(`SELECT
          count(*) FILTER(WHERE status='sent') AS sent,
          count(*) FILTER(WHERE status='waiting') AS waiting,
          count(*) FILTER(WHERE status='sending') AS sending,
          count(*) FILTER(WHERE status='uncertain') AS uncertain,
          count(*) FILTER(WHERE status='missed') AS missed,
          count(*) FILTER(WHERE status='cancelled') AS cancelled,
          count(*) - count(DISTINCT reminder_id || '/' || due_at) AS duplicateOccurrences,
          count(*) AS total
          FROM queue`).get();
        const homestayCounts = db.prepare(`SELECT
          count(*) FILTER(WHERE status='sent') AS sent,
          count(*) FILTER(WHERE status='waiting') AS waiting,
          count(*) FILTER(WHERE status='sending') AS sending,
          count(*) FILTER(WHERE status='uncertain') AS uncertain,
          count(*) FILTER(WHERE status='cancelled') AS cancelled,
          count(*) AS total
          FROM homestay_queue`).get();
        const reminder = db.prepare('SELECT active, next_at FROM reminders WHERE id=1').get();

        const violations = [];
        if (dashboard.diagnostics?.pairingOnly !== true) violations.push('diagnostics.pairingOnly!=true');
        if (dashboard.diagnostics?.sendAllowed !== false) violations.push('diagnostics.sendAllowed!=false');
        if (dashboard.diagnostics?.provider !== 'mock-pairing') violations.push('diagnostics.provider!=mock-pairing');
        if ((dashboard.diagnostics?.providerSendCalls ?? 0) !== 0) violations.push('provider_send_called');
        if (queueCounts.sent !== 0 || queueCounts.waiting !== 1 || queueCounts.total !== 1) violations.push('queue_mutated');
        if (queueCounts.duplicateOccurrences !== 0) violations.push('duplicate_occurrences');
        if (homestayCounts.sent !== 0 || homestayCounts.waiting !== 1 || homestayCounts.total !== 1) violations.push('homestay_queue_mutated');
        if (reminder?.active !== 1 || reminder?.next_at !== seededNextAt) violations.push('reminder_mutated');
        totalViolations += violations.length;

        sample = {
          time: Date.now(),
          dashboardHttpStatus: 200,
          pid: health.pid,
          uptime: dashboard.stats.uptime,
          heartbeat: dashboard.stats.heartbeat,
          rss: dashboard.stats.workerRss,
          cpu: dashboard.stats.cpu,
          disk: dashboard.stats.storage,
          databaseBytes: (await bytes('charisna.sqlite')) + (await bytes('charisna.sqlite-wal')),
          logBytes: (await Promise.all(['worker.log', 'worker.log.1', 'worker.log.2', 'worker.log.3'].map(bytes))).reduce((a, b) => a + b, 0),
          pairingOnly: dashboard.diagnostics?.pairingOnly,
          sendAllowed: dashboard.diagnostics?.sendAllowed,
          provider: dashboard.diagnostics?.provider,
          providerSendCalls: dashboard.diagnostics?.providerSendCalls ?? null,
          queue: queueCounts,
          homestayQueue: homestayCounts,
          violations
        };
      } finally {
        db.close();
      }
    } catch (error) {
      sample = { time: Date.now(), unavailable: true, error: error.message };
    }
    all.push(sample);
    await appendFile(samples, JSON.stringify(sample) + '\n');
    await delay(Math.min(sampleMs, Math.max(0, until - performance.now())));
  }

  let databaseIntegrity;
  const auditDb = new DatabaseSync(join(data, 'charisna.sqlite'), { readOnly: true });
  try {
    const integrityCheck = auditDb.prepare('PRAGMA integrity_check').get().integrity_check;
    const foreignKeyViolations = auditDb.prepare('PRAGMA foreign_key_check').all().length;
    databaseIntegrity = { integrityCheck, foreignKeyViolations };
  } finally {
    auditDb.close();
  }

  const tested = all.filter(item => !item.unavailable);
  const summarize = key => {
    const values = tested.map(item => item[key]).filter(Number.isFinite);
    return values.length ? { min: Math.min(...values), mean: values.reduce((sum, value) => sum + value, 0) / values.length, max: Math.max(...values) } : null;
  };
  const output = {
    complete: !interrupted && performance.now() >= until,
    packaged: packaged || null,
    sampleIntervalMs: sampleMs,
    runtimeProof,
    homeHttpStatus,
    homeAssetHttpStatus,
    requestedSeconds: duration,
    started,
    elapsedSeconds: (performance.now() - began) / 1000,
    samples: tested.length,
    unavailableSamples: all.length - tested.length,
    pids: [...pids],
    restarts: Math.max(0, pids.size - 1),
    violations: totalViolations,
    databaseIntegrity,
    databaseGrowthBytes: tested.length >= 2 ? tested.at(-1).databaseBytes - tested[0].databaseBytes : 0,
    logGrowthBytes: tested.length >= 2 ? tested.at(-1).logBytes - tested[0].logBytes : 0,
    diskFreeDeltaBytes: tested.length >= 2 && Number.isFinite(tested[0]?.disk?.free) && Number.isFinite(tested.at(-1)?.disk?.free)
      ? tested.at(-1).disk.free - tested[0].disk.free
      : null,
    rss: summarize('rss'),
    cpu: summarize('cpu'),
    first: tested[0],
    last: tested.at(-1)
  };
  if (!output.complete || output.unavailableSamples > 0 || output.violations > 0 ||
      databaseIntegrity.integrityCheck !== 'ok' || databaseIntegrity.foreignKeyViolations > 0) {
    process.exitCode = 1;
  }
  await writeFile(join(data, 'summary.json'), JSON.stringify(output, null, 2));
  console.log(JSON.stringify(output));
} finally {
  if (watchdog.exitCode === null && watchdog.signalCode === null) {
    const exited = once(watchdog, 'exit');
    watchdog.kill();
    await exited;
  }
  const last = [...pids].at(-1);
  if (last) {
    const state = await call('health').catch(() => null);
    if (state?.pid === last) {
      try { process.kill(last); } catch {}
    }
  }
}
