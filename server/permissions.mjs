const allowed=new Set(['homestay.read','homestay.write','reminders.read','reminders.write']);
export function saveAdminGrants(db,username,groups,permissions) {
  if (!Array.isArray(groups) || !groups.length || groups.length>50 || !Array.isArray(permissions) ||
      !permissions.length || permissions.some(value=>!allowed.has(value)) ||
      groups.some(group=>typeof group!=='string' || !db.prepare('SELECT 1 FROM groups WHERE id=? AND active=1').get(group))) {
    throw new Error('Pilih grup aktif dan izin modul yang valid.');
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT OR IGNORE INTO administrator_accounts VALUES (?)').run(username);
    db.prepare('DELETE FROM administrator_grants WHERE username=?').run(username);
    const insert=db.prepare('INSERT INTO administrator_grants VALUES (?,?,?)');
    for (const group of new Set(groups)) {
      for (const permission of new Set(permissions)) insert.run(username,group,permission);
    }
    db.exec('COMMIT');
  } catch (error) {db.exec('ROLLBACK');throw error;}
}
export function staffAccess(db,username) {
  const staff=db.prepare('SELECT username,group_id,role FROM staff_accounts WHERE username=? AND enabled=1').get(username);
  if (!staff) return null;
  if (db.prepare('SELECT 1 FROM administrator_accounts WHERE username=?').get(username)) {
    const grants=db.prepare(`SELECT a.group_id,a.permission FROM administrator_grants a
      JOIN groups g ON g.id=a.group_id WHERE username=? AND g.active=1`).all(username);
    return {...staff,role:'administrator',grants};
  }
  if (!db.prepare('SELECT 1 FROM groups WHERE id=? AND active=1').get(staff.group_id)) return null;
  return staff;
}
export function permits(actor,group,permission) {
  if (!actor) return false;
  if (actor.role==='owner') return true;
  if (actor.role==='administrator') {
    return actor.grants.some(grant=>grant.group_id===group && (
      grant.permission===permission || permission.replace(/\.read$/,'.write')===grant.permission
    ));
  }
  return actor.group_id===group && (permission==='homestay.read' || (permission==='homestay.write' && actor.role==='operator'));
}
export function groupsFor(actor,permission) {
  const candidates=actor.role==='administrator'?actor.grants.map(grant=>grant.group_id):[actor.group_id];
  return [...new Set(candidates.filter(group=>permits(actor,group,permission)))];
}
