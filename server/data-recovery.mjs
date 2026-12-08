import { DatabaseSync, backup } from 'node:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { openStore, SCHEMA_VERSION } from './store.mjs';

export async function prepareDatabase(path) {
  if (existsSync(path)) {
    const old=new DatabaseSync(path,{readOnly:true});
    try {
      const schema=old.prepare('PRAGMA user_version').get().user_version;
      if (schema>SCHEMA_VERSION) throw new Error('Database berasal dari versi aplikasi yang lebih baru.');
      if (old.prepare('PRAGMA quick_check').get().quick_check!=='ok') throw new Error('Database perlu dipulihkan dari backup.');
      if (schema<SCHEMA_VERSION) {
        const hasOwnerTable=old.prepare("SELECT 1 FROM sqlite_master WHERE name='users' AND type='table'").get();
        if (!hasOwnerTable) throw new Error('Database lama tidak dikenali. Gunakan backup Charisna yang sesuai.');
        const folder=join(dirname(path),'recovery');
        mkdirSync(folder,{recursive:true});
        const snapshot=join(folder,'before-schema-'+SCHEMA_VERSION+'-'+Date.now()+'.sqlite');
        await backup(old,snapshot);
        const check=new DatabaseSync(snapshot,{readOnly:true});
        try {
          if (check.prepare('PRAGMA integrity_check').get().integrity_check!=='ok') throw new Error('Snapshot migrasi gagal diverifikasi.');
        } finally {check.close();}
      }
    } finally {old.close();}
  }
  return openStore(path);
}
