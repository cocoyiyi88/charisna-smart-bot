import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {SCHEMA_VERSION} from '../server/store.mjs';

const [tool,previous,next]=process.argv.slice(2);
if (!tool || !previous || !next) throw new Error('Use: node scripts/verify-nsis-upgrade.mjs 7za.exe old-setup.exe new-setup.exe');
const sandbox=await mkdtemp(join(tmpdir(),'charisna-nsis-upgrade-'));
const data=join(sandbox,'data');
await mkdir(data);
const reservation=createServer().listen(0,'127.0.0.1');
await once(reservation,'listening');
const port=reservation.address().port;
await new Promise(resolve=>reservation.close(resolve));
const origin='http://127.0.0.1:'+port;
const password='isolated-upgrade-fixture';
function extract(installer,name) {
  const directory=join(sandbox,name);
  const result=spawnSync(tool,['x','-y','-o'+directory,resolve(installer)],{encoding:'utf8'});
  assert.equal(result.status,0,result.error?.message || result.stderr);
  return directory;
}
async function run(directory,operation) {
  const archive=join(directory,'resources','app.asar');
  const worker=spawn(join(directory,'Charisna Smart Bot.exe'),[join(archive,'server','index.mjs')],{
    env:{...process.env,ELECTRON_RUN_AS_NODE:'1',CHARISNA_MODE:'production',CHARISNA_REAL_WHATSAPP:'0',CHARISNA_NETWORK_IP:'',CHARISNA_DATA:data,
      CHARISNA_PORT:String(port),CHARISNA_WEB:join(archive,'dist')},stdio:['ignore','pipe','inherit']
  });
  try {
    await Promise.race([once(worker.stdout,'data'),once(worker,'exit').then(()=>{throw new Error('Worker belum siap.');})]);
    await operation();
  } finally {
    if(worker.exitCode===null){const stopped=once(worker,'exit');worker.kill();await stopped;}
  }
}
const post=(name,body)=>fetch(origin+'/api/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
try {
  await run(extract(previous,'old'),async()=>{
    assert.equal((await post('setup',{name:'Owner Fixture',password})).status,200);
  });
  const file=join(data,'charisna.sqlite');
  const store=new DatabaseSync(file);
  const nextSend=Date.now()+3600000;
  try {
    store.exec("INSERT INTO groups VALUES ('upgrade-test@g.us','Grup Uji Upgrade',1)");
    store.prepare("INSERT INTO reminders(title,group_id,message,next_at,repeat_days,active) VALUES ('Pengingat lama','upgrade-test@g.us','Fixture',?,1,1)").run(nextSend);
  }
  finally {store.close();}
  await mkdir(join(data,'whatsapp'));
  const fixtureSession=join(data,'whatsapp','creds.json');
  await writeFile(fixtureSession,'{"fixture":"not-a-real-session"}');
  await run(extract(next,'new'),async()=>{
    const session=await (await fetch(origin+'/api/session')).json();
    assert.equal(session.mode,'production');
    assert.equal(session.setup,false);
    const login=await post('login',{password});
    assert.equal(login.status,200);
    const cookie=login.headers.get('set-cookie').split(';')[0];
    const result=await (await fetch(origin+'/api/dashboard',{headers:{cookie}})).json();
    assert.equal(result.groups[0].id,'upgrade-test@g.us');
    assert.equal(result.reminders[0].next_at,nextSend);
    assert.equal(result.reminders[0].active,1);
    assert.equal(result.diagnostics.database,file);
    assert.equal(result.diagnostics.schema,SCHEMA_VERSION);
    assert.equal(result.diagnostics.provider,'disabled');
    assert.equal((await fetch(origin)).status,200);
  });
  assert.equal(await readFile(fixtureSession,'utf8'),'{"fixture":"not-a-real-session"}');
  console.log('NSIS payload upgrade passed: original login, group, reminder, fixture session, schema '+SCHEMA_VERSION+', provider paused.');
} finally {await rm(sandbox,{recursive:true,force:true,maxRetries:8,retryDelay:300});}
