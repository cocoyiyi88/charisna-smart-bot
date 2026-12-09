import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createServeBridge} from '../scripts/tailscale-bridge.mjs';

test('Serve bridge scopes identity and origin, preserves auth and protects local-only endpoints',async()=>{
  const seen=[];
  const backend=createServer((req,res)=>{
    seen.push({url:req.url,host:req.headers.host,origin:req.headers.origin,cookie:req.headers.cookie,proxy:req.headers['x-charisna-proxy']});
    if (req.url==='/api/login') {res.setHeader('Set-Cookie','charisna_session=fixture; HttpOnly; SameSite=Strict');res.end('{}');return;}
    if (req.headers.cookie!=='charisna_session=fixture') {res.statusCode=401;res.end('{}');return;}
    res.setHeader('Content-Type','application/json');res.end('{"network":null,"qr":"pairing-fixture"}');
  }).listen(0,'127.0.0.1');
  await once(backend,'listening');
  const upstream=backend.address().port;
  const origin='https://csb.example.ts.net';
  const bridge=createServeBridge({origin,allowedLogin:'fixture@example.test',backendPort:upstream}).listen(0,'127.0.0.1');
  await once(bridge,'listening');
  const url='http://127.0.0.1:'+bridge.address().port;
  const trusted={'X-Forwarded-Host':new URL(origin).host,'X-Forwarded-Proto':'https','Tailscale-User-Login':'fixture@example.test'};
  try {
    assert.equal((await fetch(url+'/api/dashboard')).status,403);
    assert.equal((await fetch(url+'/api/dashboard',{headers:{...trusted,'Tailscale-User-Login':'other@example.test'}})).status,403);
    assert.equal((await fetch(url+'/api/dashboard',{headers:{...trusted,'X-Forwarded-Proto':'http'}})).status,403);
    assert.equal((await fetch(url+'/api/dashboard',{headers:{...trusted,'X-Forwarded-Host':'evil.ts.net'}})).status,403);
    assert.equal((await fetch(url+'/api/login',{method:'POST',headers:{...trusted,Origin:'https://outside.example'}})).status,403);
    assert.equal((await fetch(url+'/api/login',{method:'POST',headers:trusted})).status,403);
    assert.equal((await fetch(url+'/api/backup/restore',{method:'POST',headers:{...trusted,Origin:origin}})).status,403);
    assert.equal((await fetch(url+'/api/system/maintenance',{method:'POST',headers:{...trusted,Origin:origin}})).status,403);
    assert.equal((await fetch(url+'/api/setup',{method:'POST',headers:{...trusted,Origin:origin}})).status,403);
    assert.equal((await fetch(url+'/api/health',{headers:trusted})).status,403);
    for (const bypass of ['/api/connect','/api/connect/','/api/%63onnect','/API/CONNECT','/api/connect?acknowledge=true']) {
      assert.equal((await fetch(url+bypass,{method:'POST',headers:{...trusted,Origin:origin}})).status,403);
    }
    assert.equal((await fetch(url+'/charisna.sqlite',{headers:trusted})).status,403);
    assert.equal((await fetch(url+'/api/dashboard',{headers:trusted})).status,401);
    const result=await fetch(url+'/api/login',{method:'POST',headers:{...trusted,Origin:origin},body:'{}'});
    assert.match(result.headers.get('set-cookie'),/; Secure/);
    assert.deepEqual(seen.at(-1),{url:'/api/login',host:'127.0.0.1:'+upstream,origin:'http://127.0.0.1:'+upstream,cookie:undefined,proxy:'tailscale-bridge'});
    const dashboard=await fetch(url+'/api/dashboard',{headers:{...trusted,Cookie:'charisna_session=fixture'}});
    assert.equal(dashboard.status,200);
    const payload=await dashboard.json();
    assert.equal(payload.network.url,origin);
    assert.equal(payload.qr,null);
  } finally {await Promise.all([backend,bridge].map(server=>new Promise(resolve=>server.close(resolve))));}
});
