import test from 'node:test';
import assert from 'node:assert/strict';
import startup from '../desktop/worker-startup.cjs';

test('dashboard waits for a slow worker and shares concurrent startup requests', async () => {
  let time=0;
  let launches=0;
  const ensureWorker=startup.createWorkerStarter({
    probe:async()=>time>=20_000?'ready':launches?'starting':'absent',
    launch:()=>{launches+=1;},
    now:()=>time,
    wait:async delay=>{time+=delay;}
  });

  await Promise.all([ensureWorker(),ensureWorker()]);
  assert.equal(time,20_000);
  assert.equal(launches,1);
  await ensureWorker();
  assert.equal(launches,1);
});

test('dashboard can retry after a startup timeout without spawning over a starting worker', async () => {
  let time=0;
  let ready=false;
  const ensureWorker=startup.createWorkerStarter({
    probe:async()=>ready?'ready':'starting',
    launch:()=>assert.fail('Worker is already starting'),
    now:()=>time,
    wait:async delay=>{time+=delay;}
  });

  await assert.rejects(ensureWorker(),/worker.log/);
  assert.equal(time,60_000);
  ready=true;
  await ensureWorker();
});
