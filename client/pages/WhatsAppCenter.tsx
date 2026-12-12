import React, { useState } from 'react';
import { PauseCircle, PlayCircle, RefreshCw, ShieldAlert, Smartphone, Users, Wifi } from 'lucide-react';
import { connectionLabel, wibDateTime } from '../api';
import type { Dashboard, PageId } from '../types';

export function WhatsAppCenterPage({
  data,
  busy,
  mutate,
  onNavigate
}: {
  data: Dashboard;
  busy: boolean;
  mutate: (path: string, body: object, message: string) => Promise<void>;
  onNavigate: (page: PageId) => void;
}) {
  const [ack, setAck] = useState(false);
  const [query, setQuery] = useState('');
  const isLocal = window.location.hostname === '127.0.0.1';
  const filteredGroups = data.groups.filter(g => g.name.toLowerCase().includes(query.trim().toLowerCase()));
  const events = data.whatsappMeta?.connectionEvents ?? [];

  return (
    <>
      {data.diagnostics.pairingOnly && (
        <div className="warn-banner" role="status">
          <strong>Pairing Only — Pengiriman Diblokir.</strong> QR pairing dan sinkronisasi grup aktif; seluruh pengiriman keluar dan balasan otomatis diblokir oleh backend.
        </div>
      )}
      {data.globalPause && (
        <div className="alert" role="status">
          <strong>Jeda Global Darurat Aktif.</strong> Scheduler, pengiriman otomatis, dan perintah WhatsApp ditahan sampai Owner mengaktifkannya kembali.
        </div>
      )}

      <div className="grid-2">
        <section className="panel">
          <div className="section-head">
            <h2><Smartphone size={18} style={{ verticalAlign: 'text-bottom' }} /> {data.mock ? 'WhatsApp Engine (Mock)' : 'WhatsApp Command Center'}</h2>
            <span className={`status ${data.whatsapp === 'connected' ? 'good' : 'warn'}`}>
              <span className="pulse-dot" /> {connectionLabel[data.whatsapp] || data.whatsapp}
            </span>
          </div>

          <dl className="kv">
            <div><dt>Mode pengiriman</dt><dd>{data.diagnostics.pairingOnly ? 'Pairing Only (Blokir Kirim)' : data.diagnostics.sendAllowed ? 'Live (Aktif)' : 'Dijeda (Disabled)'}</dd></div>
            <div><dt>Nomor bot (tersamarkan)</dt><dd>{data.whatsappMeta?.maskedNumber || (data.mock ? 'Mock Engine' : 'Belum tertaut')}</dd></div>
            <div><dt>Terakhir terhubung</dt><dd>{data.lastConnected ? `${wibDateTime.format(data.lastConnected)} WIB` : 'Belum tercatat'}</dd></div>
            <div><dt>Jumlah reconnect</dt><dd>{data.whatsappMeta?.reconnectCount ?? 0}</dd></div>
            <div><dt>Provider send calls</dt><dd>{data.diagnostics.providerSendCalls ?? 0}</dd></div>
            <div><dt>Kesehatan koneksi</dt><dd>{data.whatsapp === 'connected' ? 'Stabil' : 'Perlu perhatian'}</dd></div>
            <div><dt>Pencegahan duplikasi</dt><dd><span className="status good">Aktif (UNIQUE & idempotency)</span></dd></div>
          </dl>

          <div className="section-actions" style={{ marginTop: 14 }}>
            {isLocal && data.diagnostics.provider !== 'disabled' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void mutate('whatsapp/reconnect', {}, 'Permintaan sambung ulang WhatsApp dikirim.')}
              >
                <RefreshCw size={16} /> Sambung ulang
              </button>
            )}
            <button
              type="button"
              className={data.globalPause ? 'primary' : 'danger-btn'}
              disabled={busy}
              onClick={() => void mutate('global-pause', { paused: !data.globalPause }, data.globalPause ? 'Jeda global dimatikan.' : 'Jeda global pengiriman diaktifkan.')}
            >
              {data.globalPause ? <><PlayCircle size={16} /> Lanjutkan pengiriman</> : <><PauseCircle size={16} /> Jeda global darurat</>}
            </button>
            <button type="button" onClick={() => onNavigate('Keamanan')}>
              <ShieldAlert size={16} /> Izin grup & akun
            </button>
          </div>

          <div style={{ marginTop: 16 }}>
            {!isLocal && data.whatsapp !== 'connected' ? (
              <p className="muted">Penautan QR WhatsApp dibatasi hanya dari dashboard lokal laptop server (127.0.0.1).</p>
            ) : data.qr ? (
              <div>
                <img className="qr" src={data.qr} alt="Kode QR untuk menghubungkan bot WhatsApp" />
                <p className="muted">Buka WhatsApp di ponsel → Perangkat tertaut → pindai QR ini.</p>
              </div>
            ) : data.diagnostics.provider === 'disabled' ? (
              <p className="muted">Provider WhatsApp dijeda pada konfigurasi environment sampai Owner mengizinkan pairing atau live mode.</p>
            ) : data.whatsapp !== 'connected' ? (
              <div style={{ marginTop: 10 }}>
                {!data.mock && (
                  <p className="muted">Koneksi memakai library tidak resmi. Gunakan secara wajar hanya pada grup whitelist yang diizinkan.</p>
                )}
                <label className="check" style={{ marginBottom: 10 }}>
                  <input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} />
                  Saya memahami risiko koneksi dan aturan whitelist grup.
                </label>
                <button
                  type="button"
                  className="primary"
                  disabled={busy || !ack || ['connecting', 'reconnecting'].includes(data.whatsapp)}
                  onClick={() => void mutate('connect', { acknowledge: true }, 'Permintaan koneksi WhatsApp diproses.')}
                >
                  <Wifi size={16} /> Hubungkan WhatsApp
                </button>
              </div>
            ) : null}
          </div>
        </section>

        <section className="panel">
          <div className="section-head">
            <h2><Users size={18} style={{ verticalAlign: 'text-bottom' }} /> Whitelist & Daftar Grup</h2>
            <button
              type="button"
              className="primary sm-btn"
              disabled={busy || data.whatsapp !== 'connected'}
              onClick={() => void mutate('sync', {}, 'Daftar grup disinkronkan.')}
            >
              <RefreshCw size={14} /> Sinkronkan grup
            </button>
          </div>

          <label className="filter" style={{ marginBottom: 12 }}>
            Cari grup
            <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Filter nama grup…" />
          </label>

          {filteredGroups.length ? (
            <ul className="rows">
              {filteredGroups.map(g => (
                <li key={g.id}>
                  <div>
                    <strong>{g.name}</strong>
                    <span className="sub">{g.active ? 'Diizinkan menerima pesan & perintah' : 'Nonaktif (diblokir)'}</span>
                  </div>
                  <div className="row-actions">
                    <span className={`status ${g.active ? 'good' : 'warn'}`}>{g.active ? 'Aktif' : 'Nonaktif'}</span>
                    <button
                      type="button"
                      className="sm-btn"
                      disabled={busy}
                      aria-label={(g.active ? 'Nonaktifkan ' : 'Aktifkan ') + g.name}
                      onClick={() => void mutate('group', { id: g.id, active: !g.active }, 'Status grup diperbarui.')}
                    >
                      {g.active ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty">
              <strong>{data.groups.length ? 'Tidak ada grup yang cocok' : 'Belum ada grup tersinkron'}</strong>
              <p>Hubungkan WhatsApp lalu tekan Sinkronkan grup.</p>
            </div>
          )}
        </section>
      </div>

      <section className="panel">
        <div className="section-head">
          <h2>Riwayat Perubahan Koneksi</h2>
          <span className="muted">Maksimum 50 transisi sesi berjalan</span>
        </div>
        {events.length ? (
          <ul className="rows">
            {events.map((ev, idx) => (
              <li key={`${ev.time}:${idx}`}>
                <div>
                  <strong>{connectionLabel[ev.status] || ev.status}</strong>
                  <span className="sub">{ev.detail || 'Perubahan status socket'}</span>
                </div>
                <time>{wibDateTime.format(ev.time)} WIB</time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Belum ada perubahan status koneksi tercatat pada siklus worker ini.</p>
        )}
      </section>
    </>
  );
}
