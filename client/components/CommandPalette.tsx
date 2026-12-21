import React, { useEffect, useRef, useState } from 'react';
import { Search, ArrowRight, X } from 'lucide-react';
import { request } from '../api';
import type { PageId, SearchHit } from '../types';

export function CommandPalette({
  open,
  onClose,
  onNavigate
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (page: PageId) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      setQuery('');
      setResults([]);
      setTimeout(() => inputRef.current?.focus(), 20);
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([
        { kind: 'Halaman', title: 'Overview', subtitle: 'KPI, grafik & tindakan cepat', page: 'Ringkasan', id: 'Ringkasan' },
        { kind: 'Halaman', title: 'Homestay', subtitle: 'Checklist, pengingat & riwayat pekerjaan', page: 'Homestay', id: 'Homestay' },
        { kind: 'Halaman', title: 'WhatsApp Center', subtitle: 'Status koneksi, grup & jeda global', page: 'WhatsApp', id: 'WhatsApp' },
        { kind: 'Halaman', title: 'Automation Studio', subtitle: 'Builder WHEN → IF → THEN & dry run', page: 'Automation', id: 'Automation' },
        { kind: 'Halaman', title: 'Smart Scheduler', subtitle: 'Kalender WIB, jadwal & skip date', page: 'Kalender', id: 'Kalender' },
        { kind: 'Halaman', title: 'Message Center', subtitle: 'Antrean, ekspor & retry aman', page: 'Pesan', id: 'Pesan' },
        { kind: 'Halaman', title: 'Security Center', subtitle: 'Perangkat terpercaya, sesi & sandi', page: 'Keamanan', id: 'Keamanan' }
      ]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      void request<{ results: SearchHit[] }>(`search?q=${encodeURIComponent(trimmed)}`)
        .then(res => {
          if (!cancelled) setResults(res.results);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="cmd-palette-title"
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="section-head">
        <h2 id="cmd-palette-title">Pencarian Global</h2>
        <button type="button" className="ghost-btn sm-btn" onClick={onClose} aria-label="Tutup pencarian">
          <X size={16} />
        </button>
      </div>
      <label>
        <span className="muted">Cari grup, jadwal, template, automation, pesan, atau halaman</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Search size={16} className="muted" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Ketik kata kunci… (Esc untuk tutup)"
            style={{ flex: 1 }}
          />
        </div>
      </label>
      <div style={{ marginTop: 12, maxHeight: 340, overflowY: 'auto' }}>
        {loading && <p className="muted">Mencari…</p>}
        {!loading && !results.length && <p className="empty">Tidak ada hasil yang cocok.</p>}
        <ul className="rows">
          {results.map(hit => (
            <li key={`${hit.kind}:${hit.id}`}>
              <div>
                <strong>{hit.title}</strong>
                <span className="sub">{hit.kind} · {hit.subtitle}</span>
              </div>
              <button
                type="button"
                className="sm-btn"
                onClick={() => {
                  onNavigate(hit.page);
                  onClose();
                }}
              >
                Buka <ArrowRight size={14} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
