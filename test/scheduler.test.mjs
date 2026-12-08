import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.mjs';
import { fillQueue, deliver } from '../server/scheduler.mjs';
test('occurrence is unique and paused groups suppress sending', async () => {
  const db = openStore(':memory:');
  db.exec("INSERT INTO groups VALUES ('g@g.us', 'Homestay', 1)");
  db.exec("INSERT INTO reminders (title, group_id, message, next_at, repeat_days, active) VALUES ('Bersih', 'g@g.us', 'Bersihkan kos', 1000, 1, 1)");
  fillQueue(db, 1000);
  fillQueue(db, 1000);
  assert.equal(db.prepare('SELECT count(*) AS count FROM queue').get().count, 1);
  db.exec('UPDATE groups SET active=0');
  await deliver(db, { connected:true, send() { assert.fail('must not send'); } });
  assert.equal(db.prepare('SELECT status FROM queue').get().status, 'cancelled');
  db.close();
});
test('restart does not resend an uncertain delivery', async () => {
  const db = openStore(':memory:');
  db.exec("INSERT INTO groups VALUES ('g@g.us', 'Homestay', 1)");
  db.exec("INSERT INTO reminders (title, group_id, message, next_at, repeat_days, active) VALUES ('Bersih', 'g@g.us', 'Pesan', 1000, 0, 1)");
  fillQueue(db, 1000);
  let calls = 0;
  const provider = { connected:true, async send() { calls++; throw new Error('unknown result'); } };
  await deliver(db, provider);
  await deliver(db, provider);
  assert.equal(calls, 1);
  assert.equal(db.prepare('SELECT status FROM queue').get().status, 'uncertain');
  db.close();
});
test('mock provider receives the exact message only once', async () => {
  const db = openStore(':memory:');
  db.exec("INSERT INTO groups VALUES ('g@g.us', 'Homestay', 1)");
  db.exec("INSERT INTO reminders (title, group_id, message, next_at, repeat_days, active) VALUES ('Bersih', 'g@g.us', 'Pesan', 1000, 0, 1)");
  fillQueue(db, 1000);
  const sends=[];
  const provider={connected:true,async send(...args) { sends.push(args); }};
  await Promise.all([deliver(db,provider),deliver(db,provider)]);
  assert.deepEqual(sends,[['g@g.us','Pesan']]);
  assert.equal(db.prepare('SELECT status FROM queue').get().status,'sent');
  db.close();
});

test('offline occurrence survives SQLite reopen and is delivered once after reconnect', async () => {
  const directory=await mkdtemp(join(tmpdir(),'charisna-queue-'));
  const path=join(directory,'queue.sqlite');
  let db=openStore(path);
  try {
    db.exec("INSERT INTO groups VALUES ('g@g.us', 'Homestay', 1)");
    db.exec("INSERT INTO reminders (title, group_id, message, next_at, repeat_days, active) VALUES ('Bersih', 'g@g.us', 'Pesan', 1000, 0, 1)");
    fillQueue(db,1000);
    await deliver(db,{connected:false,send(){assert.fail('offline send');}});
    assert.equal(db.prepare('SELECT status FROM queue').get().status,'waiting');
    db.close();
    db=openStore(path);
    const messages=[];
    await deliver(db,{connected:true,async send(...args){messages.push(args);}});
    assert.deepEqual(messages,[['g@g.us','Pesan']]);
    assert.equal(db.prepare('SELECT status FROM queue').get().status,'sent');
  } finally {
    db.close();
    await rm(directory,{recursive:true,force:true,maxRetries:3,retryDelay:100});
  }
});
