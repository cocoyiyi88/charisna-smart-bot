import { createServer } from 'node:http';
import { networkDashboard } from './network.mjs';
import { exportTasks } from './exports.mjs';
import { mkdirSync, existsSync, createReadStream } from 'node:fs';
import { invalidTokens } from './templates.mjs';
import { backupManager } from './operations.mjs';
import { homestayDue, deliverHomestay, planHomestay, routeCommand } from './homestay.mjs';
import { createMockWhatsApp } from './mock.mjs';
import { availableParallelism, freemem, totalmem, uptime } from 'node:os';
import { join, resolve, extname } from 'node:path';
import QRCode from 'qrcode';
import { SCHEMA_VERSION } from './store.mjs';
import { prepareDatabase } from './data-recovery.mjs';
import settings from './runtime.cjs';
import { fillQueue, deliver } from './scheduler.mjs';
import { createWhatsApp } from './whatsapp.mjs';
import { hashPassword, verifyPassword, sessionManager } from './auth.mjs';

const {mode,data,port,profile,provider:providerKind}=settings.runtime();
mkdirSync(data,{recursive:true});
const root = resolve(process.env.CHARISNA_WEB || 'dist');
const media = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml' };
const sessions = sessionManager();
const network=networkDashboard();
let networkServer;
const provider = providerKind==='whatsapp' ? createWhatsApp(join(data,'whatsapp'),event=>routeCommand(db,event)) : providerKind==='mock' ? createMockWhatsApp() : {status:'disconnected',connected:false,stop(){}};
let cpu=null, cpuUsage=process.cpuUsage(), cpuTime=process.hrtime.bigint();
let db, interval, backups, heartbeat=Date.now(), failures=0, retryAt=0, running;

function audit(action,target='') {
  db.prepare('INSERT INTO audit(time,action,target) VALUES (?,?,?)').run(Date.now(),action,target);
}
function fail(status, message) {
  throw Object.assign(new Error(message),{status});
}
function clean(value, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) fail(400,'Periksa panjang isian.');
  return value.trim();
}
async function input(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail(415,'Gunakan JSON.');
  let body='';
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body)>32768) fail(413,'Isian terlalu panjang.');
  }
  try {
    const result=JSON.parse(body);
    if (result && typeof result==='object' && !Array.isArray(result)) return result;
  } catch {}
  fail(400,'Data tidak valid.');
}
async function api(req,res,path,local) {
  const method = req.method;
  if (local && method==='GET' && path==='/api/health') return {pid:process.pid, heartbeat, profile, ready:!!db};
  if (!db) fail(503,'Database tidak tersedia. Periksa log worker dan backup sebelum pemulihan.');
  const owner = db.prepare('SELECT * FROM users WHERE id=1').get();
  if (method==='GET' && path==='/api/session') return { mode, setup:!owner, signedIn:!!sessions.valid(req), name:sessions.valid(req)?owner?.name:null };
  if (method==='POST' && ['/api/setup','/api/login'].includes(path)) {
    if (!local && path==='/api/setup') fail(403,'Penyiapan owner hanya dapat dilakukan di laptop server.');
    if (Date.now()<retryAt) fail(429,'Tunggu satu menit sebelum mencoba lagi.');
    const body=await input(req);
    const password=clean(body.password,128);
    if (path==='/api/setup') {
      if (password.length<12) fail(400,'Gunakan minimal 12 karakter.');
      const name=clean(body.name,60);
      if (!db.prepare('INSERT OR IGNORE INTO users VALUES (1,?,?)').run(name,hashPassword(password)).changes) fail(409,'Akun sudah dibuat.');
      audit('Akun owner dibuat');
    } else if (!owner || !verifyPassword(password,owner.password)) {
      if (++failures>=5) { failures=0; retryAt=Date.now()+60_000; }
      fail(401,'Kata sandi tidak sesuai.');
    }
    failures=0;
    sessions.create(res,req.socket.encrypted);
    audit('Masuk');
    return { ok:true };
  }
  if (!sessions.valid(req)) fail(401,'Masuk terlebih dahulu.');
  if (method==='GET' && path==='/api/dashboard') {
    return {
      diagnostics:{mode,provider:providerKind,data,database:join(data,'charisna.sqlite'),schema:SCHEMA_VERSION}, network:network ? await network.details() : null, mock:!!provider.mock, whatsapp:provider.status, lastConnected:provider.lastConnected,
      qr:provider.qr ? await QRCode.toDataURL(provider.qr) : null,
      groups:db.prepare('SELECT * FROM groups ORDER BY name').all(),
      backupCatalog:backups.list(),
      templates:db.prepare('SELECT * FROM message_templates ORDER BY title').all(),
      reminders:db.prepare('SELECT r.*,g.name AS group_name,EXISTS(SELECT 1 FROM dynamic_reminders t WHERE t.reminder_id=r.id) AS dynamic FROM reminders r JOIN groups g ON g.id=r.group_id ORDER BY r.next_at').all(),
      queue:db.prepare('SELECT q.*,r.title,g.name AS group_name FROM queue q JOIN reminders r ON r.id=q.reminder_id JOIN groups g ON g.id=r.group_id ORDER BY q.due_at DESC LIMIT 100').all(),
      homestay:db.prepare('SELECT h.*,g.name FROM homestay_groups h JOIN groups g ON g.id=h.group_id ORDER BY g.name').all(),
      tasks:db.prepare('SELECT t.*,g.name FROM homestay_tasks t JOIN groups g ON g.id=t.group_id ORDER BY day DESC LIMIT 100').all(),
      holidays:db.prepare('SELECT * FROM homestay_holidays ORDER BY day').all(),
      audit:db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 50').all(),
      stats:{ uptime:process.uptime(), hostUptime:uptime(), ram:totalmem()-freemem(), totalRam:totalmem(), cores:availableParallelism(), cpu, workerRss:process.memoryUsage.rss(), heartbeat, lastBackup:backups.latest() }
    };
  }
  if (method!=='POST') fail(404,'Halaman tidak ditemukan.');
  const body=await input(req);
  switch (path) {
    case '/api/logout':
      sessions.clear(res,req);
      audit('Keluar');
      break;
    case '/api/connect':
      if (body.acknowledge!==true) fail(400,'Konfirmasi informasi koneksi.');
      if (providerKind==='disabled') fail(409,'WhatsApp nyata belum disetujui oleh Owner.');
      await provider.connect();
      audit('Koneksi WhatsApp diminta');
      break;
    case '/api/sync': {
      if (!provider.connected) fail(409,'Hubungkan provider terlebih dahulu.');
      const groups=await provider.listGroups();
      const upsert=db.prepare('INSERT INTO groups(id,name) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name');
      for (const group of groups) upsert.run(group.id,group.name);
      audit('Daftar grup disinkronkan');
      break;
    }
    case '/api/group': {
      if (typeof body.active!=='boolean') fail(400,'Status grup tidak valid.');
      const id=clean(body.id,128);
      if (!db.prepare('UPDATE groups SET active=? WHERE id=?').run(Number(body.active),id).changes) fail(404,'Grup tidak ditemukan.');
      if (!body.active) db.prepare("UPDATE queue SET status='cancelled' WHERE status='waiting' AND reminder_id IN (SELECT id FROM reminders WHERE group_id=?)").run(id);
      audit(body.active?'Grup diaktifkan':'Grup dinonaktifkan',id);
      break;
    }
    case '/api/template': {
      const title=clean(body.title,120);
      const message=clean(body.message,4000);
      if (invalidTokens(message).length) fail(400,'Template memuat variabel yang tidak didukung.');
      if (body.id==null) db.prepare('INSERT INTO message_templates(title,message) VALUES (?,?)').run(title,message);
      else if (!db.prepare('UPDATE message_templates SET title=?,message=? WHERE id=?').run(title,message,Number(body.id)).changes) fail(404,'Template tidak ditemukan.');
      audit('Template disimpan');
      break;
    }
    case '/api/template/delete':
      db.prepare('DELETE FROM message_templates WHERE id=?').run(Number(body.id));
      audit('Template dihapus');
      break;
    case '/api/reminder': {
      const group=clean(body.group,128);
      const title=clean(body.title,120);
      const message=clean(body.message,4000);
      if (!db.prepare('SELECT active FROM groups WHERE id=?').get(group)?.active) fail(400,'Pilih grup aktif.');
      const next=Number(body.next);
      const days=Number(body.days);
      if (!Number.isSafeInteger(next) || next<=Date.now() || ![0,1,7].includes(days)) fail(400,'Pilih waktu mendatang dan pengulangan yang tersedia.');
      if (body.dynamic===true && invalidTokens(message).length) fail(400,'Pesan memuat variabel yang tidak didukung.');
      let reminderId=Number(body.id);
      db.exec('BEGIN IMMEDIATE');
      try {
      if (body.id != null) {
        if (!db.prepare('UPDATE reminders SET title=?, group_id=?, message=?, next_at=?, repeat_days=?, active=0 WHERE id=?').run(title,group,message,next,days,Number(body.id)).changes) fail(404,'Pengingat tidak ditemukan.');
        db.prepare("UPDATE queue SET status='cancelled' WHERE reminder_id=? AND status='waiting'").run(Number(body.id));
      } else {
        reminderId=Number(db.prepare('INSERT INTO reminders(title,group_id,message,next_at,repeat_days,active) VALUES(?,?,?,?,?,0)').run(title,group,message,next,days).lastInsertRowid);
      }
      if (body.dynamic===true) db.prepare('INSERT OR IGNORE INTO dynamic_reminders VALUES (?)').run(reminderId);
      else db.prepare('DELETE FROM dynamic_reminders WHERE reminder_id=?').run(reminderId);
      audit('Pengingat disimpan nonaktif', title);
      db.exec('COMMIT');
      } catch (error) {db.exec('ROLLBACK');throw error;}
      break;
    }
    case '/api/reminder/status': {
      const item=db.prepare('SELECT r.*,g.active AS allowed FROM reminders r JOIN groups g ON g.id=r.group_id WHERE r.id=?').get(Number(body.id));
      if (!item) fail(404,'Pengingat tidak ditemukan.');
      if (typeof body.active!=='boolean') fail(400,'Status pengingat tidak valid.');
      if (body.active && (!item.allowed || item.next_at<=Date.now())) fail(400,'Pastikan grup aktif dan jadwal masih mendatang.');
      db.prepare('UPDATE reminders SET active=? WHERE id=?').run(Number(body.active),item.id);
      if (!body.active) db.prepare("UPDATE queue SET status='cancelled' WHERE reminder_id=? AND status='waiting'").run(item.id);
      audit(body.active?'Pengingat diaktifkan':'Pengingat dinonaktifkan',item.title);
      break;
    }
    case '/api/homestay': {
      const group=clean(body.group,128);
      if (!db.prepare('SELECT active FROM groups WHERE id=?').get(group)?.active) fail(400,'Pilih grup aktif.');
      const sender=clean(body.owner,128);
      const members=typeof body.members==='string'?body.members.split(/[\s,]+/).filter(Boolean):[];
      if ([sender,...members].some(id=>!/^\d+@(s\.whatsapp\.net|lid)$/.test(id))) fail(400,'Gunakan WhatsApp JID yang valid.');
      planHomestay(db,group,sender,members);
      audit('Homestay diaktifkan',group);
      break;
    }
    case '/api/homestay/holiday': {
      const group=clean(body.group,128);
      const date=clean(body.date,10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !db.prepare('SELECT 1 FROM homestay_groups WHERE group_id=?').get(group)) fail(400,'Pilih grup Homestay dan tanggal.');
      if (body.remove===true) db.prepare('DELETE FROM homestay_holidays WHERE group_id=? AND day=?').run(group,date);
      else db.prepare('INSERT OR IGNORE INTO homestay_holidays VALUES (?,?)').run(group,date);
      audit('Pengecualian Homestay diperbarui',group);
      break;
    }
    case '/api/backup/inspect': {
      const result=backups.inspect(body.created);
      if (!result) fail(404,'Backup tidak tercatat.');
      return result;
    }
    case '/api/backup':
      await backups.run();
      audit('Backup dibuat');
      break;
    default: fail(404,'Tindakan tidak ditemukan.');
  }
  return {ok:true};
}

const localUrl='http://127.0.0.1:'+port;
async function handle(req,res,origin=localUrl,local=true) {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; style-src 'self'; frame-ancestors 'none'; base-uri 'none'");
  res.setHeader('Cache-Control','no-store');
  try {
    const expected=new URL(origin).host;
    if (req.headers.host!==expected || (req.headers.origin && req.headers.origin!==origin)) fail(403,'Akses ini hanya tersedia dari alamat lokal aplikasi.');
    const url=new URL(req.url,origin);
    const path=url.pathname;
    if (req.method==='GET' && path==='/api/export') {
      if (!sessions.valid(req)) fail(401,'Masuk terlebih dahulu.');
      const format=url.searchParams.get('format')==='csv'?'csv':'json';
      res.setHeader('Content-Type',format==='csv'?'text/csv; charset=utf-8':'application/json; charset=utf-8');
      res.setHeader('Content-Disposition','attachment; filename="homestay.'+format+'"');
      res.end(exportTasks(db,format));
      return;
    }
    if (path==='/favicon.ico') {res.statusCode=204;res.end();return;}
    if (path.startsWith('/api/')) {
      res.setHeader('Content-Type','application/json; charset=utf-8');
      res.end(JSON.stringify(await api(req,res,path,local)));
      return;
    }
    const name = path==='/' ? 'index.html' : path.slice(1);
    if (!/^(index\.html|assets\/[\w.-]+)$/.test(name)) fail(404,'Halaman tidak ditemukan.');
    const file=join(root,name);
    if (!existsSync(file)) fail(404,'Jalankan npm run build terlebih dahulu.');
    res.setHeader('Content-Type',media[extname(file)] || 'application/octet-stream');
    createReadStream(file).pipe(res);
  } catch (error) {
    res.statusCode=error.status || 500;
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.end(JSON.stringify({error:error.status===undefined?'Operasi gagal. Coba lagi.':error.message}));
    if (!error.status) console.error('Operasi server gagal:',error.code || error.name);
  }
}
const server=createServer((request,response)=>handle(request,response));
server.on('error',error=>{
  console.error('Worker gagal membuka port:',error.code || error.name);
  process.exitCode=error.code==='EADDRINUSE'?73:1;
});
server.listen(port,'127.0.0.1',async () => {
  try {db=await prepareDatabase(join(data,'charisna.sqlite'));}
  catch (error) {
    console.error('Database gagal dibuka:',error.code || error.message);
    console.log('Charisna Smart Bot: http://127.0.0.1:'+port);
    return;
  }
  backups=backupManager(db,data);
  networkServer=network?.listen(handle);
  db.exec("UPDATE queue SET status='uncertain' WHERE status='sending'; UPDATE homestay_queue SET status='uncertain' WHERE status='sending'");
  interval=setInterval(()=>{
    if (running) return;
    const sample=process.cpuUsage();
    const sampledAt=process.hrtime.bigint();
    const elapsedUs=Number(sampledAt-cpuTime)/1000;
    cpu=100*(sample.user+sample.system-cpuUsage.user-cpuUsage.system)/elapsedUs;
    cpuUsage=sample;
    cpuTime=sampledAt;
    running=(async()=>{
      if (providerKind!=='disabled') {
        fillQueue(db);
        homestayDue(db);
        await deliver(db,provider);
        await deliverHomestay(db,provider);
      }
      if (Date.now()-(backups.latest() || 0)>=86400000) await backups.run();
      heartbeat=Date.now();
    })().catch(error=>console.error('Worker gagal:',error.code || error.name)).finally(()=>{running=undefined;});
  },2000);
  if (providerKind==='whatsapp' && existsSync(join(data,'whatsapp','creds.json'))) void provider.connect();
  console.log('Charisna Smart Bot: http://127.0.0.1:'+port);
});
function shutdown() {
  clearInterval(interval);
  provider.stop();
  networkServer?.close();
  server.close(async()=>{
    await running;
    db?.close();
  });
}
process.once('SIGTERM',shutdown);
process.once('SIGINT',shutdown);
