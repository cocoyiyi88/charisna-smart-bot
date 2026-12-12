import {addTaskPhoto} from './task-photos.mjs';

export const photoLimit=2*1024*1024;
const dayKey=now=>new Date(now+7*3600000).toISOString().slice(0,10);
function senderList(event) {
  return [...(Array.isArray(event.senders)?event.senders:[]),event.sender]
    .filter((value,index,all)=>typeof value==='string' && value && all.indexOf(value)===index);
}
function eligible(db,event,day) {
  const senders=senderList(event);
  if (!senders.length) return null;
  return db.prepare(`SELECT m.sender FROM homestay_tasks t JOIN groups g ON g.id=t.group_id
    JOIN homestay_members m ON m.group_id=t.group_id
    WHERE t.group_id=? AND t.day=? AND g.active=1 AND m.sender IN (SELECT value FROM json_each(?))
    AND NOT EXISTS(SELECT 1 FROM whatsapp_photo_receipts r WHERE r.group_id=t.group_id AND r.message_id=?)
    ORDER BY m.owner DESC LIMIT 1`)
    .get(event.group,day,JSON.stringify(senders),event.id)?.sender || null;
}
export async function acceptWhatsAppPhoto(db,event,download,allowed,now=Date.now()) {
  if (!event.id || event.caption?.trim().toLowerCase()!=='!foto' || !['image/jpeg','image/png'].includes(event.mime) ||
      !Number.isFinite(event.sentAt) || event.sentAt>now+120000 || Math.abs(event.sentAt-now)>3600000 ||
      dayKey(event.sentAt)!==dayKey(now)) return false;
  const day=dayKey(now);
  if (!allowed() || !eligible(db,event,day)) return false;
  const content=await download();
  const sender=eligible(db,event,day);
  if (!allowed() || !Buffer.isBuffer(content) || content.length>photoLimit || !sender) return false;
  db.exec('BEGIN IMMEDIATE');
  try {
    addTaskPhoto(db,{group:event.group,day,mime:event.mime,encoded:content.toString('base64')},now);
    db.prepare('INSERT INTO whatsapp_photo_receipts VALUES (?,?,?,?)').run(event.group,event.id,sender,now);
    db.exec('COMMIT');
    return true;
  } catch (error) {db.exec('ROLLBACK');throw error;}
}
