const maxBytes=2*1024*1024;
const png=Buffer.from([137,80,78,71,13,10,26,10]);
function reject(status,message) {
  throw Object.assign(new Error(message),{status});
}
export function decodePhoto(mime,encoded) {
  if (typeof encoded!=='string' || encoded.length>Math.ceil(maxBytes/3)*4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) reject(400,'Gunakan foto JPEG atau PNG hingga 2 MiB.');
  const content=Buffer.from(encoded,'base64');
  const valid= mime==='image/png'
    ? content.length>=24 && content.subarray(0,8).equals(png) && content.toString('ascii',12,16)==='IHDR'
    : mime==='image/jpeg' && content.length>=6 && content[0]===255 && content[1]===216 && content[2]===255 && content.at(-2)===255 && content.at(-1)===217;
  if (!valid || content.length>maxBytes) reject(400,'Isi file foto tidak sesuai dengan JPEG atau PNG.');
  return content;
}
export function addTaskPhoto(db,{group,day,mime,encoded},now=Date.now()) {
  if (typeof group!=='string' || typeof day!=='string' || !db.prepare('SELECT 1 FROM homestay_tasks WHERE group_id=? AND day=?').get(group,day)) {
    reject(404,'Tugas tidak ditemukan.');
  }
  const content=decodePhoto(mime,encoded);
  const count=db.prepare('SELECT count(*) AS n FROM homestay_photos WHERE group_id=? AND day=?').get(group,day).n;
  if (count>=5) reject(409,'Maksimal lima foto untuk satu tugas.');
  return Number(db.prepare('INSERT INTO homestay_photos(group_id,day,mime,content,created) VALUES (?,?,?,?,?)')
    .run(group,day,mime,content,now).lastInsertRowid);
}
export function pruneTaskPhotos(db,days,now=Date.now()) {
  if (!Number.isInteger(days) || days<30 || days>3650) return 0;
  return Number(db.prepare('DELETE FROM homestay_photos WHERE created<?').run(now-days*86400000).changes);
}
