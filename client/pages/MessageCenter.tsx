import React, { useRef, useState } from 'react';
import { Download, Mail, RotateCcw } from 'lucide-react';
import { queueStatusLabel, wibDateTime } from '../api';
import type { Group, HomestayQueueItem, QueueItem, Reminder } from '../types';

export function MessageCenterPage({
  queue,
  homestayQueue,
  reminders,
  groups,
  busy,
  mutate
}: {
  queue: QueueItem[];
  homestayQueue: HomestayQueueItem[];
  reminders: Reminder[];
  groups: Group[];
  busy: boolean;
  mutate: (path: string, body: object, message: string) => Promise<void>;
}) {
  const [category, setCategory] = useState<'all' | 'scheduled' | 'waiting' | 'sending' | 'sent' | 'failed' | 'missed' | 'cancelled' | 'uncertain'>('all');
  const [groupFilter, setGroupFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [search, setSearch] = useState('');
  const [previewItem, setPreviewItem] = useState<QueueItem | null>(null);
  const [uncertainTarget, setUncertainTarget] = useState<QueueItem | null>(null);
  const uncertainDialog = useRef<HTMLDialogElement>(null);

  const scheduledRows = reminders.filter(r => r.active && (!groupFilter || r.group_id === groupFilter));

  const filteredQueue = queue.filter(q => {
    if (groupFilter && q.group_id !== groupFilter) return false;
    if (dateFilter) {
      const wibDay = new Date(q.due_at + 25_200_000).toISOString().slice(0, 10);
      if (wibDay !== dateFilter) return false;
    }
    if (search.trim()) {
      const s = search.trim().toLowerCase();
      if (!q.title.toLowerCase().includes(s) && !q.group_name.toLowerCase().includes(s) && !q.message.toLowerCase().includes(s)) {
        return false;
      }
    }
    if (category === 'all') return true;
    if (category === 'failed') return q.status === 'missed' || q.status === 'uncertain';
    return q.status === category;
  });

  function deliveryProofText(status: string) {
    if (status === 'sent') return 'Provider menerima permintaan & tercatat terkirim (konfirmasi baca akhir tidak diklaim tanpa bukti penerima).';
    if (status === 'uncertain') return 'Status ragu-ragu — permintaan mungkin sudah diterima provider sebelum gangguan. Jangan retry tanpa cek grup.';
    if (status === 'missed') return 'Jadwal terlewat di luar jendela pengiriman (tidak di-burst).';
    if (status === 'cancelled') return 'Dibatalkan sebelum dikirim.';
    if (status === 'sending') return 'Sedang dikirim ke provider.';
    return 'Dalam antrean menunggu jadwal.';
  }

  return (
    <>
      <section className="panel" style={{ marginBottom: 16 }}>
        <div className="section-head">
          <h2><Mail size={18} style={{ verticalAlign: 'text-bottom' }} /> Message Center</h2>
          <div className="section-actions">
            <a className="sm-btn" href="/api/export?format=csv" download style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '6px 10px' }}>
              <Download size={14} /> Export CSV
            </a>
            <a className="sm-btn" href="/api/export?format=json" download style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '6px 10px' }}>
              <Download size={14} /> Export JSON
            </a>
          </div>
        </div>

        <div className="chip-row" style={{ marginBottom: 12 }} role="tablist" aria-label="Kategori pesan">
          {(
            [
              ['all', 'Semua'],
              ['scheduled', `Scheduled (${scheduledRows.length})`],
              ['waiting', 'Waiting'],
              ['sending', 'Sending'],
              ['sent', 'Sent'],
              ['failed', 'Failed'],
              ['missed', 'Missed'],
              ['cancelled', 'Cancelled'],
              ['uncertain', 'Uncertain']
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={category === key ? 'primary sm-btn' : 'sm-btn'}
              onClick={() => setCategory(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="form-grid" style={{ marginBottom: 14 }}>
          <label>
            Cari pesan / judul
            <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Cari isi atau judul…" />
          </label>
          <label>
            Filter grup
            <select value={groupFilter} onChange={e => setGroupFilter(e.target.value)}>
              <option value="">Semua grup</option>
              {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
          <label>
            Filter tanggal (WIB)
            <input type="date" value={dateFilter} onChange={e => setDateFilter(e.target.value)} />
          </label>
        </div>

        {category === 'scheduled' ? (
          <div className="table-wrap">
            <table>
              <caption>Jadwal aktif yang menunggu giliran antrean ({scheduledRows.length})</caption>
              <thead>
                <tr>
                  <th scope="col">Judul</th>
                  <th scope="col">Grup</th>
                  <th scope="col">Jadwal WIB</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {scheduledRows.length ? scheduledRows.map(r => (
                  <tr key={r.id}>
                    <td><strong>{r.title}</strong></td>
                    <td>{r.group_name}</td>
                    <td>{wibDateTime.format(r.next_at)} WIB</td>
                    <td><span className="status info">Terjadwal</span></td>
                  </tr>
                )) : (
                  <tr><td colSpan={4} className="muted">Tidak ada pengingat terjadwal aktif.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <caption>Riwayat antrean pengiriman pengingat ({filteredQueue.length} item)</caption>
              <thead>
                <tr>
                  <th scope="col">Judul</th>
                  <th scope="col">Grup</th>
                  <th scope="col">Waktu Jadwal (WIB)</th>
                  <th scope="col">Status</th>
                  <th scope="col">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredQueue.length ? filteredQueue.map(q => {
                  const tone = q.status === 'sent' ? 'good' : q.status === 'uncertain' || q.status === 'missed' ? 'warn' : q.status === 'cancelled' ? '' : 'info';
                  const canRetry = !q.archived && ['missed', 'cancelled', 'uncertain'].includes(q.status);
                  return (
                    <tr key={q.id}>
                      <td><strong>{q.title}</strong></td>
                      <td>{q.group_name}</td>
                      <td>{wibDateTime.format(q.due_at)} WIB</td>
                      <td><span className={`status ${tone}`}>{queueStatusLabel[q.status] || q.status}</span></td>
                      <td>
                        <div className="row-actions" style={{ justifyContent: 'flex-start' }}>
                          <button type="button" className="sm-btn" onClick={() => setPreviewItem(q)}>Pratinjau</button>
                          {canRetry && (
                            <button
                              type="button"
                              className="sm-btn"
                              disabled={busy}
                              onClick={() => {
                                if (q.status === 'uncertain') {
                                  setUncertainTarget(q);
                                  uncertainDialog.current?.showModal();
                                } else {
                                  void mutate('queue/retry', { id: q.id }, 'Pesan dimasukkan kembali ke antrean.');
                                }
                              }}
                            >
                              <RotateCcw size={13} /> Retry
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                }) : (
                  <tr><td colSpan={5} className="muted">Belum ada item pesan pada filter ini.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {previewItem && (
        <section className="panel" style={{ marginBottom: 16 }}>
          <div className="section-head">
            <h2>Pratinjau & Detail Status: {previewItem.title}</h2>
            <button type="button" className="sm-btn" onClick={() => setPreviewItem(null)}>Tutup</button>
          </div>
          <p className="sub">Grup: {previewItem.group_name} · Jadwal: {wibDateTime.format(previewItem.due_at)} WIB</p>
          <p className="sub">{deliveryProofText(previewItem.status)}</p>
          <div className="preview">{previewItem.message}</div>
        </section>
      )}

      <section className="panel">
        <div className="section-head">
          <h2>Antrean Pengingat Homestay</h2>
          <span className="muted">{homestayQueue.length} catatan terbaru</span>
        </div>
        {homestayQueue.length ? (
          <ul className="rows">
            {homestayQueue.map(item => (
              <li key={item.id}>
                <div>
                  <strong>{item.group_name} · {item.day} ({item.kind})</strong>
                  <span className="sub">{item.message.slice(0, 120)}</span>
                </div>
                <span className={`status ${item.status === 'sent' ? 'good' : 'warn'}`}>{queueStatusLabel[item.status] || item.status}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Belum ada antrean Homestay tercatat.</p>
        )}
      </section>

      <dialog ref={uncertainDialog} aria-labelledby="uncertain-retry-title">
        <h2 id="uncertain-retry-title">Konfirmasi Retry Pesan Ragu-Ragu (Uncertain)</h2>
        <p className="warn-banner">
          Pesan <strong>{uncertainTarget?.title}</strong> berstatus <strong>uncertain</strong>. Ada kemungkinan provider sudah mengirim pesan ini ke grup sebelum koneksi terputus. Periksa riwayat chat grup terlebih dahulu untuk mencegah pengiriman ganda.
        </p>
        <div className="row-actions">
          <button type="button" onClick={() => uncertainDialog.current?.close()}>Batal</button>
          <button
            type="button"
            className="danger-btn"
            disabled={busy || !uncertainTarget}
            onClick={() => {
              if (!uncertainTarget) return;
              const targetId = uncertainTarget.id;
              uncertainDialog.current?.close();
              void mutate('queue/retry', { id: targetId, confirmUncertain: true }, 'Pesan uncertain dijadwalkan ulang secara manual.');
            }}
          >
            Saya sudah cek grup, kirim ulang
          </button>
        </div>
      </dialog>
    </>
  );
}
