import { DatabaseSync } from 'node:sqlite';
export const SCHEMA_VERSION=5;
export function openStore(path) {
  const db = new DatabaseSync(path);
  try {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL, password TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS groups (id TEXT PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY, title TEXT NOT NULL, group_id TEXT NOT NULL REFERENCES groups,
      message TEXT NOT NULL, next_at INTEGER NOT NULL, repeat_days INTEGER NOT NULL, active INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS queue (
      id INTEGER PRIMARY KEY, reminder_id INTEGER NOT NULL REFERENCES reminders ON DELETE RESTRICT,
      due_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'waiting',
      UNIQUE(reminder_id, due_at)
    );
    CREATE INDEX IF NOT EXISTS queue_status ON queue(status, due_at);
    CREATE TABLE IF NOT EXISTS homestay_groups (
      group_id TEXT PRIMARY KEY REFERENCES groups, paused INTEGER NOT NULL DEFAULT 0,
      start_minute INTEGER NOT NULL DEFAULT 420, follow_minute INTEGER NOT NULL DEFAULT 660,
      check_minute INTEGER NOT NULL DEFAULT 840, report_minute INTEGER NOT NULL DEFAULT 1020
    );
    CREATE TABLE IF NOT EXISTS homestay_members (
      group_id TEXT NOT NULL REFERENCES homestay_groups, sender TEXT NOT NULL, owner INTEGER NOT NULL,
      PRIMARY KEY(group_id,sender)
    );
    CREATE TABLE IF NOT EXISTS homestay_reminder_text (
      group_id TEXT NOT NULL REFERENCES homestay_groups ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('start','follow','check','weekly')),
      message TEXT NOT NULL,
      PRIMARY KEY(group_id,kind)
    );
    CREATE TABLE IF NOT EXISTS homestay_daily_plans (
      group_id TEXT NOT NULL REFERENCES homestay_groups ON DELETE CASCADE,
      weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),
      title TEXT NOT NULL,
      items TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision>0),
      PRIMARY KEY(group_id,weekday)
    );
    CREATE TABLE IF NOT EXISTS homestay_tasks (
      group_id TEXT NOT NULL REFERENCES homestay_groups, day TEXT NOT NULL, title TEXT NOT NULL,
      checklist TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'menunggu', PRIMARY KEY(group_id,day)
    );
    CREATE TABLE IF NOT EXISTS homestay_holidays (
      group_id TEXT NOT NULL REFERENCES homestay_groups, day TEXT NOT NULL, PRIMARY KEY(group_id,day)
    );
    CREATE TABLE IF NOT EXISTS homestay_history (
      id INTEGER PRIMARY KEY, group_id TEXT NOT NULL, day TEXT NOT NULL,
      sender TEXT NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL, at INTEGER NOT NULL,
      FOREIGN KEY(group_id,day) REFERENCES homestay_tasks
    );
    CREATE TABLE IF NOT EXISTS homestay_commands (
      group_id TEXT NOT NULL REFERENCES homestay_groups, event_id TEXT NOT NULL, at INTEGER NOT NULL,
      PRIMARY KEY(group_id,event_id)
    );
    CREATE TABLE IF NOT EXISTS homestay_queue (
      id INTEGER PRIMARY KEY, group_id TEXT NOT NULL REFERENCES homestay_groups, day TEXT NOT NULL,
      kind TEXT NOT NULL, message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'waiting',
      UNIQUE(group_id,day,kind)
    );
    CREATE TABLE IF NOT EXISTS backup_history (created INTEGER PRIMARY KEY, filename TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, time INTEGER NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS message_templates (id INTEGER PRIMARY KEY, title TEXT NOT NULL, message TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS dynamic_reminders (reminder_id INTEGER PRIMARY KEY REFERENCES reminders(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS homestay_photos (
      id INTEGER PRIMARY KEY, group_id TEXT NOT NULL, day TEXT NOT NULL, mime TEXT NOT NULL,
      content BLOB NOT NULL, created INTEGER NOT NULL,
      FOREIGN KEY(group_id,day) REFERENCES homestay_tasks(group_id,day) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS homestay_photos_task ON homestay_photos(group_id,day);
    CREATE TABLE IF NOT EXISTS staff_accounts (
      username TEXT PRIMARY KEY, password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('operator','viewer')),
      group_id TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS administrator_accounts (
      username TEXT PRIMARY KEY REFERENCES staff_accounts(username) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS administrator_grants (
      username TEXT NOT NULL REFERENCES administrator_accounts(username) ON DELETE CASCADE,
      group_id TEXT NOT NULL, permission TEXT NOT NULL, PRIMARY KEY(username,group_id,permission)
    );
    CREATE TABLE IF NOT EXISTS whatsapp_photo_receipts (
      group_id TEXT NOT NULL, message_id TEXT NOT NULL, sender TEXT NOT NULL,
      received INTEGER NOT NULL, PRIMARY KEY(group_id,message_id)
    );
    CREATE TABLE IF NOT EXISTS reminder_attachments (
      reminder_id INTEGER PRIMARY KEY REFERENCES reminders(id) ON DELETE CASCADE,
      mime TEXT NOT NULL, name TEXT NOT NULL, content BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS trusted_sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT UNIQUE NOT NULL,
      prev_token_hash TEXT,
      prev_valid_until INTEGER,
      account TEXT NOT NULL,
      device_label TEXT NOT NULL,
      user_agent TEXT NOT NULL,
      persistent INTEGER NOT NULL DEFAULT 1,
      duration_days INTEGER NOT NULL DEFAULT 90,
      created_at INTEGER NOT NULL,
      last_seen INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      revoked_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS trusted_sessions_account ON trusted_sessions(account, expires_at);
    CREATE INDEX IF NOT EXISTS trusted_sessions_prev ON trusted_sessions(prev_token_hash);
    CREATE TABLE IF NOT EXISTS automations (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 0,
      trigger_type TEXT NOT NULL,
      trigger_config TEXT NOT NULL,
      conditions TEXT NOT NULL,
      action_type TEXT NOT NULL,
      action_config TEXT NOT NULL,
      cooldown_minutes INTEGER NOT NULL DEFAULT 15,
      rate_limit_per_day INTEGER NOT NULL DEFAULT 20,
      last_run_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS automation_runs (
      id INTEGER PRIMARY KEY,
      automation_id INTEGER NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
      ran_at INTEGER NOT NULL,
      mode TEXT NOT NULL,
      status TEXT NOT NULL,
      detail TEXT NOT NULL,
      idempotency_key TEXT,
      UNIQUE(automation_id, idempotency_key)
    );
    CREATE INDEX IF NOT EXISTS automation_runs_auto ON automation_runs(automation_id, ran_at DESC);
    CREATE TABLE IF NOT EXISTS automation_run_links (
      run_id INTEGER PRIMARY KEY REFERENCES automation_runs(id) ON DELETE CASCADE,
      reminder_id INTEGER NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
      queue_id INTEGER REFERENCES queue(id) ON DELETE SET NULL,
      provider_msg_id TEXT
    );
    CREATE INDEX IF NOT EXISTS automation_run_links_rem ON automation_run_links(reminder_id);
    CREATE INDEX IF NOT EXISTS automation_run_links_queue ON automation_run_links(queue_id);
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY,
      created_at INTEGER NOT NULL,
      category TEXT NOT NULL,
      severity TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      page TEXT NOT NULL,
      read_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS notifications_created ON notifications(created_at DESC);
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS metrics_history (
      sampled_at INTEGER PRIMARY KEY,
      cpu REAL,
      worker_rss INTEGER,
      ram_used INTEGER,
      disk_free INTEGER,
      whatsapp_status TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS template_meta (
      template_id INTEGER PRIMARY KEY REFERENCES message_templates(id) ON DELETE CASCADE,
      category TEXT NOT NULL DEFAULT 'Pengumuman',
      favorite INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS reminder_meta (
      reminder_id INTEGER PRIMARY KEY REFERENCES reminders(id) ON DELETE CASCADE,
      skip_dates TEXT NOT NULL DEFAULT '[]',
      module_tag TEXT NOT NULL DEFAULT 'umum'
    );
    CREATE TABLE IF NOT EXISTS reminder_mentions (
      reminder_id INTEGER NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
      sender TEXT NOT NULL,
      PRIMARY KEY(reminder_id,sender)
    );
    PRAGMA user_version = ${SCHEMA_VERSION};
    COMMIT;
  `);
  const sessionCols = new Set(db.prepare('PRAGMA table_info(trusted_sessions)').all().map(c => c.name));
  if (!sessionCols.has('prev_token_hash')) db.exec('ALTER TABLE trusted_sessions ADD COLUMN prev_token_hash TEXT');
  if (!sessionCols.has('prev_valid_until')) db.exec('ALTER TABLE trusted_sessions ADD COLUMN prev_valid_until INTEGER');
  db.exec('CREATE INDEX IF NOT EXISTS trusted_sessions_prev ON trusted_sessions(prev_token_hash)');
  } catch(error) { db.close(); throw error; }
  return db;
}
