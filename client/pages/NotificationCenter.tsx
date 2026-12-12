import React, { useState } from 'react';
import { Bell, CheckCheck, Moon } from 'lucide-react';
import { wibDateTime } from '../api';
import type { NotificationItem, PageId } from '../types';

export function NotificationCenterPage({
  notifications,
  quietHours,
  busy,
  mutate,
  onNavigate
}: {
  notifications: NotificationItem[];
  quietHours: { enabled: boolean; startHour: number; endHour: number };
  busy: boolean;
  mutate: (path: string, body: object, message: string) => Promise<void>;
  onNavigate: (page: PageId) => void;
}) {
  const [severity, setSeverity] = useState<'all' | 'info' | 'warning' | 'critical'>('all');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [qhEnabled, setQhEnabled] = useState(quietHours.enabled);
  const [startHour, setStartHour] = useState(quietHours.startHour);
  const [endHour, setEndHour] = useState(quietHours.endHour);

  const visible = notifications.filter(item => {
    if (severity !== 'all' && item.severity !== severity) return false;
    if (onlyUnread && item.read_at !== null) return false;
    return true;
  });

  const unreadCount = notifications.filter(item => item.read_at === null).length;

  return (
    <div className="overview">
      <section className="panel">
        <div className="section-head">
          <h2><Bell size={18} style={{ verticalAlign: 'text-bottom' }} /> Notification Center ({unreadCount} belum dibaca)</h2>
          <button
            type="button"
            className="sm-btn"
            disabled={busy || unreadCount === 0}
            onClick={() => void mutate('notifications/read', { all: true }, 'Semua notifikasi ditandai terbaca.')}
          >
            <CheckCheck size={14} /> Tandai semua dibaca
          </button>
        </div>

        <div className="chip-row" style={{ marginBottom: 12 }}>
          {(['all', 'critical', 'warning', 'info'] as const).map(level => (
            <button
              key={level}
              type="button"
              className={severity === level ? 'primary sm-btn' : 'sm-btn'}
              onClick={() => setSeverity(level)}
            >
              {level === 'all' ? 'Semua' : level}
            </button>
          ))}
          <label className="check" style={{ marginLeft: 8 }}>
            <input type="checkbox" checked={onlyUnread} onChange={e => setOnlyUnread(e.target.checked)} />
            Belum dibaca saja
          </label>
        </div>

        {visible.length ? (
          <ul className="rows">
            {visible.map(n => {
              const tone = n.severity === 'critical' ? 'danger' : n.severity === 'warning' ? 'warn' : 'info';
              return (
                <li key={n.id}>
                  <div>
                    <strong>{n.read_at === null ? '● ' : ''}{n.title}</strong>
                    <span className="sub">{n.category} · {n.body}</span>
                    <time className="muted" style={{ fontSize: '0.78rem' }}>{wibDateTime.format(n.created_at)} WIB</time>
                  </div>
                  <div className="row-actions">
                    <span className={`status ${tone}`}>{n.severity}</span>
                    {n.read_at === null && (
                      <button
                        type="button"
                        className="sm-btn"
                        disabled={busy}
                        onClick={() => void mutate('notifications/read', { id: n.id }, 'Notifikasi dibaca.')}
                      >
                        Baca
                      </button>
                    )}
                    <button type="button" className="sm-btn" onClick={() => onNavigate((n.page as PageId) || 'Ringkasan')}>
                      Buka
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="empty">
            <strong>Tidak ada notifikasi pada filter ini</strong>
            <p>Kejadian WhatsApp, backup, disk, worker, dan keamanan akan muncul di sini.</p>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="section-head">
          <h2><Moon size={18} style={{ verticalAlign: 'text-bottom' }} /> Quiet Hours (Jam Hening)</h2>
        </div>
        <p className="sub">Notifikasi non-kritis diredam selama rentang jam WIB ini. Notifikasi kritis tetap ditandai untuk perhatian segera.</p>
        <form onSubmit={event => {
          event.preventDefault();
          void mutate('settings/quiet-hours', { enabled: qhEnabled, startHour, endHour }, 'Pengaturan jam hening disimpan.');
        }}>
          <label className="check">
            <input type="checkbox" checked={qhEnabled} onChange={e => setQhEnabled(e.target.checked)} />
            Aktifkan jam hening notifikasi non-kritis
          </label>
          <div className="form-grid">
            <label>
              Mulai (Jam WIB 0–23)
              <input type="number" min={0} max={23} value={startHour} onChange={e => setStartHour(Number(e.target.value))} />
            </label>
            <label>
              Selesai (Jam WIB 0–23)
              <input type="number" min={0} max={23} value={endHour} onChange={e => setEndHour(Number(e.target.value))} />
            </label>
          </div>
          <button type="submit" className="primary" disabled={busy}>Simpan jam hening</button>
        </form>
      </section>
    </div>
  );
}
