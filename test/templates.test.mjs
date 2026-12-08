import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.mjs';
import { fillQueue, deliver } from '../server/scheduler.mjs';
import { renderReminder, invalidTokens } from '../server/templates.mjs';

test('renders allowlisted tokens from occurrence time in WIB without interpreting values as templates',()=>{
  const time=Date.parse('2026-12-07T17:30:00Z');
  const message=renderReminder('{{nama_grup}}: {{hari}} {{jam}}', {name:'{{jam}}',time});
  assert.equal(message,'{{jam}}: Selasa 00.30');
  assert.deepEqual(invalidTokens('Halo {{constructor}} {{nama_grup}}'),['constructor']);
  assert.equal(renderReminder('Legacy {{literal}}',{name:'A',time}),'Legacy {{literal}}');
});

test('queued template uses scheduled WIB time and old reminder stays literal',async()=>{
  const db=openStore(':memory:');
  const due=Date.parse('2026-12-07T17:30:00Z');
  const messages=[];
  try {
    db.exec("INSERT INTO groups VALUES ('g@g.us','Homestay',1)");
    const insert=db.prepare('INSERT INTO reminders(title,group_id,message,next_at,repeat_days,active) VALUES (?, ?, ?, ?, 0, 1)');
    insert.run('Lama','g@g.us','{{nama_grup}}',due);
    const dynamic=insert.run('Baru','g@g.us','{{nama_grup}} {{jam}}',due);
    db.prepare('INSERT INTO dynamic_reminders VALUES (?)').run(dynamic.lastInsertRowid);
    fillQueue(db,due);
    const provider={connected:true,async send(_id,message){messages.push(message);}};
    await deliver(db,provider);
    await deliver(db,provider);
    assert.deepEqual(messages.sort(),['Homestay 00.30','{{nama_grup}}']);
  } finally {db.close();}
});
