function cell(value) {
  let text=String(value??'');
  if (/^\s*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
}
export function exportTasks(db,format) {
  const tasks=db.prepare('SELECT t.day,g.name AS group_name,t.title,t.status,t.checklist FROM homestay_tasks t JOIN groups g ON g.id=t.group_id ORDER BY t.day DESC').all();
  if (format==='json') return JSON.stringify(tasks.map(task=>({...task,checklist:JSON.parse(task.checklist)})),null,2);
  return [['Tanggal WIB','Grup','Lokasi','Status','Checklist'],...tasks.map(task=>Object.values(task))]
    .map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}
