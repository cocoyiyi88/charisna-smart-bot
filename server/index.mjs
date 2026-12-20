import { createServer } from 'node:http';
import { setImmediate } from 'node:timers';
import { networkDashboard } from './network.mjs';
import { exportTasks } from './exports.mjs';
import { mkdirSync, existsSync, createReadStream, statfsSync, readFileSync } from 'node:fs';
import { invalidTokens } from './templates.mjs';
import { saveAttachment } from './attachments.mjs';
import { backupManager } from './operations.mjs';
import { restoreOperations } from './restore.mjs';
import { addTaskPhoto, pruneTaskPhotos } from './task-photos.mjs';
import { homestayDue, deliverHomestay, planHomestay, routeCommand, listHomestayReminders, updateHomestayReminder,
  listHomestayDailyPlans, saveHomestayDailyPlan } from './homestay.mjs';
import { createMockWhatsApp } from './mock.mjs';
import { availableParallelism, freemem, totalmem, uptime } from 'node:os';
import { join, resolve, extname } from 'node:path';
import QRCode from 'qrcode';
import { SCHEMA_VERSION } from './store.mjs';
import { prepareDatabase } from './data-recovery.mjs';
import settings from './runtime.cjs';
import { fillQueue, deliver } from './scheduler.mjs';
import { advanceWeeklyOccurrence, nextWeeklyOccurrence, weekdayNames, weeklyHomestayTag, archivedWeeklyHomestayTag } from './weekly-schedule.mjs';
import { createWhatsApp } from './whatsapp.mjs';
import { acceptWhatsAppPhoto } from './whatsapp-photos.mjs';
import { groupsFor, permits, saveAdminGrants, staffAccess } from './permissions.mjs';
import { hashPassword, verifyPassword, sessionManager } from './auth.mjs';
import { saveAutomation, duplicateAutomation, dryRunAutomation, evaluateAutomations, triggerCommandAutomations, assertAutomationActivatable, markAutomationDeliveredByMessageId } from './automations.mjs';
import { addNotification, listNotifications, markNotificationsRead, getQuietHours, setQuietHours } from './notifications.mjs';
import { computeAnalytics, readSanitizedLogs, readFileSizes, buildSanitizedDiagnostics, runGlobalSearch } from './analytics.mjs';

const pkgVersion = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const {mode,data,port,profile,provider:providerKind,pairingOnly,sendAllowed}=settings.runtime();
mkdirSync(data,{recursive:true});
const root = resolve(process.env.CHARISNA_WEB || 'dist');
const media = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml' };
let db, interval, backups, heartbeat=Date.now(), failures=0, retryAt=0, running, lastMetricAt=0;
const sessions = sessionManager(()=>db);
const activeAutomationRuns = new Set();
const isGlobalPause = () => Boolean(db?.prepare("SELECT value FROM app_settings WHERE key='global_pause'").get()?.value === '1');
const isSecureRequest = req => Boolean(req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https' || req.headers['x-charisna-proxy'] === 'tailscale-bridge');
const notifySafe = entry => { try { if (db) addNotification(db, entry); } catch {} };
let network, networkError;
try {network=networkDashboard();}
catch {
  networkError='HTTPS privat tidak aktif. Periksa alamat, sertifikat dan kunci di konfigurasi server.';
  console.error(networkError);
}
let networkServer;
const onWaStatus = (nextStatus, prevStatus, detail) => {
  if (!db || nextStatus === prevStatus) return;
  if (nextStatus === 'connected') {
    notifySafe({ category: 'whatsapp_reconnected', severity: 'info', title: 'WhatsApp terhubung', body: detail || 'Sesi WhatsApp aktif.', page: 'WhatsApp' });
  } else if (['reconnecting', 'disconnected', 'authentication', 'error'].includes(nextStatus) && prevStatus === 'connected') {
    notifySafe({ category: 'whatsapp_disconnected', severity: nextStatus === 'authentication' ? 'critical' : 'warning', title: 'Koneksi WhatsApp berubah', body: `${prevStatus} → ${nextStatus}. ${detail}`, page: 'WhatsApp' });
  }
};
const handleIncomingCommand = event => {
  if (restoring || pairingOnly || !sendAllowed || isGlobalPause()) return null;
  const answer = routeCommand(db, event, Date.now(), { pairingOnly, sendAllowed, isGlobalPause });
  triggerCommandAutomations(db, event, Date.now(), { pairingOnly, sendAllowed, isGlobalPause, activeRunIds: activeAutomationRuns }, notifySafe);
  return answer;
};
const provider = providerKind==='whatsapp'
  ? createWhatsApp(
      join(data,'whatsapp'),
      handleIncomingCommand,
      (event,download)=>(restoring || stopping || pairingOnly || !sendAllowed || isGlobalPause())?Promise.resolve(false):acceptWhatsAppPhoto(db,event,download,()=>!restoring && !stopping && !pairingOnly && sendAllowed && !isGlobalPause()),
      {deliveryMode:'live', onStatus:onWaStatus, isPaused:isGlobalPause, onReceipt:msgId=>{if (db) markAutomationDeliveredByMessageId(db,msgId);}}
    )
  : providerKind==='pairing'
    ? createWhatsApp(join(data,'whatsapp'),null,null,{deliveryMode:'pairing', onStatus:onWaStatus})
    : providerKind==='mock' || providerKind==='mock-pairing'
      ? createMockWhatsApp({pairingOnly, isPaused:isGlobalPause})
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
  const item=db.prepare(`SELECT r.*,g.active AS allowed,m.module_tag FROM reminders r
    JOIN groups g ON g.id=r.group_id LEFT JOIN reminder_meta m ON m.reminder_id=r.id WHERE r.id=?`).get(Number(body.id));
  if (!item || item.module_tag===archivedWeeklyHomestayTag || !permits(actor,item.group_id,'reminders.write')) fail(404,'Pengingat tidak ditemukan.');
  if (typeof body.active!=='boolean') fail(400,'Status pengingat tidak valid.');
  const now=Date.now();
  const next=body.active && item.module_tag===weeklyHomestayTag && !item.active
    ? advanceWeeklyOccurrence(item.next_at,now) : item.next_at;
  if (body.active && (!item.allowed || (next<=now && (item.module_tag!==weeklyHomestayTag || !item.active)))) fail(400,'Pastikan grup aktif dan jadwal masih mendatang.');
  db.prepare('UPDATE reminders SET active=?,next_at=? WHERE id=?').run(Number(body.active),next,item.id);
  if (!body.active) db.prepare("UPDATE queue SET status='cancelled' WHERE reminder_id=? AND status='waiting'").run(item.id);
  audit(body.active?'Pengingat diaktifkan':'Pengingat dinonaktifkan',item.title);
}
async function api(req,res,path,local,url) {
  const method = req.method;
  if (method==='GET' && path==='/api/health') {
    if (!local) fail(403,'Pemeriksaan health hanya tersedia dari laptop server.');
    return {pid:process.pid, heartbeat, profile, ready:!!db, provider:providerKind, pairingOnly, sendAllowed};
  }
  if (!db) fail(503,'Database tidak tersedia. Periksa log worker dan backup sebelum pemulihan.');
  const owner = db.prepare('SELECT * FROM users WHERE id=1').get();
  const sessionInfo = sessions.touchAndMaybeRenew(req, res, isSecureRequest(req));
  const actor=access(req);
  if (method==='GET' && path==='/api/session') {
    return {
      mode,
      setup:!owner,
      signedIn:!!actor,
      role:actor?.role,
      name:actor?.username ?? (actor?owner?.name:null),
      sessionId:sessionInfo?.id ?? null,
      persistent:sessionInfo?.persistent ?? false,
      durationDays:sessionInfo?.durationDays ?? null,
      expiresAt:sessionInfo?.expiresAt ?? null
    };
  }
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
      if (++failures>=5) {
        failures=0; retryAt=Date.now()+60_000;
        notifySafe({ category: 'security_event', severity: 'warning', title: 'Percobaan login gagal berulang', body: `Batas percobaan login tercapai untuk akun ${login}.`, page: 'Keamanan' });
      }
      fail(401,'Kata sandi tidak sesuai.');
    }
    failures=0;
    const created=sessions.create(res,isSecureRequest(req),login,{
      remember:body.remember===true,
      durationDays:body.durationDays,
      deviceLabel:body.deviceLabel,
      userAgent:req.headers['user-agent']
    });
    audit('Masuk',login);
    return { ok:true, sessionId:created.id, persistent:created.persistent, expiresAt:created.expiresAt };
  }
  if (!actor) fail(401,'Masuk terlebih dahulu.');
  if (method==='POST' && path==='/api/logout') {
    sessions.clear(res,req,isSecureRequest(req));
    audit('Keluar',actor.username || 'owner');
    return {ok:true};
  }
  if (method==='GET' && path==='/api/search') {
    return { results: runGlobalSearch(db, actor, url.searchParams.get('q') || '') };
  }
  if (method==='GET' && path==='/api/sessions') {
    const accountKey = actor.role==='owner' ? null : actor.username;
    return {
      currentId: sessionInfo?.id ?? null,
      sessions: sessions.list(accountKey).map(item => ({ ...item, current: item.id === sessionInfo?.id }))
    };
  }
  if (method==='POST' && path==='/api/sessions/revoke') {
    const body = await input(req);
    const secure = isSecureRequest(req);
    if (body.all === true) {
      const keepId = body.keepCurrent ? sessionInfo?.id : null;
      const count = (actor.role==='owner' && body.scope==='all_users')
        ? sessions.revokeAll(keepId)
        : sessions.revoke(actor.username || 'owner', keepId);
      if (!body.keepCurrent) sessions.clearCookieOnly(res, secure);
      audit('Sesi perangkat dicabut', String(count));
      return { ok: true, revoked: count };
    }
    const id = clean(body.id, 64);
    const accountScope = actor.role==='owner' ? null : actor.username;
    const count = sessions.revokeById(id, accountScope);
    if (!count) fail(404, 'Sesi perangkat tidak ditemukan.');
    if (id === sessionInfo?.id) sessions.clearCookieOnly(res, secure);
    audit('Sesi perangkat dicabut', id);
    return { ok: true, revoked: count };
  }
  if (method==='GET' && path==='/api/workspace' && actor.role!=='owner') {
    const groups=groupsFor(actor,'homestay.read');
    const allowed=JSON.stringify(groupsFor(actor,'reminders.read'));
    return {
      tasks:db.prepare('SELECT t.*,g.name FROM homestay_tasks t JOIN groups g ON g.id=t.group_id WHERE t.group_id IN (SELECT value FROM json_each(?)) ORDER BY day DESC,group_id LIMIT 100').all(JSON.stringify(groups))
        .map(task=>({...task,canUpload:permits(actor,task.group_id,'homestay.write')})),
      photos:taskPhotos(groups),
      reminders:db.prepare('SELECT r.id,r.title,r.group_id,r.active,r.next_at,g.name AS group_name FROM reminders r JOIN groups g ON g.id=r.group_id WHERE r.group_id IN (SELECT value FROM json_each(?)) AND NOT EXISTS(SELECT 1 FROM reminder_meta m WHERE m.reminder_id=r.id AND m.module_tag=?) ORDER BY r.next_at LIMIT 100').all(allowed,archivedWeeklyHomestayTag)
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
  if (method==='GET' && path==='/api/system/logs') {
    return { lines: readSanitizedLogs(data, 150) };
  }
  if (method==='GET' && path==='/api/dashboard') {
    const notifications = listNotifications(db, 120);
    return {
      diagnostics:{mode,provider:providerKind,data,database:join(data,'charisna.sqlite'),schema:SCHEMA_VERSION,pairingOnly,sendAllowed,providerSendCalls:provider.sendCalls ?? 0}, network:network ? await network.details() : null, networkError, mock:!!provider.mock, whatsapp:provider.status, lastConnected:provider.lastConnected,
      whatsappMeta:{ maskedNumber:provider.maskedNumber ?? null, reconnectCount:provider.reconnectCount ?? 0, connectionEvents:provider.connectionEvents ?? [] },
      globalPause:isGlobalPause(),
      quietHours:getQuietHours(db),
      qr:provider.qr ? await QRCode.toDataURL(provider.qr) : null,
      groups:db.prepare('SELECT * FROM groups ORDER BY name').all(),
      backupCatalog:backups.list(),
      accounts:db.prepare('SELECT username,role,group_id,enabled FROM staff_accounts ORDER BY username').all()
        .map(account=>({...account,grants:db.prepare('SELECT group_id,permission FROM administrator_grants WHERE username=? ORDER BY group_id,permission').all(account.username)})),
      photos:taskPhotos(),
      templates:db.prepare('SELECT t.*, coalesce(m.category,\'Pengumuman\') AS category, coalesce(m.favorite,0) AS favorite FROM message_templates t LEFT JOIN template_meta m ON m.template_id=t.id ORDER BY favorite DESC, t.title').all(),
      reminders:db.prepare('SELECT r.*,g.name AS group_name,a.name AS attachmentName,EXISTS(SELECT 1 FROM dynamic_reminders t WHERE t.reminder_id=r.id) AS dynamic,coalesce(m.skip_dates,\'[]\') AS skipDates,coalesce(m.module_tag,\'umum\') AS moduleTag FROM reminders r JOIN groups g ON g.id=r.group_id LEFT JOIN reminder_attachments a ON a.reminder_id=r.id LEFT JOIN reminder_meta m ON m.reminder_id=r.id WHERE (m.module_tag IS NULL OR m.module_tag<>?) ORDER BY r.next_at').all(archivedWeeklyHomestayTag)
        .map(reminder=>({...reminder,mentions:reminder.moduleTag===weeklyHomestayTag
          ?db.prepare(`SELECT m.sender FROM reminder_mentions m JOIN homestay_members h ON h.sender=m.sender
              WHERE m.reminder_id=? AND h.group_id=? ORDER BY m.sender`).all(reminder.id,reminder.group_id).map(row=>row.sender):[]})),
      queue:db.prepare('SELECT q.*,r.title,r.message,g.id AS group_id,g.name AS group_name,m.module_tag=? AS archived FROM queue q JOIN reminders r ON r.id=q.reminder_id JOIN groups g ON g.id=r.group_id LEFT JOIN reminder_meta m ON m.reminder_id=r.id ORDER BY q.due_at DESC LIMIT 200').all(archivedWeeklyHomestayTag),
      homestayQueue:db.prepare('SELECT q.*,g.name AS group_name FROM homestay_queue q JOIN groups g ON g.id=q.group_id ORDER BY q.id DESC LIMIT 100').all(),
      homestay:db.prepare('SELECT h.*,g.name FROM homestay_groups h JOIN groups g ON g.id=h.group_id ORDER BY g.name').all()
        .map(module=>{
          const dailyPlans=listHomestayDailyPlans(db,module.group_id);
          return {...module,dailyPlans,defaultReminders:listHomestayReminders(db,module,dailyPlans),
            members:db.prepare('SELECT sender,owner FROM homestay_members WHERE group_id=? ORDER BY owner DESC,sender').all(module.group_id)};
        }),
      tasks:db.prepare('SELECT t.*,g.name FROM homestay_tasks t JOIN groups g ON g.id=t.group_id ORDER BY day DESC,group_id LIMIT 100').all(),
      holidays:db.prepare('SELECT * FROM homestay_holidays ORDER BY day').all(),
      automations:db.prepare('SELECT * FROM automations ORDER BY id DESC').all(),
      automationRuns:db.prepare('SELECT r.*,a.name AS automation_name FROM automation_runs r JOIN automations a ON a.id=r.automation_id ORDER BY r.id DESC LIMIT 100').all(),
      notifications,
      unreadNotifications:notifications.filter(n=>!n.read_at).length,
      sessions:sessions.list().map(item=>({...item,current:item.id===sessionInfo?.id})),
      metricsHistory:db.prepare('SELECT * FROM metrics_history ORDER BY sampled_at ASC LIMIT 240').all(),
      analytics:computeAnalytics(db),
      dbSizes:readFileSizes(data),
      audit:db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 100').all(),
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
      let templateId = body.id == null ? null : Number(body.id);
      if (templateId == null) templateId = Number(db.prepare('INSERT INTO message_templates(title,message) VALUES (?,?)').run(title,message).lastInsertRowid);
      else if (!db.prepare('UPDATE message_templates SET title=?,message=? WHERE id=?').run(title,message,templateId).changes) fail(404,'Template tidak ditemukan.');
      const category = typeof body.category === 'string' && body.category.trim() ? body.category.trim().slice(0, 60) : 'Pengumuman';
      const favorite = Number(Boolean(body.favorite));
      db.prepare('INSERT INTO template_meta(template_id,category,favorite) VALUES (?,?,?) ON CONFLICT(template_id) DO UPDATE SET category=excluded.category, favorite=excluded.favorite')
        .run(templateId, category, favorite);
      audit('Template disimpan');
      break;
    }
    case '/api/template/delete':
      db.prepare('DELETE FROM message_templates WHERE id=?').run(Number(body.id));
      audit('Template dihapus');
      break;
    case '/api/reminder': {
      const group=clean(body.group,128);
      const moduleTag = typeof body.moduleTag === 'string' && body.moduleTag.trim() ? body.moduleTag.trim().slice(0, 40) : 'umum';
      if (moduleTag===archivedWeeklyHomestayTag) fail(400,'Gunakan editor jadwal yang sesuai.');
      const weekly=moduleTag===weeklyHomestayTag;
      if (body.id != null) {
        const meta=db.prepare('SELECT module_tag FROM reminder_meta WHERE reminder_id=?').get(Number(body.id));
        if (meta?.module_tag===archivedWeeklyHomestayTag) fail(404,'Pengingat tidak ditemukan.');
        if ((meta?.module_tag===weeklyHomestayTag)!==weekly) fail(400,'Gunakan editor jadwal yang sesuai.');
      }
      const message=clean(body.message,4000);
      if (!db.prepare('SELECT active FROM groups WHERE id=?').get(group)?.active) fail(400,'Pilih grup aktif.');
      const now=Date.now();
      const next=weekly ? nextWeeklyOccurrence(body.weeklyDay,body.weeklyTime,now) : Number(body.next);
      const days=weekly ? 7 : Number(body.days);
      if (!Number.isSafeInteger(next) || next<=now || ![0,1,7,30].includes(days)) fail(400,'Pilih hari dan jam WIB atau waktu mendatang yang valid.');
      if (weekly && (body.dynamic===true || body.attachment || body.skipDates?.length)) fail(400,'Jadwal mingguan Homestay menerima pesan teks.');
      const requestedMentions=body.mentions===undefined?[]:body.mentions;
      if (!Array.isArray(requestedMentions) || requestedMentions.length>20 ||
          requestedMentions.some(sender=>typeof sender!=='string' || !/^\d+@(?:s\.whatsapp\.net|lid)$/.test(sender))) {
        fail(400,'Pilih maksimal 20 peserta WhatsApp yang valid.');
      }
      const mentions=[...new Set(requestedMentions)];
      const registered=db.prepare('SELECT 1 FROM homestay_members WHERE group_id=? AND sender=?');
      if (mentions.some(sender=>!weekly || !registered.get(group,sender))) fail(400,'Pilih peserta Homestay yang terdaftar pada grup tujuan.');
      const title=weekly ? `Homestay ${weekdayNames[body.weeklyDay]} ${body.weeklyTime} WIB` : clean(body.title,120);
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
      const skipList = Array.isArray(body.skipDates) ? body.skipDates.filter(d => /^\d{4}-\d{2}-\d{2}$/.test(String(d))).slice(0, 60) : [];
      db.prepare('INSERT INTO reminder_meta(reminder_id,skip_dates,module_tag) VALUES (?,?,?) ON CONFLICT(reminder_id) DO UPDATE SET skip_dates=excluded.skip_dates, module_tag=excluded.module_tag')
        .run(reminderId, JSON.stringify(skipList), moduleTag);
      if (weekly) {
        db.prepare('DELETE FROM reminder_mentions WHERE reminder_id=?').run(reminderId);
        const insertMention=db.prepare('INSERT INTO reminder_mentions(reminder_id,sender) VALUES (?,?)');
        for (const sender of mentions) insertMention.run(reminderId,sender);
      }
      if (body.attachment && typeof body.attachment==='object') saveAttachment(db,reminderId,body.attachment);
      else if (body.removeAttachment===true) db.prepare('DELETE FROM reminder_attachments WHERE reminder_id=?').run(reminderId);
      audit('Pengingat disimpan nonaktif', title);
      db.exec('COMMIT');
      } catch (error) {db.exec('ROLLBACK');throw error;}
      break;
    }
    case '/api/reminder/duplicate': {
      const source=db.prepare(`SELECT r.* FROM reminders r WHERE r.id=? AND NOT EXISTS
        (SELECT 1 FROM reminder_meta m WHERE m.reminder_id=r.id AND m.module_tag=?)`).get(Number(body.id),archivedWeeklyHomestayTag);
      if (!source) fail(404,'Pengingat tidak ditemukan.');
      db.exec('BEGIN IMMEDIATE');
      try {
        const meta=db.prepare('SELECT skip_dates,module_tag FROM reminder_meta WHERE reminder_id=?').get(source.id);
        const now=Date.now();
        const nextAt=meta?.module_tag===weeklyHomestayTag
          ? advanceWeeklyOccurrence(source.next_at,now) : Math.max(source.next_at,now+3600000);
        const copyTitle=(source.title+' (Salinan)').slice(0,120);
        const newId=Number(db.prepare('INSERT INTO reminders(title,group_id,message,next_at,repeat_days,active) VALUES (?,?,?,?,?,0)')
          .run(copyTitle,source.group_id,source.message,nextAt,source.repeat_days).lastInsertRowid);
        if (db.prepare('SELECT 1 FROM dynamic_reminders WHERE reminder_id=?').get(source.id)) {
          db.prepare('INSERT OR IGNORE INTO dynamic_reminders VALUES (?)').run(newId);
        }
        if (meta) db.prepare('INSERT OR IGNORE INTO reminder_meta VALUES (?,?,?)').run(newId,meta.skip_dates,meta.module_tag);
        if (meta?.module_tag===weeklyHomestayTag) {
          db.prepare('INSERT INTO reminder_mentions SELECT ?,sender FROM reminder_mentions WHERE reminder_id=?').run(newId,source.id);
        }
        const att=db.prepare('SELECT mime,name,content FROM reminder_attachments WHERE reminder_id=?').get(source.id);
        if (att) db.prepare('INSERT INTO reminder_attachments VALUES (?,?,?,?)').run(newId,att.mime,att.name,att.content);
        audit('Pengingat diduplikasi',copyTitle);
        db.exec('COMMIT');
        return {ok:true, id:newId};
      } catch (error) {db.exec('ROLLBACK'); throw error;}
    }
    case '/api/reminder/status': {
      changeReminderStatus(body,actor);
      break;
    }
    case '/api/homestay/weekly/delete': {
      const id=Number(body.id);
      db.exec('BEGIN IMMEDIATE');
      try {
        if (!db.prepare('UPDATE reminder_meta SET module_tag=? WHERE reminder_id=? AND module_tag=?')
          .run(archivedWeeklyHomestayTag,id,weeklyHomestayTag).changes) fail(404,'Jadwal mingguan tidak ditemukan.');
        db.prepare('UPDATE reminders SET active=0 WHERE id=?').run(id);
        db.prepare("UPDATE queue SET status='cancelled' WHERE reminder_id=? AND status='waiting'").run(id);
        audit('Jadwal mingguan Homestay dihapus',String(id));
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      break;
    }
    case '/api/queue/retry': {
      if (isGlobalPause()) fail(409,'Jeda global pengiriman sedang aktif.');
      const q=db.prepare('SELECT q.*,r.group_id,g.active AS group_active FROM queue q JOIN reminders r ON r.id=q.reminder_id JOIN groups g ON g.id=r.group_id WHERE q.id=? AND NOT EXISTS(SELECT 1 FROM reminder_meta m WHERE m.reminder_id=r.id AND m.module_tag=?)').get(Number(body.id),archivedWeeklyHomestayTag);
      if (!q) fail(404,'Item antrean tidak ditemukan.');
      if (!q.group_active) fail(400,'Aktifkan grup tujuan sebelum mengirim ulang.');
      if (q.status==='sent' || q.status==='waiting' || q.status==='sending') fail(409,'Status pesan ini tidak dapat dikirim ulang.');
      if (q.status==='uncertain' && body.confirmUncertain!==true) {
        fail(409,'Pesan berstatus ragu-ragu memerlukan konfirmasi manual untuk mencegah pengiriman ganda.');
      }
      db.prepare("UPDATE queue SET status='waiting' WHERE id=? AND status=?").run(q.id, q.status);
      audit('Antrean dikirim ulang manual', String(q.id));
      break;
    }
    case '/api/global-pause': {
      if (typeof body.paused!=='boolean') fail(400,'Status jeda global tidak valid.');
      db.prepare("INSERT INTO app_settings(key,value) VALUES ('global_pause',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
        .run(body.paused?'1':'0');
      audit(body.paused?'Jeda global diaktifkan':'Jeda global dinonaktifkan');
      notifySafe({ category:'security_event', severity:'warning', title:body.paused?'Jeda global pengiriman aktif':'Jeda global pengiriman dimatikan', body:'Perubahan status jeda darurat oleh Owner.', page:'WhatsApp' });
      break;
    }
    case '/api/whatsapp/reconnect': {
      if (!local) fail(403,'Sambung ulang WhatsApp hanya tersedia dari laptop server.');
      if (providerKind==='disabled') fail(409,'Provider WhatsApp belum diaktifkan.');
      if (typeof provider.reconnect!=='function') fail(409,'Provider tidak mendukung sambung ulang manual.');
      await provider.reconnect();
      audit('Sambung ulang WhatsApp diminta');
      break;
    }
    case '/api/automation': {
      const id = saveAutomation(db, body);
      audit('Automation disimpan', String(id));
      return { ok: true, id };
    }
    case '/api/automation/status': {
      if (typeof body.enabled!=='boolean') fail(400,'Status automation tidak valid.');
      const row = db.prepare('SELECT * FROM automations WHERE id=?').get(Number(body.id));
      if (!row) fail(404, 'Automation tidak ditemukan.');
      if (body.enabled) assertAutomationActivatable(db, row);
      db.prepare('UPDATE automations SET enabled=?, updated_at=? WHERE id=?').run(Number(body.enabled), Date.now(), Number(body.id));
      audit(body.enabled?'Automation diaktifkan':'Automation dinonaktifkan', String(body.id));
      break;
    }
    case '/api/automation/duplicate': {
      const newId = duplicateAutomation(db, body.id);
      audit('Automation diduplikasi', String(newId));
      return { ok: true, id: newId };
    }
    case '/api/automation/delete': {
      db.prepare('DELETE FROM automations WHERE id=?').run(Number(body.id));
      audit('Automation dihapus', String(body.id));
      break;
    }
    case '/api/automation/dry-run': {
      const result = dryRunAutomation(db, body.id != null ? Number(body.id) : body);
      return result;
    }
    case '/api/notifications/read': {
      const updated = markNotificationsRead(db, body.all === true ? 'all' : body.id);
      return { ok: true, updated };
    }
    case '/api/settings/quiet-hours': {
      const quietHours = setQuietHours(db, body);
      audit('Jam hening notifikasi diperbarui');
      return { ok: true, quietHours };
    }
    case '/api/account/password': {
      if (!local) fail(403,'Perubahan kata sandi Owner hanya tersedia dari laptop server.');
      const currentPassword = clean(body.currentPassword, 128);
      const newPassword = clean(body.newPassword, 128);
      if (newPassword.length < 12) fail(400,'Gunakan minimal 12 karakter.');
      if (Date.now()<retryAt) fail(429,'Tunggu satu menit sebelum mencoba lagi.');
      if (!verifyPassword(currentPassword, owner.password)) {
        if (++failures>=5) {failures=0;retryAt=Date.now()+60_000;}
        fail(401,'Kata sandi saat ini tidak sesuai.');
      }
      failures = 0;
      db.prepare('UPDATE users SET password=? WHERE id=1').run(hashPassword(newPassword));
      const revoked = body.revokeOthers !== false ? sessions.revoke('owner', sessionInfo?.id) : 0;
      audit('Kata sandi Owner diubah', String(revoked));
      notifySafe({ category:'security_event', severity:'warning', title:'Kata sandi Owner diperbarui', body:`${revoked} sesi perangkat lain dicabut.`, page:'Keamanan' });
      return { ok: true, revoked };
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
    case '/api/homestay/daily-plan': {
      const group=clean(body.group,128);
      const plan=saveHomestayDailyPlan(db,group,body);
      audit('Checklist harian Homestay diperbarui',group);
      return {plan};
    }
    case '/api/homestay/default-reminder': {
      const group=clean(body.group,128);
      const remove=body.remove===true;
      const time=body.time;
      if (!remove && (typeof time!=='string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) fail(400,'Masukkan jam WIB yang valid.');
      const minute=remove ? -1 : Number(time.slice(0,2))*60+Number(time.slice(3));
      const message=remove || body.message===undefined || (typeof body.message==='string' && !body.message.trim())
        ? '' : clean(body.message,3500);
      if (!updateHomestayReminder(db,group,body.kind,{minute,message})) fail(404,'Pengingat bawaan tidak ditemukan.');
      audit(remove?'Pengingat bawaan Homestay dihapus':'Pengingat bawaan Homestay diperbarui',group);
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
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; style-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'");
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
    if (req.method==='GET' && path==='/api/diagnostics/export') {
      const actor=access(req);
      if (!actor) fail(401,'Masuk terlebih dahulu.');
      if (actor.role!=='owner') fail(403,'Fitur khusus Owner.');
      res.setHeader('Content-Type','application/json; charset=utf-8');
      res.setHeader('Content-Disposition','attachment; filename="charisna-diagnostics.json"');
      res.end(JSON.stringify(buildSanitizedDiagnostics(db,{
        version:pkgVersion, mode, provider:providerKind, pairingOnly, sendAllowed,
        globalPause:isGlobalPause(), schema:SCHEMA_VERSION, whatsappStatus:provider.status,
        reconnectCount:provider.reconnectCount ?? 0, dataDir:data
      }),null,2));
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
      res.end(JSON.stringify(await api(req,res,path,effectiveLocal,url)));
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
      const now=Date.now();
      if (providerKind!=='disabled' && !pairingOnly && sendAllowed && !isGlobalPause()) {
        fillQueue(db,now,{
          pairingOnly,
          sendAllowed,
          isGlobalPause,
          notBefore:providerKind==='whatsapp'?workerStartedAt:undefined
        });
        if (!isGlobalPause()) homestayDue(db,now,{pairingOnly,sendAllowed,isGlobalPause});
        if (!isGlobalPause()) evaluateAutomations(db,now,{pairingOnly,sendAllowed,isGlobalPause,activeRunIds:activeAutomationRuns},notifySafe);
        if (!isGlobalPause()) await deliver(db,provider,{isGlobalPause});
        if (!isGlobalPause()) await deliverHomestay(db,provider,{isGlobalPause});
      }
      if (now-lastMetricAt>=60_000) {
        lastMetricAt=now;
        db.prepare('INSERT OR REPLACE INTO metrics_history(sampled_at,cpu,worker_rss,ram_used,disk_free,whatsapp_status) VALUES (?,?,?,?,?,?)')
          .run(now,cpu,process.memoryUsage.rss(),totalmem()-freemem(),storage?.free ?? null,provider.status);
        db.prepare('DELETE FROM metrics_history WHERE sampled_at<?').run(now-86_400_000);
      }
      if (now-(backups.latest() || 0)>=86400000) {
        await backups.run();
        notifySafe({ category:'backup_completed', severity:'info', title:'Backup otomatis selesai', body:'Snapshot SQLite harian berhasil dibuat.', page:'Backup' });
        const removed=pruneTaskPhotos(db,Number(process.env.CHARISNA_PHOTO_RETENTION_DAYS));
        if (removed) audit('Retensi foto diterapkan',String(removed));
      }
      heartbeat=Date.now();
    })().catch(error=>{
      console.error('Worker gagal:',error.code || error.name);
      notifySafe({ category:'application_error', severity:'critical', title:'Gangguan siklus worker', body:String(error.code || error.name || 'Error'), page:'Monitor' });
    }).finally(()=>{running=undefined;});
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
