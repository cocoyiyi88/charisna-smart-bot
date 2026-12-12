import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore, SCHEMA_VERSION } from '../server/store.mjs';
import { backupManager } from '../server/operations.mjs';

test('lists managed snapshots and verifies or reports unavailable snapshots',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'charisna-backup-check-'));
  const db=openStore(':memory:');
  try {
    const manager=backupManager(db,directory);
    const created=await manager.run();
    assert.deepEqual(manager.list().map(row=>({...row})),[{created,filename:'charisna-'+created+'.sqlite'}]);
    assert.equal(manager.inspect(created).integrity,'ok');
    assert.equal(manager.inspect(created).schema,SCHEMA_VERSION);
    assert.equal(manager.inspect(created).bytes>0,true);
    assert.equal(manager.inspect('/outside.sqlite'),null);
    const file=join(directory,'backups','charisna-'+created+'.sqlite');
    await writeFile(file,'not a database');
    assert.equal(manager.inspect(created).integrity,'invalid');
    await rm(file);
    assert.equal(manager.inspect(created).integrity,'missing');
  } finally {
    db.close();
    await rm(directory,{recursive:true,force:true,maxRetries:4,retryDelay:100});
  }
});
