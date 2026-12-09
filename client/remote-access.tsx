import React, { useRef, useState } from 'react';

export type DashboardNetwork={url:string;qr?:string;mode?:'tailscale';connected?:boolean};

export function RemoteAccess({network,error}:{network?:DashboardNetwork|null;error?:string}) {
  const field=useRef<HTMLInputElement>(null);
  const [notice,setNotice]=useState('');
  async function copy() {
    if (!network) return;
    try {
      await navigator.clipboard.writeText(network.url);
      setNotice('URL disalin.');
    } catch {
      field.current?.focus();
      field.current?.select();
      setNotice('Pilih dan salin URL secara manual.');
    }
  }
  return <section aria-labelledby="remote-access-title">
    <h3 id="remote-access-title">Akses perangkat lain</h3>
    {error && <p role="status">{error}</p>}
    {network ? <>
      <p>{network.mode==='tailscale' && network.connected?'Terhubung melalui Tailscale HTTPS.':'HTTPS privat dikonfigurasi.'}</p>
      <label>URL dashboard<input ref={field} type="url" readOnly value={network.url}/></label>
      <button onClick={()=>void copy()}>Salin URL</button>
      {notice && <p role="status">{notice}</p>}
      {network.qr && <img className="qr" src={network.qr} alt="Kode QR alamat dashboard"/>}
    </> : !error && <p>URL HTTPS privat belum tersedia pada sesi ini.</p>}
  </section>;
}
