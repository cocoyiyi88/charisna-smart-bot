import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.mjs';
import { saveAttachment } from '../server/attachments.mjs';
import { fillQueue,deliver } from '../server/scheduler.mjs';

test('a PDF travels through the persisted queue and invalid type is rejected',async()=>{
  const db=openStore(':memory:');
  try {
    db.exec("INSERT INTO groups VALUES ('g','Fixture',1); INSERT INTO reminders VALUES (1,'Fixture','g','Caption',1000,0,1);");
    const encoded=Buffer.from('%PDF-1.7\nfixture\n%%EOF').toString('base64');
    assert.throws(()=>saveAttachment(db,1,{encoded,mime:'text/html',name:'bad.html'}),{status:400});
    saveAttachment(db,1,{encoded,mime:'application/pdf',name:'Fixture.pdf'});
    fillQueue(db,1000);
    const sent=[];
    await deliver(db,{connected:true,async send(...args){sent.push(args);}});
    assert.equal(sent[0][0],'g');
    assert.equal(sent[0][2].mime,'application/pdf');
    assert.equal(sent[0][2].name,'Fixture.pdf');
    assert.equal(Buffer.from(sent[0][2].content).toString(),'%PDF-1.7\nfixture\n%%EOF');
    await deliver(db,{connected:true,async send(){assert.fail('delivered twice');}});
  } finally {db.close();}
});
