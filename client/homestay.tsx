import React, { useState } from 'react';
import { TaskPhotos, type Photo, type Task } from './task-photos';

type Group={id:string;name:string;active:number};
type Member={sender:string;owner:number};
type Module={group_id:string;name:string;paused:number;members?:Member[]};
type Holiday={group_id:string;day:string};
type Props={
  groups:Group[]; modules:Module[]; tasks:Task[]; holidays:Holiday[]; photos:Photo[];
  upload:(body:object)=>Promise<unknown>;
  busy:boolean; mutate:(path:string,body:object,message:string)=>Promise<void>
};

function formatJid(sender:string) {
  const match=/^(\d+)@s\.whatsapp\.net$/.exec(sender.trim());
  return match ? '+'+match[1]+' ('+sender.trim()+')' : sender;
}

export function Homestay({groups,modules,tasks,holidays,photos,upload,busy,mutate}:Props) {
  const [filter,setFilter]=useState('');
  const [group,setGroup]=useState('');
  const [owner,setOwner]=useState('');
  const [members,setMembers]=useState('');
  const selectedGroup=groups.find(item=>item.id===group);
  const operatorList=members.split(/[\s,]+/).filter(Boolean);
  function pickGroup(id:string) {
    setGroup(id);
    const existing=modules.find(item=>item.group_id===id);
    if (!existing) {setOwner('');setMembers('');return;}
    const list=existing.members ?? [];
    setOwner(list.find(item=>item.owner)?.sender ?? '');
    setMembers(list.filter(item=>!item.owner).map(item=>item.sender).join('\n'));
  }
  return <div className="overview">
    <section className="panel"><h2>Riwayat kebersihan</h2>
      <label>Grup<select value={filter} onChange={event=>setFilter(event.target.value)}>
        <option value="">Semua grup Homestay</option>
        {modules.map(module=><option key={module.group_id} value={module.group_id}>{module.name}</option>)}
      </select></label>
      <ul className="rows">{tasks.filter(task=>!filter||task.group_id===filter).map(task=><li key={task.group_id+task.day}>
        <details><summary><strong>{task.title}</strong> · {task.day} · {task.status}</summary>
          <p>{task.name}</p><ol>{(JSON.parse(task.checklist) as string[]).map(item=><li key={item}>{item}</li>)}</ol>
          <TaskPhotos task={task} photos={photos.filter(photo=>photo.group_id===task.group_id && photo.day===task.day)} canUpload upload={upload}/>
        </details>
      </li>)}</ul>
      {!tasks.length && <p className="empty">Belum ada pekerjaan tercatat.</p>}
    </section>
    <section className="panel"><h2>Aktifkan modul</h2>
      <p>Jadwal Senin dan Kamis untuk Kos Depan. Selasa dan Jumat untuk Kos Belakang.</p>
      {!!modules.length && <ul className="rows">{modules.map(module=>{
        const registered=module.members ?? [];
        return <li key={module.group_id}>
          <div>
            <strong>{module.name}</strong> · {module.paused?'Dijeda':'Aktif'}
            {registered.length>0 && <div className="muted">
              {registered.map(member=><div key={member.sender}>
                {member.owner?'Owner':'Operator'}: {formatJid(member.sender)} · Grup {module.name}
              </div>)}
            </div>}
          </div>
          <button disabled={busy} onClick={()=>void mutate('homestay/status',{group:module.group_id,paused:!module.paused},'Status modul diperbarui.')}>{module.paused?'Lanjutkan':'Jeda'}</button>
        </li>;
      })}</ul>}
      {groups.some(item=>item.active) ? <form onSubmit={event=>{
        event.preventDefault();
        void mutate('homestay',{group,owner,members},'Modul Homestay diperbarui.');
      }}>
        <label>Grup tujuan<select name="group" required value={group} onChange={event=>pickGroup(event.target.value)}><option value="">Pilih grup aktif</option>
          {groups.filter(item=>item.active).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>JID WhatsApp owner<input name="owner" value={owner} onChange={event=>setOwner(event.target.value)} placeholder="628123456789@s.whatsapp.net" required maxLength={128}/></label>
        <label>JID operator<textarea name="members" rows={3} value={members} onChange={event=>setMembers(event.target.value)} placeholder="Satu JID per baris"/></label>
        {selectedGroup && (owner.trim() || operatorList.length>0) && <div className="muted">
          Terdaftar untuk grup <strong>{selectedGroup.name}</strong>:
          {owner.trim() && <div>Owner: {formatJid(owner)}</div>}
          {operatorList.map(item=><div key={item}>Operator: {formatJid(item)}</div>)}
        </div>}
        <p className="muted">Menyimpan formulir mengganti daftar peserta pada grup terpilih.</p>
        <button className="primary" disabled={busy}>Simpan dan aktifkan</button>
      </form>:<p className="empty">Aktifkan grup tujuan melalui halaman Grup.</p>}
      {!!modules.length && <><h2>Pengecualian hari libur</h2>
        <form onSubmit={event=>{
          event.preventDefault();
          void mutate('homestay/holiday',Object.fromEntries(new FormData(event.currentTarget)),'Hari libur disimpan.');
        }}>
          <label>Grup<select name="group" required>{modules.map(module=><option key={module.group_id} value={module.group_id}>{module.name}</option>)}</select></label>
          <label>Tanggal WIB<input name="date" type="date" required/></label>
          <button disabled={busy}>Tambah hari libur</button>
        </form>
        <ul className="rows">{holidays.map(item=><li key={item.group_id+item.day}><span>{item.day} · {modules.find(module=>module.group_id===item.group_id)?.name}</span>
          <button disabled={busy} onClick={()=>void mutate('homestay/holiday',{group:item.group_id,date:item.day,remove:true},'Pengecualian dihapus.')}>Hapus</button></li>)}</ul>
      </>}
    </section>
  </div>;
}
