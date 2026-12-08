import { spawn } from 'node:child_process';
import { mkdirSync, openSync, closeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rotateLog } from './operations.mjs';

import settings from './runtime.cjs';
const {data:directory,port,profile}=settings.runtime();
mkdirSync(directory,{recursive:true});
let child, stopping=false, timer, generation=0;
function stop() {
  stopping=true;
  clearInterval(timer);
  child?.kill();
}
function launch() {
  if (stopping) return;
  const log=openSync(rotateLog(directory),'a');
  const started=Date.now();
  const current=++generation;
  try {
    child=spawn(process.execPath,[join(dirname(fileURLToPath(import.meta.url)),'index.mjs')],{
      stdio:['ignore',log,log],windowsHide:true,env:process.env
    });
  } finally {closeSync(log);}
  child.once('error',()=>{console.error('Worker gagal dimulai.');});
  child.once('close',(code)=>{
    clearInterval(timer);
    child=undefined;
    if (code===73 || code===75) {stop(); return;}
    if (!stopping) setTimeout(launch,3000);
  });
  let failures=0;
  timer=setInterval(async()=>{
    if (Date.now()-started<20000 || current!==generation) return;
    try {
      const response=await fetch('http://127.0.0.1:'+port+'/api/health',{signal:AbortSignal.timeout(2500)});
      const state=await response.json();
      if (!response.ok || state.pid!==child?.pid || state.profile!==profile || Date.now()-state.heartbeat>20000) throw new Error('stale');
      failures=0;
    } catch {
      if (++failures>=3 && current===generation) child?.kill();
    }
  },5000);
}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
launch();
