import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.mjs';
import { permits, staffAccess, saveAdminGrants } from '../server/permissions.mjs';

test('administrator gets only active groups and explicitly delegated module rights',()=>{
  const db=openStore(':memory:');
  try {
    db.exec("INSERT INTO groups VALUES ('a','A',1),('b','B',1),('c','C',0); INSERT INTO staff_accounts VALUES ('admin-a','fixture','viewer','a',1);");
    saveAdminGrants(db,'admin-a',['a','b'],['homestay.read','reminders.write']);
    const actor=staffAccess(db,'admin-a');
    assert.equal(actor.role,'administrator');
    assert.equal(permits(actor,'a','homestay.read'),true);
    assert.equal(permits(actor,'a','homestay.write'),false);
    assert.equal(permits(actor,'b','reminders.write'),true);
    assert.equal(permits(actor,'b','reminders.read'),true);
    assert.equal(permits(actor,'c','reminders.write'),false);
    db.exec("UPDATE groups SET active=0 WHERE id='b'");
    assert.equal(permits(staffAccess(db,'admin-a'),'b','reminders.write'),false);
    assert.throws(()=>saveAdminGrants(db,'admin-a',['c'],['homestay.read']));
  } finally {db.close();}
});
