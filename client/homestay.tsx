import React, { useState } from 'react';
import { TaskPhotos, type Photo, type Task } from './task-photos';

type Group={id:string;name:string;active:number};
type Module={group_id:string;name:string;paused:number};
type Holiday={group_id:string;day:string};
type Props={
  groups:Group[]; modules:Module[]; tasks:Task[]; holidays:Holiday[]; photos:Photo[];
  upload:(body:object)=>Promise<unknown>;
  busy:boolean; mutate:(path:string,body:object,message:string)=>Promise<void>
};

export function Homestay({groups,modules,tasks,holidays,photos,upload,busy,mutate}:Props) {
  const [filter,setFilter]=useState('');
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
      {!!modules.length && <ul className="rows">{modules.map(module=><li key={module.group_id}>
        <span>{module.name} · {module.paused?'Dijeda':'Aktif'}</span>
        <button disabled={busy} onClick={()=>void mutate('homestay/status',{group:module.group_id,paused:!module.paused},'Status modul diperbarui.')}>{module.paused?'Lanjutkan':'Jeda'}</button>
      </li>)}</ul>}
      {groups.some(group=>group.active) ? <form onSubmit={event=>{
        event.preventDefault();
        void mutate('homestay',Object.fromEntries(new FormData(event.currentTarget)),'Modul Homestay diperbarui.');
      }}>
        <label>Grup tujuan<select name="group" required><option value="">Pilih grup aktif</option>
          {groups.filter(group=>group.active).map(group=><option key={group.id} value={group.id}>{group.name}</option>)}
        </select></label>
        <label>JID WhatsApp owner<input name="owner" placeholder="628123456789@s.whatsapp.net" required maxLength={128}/></label>
        <label>JID operator<textarea name="members" rows={3} placeholder="Satu JID per baris"/></label>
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
