import { backup, DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, renameSync, statSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export function rotateLog(directory, max=5*1024*1024) {
  const file=join(directory,'worker.log');
  if (!existsSync(file) || statSync(file).size<max) return file;
  rmSync(file+'.3',{force:true});
  for (const [from,to] of [['.2','.3'],['.1','.2'],['','.1']]) {
    if (existsSync(file+from)) renameSync(file+from,file+to);
  }
  return file;
}
export function backupManager(db,directory) {
  const folder=join(directory,'backups');
  let pending;
  const latest=()=>db.prepare('SELECT created FROM backup_history ORDER BY created DESC LIMIT 1').get()?.created;
  function restorePath(created) {
    if (!Number.isSafeInteger(created) || created<=0) return null;
    const filename='charisna-'+created+'.sqlite';
    if (!db.prepare('SELECT 1 FROM backup_history WHERE created=? AND filename=?').get(created,filename)) return null;
    return join(folder,filename);
  }
  return {
    latest,
    restorePath,
    list() {
      return db.prepare('SELECT created,filename FROM backup_history ORDER BY created DESC LIMIT 50').all();
    },
    inspect(created) {
      const filename='charisna-'+created+'.sqlite';
      const path=restorePath(created);
      if (!path) return null;

      let snapshot;
      try {
        const bytes=statSync(path).size;
        snapshot=new DatabaseSync(path,{readOnly:true});
        const check=snapshot.prepare('PRAGMA quick_check').get().quick_check;
        const schema=snapshot.prepare('PRAGMA user_version').get().user_version;
        return {created,filename,bytes,schema,integrity:check==='ok'?'ok':'invalid'};
      } catch (error) {
        return {created,filename,integrity:error.code==='ENOENT'?'missing':'invalid'};
      } finally {snapshot?.close();}
    },
    run() {
      if (pending) return pending;
      const created=Math.max(Date.now(),(latest() || 0)+1);
      const filename='charisna-'+created+'.sqlite';
      mkdirSync(folder,{recursive:true});
      const partial=join(folder,filename+'.partial');
      pending=backup(db,partial).then(()=>{
        renameSync(partial,join(folder,filename));
        db.prepare('INSERT INTO backup_history VALUES (?,?)').run(created,filename);
        return created;
      }).finally(()=>{pending=undefined;});
      return pending;
    }
  };
}
