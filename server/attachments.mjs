import { decodePhoto } from './task-photos.mjs';
const max=2*1024*1024;
function invalid() {
  throw Object.assign(new Error('Gunakan JPEG, PNG, atau PDF hingga 2 MiB.'),{status:400});
}
export function saveAttachment(db,id,{encoded,mime,name}) {
  let content;
  if (mime==='image/jpeg' || mime==='image/png') content=decodePhoto(mime,encoded);
  else if (mime==='application/pdf') {
    if (typeof encoded!=='string' || encoded.length>Math.ceil(max/3)*4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) invalid();
    content=Buffer.from(encoded,'base64');
    if (content.length>max || !content.subarray(0,5).equals(Buffer.from('%PDF-'))) invalid();
  } else invalid();
  const fileName=typeof name==='string'?name.replace(/[^a-zA-Z0-9._ -]/g,'_').slice(-96).trim():'';
  const safe=fileName && fileName!=='.' && fileName!=='..'?fileName:(mime==='application/pdf'?'lampiran.pdf':mime==='image/jpeg'?'lampiran.jpg':'lampiran.png');
  db.prepare(`INSERT INTO reminder_attachments VALUES (?,?,?,?)
    ON CONFLICT(reminder_id) DO UPDATE SET mime=excluded.mime,name=excluded.name,content=excluded.content`).run(id,mime,safe,content);
}
