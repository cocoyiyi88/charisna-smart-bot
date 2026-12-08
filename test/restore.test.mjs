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
    `);
    const manager=backupManager(db,folder);
    const id=await manager.run();
    db.exec("UPDATE users SET name='Current',password='test-only-current-hash'; UPDATE groups SET name='Changed';");
    const result=await restoreOperations(db,manager,id,1700000000000);
    assert.equal(db.prepare('SELECT name FROM groups').get().name,'Group before edit');
    assert.equal(db.prepare('SELECT password FROM users').get().password,'test-only-current-hash');
    assert.equal(db.prepare('SELECT active FROM reminders').get().active,0);
    assert.equal(db.prepare('SELECT status FROM queue').get().status,'uncertain');
    assert.ok(result.safetyBackup!==id);
    assert.equal(manager.list().length,2);
    await assert.rejects(restoreOperations(db,manager,1),/Backup/);
  } finally {
    db.close();
    await rm(folder,{recursive:true,force:true,maxRetries:4,retryDelay:100});
  }
});
