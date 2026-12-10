import test from 'node:test';
import assert from 'node:assert/strict';
import { pairingViolation } from '../scripts/observe-production-pairing.mjs';

test('production observation fails closed on an unexpected provider, guard or send count', () => {
  const health={ready:true,provider:'pairing',pairingOnly:true,sendAllowed:false};
  const diagnostics={mode:'production',provider:'pairing',pairingOnly:true,sendAllowed:false,providerSendCalls:0};
  assert.equal(pairingViolation(health,diagnostics),null);
  assert.equal(pairingViolation({...health,sendAllowed:true},diagnostics),'health_guard');
  assert.equal(pairingViolation({...health,provider:'disabled'},diagnostics),'health_guard');
  assert.equal(pairingViolation(health,{...diagnostics,pairingOnly:false}),'dashboard_guard');
  assert.equal(pairingViolation(health,{...diagnostics,providerSendCalls:1}),'provider_send_calls');
  assert.equal(pairingViolation(health,{...diagnostics,providerSendCalls:undefined}),'provider_send_calls');
});
