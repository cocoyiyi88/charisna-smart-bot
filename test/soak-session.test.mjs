import test from 'node:test';
import assert from 'node:assert/strict';
import { readSoakDashboard } from '../scripts/soak-session.mjs';

test('soak observer refreshes an expired session once without reconnecting the worker',async()=>{
  const calls=[];
  let expired=true;
  const read=async()=>{calls.push('dashboard');if(expired) throw Object.assign(new Error('Expired'),{status:401});return 'mock metrics';};
  const login=async()=>{calls.push('login');expired=false;};
  assert.equal(await readSoakDashboard(read,login),'mock metrics');
  assert.deepEqual(calls,['dashboard','login','dashboard']);
});

test('soak observer does not retry unrelated or repeated failures',async()=>{
  let logins=0;
  const login=async()=>{logins++;};
  const failure=status=>async()=>{throw Object.assign(new Error('Unavailable'),{status});};
  await assert.rejects(readSoakDashboard(failure(503),login),{status:503});
  assert.equal(logins,0);
  await assert.rejects(readSoakDashboard(failure(401),login),{status:401});
  assert.equal(logins,1);
});
