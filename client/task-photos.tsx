import React, { useState } from 'react';

export type Task={group_id:string;name:string;day:string;title:string;status:string;checklist:string};
export type Photo={id:number;group_id:string;day:string;created:number};
const time=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'});

export function TaskPhotos({task,photos,canUpload,upload}:{
  task:Task;photos:Photo[];canUpload:boolean;upload:(body:object)=>Promise<unknown>
}) {
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  return <div>
    <h3>Foto pekerjaan</h3>
    {photos.map(photo=><p key={photo.id}>
      <a href={'/api/homestay/photos/'+photo.id} target="_blank" rel="noreferrer">
        <img className="task-photo" src={'/api/homestay/photos/'+photo.id} loading="lazy" alt={'Dokumentasi '+task.title+' · '+time.format(photo.created)}/>
      </a>
    </p>)}
    {!photos.length && <p>Belum ada foto.</p>}
    {canUpload && photos.length<5 && <form onSubmit={async event=>{
      event.preventDefault();
      const form=event.currentTarget;
      const file=new FormData(form).get('photo');
      if (!(file instanceof File) || !file.size || file.size>2*1024*1024) {
        setMessage('Pilih JPEG atau PNG hingga 2 MiB.');return;
      }
      setBusy(true);
      try {
        const encoded=await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(String(reader.result).split(',')[1]);
          reader.onerror=()=>reject(new Error('Foto gagal dibaca.'));
          reader.readAsDataURL(file);
        });
        await upload({group:task.group_id,day:task.day,mime:file.type,encoded});
        form.reset();
        setMessage('Foto tersimpan.');
      } catch(error){setMessage((error as Error).message);}
      finally{setBusy(false);}
    }}>
      <label>Foto JPEG atau PNG<input name="photo" type="file" accept="image/jpeg,image/png" required/></label>
      <button disabled={busy}>Unggah foto</button>
    </form>}
    {message && <p role="status">{message}</p>}
  </div>;
}
