import React from 'react';
export type Account={username:string;role:'operator'|'viewer';group_id:string;enabled:number};
export function Accounts({users,groups,busy,mutate}:{
  users:Account[];groups:{id:string;name:string;active:number}[];busy:boolean;
  mutate:(path:string,body:object,message:string)=>Promise<void>
}) {
  return <section className="panel">
    <h2>Akun staf Homestay</h2>
    <p>Operator bisa mengunggah foto tugas. Viewer hanya bisa melihat. Akses setiap akun dibatasi ke satu grup aktif.</p>
    {groups.some(group=>group.active) && <form onSubmit={event=>{
      event.preventDefault();
      const form=event.currentTarget;
      const values=Object.fromEntries(new FormData(form));
      form.reset();
      void mutate('account',values,'Akun staf dibuat.');
    }}>
      <label>Nama pengguna<input name="username" required minLength={3} maxLength={60} autoComplete="off"/></label>
      <label>Kata sandi awal<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label>
      <label>Grup<select name="group" required>{groups.filter(group=>group.active).map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</select></label>
      <label>Peran<select name="role"><option value="viewer">Viewer</option><option value="operator">Operator</option></select></label>
      <button className="primary" disabled={busy}>Buat akun staf</button>
    </form>}
    <ul className="rows">{users.map(user=><li key={user.username}><span>{user.username} · {user.role} · {groups.find(group=>group.id===user.group_id)?.name || 'Grup tidak tersedia'}</span>
      <button disabled={busy} onClick={()=>void mutate('account/status',{username:user.username,enabled:!user.enabled},'Status akun diperbarui.')}>{user.enabled?'Nonaktifkan':'Aktifkan'}</button></li>)}</ul>
  </section>;
}
