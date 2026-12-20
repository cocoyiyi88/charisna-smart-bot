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
    env:{...process.env,CHARISNA_PORT:String(port),CHARISNA_DATA:dir,CHARISNA_MODE:'mock',CHARISNA_REAL_WHATSAPP:'0',
      CHARISNA_NETWORK_IP:'203.0.113.1',...(packaged ? {ELECTRON_RUN_AS_NODE:'1',CHARISNA_WEB:join(archive,'dist')} : {})},
    stdio:['ignore','pipe','pipe']
  });
  try {
    const ready=await Promise.race([
      once(child.stdout,'data').then(([chunk])=>String(chunk)),
      once(child,'exit').then(([code])=>{throw new Error('Server exited: '+code);})
    ]);
    assert.match(ready,/127\.0\.0\.1/);
    const base='http://127.0.0.1:'+port;
    const page=await (await fetch(base)).text();
    assert.match(page,/Charisna Smart Bot/);
    const asset=page.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
    assert.ok(asset,'Dashboard harus menyertakan bundle JavaScript.');
    const bundle=await (await fetch(base+asset)).text();
    assert.ok(bundle.includes('Peran awal') && bundle.includes('Untuk memberi akses Administrator'),
      'Dashboard harus menjelaskan peran awal dan penetapan Administrator.');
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
    assert.match(snapshot.networkError,/HTTPS privat tidak aktif/);
    assert.equal((await call('connect',{acknowledge:true},cookie)).status,200);
    assert.equal((await call('sync',{},cookie)).status,200);
    assert.equal((await call('group',{id:'homestay-mock@g.us',active:true},cookie)).status,200);
    const settings={group:'homestay-mock@g.us',owner:'62800000001@s.whatsapp.net',members:'62800000002@s.whatsapp.net'};
    assert.equal((await call('homestay',settings,cookie)).status,200);
    assert.equal((await call('homestay/holiday',{group:settings.group,date:'2026-12-25'},cookie)).status,200);
    assert.equal((await call('homestay',{...settings,group:'uji-mock@g.us'},cookie)).status,400);
    const configured=await (await call('dashboard',undefined,cookie)).json();
    assert.equal(configured.homestay.length,1);
    assert.ok(configured.homestay[0].name);
    assert.deepEqual(configured.homestay[0].members,[
      {sender:'62800000001@s.whatsapp.net',owner:1},
      {sender:'62800000002@s.whatsapp.net',owner:0}
    ]);
    assert.equal(configured.holidays.length,1);
    const checklist={group:settings.group,weekday:6,title:'Sabtu uji',items:['Tugas dari Owner'],revision:0};
    assert.equal(configured.homestay[0].dailyPlans.length,7);
    assert.deepEqual(configured.homestay[0].dailyPlans.find(item=>item.weekday===6).items,[]);
    assert.equal((await call('homestay/daily-plan',checklist)).status,401);
    assert.equal((await call('homestay/daily-plan',{...checklist,items:[' ']},cookie)).status,400);
    assert.equal((await call('homestay/daily-plan',{...checklist,group:'uji-mock@g.us'},cookie)).status,404);
    const savedChecklist=await call('homestay/daily-plan',checklist,cookie);
    assert.equal(savedChecklist.status,200);
    assert.equal((await savedChecklist.json()).plan.revision,1);
    assert.equal((await call('homestay/daily-plan',checklist,cookie)).status,409);
    assert.deepEqual((await (await call('dashboard',undefined,cookie)).json()).homestay[0].dailyPlans.find(item=>item.weekday===6).items,checklist.items);
    assert.equal(configured.homestay[0].defaultReminders.length,4);
    const defaultEdit={group:settings.group,kind:'start',time:'07:20',message:'Bersihkan area ini'};
    assert.equal((await call('homestay/default-reminder',defaultEdit)).status,401);
    assert.equal((await call('homestay/default-reminder',{...defaultEdit,time:'24:00'},cookie)).status,400);
    assert.equal((await call('homestay/default-reminder',{...defaultEdit,group:'uji-mock@g.us'},cookie)).status,404);
    assert.equal((await call('homestay/default-reminder',defaultEdit,cookie)).status,200);
    const savedDefault=(await (await call('dashboard',undefined,cookie)).json()).homestay[0].defaultReminders[0];
    assert.equal(savedDefault.minute,440);
    assert.equal(savedDefault.message,defaultEdit.message);
    assert.equal((await call('homestay/default-reminder',{group:settings.group,kind:'start',remove:true},cookie)).status,200);
    assert.equal((await (await call('dashboard',undefined,cookie)).json()).homestay[0].defaultReminders.length,3);
    assert.equal((await call('template',{title:'Pagi',message:'{{nama_grup}} {{jam}}'},cookie)).status,200);
    assert.equal((await call('template',{title:'Rusak',message:'{{constructor}}'},cookie)).status,400);
    assert.equal((await call('template',{title:'Tanpa sesi',message:'Halo'})).status,401);
    const reminder={title:'Pengingat uji',group:settings.group,message:'{{nama_grup}} {{jam}}',next:Date.now()+3600000,days:1,dynamic:true};
    assert.equal((await call('reminder',reminder,cookie)).status,200);
    const withTemplate=await (await call('dashboard',undefined,cookie)).json();
    assert.equal(withTemplate.templates.length,1);
    assert.equal(withTemplate.reminders[0].dynamic,1);
    const weekly={group:settings.group,moduleTag:'homestay-weekly',weeklyDay:1,weeklyTime:'07:00',message:'Checklist pagi\nKos depan'};
    const weeklyReminders=async () => (await (await call('dashboard',undefined,cookie)).json()).reminders
      .filter(item=>item.moduleTag==='homestay-weekly');
    assert.equal((await call('reminder',weekly)).status,401);
    assert.equal((await call('reminder',{...weekly,group:'uji-mock@g.us'},cookie)).status,400);
    assert.equal((await call('reminder',{...weekly,weeklyTime:'24:00'},cookie)).status,400);
    assert.equal((await call('reminder',{...weekly,dynamic:true},cookie)).status,400);
    const taggedMember='62800000002@s.whatsapp.net';
    assert.equal((await call('reminder',{...weekly,mentions:['62999999999@s.whatsapp.net']},cookie)).status,400);
    assert.equal((await call('reminder',{...weekly,active:true,mentions:[taggedMember,taggedMember]},cookie)).status,200);
    assert.equal((await call('reminder',{...weekly,weeklyTime:'15:00',message:'Periksa sore'},cookie)).status,200);
    const [morning,afternoon]=(await weeklyReminders()).sort((a,b)=>a.title.localeCompare(b.title));
    assert.equal(morning.message,weekly.message);
    assert.deepEqual(morning.mentions,[taggedMember]);
    for (const [item,time] of [[morning,'07:00'],[afternoon,'15:00']]) {
      const local=new Date(item.next_at+25_200_000);
      assert.equal(local.getUTCDay(),1);
      assert.equal(local.toISOString().slice(11,16),time);
      assert.ok(item.next_at>Date.now());
      assert.equal(item.repeat_days,7);
      assert.equal(item.active,0);
      assert.equal(item.group_id,settings.group);
    }
    assert.equal((await call('reminder',{...reminder,id:morning.id},cookie)).status,400);
    assert.equal((await call('reminder',{...weekly,id:withTemplate.reminders[0].id},cookie)).status,400);
    const activate=active=>call('reminder/status',{id:morning.id,active},cookie);
    assert.equal((await activate(true)).status,200);
    assert.equal((await weeklyReminders()).find(item=>item.id===morning.id).active,1);
    assert.equal((await activate(false)).status,200);
    assert.equal((await weeklyReminders()).find(item=>item.id===morning.id).active,0);
    assert.equal((await call('reminder',{...weekly,id:morning.id,weeklyDay:0,weeklyTime:'08:30'},cookie)).status,200);
    const edited=(await weeklyReminders()).find(item=>item.id===morning.id);
    assert.equal(edited.active,0);
    assert.deepEqual(edited.mentions,[]);
    const stale=new DatabaseSync(join(dir,'charisna.sqlite'));
    try {stale.prepare('UPDATE reminders SET next_at=? WHERE id=?').run(edited.next_at-14*86_400_000,morning.id);}
    finally {stale.close();}
    assert.equal((await activate(true)).status,200);
    assert.equal((await weeklyReminders()).find(item=>item.id===morning.id).next_at,edited.next_at);
    assert.equal((await activate(false)).status,200);
    // Preserve queue history while hiding the deleted schedule and blocking retries.
    const fixture=new DatabaseSync(join(dir,'charisna.sqlite'));
    let queued;
    try {
      queued=Number(fixture.prepare("INSERT INTO queue(reminder_id,due_at,status) VALUES (?,?,'uncertain')")
        .run(afternoon.id,afternoon.next_at).lastInsertRowid);
    } finally {fixture.close();}
    assert.equal((await call('homestay/weekly/delete',{id:afternoon.id})).status,401);
    assert.equal((await call('homestay/weekly/delete',{id:withTemplate.reminders[0].id},cookie)).status,404);
    assert.equal((await call('homestay/weekly/delete',{id:afternoon.id},cookie)).status,200);
    assert.equal((await call('reminder/status',{id:afternoon.id,active:true},cookie)).status,404);
    assert.equal((await call('queue/retry',{id:queued,confirmUncertain:true},cookie)).status,404);
    const afterWeekly=await (await call('dashboard',undefined,cookie)).json();
    assert.equal(afterWeekly.reminders.some(item=>item.id===afternoon.id),false);
    assert.equal(afterWeekly.queue.find(item=>item.id===queued).archived,1);
    assert.deepEqual(afterWeekly.reminders.find(item=>item.id===withTemplate.reminders[0].id),withTemplate.reminders[0]);
    assert.equal(afterWeekly.diagnostics.providerSendCalls,0);

    assert.equal((await call('export?format=csv')).status,401);
    assert.match(await (await call('export?format=csv',undefined,cookie)).text(),/Tanggal WIB/);
    assert.equal(typeof (await (await call('health')).json()).heartbeat,'number');
    assert.equal((await call('reminder',{...weekly,id:morning.id,mentions:[taggedMember]},cookie)).status,200);
    assert.equal((await call('backup',{},cookie)).status,200);
    const backupId=(await (await call('dashboard',undefined,cookie)).json()).backupCatalog[0].created;
    assert.equal((await call('group',{id:settings.group,active:false},cookie)).status,200);
    assert.equal((await call('backup/restore',{created:backupId,confirm:'PULIHKAN',password:'not-owner-password'},cookie)).status,401);
    assert.equal((await call('backup/restore',{created:backupId,confirm:'PULIHKAN',password:'test-password-unique'},cookie)).status,200);
    const recovered=await (await call('dashboard',undefined,cookie)).json();
    assert.equal(recovered.groups.find(group=>group.id===settings.group).active,1);
    assert.equal(recovered.homestay[0].paused,1);
    assert.deepEqual(recovered.reminders.find(item=>item.id===morning.id).mentions,[taggedMember]);
    assert.equal(recovered.reminders.find(item=>item.id===withTemplate.reminders[0].id).active,0);
    assert.equal((await call('homestay/status',{group:settings.group,paused:false},cookie)).status,200);
    assert.equal((await (await call('dashboard',undefined,cookie)).json()).homestay[0].paused,0);
    const backupNames=(await readdir(join(dir,'backups'))).filter(name=>name.endsWith('.sqlite')).sort();
    const restored=join(dir,'restored.sqlite');
    await copyFile(join(dir,'backups',backupNames.at(-1)),restored);
    const snapshotDb=new DatabaseSync(restored,{readOnly:true});
    try {
      assert.equal(snapshotDb.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
      assert.equal(snapshotDb.prepare('SELECT count(*) AS n FROM homestay_groups').get().n,1);
    } finally { snapshotDb.close(); }
    const account={username:'viewer-test',group:settings.group,password:'staff-test-password',role:'viewer'};
    assert.equal((await call('account',account,cookie)).status,200);
    const staff=await call('login',{username:account.username,password:account.password});
    assert.equal(staff.status,200);
    const staffCookie=staff.headers.get('set-cookie').split(';')[0];
    assert.equal((await call('workspace',undefined,staffCookie)).status,200);
    assert.equal((await call('dashboard',undefined,staffCookie)).status,403);
    assert.equal((await call('export?format=csv',undefined,staffCookie)).status,403);
    assert.equal((await call('account',account,staffCookie)).status,403);
    assert.equal((await call('homestay/photo',{group:settings.group},staffCookie)).status,403);
    assert.equal((await call('backup/restore',{created:backupId},staffCookie)).status,403);
    const fixtureDb=new DatabaseSync(join(dir,'charisna.sqlite'));
    try {
      fixtureDb.prepare("INSERT OR IGNORE INTO homestay_tasks(group_id,day,title,checklist) VALUES (?,'2026-12-01','Foto Uji','[]')").run(settings.group);
    } finally {fixtureDb.close();}
    const operator={...account,username:'operator-test',role:'operator'};
    assert.equal((await call('account',operator,cookie)).status,200);
    const operatorLogin=await call('login',{username:operator.username,password:operator.password});
    assert.equal(operatorLogin.status,200);
    const operatorCookie=operatorLogin.headers.get('set-cookie').split(';')[0];
    const photo={group:settings.group,day:'2026-12-01',mime:'image/png',
      encoded:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='};
    assert.equal((await call('homestay/photo',{...photo,group:'uji-mock@g.us'},operatorCookie)).status,403);
    const upload=await call('homestay/photo',photo,operatorCookie);
    assert.equal(upload.status,200);
    const imagePath='homestay/photos/'+(await upload.json()).id;
    assert.equal((await call(imagePath)).status,401);
    assert.equal((await call(imagePath,undefined,staffCookie)).headers.get('content-type'),'image/png');
    assert.equal((await call('account/status',{username:account.username,enabled:false},cookie)).status,200);
    assert.equal((await call('workspace',undefined,staffCookie)).status,401);
    assert.equal((await call('account/grants',{username:operator.username,groups:[settings.group],permissions:['reminders.write']},cookie)).status,200);
    assert.equal((await call('workspace',undefined,operatorCookie)).status,401);
    const delegated=await call('login',{username:operator.username,password:operator.password});
    assert.equal(delegated.status,200);
    const delegatedCookie=delegated.headers.get('set-cookie').split(';')[0];
    assert.equal((await (await call('session',undefined,delegatedCookie)).json()).role,'administrator');
    const delegatedWorkspace=await (await call('workspace',undefined,delegatedCookie)).json();
    assert.equal(delegatedWorkspace.reminders[0].canEdit,true);
    assert.equal(delegatedWorkspace.tasks.length,0);
    assert.equal((await call('dashboard',undefined,delegatedCookie)).status,403);
    assert.equal((await call('account/grants',{username:operator.username,groups:[settings.group],permissions:['homestay.write']},delegatedCookie)).status,403);
    assert.equal((await call(imagePath,undefined,delegatedCookie)).status,404);
    assert.equal((await call('workspace/reminder/status',{id:recovered.reminders[0].id,active:true},delegatedCookie)).status,200);
    assert.equal((await call('homestay/status',{group:settings.group,paused:true},delegatedCookie)).status,403);
    assert.equal((await call('logout',{},cookie)).status,200);
    assert.equal((await call('dashboard',undefined,cookie)).status,401);
    assert.equal((await call('login',{password:'wrong-password'})).status,401);
    const login=await call('login',{password:'test-password-unique'});
    assert.equal(login.status,200);
    assert.match(login.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);
    const stopCookie=login.headers.get('set-cookie').split(';')[0];
    assert.equal((await call('system/maintenance',{confirm:'HENTIKAN',password:'test-password-unique'})).status,401);
    const stopped=once(child,'exit');
    const maintenance=await call('system/maintenance',{confirm:'HENTIKAN',password:'test-password-unique'},stopCookie);
    assert.equal(maintenance.status,200);
    const {backup}=await maintenance.json();
    assert.equal((await stopped)[0],75);
    assert.ok((await readdir(join(dir,'backups'))).includes('charisna-'+backup+'.sqlite'));
  } finally {
    if (child.exitCode===null) {const stopped=once(child,'exit');child.kill();await stopped;}
    await rm(dir,{recursive:true,force:true});
  }
});
