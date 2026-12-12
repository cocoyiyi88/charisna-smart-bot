import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.mjs';
import { planHomestay, homestayDue, routeCommand } from '../server/homestay.mjs';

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
