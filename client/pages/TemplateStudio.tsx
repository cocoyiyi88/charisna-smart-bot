import React, { useState } from 'react';
import { Copy, FileText, Star } from 'lucide-react';
import type { TemplateItem } from '../types';

const CATEGORIES = [
  'Pengingat kebersihan',
  'Pengingat pembayaran',
  'Pengingat tugas',
  'Laporan harian',
  'Laporan mingguan',
  'Laporan bulanan',
  'Pengumuman'
];

const VARIABLES = ['{{nama_grup}}', '{{hari}}', '{{tanggal}}', '{{jam}}'];

export function TemplateStudioPage({
  templates,
  busy,
  mutate
}: {
  templates: TemplateItem[];
  busy: boolean;
  mutate: (path: string, body: object, message: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<number>();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Pengumuman');
  const [favorite, setFavorite] = useState(false);
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [confirm, setConfirm] = useState<number>();

  function select(item?: TemplateItem) {
    setEditing(item?.id);
    setTitle(item?.title ?? '');
    setCategory(item?.category ?? 'Pengumuman');
    setFavorite(Boolean(item?.favorite));
    setMessage(item?.message ?? '');
    setConfirm(undefined);
  }

  function renderPreview(raw: string) {
    return raw
      .replaceAll('{{nama_grup}}', 'Khusus')
      .replaceAll('{{hari}}', 'Sabtu')
      .replaceAll('{{tanggal}}', '12 Desember 2026')
      .replaceAll('{{jam}}', '09:00 WIB');
  }

  const invalidVars = [...message.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)]
    .map(m => m[1])
    .filter(token => !['nama_grup', 'hari', 'tanggal', 'jam'].includes(token));

  const visible = templates.filter(t => {
    if (catFilter && (t.category || 'Pengumuman') !== catFilter) return false;
    if (search.trim() && !t.title.toLowerCase().includes(search.trim().toLowerCase()) && !t.message.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });

  return (
    <div className="overview">
      <section className="panel">
        <div className="section-head">
          <h2><FileText size={18} style={{ verticalAlign: 'text-bottom' }} /> {editing ? 'Edit Template' : 'Template Studio'}</h2>
          {editing && <button type="button" className="sm-btn" onClick={() => select()}>Template baru</button>}
        </div>

        <form onSubmit={event => {
          event.preventDefault();
          void mutate('template', { id: editing, title, message, category, favorite }, 'Template disimpan.');
        }}>
          <div className="form-grid">
            <label>
              Judul template
              <input value={title} onChange={e => setTitle(e.target.value)} maxLength={120} required placeholder="Contoh: Pengingat Checklist Pagi" />
            </label>
            <label>
              Kategori
              <select value={category} onChange={e => setCategory(e.target.value)}>
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          </div>

          <div>
            <span className="muted" style={{ fontSize: '0.82rem', display: 'block', marginBottom: 6 }}>
              Klik untuk menyisipkan variabel dinamis (WIB):
            </span>
            <div className="chip-row">
              {VARIABLES.map(v => (
                <button key={v} type="button" className="sm-btn" onClick={() => setMessage(prev => (prev ? prev + ' ' + v : v))}>
                  {v}
                </button>
              ))}
              <button type="button" className="sm-btn" onClick={() => setMessage(prev => prev + ' *tebal*')}>*tebal*</button>
              <button type="button" className="sm-btn" onClick={() => setMessage(prev => prev + ' _miring_')}>_miring_</button>
            </div>
          </div>

          <label>
            Isi pesan WhatsApp
            <textarea value={message} onChange={e => setMessage(e.target.value)} rows={6} maxLength={4000} required />
          </label>

          {invalidVars.length > 0 && (
            <p className="alert">Variabel tidak didukung: {invalidVars.join(', ')}. Hanya {'{{nama_grup}}'}, {'{{hari}}'}, {'{{tanggal}}'}, {'{{jam}}'} yang diizinkan.</p>
          )}

          <label className="check">
            <input type="checkbox" checked={favorite} onChange={e => setFavorite(e.target.checked)} />
            Tandai sebagai template favorit
          </label>

          {message && (
            <div>
              <span className="muted" style={{ fontSize: '0.82rem', display: 'block', marginBottom: 4 }}>
                Pratinjau simulasi (tidak mengirim pesan ke WhatsApp):
              </span>
              <div className="preview">{renderPreview(message)}</div>
            </div>
          )}

          <div className="section-actions">
            <button type="submit" className="primary" disabled={busy || invalidVars.length > 0}>Simpan template</button>
            <button type="button" onClick={() => select()}>Reset</button>
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="section-head">
          <h2>Koleksi Template</h2>
          <span className="muted">{visible.length} template</span>
        </div>

        <div className="form-grid" style={{ marginBottom: 12 }}>
          <label>
            Cari template
            <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Cari judul/isi…" />
          </label>
          <label>
            Filter kategori
            <select value={catFilter} onChange={e => setCatFilter(e.target.value)}>
              <option value="">Semua kategori</option>
              {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        </div>

        {visible.length ? (
          <ul className="rows">
            {visible.map(item => (
              <li key={item.id}>
                <div>
                  <strong>{item.favorite ? '★ ' : ''}{item.title}</strong>
                  <span className="sub">{item.category || 'Pengumuman'} · {item.message.slice(0, 70)}</span>
                </div>
                <div className="row-actions">
                  <button
                    type="button"
                    className="sm-btn"
                    disabled={busy}
                    aria-label={`Favorit ${item.title}`}
                    onClick={() => void mutate('template', { id: item.id, title: item.title, message: item.message, category: item.category || 'Pengumuman', favorite: !item.favorite }, 'Status favorit diperbarui.')}
                  >
                    <Star size={14} />
                  </button>
                  <button type="button" className="sm-btn" onClick={() => select(item)}>Edit</button>
                  <button
                    type="button"
                    className="sm-btn"
                    disabled={busy}
                    aria-label={`Duplikasi ${item.title}`}
                    onClick={() => void mutate('template', { title: `${item.title} (Salinan)`.slice(0, 120), message: item.message, category: item.category || 'Pengumuman', favorite: false }, 'Template diduplikasi.')}
                  >
                    <Copy size={14} />
                  </button>
                  {confirm === item.id ? (
                    <>
                      <button type="button" className="danger-btn sm-btn" disabled={busy} onClick={() => { void mutate('template/delete', { id: item.id }, 'Template dihapus.'); select(); }}>Konfirmasi</button>
                      <button type="button" className="sm-btn" onClick={() => setConfirm(undefined)}>Batal</button>
                    </>
                  ) : (
                    <button type="button" className="sm-btn" onClick={() => setConfirm(item.id)}>Hapus</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Belum ada template pada filter ini.</p>
        )}
      </section>
    </div>
  );
}
