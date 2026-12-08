import React, { useState } from 'react';

export type Template={id:number;title:string;message:string};
type Props={templates:Template[];busy:boolean;mutate:(path:string,body:object,message:string)=>Promise<void>};
export function Templates({templates,busy,mutate}:Props) {
  const [editing,setEditing]=useState<number>();
  const [title,setTitle]=useState('');
  const [message,setMessage]=useState('');
  const [confirm,setConfirm]=useState<number>();
  function select(item?:Template) {
    setEditing(item?.id);setTitle(item?.title ?? '');setMessage(item?.message ?? '');setConfirm(undefined);
  }
  return <div className="overview">
    <section className="panel"><h2>{editing?'Edit template':'Template baru'}</h2>
      <form onSubmit={event=>{
        event.preventDefault();
        void mutate('template',{id:editing,title,message},'Template disimpan.');
      }}>
        <label>Judul<input value={title} onChange={event=>setTitle(event.target.value)} maxLength={120} required/></label>
        <label>Isi pesan<textarea value={message} onChange={event=>setMessage(event.target.value)} rows={5} maxLength={4000} required/></label>
        <p className="muted">Variabel yang tersedia adalah {'{{nama_grup}}'}, {'{{hari}}'}, {'{{tanggal}}'}, dan {'{{jam}}'} dalam WIB.</p>
        {message && <details><summary>Lihat naskah</summary><p className="preview">{message}</p></details>}
        <button className="primary" disabled={busy}>Simpan template</button>
        <button type="button" onClick={()=>select()}>Template baru</button>
      </form>
    </section>
    <section className="panel"><h2>Template tersimpan</h2>
      <ul className="rows">{templates.map(item=><li key={item.id}>
        <strong>{item.title}</strong>
        <div className="row-actions">
          <button onClick={()=>select(item)}>Edit</button>
          {confirm===item.id?<><button disabled={busy} onClick={()=>{void mutate('template/delete',{id:item.id},'Template dihapus.');select();}}>Konfirmasi hapus</button><button onClick={()=>setConfirm(undefined)}>Batal</button></>:
            <button onClick={()=>setConfirm(item.id)}>Hapus</button>}
        </div>
      </li>)}</ul>
      {!templates.length && <p className="empty">Belum ada template tersimpan.</p>}
    </section>
  </div>;
}
