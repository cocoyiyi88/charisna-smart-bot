import test from 'node:test';
import assert from 'node:assert/strict';
import { validateNetworkCertificate } from '../server/network.mjs';

test('remote listener requires a certificate for the advertised host within its validity window',()=>{
  const now=Date.parse('2026-12-08T12:00:00Z');
  const sample={
    validFrom:'Dec 1 00:00:00 2026 GMT',validTo:'Dec 31 00:00:00 2026 GMT',
    checkHost(name,options) {
      assert.deepEqual(options,{subject:'never',wildcards:false});
      return name==='charisna.example.test'?name:undefined;
    },
    checkIP(ip){return ip==='192.168.0.8'?ip:undefined;}
  };
  assert.doesNotThrow(()=>validateNetworkCertificate(sample,'charisna.example.test',now));
  assert.doesNotThrow(()=>validateNetworkCertificate(sample,'192.168.0.8',now));
  assert.throws(()=>validateNetworkCertificate(sample,'wrong.example.test',now),/nama atau IP/i);
  assert.throws(()=>validateNetworkCertificate(sample,'charisna.example.test',now+30*86400000),/masa berlaku/i);
});
