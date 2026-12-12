import React from 'react';
import { Blocks, CheckCircle2, Clock3, Settings2 } from 'lucide-react';
import type { Dashboard, PageId } from '../types';

export function IntegrationHubPage({
  data,
  onNavigate
}: {
  data: Dashboard;
  onNavigate: (page: PageId) => void;
}) {
  const homestayActive = data.homestay.filter(h => !h.paused).length;
  return (
    <>
      <section className="panel" style={{ marginBottom: 16 }}>
        <div className="section-head">
          <h2><Blocks size={18} style={{ verticalAlign: 'text-bottom' }} /> Integration Hub</h2>
          <span className="status info">Arsitektur modular & audit-safe</span>
        </div>
        <p className="sub">
          Menampilkan status integrasi ekosistem Charisna secara faktual. Modul eksternal hanya dinyatakan terhubung setelah API resmi, autentikasi, batas permission, dan audit trail tersedia.
        </p>
      </section>

      <div className="grid-3">
        <section className="panel">
          <div className="section-head">
            <h2>Charisna Homestay</h2>
            <span className="status good"><CheckCircle2 size={13} /> Connected</span>
          </div>
          <p className="sub">Modul internal aktif untuk checklist kebersihan, foto dokumentasi, dan perintah WhatsApp grup whitelist.</p>
          <dl className="kv">
            <div><dt>Grup Homestay aktif</dt><dd>{homestayActive} / {data.homestay.length}</dd></div>
            <div><dt>Tugas tercatat</dt><dd>{data.tasks.length}</dd></div>
            <div><dt>Audit & RBAC</dt><dd>Owner / Admin / Operator / Viewer</dd></div>
          </dl>
          <button type="button" className="primary" style={{ marginTop: 12 }} onClick={() => onNavigate('Homestay')}>
            Kelola Homestay
          </button>
        </section>

        <section className="panel">
          <div className="section-head">
            <h2>Charisna Money Management</h2>
            <span className="status warn"><Settings2 size={13} /> Not configured</span>
          </div>
          <p className="sub">Konektor untuk ringkasan tagihan/pembayaran dan pemicu automation keuangan berbasis izin grup.</p>
          <dl className="kv">
            <div><dt>Status API</dt><dd>Belum dikonfigurasi</dd></div>
            <div><dt>Batas akses</dt><dd>Read-only terisolasi per izin</dd></div>
            <div><dt>Trigger Automation</dt><dd>Siap untuk integration_event</dd></div>
          </dl>
          <button type="button" style={{ marginTop: 12 }} onClick={() => onNavigate('Automation')}>
            Lihat Trigger Automation
          </button>
        </section>

        <section className="panel">
          <div className="section-head">
            <h2>Bumi Makmur POS</h2>
            <span className="status accent"><Clock3 size={13} /> Coming later</span>
          </div>
          <p className="sub">Integrasi laporan penjualan harian & notifikasi operasional toko untuk fase lanjutan ekosistem Charisna.</p>
          <dl className="kv">
            <div><dt>Status API</dt><dd>Akan hadir</dd></div>
            <div><dt>Data dummy</dt><dd>Tidak digunakan</dd></div>
            <div><dt>Keamanan</dt><dd>Token terpisah & audit log</dd></div>
          </dl>
        </section>
      </div>
    </>
  );
}
