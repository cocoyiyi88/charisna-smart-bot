import test from 'node:test';
import assert from 'node:assert/strict';
import startup from '../desktop/startup.cjs';

test('login item is opt-in and limited to installed production on Windows',()=>{
  let state=false;
  const app={
    isPackaged:true,
    getLoginItemSettings({args}) {assert.deepEqual(args,['--startup-minimized']);return {openAtLogin:state};},
    setLoginItemSettings({openAtLogin,args}) {assert.deepEqual(args,['--startup-minimized']);state=openAtLogin;}
  };
  assert.equal(startup.loginControl(app,{platform:'win32',mode:'mock'}),null);
  assert.equal(startup.loginControl(app,{platform:'win32',mode:'production',portable:true}),null);
  assert.equal(startup.loginControl(app,{platform:'linux',mode:'production'}),null);
  const control=startup.loginControl(app,{platform:'win32',mode:'production'});
  assert.equal(control.enabled(),false);
  assert.equal(control.set(true),true);
  assert.equal(control.set(false),false);
});
