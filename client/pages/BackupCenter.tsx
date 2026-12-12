import React, { useRef, useState } from 'react';
import { Database, Download, ShieldAlert } from 'lucide-react';
import { formatBytes, request, wibDateTime } from '../api';
import type { Dashboard } from '../types';

export function BackupCenterPage({
  data,
  busy,
  mutate,
  refreshed
}: {
  data: Dashboard;
  busy: boolean;
  mutate: (path: string, body: object, message: string) => Promise<void>;
  refreshed: () => Promise<void>;
}) {
  const restoreDialog = useRef<HTMLDialogElement>(null);
  const maintDialog = useRef<HTMLDialogElement>(null);
  const [checked, setChecked] = useState<{ created: number; integrity: string; schema?: number; bytes?: number }>();
  const [inspectBusy, setInspectBusy] = useState(false);
  const [inspectError, setInspectError] = useState('');
  const [restoreError, setRestoreError] = useState('');
  const [maintError, setMaintError] = useState('');
  const [maintBusy, setMaintBusy] = useState(false);
  const [maintBackup, setMaintBackup] = useState<number>();
  const isLocal = window.location.hostname === '127.0.0.1';

  async function verifyBackup(created: number) {
    setInspectBusy(true);
    setInspectError('');
    setChecked(undefined);
    try {
      setChecked(await request('backup/inspect', { created }));
    } catch (e) {
      setInspectError((e as Error).message);
    } finally {
      setInspectBusy(false);
    }
  }

  return (
    <>
      <div className="grid-2">
        <section className="panel">
          <div className="section-head">
            <h2><Database size={18} style={{ verticalAlign: 'text-bottom' }} /> Backup & Recovery Center</h2>
            <button type="button" className="primary" disabled={busy} onClick={() => void mutate('backup', {}, 'Backup database dibuat.')}>
              Buat backup manual
            </button>
          </div>
          <dl className="kv">
            <div><dt>Backup terakhir</dt><dd>{data.stats.lastBackup ? `${wibDateTime.format(data.stats.lastBackup)} WIB` : 'Belum tercatat'}</dd></div>
            <div><dt>Total snapshot tercatat</dt><dd>{data.backupCatalog.length} file (maks 50 ditampilkan)</dd></div>
            <div><dt>Jadwal otomatis</dt><dd>Setiap 24 jam via SQLite Online Backup API</dd></div>
            <div><dt>Ukuran DB / WAL</dt><dd>{formatBytes(data.dbSizes?.dbBytes)} / {formatBytes(data.dbSizes?.walBytes)}</dd></div>
            <div><dt>Skema SQLite</dt><dd>Versi {data.diagnostics.schema}</dd></div>
          </dl>
          <div className="section-actions" style={{ marginTop: 14 }}>
            <a className="sm-btn" href="/api/export?format=csv" download style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '6px 10px' }}>
              <Download size={14} /> Export Homestay CSV
            </a>
            <a className="sm-btn" href="/api/export?format=json" download style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '6px 10px' }}>
              <Download size={14} /> Export Homestay JSON
            </a>
          </div>
        </section>

        <section className="panel">
          <div className="section-head">
            <h2><ShieldAlert size={18} style={{ verticalAlign: 'text-bottom' }} /> Prosedur Pemulihan & Pemeliharaan</h2>
          </div>
          <p className="sub">
            Pemulihan database otomatis membuat snapshot pengaman terlebih dahulu, menjaga akun & sesi WhatsApp profil aktif, serta menjeda jadwal hasil pemulihan agar tidak terjadi burst pengiriman.
          </p>
          {isLocal ? (
            <div style={{ marginTop: 12 }}>
              {maintBackup && (
                <p className="notice">Backup {wibDateTime.format(maintBackup)} WIB dibuat. Worker dihentikan dengan aman sebelum pembaruan.</p>
              )}
              <button type="button" className="danger-btn" disabled={!!maintBackup} onClick={() => { setMaintError(''); maintDialog.current?.showModal(); }}>
                Backup & hentikan worker (Pemeliharaan)
              </button>
            </div>
          ) : (
            <p className="muted">Tindakan pemulihan dan penghentian worker hanya diizinkan dari dashboard lokal (127.0.0.1).</p>
          )}
        </section>
      </div>

      <section className="panel">
        <div className="section-head">
          <h2>Riwayat & Verifikasi Snapshot</h2>
          <span className="muted">Periksa integritas sebelum restore</span>
        </div>
        {inspectError && <p className="alert">{inspectError}</p>}
        {data.backupCatalog.length ? (
          <ul className="rows">
            {data.backupCatalog.map(item => (
              <li key={item.created}>
                <div>
                  <strong>{wibDateTime.format(item.created)} WIB</strong>
                  <span className="sub">{item.filename}</span>
                  {checked?.created === item.created && (
                    <span className={`status ${checked.integrity === 'ok' ? 'good' : 'danger'}`} style={{ marginTop: 6 }}>
                      {checked.integrity === 'ok'
                        ? `Integritas OK · skema ${checked.schema} · ${formatBytes(checked.bytes)}`
                        : checked.integrity === 'missing'
                          ? 'File backup tidak ditemukan.'
                          : 'Pemeriksaan integritas gagal.'}
                    </span>
                  )}
                </div>
                <div className="row-actions">
                  <button type="button" className="sm-btn" disabled={busy || inspectBusy} onClick={() => void verifyBackup(item.created)}>
                    Periksa integritas
                  </button>
                  {checked?.created === item.created && checked.integrity === 'ok' && isLocal && (
                    <button
                      type="button"
                      className="primary sm-btn"
                      disabled={busy}
                      onClick={() => { setRestoreError(''); restoreDialog.current?.showModal(); }}
                    >
                      Pulihkan
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Belum ada backup tercatat.</p>
        )}
      </section>

      <dialog ref={restoreDialog} aria-labelledby="restore-modal-title" onCancel={event => { if (busy) event.preventDefault(); }}>
        <h2 id="restore-modal-title">Pulihkan Backup</h2>
        <p className="sub">Grup, jadwal, dan tugas aktif akan diganti. Backup pengaman dibuat lebih dahulu, dan seluruh jadwal hasil pemulihan otomatis dijeda.</p>
        <form onSubmit={async event => {
          event.preventDefault();
          const form = event.currentTarget;
          const values = Object.fromEntries(new FormData(form));
          setRestoreError('');
          try {
            await request('backup/restore', { ...values, created: checked?.created });
            form.reset();
            restoreDialog.current?.close();
            setChecked(undefined);
            await refreshed();
          } catch (error) {
            setRestoreError((error as Error).message);
          }
        }}>
          {restoreError && <p className="alert">{restoreError}</p>}
          <label>Ketik PULIHKAN<input name="confirm" required pattern="PULIHKAN" autoComplete="off" /></label>
          <label>Kata sandi Owner<input name="password" type="password" required autoComplete="current-password" /></label>
          <div className="row-actions">
            <button type="button" onClick={() => { restoreDialog.current?.querySelector('form')?.reset(); restoreDialog.current?.close(); }}>Batal</button>
            <button type="submit" className="primary">Pulihkan backup</button>
          </div>
        </form>
      </dialog>

      <dialog ref={maintDialog} aria-labelledby="maint-modal-title" onCancel={event => { if (maintBusy) event.preventDefault(); }}>
        <h2 id="maint-modal-title">Hentikan Worker untuk Pembaruan</h2>
        <p className="sub">Aplikasi membuat snapshot SQLite sebelum menghentikan worker secara bersih.</p>
        <form onSubmit={async event => {
          event.preventDefault();
          const form = event.currentTarget;
          const values = Object.fromEntries(new FormData(form));
          setMaintBusy(true);
          setMaintError('');
          try {
            const res = await request<{ backup: number }>('system/maintenance', values);
            setMaintBackup(res.backup);
            form.reset();
            maintDialog.current?.close();
          } catch (error) {
            setMaintError((error as Error).message);
          } finally {
            setMaintBusy(false);
          }
        }}>
          {maintError && <p className="alert">{maintError}</p>}
          <label>Ketik HENTIKAN<input name="confirm" required pattern="HENTIKAN" autoComplete="off" /></label>
          <label>Kata sandi Owner<input name="password" type="password" required autoComplete="current-password" /></label>
          <div className="row-actions">
            <button type="button" disabled={maintBusy} onClick={() => { maintDialog.current?.querySelector('form')?.reset(); maintDialog.current?.close(); }}>Batal</button>
            <button type="submit" className="danger-btn" disabled={maintBusy}>{maintBusy ? 'Membuat backup…' : 'Konfirmasi penghentian'}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
