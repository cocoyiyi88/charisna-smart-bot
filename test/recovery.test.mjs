import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareDatabase } from '../server/data-recovery.mjs';
import { SCHEMA_VERSION } from '../server/store.mjs';
import { hashPassword, verifyPassword } from '../server/auth.mjs';
import settings from '../server/runtime.cjs';

test('production default is separate from mock and never activates WhatsApp implicitly',()=>{
  const env={LOCALAPPDATA:tmpdir()};
  const production=settings.runtime(env);
  const mock=settings.runtime({...env,CHARISNA_MODE:'mock',CHARISNA_REAL_WHATSAPP:'1'});
  assert.equal(production.mode,'production');
  assert.equal(production.provider,'disabled');
  assert.equal(mock.provider,'mock');
  assert.notEqual(mock.data,production.data);
  assert.notEqual(mock.profile,production.profile);
  assert.throws(()=>settings.runtime({...env,CHARISNA_MODE:'mock',CHARISNA_DATA:production.data}));
});

test('upgrade preserves owner and original hash, creates one recoverable snapshot and refuses corrupt data',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'charisna-upgrade-'));
  const file=join(folder,'charisna.sqlite');
  const original=new DatabaseSync(file);
  original.exec("CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, password TEXT NOT NULL);");
  const hash=hashPassword('owner-fixture-password');
  original.prepare('INSERT INTO users VALUES (1,?,?)').run('Fixture',hash);
  original.close();
  try {
    for (let attempt=0;attempt<2;attempt++) {
      const db=await prepareDatabase(file);
      try {
        const owner=db.prepare('SELECT * FROM users WHERE id=1').get();
        assert.equal(owner.password,hash);
        assert.ok(verifyPassword('owner-fixture-password',owner.password));
        assert.equal(db.prepare('PRAGMA user_version').get().user_version,SCHEMA_VERSION);
      } finally {db.close();}
    }
    const snapshots=await readdir(join(folder,'recovery'));
    assert.equal(snapshots.length,1);
    const snapshot=new DatabaseSync(join(folder,'recovery',snapshots[0]),{readOnly:true});
    try {assert.equal(snapshot.prepare('SELECT count(*) AS n FROM users').get().n,1);}
    finally {snapshot.close();}
    const corrupt=join(folder,'corrupt.sqlite');
    await writeFile(corrupt,'invalid database');
    await assert.rejects(prepareDatabase(corrupt));
  } finally {await rm(folder,{recursive:true,force:true,maxRetries:3,retryDelay:100});}
});
