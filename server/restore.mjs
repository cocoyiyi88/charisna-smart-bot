import { SCHEMA_VERSION } from './store.mjs';

// Account, audit, backup catalog and runtime configuration stay in the current database.
const operational={
  groups:'id,name,active',
  reminders:'id,title,group_id,message,next_at,repeat_days,active',
  queue:'id,reminder_id,due_at,status',
  homestay_groups:'group_id,paused,start_minute,follow_minute,check_minute,report_minute',
  homestay_members:'group_id,sender,owner',
  homestay_reminder_text:'group_id,kind,message',
  homestay_daily_plans:'group_id,weekday,title,items,revision',
  homestay_tasks:'group_id,day,title,checklist,status',
  homestay_holidays:'group_id,day',
  homestay_history:'id,group_id,day,sender,status,note,at',
  homestay_commands:'group_id,event_id,at',
  homestay_queue:'id,group_id,day,kind,message,status',
  message_templates:'id,title,message',
  dynamic_reminders:'reminder_id',
  reminder_attachments:'reminder_id,mime,name,content',
  homestay_photos:'id,group_id,day,mime,content,created',
  template_meta:'template_id,category,favorite',
  reminder_meta:'reminder_id,skip_dates,module_tag',
  reminder_mentions:'reminder_id,sender',
  automations:'id,name,enabled,trigger_type,trigger_config,conditions,action_type,action_config,cooldown_minutes,rate_limit_per_day,last_run_at,created_at,updated_at',
  automation_runs:'id,automation_id,ran_at,mode,status,detail,idempotency_key',
  automation_run_links:'run_id,reminder_id,queue_id,provider_msg_id'
};

export async function restoreOperations(db,backups,id,now=Date.now()) {
  const snapshot=backups.inspect(id);
  if (snapshot?.integrity!=='ok' || snapshot.schema<2 || snapshot.schema>SCHEMA_VERSION) {
    throw new Error('Backup tidak tersedia, rusak, atau versi skemanya tidak didukung.');
  }
  const safetyBackup=await backups.run();
  db.prepare('ATTACH DATABASE ? AS recovery').run(backups.restorePath(id));
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      const available=new Set(db.prepare("SELECT name FROM recovery.sqlite_schema WHERE type='table'").all().map(table=>table.name));
      for (const table of Object.keys(operational).reverse()) db.exec('DELETE FROM main.'+table);
      for (const [table,columns] of Object.entries(operational)) {
        if (table==='homestay_photos' && snapshot.schema===2) continue;
        if (table==='reminder_attachments' && snapshot.schema<4) continue;
        if (['template_meta','reminder_meta','automations','automation_runs','automation_run_links'].includes(table) && snapshot.schema<5) continue;
        if (['automation_run_links','reminder_mentions','homestay_reminder_text','homestay_daily_plans'].includes(table) && !available.has(table)) continue;
        if (!available.has(table)) throw new Error('Backup tidak memiliki tabel yang dibutuhkan.');
        db.exec('INSERT INTO main.'+table+' ('+columns+') SELECT '+columns+' FROM recovery.'+table);
      }
      db.exec(`
        UPDATE reminders SET active=0;
        UPDATE homestay_groups SET paused=1;
        UPDATE automations SET enabled=0;
        UPDATE queue SET status='uncertain' WHERE status IN ('waiting','sending');
        UPDATE homestay_queue SET status='uncertain' WHERE status IN ('waiting','sending');
      `);
      if (db.prepare('PRAGMA main.foreign_key_check').get()) throw new Error('Relasi data backup tidak valid.');
      db.prepare('INSERT INTO audit(time,action,target) VALUES (?,?,?)').run(now,'Backup dipulihkan',String(id));
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.exec('DETACH DATABASE recovery');
  }
  return {safetyBackup};
}
