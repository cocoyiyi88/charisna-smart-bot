import { closeSync, existsSync, fstatSync, openSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { groupsFor, permits } from './permissions.mjs';

const WIB_OFFSET = 7 * 3600000;
const DAY_MS = 86_400_000;

const wibDateKey = epoch => new Date(epoch + WIB_OFFSET).toISOString().slice(0, 10);
const wibHourKey = epoch => new Date(epoch + WIB_OFFSET).toISOString().slice(11, 13) + ':00';

export function computeAnalytics(db, now = Date.now()) {
  const today = wibDateKey(now);
  const start24h = now - 23 * 3600000;
  const start30d = now - 29 * DAY_MS;

  const recentQueue = db.prepare('SELECT due_at, status FROM queue WHERE due_at >= ?').all(start30d);
  const statusRows = db.prepare('SELECT status, count(*) AS c FROM queue GROUP BY status').all();
  const statusCounts = { waiting: 0, sending: 0, sent: 0, uncertain: 0, missed: 0, cancelled: 0 };
  for (const row of statusRows) {
    if (row.status in statusCounts) statusCounts[row.status] = row.c;
  }

  const hourlyMap = new Map();
  for (let i = 23; i >= 0; i--) {
    const t = now - i * 3600000;
    const label = wibHourKey(t);
    hourlyMap.set(label, { label, sent: 0, issue: 0, total: 0 });
  }
  for (const item of recentQueue) {
    if (item.due_at < start24h) continue;
    const bucket = hourlyMap.get(wibHourKey(item.due_at));
    if (!bucket) continue;
    bucket.total += 1;
    if (item.status === 'sent') bucket.sent += 1;
    else if (item.status === 'missed' || item.status === 'uncertain') bucket.issue += 1;
  }

  const daily30Map = new Map();
  for (let i = 29; i >= 0; i--) {
    const label = wibDateKey(now - i * DAY_MS);
    daily30Map.set(label, { label, short: label.slice(5), sent: 0, issue: 0, total: 0 });
  }
  for (const item of recentQueue) {
    const bucket = daily30Map.get(wibDateKey(item.due_at));
    if (!bucket) continue;
    bucket.total += 1;
    if (item.status === 'sent') bucket.sent += 1;
    else if (item.status === 'missed' || item.status === 'uncertain') bucket.issue += 1;
  }
  const daily30 = Array.from(daily30Map.values());
  const daily7 = daily30.slice(-7);

  const taskTotals = db.prepare('SELECT status, count(*) AS c FROM homestay_tasks GROUP BY status').all();
  let tasksTotal = 0;
  let tasksDone = 0;
  for (const row of taskTotals) {
    tasksTotal += row.c;
    if (row.status === 'selesai') tasksDone += row.c;
  }

  const todayTasks = db.prepare('SELECT count(*) AS c FROM homestay_tasks WHERE day=? AND json_array_length(checklist)>0').get(today).c;
  const activeReminders = db.prepare('SELECT next_at FROM reminders WHERE active=1').all();
  const todayReminders = activeReminders.filter(r => wibDateKey(r.next_at) === today).length;

  const autoCounts = db.prepare('SELECT count(*) AS total, coalesce(sum(enabled),0) AS active FROM automations').get();
  const runRows = db.prepare('SELECT mode, count(*) AS c FROM automation_runs WHERE ran_at >= ? GROUP BY mode').all(now - DAY_MS);
  let runs24h = 0;
  let dryRuns24h = 0;
  for (const r of runRows) {
    if (r.mode === 'live') runs24h += r.c;
    else dryRuns24h += r.c;
  }

  const autoBucketsMap = new Map();
  for (let i = 6; i >= 0; i--) {
    const label = wibDateKey(now - i * DAY_MS);
    autoBucketsMap.set(label, { label, short: label.slice(5), executed: 0, dryRun: 0 });
  }
  for (const row of db.prepare('SELECT ran_at, mode FROM automation_runs WHERE ran_at >= ?').all(now - 6 * DAY_MS)) {
    const bucket = autoBucketsMap.get(wibDateKey(row.ran_at));
    if (!bucket) continue;
    if (row.mode === 'live') bucket.executed += 1;
    else bucket.dryRun += 1;
  }

  return {
    hourly24: Array.from(hourlyMap.values()),
    daily7,
    daily30,
    automation7: Array.from(autoBucketsMap.values()),
    queueTotals: {
      ...statusCounts,
      failed: statusCounts.missed + statusCounts.uncertain
    },
    todaySchedules: todayReminders + todayTasks,
    checklist: {
      total: tasksTotal,
      done: tasksDone,
      rate: tasksTotal ? Math.round((tasksDone / tasksTotal) * 100) : 0
    },
    automations: {
      total: autoCounts.total,
      active: autoCounts.active,
      runs24h,
      dryRuns24h
    }
  };
}

export function sanitizeText(line) {
  return String(line)
    .replace(/((?:proxy-)?authorization\s*:\s*)(?:bearer\s+\S+|basic\s+\S+|[^\r\n;,]+)/gi, '$1[REDACTED_AUTH]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/((?:set-)?cookie\s*:\s*)([^\r\n]+)/gi, '$1[REDACTED_COOKIE]')
    .replace(/\bcharisna_session=[^;\s]+/gi, 'charisna_session=[REDACTED_TOKEN]')
    .replace(/("(?:password|passwd|pwd|token|access_token|refresh_token|secret|client_secret|api_?key|private_?key|noiseKey|signedIdentityKey|signedPreKey|advSecretKey|auth|cookie)"\s*:\s*)"[^"]*"/gi, '$1"[REDACTED_SECRET]"')
    .replace(/\b(?:token|password|passwd|pwd|secret|cookie|auth|api_?key|private_?key|key)\s*[:=]\s*[^\s&;,"']+/gi, '[REDACTED_SECRET]')
    .replace(/\b[\d-]+(?::\d+)?@(?:s\.whatsapp\.net|g\.us|lid|broadcast|newsletter)\b/gi, '[REDACTED_JID]')
    .replace(/[A-Za-z]:[\\/]Users[\\/][^\\/\r\n"']+/gi, '[USER_HOME]')
    .replace(/\/(?:home|Users)\/[^/\s\r\n"']+/g, '[USER_HOME]');
}

export function readSanitizedLogs(dataDir, maxLines = 150, maxBytes = 65_536) {
  const file = join(dataDir, 'worker.log');
  if (!existsSync(file)) return [];
  const cap = Math.max(1024, Math.min(262_144, Number(maxBytes) || 65_536));
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    if (!size) return [];
    const start = Math.max(0, size - cap);
    const len = size - start;
    const buf = Buffer.allocUnsafe(len);
    const bytesRead = readSync(fd, buf, 0, len, start);
    let text = buf.subarray(0, bytesRead).toString('utf8');
    if (start > 0) {
      const nl = text.indexOf('\n');
      text = nl >= 0 ? text.slice(nl + 1) : '';
    }
    return text.split(/\r?\n/).filter(Boolean).slice(-maxLines).map(line => sanitizeText(line).slice(0, 500));
  } finally {
    closeSync(fd);
  }
}

export function readFileSizes(dataDir) {
  const size = name => {
    const p = join(dataDir, name);
    try { return existsSync(p) ? statSync(p).size : 0; } catch { return 0; }
  };
  return {
    dbBytes: size('charisna.sqlite'),
    walBytes: size('charisna.sqlite-wal'),
    logBytes: size('worker.log')
  };
}

export function buildSanitizedDiagnostics(db, runtimeInfo) {
  const analytics = computeAnalytics(db);
  return {
    exportedAt: new Date().toISOString(),
    version: String(runtimeInfo.version || ''),
    mode: String(runtimeInfo.mode || ''),
    provider: String(runtimeInfo.provider || ''),
    pairingOnly: Boolean(runtimeInfo.pairingOnly),
    sendAllowed: Boolean(runtimeInfo.sendAllowed),
    globalPause: Boolean(runtimeInfo.globalPause),
    schema: Number(runtimeInfo.schema || 0),
    whatsappStatus: String(runtimeInfo.whatsappStatus || 'disconnected'),
    reconnectCount: Number(runtimeInfo.reconnectCount || 0),
    uptimeSeconds: Math.round(process.uptime()),
    workerRssBytes: process.memoryUsage.rss(),
    dbSizes: readFileSizes(runtimeInfo.dataDir),
    analytics: {
      queueTotals: analytics.queueTotals,
      checklist: analytics.checklist,
      automations: analytics.automations
    },
    groupsCount: db.prepare('SELECT count(*) AS c FROM groups').get().c,
    activeGroupsCount: db.prepare('SELECT count(*) AS c FROM groups WHERE active=1').get().c,
    recentLogs: readSanitizedLogs(runtimeInfo.dataDir, 80, 65_536)
  };
}

export function runGlobalSearch(db, actor, rawQuery) {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return [];
  const results = [];
  const isOwner = actor.role === 'owner';

  if (isOwner) {
    for (const g of db.prepare('SELECT id, name, active FROM groups ORDER BY name').all()) {
      if (g.name.toLowerCase().includes(q)) {
        results.push({ kind: 'Grup', title: g.name, subtitle: g.active ? 'Aktif' : 'Nonaktif', page: 'WhatsApp', id: g.id });
      }
    }
    for (const t of db.prepare('SELECT id, title FROM message_templates ORDER BY title').all()) {
      if (t.title.toLowerCase().includes(q)) {
        results.push({ kind: 'Template', title: t.title, subtitle: 'Template pesan', page: 'Template', id: String(t.id) });
      }
    }
    for (const a of db.prepare('SELECT id, name, enabled FROM automations ORDER BY name').all()) {
      if (a.name.toLowerCase().includes(q)) {
        results.push({ kind: 'Automation', title: a.name, subtitle: a.enabled ? 'Aktif' : 'Nonaktif', page: 'Automation', id: String(a.id) });
      }
    }
    for (const m of db.prepare('SELECT q.id, r.title, q.status, g.name AS group_name FROM queue q JOIN reminders r ON r.id=q.reminder_id JOIN groups g ON g.id=r.group_id ORDER BY q.due_at DESC LIMIT 80').all()) {
      if (m.title.toLowerCase().includes(q) || m.status.toLowerCase().includes(q)) {
        results.push({ kind: 'Pesan', title: m.title, subtitle: `${m.group_name} · ${m.status}`, page: 'Pesan', id: String(m.id) });
      }
    }
    const navShortcuts = [
      ['Ringkasan', 'Overview dashboard & KPI'],
      ['WhatsApp', 'Command center koneksi & grup'],
      ['Automation', 'Rule builder WHEN → IF → THEN'],
      ['Kalender', 'Smart scheduler & jadwal'],
      ['Pesan', 'Message center & ekspor'],
      ['Template', 'Template studio & variabel'],
      ['Homestay', 'Checklist & foto Homestay'],
      ['Monitor', 'System monitor & log'],
      ['Notifikasi', 'Notification center & jam hening'],
      ['Keamanan', 'Trusted devices, sesi & akun'],
      ['Integrasi', 'Integration hub'],
      ['Backup', 'Backup & recovery center'],
      ['Pembaruan', 'Update center & rollback']
    ];
    for (const [page, subtitle] of navShortcuts) {
      if (page.toLowerCase().includes(q) || subtitle.toLowerCase().includes(q)) {
        results.push({ kind: 'Halaman', title: page, subtitle, page, id: page });
      }
    }
  }

  const allowedReminders = isOwner ? null : new Set(groupsFor(actor, 'reminders.read'));
  for (const r of db.prepare('SELECT r.id, r.title, r.group_id, g.name AS group_name, r.active FROM reminders r JOIN groups g ON g.id=r.group_id ORDER BY r.next_at').all()) {
    if (allowedReminders && !allowedReminders.has(r.group_id)) continue;
    if (r.title.toLowerCase().includes(q) || r.group_name.toLowerCase().includes(q)) {
      results.push({ kind: 'Jadwal', title: r.title, subtitle: `${r.group_name} · ${r.active ? 'Aktif' : 'Nonaktif'}`, page: 'Kalender', id: String(r.id) });
    }
  }

  const allowedTasks = isOwner ? null : new Set(groupsFor(actor, 'homestay.read'));
  for (const t of db.prepare('SELECT t.group_id, t.day, t.title, t.status, g.name FROM homestay_tasks t JOIN groups g ON g.id=t.group_id ORDER BY t.day DESC LIMIT 80').all()) {
    if (allowedTasks && !allowedTasks.has(t.group_id)) continue;
    if (!isOwner && !permits(actor, t.group_id, 'homestay.read')) continue;
    if (t.title.toLowerCase().includes(q) || t.day.includes(q) || t.name.toLowerCase().includes(q)) {
      results.push({ kind: 'Checklist', title: `${t.title} (${t.day})`, subtitle: `${t.name} · ${t.status}`, page: 'Homestay', id: `${t.group_id}:${t.day}` });
    }
  }

  return results.slice(0, 25);
}
