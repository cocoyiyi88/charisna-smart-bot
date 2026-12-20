import { renderReminder } from './templates.mjs';
import { syncAutomationQueueState } from './automations.mjs';
import { archivedWeeklyHomestayTag } from './weekly-schedule.mjs';
const day = 86_400_000;
const wibDay = epoch => new Date(epoch + 7 * 3600000).toISOString().slice(0, 10);
export function isGlobalPaused(db, options = {}) {
  if (options?.globalPause === true) return true;
  if (typeof options?.isGlobalPause === 'function' && options.isGlobalPause()) return true;
  try {
    return db?.prepare("SELECT value FROM app_settings WHERE key='global_pause'").get()?.value === '1';
  } catch {
    return false;
  }
}
function isSkippedDate(db, reminderId, epoch) {
  const row = db.prepare('SELECT skip_dates FROM reminder_meta WHERE reminder_id=?').get(reminderId);
  if (!row?.skip_dates) return false;
  try {
    const list = JSON.parse(row.skip_dates);
    return Array.isArray(list) && list.includes(wibDay(epoch));
  } catch {
    return false;
  }
}
export function fillQueue(db, now = Date.now(), options = {}) {
  if (options?.pairingOnly || options?.sendAllowed === false || isGlobalPaused(db, options)) return;
  const notBefore = Number.isFinite(options?.notBefore) ? options.notBefore : null;
  db.exec('BEGIN IMMEDIATE');
  try {
    const due = db.prepare('SELECT r.* FROM reminders r JOIN groups g ON g.id=r.group_id WHERE r.active=1 AND g.active=1 AND r.next_at<=?').all(now);
    for (const item of due) {
      if (isSkippedDate(db, item.id, item.next_at)) {
        db.prepare("INSERT OR IGNORE INTO queue(reminder_id,due_at,status) VALUES (?,?,'cancelled')").run(item.id, item.next_at);
      } else if (now - item.next_at < 60_000 && (notBefore === null || item.next_at >= notBefore)) {
        const ins = db.prepare('INSERT OR IGNORE INTO queue(reminder_id,due_at) VALUES (?,?)').run(item.id, item.next_at);
        if (ins.changes) {
          syncAutomationQueueState(db, {
            reminderId: item.id,
            queueId: Number(ins.lastInsertRowid),
            queueStatus: 'waiting'
          });
        }
      } else {
        db.prepare("INSERT OR IGNORE INTO queue(reminder_id,due_at,status) VALUES (?,?,'missed')").run(item.id, item.next_at);
      }
      const interval = item.repeat_days * day;
      if (interval) {
        const next = item.next_at + (Math.floor((now-item.next_at)/interval)+1)*interval;
        db.prepare('UPDATE reminders SET next_at=? WHERE id=?').run(next, item.id);
      } else {
        db.prepare('UPDATE reminders SET active=0 WHERE id=?').run(item.id);
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
export async function deliver(db, provider, options = {}) {
  if (!provider?.connected || provider.pairingOnly || provider.canSend === false || isGlobalPaused(db, options)) return;
  const item = db.prepare(`
    SELECT q.id, q.reminder_id, q.due_at, r.group_id, r.message, EXISTS(SELECT 1 FROM dynamic_reminders t WHERE t.reminder_id=r.id) AS dynamic, m.module_tag=? AS archived FROM queue q
    JOIN reminders r ON r.id=q.reminder_id LEFT JOIN reminder_meta m ON m.reminder_id=r.id
    WHERE q.status='waiting' ORDER BY q.due_at, q.id LIMIT 1
  `).get(archivedWeeklyHomestayTag);
  if (!item) return;
  const group = db.prepare('SELECT active,name FROM groups WHERE id=?').get(item.group_id);
  if (item.archived || !group?.active) {
    db.prepare("UPDATE queue SET status='cancelled' WHERE id=? AND status='waiting'").run(item.id);
    syncAutomationQueueState(db, { reminderId: item.reminder_id, queueId: item.id, queueStatus: 'cancelled' });
    return;
  }
  if (isGlobalPaused(db, options)) return;
  const claim = db.prepare("UPDATE queue SET status='sending' WHERE id=? AND status='waiting'").run(item.id);
  if (!claim.changes) return;
  let status = 'sent';
  let receipt = null;
  try {
    const message=item.dynamic?renderReminder(item.message,{name:group.name,time:item.due_at}):item.message;
    const attachment=db.prepare('SELECT mime,name,content FROM reminder_attachments WHERE reminder_id=(SELECT reminder_id FROM queue WHERE id=?)').get(item.id);
    if (isGlobalPaused(db, options)) {
      db.prepare("UPDATE queue SET status='waiting' WHERE id=? AND status='sending'").run(item.id);
      return;
    }
    const mentions=db.prepare(`SELECT m.sender FROM reminder_mentions m
      JOIN homestay_members h ON h.sender=m.sender AND h.group_id=?
      WHERE m.reminder_id=? ORDER BY m.sender`).all(item.group_id,item.reminder_id).map(row=>row.sender);
    if (mentions.length) {
      const tags=mentions.map(sender=>'@'+sender.split('@')[0]).join(' ');
      receipt=await provider.send(item.group_id,message+'\n\n'+tags,attachment,{mentions});
    } else if (attachment) receipt=await provider.send(item.group_id,message,attachment);
    else receipt=await provider.send(item.group_id,message);
  } catch (error) {
    status = (error?.code === 'PAIRING_ONLY_BLOCKED' || error?.code === 'GLOBAL_PAUSE_ACTIVE') ? 'waiting' : 'uncertain';
  }
  db.prepare('UPDATE queue SET status=? WHERE id=?').run(status, item.id);
  syncAutomationQueueState(db, {
    reminderId: item.reminder_id,
    queueId: item.id,
    queueStatus: status,
    receipt: {
      providerMsgId: receipt?.key?.id || receipt?.messageId || null,
      delivered: receipt?.delivered === true || Number(receipt?.status) >= 3
    }
  });
}
