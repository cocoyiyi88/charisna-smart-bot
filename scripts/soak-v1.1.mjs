import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync } from 'node:fs';
import { appendFile, mkdtemp, stat, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { readSoakDashboard } from './soak-session.mjs';

const duration = Number(process.env.CHARISNA_SOAK_SECONDS || 86400);
if (!Number.isInteger(duration) || duration < 75 || duration > 86400) {
  throw new Error('CHARISNA_SOAK_SECONDS harus 75–86400 detik.');
}
const sampleMs = duration < 300 ? 3000 : 60000;
const data = process.env.CHARISNA_SOAK_OUT
  ? (() => {
      const target = resolve(process.env.CHARISNA_SOAK_OUT);
      mkdirSync(target, { recursive: true });
      return target;
    })()
  : await mkdtemp(join(tmpdir(), 'charisna-soak-v1.1-'));
const samples = join(data, 'samples.jsonl');

const reservation = createServer().listen(0, '127.0.0.1');
await once(reservation, 'listening');
const port = reservation.address().port;
await new Promise(resolveClose => reservation.close(resolveClose));
if (port === 4317 || port === 4319) throw new Error('Port soak harus terisolasi dari port produksi 4317/4319.');

const origin = 'http://127.0.0.1:' + port;
const packaged = process.env.CHARISNA_PACKAGED ? resolve(process.env.CHARISNA_PACKAGED) : '';
const archive = packaged ? join(dirname(packaged), 'resources', 'app.asar') : '';
const normalizePath = value => (process.platform === 'win32' ? value.toLowerCase() : value);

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

const wibDateKey = epoch => new Date(epoch + 7 * 3600000).toISOString().slice(0, 10);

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
    CHARISNA_REAL_WHATSAPP: '0',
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

await writeFile(join(data, 'run.json'), JSON.stringify({
  startedAt: new Date().toISOString(),
  durationSeconds: duration,
  sampleIntervalMs: sampleMs,
  port,
  watchdogPid: watchdog.pid,
  runnerPid: process.pid,
  runtimeProof
}, null, 2));

let token;
const password = randomBytes(20).toString('hex');

async function call(endpoint, body, customCookie) {
  const cookieHeader = customCookie ?? token;
  const response = await fetch(origin + '/api/' + endpoint, {
    signal: AbortSignal.timeout(4000),
    method: body ? 'POST' : 'GET',
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookieHeader ? { cookie: cookieHeader } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!response.ok) throw Object.assign(new Error(endpoint + ' HTTP ' + response.status), { status: response.status });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie && !customCookie) token = setCookie.split(';')[0];
  return response.json();
}

async function ready(prevPid = null) {
  for (let attempt = 0; attempt < 80 && !stopping; attempt++) {
    const state = await call('health').catch(() => null);
    if (state?.ready && (!prevPid || state.pid !== prevPid)) return state;
    await delay(250);
  }
  throw new Error('Worker mock tidak siap.');
}

async function login() {
  if (watchdog.exitCode !== null) throw new Error('Watchdog berhenti.');
  token = undefined;
  await call('login', { username: 'owner', password, remember: true, durationDays: 90, deviceLabel: 'Soak v1.1 Fixture' });
}

async function bytes(filename) {
  return (await stat(join(data, filename)).catch(() => null))?.size ?? 0;
}

const all = [];
const wibDates = new Set();
let preRotationCookie = null;
let rotatedAt = 0;
let sessionRotationVerified = false;
let oldCookieRejectedAfterGrace = false;
let plannedRestartVerified = false;
let currentWorkerPid = null;

try {
  const first = await ready();
  currentWorkerPid = first.pid;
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

  await call('setup', { name: 'Mock v1.1 soak fixture', password });
  await login();
  await call('connect', { acknowledge: true });
  await call('sync', {});
  await call('group', { id: 'homestay-mock@g.us', active: true });
  // Keep 'uji-mock@g.us' inactive to assert wrong-target guard = 0 across all ticks
  await call('settings/quiet-hours', { enabled: true, startHour: 22, endHour: 6 });

  await call('automation', {
    name: 'Soak Recurring Guard',
    enabled: true,
    triggerType: 'schedule_recurring',
    triggerConfig: { intervalMinutes: 15 },
    conditions: { groupId: 'homestay-mock@g.us' },
    actionType: 'send_reminder',
    actionConfig: { groupId: 'homestay-mock@g.us', message: 'Soak Auto {{jam}}' },
    cooldownMinutes: 15,
    rateLimitPerDay: 96
  });

  await call('automation', {
    name: 'Soak Midnight WIB Rule',
    enabled: true,
    triggerType: 'schedule_time',
    triggerConfig: { time: '00:05' },
    conditions: { groupId: 'homestay-mock@g.us' },
    actionType: 'send_reminder',
    actionConfig: { groupId: 'homestay-mock@g.us', message: 'Pasca tengah malam {{nama_grup}}' },
    cooldownMinutes: 5,
    rateLimitPerDay: 2
  });

  const dbSeed = new DatabaseSync(join(data, 'charisna.sqlite'));
  try {
    const insert = dbSeed.prepare(`INSERT INTO reminders(title,group_id,message,next_at,repeat_days,active)
      VALUES (?,'homestay-mock@g.us','Simulasi soak v1.1',?,0,1)`);
    const start = Date.now();
    const spacing = duration < 300 ? 12000 : 1_800_000;
    const firstDelay = duration < 300 ? 15000 : 1_800_000;
    for (let elapsed = firstDelay; elapsed < duration * 1000 - 5000; elapsed += spacing) {
      insert.run('Mock soak ' + elapsed, start + elapsed);
    }
  } finally {
    dbSeed.close();
  }

  const started = Date.now();
  const began = performance.now();
  const until = began + duration * 1000;
  const expectedDb = normalizePath(join(data, 'charisna.sqlite'));

  for (let tick = 0; !stopping && performance.now() < until; tick++) {
    let sample;
    try {
      wibDates.add(wibDateKey(Date.now()));

      // Tick 1: age trusted_sessions.last_seen beyond 24h & trigger 2-tab concurrent rotation
      if (tick === 1 && !sessionRotationVerified) {
        preRotationCookie = token;
        const dbAge = new DatabaseSync(join(data, 'charisna.sqlite'));
        try {
          dbAge.prepare('UPDATE trusted_sessions SET last_seen=?').run(Date.now() - 25 * 3600_000);
        } finally {
          dbAge.close();
        }
        const [r1, r2] = await Promise.all([
          fetch(origin + '/api/session', { headers: { cookie: preRotationCookie }, signal: AbortSignal.timeout(3000) }),
          fetch(origin + '/api/session', { headers: { cookie: preRotationCookie }, signal: AbortSignal.timeout(3000) })
        ]);
        if (r1.ok && r2.ok) {
          const sc = [r1.headers.get('set-cookie'), r2.headers.get('set-cookie')].filter(Boolean);
          if (sc.length === 1) {
            token = sc[0].split(';')[0];
            rotatedAt = Date.now();
            sessionRotationVerified = token !== preRotationCookie;
          }
        }
      }

      // Tick 3..6: planned watchdog restart & reconnect when no row is 'sending'
      if (tick >= 3 && tick <= 6 && !plannedRestartVerified) {
        const dbCheck = new DatabaseSync(join(data, 'charisna.sqlite'), { readOnly: true });
        const inFlight = dbCheck.prepare("SELECT count(*) AS c FROM queue WHERE status='sending'").get().c;
        dbCheck.close();
        if (inFlight === 0) {
          const killedPid = currentWorkerPid;
          try { process.kill(killedPid); } catch {}
          const nextHealth = await ready(killedPid);
          currentWorkerPid = nextHealth.pid;
          pids.add(nextHealth.pid);
          // Same rotated session cookie must continue working after worker restart without login
          await call('dashboard');
          await call('connect', { acknowledge: true });
          plannedRestartVerified = true;
        }
      }

      // Check old pre-rotation cookie expires strictly >60s after rotation
      if (preRotationCookie && rotatedAt && !oldCookieRejectedAfterGrace && Date.now() - rotatedAt >= 65_000) {
        const oldProbe = await fetch(origin + '/api/dashboard', { headers: { cookie: preRotationCookie }, signal: AbortSignal.timeout(3000) });
        if (oldProbe.status === 401) {
          oldCookieRejectedAfterGrace = true;
        }
      }

      const health = await call('health');
      const restarted = health.pid !== currentWorkerPid;
      currentWorkerPid = health.pid;
      pids.add(health.pid);

      const dashboard = await readSoakDashboard(() => call('dashboard'), login);
      if (!dashboard.mock) throw new Error('Profil bukan mock.');
      if (normalizePath(dashboard.diagnostics?.database || '') !== expectedDb) {
        throw new Error('Database soak tidak terisolasi: ' + dashboard.diagnostics?.database);
      }
      if (restarted || dashboard.whatsapp === 'disconnected') await call('connect', { acknowledge: true });

      const dbSnap = new DatabaseSync(join(data, 'charisna.sqlite'), { readOnly: true });
      try {
        const counts = dbSnap.prepare(`SELECT count(*) FILTER(WHERE status='sent') AS sent,
          count(*) FILTER(WHERE status='missed') AS missed,
          count(*) AS queuedOccurrences,
          count(*) FILTER(WHERE status='waiting') AS waiting,
          count(*) FILTER(WHERE status='sending') AS sending,
          count(*) FILTER(WHERE status='uncertain') AS uncertain,
          count(*)-count(DISTINCT reminder_id||'/'||due_at) AS duplicateOccurrences FROM queue`).get();
        const wrongTargetCount = dbSnap.prepare("SELECT count(*) AS c FROM queue q JOIN reminders r ON r.id=q.reminder_id WHERE r.group_id='uji-mock@g.us'").get().c;
        const autoRows = dbSnap.prepare('SELECT status, count(*) AS c FROM automation_runs GROUP BY status').all();
        const automationRuns = Object.fromEntries(autoRows.map(r => [r.status, r.c]));
        sample = {
          time: Date.now(),
          tick,
          wibDate: wibDateKey(Date.now()),
          dashboardHttpStatus: 200,
          pid: health.pid,
          uptime: dashboard.stats.uptime,
          heartbeatAgeMs: Date.now() - health.heartbeat,
          rss: dashboard.stats.workerRss,
          cpu: dashboard.stats.cpu,
          disk: dashboard.stats.storage,
          databaseBytes: (await bytes('charisna.sqlite')) + (await bytes('charisna.sqlite-wal')),
          logBytes: (await Promise.all(['worker.log', 'worker.log.1', 'worker.log.2', 'worker.log.3'].map(bytes))).reduce((a, b) => a + b, 0),
          providerSendCalls: dashboard.diagnostics?.providerSendCalls ?? null,
          wrongTargetCount,
          automationRuns,
          sessionRotationVerified,
          oldCookieRejectedAfterGrace,
          plannedRestartVerified,
          ...counts
        };
      } finally {
        dbSnap.close();
      }
    } catch (error) {
      sample = { time: Date.now(), tick, unavailable: true, error: error.message };
    }
    all.push(sample);
    await appendFile(samples, JSON.stringify(sample) + '\n');
    await delay(Math.min(sampleMs, Math.max(0, until - performance.now())));
  }

  let databaseIntegrity;
  const auditDb = new DatabaseSync(join(data, 'charisna.sqlite'), { readOnly: true });
  try {
    databaseIntegrity = {
      schema: auditDb.prepare('PRAGMA user_version').get().user_version,
      integrityCheck: auditDb.prepare('PRAGMA integrity_check').get().integrity_check,
      foreignKeyViolations: auditDb.prepare('PRAGMA foreign_key_check').all().length
    };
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
    wibDatesObserved: [...wibDates],
    crossedMidnightWib: wibDates.size >= 2,
    sessionRotationVerified,
    oldCookieRejectedAfterGrace,
    plannedRestartVerified,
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
  if (
    !output.complete ||
    output.unavailableSamples > 0 ||
    databaseIntegrity.integrityCheck !== 'ok' ||
    databaseIntegrity.foreignKeyViolations > 0 ||
    (output.last?.missed ?? 0) > 0 ||
    (output.last?.duplicateOccurrences ?? 0) > 0 ||
    (output.last?.uncertain ?? 0) > 0 ||
    (output.last?.wrongTargetCount ?? 0) > 0 ||
    !sessionRotationVerified ||
    !oldCookieRejectedAfterGrace ||
    !plannedRestartVerified
  ) {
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
  const lastPid = [...pids].at(-1);
  if (lastPid) {
    const state = await call('health').catch(() => null);
    if (state?.pid === lastPid) {
      try { process.kill(lastPid); } catch {}
    }
  }
}
