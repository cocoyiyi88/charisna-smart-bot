import { appendFile, stat, statfs, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { readSoakDashboard } from './soak-session.mjs';

export function pairingViolation(health, diagnostics) {
  if (health.provider!=='pairing' || health.pairingOnly!==true || health.sendAllowed!==false) return 'health_guard';
  if (!diagnostics) return null;
  if (diagnostics.mode!=='production' || diagnostics.provider!=='pairing' ||
      diagnostics.pairingOnly!==true || diagnostics.sendAllowed!==false) return 'dashboard_guard';
  return diagnostics.providerSendCalls===0?null:'provider_send_calls';
}

async function run(directory, https) {
  const input=createInterface({input:process.stdin,terminal:false});
  const {value:password}=await input[Symbol.asyncIterator]().next();
  input.close();
  if (!password) throw new Error('credential_unavailable');

  const data=join(process.env.LOCALAPPDATA,'CharisnaSmartBot');
  const database=join(data,'charisna.sqlite');
  const origin='http://127.0.0.1:4317';
  let cookie;
  async function call(path, body) {
    const response=await fetch(origin+'/api/'+path,{
      method:body?'POST':'GET',
      headers:{...(body?{'Content-Type':'application/json'}:{}),...(cookie?{cookie}:{})},
      body:body?JSON.stringify(body):undefined,
      signal:AbortSignal.timeout(6000)
    });
    if (!response.ok) throw Object.assign(new Error('api_error'),{status:response.status});
    const token=response.headers.get('set-cookie');
    if (token) cookie=token.split(';')[0];
    return response.json();
  }
  const login=()=>call('login',{username:'owner',password});
  const readDashboard=()=>readSoakDashboard(()=>call('dashboard'),login);
  const log=record=>appendFile(join(directory,'samples.jsonl'),JSON.stringify(record)+'\n');
  const summary=value=>writeFile(join(directory,'summary.json'),JSON.stringify(value,null,2));
  const inspect=checks=>{
    const db=new DatabaseSync(database,{readOnly:true});
    try {
      const result={};
      for (const table of ['queue','homestay_queue']) {
        result[table]=Object.fromEntries(db.prepare('SELECT status,count(*) AS n FROM '+table+' GROUP BY status').all()
          .map(({status,n})=>[status,n]));
      }
      if (checks) {
        result.integrity=db.prepare('PRAGMA integrity_check').get().integrity_check==='ok';
        result.foreignKeys=db.prepare('PRAGMA foreign_key_check').all().length;
        result.schema=db.prepare('PRAGMA user_version').get().user_version;
        result.owner=!!db.prepare('SELECT 1 FROM users WHERE id=1').get();
      }
      return result;
    } finally {db.close();}
  };
  const compareIntegrity=state=>state.integrity===true && state.foreignKeys===0 && state.schema===4 && state.owner;
  const bytes=async path=>{
    try {return (await stat(path)).size;}
    catch (error) {if (error.code==='ENOENT')return 0;throw error;}
  };
  async function emergency(code, time) {
    const incident={type:'safety_incident',code,time,workerStopConfirmed:false};
    await log(incident);
    try {
      await readSoakDashboard(()=>call('system/maintenance',{confirm:'HENTIKAN',password}),login);
      for(let attempt=0;attempt<8;attempt++){
        await delay(500);
        let offline=false;
        try {await call('health');}
        catch(error) {offline=error.name==='TypeError' && error.cause?.code==='ECONNREFUSED';}
        if (offline) {incident.workerStopConfirmed=true;break;}
      }
    } catch {}
    await writeFile(join(directory,'INCIDENT.json'),JSON.stringify(incident,null,2));
    return incident;
  }

  const started=new Date().toISOString();
  const begin=performance.now();
  const interval=60000;
  const intervals=1440;
  const counts={valid:0,unavailable:0,httpsFailures:0,pidChanges:0,uptimeRegressions:0,reconnects:0,queueChanges:0,nonzeroSends:0};
  let first,last,incident,beginning,ending,error,maxGapMs=0,previousQueues,previousTime,largestSendCount=0;
  const pidSet=new Set();
  await writeFile(join(directory,'run.json'),JSON.stringify({started,pid:process.pid,intervalMs:interval,intervals}));
  try {
    beginning=inspect(true);
    if (!compareIntegrity(beginning)) throw new Error('initial_database_validation');
    for (let tick=0;tick<=intervals;tick++) {
      await delay(Math.max(0,begin+tick*interval-performance.now()));
      const time=new Date().toISOString();
      maxGapMs=Math.max(maxGapMs,previousTime?Date.parse(time)-Date.parse(previousTime):0);
      previousTime=time;
      try {
        const health=await call('health');
        if (!health.ready) throw new Error('unavailable');
        const healthViolation=pairingViolation(health);
        if (healthViolation) {incident=await emergency(healthViolation,time);break;}
        const dashboard=await readDashboard();
        const violation=pairingViolation(health,dashboard.diagnostics);
        if (violation) {
          if (Number(dashboard.diagnostics?.providerSendCalls)>0) counts.nonzeroSends++;
          incident=await emergency(violation,time);
          break;
        }
        const [dbBytes,walBytes,logBytes,space,remote]=await Promise.all([
          bytes(database),bytes(database+'-wal'),bytes(join(data,'worker.log')),statfs(data),
          fetch(https,{signal:AbortSignal.timeout(7000),redirect:'error'}).catch(()=>null)
        ]);
        const queues=inspect(false);
        const stats=dashboard.stats;
        const sample={time,tick,pid:health.pid,uptime:stats.uptime,heartbeat:health.heartbeat,
          heartbeatAgeMs:Date.parse(time)-health.heartbeat,cpu:stats.cpu,rss:stats.workerRss,
          dbBytes,walBytes,logBytes,freeBytes:space.bavail*space.bsize,whatsapp:dashboard.whatsapp,
          lastConnected:dashboard.lastConnected,activeGroups:dashboard.groups.filter(group=>group.active===1).length,
          queues,providerSendCalls:dashboard.diagnostics.providerSendCalls,https:remote?.status ?? null};
        if (sample.https!==200) counts.httpsFailures++;
        if (last && sample.pid!==last.pid) counts.pidChanges++;
        if (last && sample.uptime<last.uptime) counts.uptimeRegressions++;
        if (last && sample.lastConnected && sample.lastConnected!==last.lastConnected) counts.reconnects++;
        const queueState=JSON.stringify(queues);
        if (previousQueues && queueState!==previousQueues) counts.queueChanges++;
        previousQueues=queueState;
        largestSendCount=Math.max(largestSendCount,sample.providerSendCalls);
        await log(sample);
        counts.valid++;
        pidSet.add(sample.pid);
        first ??= sample;
        last=sample;
      } catch (failure) {
        counts.unavailable++;
        await log({time,tick,type:'sample_unavailable',status:failure.status ?? null});
        if (tick===0) throw new Error('initial_sample_unavailable');
      }
    }
    ending=inspect(true);
  } catch {
    error='observation_incomplete';
  } finally {
    if (cookie && !incident) await call('logout',{}).catch(()=>{});
    const elapsedSeconds=(performance.now()-begin)/1000;
    const pass=!error && !incident && elapsedSeconds>=86400 && counts.valid===intervals+1 &&
      counts.unavailable===0 && counts.httpsFailures===0 && maxGapMs<=90000 && compareIntegrity(ending);
    await summary({status:pass?'PASS':'FAIL',started,ended:new Date().toISOString(),elapsedSeconds,
      counts,expectedSamples:intervals+1,maxGapMs,pids:[...pidSet],largestSendCount,
      beginning,ending,first,last,incident,error});
    if (!pass) process.exitCode=1;
  }
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const directory=process.argv[2];
  const endpoint=new URL(process.argv[3]);
  if (!directory || endpoint.protocol!=='https:' || !endpoint.hostname.endsWith('.ts.net') ||
      endpoint.pathname!=='/api/session' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('invalid_observation_configuration');
  }
  await run(resolve(directory),endpoint.href);
}
