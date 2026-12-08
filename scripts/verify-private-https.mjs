import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { request } from 'node:https';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';

const [tool,ip]=process.argv.slice(2);
assert.ok(tool && ip,'Provide openssl executable and a local LAN address.');
assert.ok(Object.values(networkInterfaces()).flat().some(item=>item.address===ip && !item.internal));
assert.match(ip,/^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/);
const folder=await mkdtemp(join(tmpdir(),'charisna-https-fixture-'));
const cert=join(folder,'fixture.pem');
const key=join(folder,'fixture-key.pem');
let worker;
async function portFor(host) {
  const reservation=createServer().listen(0,host);
  await once(reservation,'listening');
  const port=reservation.address().port;
  await new Promise(resolve=>reservation.close(resolve));
  return port;
}
try {
  const output=spawnSync(tool,['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN='+ip,
    '-addext','subjectAltName=IP:'+ip,'-keyout',key,'-out',cert],{stdio:'ignore'});
  assert.equal(output.status,0,'Fixture certificate generation failed.');
  const ca=await readFile(cert);
  const localPort=await portFor('127.0.0.1');
  const tlsPort=await portFor(ip);
  const tlsOrigin='https://'+ip+':'+tlsPort;
  worker=spawn(process.execPath,['server/index.mjs'],{stdio:['ignore','pipe','inherit'],env:{
    ...process.env,CHARISNA_MODE:'mock',CHARISNA_REAL_WHATSAPP:'0',CHARISNA_DATA:folder,
    CHARISNA_PORT:String(localPort),CHARISNA_NETWORK_PORT:String(tlsPort),CHARISNA_NETWORK_IP:ip,
    CHARISNA_NETWORK_NAME:ip,CHARISNA_TLS_CERT:cert,CHARISNA_TLS_KEY:key
  }});
  await Promise.race([
    once(worker.stdout,'data'),
    once(worker,'exit').then(()=>{throw new Error('Fixture worker did not start');})
  ]);
  const password='fixture-only-https-secret';
  const setup=await fetch('http://127.0.0.1:'+localPort+'/api/setup',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Owner Fixture',password})
  });
  assert.equal(setup.status,200);
  const tls=(path,{body,cookie,origin}={})=>new Promise((resolve,reject)=>{
    const payload=body===undefined?undefined:JSON.stringify(body);
    const req=request(tlsOrigin+path,{ca,method:payload?'POST':'GET',timeout:5000,headers:{
      ...(origin?{Origin:origin}:{}),...(cookie?{Cookie:cookie}:{}),
      ...(payload?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{})
    }},res=>{
      let text='';
      res.setEncoding('utf8');
      res.on('data',data=>text+=data);
      res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,text}));
    });
    req.on('timeout',()=>req.destroy(new Error('HTTPS fixture timeout')));
    req.on('error',reject);
    req.end(payload);
  });
  assert.equal((await tls('/api/dashboard')).status,401);
  assert.equal((await tls('/api/setup',{body:{name:'Forbidden',password}})).status,403);
  assert.equal((await tls('/api/login',{body:{password},origin:'https://outside.example'})).status,403);
  const authenticated=await tls('/api/login',{body:{password},origin:tlsOrigin});
  assert.equal(authenticated.status,200);
  const [cookie]=authenticated.headers['set-cookie'];
  assert.match(cookie,/; Secure/);
  const viewer=await tls('/api/dashboard',{cookie:cookie.split(';')[0]});
  assert.equal(viewer.status,200);
  assert.equal(JSON.parse(viewer.text).network.url,tlsOrigin);
  assert.equal((await tls('/api/system/maintenance',{cookie:cookie.split(';')[0],body:{confirm:'HENTIKAN',password}})).status,403);
  console.log('Same-host LAN HTTPS passed: trusted fixture certificate, secure cookie, scoped setup and maintenance, auth and origin checks.');
} finally {
  if(worker && worker.exitCode===null){const done=once(worker,'exit');worker.kill();await done;}
  await rm(folder,{recursive:true,force:true,maxRetries:5,retryDelay:150});
}
