import { createServer,request } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { pipeline } from 'node:stream';

const readPaths=new Set([
  '/','/favicon.ico','/api/session','/api/dashboard','/api/workspace','/api/export',
  '/api/search','/api/sessions','/api/system/logs','/api/diagnostics/export'
]);
const writePaths=new Set([
  '/api/login','/api/logout','/api/sync','/api/group',
  '/api/template','/api/template/delete','/api/reminder','/api/reminder/status','/api/reminder/duplicate',
  '/api/workspace/reminder/status','/api/queue/retry','/api/global-pause',
  '/api/automation','/api/automation/status','/api/automation/duplicate','/api/automation/delete','/api/automation/dry-run',
  '/api/notifications/read','/api/settings/quiet-hours','/api/sessions/revoke',
  '/api/homestay','/api/homestay/holiday','/api/homestay/status','/api/homestay/photo',
  '/api/backup','/api/backup/inspect','/api/account','/api/account/status','/api/account/grants'
]);

function reply(res,status,error) {
  if (res.headersSent) {res.destroy();return;}
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify({error}));
}
export function createServeBridge({origin,allowedLogin,backendPort,qr}) {
  const url=new URL(origin);
  if (url.protocol!=='https:' || url.origin!==origin || !url.hostname.endsWith('.ts.net') ||
      typeof allowedLogin!=='string' || !allowedLogin.trim() || !Number.isInteger(backendPort) || backendPort<1 || backendPort>65535) {
    throw new Error('Konfigurasi Serve Charisna tidak valid.');
  }
  const backend='127.0.0.1:'+backendPort;
  return createServer({requestTimeout:30000,headersTimeout:10000},(req,res)=>{
    if (req.socket.remoteAddress!=='127.0.0.1' ||
        req.headers['x-forwarded-host']!==url.host || req.headers['x-forwarded-proto']!=='https' ||
        req.headers['tailscale-user-login']!==allowedLogin) {
      reply(res,403,'Akun Tailscale ini tidak diizinkan.');return;
    }
    if (!req.url?.startsWith('/') || req.url.startsWith('//')) {reply(res,400,'Alamat tidak valid.');return;}
    const target=new URL(req.url,origin);
    if (target.origin!==origin) {reply(res,400,'Alamat tidak valid.');return;}
    const {pathname,search}=target;
    const reading=req.method==='GET' || req.method==='HEAD';
    const allowed=reading
      ? readPaths.has(pathname) || /^\/assets\/[\w.-]+$/.test(pathname) || /^\/api\/homestay\/photos\/\d+$/.test(pathname)
      : req.method==='POST' && writePaths.has(pathname);
    if (!allowed || ((!reading || req.headers.origin) && req.headers.origin!==origin)) {
      reply(res,403,'Tindakan ini tidak diizinkan melalui akses privat.');return;
    }
    const headers={host:backend,'x-charisna-proxy':'tailscale-bridge'};
    for (const name of ['cookie','accept','content-type','content-length','user-agent']) if (req.headers[name]) headers[name]=req.headers[name];
    if (req.headers.origin) headers.origin='http://'+backend;
    const upstream=request({hostname:'127.0.0.1',port:backendPort,path:pathname+search,method:req.method,headers,timeout:30000},incoming=>{
      const result={...incoming.headers};
      for (const name of ['connection','keep-alive','transfer-encoding','upgrade','proxy-authenticate','proxy-authorization','trailer','te']) delete result[name];
      if (result['set-cookie']) {
        result['set-cookie']=result['set-cookie'].map(cookie=>/^charisna_session=/.test(cookie) && !/;\s*secure\b/i.test(cookie)?cookie+'; Secure':cookie);
      }
      if (pathname==='/api/dashboard' && req.method==='GET' && incoming.statusCode===200) {
        const chunks=[];
        let size=0;
        incoming.on('data',chunk=>{
          size+=chunk.length;
          if(size>4*1024*1024){incoming.destroy();reply(res,502,'Status dashboard melebihi batas.');}
          else chunks.push(chunk);
        });
        incoming.on('error',()=>{if(!res.writableEnded)reply(res,502,'Worker lokal tidak merespons.');});
        incoming.on('end',()=>{
          try {
            const dashboard=JSON.parse(Buffer.concat(chunks).toString('utf8'));
            dashboard.qr=null;
            delete dashboard.networkError;
            dashboard.network={url:origin,mode:'tailscale',connected:true,qr:qr || undefined};
            delete result['content-length'];
            res.writeHead(200,result);
            res.end(JSON.stringify(dashboard));
          } catch {reply(res,502,'Respons dashboard tidak valid.');}
        });
      } else {
        res.writeHead(incoming.statusCode || 502,result);
        pipeline(incoming,res,()=>{});
      }
    });
    upstream.on('timeout',()=>upstream.destroy(new Error('Upstream timeout')));
    upstream.on('error',()=>{if(!res.writableEnded)reply(res,502,'Worker lokal tidak merespons.');});
    res.on('close',()=>upstream.destroy());
    req.pipe(upstream);
  });
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const config=JSON.parse(readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,''));
  if (!Number.isInteger(config.listenPort) || config.listenPort<1024 || config.listenPort>65535) throw new Error('Port loopback tidak valid.');
  createServeBridge(config).listen(config.listenPort,'127.0.0.1',()=>console.log('Charisna Serve bridge ready on loopback.'));
}
