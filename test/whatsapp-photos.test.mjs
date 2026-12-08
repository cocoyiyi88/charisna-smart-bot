import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.mjs';
import { acceptWhatsAppPhoto } from '../server/whatsapp-photos.mjs';

test('WhatsApp photo intake ignores unlisted senders, scopes the task and deduplicates redelivery',async()=>{
  const db=openStore(':memory:');
  try {
    db.exec(`
      INSERT INTO groups VALUES ('one','One',1),('two','Two',1);
      INSERT INTO homestay_groups(group_id) VALUES ('one'),('two');
      INSERT INTO homestay_members VALUES ('one','person',0);
      INSERT INTO homestay_tasks(group_id,day,title,checklist) VALUES ('one','2026-12-08','Task','[]'),('two','2026-12-08','Task','[]');
    `);
    const now=Date.parse('2026-12-08T10:00:00+07:00');
    const content=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
    const event={id:'message-1',group:'one',sender:'person',caption:'!foto',mime:'image/png',sentAt:now};
    let downloads=0;
    const download=async()=>{downloads++;return content;};
    assert.equal(await acceptWhatsAppPhoto(db,{...event,group:'two'},download,()=>true,now),false);
    assert.equal(await acceptWhatsAppPhoto(db,{...event,sentAt:now-86400000},download,()=>true,now),false);
    assert.equal(downloads,0);
    assert.equal(await acceptWhatsAppPhoto(db,event,download,()=>true,now),true);
    assert.equal(await acceptWhatsAppPhoto(db,event,download,()=>true,now),false);
    assert.equal(downloads,1);
    assert.equal(db.prepare('SELECT group_id FROM homestay_photos').get().group_id,'one');
  } finally {db.close();}
});
