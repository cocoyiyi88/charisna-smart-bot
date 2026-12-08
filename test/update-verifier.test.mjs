import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

test('Windows manual updater validates both artifacts and rejects a changed file',{skip:process.platform!=='win32'},async()=>{
  const directory=await mkdtemp(join(tmpdir(),'charisna-release-check-'));
  try {
    const names=['Charisna-Smart-Bot-Setup.exe','Charisna-Smart-Bot-Portable.exe'];
    const content='fixture, never executed';
    const hash=createHash('sha256').update(content).digest('hex');
    for (const name of names) await writeFile(join(directory,name),content);
    await writeFile(join(directory,'SHA256SUMS.txt'),names.map(name=>hash+'  '+name).join('\n'));
    const check=()=>spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
      "& './scripts/Verify-ReleaseAssets.ps1' -Directory $env:CHARISNA_VERIFY_FIXTURE"],{
      env:{...process.env,CHARISNA_VERIFY_FIXTURE:directory},encoding:'utf8'
    });
    const valid=check();
    assert.equal(valid.status,0,valid.stderr);
    await writeFile(join(directory,names[1]),'changed');
    const changed=check();
    assert.notEqual(changed.status,0);
    assert.match(changed.stderr,/Checksum berbeda/);
  } finally {await rm(directory,{recursive:true,force:true,maxRetries:4,retryDelay:100});}
});
