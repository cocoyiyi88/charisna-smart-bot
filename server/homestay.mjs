import { isGlobalPaused } from './scheduler.mjs';
import { weekdayNames } from './weekly-schedule.mjs';
import { formatHomestayChecklist, homestayWeekdays, homestayTaskLimit, homestayTaskLength, homestayTitleLength, noHomestayTasks } from './homestay-checklist.mjs';
const offset=7*3600000;
const plans={
  1:['Kos Depan','Sapu dan pel kos depan.','Bersihkan kamar kosong.','Lap meja sampai bagian bawah meja.','Lap kursi.','Bersihkan kulkas.'],
  2:['Kos Belakang','Sapu dan pel kos belakang.','Bersihkan kamar kosong.','Lap meja sampai bagian bawah meja.','Lap kursi.','Bersihkan kamar mandi kos belakang.'],
  4:['Kos Depan','Sapu dan pel kos depan.','Bersihkan kamar kosong.','Bersihkan balkon.','Lap pintu kamar dan jendela.','Bersihkan kamar mandi kos depan.'],
  5:['Kos Belakang','Sapu dan pel kos belakang.','Bersihkan kamar kosong.','Bersihkan balkon.','Lap pintu kamar dan jendela.','Lap ornamen tangga.']
};
export const commands=['menu','help','jadwal','minggu','tugas','status','mulai','selesai','kendala','laporan','ping','botstatus','pause','resume','rekap'];
const admin=new Set(['botstatus','pause','resume','rekap']);
const reminderKinds=[
  {kind:'start', column:'start_minute', title:'Mulai kebersihan', days:'Senin, Selasa, Kamis, Jumat', defaultMessage:'Jadwal kebersihan:'},
  {kind:'follow', column:'follow_minute', title:'Pengingat lanjutan', days:'Senin, Selasa, Kamis, Jumat', defaultMessage:'Pengingat kebersihan:'},
  {kind:'check', column:'check_minute', title:'Cek penyelesaian', days:'Senin, Selasa, Kamis, Jumat', defaultMessage:'Pengingat kebersihan:'},
  {kind:'weekly', column:'report_minute', title:'Rekap mingguan otomatis', days:'Jumat', defaultMessage:''}
];
export function listHomestayReminders(db, group, dailyPlans = listHomestayDailyPlans(db,group.group_id)) {
  const messages=new Map(db.prepare('SELECT kind,message FROM homestay_reminder_text WHERE group_id=?').all(group.group_id)
    .map(row=>[row.kind,row.message]));
  const checklistDays=dailyPlans.filter(plan=>plan.items.length).map(plan=>weekdayNames[plan.weekday]).join(', ');
  return reminderKinds.flatMap(({kind,column,title,days,defaultMessage})=>group[column]<0 ? [] : [{
    kind,title,days:kind==='weekly' ? days : checklistDays,minute:group[column],message:messages.get(kind) ?? defaultMessage,defaultMessage
  }]);
}
export function updateHomestayReminder(db, groupId, kind, changes) {
  const rule=reminderKinds.find(item=>item.kind===kind);
  const group=db.prepare('SELECT * FROM homestay_groups WHERE group_id=?').get(groupId);
  if (!rule || !group || group[rule.column]<0) return false;
  const { minute, message }=changes;
  const previousMessage=db.prepare('SELECT message FROM homestay_reminder_text WHERE group_id=? AND kind=?')
    .get(groupId,kind)?.message ?? rule.defaultMessage;
  if (minute!==-1 && reminderKinds.some(item=>item.kind!==kind && group[item.column]===minute && group[rule.column]!==minute)) {
    throw Object.assign(new Error('Jam tersebut sudah dipakai pengingat bawaan lain pada grup ini.'),{status:409});
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE homestay_groups SET '+rule.column+'=? WHERE group_id=?').run(minute,groupId);
    if (minute<0 || !message || message===rule.defaultMessage) {
      db.prepare('DELETE FROM homestay_reminder_text WHERE group_id=? AND kind=?').run(groupId,kind);
    } else {
      db.prepare('INSERT INTO homestay_reminder_text VALUES (?,?,?) ON CONFLICT(group_id,kind) DO UPDATE SET message=excluded.message')
        .run(groupId,kind,message);
    }
    if (minute!==group[rule.column] || (message || rule.defaultMessage)!==previousMessage) {
      db.prepare("UPDATE homestay_queue SET status='cancelled' WHERE group_id=? AND kind=? AND status='waiting'").run(groupId,kind);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return true;
}
const localDate=now=>new Date(now+offset);
const dateKey=now=>localDate(now).toISOString().slice(0,10);
function dailyPlan(weekday,row) {
  const [title='Checklist kebersihan',...items]=plans[weekday] ?? [];
  return row ? {weekday,title:row.title,items:JSON.parse(row.items),revision:row.revision} :
    {weekday,title,items,revision:0};
}
export function listHomestayDailyPlans(db,group) {
  const saved=new Map(db.prepare('SELECT weekday,title,items,revision FROM homestay_daily_plans WHERE group_id=?').all(group)
    .map(row=>[row.weekday,row]));
  return homestayWeekdays.map(weekday=>dailyPlan(weekday,saved.get(weekday)));
}
export function saveHomestayDailyPlan(db,group,body,now=Date.now()) {
  const {weekday,revision}=body;
  const title=typeof body.title==='string' ? body.title.trim() : '';
  const items=Array.isArray(body.items) ? body.items.map(item=>typeof item==='string' ? item.trim() : '') : null;
  if (!homestayWeekdays.includes(weekday) || !Number.isSafeInteger(revision) || revision<0 ||
      !title || title.length>homestayTitleLength || /[\r\n]/.test(title) || !items || items.length>homestayTaskLimit ||
      items.some(item=>!item || item.length>homestayTaskLength || /[\r\n]/.test(item))) {
    throw Object.assign(new Error('Periksa hari, judul, dan isi setiap tugas.'),{status:400});
  }
  if (!db.prepare('SELECT 1 FROM homestay_groups WHERE group_id=?').get(group)) {
    throw Object.assign(new Error('Grup Homestay tidak ditemukan.'),{status:404});
  }
  const plan={weekday,title,items,revision:revision+1};
  const contents=JSON.stringify(items);
  db.exec('BEGIN IMMEDIATE');
  try {
    const current=db.prepare('SELECT title,items,revision FROM homestay_daily_plans WHERE group_id=? AND weekday=?').get(group,weekday);
    if ((current?.revision ?? 0)!==revision) {
      throw Object.assign(new Error('Checklist sudah diubah di sesi lain. Muat ulang daftar sebelum menyimpan.'),{status:409});
    }
    db.prepare(`INSERT INTO homestay_daily_plans(group_id,weekday,title,items,revision) VALUES (?,?,?,?,?)
      ON CONFLICT(group_id,weekday) DO UPDATE SET title=excluded.title,items=excluded.items,revision=excluded.revision`)
      .run(group,weekday,title,contents,plan.revision);
    const date=dateKey(now);
    if (weekday===localDate(now).getUTCDay() && !db.prepare('SELECT 1 FROM homestay_holidays WHERE group_id=? AND day=?').get(group,date)) {
      const task=db.prepare('SELECT status FROM homestay_tasks WHERE group_id=? AND day=?').get(group,date);
      if (task?.status!=='selesai') {
        if (task || items.length) {
          db.prepare(`INSERT INTO homestay_tasks(group_id,day,title,checklist) VALUES (?,?,?,?)
            ON CONFLICT(group_id,day) DO UPDATE SET title=excluded.title,checklist=excluded.checklist`)
            .run(group,date,title,contents);
        }
        if (!items.length) {
          db.prepare("UPDATE homestay_queue SET status='cancelled' WHERE group_id=? AND day=? AND kind<>'weekly' AND status='waiting'").run(group,date);
        } else {
          const opening=new Map(db.prepare('SELECT kind,message FROM homestay_reminder_text WHERE group_id=?').all(group)
            .map(row=>[row.kind,row.message]));
          const update=db.prepare("UPDATE homestay_queue SET message=? WHERE group_id=? AND day=? AND kind=? AND status='waiting'");
          for (const rule of reminderKinds.filter(item=>item.kind!=='weekly')) {
            update.run(formatHomestayChecklist(plan,opening.get(rule.kind) ?? rule.defaultMessage),group,date,rule.kind);
          }
        }
      }
    }
    db.exec('COMMIT');
  } catch (error) {db.exec('ROLLBACK'); throw error;}
  return plan;
}
function ensureTask(db,group,now) {
  const weekday=localDate(now).getUTCDay();
  const date=dateKey(now);
  if (db.prepare('SELECT 1 FROM homestay_holidays WHERE group_id=? AND day=?').get(group,date)) return null;
  const plan=dailyPlan(weekday,db.prepare('SELECT title,items,revision FROM homestay_daily_plans WHERE group_id=? AND weekday=?').get(group,weekday));
  if (!plan.items.length) return null;
  db.prepare("INSERT OR IGNORE INTO homestay_tasks(group_id,day,title,checklist) VALUES(?,?,?,?)")
    .run(group,date,plan.title,JSON.stringify(plan.items));
  return db.prepare('SELECT * FROM homestay_tasks WHERE group_id=? AND day=?').get(group,date);
}
export function planHomestay(db,group,owner,members=[]) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT OR IGNORE INTO homestay_groups(group_id) VALUES (?)').run(group);
    db.prepare('DELETE FROM homestay_members WHERE group_id=?').run(group);
    const insert=db.prepare('INSERT OR IGNORE INTO homestay_members VALUES(?,?,?)');
    insert.run(group,owner,1);
    for (const member of members) insert.run(group,member,0);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK'); throw error;
  }
}
function summary(db,group,now,month=false) {
  const day=localDate(now).getUTCDay();
  const start=month?dateKey(now).slice(0,7)+'-01':dateKey(now-((day+6)%7)*86400000);
  const totals=db.prepare('SELECT status,count(*) AS n FROM homestay_tasks WHERE group_id=? AND day BETWEEN ? AND ? AND json_array_length(checklist)>0 GROUP BY status').all(group,start,dateKey(now));
  return (month?'Rekap bulanan':'Rekap mingguan')+' '+start+' s.d. '+dateKey(now)+'\n'+
    (totals.map(item=>item.status+': '+item.n).join('\n') || 'Belum ada pekerjaan tercatat.');
}
export function homestayDue(db,now=Date.now(),options={}) {
  if (options?.pairingOnly || options?.sendAllowed===false || isGlobalPaused(db, options)) return [];
  const date=localDate(now);
  const minute=date.getUTCHours()*60+date.getUTCMinutes();
  const weekday=date.getUTCDay();
  const jobs=[];
  const groups=db.prepare('SELECT h.* FROM homestay_groups h JOIN groups g ON g.id=h.group_id WHERE g.active=1 AND h.paused=0').all();
  for (const group of groups) {
    const task=ensureTask(db,group.group_id,now);
    const due=task && [[group.start_minute,'start'],[group.follow_minute,'follow'],[group.check_minute,'check']]
      .find(([time])=>time===minute);
    const kind=weekday===5 && minute===group.report_minute?'weekly':due?.[1];
    if (!kind || (kind!=='weekly' && task.status==='selesai')) continue;
    const custom=db.prepare('SELECT message FROM homestay_reminder_text WHERE group_id=? AND kind=?').get(group.group_id,kind)?.message;
    const rule=reminderKinds.find(item=>item.kind===kind);
    const message=kind==='weekly'?(custom ? custom+'\n\n' : '')+summary(db,group.group_id,now):
      formatHomestayChecklist({title:task.title,items:JSON.parse(task.checklist)},custom ?? rule.defaultMessage);
    const result=db.prepare('INSERT OR IGNORE INTO homestay_queue(group_id,day,kind,message) VALUES (?,?,?,?)')
      .run(group.group_id,dateKey(now),kind,message);
    if (result.changes) jobs.push(result.lastInsertRowid);
  }
  return jobs;
}
export async function deliverHomestay(db,provider,options={}) {
  if (!provider?.connected || provider.pairingOnly || provider.canSend===false || isGlobalPaused(db, options)) return;
  const item=db.prepare(`SELECT q.*,t.title AS task_title,t.checklist AS task_checklist,c.message AS opening,d.weekday AS edited_weekday,
    g.active AND NOT h.paused AND NOT EXISTS(SELECT 1 FROM homestay_holidays x WHERE x.group_id=q.group_id AND x.day=q.day) AND
    (CASE q.kind WHEN 'start' THEN h.start_minute WHEN 'follow' THEN h.follow_minute
      WHEN 'check' THEN h.check_minute WHEN 'weekly' THEN h.report_minute ELSE -1 END)>=0 AND
    (q.kind='weekly' OR NOT EXISTS(SELECT 1 FROM homestay_tasks t WHERE t.group_id=q.group_id AND t.day=q.day
      AND (t.status='selesai' OR json_array_length(t.checklist)=0))) AS allowed
    FROM homestay_queue q JOIN groups g ON g.id=q.group_id JOIN homestay_groups h ON h.group_id=q.group_id
    LEFT JOIN homestay_tasks t ON t.group_id=q.group_id AND t.day=q.day
    LEFT JOIN homestay_reminder_text c ON c.group_id=q.group_id AND c.kind=q.kind
    LEFT JOIN homestay_daily_plans d ON d.group_id=q.group_id AND d.weekday=CAST(strftime('%w',q.day) AS INTEGER)
    WHERE q.status='waiting' ORDER BY q.id LIMIT 1`).get();
  if (!item) return;
  if (!item.allowed || item.day!==dateKey(Date.now())) {
    db.prepare("UPDATE homestay_queue SET status='cancelled' WHERE id=? AND status='waiting'").run(item.id);
    return;
  }
  if (isGlobalPaused(db, options)) return;
  const rule=reminderKinds.find(candidate=>candidate.kind===item.kind);
  const message=item.kind!=='weekly' && item.edited_weekday!=null && item.task_checklist
    ? formatHomestayChecklist({title:item.task_title,items:JSON.parse(item.task_checklist)},item.opening ?? rule.defaultMessage)
    : item.message;
  if (!db.prepare("UPDATE homestay_queue SET status='sending',message=? WHERE id=? AND status='waiting'").run(message,item.id).changes) return;
  let status='sent';
  try {
    if (isGlobalPaused(db, options)) {
      db.prepare("UPDATE homestay_queue SET status='waiting' WHERE id=? AND status='sending'").run(item.id);
      return;
    }
    await provider.send(item.group_id,message);
  }
  catch (error) {status=(error?.code==='PAIRING_ONLY_BLOCKED' || error?.code==='GLOBAL_PAUSE_ACTIVE')?'waiting':'uncertain';}
  db.prepare('UPDATE homestay_queue SET status=? WHERE id=?').run(status,item.id);
}
export function routeCommand(db,event,now=Date.now(),options={}) {
  if (options?.pairingOnly || options?.sendAllowed===false || isGlobalPaused(db, options)) return null;
  const {id,group,text='',fromMe}=event;
  const senders=[...(Array.isArray(event.senders)?event.senders:[]),event.sender]
    .filter((value,index,all)=>typeof value==='string' && value && all.indexOf(value)===index);
  const match=/^!(\w+)(?:\s+([\s\S]*))?$/.exec(text.trim());
  if (fromMe || !id || !match || !commands.includes(match[1]) || !senders.length) return null;
  const [,command,argument='']=match;
  const member=db.prepare(`SELECT m.sender,m.owner FROM homestay_members m JOIN groups g ON g.id=m.group_id
    WHERE m.group_id=? AND m.sender IN (SELECT value FROM json_each(?)) AND g.active=1
    ORDER BY m.owner DESC LIMIT 1`).get(group,JSON.stringify(senders));
  if (!member || (admin.has(command) && !member.owner)) return null;
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!db.prepare('INSERT OR IGNORE INTO homestay_commands VALUES (?,?,?)').run(group,id,now).changes) {
      db.exec('COMMIT'); return null;
    }
    const answer=answerCommand(db,group,member.sender,command,argument,now,member.owner);
    db.exec('COMMIT');
    return answer;
  } catch (error) {db.exec('ROLLBACK'); throw error;}
}
function answerCommand(db,group,sender,command,argument,now,owner) {
  switch (command) {
    case 'menu': case 'help':
      return commands.filter(item=>owner || !admin.has(item)).map(item=>'!'+item).join(' · ')+
        '\nGunakan !kendala [catatan]. !selesai mengonfirmasi checklist hari ini. !laporan bulanan menampilkan rekap bulanan.';
    case 'ping': return 'Bot aktif.';
    case 'botstatus': return db.prepare('SELECT paused FROM homestay_groups WHERE group_id=?').get(group).paused?'Pengingat dijeda.':'Pengingat aktif.';
    case 'pause': case 'resume':
      db.prepare('UPDATE homestay_groups SET paused=? WHERE group_id=?').run(Number(command==='pause'),group);
      if (command==='pause') db.prepare("UPDATE homestay_queue SET status='cancelled' WHERE group_id=? AND status='waiting'").run(group);
      return command==='pause'?'Pengingat grup dijeda.':'Pengingat grup dilanjutkan.';
    case 'minggu': return listHomestayDailyPlans(db,group).map(plan=>
      weekdayNames[plan.weekday]+' — '+(plan.items.length ? plan.title : 'Libur')).join('\n');
    case 'rekap': case 'laporan': return summary(db,group,now,argument.toLowerCase()==='bulanan');
  }
  const task=ensureTask(db,group,now);
  if (!task) return noHomestayTasks;
  switch (command) {
    case 'jadwal': case 'tugas': return formatHomestayChecklist({title:task.title,items:JSON.parse(task.checklist)});
    case 'status': return task.title+' — '+task.status;
    case 'mulai':
      if (task.status==='selesai') return 'Checklist sudah dikonfirmasi selesai.';
      updateTask(db,task,sender,'sedang dikerjakan','',now);
      return 'Mulai bekerja dicatat.';
    case 'selesai':
      updateTask(db,task,sender,'selesai','',now);
      db.prepare("UPDATE homestay_queue SET status='cancelled' WHERE group_id=? AND day=? AND kind<>'weekly' AND status='waiting'").run(group,task.day);
      return 'Checklist dikonfirmasi selesai.';
    case 'kendala':
      if (!argument.trim()) return 'Gunakan !kendala [catatan].';
      updateTask(db,task,sender,task.status,argument.trim().slice(0,1000),now);
      return 'Kendala dicatat.';
  }
  return null;
}
function updateTask(db,task,sender,status,note,now) {
  db.prepare('UPDATE homestay_tasks SET status=? WHERE group_id=? AND day=?').run(status,task.group_id,task.day);
  db.prepare('INSERT INTO homestay_history(group_id,day,sender,status,note,at) VALUES (?,?,?,?,?,?)')
    .run(task.group_id,task.day,sender,status,note,now);
}
