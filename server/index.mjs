import { createServer } from 'node:http';
import { setImmediate } from 'node:timers';
import { networkDashboard } from './network.mjs';
import { exportTasks } from './exports.mjs';
import { mkdirSync, existsSync, createReadStream, statfsSync } from 'node:fs';
import { invalidTokens } from './templates.mjs';
import { saveAttachment } from './attachments.mjs';
import { backupManager } from './operations.mjs';
import { restoreOperations } from './restore.mjs';
import { addTaskPhoto, pruneTaskPhotos } from './task-photos.mjs';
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
import { acceptWhatsAppPhoto } from './whatsapp-photos.mjs';
import { groupsFor, permits, saveAdminGrants, staffAccess } from './permissions.mjs';
import { hashPassword, verifyPassword, sessionManager } from './auth.mjs';

const {mode,data,port,profile,provider:providerKind,pairingOnly,sendAllowed}=settings.runtime();
mkdirSync(data,{recursive:true});
const root = resolve(process.env.CHARISNA_WEB || 'dist');
const media = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml' };
const sessions = sessionManager();
let network, networkError;
try {network=networkDashboard();}
catch {
  networkError='HTTPS privat tidak aktif. Periksa alamat, sertifikat dan kunci di konfigurasi server.';
  console.error(networkError);
}
let networkServer;
const provider = providerKind==='whatsapp'
  ? createWhatsApp(
      join(data,'whatsapp'),
      event=>(restoring || pairingOnly || !sendAllowed)?null:routeCommand(db,event,Date.now(),{pairingOnly,sendAllowed}),
      (event,download)=>(restoring || stopping || pairingOnly || !sendAllowed)?Promise.resolve(false):acceptWhatsAppPhoto(db,event,download,()=>!restoring && !stopping && !pairingOnly && sendAllowed),
      {deliveryMode:'live'}
    )
  : providerKind==='pairing'
    ? createWhatsApp(join(data,'whatsapp'),null,null,{deliveryMode:'pairing'})
    : providerKind==='mock' || providerKind==='mock-pairing'
      ? createMockWhatsApp({pairingOnly})
      : {
          status:'disconnected',
          connected:false,
          pairingOnly:false,
          canSend:false,
          sendCalls:0,
          stop(){},
          async send(){throw Object.assign(new Error('Pengiriman WhatsApp tidak aktif.'),{code:'WHATSAPP_DISABLED',status:409});}
        };
let restoring=false;
let stopping=false;
let storage=null;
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
async function input(req,maxBytes=32768) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail(415,'Gunakan JSON.');
  let body='';
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body)>maxBytes) fail(413,'Isian terlalu panjang.');
  }
  try {
    const result=JSON.parse(body);
    if (result && typeof result==='object' && !Array.isArray(result)) return result;
  } catch {}
  fail(400,'Data tidak valid.');
}
function access(req) {
  const account=sessions.account(req);
  if (!account || !db) return null;
  if (account==='owner') return {role:'owner'};
  return staffAccess(db,account);
}
function taskPhotos(groups=null) {
  const selection=groups?JSON.stringify(groups):null;
  return db.prepare(`SELECT p.id,p.group_id,p.day,p.created FROM homestay_photos p
    JOIN (SELECT group_id,day FROM homestay_tasks WHERE (? IS NULL OR group_id IN (SELECT value FROM json_each(?)))
      ORDER BY day DESC,group_id LIMIT 100) t ON t.group_id=p.group_id AND t.day=p.day
    ORDER BY p.id DESC`).all(selection,selection);
}
function changeReminderStatus(body,actor) {
  const item=db.prepare('SELECT r.*,g.active AS allowed FROM reminders r JOIN groups g ON g.id=r.group_id WHERE r.id=?').get(Number(body.id));
  if (!item || !permits(actor,item.group_id,'reminders.write')) fail(404,'Pengingat tidak ditemukan.');
  if (typeof body.active!=='boolean') fail(400,'Status pengingat tidak valid.');
  if (body.active && (!item.allowed || item.next_at<=Date.now())) fail(400,'Pastikan grup aktif dan jadwal masih mendatang.');
  db.prepare('UPDATE reminders SET active=? WHERE id=?').run(Number(body.active),item.id);
  if (!body.active) db.prepare("UPDATE queue SET status='cancelled' WHERE reminder_id=? AND status='waiting'").run(item.id);
  audit(body.active?'Pengingat diaktifkan':'Pengingat dinonaktifkan',item.title);
}
async function api(req,res,path,local) {
  const method = req.method;
  if (method==='GET' && path==='/api/health') {
    if (!local) fail(403,'Pemeriksaan health hanya tersedia dari laptop server.');
    return {pid:process.pid, heartbeat, profile, ready:!!db, provider:providerKind, pairingOnly, sendAllowed};
  }
  if (!db) fail(503,'Database tidak tersedia. Periksa log worker dan backup sebelum pemulihan.');
  const owner = db.prepare('SELECT * FROM users WHERE id=1').get();
  const actor=access(req);
  if (method==='GET' && path==='/api/session') return {mode,setup:!owner,signedIn:!!actor,role:actor?.role,name:actor?.username ?? (actor?owner?.name:null)};
  if (method==='POST' && ['/api/setup','/api/login'].includes(path)) {
    if (!local && path==='/api/setup') fail(403,'Penyiapan owner hanya dapat dilakukan di laptop server.');
    if (Date.now()<retryAt) fail(429,'Tunggu satu menit sebelum mencoba lagi.');
    const body=await input(req);
    const password=clean(body.password,128);
    const login=path==='/api/setup'?'owner':clean(body.username || 'owner',60).toLowerCase();
    const candidate=login==='owner'?owner:staffAccess(db,login) && db.prepare('SELECT password FROM staff_accounts WHERE username=?').get(login);
    if (path==='/api/setup') {
      if (password.length<12) fail(400,'Gunakan minimal 12 karakter.');
      const name=clean(body.name,60);
      if (!db.prepare('INSERT OR IGNORE INTO users VALUES (1,?,?)').run(name,hashPassword(password)).changes) fail(409,'Akun sudah dibuat.');
      audit('Akun owner dibuat');
    } else if (!candidate || !verifyPassword(password,candidate.password)) {
      if (++failures>=5) { failures=0; retryAt=Date.now()+60_000; }
      fail(401,'Kata sandi tidak sesuai.');
    }
    failures=0;
    sessions.create(res,req.socket.encrypted,login);
    audit('Masuk',login);
    return { ok:true };
  }
  if (!actor) fail(401,'Masuk terlebih dahulu.');
  if (method==='POST' && path==='/api/logout') {
    sessions.clear(res,req);
    audit('Keluar',actor.username || 'owner');
    return {ok:true};
  }
  if (method==='GET' && path==='/api/workspace' && actor.role!=='owner') {
    const groups=groupsFor(actor,'homestay.read');
    const allowed=JSON.stringify(groupsFor(actor,'reminders.read'));
    return {
      tasks:db.prepare('SELECT t.*,g.name FROM homestay_tasks t JOIN groups g ON g.id=t.group_id WHERE t.group_id IN (SELECT value FROM json_each(?)) ORDER BY day DESC,group_id LIMIT 100').all(JSON.stringify(groups))
        .map(task=>({...task,canUpload:permits(actor,task.group_id,'homestay.write')})),
      photos:taskPhotos(groups),
      reminders:db.prepare('SELECT r.id,r.title,r.group_id,r.active,r.next_at,g.name AS group_name FROM reminders r JOIN groups g ON g.id=r.group_id WHERE r.group_id IN (SELECT value FROM json_each(?)) ORDER BY r.next_at LIMIT 100').all(allowed)
        .map(item=>({...item,canEdit:permits(actor,item.group_id,'reminders.write')}))
    };
  }
  if (method==='POST' && path==='/api/workspace/reminder/status') {
    const body=await input(req);
    if (restoring) fail(409,'Pemulihan sedang berjalan.');
    changeReminderStatus(body,access(req));
    return {ok:true};
  }
  if (method==='POST' && path==='/api/homestay/photo') {
    const body=await input(req,2850000);
    const current=access(req);
    if (!permits(current,body.group,'homestay.write')) fail(403,'Foto di luar hak akses akun.');
    if (restoring) fail(409,'Pemulihan sedang berjalan.');
    const id=addTaskPhoto(db,body);
    audit('Foto Homestay ditambahkan',String(id));
    return {id};
  }
  if (actor.role!=='owner') fail(403,'Fitur khusus Owner.');
  if (method==='GET' && path==='/api/dashboard') {
    return {
      diagnostics:{mode,provider:providerKind,data,database:join(data,'charisna.sqlite'),schema:SCHEMA_VERSION,pairingOnly,sendAllowed,providerSendCalls:provider.sendCalls ?? 0}, network:network ? await network.details() : null, networkError, mock:!!provider.mock, whatsapp:provider.status, lastConnected:provider.lastConnected,
      qr:provider.qr ? await QRCode.toDataURL(provider.qr) : null,
      groups:db.prepare('SELECT * FROM groups ORDER BY name').all(),
      backupCatalog:backups.list(),
      accounts:db.prepare('SELECT username,role,group_id,enabled FROM staff_accounts ORDER BY username').all()
        .map(account=>({...account,grants:db.prepare('SELECT group_id,permission FROM administrator_grants WHERE username=? ORDER BY group_id,permission').all(account.username)})),
      photos:taskPhotos(),
      templates:db.prepare('SELECT * FROM message_templates ORDER BY title').all(),
      reminders:db.prepare('SELECT r.*,g.name AS group_name,a.name AS attachmentName,EXISTS(SELECT 1 FROM dynamic_reminders t WHERE t.reminder_id=r.id) AS dynamic FROM reminders r JOIN groups g ON g.id=r.group_id LEFT JOIN reminder_attachments a ON a.reminder_id=r.id ORDER BY r.next_at').all(),
      queue:db.prepare('SELECT q.*,r.title,g.name AS group_name FROM queue q JOIN reminders r ON r.id=q.reminder_id JOIN groups g ON g.id=r.group_id ORDER BY q.due_at DESC LIMIT 100').all(),
      homestay:db.prepare('SELECT h.*,g.name FROM homestay_groups h JOIN groups g ON g.id=h.group_id ORDER BY g.name').all()
        .map(module=>({...module,members:db.prepare('SELECT sender,owner FROM homestay_members WHERE group_id=? ORDER BY owner DESC,sender').all(module.group_id)})),
      tasks:db.prepare('SELECT t.*,g.name FROM homestay_tasks t JOIN groups g ON g.id=t.group_id ORDER BY day DESC,group_id LIMIT 100').all(),
      holidays:db.prepare('SELECT * FROM homestay_holidays ORDER BY day').all(),
      audit:db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 50').all(),
      stats:{ uptime:process.uptime(), hostUptime:uptime(), ram:totalmem()-freemem(), totalRam:totalmem(), cores:availableParallelism(), cpu, storage, workerRss:process.memoryUsage.rss(), heartbeat, lastBackup:backups.latest() }
    };
  }
  if (method!=='POST') fail(404,'Halaman tidak ditemukan.');
  const body=await input(req,path==='/api/reminder'?2850000:32768);
  if (access(req)?.role!=='owner') fail(401,'Masuk terlebih dahulu.');
  if (restoring) fail(409,'Pemulihan sedang berjalan.');
  switch (path) {
    case '/api/account/grants': {
      const username=clean(body.username,60).toLowerCase();
      if (!db.prepare('SELECT 1 FROM staff_accounts WHERE username=?').get(username)) fail(404,'Akun staf tidak ditemukan.');
      try {saveAdminGrants(db,username,body.groups,body.permissions);}
      catch {fail(400,'Pilih grup aktif dan izin modul yang valid.');}
      sessions.revoke(username);
      audit('Izin Administrator diperbarui',username);
      break;
    }
    case '/api/account': {
      const username=clean(body.username,60).toLowerCase();
      const password=clean(body.password,128);
      const group=clean(body.group,128);
      if (username==='owner' || !/^[a-z0-9][a-z0-9._-]{2,59}$/.test(username) || password.length<12 || !['viewer','operator'].includes(body.role)) {
        fail(400,'Periksa nama pengguna, peran, dan panjang kata sandi.');
      }
      if (!db.prepare('SELECT 1 FROM groups WHERE id=? AND active=1').get(group)) fail(400,'Pilih grup aktif.');
      if (!db.prepare('INSERT OR IGNORE INTO staff_accounts(username,password,role,group_id) VALUES (?,?,?,?)').run(username,hashPassword(password),body.role,group).changes) fail(409,'Nama pengguna sudah dipakai.');
      audit('Akun staf ditambahkan',username);
      break;
    }
    case '/api/account/status': {
      const username=clean(body.username,60).toLowerCase();
      if (typeof body.enabled!=='boolean') fail(400,'Status akun tidak valid.');
      if (!db.prepare('UPDATE staff_accounts SET enabled=? WHERE username=?').run(Number(body.enabled),username).changes) fail(404,'Akun staf tidak ditemukan.');
      sessions.revoke(username);
      audit('Status akun staf diperbarui',username);
      break;
    }
    case '/api/connect':
      if (!local) fail(403,'Penautan WhatsApp hanya tersedia dari laptop server.');
      if (body.acknowledge!==true) fail(400,'Konfirmasi informasi koneksi.');
      if (providerKind==='disabled') fail(409,'WhatsApp nyata belum disetujui oleh Owner.');
      await provider.connect();
      audit(pairingOnly?'Koneksi WhatsApp diminta (Pairing Only)':'Koneksi WhatsApp diminta');
      break;
    case '/api/sync': {
      if (!provider.connected) fail(409,'Hubungkan provider terlebih dahulu.');
      const groups=await provider.listGroups();
      if (restoring || access(req)?.role!=='owner') fail(409,'Sinkronisasi dibatalkan. Coba lagi.');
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
      if (body.attachment && typeof body.attachment==='object') saveAttachment(db,reminderId,body.attachment);
      else if (body.removeAttachment===true) db.prepare('DELETE FROM reminder_attachments WHERE reminder_id=?').run(reminderId);
      audit('Pengingat disimpan nonaktif', title);
      db.exec('COMMIT');
      } catch (error) {db.exec('ROLLBACK');throw error;}
      break;
    }
    case '/api/reminder/status': {
      changeReminderStatus(body,actor);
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
    case '/api/homestay/status': {
      const group=clean(body.group,128);
      if (typeof body.paused!=='boolean') fail(400,'Pilih status modul yang valid.');
      if (!db.prepare('UPDATE homestay_groups SET paused=? WHERE group_id=?').run(Number(body.paused),group).changes) fail(404,'Modul tidak ditemukan.');
      if (body.paused) db.prepare("UPDATE homestay_queue SET status='cancelled' WHERE group_id=? AND status='waiting'").run(group);
      audit(body.paused?'Homestay dijeda':'Homestay dilanjutkan',group);
      break;
    }
    case '/api/backup/inspect': {
      const result=backups.inspect(body.created);
      if (!result) fail(404,'Backup tidak tercatat.');
      return result;
    }
    case '/api/backup/restore': {
      if (!local) fail(403,'Pemulihan hanya tersedia dari laptop server.');
      if (body.confirm!=='PULIHKAN') fail(400,'Ketik PULIHKAN untuk mengonfirmasi.');
      if (Date.now()<retryAt) fail(429,'Tunggu satu menit sebelum mencoba lagi.');
      if (!verifyPassword(clean(body.password,128),owner.password)) {
        if (++failures>=5) {failures=0;retryAt=Date.now()+60_000;}
        fail(401,'Kata sandi Owner tidak sesuai.');
      }
      failures=0;
      restoring=true;
      try {
        await running;
        return await restoreOperations(db,backups,body.created);
      } catch {
        return fail(409,'Backup tidak dapat dipulihkan. Data aktif tetap tersedia.');
      } finally {restoring=false;}
    }
    case '/api/backup':
      await backups.run();
      audit('Backup dibuat');
      break;
    case '/api/system/maintenance': {
      if (!local) fail(403,'Mode pemeliharaan hanya tersedia di laptop server.');
      if (body.confirm!=='HENTIKAN') fail(400,'Ketik HENTIKAN untuk mengonfirmasi.');
      if (Date.now()<retryAt) fail(429,'Tunggu satu menit sebelum mencoba lagi.');
      if (!verifyPassword(clean(body.password,128),owner.password)) {
        if (++failures>=5) {failures=0;retryAt=Date.now()+60_000;}
        fail(401,'Kata sandi Owner tidak sesuai.');
      }
      restoring=true;
      try {
        await running;
        const backup=await backups.run();
        audit('Worker dihentikan untuk pemeliharaan',String(backup));
        setImmediate(()=>shutdown(75));
        return {backup};
      } catch (error) {
        restoring=false;
        throw error;
      }
    }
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
    const photo=/^\/api\/homestay\/photos\/(\d+)$/.exec(path);
    if (req.method==='GET' && photo) {
      const actor=access(req);
      if (!actor) fail(401,'Masuk terlebih dahulu.');
      const image=db.prepare('SELECT group_id,mime,content FROM homestay_photos WHERE id=?').get(Number(photo[1]));
      if (!image || !permits(actor,image.group_id,'homestay.read')) fail(404,'Foto tidak ditemukan.');
      res.setHeader('Content-Type',image.mime);
      res.end(Buffer.from(image.content));
      return;
    }
    if (req.method==='GET' && path==='/api/export') {
      const actor=access(req);
      if (!actor) fail(401,'Masuk terlebih dahulu.');
      if (actor.role!=='owner') fail(403,'Fitur khusus Owner.');
      const format=url.searchParams.get('format')==='csv'?'csv':'json';
      res.setHeader('Content-Type',format==='csv'?'text/csv; charset=utf-8':'application/json; charset=utf-8');
      res.setHeader('Content-Disposition','attachment; filename="homestay.'+format+'"');
      res.end(exportTasks(db,format));
      return;
    }
    if (path==='/favicon.ico') {res.statusCode=204;res.end();return;}
    if (path.startsWith('/api/')) {
      const hasProxyHeaders=Boolean(
        req.headers['x-charisna-proxy'] ||
        req.headers['x-forwarded-for'] ||
        req.headers['x-forwarded-host'] ||
        req.headers['x-forwarded-proto'] ||
        req.headers['forwarded'] ||
        req.headers['tailscale-user-login']
      );
      const effectiveLocal=local && !hasProxyHeaders;
      res.setHeader('Content-Type','application/json; charset=utf-8');
      res.end(JSON.stringify(await api(req,res,path,effectiveLocal)));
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
  const workerStartedAt=Date.now();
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
    if (restoring) {heartbeat=Date.now();return;}
    if (running) return;
    const sample=process.cpuUsage();
    const sampledAt=process.hrtime.bigint();
    const elapsedUs=Number(sampledAt-cpuTime)/1000;
    cpu=100*(sample.user+sample.system-cpuUsage.user-cpuUsage.system)/elapsedUs;
    cpuUsage=sample;
    cpuTime=sampledAt;
    try {const disk=statfsSync(data);storage={free:disk.bavail*disk.bsize,total:disk.blocks*disk.bsize};}
    catch {storage=null;}
    running=(async()=>{
      if (providerKind!=='disabled' && !pairingOnly && sendAllowed) {
        fillQueue(db,Date.now(),{
          pairingOnly,
          sendAllowed,
          notBefore:providerKind==='whatsapp'?workerStartedAt:undefined
        });
        homestayDue(db,Date.now(),{pairingOnly,sendAllowed});
        await deliver(db,provider);
        await deliverHomestay(db,provider);
      }
      if (Date.now()-(backups.latest() || 0)>=86400000) {
        await backups.run();
        const removed=pruneTaskPhotos(db,Number(process.env.CHARISNA_PHOTO_RETENTION_DAYS));
        if (removed) audit('Retensi foto diterapkan',String(removed));
      }
      heartbeat=Date.now();
    })().catch(error=>console.error('Worker gagal:',error.code || error.name)).finally(()=>{running=undefined;});
  },2000);
  if ((providerKind==='whatsapp' || providerKind==='pairing') && existsSync(join(data,'whatsapp','creds.json'))) void provider.connect();
  console.log('Charisna Smart Bot: http://127.0.0.1:'+port);
});
function shutdown(code=0) {
  if (stopping) return;
  stopping=true;
  clearInterval(interval);
  process.exitCode=code;
  networkServer?.close();
  server.close(async()=>{
    await running;
    provider.stop();
    db?.close();
  });
}
process.once('SIGTERM',()=>shutdown());
process.once('SIGINT',()=>shutdown());
