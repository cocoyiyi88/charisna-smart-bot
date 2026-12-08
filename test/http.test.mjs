import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { mkdtemp, rm, readdir, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { join, dirname, resolve } from 'node:path';

test('loopback setup, session, guarded API, and backup', async () => {
  const dir=await mkdtemp(join(tmpdir(),'charisna-test-'));
  const reservation=createServer();
  reservation.listen(0,'127.0.0.1');
  await once(reservation,'listening');
  const port=reservation.address().port;
  await new Promise(resolve=>reservation.close(resolve));
  const packaged=process.env.CHARISNA_PACKAGED;
  const archive=packaged ? join(dirname(resolve(packaged)),'resources','app.asar') : '';
  const child=spawn(packaged || process.execPath,[packaged ? join(archive,'server','index.mjs') : 'server/index.mjs'],{
    env:{...process.env,CHARISNA_PORT:String(port),CHARISNA_DATA:dir,CHARISNA_MODE:'mock',CHARISNA_REAL_WHATSAPP:'0',...(packaged ? {ELECTRON_RUN_AS_NODE:'1',CHARISNA_WEB:join(archive,'dist')} : {})},
    stdio:['ignore','pipe','pipe']
  });
  try {
    const ready=await Promise.race([
      once(child.stdout,'data').then(([chunk])=>String(chunk)),
      once(child,'exit').then(([code])=>{throw new Error('Server exited: '+code);})
    ]);
    assert.match(ready,/127\.0\.0\.1/);
    const base='http://127.0.0.1:'+port;
    assert.match(await (await fetch(base)).text(),/Charisna Smart Bot/);
    const call=(path,body,cookie)=>fetch(base+'/api/'+path,{
      method:body===undefined?'GET':'POST',
      headers:{...(cookie?{cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},
      body:body===undefined?undefined:JSON.stringify(body)
    });
    assert.equal((await call('dashboard')).status,401);
    assert.equal((await (await call('session')).json()).setup,true);
    const setup=await call('setup',{name:'Owner Uji',password:'test-password-unique'});
    assert.equal(setup.status,200);
    const cookie=setup.headers.get('set-cookie').split(';')[0];
    assert.equal((await call('setup',{name:'Lain',password:'test-password-unique'})).status,409);
    const snapshot=await (await call('dashboard',undefined,cookie)).json();
    assert.deepEqual(snapshot.groups,[]);
    assert.equal(snapshot.whatsapp,'disconnected');
    assert.equal(snapshot.mock,true);
    assert.equal((await call('connect',{acknowledge:true},cookie)).status,200);
    assert.equal((await call('sync',{},cookie)).status,200);
    assert.equal((await call('group',{id:'homestay-mock@g.us',active:true},cookie)).status,200);
    const settings={group:'homestay-mock@g.us',owner:'62800000001@s.whatsapp.net'};
    assert.equal((await call('homestay',settings,cookie)).status,200);
    assert.equal((await call('homestay/holiday',{group:settings.group,date:'2026-12-25'},cookie)).status,200);
    assert.equal((await call('homestay',{...settings,group:'uji-mock@g.us'},cookie)).status,400);
    const configured=await (await call('dashboard',undefined,cookie)).json();
    assert.equal(configured.homestay.length,1);
    assert.equal(configured.holidays.length,1);
    assert.equal((await call('template',{title:'Pagi',message:'{{nama_grup}} {{jam}}'},cookie)).status,200);
    assert.equal((await call('template',{title:'Rusak',message:'{{constructor}}'},cookie)).status,400);
    assert.equal((await call('template',{title:'Tanpa sesi',message:'Halo'})).status,401);
    const reminder={title:'Pengingat uji',group:settings.group,message:'{{nama_grup}} {{jam}}',next:Date.now()+3600000,days:1,dynamic:true};
    assert.equal((await call('reminder',reminder,cookie)).status,200);
    const withTemplate=await (await call('dashboard',undefined,cookie)).json();
    assert.equal(withTemplate.templates.length,1);
    assert.equal(withTemplate.reminders[0].dynamic,1);
    assert.equal((await call('export?format=csv')).status,401);
    assert.match(await (await call('export?format=csv',undefined,cookie)).text(),/Tanggal WIB/);
    assert.equal(typeof (await (await call('health')).json()).heartbeat,'number');
    assert.equal((await call('backup',{},cookie)).status,200);
    const backupNames=(await readdir(join(dir,'backups'))).filter(name=>name.endsWith('.sqlite')).sort();
    const restored=join(dir,'restored.sqlite');
    await copyFile(join(dir,'backups',backupNames.at(-1)),restored);
    const snapshotDb=new DatabaseSync(restored,{readOnly:true});
    try {
      assert.equal(snapshotDb.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
      assert.equal(snapshotDb.prepare('SELECT count(*) AS n FROM homestay_groups').get().n,1);
    } finally { snapshotDb.close(); }
    assert.equal((await call('logout',{},cookie)).status,200);
    assert.equal((await call('dashboard',undefined,cookie)).status,401);
    assert.equal((await call('login',{password:'wrong-password'})).status,401);
    const login=await call('login',{password:'test-password-unique'});
    assert.equal(login.status,200);
    assert.match(login.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);
  } finally {
    if (child.exitCode===null) {const stopped=once(child,'exit');child.kill();await stopped;}
    await rm(dir,{recursive:true,force:true});
  }
});
