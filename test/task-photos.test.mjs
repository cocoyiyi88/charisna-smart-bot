import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.mjs';
import {addTaskPhoto,pruneTaskPhotos} from '../server/task-photos.mjs';

test('photo metadata stays attached to the target group and file type is verified',()=>{
  const db=openStore(':memory:');
  try {
    db.exec(`
      INSERT INTO groups VALUES ('one','Group One',1), ('two','Group Two',1);
      INSERT INTO homestay_groups(group_id) VALUES ('one'),('two');
      INSERT INTO homestay_tasks(group_id,day,title,checklist) VALUES ('one','2026-12-07','Task','[]');
    `);
    const source={group:'one',day:'2026-12-07',mime:'image/png',encoded:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='};
    const id=addTaskPhoto(db,source);
    assert.equal(db.prepare('SELECT group_id FROM homestay_photos WHERE id=?').get(id).group_id,'one');
    assert.throws(()=>addTaskPhoto(db,{...source,group:'two'}),{status:404});
    assert.throws(()=>addTaskPhoto(db,{...source,mime:'image/svg+xml'}),{status:400});
    for (let i=0;i<4;i++) addTaskPhoto(db,source);
    assert.throws(()=>addTaskPhoto(db,source),{status:409});
    const now=Date.now();
    db.prepare('UPDATE homestay_photos SET created=? WHERE id=?').run(now-90*86400000,id);
    assert.equal(pruneTaskPhotos(db,0,now),0);
    assert.equal(pruneTaskPhotos(db,30,now),1);
  } finally {db.close();}
});
