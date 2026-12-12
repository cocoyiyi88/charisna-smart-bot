import { invalidTokens, renderReminder } from './templates.mjs';

const WIB_OFFSET = 7 * 3600000;
const DAY_MS = 86_400_000;

export const SUPPORTED_TRIGGERS = new Set([
  'schedule_time',
  'schedule_recurring',
  'weekday',
  'whatsapp_command',
  'checklist_done',
  'checklist_pending'
]);

export const UNSUPPORTED_TRIGGERS = new Set(['integration_event']);

export const SUPPORTED_ACTIONS = new Set([
  'send_reminder',
  'send_template',
  'send_report',
  'create_notification',
  'schedule_followup'
]);

export const UNSUPPORTED_ACTIONS = new Set(['send_attachment']);

export const TRIGGER_TYPES = new Set([...SUPPORTED_TRIGGERS, ...UNSUPPORTED_TRIGGERS]);
export const ACTION_TYPES = new Set([...SUPPORTED_ACTIONS, ...UNSUPPORTED_ACTIONS]);

function isGlobalPaused(db, options = {}) {
  if (options?.globalPause === true) return true;
  if (typeof options?.isGlobalPause === 'function' && options.isGlobalPause()) return true;
  try {
    return db?.prepare("SELECT value FROM app_settings WHERE key='global_pause'").get()?.value === '1';
  } catch {
    return false;
  }
}

function wibParts(now) {
  const d = new Date(now + WIB_OFFSET);
  return {
    dayKey: d.toISOString().slice(0, 10),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    weekday: d.getUTCDay(),
    hhmm: d.toISOString().slice(11, 16)
  };
}

function parseJsonObject(value, fallback = {}) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value !== 'string') return fallback;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function failValidation(message) {
  throw Object.assign(new Error(message), { status: 400 });
}

function resolveGroupId(tc, cond, ac) {
  return String(ac?.groupId || cond?.groupId || tc?.groupId || '').trim().slice(0, 128);
}

function needsTargetGroup(triggerType, actionType) {
  return actionType !== 'create_notification' ||
    ['checklist_done', 'checklist_pending', 'whatsapp_command'].includes(triggerType);
}

export function validateAutomationInput(body) {
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
  if (!name) failValidation('Nama automation wajib diisi.');
  const triggerType = String(body?.triggerType || '');
  const actionType = String(body?.actionType || '');
  if (UNSUPPORTED_TRIGGERS.has(triggerType)) {
    failValidation('Trigger integrasi resmi belum tersedia sampai API integrasi terhubung.');
  }
  if (!SUPPORTED_TRIGGERS.has(triggerType)) failValidation('Jenis trigger tidak valid.');
  if (UNSUPPORTED_ACTIONS.has(actionType)) {
    failValidation('Aksi kirim lampiran belum aktif di Automation Studio; gunakan Smart Scheduler.');
  }
  if (!SUPPORTED_ACTIONS.has(actionType)) failValidation('Jenis aksi tidak valid.');

  const triggerConfig = { ...parseJsonObject(body.triggerConfig) };
  const conditions = { ...parseJsonObject(body.conditions) };
  const actionConfig = { ...parseJsonObject(body.actionConfig) };
  const groupId = resolveGroupId(triggerConfig, conditions, actionConfig);
  if (groupId) {
    triggerConfig.groupId = groupId;
    conditions.groupId = groupId;
    actionConfig.groupId = groupId;
  }

  if (['schedule_time', 'weekday', 'checklist_pending'].includes(triggerType)) {
    const hhmm = String(triggerConfig.time || (triggerType === 'schedule_time' ? '08:00' : triggerType === 'weekday' ? '07:30' : '16:00'));
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm)) failValidation('Format jam WIB harus HH:MM.');
    triggerConfig.time = hhmm;
  }
  if (triggerType === 'schedule_recurring') {
    const everyMin = Math.trunc(Number(triggerConfig.intervalMinutes ?? 60));
    if (!Number.isFinite(everyMin) || everyMin < 15 || everyMin > 1440) {
      failValidation('Interval berulang harus antara 15 sampai 1440 menit.');
    }
    triggerConfig.intervalMinutes = everyMin;
  }
  if (triggerType === 'whatsapp_command') {
    const cmd = String(triggerConfig.command || '').trim().replace(/^!/, '').toLowerCase();
    if (!/^[a-z0-9_-]{2,24}$/.test(cmd)) {
      failValidation('Perintah WhatsApp pemicu harus 2-24 karakter alfanumerik tanpa spasi.');
    }
    triggerConfig.command = cmd;
    conditions.role = conditions.role === 'owner' ? 'owner' : 'any';
  }
  if (typeof actionConfig.message === 'string' && actionConfig.message.trim() && invalidTokens(actionConfig.message).length) {
    failValidation('Isi pesan memuat variabel template yang tidak didukung.');
  }
  if (actionType === 'schedule_followup') {
    actionConfig.delayMinutes = Math.max(1, Math.min(1440, Math.trunc(Number(actionConfig.delayMinutes ?? 15)) || 15));
  }

  const cooldownMinutes = Math.max(0, Math.min(1440, Math.trunc(Number(body.cooldownMinutes ?? 15)) || 0));
  const rateLimitPerDay = Math.max(1, Math.min(200, Math.trunc(Number(body.rateLimitPerDay ?? 20)) || 20));
  return {
    name,
    enabled: Boolean(body.enabled),
    triggerType,
    triggerConfig,
    conditions,
    actionType,
    actionConfig,
    cooldownMinutes,
    rateLimitPerDay
  };
}

export function assertAutomationActivatable(db, rowOrSpec) {
  const triggerType = rowOrSpec.triggerType ?? rowOrSpec.trigger_type;
  const actionType = rowOrSpec.actionType ?? rowOrSpec.action_type;
  const triggerConfig = parseJsonObject(rowOrSpec.triggerConfig ?? rowOrSpec.trigger_config);
  const conditions = parseJsonObject(rowOrSpec.conditions);
  const actionConfig = parseJsonObject(rowOrSpec.actionConfig ?? rowOrSpec.action_config);

  if (UNSUPPORTED_TRIGGERS.has(triggerType)) {
    failValidation('Trigger integrasi resmi belum tersedia sampai API integrasi terhubung.');
  }
  if (!SUPPORTED_TRIGGERS.has(triggerType)) failValidation('Jenis trigger tidak valid.');
  if (UNSUPPORTED_ACTIONS.has(actionType)) {
    failValidation('Aksi kirim lampiran belum aktif di Automation Studio; gunakan Smart Scheduler.');
  }
  if (!SUPPORTED_ACTIONS.has(actionType)) failValidation('Jenis aksi tidak valid.');

  const groupId = resolveGroupId(triggerConfig, conditions, actionConfig);
  const requiresGroup = needsTargetGroup(triggerType, actionType);
  if (requiresGroup && !groupId) {
    failValidation('Pilih grup aktif sebagai target sebelum mengaktifkan automation.');
  }
  if (groupId) {
    const group = db.prepare('SELECT active FROM groups WHERE id=?').get(groupId);
    if (!group || !group.active) failValidation('Grup target tidak aktif atau tidak ditemukan.');
  }
  if (actionType === 'send_template') {
    const tid = Number(actionConfig.templateId);
    if (!Number.isSafeInteger(tid) || tid <= 0 || !db.prepare('SELECT 1 FROM message_templates WHERE id=?').get(tid)) {
      failValidation('Template pesan yang dipilih tidak ditemukan.');
    }
  } else if (['send_reminder', 'schedule_followup', 'create_notification'].includes(actionType)) {
    const msg = typeof actionConfig.message === 'string' ? actionConfig.message.trim() : '';
    if (!msg) failValidation('Isi pesan automation tidak boleh kosong.');
    if (invalidTokens(msg).length) failValidation('Isi pesan memuat variabel template yang tidak didukung.');
  }
  if (triggerType === 'whatsapp_command') {
    const cmd = String(triggerConfig.command || '').trim().replace(/^!/, '').toLowerCase();
    if (!/^[a-z0-9_-]{2,24}$/.test(cmd)) {
      failValidation('Perintah WhatsApp pemicu harus 2-24 karakter alfanumerik tanpa spasi.');
    }
  }
}

export function saveAutomation(db, body, now = Date.now()) {
  const spec = validateAutomationInput(body);
  if (spec.enabled) assertAutomationActivatable(db, spec);
  const id = body?.id != null ? Number(body.id) : null;
  if (id !== null) {
    if (!Number.isSafeInteger(id) || id <= 0) failValidation('ID automation tidak valid.');
    const changes = db.prepare(`UPDATE automations SET name=?, enabled=?, trigger_type=?, trigger_config=?, conditions=?,
      action_type=?, action_config=?, cooldown_minutes=?, rate_limit_per_day=?, updated_at=? WHERE id=?`)
      .run(
        spec.name,
        Number(spec.enabled),
        spec.triggerType,
        JSON.stringify(spec.triggerConfig),
        JSON.stringify(spec.conditions),
        spec.actionType,
        JSON.stringify(spec.actionConfig),
        spec.cooldownMinutes,
        spec.rateLimitPerDay,
        now,
        id
      ).changes;
    if (!changes) throw Object.assign(new Error('Automation tidak ditemukan.'), { status: 404 });
    return id;
  }
  const result = db.prepare(`INSERT INTO automations(name,enabled,trigger_type,trigger_config,conditions,action_type,action_config,
    cooldown_minutes,rate_limit_per_day,last_run_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,NULL,?,?)`)
    .run(
      spec.name,
      Number(spec.enabled),
      spec.triggerType,
      JSON.stringify(spec.triggerConfig),
      JSON.stringify(spec.conditions),
      spec.actionType,
      JSON.stringify(spec.actionConfig),
      spec.cooldownMinutes,
      spec.rateLimitPerDay,
      now,
      now
    );
  return Number(result.lastInsertRowid);
}

export function duplicateAutomation(db, id, now = Date.now()) {
  const source = db.prepare('SELECT * FROM automations WHERE id=?').get(Number(id));
  if (!source) throw Object.assign(new Error('Automation tidak ditemukan.'), { status: 404 });
  const copyName = (source.name + ' (Salinan)').slice(0, 120);
  const result = db.prepare(`INSERT INTO automations(name,enabled,trigger_type,trigger_config,conditions,action_type,action_config,
    cooldown_minutes,rate_limit_per_day,last_run_at,created_at,updated_at) VALUES (?,0,?,?,?,?,?,?,?,NULL,?,?)`)
    .run(
      copyName,
      source.trigger_type,
      source.trigger_config,
      source.conditions,
      source.action_type,
      source.action_config,
      source.cooldown_minutes,
      source.rate_limit_per_day,
      now,
      now
    );
  return Number(result.lastInsertRowid);
}

function checkConditions(db, row, now) {
  const cond = parseJsonObject(row.conditions);
  const wib = wibParts(now);
  if (Array.isArray(cond.days) && cond.days.length && !cond.days.map(Number).includes(wib.weekday)) {
    return { ok: false, reason: 'Hari ini di luar kondisi hari.' };
  }
  if (cond.startHour !== undefined && cond.startHour !== '' && Number(cond.startHour) > wib.hour) {
    return { ok: false, reason: 'Belum memasuki jam kondisi.' };
  }
  if (cond.endHour !== undefined && cond.endHour !== '' && Number(cond.endHour) < wib.hour) {
    return { ok: false, reason: 'Melewati jam kondisi.' };
  }
  const groupId = resolveGroupId(parseJsonObject(row.trigger_config), cond, parseJsonObject(row.action_config));
  if (groupId) {
    const group = db.prepare('SELECT id, name, active FROM groups WHERE id=?').get(groupId);
    if (!group || !group.active) return { ok: false, reason: 'Grup target tidak aktif atau tidak ditemukan.' };
    if (cond.moduleState === 'active') {
      const hs = db.prepare('SELECT paused FROM homestay_groups WHERE group_id=?').get(group.id);
      if (!hs || hs.paused) return { ok: false, reason: 'Modul Homestay pada grup dijeda/nonaktif.' };
    }
    if (cond.moduleState === 'paused') {
      const hs = db.prepare('SELECT paused FROM homestay_groups WHERE group_id=?').get(group.id);
      if (!hs || !hs.paused) return { ok: false, reason: 'Modul Homestay tidak sedang dijeda.' };
    }
    if (cond.taskStatus) {
      const task = db.prepare('SELECT status FROM homestay_tasks WHERE group_id=? AND day=?').get(group.id, wib.dayKey);
      if (!task || task.status !== cond.taskStatus) return { ok: false, reason: 'Status checklist hari ini belum cocok.' };
    }
  }
  return { ok: true, reason: 'Semua kondisi terpenuhi.' };
}

function checkRuntimeTarget(db, row) {
  const tc = parseJsonObject(row.trigger_config);
  const cond = parseJsonObject(row.conditions);
  const ac = parseJsonObject(row.action_config);
  const groupId = resolveGroupId(tc, cond, ac);
  if (needsTargetGroup(row.trigger_type, row.action_type)) {
    if (!groupId) return { ok: false, reason: 'Gagal: grup target kosong.' };
    const group = db.prepare('SELECT active FROM groups WHERE id=?').get(groupId);
    if (!group || !group.active) return { ok: false, reason: 'Gagal: grup target tidak aktif atau tidak ditemukan.' };
  } else if (groupId) {
    const group = db.prepare('SELECT active FROM groups WHERE id=?').get(groupId);
    if (!group || !group.active) return { ok: false, reason: 'Gagal: grup target tidak aktif atau tidak ditemukan.' };
  }
  if (row.action_type === 'send_template') {
    const tid = Number(ac.templateId);
    if (!Number.isSafeInteger(tid) || tid <= 0 || !db.prepare('SELECT 1 FROM message_templates WHERE id=?').get(tid)) {
      return { ok: false, reason: 'Gagal: template pesan tidak ditemukan.' };
    }
  } else if (['send_reminder', 'schedule_followup', 'create_notification'].includes(row.action_type)) {
    if (!String(ac.message || '').trim()) {
      return { ok: false, reason: 'Gagal: isi pesan automation kosong.' };
    }
  }
  return { ok: true, groupId };
}

function checkTrigger(db, row, now) {
  const cfg = parseJsonObject(row.trigger_config);
  const cond = parseJsonObject(row.conditions);
  const actionCfg = parseJsonObject(row.action_config);
  const wib = wibParts(now);
  const groupId = resolveGroupId(cfg, cond, actionCfg);

  switch (row.trigger_type) {
    case 'schedule_time': {
      const hhmm = String(cfg.time || '08:00');
      const idempotencyKey = `${wib.dayKey}:${hhmm}`;
      return { matched: wib.hhmm === hhmm, idempotencyKey, reason: wib.hhmm === hhmm ? 'Waktu cocok.' : `Menunggu pukul ${hhmm} WIB.` };
    }
    case 'schedule_recurring': {
      const everyMin = Math.max(15, Math.min(1440, Number(cfg.intervalMinutes) || 60));
      const slot = Math.floor(now / (everyMin * 60_000));
      return { matched: true, idempotencyKey: `rec:${slot}`, reason: `Slot berulang setiap ${everyMin} menit.` };
    }
    case 'weekday': {
      const days = Array.isArray(cfg.days) ? cfg.days.map(Number) : [1, 2, 3, 4, 5];
      const hhmm = String(cfg.time || '07:30');
      const matched = days.includes(wib.weekday) && wib.hhmm === hhmm;
      return { matched, idempotencyKey: `wd:${wib.dayKey}:${hhmm}`, reason: matched ? 'Hari dan waktu cocok.' : 'Menunggu hari/jam target.' };
    }
    case 'checklist_done': {
      if (!groupId) return { matched: false, idempotencyKey: '', reason: 'Pilih grup target.' };
      const task = db.prepare("SELECT status FROM homestay_tasks WHERE group_id=? AND day=? AND status='selesai'").get(groupId, wib.dayKey);
      return { matched: !!task, idempotencyKey: `done:${groupId}:${wib.dayKey}`, reason: task ? 'Checklist hari ini selesai.' : 'Checklist hari ini belum selesai.' };
    }
    case 'checklist_pending': {
      if (!groupId) return { matched: false, idempotencyKey: '', reason: 'Pilih grup target.' };
      const hhmm = String(cfg.time || '16:00');
      const task = db.prepare("SELECT status FROM homestay_tasks WHERE group_id=? AND day=? AND status!='selesai'").get(groupId, wib.dayKey);
      const matched = !!task && wib.hhmm >= hhmm;
      return { matched, idempotencyKey: `pending:${groupId}:${wib.dayKey}:${hhmm}`, reason: matched ? 'Checklist tertunda terdeteksi.' : 'Checklist tidak tertunda atau belum waktunya.' };
    }
    case 'whatsapp_command': {
      const cmd = String(cfg.command || '').trim().replace(/^!/, '').toLowerCase();
      return { matched: false, idempotencyKey: '', reason: cmd ? `Siaga perintah !${cmd} dari anggota terdaftar.` : 'Perintah WhatsApp belum diisi.' };
    }
    case 'integration_event':
      return { matched: false, idempotencyKey: '', reason: 'Trigger integrasi resmi belum aktif.' };
    default:
      return { matched: false, idempotencyKey: '', reason: 'Trigger tidak dikenal.' };
  }
}

function buildPreviewText(db, row, now) {
  const cfg = parseJsonObject(row.action_config);
  const groupId = resolveGroupId(parseJsonObject(row.trigger_config), parseJsonObject(row.conditions), cfg);
  const group = groupId ? db.prepare('SELECT name FROM groups WHERE id=?').get(groupId) : null;
  if (row.action_type === 'send_template' && cfg.templateId) {
    const tpl = db.prepare('SELECT message FROM message_templates WHERE id=?').get(Number(cfg.templateId));
    if (tpl) return renderReminder(tpl.message, { name: group?.name || 'Grup', time: now });
  }
  if (row.action_type === 'send_report' && groupId) {
    const totals = db.prepare('SELECT status, count(*) AS n FROM homestay_tasks WHERE group_id=? GROUP BY status').all(groupId);
    return `Laporan ${group?.name || 'Homestay'}: ` + (totals.map(t => `${t.status}: ${t.n}`).join(', ') || 'Belum ada tugas.');
  }
  const raw = String(cfg.message || `Automation "${row.name}" dijalankan.`);
  return renderReminder(raw, { name: group?.name || 'Grup', time: now });
}

export function dryRunAutomation(db, idOrSpec, now = Date.now()) {
  const row = typeof idOrSpec === 'number'
    ? db.prepare('SELECT * FROM automations WHERE id=?').get(idOrSpec)
    : (() => {
        const s = validateAutomationInput(idOrSpec);
        return {
          id: 0,
          name: s.name,
          enabled: Number(s.enabled),
          trigger_type: s.triggerType,
          trigger_config: JSON.stringify(s.triggerConfig),
          conditions: JSON.stringify(s.conditions),
          action_type: s.actionType,
          action_config: JSON.stringify(s.actionConfig),
          cooldown_minutes: s.cooldownMinutes,
          rate_limit_per_day: s.rateLimitPerDay,
          last_run_at: null
        };
      })();
  if (!row) throw Object.assign(new Error('Automation tidak ditemukan.'), { status: 404 });

  const target = checkRuntimeTarget(db, row);
  const trig = checkTrigger(db, row, now);
  const cond = checkConditions(db, row, now);
  const preview = buildPreviewText(db, row, now);
  const groupId = resolveGroupId(parseJsonObject(row.trigger_config), parseJsonObject(row.conditions), parseJsonObject(row.action_config));
  const group = groupId ? db.prepare('SELECT id, name, active FROM groups WHERE id=?').get(groupId) : null;

  const outcome = !target.ok || !cond.ok
    ? 'blocked_condition'
    : (trig.matched ? 'would_run' : 'waiting_trigger');
  const reason = (!target.ok ? `${target.reason} ` : '') + `${cond.reason} ${trig.reason}`.trim();
  if (row.id) {
    db.prepare('INSERT INTO automation_runs(automation_id,ran_at,mode,status,detail,idempotency_key) VALUES (?,?,?,?,?,NULL)')
      .run(row.id, now, 'dry-run', 'evaluated', `Aturan dievaluasi (${outcome}): ${reason}`.slice(0, 300));
  }
  return {
    status: outcome,
    runStatus: 'evaluated',
    triggerMatched: trig.matched,
    conditionsMet: target.ok && cond.ok,
    reason,
    preview,
    groupName: group?.name || null
  };
}

function recordFailureRun(db, rowId, now, idempotencyKey, reason) {
  const failKey = idempotencyKey ? `fail:${idempotencyKey}` : null;
  db.prepare("INSERT OR IGNORE INTO automation_runs(automation_id,ran_at,mode,status,detail,idempotency_key) VALUES (?,?,'live','failed',?,?)")
    .run(rowId, now, String(reason || 'Target automation tidak valid').slice(0, 240), failKey);
}

function executeMatchedRule(db, row, now, idempotencyKey, activeRunIds, onNotify) {
  if (activeRunIds.has(row.id)) return false;
  activeRunIds.add(row.id);
  try {
    if (row.last_run_at && row.cooldown_minutes > 0 && now - row.last_run_at < row.cooldown_minutes * 60_000) {
      return false;
    }
    const dayStart = now - DAY_MS;
    const dailyRuns = db.prepare("SELECT count(*) AS c FROM automation_runs WHERE automation_id=? AND mode='live' AND status!='failed' AND ran_at>=?")
      .get(row.id, dayStart).c;
    if (dailyRuns >= row.rate_limit_per_day) return false;

    const target = checkRuntimeTarget(db, row);
    if (!target.ok) {
      recordFailureRun(db, row.id, now, idempotencyKey, target.reason);
      return false;
    }
    const cond = checkConditions(db, row, now);
    if (!cond.ok) return false;

    const cfg = parseJsonObject(row.action_config);
    const message = buildPreviewText(db, row, now);
    const groupId = target.groupId || resolveGroupId(parseJsonObject(row.trigger_config), parseJsonObject(row.conditions), cfg);

    let pendingNotification = null;
    let committed = false;

    db.exec('BEGIN IMMEDIATE');
    try {
      const initialStatus = row.action_type === 'create_notification' || row.action_type === 'schedule_followup'
        ? 'evaluated'
        : 'queued';
      const initialDetail = row.action_type === 'create_notification'
        ? 'Aturan dievaluasi: notifikasi internal dibuat.'
        : row.action_type === 'schedule_followup'
          ? 'Aturan dievaluasi: follow-up dijadwalkan, menunggu masuk antrean.'
          : 'Aturan dievaluasi & aksi masuk antrean pengiriman (waiting).';

      const claim = db.prepare("INSERT OR IGNORE INTO automation_runs(automation_id,ran_at,mode,status,detail,idempotency_key) VALUES (?,?,'live',?,?,?)")
        .run(row.id, now, initialStatus, initialDetail, idempotencyKey);
      if (!claim.changes) {
        db.exec('COMMIT');
        return false;
      }
      const runId = Number(claim.lastInsertRowid);

      if (row.action_type === 'create_notification') {
        pendingNotification = { category: 'automation', severity: 'info', title: row.name, body: message, page: 'Automation' };
      } else if (row.action_type === 'schedule_followup') {
        const delayMs = Math.max(60_000, (Number(cfg.delayMinutes) || 15) * 60_000);
        const remId = Number(db.prepare('INSERT INTO reminders(title,group_id,message,next_at,repeat_days,active) VALUES (?,?,?,?,0,1)')
          .run(`[Auto] ${row.name}`.slice(0, 120), groupId, message.slice(0, 4000), now + delayMs).lastInsertRowid);
        db.prepare('INSERT OR IGNORE INTO reminder_meta(reminder_id,skip_dates,module_tag) VALUES (?, ?, ?)')
          .run(remId, '[]', 'automation');
        db.prepare('INSERT OR REPLACE INTO automation_run_links(run_id,reminder_id,queue_id,provider_msg_id) VALUES (?,?,NULL,NULL)')
          .run(runId, remId);
      } else {
        const remId = Number(db.prepare('INSERT INTO reminders(title,group_id,message,next_at,repeat_days,active) VALUES (?,?,?,?,0,0)')
          .run(`[Auto] ${row.name}`.slice(0, 120), groupId, message.slice(0, 4000), now).lastInsertRowid);
        db.prepare('INSERT OR IGNORE INTO reminder_meta(reminder_id,skip_dates,module_tag) VALUES (?, ?, ?)')
          .run(remId, '[]', 'automation');
        const qRes = db.prepare("INSERT INTO queue(reminder_id,due_at,status) VALUES (?,?,'waiting')")
          .run(remId, now);
        db.prepare('INSERT OR REPLACE INTO automation_run_links(run_id,reminder_id,queue_id,provider_msg_id) VALUES (?,?,?,NULL)')
          .run(runId, remId, Number(qRes.lastInsertRowid));
      }
      db.prepare('UPDATE automations SET last_run_at=?, updated_at=? WHERE id=?').run(now, now, row.id);
      db.exec('COMMIT');
      committed = true;
    } catch (error) {
      db.exec('ROLLBACK');
      db.prepare("INSERT INTO automation_runs(automation_id,ran_at,mode,status,detail,idempotency_key) VALUES (?,?,'live','failed',?,NULL)")
        .run(row.id, now, String(error.message || 'Eksekusi gagal').slice(0, 240));
    }

    if (committed && pendingNotification && typeof onNotify === 'function') {
      try { onNotify(pendingNotification); } catch {}
    }
    return committed;
  } finally {
    activeRunIds.delete(row.id);
  }
}

export function evaluateAutomations(db, now = Date.now(), options = {}, onNotify = null) {
  if (options?.pairingOnly || options?.sendAllowed === false || isGlobalPaused(db, options)) return [];
  const activeRunIds = options.activeRunIds || new Set();
  const rows = db.prepare("SELECT * FROM automations WHERE enabled=1 AND trigger_type!='whatsapp_command' ORDER BY id LIMIT 100").all();
  const executed = [];

  for (const row of rows) {
    if (executed.length >= 10) break;
    const trig = checkTrigger(db, row, now);
    if (!trig.matched || !trig.idempotencyKey) continue;
    if (executeMatchedRule(db, row, now, trig.idempotencyKey, activeRunIds, onNotify)) {
      executed.push(row.id);
    }
  }
  return executed;
}

export function triggerCommandAutomations(db, event, now = Date.now(), options = {}, onNotify = null) {
  if (options?.pairingOnly || options?.sendAllowed === false || isGlobalPaused(db, options)) return [];
  const { id, group, text = '', fromMe } = event || {};
  const senders = [...(Array.isArray(event?.senders) ? event.senders : []), event?.sender]
    .filter((value, index, all) => typeof value === 'string' && value && all.indexOf(value) === index);
  const match = /^!([a-z0-9_-]{2,24})(?:\s+([\s\S]*))?$/i.exec(String(text || '').trim());
  if (fromMe || !id || !group || !match || !senders.length) return [];

  const cmd = match[1].toLowerCase();
  const member = db.prepare(`SELECT m.sender, m.owner FROM homestay_members m JOIN groups g ON g.id=m.group_id
    WHERE m.group_id=? AND m.sender IN (SELECT value FROM json_each(?)) AND g.active=1
    ORDER BY m.owner DESC LIMIT 1`).get(group, JSON.stringify(senders));
  if (!member) return [];

  const activeRunIds = options.activeRunIds || new Set();
  const rows = db.prepare("SELECT * FROM automations WHERE enabled=1 AND trigger_type='whatsapp_command' ORDER BY id LIMIT 50").all();
  const executed = [];

  for (const row of rows) {
    if (executed.length >= 10) break;
    const tc = parseJsonObject(row.trigger_config);
    const cond = parseJsonObject(row.conditions);
    const ac = parseJsonObject(row.action_config);
    if (String(tc.command || '').toLowerCase() !== cmd) continue;
    const targetGroup = resolveGroupId(tc, cond, ac);
    if (targetGroup && targetGroup !== group) continue;
    if (cond.role === 'owner' && !member.owner) continue;

    const idempotencyKey = `cmd:${group}:${id}`;
    if (executeMatchedRule(db, row, now, idempotencyKey, activeRunIds, onNotify)) {
      executed.push(row.id);
    }
  }
  return executed;
}

export function syncAutomationQueueState(db, { reminderId, queueId = null, queueStatus, receipt = null }) {
  if (!db) return false;
  let link = null;
  if (queueId != null) {
    link = db.prepare('SELECT * FROM automation_run_links WHERE queue_id=?').get(queueId);
  }
  if (!link && reminderId != null) {
    link = db.prepare('SELECT * FROM automation_run_links WHERE reminder_id=? AND queue_id IS NULL ORDER BY run_id DESC LIMIT 1').get(reminderId);
    if (!link) link = db.prepare('SELECT * FROM automation_run_links WHERE reminder_id=? ORDER BY run_id DESC LIMIT 1').get(reminderId);
  }
  if (!link) return false;

  let status = 'queued';
  let detail = 'Aksi masuk antrean pengiriman (waiting).';
  if (queueStatus === 'sent') {
    if (receipt?.delivered) {
      status = 'delivered';
      detail = 'Pesan diterima (bukti delivery terkonfirmasi).';
    } else {
      status = 'provider_called';
      detail = 'Kirim dipanggil ke provider (tanpa bukti penerimaan akhir).';
    }
  } else if (queueStatus === 'uncertain') {
    status = 'uncertain';
    detail = 'Pengiriman ragu-ragu setelah kirim dipanggil.';
  } else if (queueStatus === 'cancelled') {
    status = 'cancelled';
    detail = 'Antrean pengiriman dibatalkan sebelum dikirim.';
  } else if (queueStatus === 'missed') {
    status = 'missed';
    detail = 'Jadwal antrean terlewat di luar jendela pengiriman.';
  }

  db.prepare('UPDATE automation_run_links SET queue_id=coalesce(queue_id,?), provider_msg_id=coalesce(?,provider_msg_id) WHERE run_id=?')
    .run(queueId, receipt?.providerMsgId ?? null, link.run_id);
  db.prepare('UPDATE automation_runs SET status=?, detail=? WHERE id=?')
    .run(status, detail, link.run_id);
  return true;
}

export function markAutomationDeliveredByMessageId(db, providerMsgId) {
  if (!db || !providerMsgId) return 0;
  const links = db.prepare('SELECT run_id FROM automation_run_links WHERE provider_msg_id=?').all(String(providerMsgId));
  let updated = 0;
  for (const link of links) {
    updated += db.prepare("UPDATE automation_runs SET status='delivered', detail='Pesan diterima (delivery receipt WhatsApp terkonfirmasi).' WHERE id=? AND status='provider_called'")
      .run(link.run_id).changes;
  }
  return updated;
}
