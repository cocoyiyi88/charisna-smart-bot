import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_VERSION } from '../server/store.mjs';
import { hashPassword } from '../server/auth.mjs';
import { prepareDatabase } from '../server/data-recovery.mjs';
import { saveAutomation } from '../server/automations.mjs';

test('schema 4 migrates safely to schema 5 with snapshot and supports preserving schema 5 copy across schema 4 rollback', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'charisna-mig-rb-'));
  const dbPath = join(dir, 'charisna.sqlite');
  const waDir = join(dir, 'whatsapp');
  await mkdir(waDir, { recursive: true });
  await writeFile(join(waDir, 'creds.json'), '{"fixture":"wa-creds-v4"}');

  // Seed authentic v1.0 Schema 4 database
  const v4 = new DatabaseSync(dbPath);
  try {
    v4.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE users (id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL, password TEXT NOT NULL);
      CREATE TABLE groups (id TEXT PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE reminders (id INTEGER PRIMARY KEY, title TEXT NOT NULL, group_id TEXT NOT NULL REFERENCES groups, message TEXT NOT NULL, next_at INTEGER NOT NULL, repeat_days INTEGER NOT NULL, active INTEGER NOT NULL);
      CREATE TABLE queue (id INTEGER PRIMARY KEY, reminder_id INTEGER NOT NULL REFERENCES reminders ON DELETE RESTRICT, due_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'waiting', UNIQUE(reminder_id, due_at));
      CREATE TABLE homestay_groups (group_id TEXT PRIMARY KEY REFERENCES groups, paused INTEGER NOT NULL DEFAULT 0, start_minute INTEGER NOT NULL DEFAULT 420, follow_minute INTEGER NOT NULL DEFAULT 660, check_minute INTEGER NOT NULL DEFAULT 840, report_minute INTEGER NOT NULL DEFAULT 1020);
      CREATE TABLE homestay_members (group_id TEXT NOT NULL REFERENCES homestay_groups, sender TEXT NOT NULL, owner INTEGER NOT NULL, PRIMARY KEY(group_id,sender));
      CREATE TABLE homestay_tasks (group_id TEXT NOT NULL REFERENCES homestay_groups, day TEXT NOT NULL, title TEXT NOT NULL, checklist TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'menunggu', PRIMARY KEY(group_id,day));
      CREATE TABLE homestay_holidays (group_id TEXT NOT NULL REFERENCES homestay_groups, day TEXT NOT NULL, PRIMARY KEY(group_id,day));
      CREATE TABLE homestay_history (id INTEGER PRIMARY KEY, group_id TEXT NOT NULL, day TEXT NOT NULL, sender TEXT NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL, at INTEGER NOT NULL, FOREIGN KEY(group_id,day) REFERENCES homestay_tasks);
      CREATE TABLE homestay_commands (group_id TEXT NOT NULL REFERENCES homestay_groups, event_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(group_id,event_id));
      CREATE TABLE homestay_queue (id INTEGER PRIMARY KEY, group_id TEXT NOT NULL REFERENCES homestay_groups, day TEXT NOT NULL, kind TEXT NOT NULL, message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'waiting', UNIQUE(group_id,day,kind));
      CREATE TABLE backup_history (created INTEGER PRIMARY KEY, filename TEXT NOT NULL);
      CREATE TABLE audit (id INTEGER PRIMARY KEY, time INTEGER NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL);
      CREATE TABLE message_templates (id INTEGER PRIMARY KEY, title TEXT NOT NULL, message TEXT NOT NULL);
      CREATE TABLE dynamic_reminders (reminder_id INTEGER PRIMARY KEY REFERENCES reminders(id) ON DELETE CASCADE);
      CREATE TABLE homestay_photos (id INTEGER PRIMARY KEY, group_id TEXT NOT NULL, day TEXT NOT NULL, mime TEXT NOT NULL, content BLOB NOT NULL, created INTEGER NOT NULL, FOREIGN KEY(group_id,day) REFERENCES homestay_tasks(group_id,day) ON DELETE CASCADE);
      CREATE TABLE staff_accounts (username TEXT PRIMARY KEY, password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('operator','viewer')), group_id TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE administrator_accounts (username TEXT PRIMARY KEY REFERENCES staff_accounts(username) ON DELETE CASCADE);
      CREATE TABLE administrator_grants (username TEXT NOT NULL REFERENCES administrator_accounts(username) ON DELETE CASCADE, group_id TEXT NOT NULL, permission TEXT NOT NULL, PRIMARY KEY(username,group_id,permission));
      CREATE TABLE whatsapp_photo_receipts (group_id TEXT NOT NULL, message_id TEXT NOT NULL, sender TEXT NOT NULL, received INTEGER NOT NULL, PRIMARY KEY(group_id,message_id));
      CREATE TABLE reminder_attachments (reminder_id INTEGER PRIMARY KEY REFERENCES reminders(id) ON DELETE CASCADE, mime TEXT NOT NULL, name TEXT NOT NULL, content BLOB NOT NULL);
      PRAGMA user_version = 4;
    `);
    v4.prepare('INSERT INTO users VALUES (1,?,?)').run('Owner v4', hashPassword('owner-v4-password-123'));
    v4.exec(`
      INSERT INTO groups VALUES ('khusus@g.us','Khusus',1);
      INSERT INTO reminders VALUES (1,'Jadwal v4','khusus@g.us','Pesan v4',1893456000000,1,1);
      INSERT INTO queue VALUES (1,1,1893456000000,'waiting');
      INSERT INTO homestay_groups(group_id) VALUES ('khusus@g.us');
      INSERT INTO homestay_members VALUES ('khusus@g.us','628111111111@s.whatsapp.net',1);
      INSERT INTO homestay_tasks VALUES ('khusus@g.us','2026-12-12','Kos Depan','["Sapu"]','menunggu');
    `);
  } finally {
    v4.close();
  }

  // Upgrade to v1.1 Schema 5 -> creates recovery snapshot of Schema 4 and preserves all rows
  const v5 = await prepareDatabase(dbPath);
  const recoveryDir = join(dir, 'recovery');
  const snapshots = (await readdir(recoveryDir)).filter(f => f.startsWith('before-schema-5-'));
  assert.equal(snapshots.length, 1);
  const preMigrationSnapshot = join(recoveryDir, snapshots[0]);

  try {
    assert.equal(v5.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION);
    assert.equal(v5.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.equal(v5.prepare('PRAGMA foreign_key_check').all().length, 0);
    assert.equal(v5.prepare('SELECT name FROM users WHERE id=1').get().name, 'Owner v4');
    assert.equal(v5.prepare('SELECT status FROM queue WHERE id=1').get().status, 'waiting');

    // Simulate post-upgrade changes on Schema 5 before rollback decision
    saveAutomation(v5, {
      name: 'Aturan Pasca Upgrade',
      enabled: true,
      triggerType: 'schedule_time',
      triggerConfig: { time: '09:00' },
      actionType: 'send_reminder',
      actionConfig: { groupId: 'khusus@g.us', message: 'Post-upgrade reminder' }
    });
    v5.exec("UPDATE homestay_tasks SET status='selesai' WHERE group_id='khusus@g.us' AND day='2026-12-12'");
  } finally {
    v5.close();
  }

  // Archive Schema 5 copy before restoring Schema 4 snapshot
  const preservedV5Path = join(recoveryDir, 'preserved-schema-5.sqlite');
  await copyFile(dbPath, preservedV5Path);

  // Restore Schema 4 snapshot onto active DB path (clearing WAL/SHM)
  await rm(dbPath + '-wal', { force: true });
  await rm(dbPath + '-shm', { force: true });
  await copyFile(preMigrationSnapshot, dbPath);

  const rolledBack = new DatabaseSync(dbPath, { readOnly: true });
  try {
    assert.equal(rolledBack.prepare('PRAGMA user_version').get().user_version, 4);
    assert.equal(rolledBack.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.equal(rolledBack.prepare('PRAGMA foreign_key_check').all().length, 0);
    assert.equal(rolledBack.prepare('SELECT name FROM users WHERE id=1').get().name, 'Owner v4');
    assert.equal(rolledBack.prepare('SELECT status FROM homestay_tasks WHERE day=?').get('2026-12-12').status, 'menunggu');
  } finally {
    rolledBack.close();
  }

  // Verify preserved Schema 5 copy retains post-upgrade changes intact
  const archivedV5 = new DatabaseSync(preservedV5Path, { readOnly: true });
  try {
    assert.equal(archivedV5.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION);
    assert.equal(archivedV5.prepare('SELECT count(*) AS c FROM automations').get().c, 1);
    assert.equal(archivedV5.prepare('SELECT status FROM homestay_tasks WHERE day=?').get('2026-12-12').status, 'selesai');
    assert.equal(await readFile(join(waDir, 'creds.json'), 'utf8'), '{"fixture":"wa-creds-v4"}');
  } finally {
    archivedV5.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  }
});
