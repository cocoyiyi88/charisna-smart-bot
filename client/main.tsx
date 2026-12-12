import { version } from '../package.json';
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { RemoteAccess, type DashboardNetwork } from './remote-access';
import { Calendar } from './calendar';
import { fileBase64 } from './file-reader';
import { Templates, type Template } from './templates';
import { Homestay } from './homestay';
import { Accounts, type Account } from './accounts';
import { TaskPhotos, type Photo, type Task } from './task-photos';

type Group = {id:string; name:string; active:number};
type Reminder = {id:number; title:string; group_id:string; group_name:string; message:string; attachmentName?:string|null; next_at:number; repeat_days:number; dynamic:number; active:number};
type Dashboard = {
  templates:Template[];
  backupCatalog:{created:number;filename:string}[];
  accounts:Account[]; photos:Photo[];
  diagnostics:{mode:string;provider:string;data:string;database:string;schema:number;pairingOnly?:boolean;sendAllowed?:boolean};
  mock:boolean; homestay:{group_id:string;name:string;paused:number;members?:{sender:string;owner:number}[]}[]; tasks:{group_id:string;name:string;day:string;title:string;status:string;checklist:string}[]; holidays:{group_id:string;day:string}[]; network?:DashboardNetwork|null; networkError?:string;
  whatsapp:string; qr:string|null; lastConnected:number|null; groups:Group[]; reminders:Reminder[];
  queue:{id:number; title:string; due_at:number; group_name:string; status:string}[];
  audit:{id:number; time:number; action:string; target:string}[];
  stats:{uptime:number; ram:number; totalRam:number; lastBackup?:number; heartbeat:number; cpu:number|null; storage:{free:number;total:number}|null; workerRss:number};
};
type Session = {mode:string;setup:boolean; signedIn:boolean; name:string|null;role?:'owner'|'operator'|'viewer'|'administrator'};
const connection:Record<string,string> = {connected:'Terhubung', disconnected:'Terputus', connecting:'Menghubungkan', reconnecting:'Menyambungkan ulang', qr:'Pindai QR', authentication:'Perlu login ulang', error:'Gangguan'};
const queueStatus:Record<string,string> = {waiting:'Dalam antrean', sending:'Mengirim', sent:'Terkirim', uncertain:'Perlu diperiksa', missed:'Terlewat', cancelled:'Dibatalkan'};
const time = new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'});
const inputTime = (epoch:number) => new Date(epoch+25_200_000).toISOString().slice(0,16);
const pages = ['Ringkasan','WhatsApp','Grup','Pengingat','Kalender','Template','Homestay','Riwayat','Akun','Sistem'];
async function request<T>(path:string, body?:object):Promise<T> {
  const response = await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);
  const data=await response.json();
  if (!response.ok) throw new Error(data.error || 'Gagal memuat data.');
  return data;
}
function App() {
  const [session,setSession]=useState<Session>();
  const [data,setData]=useState<Dashboard>();
  const [page,setPage]=useState('Ringkasan');
  const [dark,setDark]=useState(()=>localStorage.getItem('theme')==='dark');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [query,setQuery]=useState('');
  const [groupFilter,setGroupFilter]=useState('');
  const [ack,setAck]=useState(false);
  const [menu,setMenu]=useState(false);
  const [editing,setEditing]=useState<Reminder|null>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const errorRef=useRef<HTMLParagraphElement>(null);
  useEffect(()=>{ document.documentElement.dataset.theme=dark?'dark':'light'; localStorage.setItem('theme',dark?'dark':'light'); },[dark]);
  async function check() { setSession(await request<Session>('session')); }
  useEffect(()=>{ void check().catch(e=>setError(e.message)); },[]);
  async function refresh() { setData(await request<Dashboard>('dashboard')); }
  useEffect(()=>{
    if (!session?.signedIn || session.role!=='owner') return;
    let closed=false;
    async function poll() {
      try {
        const snapshot=await request<Dashboard>('dashboard');
        if (!closed) setData(snapshot);
      } catch (e) {
        if (!closed) {
          setError((e as Error).message);
          void check().catch(()=>{});
        }
      }
    }
    void poll();
    const timer=setInterval(poll,3500);
    return ()=>{ closed=true; clearInterval(timer); };
  },[session?.signedIn,session?.role]);
  useEffect(()=>{ if (error) errorRef.current?.focus(); },[error]);
  async function perform(operation:()=>Promise<unknown>, success='') {
    setBusy(true); setError(''); setNotice('');
    try { await operation(); if (success) setNotice(success); }
    catch (e) { setError((e as Error).message); }
    finally {setBusy(false);}
  }
  function mutate(path:string,body:object,message:string) {
    return perform(async()=>{await request(path,body); await refresh();},message);
  }
  function navigate(next:string) { setPage(next); setMenu(false); setQuery(''); setError(''); setNotice(''); }
  function openReminder(item:Reminder|null) { setEditing(item); dialog.current?.showModal(); }
  const activeGroups=data?.groups.filter(g=>g.active) ?? [];
  const list=data?.reminders.filter(r=>!groupFilter || r.group_id===groupFilter) ?? [];
  const upcoming=list.filter(r=>r.active && r.next_at>Date.now()).slice(0,6);
  const alert = error && <p ref={errorRef} tabIndex={-1} role="alert" className="alert">{error}</p>;
  if (!session?.signedIn) return <main className="entry"><section className="entry-panel">
    <div className="brand"><span className="mark">CS</span><strong>Charisna Smart Bot</strong></div>
    {session && <p className="muted">{session.mode==='mock'?'Mode pengujian · Mock':'Data produksi'}</p>}
    <h1>{!session?'Memuat sesi':session.setup?'Buat akun owner':'Masuk ke dashboard'}</h1>{alert}
    {session ? <form onSubmit={event=>{
      event.preventDefault();
      const values=Object.fromEntries(new FormData(event.currentTarget));
      void perform(async()=>{await request(session.setup?'setup':'login',values); await check();});
    }}>
      {session.setup ? <label>Nama owner<input name="name" required maxLength={60} autoComplete="username"/></label> :
        <label>Nama pengguna<input name="username" autoComplete="username" defaultValue="owner" required/></label>}
      <label>Kata sandi<input type="password" name="password" required minLength={session.setup?12:undefined} maxLength={128} autoComplete={session.setup?'new-password':'current-password'}/></label>
      {session.setup && <p className="muted">Gunakan minimal 12 karakter.</p>}
      <button className="primary" disabled={busy}>{busy?'Memproses…':session.setup?'Buat akun':'Masuk'}</button>
    </form> : error && <button onClick={()=>void perform(check)}>Coba lagi</button>}
  </section></main>;

  if (session.role!=='owner') return <StaffWorkspace session={session} logout={async()=>{
    await request('logout',{});setData(undefined);await check();
  }}/>;

  return <div className="app">
    <aside className={menu?'sidebar open':'sidebar'} id="navigation">
      <div className="brand"><span className="mark">CS</span><div><strong>Charisna</strong><span>Smart Bot</span></div></div>
      <nav aria-label="Navigasi utama">{pages.map(label=><button key={label} aria-current={page===label?'page':undefined} onClick={()=>navigate(label)}>{label}</button>)}</nav>
      <div className="sidebar-foot">Server lokal <span>v{version}</span></div>
    </aside>
    <div className="workspace">
      <header><div className="header-start"><button className="mobile-menu" aria-controls="navigation" aria-expanded={menu} onClick={()=>setMenu(!menu)}>Menu</button><span>Charisna Smart Bot</span></div><div className="header-actions"><button aria-pressed={dark} onClick={()=>setDark(!dark)}>{dark?'Mode terang':'Mode gelap'}</button><button disabled={busy} onClick={()=>void perform(async()=>{await request('logout',{});setData(undefined);await check();})}>Keluar</button></div></header>
      <main><div className="heading"><div><p className="eyebrow">{session.mode==='mock'?'Pengujian · Mock':'Produksi'} · WIB{data?.diagnostics.pairingOnly?' · Pairing Only — Pengiriman Diblokir':''}</p><h1>{page}</h1></div>
        {['Ringkasan','Pengingat'].includes(page) && <button className="primary" onClick={()=>activeGroups.length?openReminder(null):navigate('Grup')}>{activeGroups.length?'Tambah pengingat':'Kelola grup'}</button>}
      </div>{alert}{notice && <p role="status" className="notice">{notice}</p>}
      {!data ? <p role="status">Memuat dashboard…</p> : <>
      {page==='Ringkasan' && <div className="overview">
        <section className="panel"><div className="section-head"><h2>Jadwal berikutnya</h2><span className="muted">WIB</span></div>
        <GroupFilter groups={data.groups} value={groupFilter} change={setGroupFilter}/>
        {upcoming.length ? <ul className="rows">{upcoming.map(item=><li key={item.id}><div><strong>{item.title}</strong><span>{item.group_name}</span></div><time>{time.format(item.next_at)}</time></li>)}</ul> :
          <div className="empty"><strong>Belum ada jadwal aktif mendatang</strong><p>{activeGroups.length?'Buat pengingat dan aktifkan saat siap.':'Hubungkan WhatsApp dan aktifkan grup tujuan.'}</p></div>}
        <button onClick={()=>navigate('Pengingat')}>Lihat pengingat</button></section>
        <section className="panel"><div className="section-head"><h2>Status layanan</h2></div>
        <dl><div><dt>Bot</dt><dd><span className="status good">Berjalan</span></dd></div><div><dt>WhatsApp</dt><dd><span className={'status '+(data.whatsapp==='connected'?'good':'warn')}>{connection[data.whatsapp]}</span></dd></div><div><dt>Mode pengiriman</dt><dd><span className={'status '+(data.diagnostics.pairingOnly?'warn':data.diagnostics.sendAllowed?'good':'warn')}>{data.diagnostics.pairingOnly?'Pairing Only — Pengiriman Diblokir':data.diagnostics.sendAllowed?'Aktif':'Dijeda'}</span></dd></div><div><dt>Grup aktif</dt><dd>{activeGroups.length}</dd></div><div><dt>Backup terakhir</dt><dd>{data.stats.lastBackup?time.format(data.stats.lastBackup):'Belum tercatat'}</dd></div></dl>
        <button onClick={()=>navigate('WhatsApp')}>Buka koneksi WhatsApp</button></section>
      </div>}
      {page==='WhatsApp' && <section className="panel narrow"><div className="section-head"><h2>{data.mock?'Koneksi WhatsApp (mock)':'Koneksi WhatsApp'}</h2><span className={'status '+(data.whatsapp==='connected'?'good':'warn')}>{connection[data.whatsapp]}</span></div>
        {data.diagnostics.pairingOnly && <p role="status" className="notice">Pairing Only — Pengiriman Diblokir. QR pairing dan sinkronisasi grup diizinkan; scheduler, antrean keluar, dan balasan otomatis diblokir.</p>}
        {data.lastConnected && <p>Terakhir terhubung {time.format(data.lastConnected)} WIB</p>}
        {data.network?.mode==='tailscale' && data.whatsapp!=='connected' ? <p>Buka dashboard lokal di laptop server untuk menautkan WhatsApp.</p> :
        data.qr ? <div><img className="qr" src={data.qr} alt="Kode QR untuk menghubungkan bot WhatsApp"/><p>Buka WhatsApp di ponsel, pilih Perangkat tertaut, lalu pindai kode ini.</p></div> :
        data.diagnostics.provider==='disabled' ? <p>Provider WhatsApp dijeda sampai Owner menyetujui pengaktifan.</p> : data.whatsapp==='connected' ? <button className="primary" onClick={()=>navigate('Grup')}>Kelola grup</button> : <>
          {data.mock ? <p>Mode simulasi memakai grup uji lokal tanpa koneksi ke WhatsApp.</p> : <p>Koneksi memakai provider tidak resmi. WhatsApp dapat membatasi atau memblokir akun yang tertaut.</p>}
          <label className="check"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/>Saya memahami risiko koneksi.</label>
          <button className="primary" disabled={busy||!ack||['connecting','reconnecting'].includes(data.whatsapp)} onClick={()=>void mutate('connect',{acknowledge:true},'Permintaan koneksi diproses.')}>Hubungkan WhatsApp</button>
        </>}
      </section>}
      {page==='Grup' && <section className="panel"><div className="section-head"><h2>Grup WhatsApp</h2><button className="primary" disabled={busy||data.whatsapp!=='connected'} onClick={()=>void mutate('sync',{},'Daftar grup diperbarui.')}>Sinkronkan grup</button></div>
      {data.whatsapp!=='connected' && <p className="muted">Hubungkan WhatsApp untuk menyinkronkan grup.</p>}
      <label className="filter">Cari grup<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <ul className="rows">{data.groups.filter(g=>g.name.toLowerCase().includes(query.toLowerCase())).map(g=><li key={g.id}><div><strong>{g.name}</strong><span>{g.active?'Aktif':'Nonaktif'}</span></div>
        <button disabled={busy} aria-label={(g.active?'Nonaktifkan ':'Aktifkan ')+g.name} onClick={()=>void mutate('group',{id:g.id,active:!g.active},'Status grup diperbarui.')}>{g.active?'Nonaktifkan':'Aktifkan'}</button></li>)}</ul>
      {!data.groups.length && <p className="empty">Belum ada grup tersinkron.</p>}</section>}
      {page==='Pengingat' && <section className="panel"><div className="section-head"><h2>Daftar pengingat</h2></div>
      <GroupFilter groups={data.groups} value={groupFilter} change={setGroupFilter}/>
      {list.length ? <ul className="rows">{list.map(r=><li key={r.id}><div><strong>{r.title}</strong><span>{r.group_name} · {time.format(r.next_at)} WIB · {r.active?'Aktif':'Nonaktif'}</span></div>
        <div className="row-actions"><button onClick={()=>openReminder(r)}>Edit</button><button disabled={busy} onClick={()=>void mutate('reminder/status',{id:r.id,active:!r.active},'Status pengingat diperbarui.')}>{r.active?'Nonaktifkan':'Aktifkan'}</button></div>
      </li>)}</ul>:<p className="empty">Belum ada pengingat pada pilihan ini.</p>}</section>}
      {page==='Kalender' && <Calendar reminders={data.reminders} groups={data.groups}/>}
      {page==='Template' && <Templates templates={data.templates} busy={busy} mutate={mutate}/>}
      {page==='Homestay' && <Homestay groups={data.groups} modules={data.homestay} tasks={data.tasks} holidays={data.holidays}
        photos={data.photos} upload={async body=>{await request('homestay/photo',body);await refresh();}} busy={busy} mutate={mutate}/>}
      {page==='Akun' && <Accounts users={data.accounts} groups={data.groups} busy={busy} mutate={mutate}/>}
      {page==='Riwayat' && <div className="overview"><section className="panel"><h2>Pengiriman</h2>
        {data.queue.length ? <ul className="rows">{data.queue.map(q=><li key={q.id}><div><strong>{q.title}</strong><span>{q.group_name} · {time.format(q.due_at)} WIB</span></div><span className="status">{queueStatus[q.status]}</span></li>)}</ul>:<p className="empty">Belum ada pengiriman tercatat.</p>}</section>
      <section className="panel"><h2>Aktivitas</h2><ul className="rows">{data.audit.map(a=><li key={a.id}><div><strong>{a.action}</strong><span>{time.format(a.time)} WIB</span></div></li>)}</ul></section></div>}
      {page==='Sistem' && <section className="panel narrow"><h2>Server lokal</h2><p>Versi v{version} · <a href="https://github.com/cocoyiyi88/charisna-smart-bot/releases" target="_blank" rel="noreferrer">Periksa rilis GitHub</a></p><dl><div><dt>Uptime bot</dt><dd>{Math.floor(data.stats.uptime/60)} menit</dd></div><div><dt>RAM laptop</dt><dd>{(data.stats.ram/1073741824).toFixed(1)} / {(data.stats.totalRam/1073741824).toFixed(1)} GiB</dd></div><div><dt>RAM worker</dt><dd>{Math.round(data.stats.workerRss/1048576)} MiB</dd></div><div><dt>CPU worker</dt><dd>{data.stats.cpu===null?'Mengukur…':data.stats.cpu.toFixed(1)+'% dari satu inti'}</dd></div><div><dt>Disk data</dt><dd>{data.stats.storage ? (data.stats.storage.free/1073741824).toFixed(1)+' / '+(data.stats.storage.total/1073741824).toFixed(1)+' GiB tersedia' : 'Tidak tersedia'}</dd></div><div><dt>Mode WhatsApp</dt><dd>{data.diagnostics.pairingOnly?'Pairing Only — Pengiriman Diblokir':data.diagnostics.provider}</dd></div><div><dt>Database</dt><dd>SQLite · skema {data.diagnostics.schema}</dd></div><div><dt>Folder data</dt><dd>{data.diagnostics.data}</dd></div><div><dt>File database</dt><dd>{data.diagnostics.database}</dd></div><div><dt>Heartbeat</dt><dd>{time.format(data.stats.heartbeat)} WIB</dd></div><div><dt>Backup terakhir</dt><dd>{data.stats.lastBackup?time.format(data.stats.lastBackup):'Belum tercatat'}</dd></div></dl>
      <RemoteAccess network={data.network} error={data.networkError}/><div className="row-actions"><a href="/api/export?format=csv" download>Export CSV</a><a href="/api/export?format=json" download>Export JSON</a></div><button className="primary" disabled={busy} onClick={()=>void mutate('backup',{},'Backup database dibuat.')}>Buat backup</button><BackupCatalog items={data.backupCatalog} refreshed={refresh}/>{window.location.hostname==='127.0.0.1' && <Maintenance/>}</section>}
      </>}
      </main>
    </div>
    <dialog ref={dialog} aria-labelledby="reminder-title"><h2 id="reminder-title">{editing?'Edit pengingat':'Tambah pengingat'}</h2>
      <ReminderForm key={editing?.id ?? 'new'} editing={editing} groups={activeGroups} templates={data?.templates ?? []} close={()=>dialog.current?.close()} done={async()=>{dialog.current?.close();setNotice('Pengingat disimpan nonaktif.');await refresh();navigate('Pengingat');}}/>
    </dialog>
  </div>;
}
function Maintenance() {
  const dialog=useRef<HTMLDialogElement>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [backup,setBackup]=useState<number>();
  return <section>
    <h3>Pemeliharaan</h3>
    {backup && <p role="status">Backup {time.format(backup)} WIB dibuat. Worker dihentikan. Keluar dari dashboard sebelum memasang pembaruan.</p>}
    <button disabled={!!backup} onClick={()=>{setError('');dialog.current?.showModal();}}>Backup dan hentikan worker</button>
    <dialog ref={dialog} aria-labelledby="maintenance-title" onCancel={event=>{if(busy)event.preventDefault();}}>
      <h3 id="maintenance-title">Hentikan worker untuk pembaruan</h3>
      <p>Aplikasi membuat backup sebelum menutup worker. Jadwal berhenti sampai aplikasi dijalankan lagi.</p>
      <form onSubmit={async event=>{
        event.preventDefault();
        const form=event.currentTarget;
        const values=Object.fromEntries(new FormData(form));
        setBusy(true);setError('');
        try {
          const result=await request<{backup:number}>('system/maintenance',values);
          setBackup(result.backup);form.reset();dialog.current?.close();
        } catch(e){setError((e as Error).message);}
        finally {setBusy(false);}
      }}>
        {error && <p role="alert">{error}</p>}
        <label>Ketik HENTIKAN<input name="confirm" required pattern="HENTIKAN"/></label>
        <label>Kata sandi Owner<input name="password" type="password" required autoComplete="current-password"/></label>
        <div className="row-actions"><button type="button" autoFocus disabled={busy} onClick={()=>{dialog.current?.querySelector('form')?.reset();dialog.current?.close();}}>Batal</button>
        <button className="primary" disabled={busy}>{busy?'Membuat backup…':'Konfirmasi penghentian'}</button></div>
      </form>
    </dialog>
  </section>;
}
function StaffWorkspace({session,logout}:{session:Session;logout:()=>Promise<void>}) {
  const [workspace,setWorkspace]=useState<{tasks:(Task & {canUpload:boolean})[];photos:Photo[];reminders:(Reminder & {canEdit:boolean})[]}>();
  const [error,setError]=useState('');
  async function reload() {
    setWorkspace(await request('workspace'));
  }
  useEffect(()=>{void reload().catch(e=>setError(e.message));},[]);
  return <main>
    <h1>Ruang kerja Homestay</h1>
    <p>{session.name} · {session.role}</p>
    <button onClick={()=>void logout().catch(e=>setError(e.message))}>Keluar</button>
    <button onClick={()=>void reload().catch(e=>setError(e.message))}>Muat ulang</button>
    {error && <p role="alert">{error}</p>}
    {!!workspace?.reminders.length && <section className="panel"><h2>Pengingat grup</h2>
      <ul className="rows">{workspace.reminders.map(item=><li key={item.id}>
        <div><strong>{item.title}</strong><span>{item.group_name} · {time.format(item.next_at)} WIB</span></div>
        {item.canEdit && <button onClick={()=>void (async()=>{
          await request('workspace/reminder/status',{id:item.id,active:!item.active});
          await reload();
        })().catch(e=>setError(e.message))}>{item.active?'Nonaktifkan':'Aktifkan'}</button>}
      </li>)}</ul>
    </section>}
    {workspace && !workspace.tasks.length && <p>Belum ada tugas.</p>}
    {workspace?.tasks.map(task=><section className="panel" key={task.group_id+task.day}>
      <h2>{task.title}</h2><p>{task.name} · {task.day} · {task.status}</p>
      <ol>{(JSON.parse(task.checklist) as string[]).map(item=><li key={item}>{item}</li>)}</ol>
      <TaskPhotos task={task} photos={workspace.photos.filter(photo=>photo.group_id===task.group_id && photo.day===task.day)}
        canUpload={task.canUpload} upload={async body=>{await request('homestay/photo',body);await reload();}}/>
    </section>)}
  </main>;
}
function BackupCatalog({items,refreshed}:{items:{created:number;filename:string}[];refreshed:()=>Promise<void>}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [restoreError,setRestoreError]=useState('');
  const [checked,setChecked]=useState<{created:number;integrity:string;schema?:number;bytes?:number}>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function verify(created:number) {
    setBusy(true);setError('');setChecked(undefined);
    try {setChecked(await request('backup/inspect',{created}));}
    catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  return <section>
    <h3>Riwayat backup</h3>
    {!items.length && <p>Belum ada backup tercatat.</p>}
    {error && <p role="alert">{error}</p>}
    <ul className="rows">{items.map(item=><li key={item.created}>
      <div><strong>{time.format(item.created)} WIB</strong><span>{item.filename}</span>
        {checked?.created===item.created && <span role="status">{checked.integrity==='ok'?
          'Integritas SQLite lulus · skema '+checked.schema+' · '+Number(checked.bytes).toLocaleString('id-ID')+' byte':
          checked.integrity==='missing'?'File backup tidak ditemukan.':'Pemeriksaan integritas gagal.'}</span>}
      </div>
      <div className="row-actions">
        <button onClick={()=>void verify(item.created)} disabled={busy}>Periksa integritas</button>
        {checked?.created===item.created && checked.integrity==='ok' && window.location.hostname==='127.0.0.1' &&
          <button onClick={()=>{setRestoreError('');dialog.current?.showModal();}} disabled={busy}>Pulihkan</button>}
      </div>
    </li>)}</ul>
    <dialog ref={dialog} aria-labelledby="restore-title" onCancel={event=>{if (busy) event.preventDefault();}}>
      <h3 id="restore-title">Pulihkan backup</h3>
      <p>Grup, jadwal, dan tugas aktif akan diganti. Backup pengaman dibuat lebih dahulu. Jadwal hasil pemulihan dijeda. Akun dan sesi WhatsApp tetap pada profil ini.</p>
      <form onSubmit={async event=>{
        event.preventDefault();
        const form=event.currentTarget;
        const values=Object.fromEntries(new FormData(form));
        setBusy(true);setRestoreError('');
        try {
          await request('backup/restore',{...values,created:checked?.created});
          form.reset();dialog.current?.close();setChecked(undefined);await refreshed();
        } catch(error){setRestoreError((error as Error).message);}
        finally{setBusy(false);}
      }}>
        {restoreError && <p role="alert">{restoreError}</p>}
        <label>Ketik PULIHKAN<input name="confirm" required pattern="PULIHKAN" autoComplete="off"/></label>
        <label>Kata sandi Owner<input name="password" type="password" required autoComplete="current-password"/></label>
        <div className="row-actions">
          <button type="button" autoFocus disabled={busy} onClick={()=>{dialog.current?.querySelector('form')?.reset();dialog.current?.close();}}>Batal</button>
          <button className="primary" disabled={busy}>{busy?'Memulihkan…':'Pulihkan backup'}</button>
        </div>
      </form>
    </dialog>
  </section>;
}
function GroupFilter({groups,value,change}:{groups:Group[];value:string;change:(value:string)=>void}) {
  return <label className="filter">Grup<select value={value} onChange={e=>change(e.target.value)}><option value="">Semua grup</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>;
}
function ReminderForm({editing,groups,templates,close,done}:{editing:Reminder|null;groups:Group[];templates:Template[];close:()=>void;done:()=>Promise<void>}) {
  const [message,setMessage]=useState(editing?.message ?? '');
  const [dynamic,setDynamic]=useState(!!editing?.dynamic);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  return <form onSubmit={async event=>{
    event.preventDefault();
    const values=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError('');
    try {
      const {file,removeAttachment,...fields}=values;
      const attachment=file instanceof File && file.size?{mime:file.type,name:file.name,encoded:await fileBase64(file)}:undefined;
      await request('reminder',{...fields,dynamic,attachment,removeAttachment:removeAttachment==='on',id:editing?.id,next:Date.parse(String(values.when)+'+07:00')});
      event.currentTarget?.reset();
      setMessage('');
      await done();
    } catch(e) {setError((e as Error).message);}
    finally {setBusy(false);}
  }}>
    {error && <p role="alert" className="alert">{error}</p>}
    <label>Judul<input name="title" defaultValue={editing?.title} required maxLength={120}/></label>
    <label>Grup tujuan<select name="group" defaultValue={editing?.group_id ?? ''} required><option value="">Pilih grup aktif</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
    <div className="form-grid"><label>Waktu (WIB)<input type="datetime-local" name="when" defaultValue={editing?inputTime(editing.next_at):undefined} required/></label><label>Pengulangan<select name="days" defaultValue={editing?.repeat_days ?? 0}><option value="0">Sekali</option><option value="1">Harian</option><option value="7">Mingguan</option></select></label></div>
    {!!templates.length && <label>Salin dari template<select defaultValue="" onChange={event=>{
      const item=templates.find(template=>template.id===Number(event.target.value));
      if (item) {setMessage(item.message);setDynamic(true);}
    }}>
      <option value="">Pilih template</option>{templates.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}
    </select></label>}
    <label className="check"><input type="checkbox" checked={dynamic} onChange={event=>setDynamic(event.target.checked)}/>Isi variabel template saat dikirim</label>
    <label>Pesan<textarea name="message" value={message} onChange={e=>setMessage(e.target.value)} required maxLength={4000} rows={4}/></label>
    <label>Lampiran opsional JPEG, PNG atau PDF<input name="file" type="file" accept="image/jpeg,image/png,application/pdf"/></label>
    {editing?.attachmentName && <label className="check"><input name="removeAttachment" type="checkbox"/>Hapus lampiran {editing.attachmentName}</label>}
    {message && <details><summary>Pratinjau pesan</summary><p className="preview">{message}</p></details>}
    <div className="row-actions"><button type="button" onClick={close}>Batal</button><button className="primary" disabled={busy}>Simpan nonaktif</button></div>
  </form>;
}
createRoot(document.getElementById('app')!).render(<App/>);
