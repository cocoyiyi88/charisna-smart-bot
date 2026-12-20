import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/store.mjs';
import { backupManager } from '../server/operations.mjs';
import { restoreOperations } from '../server/restore.mjs';

test('restore preserves owner and backup catalog while pausing restored jobs',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'charisna-restore-'));
  const db=openStore(join(folder,'fixture.sqlite'));
  try {
    db.exec(`
      INSERT INTO users VALUES (1,'Old','test-only-old-hash');
      INSERT INTO groups VALUES ('restored','Group before edit',1);
      INSERT INTO reminders VALUES (1,'Cleaning','restored','Mock',9000,1,1);
      INSERT INTO queue VALUES (1,1,9000,'waiting');
      INSERT INTO homestay_groups(group_id,start_minute,follow_minute) VALUES ('restored',430,-1);
      INSERT INTO homestay_reminder_text VALUES ('restored','start','Pembuka dari backup');
      INSERT INTO homestay_daily_plans VALUES ('restored',6,'Sabtu','["Tugas dari cadangan"]',1);
    `);
    const manager=backupManager(db,folder);
    const id=await manager.run();
    db.exec("UPDATE users SET name='Current',password='test-only-current-hash'; UPDATE groups SET name='Changed'; DELETE FROM homestay_reminder_text; DELETE FROM homestay_daily_plans;");
    const result=await restoreOperations(db,manager,id,1700000000000);
    assert.equal(db.prepare('SELECT name FROM groups').get().name,'Group before edit');
    assert.equal(db.prepare('SELECT password FROM users').get().password,'test-only-current-hash');
    assert.equal(db.prepare('SELECT active FROM reminders').get().active,0);
    assert.equal(db.prepare('SELECT status FROM queue').get().status,'uncertain');
    assert.deepEqual({...db.prepare('SELECT paused,start_minute,follow_minute FROM homestay_groups').get()},
      {paused:1,start_minute:430,follow_minute:-1});
    assert.equal(db.prepare('SELECT message FROM homestay_reminder_text').get().message,'Pembuka dari backup');
    assert.equal(db.prepare('SELECT items FROM homestay_daily_plans').get().items,'["Tugas dari cadangan"]');
    assert.ok(result.safetyBackup!==id);
    assert.equal(manager.list().length,2);
    await assert.rejects(restoreOperations(db,manager,1),/Backup/);
  } finally {
    db.close();
    await rm(folder,{recursive:true,force:true,maxRetries:4,retryDelay:100});
  }
});
