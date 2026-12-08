import React, { useState } from 'react';

const offset=7*3600000;
const day=86400000;
const time=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'});
type Event={id:number;title:string;group_name:string;group_id:string;next_at:number;repeat_days:number;active:number};
export function Calendar({reminders,groups}:{reminders:Event[];groups:{id:string;name:string}[]}) {
  const [date,setDate]=useState(()=>new Date(Date.now()+offset).toISOString().slice(0,10));
  const [period,setPeriod]=useState(7);
  const [group,setGroup]=useState('');
  const start=Date.parse(date+'T00:00:00+07:00');
  const end=start+period*day;
  const rows=reminders.filter(item=>item.active && (!group || item.group_id===group)).flatMap(item=>{
    const interval=item.repeat_days*day;
    const first=interval ? item.next_at+Math.max(0,Math.ceil((start-item.next_at)/interval))*interval : item.next_at;
    if (!(first>=start && first<end)) return [];
    return Array.from({length:interval?Math.ceil((end-first)/interval):1},(_,i)=>({at:first+i*interval,item}));
  }).sort((a,b)=>a.at-b.at);
  return <section className="panel"><h2>Jadwal pengingat aktif</h2>
    <div className="form-grid">
      <label>Mulai tanggal<input type="date" value={date} onChange={event=>setDate(event.target.value)}/></label>
      <label>Rentang<select value={period} onChange={event=>setPeriod(Number(event.target.value))}>
        <option value={1}>1 hari</option><option value={7}>7 hari</option><option value={30}>30 hari</option>
      </select></label>
      <label>Grup<select value={group} onChange={event=>setGroup(event.target.value)}>
        <option value="">Semua grup</option>{groups.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
    </div>
    <ul className="rows">{rows.map(({at,item})=><li key={item.id+':'+at}><div><strong>{item.title}</strong><span>{item.group_name}</span></div><time>{time.format(at)} WIB</time></li>)}</ul>
    {!rows.length && <p className="empty">Tidak ada pengingat aktif pada rentang ini.</p>}
  </section>;
}
