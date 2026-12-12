import { renderReminder } from './templates.mjs';

const WIB_OFFSET = 7 * 3600000;
const DAY_MS = 86_400_000;

export const TRIGGER_TYPES = new Set([
  'schedule_time',
  'schedule_recurring',
  'weekday',
  'whatsapp_command',
  'checklist_done',
  'checklist_pending',
  'integration_event'
]);

export const ACTION_TYPES = new Set([
  'send_reminder',
  'send_template',
  'send_report',
  'send_attachment',
  'create_notification',
  'schedule_followup'
]);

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

export function validateAutomationInput(body) {
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
  if (!name) throw Object.assign(new Error('Nama automation wajib diisi.'), { status: 400 });
  const triggerType = String(body?.triggerType || '');
  const actionType = String(body?.actionType || '');
  if (!TRIGGER_TYPES.has(triggerType)) throw Object.assign(new Error('Jenis trigger tidak valid.'), { status: 400 });
  if (!ACTION_TYPES.has(actionType)) throw Object.assign(new Error('Jenis aksi tidak valid.'), { status: 400 });
  const triggerConfig = parseJsonObject(body.triggerConfig);
  const conditions = parseJsonObject(body.conditions);
  const actionConfig = parseJsonObject(body.actionConfig);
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

export function saveAutomation(db, body, now = Date.now()) {
  const spec = validateAutomationInput(body);
  const id = body?.id != null ? Number(body.id) : null;
  if (id !== null) {
    if (!Number.isSafeInteger(id) || id <= 0) throw Object.assign(new Error('ID automation tidak valid.'), { status: 400 });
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
  const groupId = cond.groupId || parseJsonObject(row.action_config).groupId || '';
  if (groupId) {
    const group = db.prepare('SELECT id, name, active FROM groups WHERE id=?').get(String(groupId));
    if (!group || !group.active) return { ok: false, reason: 'Grup target tidak aktif atau tidak ada.' };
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

function checkTrigger(db, row, now) {
  const cfg = parseJsonObject(row.trigger_config);
  const cond = parseJsonObject(row.conditions);
  const actionCfg = parseJsonObject(row.action_config);
  const wib = wibParts(now);
  const groupId = cfg.groupId || cond.groupId || actionCfg.groupId || '';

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
    case 'whatsapp_command':
    case 'integration_event':
      return { matched: false, idempotencyKey: '', reason: 'Menunggu event masuk yang diizinkan.' };
    default:
      return { matched: false, idempotencyKey: '', reason: 'Trigger tidak dikenal.' };
  }
}

function buildPreviewText(db, row, now) {
  const cfg = parseJsonObject(row.action_config);
  const groupId = cfg.groupId || parseJsonObject(row.conditions).groupId || '';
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

  const trig = checkTrigger(db, row, now);
  const cond = checkConditions(db, row, now);
  const preview = buildPreviewText(db, row, now);
  const groupId = parseJsonObject(row.action_config).groupId || parseJsonObject(row.conditions).groupId || '';
  const group = groupId ? db.prepare('SELECT id, name, active FROM groups WHERE id=?').get(groupId) : null;

  const status = cond.ok ? (trig.matched ? 'would_run' : 'waiting_trigger') : 'blocked_condition';
  if (row.id) {
    db.prepare('INSERT INTO automation_runs(automation_id,ran_at,mode,status,detail,idempotency_key) VALUES (?,?,?,?,?,NULL)')
      .run(row.id, now, 'dry-run', status, `${cond.reason} ${trig.reason}`.trim());
  }
  return {
    status,
    triggerMatched: trig.matched,
    conditionsMet: cond.ok,
    reason: `${cond.reason} ${trig.reason}`.trim(),
    preview,
    groupName: group?.name || null
  };
}

export function evaluateAutomations(db, now = Date.now(), options = {}, onNotify = null) {
  if (options?.pairingOnly || options?.sendAllowed === false || options?.globalPause) return [];
  const activeRunIds = options.activeRunIds || new Set();
  const rows = db.prepare('SELECT * FROM automations WHERE enabled=1 ORDER BY id LIMIT 100').all();
  const executed = [];
  const dayStart = now - DAY_MS;

  for (const row of rows) {
    if (executed.length >= 10) break;
    if (activeRunIds.has(row.id)) continue; // loop prevention
    activeRunIds.add(row.id);
    try {
      if (row.last_run_at && row.cooldown_minutes > 0 && now - row.last_run_at < row.cooldown_minutes * 60_000) {
        continue;
      }
      const dailyRuns = db.prepare("SELECT count(*) AS c FROM automation_runs WHERE automation_id=? AND mode='live' AND ran_at>=?")
        .get(row.id, dayStart).c;
      if (dailyRuns >= row.rate_limit_per_day) continue;

      const trig = checkTrigger(db, row, now);
      if (!trig.matched || !trig.idempotencyKey) continue;
      const cond = checkConditions(db, row, now);
      if (!cond.ok) continue;

      db.exec('BEGIN IMMEDIATE');
      try {
        const claim = db.prepare("INSERT OR IGNORE INTO automation_runs(automation_id,ran_at,mode,status,detail,idempotency_key) VALUES (?,?,'live','executed',?,?)")
          .run(row.id, now, 'Dieksekusi oleh mesin scheduler', trig.idempotencyKey);
        if (!claim.changes) {
          db.exec('COMMIT');
          continue;
        }
        const cfg = parseJsonObject(row.action_config);
        const message = buildPreviewText(db, row, now);
        const groupId = cfg.groupId || parseJsonObject(row.conditions).groupId || '';

        if (row.action_type === 'create_notification') {
          if (typeof onNotify === 'function') {
            onNotify({ category: 'automation', severity: 'info', title: row.name, body: message, page: 'Automation' });
          }
        } else if (groupId) {
          const group = db.prepare('SELECT active FROM groups WHERE id=?').get(groupId);
          if (group?.active) {
            const delayMs = row.action_type === 'schedule_followup' ? Math.max(60_000, (Number(cfg.delayMinutes) || 15) * 60_000) : 1000;
            const remId = Number(db.prepare('INSERT INTO reminders(title,group_id,message,next_at,repeat_days,active) VALUES (?,?,?,?,0,1)')
              .run(`[Auto] ${row.name}`.slice(0, 120), groupId, message.slice(0, 4000), now + delayMs).lastInsertRowid);
            db.prepare('INSERT OR IGNORE INTO reminder_meta(reminder_id,skip_dates,module_tag) VALUES (?, ?, ?)')
              .run(remId, '[]', 'automation');
          }
        }
        db.prepare('UPDATE automations SET last_run_at=?, updated_at=? WHERE id=?').run(now, now, row.id);
        db.exec('COMMIT');
        executed.push(row.id);
      } catch (error) {
        db.exec('ROLLBACK');
        db.prepare("INSERT INTO automation_runs(automation_id,ran_at,mode,status,detail,idempotency_key) VALUES (?,?,'live','failed',?,NULL)")
          .run(row.id, now, String(error.message || 'Eksekusi gagal').slice(0, 240));
      }
    } finally {
      activeRunIds.delete(row.id);
    }
  }
  return executed;
}
