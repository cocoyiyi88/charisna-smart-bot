import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

test('watchdog recovers after a worker crash with the same SQLite setup', {timeout:25000}, async()=>{
  const folder=await mkdtemp(join(tmpdir(),'charisna-watch-'));
  const reservation=createServer().listen(0,'127.0.0.1');
  await once(reservation,'listening');
  const port=reservation.address().port;
  await new Promise(resolve=>reservation.close(resolve));
  const processEnv={...process.env,CHARISNA_DATA:folder,CHARISNA_PORT:String(port),CHARISNA_MODE:'mock',CHARISNA_REAL_WHATSAPP:'0',CHARISNA_NETWORK_IP:''};
  const watchdog=spawn(process.execPath,['server/watchdog.mjs'],{env:processEnv,stdio:'ignore'});
  const origin='http://127.0.0.1:'+port;
  let worker;
  async function awaitWorker(previous) {
    for (let attempt=0;attempt<100;attempt++) {
      try {
        const state=await (await fetch(origin+'/api/health',{signal:AbortSignal.timeout(500)})).json();
        if (state.pid && state.pid!==previous) return state.pid;
      } catch {}
      await delay(100);
    }
    throw new Error('Worker heartbeat tidak terdeteksi.');
  }
  try {
    worker=await awaitWorker();
    const response=await fetch(origin+'/api/setup',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name:'Owner Test',password:'test-watchdog-1234'})
    });
    assert.equal(response.status,200);
    process.kill(worker);
    worker=await awaitWorker(worker);
    const state=await (await fetch(origin+'/api/session')).json();
    assert.equal(state.setup,false);
  } finally {
    const exited=once(watchdog,'exit');
    watchdog.kill();
    await exited;
    if (worker) {try {process.kill(worker);} catch {}}
    await rm(folder,{force:true,recursive:true,maxRetries:5,retryDelay:100});
  }
});
