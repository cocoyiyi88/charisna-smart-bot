import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/store.mjs';
import { fillQueue, deliver } from '../server/scheduler.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { nextWeeklyOccurrence, weeklySlot, advanceWeeklyOccurrence } from '../server/weekly-schedule.mjs';

const wib = value => Date.parse(value + '+07:00');

test('weekly occurrence uses WIB across Sunday–Monday and skips elapsed times', () => {
  const monday = wib('2026-12-14T07:00:00');
  assert.equal(nextWeeklyOccurrence(1, '07:00', wib('2026-12-13T23:59:00')), monday);
  assert.equal(nextWeeklyOccurrence(1, '07:00', monday - 1), monday);
  assert.equal(nextWeeklyOccurrence(1, '07:00', monday), wib('2026-12-21T07:00:00'));
  assert.equal(nextWeeklyOccurrence(1, '15:00', monday), wib('2026-12-14T15:00:00'));
  assert.deepEqual(weeklySlot(wib('2026-12-20T00:05:00')), { day: 0, time: '00:05' });
  assert.equal(advanceWeeklyOccurrence(monday, wib('2027-01-04T07:01:00')), wib('2027-01-11T07:00:00'));
  assert.equal(nextWeeklyOccurrence(7,'07:00',monday), null);
  assert.equal(nextWeeklyOccurrence(1,'24:00',monday), null);
  assert.equal(nextWeeklyOccurrence(1,['07:00'],monday), null);
});

test('same-day weekly schedules stay isolated and send once across store restart', async () => {
  const directory=await mkdtemp(join(tmpdir(),'charisna-weekly-'));
  const path=join(directory,'weekly.sqlite');
  let db=openStore(path);
  const base=wib('2026-12-13T23:59:00');
  const morning=nextWeeklyOccurrence(1,'07:00',base);
  const afternoon=nextWeeklyOccurrence(1,'15:00',base);
  const sent=[];
  const provider={connected:true,async send(...args){sent.push(args);}};
  try {
    db.exec("INSERT INTO groups VALUES ('morning@g.us','Pagi',1),('afternoon@g.us','Sore',1)");
    const add=db.prepare('INSERT INTO reminders (title,group_id,message,next_at,repeat_days,active) VALUES (?,?,?,?,?,?)');
    add.run('Pagi','morning@g.us','Checklist\nKos depan',morning,7,1);
    add.run('Sore','afternoon@g.us','Periksa sore',afternoon,7,1);
    add.run('Draf','afternoon@g.us','Belum siap',morning,7,0);
    fillQueue(db,morning);
    fillQueue(db,morning);
    db.close();
    db=openStore(path);
    await Promise.all([deliver(db,provider),deliver(db,provider)]);
    fillQueue(db,afternoon);
    await deliver(db,provider);
    fillQueue(db,afternoon);
    await deliver(db,provider);
    assert.deepEqual(sent,[['morning@g.us','Checklist\nKos depan'],['afternoon@g.us','Periksa sore']]);
    assert.deepEqual(db.prepare('SELECT next_at FROM reminders WHERE active=1 ORDER BY id').all().map(r=>r.next_at),
      [morning+7*86_400_000,afternoon+7*86_400_000]);
  } finally {
    db.close();
    await rm(directory,{recursive:true,force:true,maxRetries:3,retryDelay:100});
  }
});
