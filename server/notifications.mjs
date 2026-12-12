const MAX_NOTIFICATIONS = 500;

export function getQuietHours(db) {
  const raw = db.prepare("SELECT value FROM app_settings WHERE key='quiet_hours'").get()?.value;
  if (!raw) return { enabled: false, startHour: 22, endHour: 6 };
  try {
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed.enabled),
      startHour: Math.max(0, Math.min(23, Math.trunc(Number(parsed.startHour ?? 22)))),
      endHour: Math.max(0, Math.min(23, Math.trunc(Number(parsed.endHour ?? 6))))
    };
  } catch {
    return { enabled: false, startHour: 22, endHour: 6 };
  }
}

export function setQuietHours(db, body) {
  const enabled = Boolean(body?.enabled);
  const startHour = Math.trunc(Number(body?.startHour ?? 22));
  const endHour = Math.trunc(Number(body?.endHour ?? 6));
  if (!Number.isInteger(startHour) || startHour < 0 || startHour > 23 || !Number.isInteger(endHour) || endHour < 0 || endHour > 23) {
    throw Object.assign(new Error('Jam hening harus antara 0 sampai 23 WIB.'), { status: 400 });
  }
  const value = { enabled, startHour, endHour };
  db.prepare("INSERT INTO app_settings(key,value) VALUES ('quiet_hours',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .run(JSON.stringify(value));
  return value;
}

export function isQuietNow(quiet, now = Date.now()) {
  if (!quiet?.enabled) return false;
  const hour = new Date(now + 7 * 3600000).getUTCHours();
  if (quiet.startHour === quiet.endHour) return true;
  if (quiet.startHour < quiet.endHour) return hour >= quiet.startHour && hour < quiet.endHour;
  return hour >= quiet.startHour || hour < quiet.endHour;
}

export function addNotification(db, entry, now = Date.now()) {
  if (!db) return null;
  const severity = ['info', 'warning', 'critical'].includes(entry?.severity) ? entry.severity : 'info';
  const category = String(entry?.category || 'system').slice(0, 60);
  const title = String(entry?.title || 'Pemberitahuan sistem').slice(0, 140);
  const body = String(entry?.body || '').slice(0, 500);
  const page = String(entry?.page || 'Ringkasan').slice(0, 40);

  const quiet = getQuietHours(db);
  const suppressedNonCritical = severity !== 'critical' && isQuietNow(quiet, now);
  const readAt = suppressedNonCritical ? now : null;

  const id = Number(db.prepare('INSERT INTO notifications(created_at,category,severity,title,body,page,read_at) VALUES (?,?,?,?,?,?,?)')
    .run(now, category, severity, title, body, page, readAt).lastInsertRowid);

  db.prepare(`DELETE FROM notifications WHERE id NOT IN (SELECT id FROM notifications ORDER BY id DESC LIMIT ${MAX_NOTIFICATIONS})`).run();
  return id;
}

export function listNotifications(db, limit = 120) {
  return db.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT ?').all(Math.max(1, Math.min(500, Number(limit) || 120)));
}

export function markNotificationsRead(db, idOrAll, now = Date.now()) {
  if (idOrAll === 'all') {
    return db.prepare('UPDATE notifications SET read_at=? WHERE read_at IS NULL').run(now).changes;
  }
  const id = Number(idOrAll);
  if (!Number.isSafeInteger(id) || id <= 0) throw Object.assign(new Error('ID notifikasi tidak valid.'), { status: 400 });
  return db.prepare('UPDATE notifications SET read_at=? WHERE id=? AND read_at IS NULL').run(now, id).changes;
}
