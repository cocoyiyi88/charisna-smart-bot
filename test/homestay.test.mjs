import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.mjs';
import { planHomestay, homestayDue, routeCommand, listHomestayReminders, updateHomestayReminder,
  listHomestayDailyPlans, saveHomestayDailyPlan } from '../server/homestay.mjs';
import { formatHomestayChecklist, noHomestayTasks } from '../server/homestay-checklist.mjs';

test('Homestay command is scoped to an opted-in active group and a listed member', () => {
  const db=openStore(':memory:');
  db.exec("INSERT INTO groups VALUES ('a','Kos A',1),('b','Kos B',1)");
  planHomestay(db,'a','owner@s.whatsapp.net');
  const now=Date.parse('2026-12-07T07:00:00+07:00');
  assert.equal(homestayDue(db,now).length,1);
  assert.equal(homestayDue(db,now).length,0);
  assert.equal(routeCommand(db,{id:'1',group:'b',sender:'owner@s.whatsapp.net',text:'!tugas'},now),null);
  assert.equal(routeCommand(db,{id:'2',group:'a',sender:'guest@s.whatsapp.net',text:'!selesai'},now),null);
  const done={id:'3',group:'a',sender:'owner@s.whatsapp.net',text:'!selesai'};
  assert.match(routeCommand(db,done,now),/selesai/i);
  assert.equal(routeCommand(db,done,now),null);
  assert.equal(homestayDue(db,now+4*3600000).length,0);
  assert.equal(routeCommand(db,{id:'4',group:'a',sender:'111@lid',senders:['111@lid','owner@s.whatsapp.net'],text:'!ping'},now),'Bot aktif.');
  assert.equal(routeCommand(db,{id:'5',group:'a',sender:'222@lid',senders:['222@lid','other@s.whatsapp.net'],text:'!ping'},now),null);
  db.close();
});


test('built-in Homestay reminders can be edited or removed for one group without removing its checklist', () => {
  const db=openStore(':memory:');
  try {
    db.exec("INSERT INTO groups VALUES ('a','Kos A',1),('b','Kos B',1)");
    for (const group of ['a','b']) planHomestay(db,group,'owner@s.whatsapp.net');
    const start=Date.parse('2026-12-07T07:00:00+07:00');
    const getGroup=id=>db.prepare('SELECT * FROM homestay_groups WHERE group_id=?').get(id);
    assert.equal(listHomestayReminders(db,getGroup('a'))[0].minute,420);
    assert.throws(()=>updateHomestayReminder(db,'a','start',{minute:660,message:''}),{status:409});
    assert.ok(updateHomestayReminder(db,'a','start',{minute:425,message:'Mohon cek area berikut'}));
    assert.equal(homestayDue(db,start).length,1);
    assert.equal(homestayDue(db,start+5*60_000).length,1);
    assert.equal(homestayDue(db,start+5*60_000).length,0);
    const row=db.prepare("SELECT message FROM homestay_queue WHERE group_id='a'").get();
    assert.match(row.message,/^Mohon cek area berikut Kos Depan/);
    assert.ok(updateHomestayReminder(db,'a','start',{minute:-1,message:''}));
    assert.equal(listHomestayReminders(db,getGroup('a')).some(item=>item.kind==='start'),false);
    assert.equal(db.prepare("SELECT status FROM homestay_queue WHERE group_id='a'").get().status,'cancelled');
    const next=start+7*86_400_000;
    assert.equal(homestayDue(db,next).length,1);
    assert.equal(homestayDue(db,next+5*60_000).length,0);
    assert.equal(db.prepare("SELECT count(*) AS count FROM homestay_tasks WHERE group_id='a'").get().count,2);
    assert.equal(getGroup('b').start_minute,420);
  } finally { db.close(); }
});

test('daily checklist edits drive WIB commands and queued reminders for the correct group', () => {
  const db=openStore(':memory:');
  try {
    db.exec("INSERT INTO groups VALUES ('a','Kos A',1),('b','Kos B',1)");
    for (const group of ['a','b']) planHomestay(db,group,'owner@s.whatsapp.net');
    const monday=Date.parse('2026-12-07T07:00:00+07:00');
    const tuesday=Date.parse('2026-12-08T00:00:00+07:00');
    const sunday=Date.parse('2026-12-13T07:00:00+07:00');
    let id=0;
    const command=(group,text,now)=>routeCommand(db,{id:String(++id),group,sender:'owner@s.whatsapp.net',text},now);
    const save=(weekday,revision,title,items,now)=>saveHomestayDailyPlan(db,'a',{weekday,revision,title,items},now);
    assert.deepEqual(listHomestayDailyPlans(db,'a').map(plan=>plan.weekday),[1,2,3,4,5,6,0]);
    assert.equal(homestayDue(db,monday).length,2);
    const saved=save(1,0,'Senin uji',['Tugas A','Tugas lama'],monday);
    const edited=save(1,saved.revision,'Senin uji',['Tugas A yang diedit'],monday);
    const tue=save(2,0,'Selasa uji',['Tugas B'],monday);
    save(0,0,'Minggu uji',['Tugas akhir pekan'],monday);
    assert.throws(()=>save(1,0,'Perubahan lama',['Tidak boleh'],monday),{status:409});
    assert.equal(command('a','!tugas',monday),formatHomestayChecklist(edited));
    assert.equal(command('a','!tugas',tuesday-1),formatHomestayChecklist(edited));
    assert.equal(command('a','!tugas',tuesday),formatHomestayChecklist(tue));
    assert.match(command('b','!tugas',monday),/^Kos Depan/);
    assert.match(command('a','!minggu',monday),/Minggu — Minggu uji/);
    assert.equal(db.prepare("SELECT message FROM homestay_queue WHERE group_id='a' AND kind='start'").get().message,
      formatHomestayChecklist(edited,'Jadwal kebersihan:'));
    save(1,edited.revision,'Senin uji',[],monday);
    assert.equal(command('a','!tugas',monday),noHomestayTasks);
    assert.equal(db.prepare("SELECT status FROM homestay_queue WHERE group_id='a' AND kind='start'").get().status,'cancelled');
    assert.equal(homestayDue(db,sunday).length,1);
    assert.match(command('a','!tugas',sunday),/1\. Tugas akhir pekan/);
    db.exec("INSERT INTO homestay_holidays VALUES ('a','2026-12-13')");
    assert.equal(command('a','!tugas',sunday),noHomestayTasks);
    assert.match(command('a','!selesai',tuesday),/selesai/);
    save(2,tue.revision,'Selasa berikutnya',['Daftar baru'],tuesday);
    assert.equal(command('a','!tugas',tuesday),formatHomestayChecklist(tue));
    assert.equal(command('a','!tugas',tuesday+7*86_400_000),'Selasa berikutnya\n1. Daftar baru');
    assert.equal(db.prepare('SELECT count(*) as n FROM reminders').get().n,0);
  } finally {db.close();}
});
