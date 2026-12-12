import React from 'react';
import { ExternalLink, PackageCheck, ShieldAlert } from 'lucide-react';
import type { Dashboard } from '../types';

export function UpdateCenterPage({
  version,
  data
}: {
  version: string;
  data: Dashboard;
}) {
  return (
    <div className="grid-2">
      <section className="panel">
        <div className="section-head">
          <h2><PackageCheck size={18} style={{ verticalAlign: 'text-bottom' }} /> Application Update Center</h2>
          <span className="status info">Manual Verified Update</span>
        </div>
        <dl className="kv">
          <div><dt>Versi aplikasi berjalan</dt><dd>v{version}</dd></div>
          <div><dt>Edisi</dt><dd>Command Center Edition</dd></div>
          <div><dt>Skema database</dt><dd>SQLite Skema {data.diagnostics.schema}</dd></div>
          <div><dt>Status penandatanganan</dt><dd>Unsigned Windows x64 (verifikasi SHA-256 wajib)</dd></div>
          <div><dt>Kebijakan auto-update</dt><dd>Dinonaktifkan demi keamanan keaslian artefak</dd></div>
        </dl>
        <div style={{ marginTop: 14 }}>
          <a
            href="https://github.com/cocoyiyi88/charisna-smart-bot/releases"
            target="_blank"
            rel="noreferrer"
            className="primary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8 }}
          >
            <ExternalLink size={15} /> Periksa Rilis GitHub
          </a>
        </div>
      </section>

      <section className="panel">
        <div className="section-head">
          <h2><ShieldAlert size={18} style={{ verticalAlign: 'text-bottom' }} /> Langkah Update & Rollback Aman</h2>
        </div>
        <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 8 }}>
          <li>Unduh installer & <code>SHA256SUMS.txt</code> resmi dari halaman Releases repositori.</li>
          <li>Verifikasi checksum dengan <code>./scripts/Verify-ReleaseAssets.ps1</code> sebelum mengeksekusi installer.</li>
          <li>Buka <strong>Backup &amp; Recovery</strong> → buat backup manual, lalu jalankan <strong>Backup &amp; hentikan worker</strong>.</li>
          <li>Pasang installer NSIS; seluruh akun, grup, jadwal, dan sesi WhatsApp tetap terjaga pada profil produksi.</li>
          <li>Jika perlu rollback, pastikan skema backup kompatibel sebelum memasang paket sebelumnya dan jalankan pemulihan dari snapshot sebelum upgrade.</li>
        </ol>
      </section>
    </div>
  );
}
