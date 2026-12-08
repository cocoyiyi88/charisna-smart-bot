import { backup } from 'node:sqlite';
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
  return {
    latest,
    run() {
      if (pending) return pending;
      const created=Date.now();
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
