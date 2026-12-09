import React from 'react';
export type Account={username:string;role:'operator'|'viewer';group_id:string;enabled:number;grants:{group_id:string;permission:string}[]};
const rights=[
  ['homestay.read','Lihat tugas dan foto'],
  ['homestay.write','Lihat dan unggah foto'],
  ['reminders.read','Lihat pengingat'],
  ['reminders.write','Lihat dan ubah status pengingat']
];
export function Accounts({users,groups,busy,mutate}:{
  users:Account[];groups:{id:string;name:string;active:number}[];busy:boolean;
  mutate:(path:string,body:object,message:string)=>Promise<void>
}) {
  return <section className="panel">
    <h2>Akun staf Homestay</h2>
    <p>Viewer dapat melihat tugas dan foto. Operator juga dapat mengunggah foto. Peran awal berlaku untuk satu grup aktif.</p>
    <p>Untuk memberi akses Administrator, buat akun staf, lalu buka <strong>Atur izin Administrator</strong> pada akun tersebut. Pilih grup dan izin modul yang diperlukan.</p>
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
      <label>Peran awal<select name="role"><option value="viewer">Viewer</option><option value="operator">Operator</option></select></label>
      <button className="primary" disabled={busy}>Buat akun staf</button>
    </form>}
    <ul className="rows">{users.map(user=><li key={user.username}><div><strong>{user.username}</strong>
      <span>{user.grants.length?'Administrator':user.role} · {user.enabled?'Aktif':'Nonaktif'}</span>
      <details><summary>Atur izin Administrator</summary>
        <p>Perubahan ini mengganti seluruh delegasi akun. Izin yang dipilih berlaku untuk grup yang dipilih.</p>
        <form onSubmit={event=>{
          event.preventDefault();
          const selection=new FormData(event.currentTarget);
          void mutate('account/grants',{username:user.username,groups:selection.getAll('group'),permissions:selection.getAll('permission')},'Izin Administrator disimpan.');
        }}>
          <fieldset><legend>Grup aktif</legend>{groups.filter(group=>group.active).map(group=><label className="check" key={group.id}>
            <input name="group" type="checkbox" value={group.id} defaultChecked={user.grants.some(grant=>grant.group_id===group.id)}/>{group.name}
          </label>)}</fieldset>
          <fieldset><legend>Izin modul</legend>{rights.map(([value,label])=><label className="check" key={value}>
            <input name="permission" type="checkbox" value={value} defaultChecked={user.grants.some(grant=>grant.permission===value)}/>{label}
          </label>)}</fieldset>
          <button disabled={busy}>Simpan izin</button>
        </form>
      </details></div>
      <button disabled={busy} onClick={()=>void mutate('account/status',{username:user.username,enabled:!user.enabled},'Status akun diperbarui.')}>{user.enabled?'Nonaktifkan':'Aktifkan'}</button></li>)}</ul>
  </section>;
}
