import React, { useState } from 'react';
import { CalendarDays, Copy, Plus, Pause, Play } from 'lucide-react';
import { calendarRange } from '../calendar-range';
import { parseJsonSafe, wibDateTime } from '../api';
import type { Group, Reminder } from '../types';

const DAY_MS = 86_400_000;
const WIB_OFFSET = 7 * 3600000;

export function SmartSchedulerPage({
  reminders,
  groups,
  holidays,
  busy,
  onNewReminder,
  onEditReminder,
  mutate
}: {
  reminders: Reminder[];
  groups: Group[];
  holidays: { group_id: string; day: string }[];
  busy: boolean;
  onNewReminder: () => void;
  onEditReminder: (r: Reminder) => void;
  mutate: (path: string, body: object, message: string) => Promise<void>;
}) {
  const [date, setDate] = useState(() => new Date(Date.now() + WIB_OFFSET).toISOString().slice(0, 10));
  const [period, setPeriod] = useState<'day' | 'week' | 'month' | 'agenda' | 'upcoming'>('week');
  const [group, setGroup] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');

  const activeGroups = new Set(groups.filter(item => item.active).map(item => item.id));
  const filteredReminders = reminders.filter(
    item => (!group || item.group_id === group) && (!moduleFilter || (item.moduleTag || 'umum') === moduleFilter)
  );

  const rangePeriod: 'day' | 'week' | 'month' = period === 'day' || period === 'week' || period === 'month' ? period : 'month';
  const { start, end } = calendarRange(date, rangePeriod);

  const occurrences = filteredReminders
    .filter(item => item.active && activeGroups.has(item.group_id))
    .flatMap(item => {
      const interval = item.repeat_days * DAY_MS;
      const skips = new Set(parseJsonSafe<string[]>(item.skipDates, []));
      const first = interval
        ? item.next_at + Math.max(0, Math.ceil((start - item.next_at) / interval)) * interval
        : item.next_at;
      if (!(first >= start && first < end)) return [];
      const count = interval ? Math.min(35, Math.ceil((end - first) / interval)) : 1;
      return Array.from({ length: count }, (_, idx) => {
        const at = first + idx * interval;
        const wibDay = new Date(at + WIB_OFFSET).toISOString().slice(0, 10);
        return { at, item, skipped: skips.has(wibDay), wibDay };
      });
    })
    .sort((a, b) => a.at - b.at);

  const upcomingRows = filteredReminders
    .filter(item => item.next_at >= Date.now())
    .sort((a, b) => a.next_at - b.next_at);

  return (
    <>
      <section className="panel" style={{ marginBottom: 16 }}>
        <div className="section-head">
          <h2><CalendarDays size={18} style={{ verticalAlign: 'text-bottom' }} /> Smart Scheduler (WIB)</h2>
          <button type="button" className="primary" onClick={onNewReminder}>
            <Plus size={16} /> {activeGroups.size ? 'Tambah jadwal' : 'Kelola grup'}
          </button>
        </div>

        <div className="form-grid" style={{ marginBottom: 12 }}>
          <label>
            Tanggal acuan (WIB)
            <input type="date" value={date} onChange={e => setDate(e.target.value)} />
          </label>
          <label>
            Tampilan kalender
            <select value={period} onChange={e => setPeriod(e.target.value as typeof period)}>
              <option value="day">Harian (Daily)</option>
              <option value="week">Mingguan (Weekly)</option>
              <option value="month">Bulanan (Monthly)</option>
              <option value="agenda">Agenda</option>
              <option value="upcoming">Upcoming Schedule</option>
            </select>
          </label>
          <label>
            Filter grup
            <select value={group} onChange={e => setGroup(e.target.value)}>
              <option value="">Semua grup</option>
              {groups.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label>
            Filter modul
            <select value={moduleFilter} onChange={e => setModuleFilter(e.target.value)}>
              <option value="">Semua modul</option>
              <option value="umum">Jadwal Umum</option>
              <option value="automation">Automation</option>
              <option value="homestay">Homestay</option>
              <option value="homestay-weekly">Pesan mingguan Homestay</option>
            </select>
          </label>
        </div>

        {period === 'upcoming' || period === 'agenda' ? (
          upcomingRows.length ? (
            <ul className="rows">
              {upcomingRows.map(r => (
                <li key={r.id}>
                  <div>
                    <strong>{r.title}</strong>
                    <span className="sub">
                      {r.group_name} · {r.repeat_days === 0 ? 'Sekali' : r.repeat_days === 1 ? 'Harian' : r.repeat_days === 7 ? 'Mingguan' : 'Bulanan'} · {r.moduleTag || 'umum'}
                    </span>
                  </div>
                  <div className="row-actions">
                    <time>{wibDateTime.format(r.next_at)} WIB</time>
                    <span className={`status ${r.active ? 'good' : 'warn'}`}>{r.active ? 'Aktif' : 'Dijeda'}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Tidak ada jadwal mendatang pada filter ini.</p>
          )
        ) : occurrences.length ? (
          <ul className="rows">
            {occurrences.map(({ at, item, skipped }) => (
              <li key={`${item.id}:${at}`}>
                <div>
                  <strong>{item.title}</strong>
                  <span className="sub">
                    {item.group_name} · {skipped ? 'Dilewati (skip date)' : 'Siap kirim'}
                  </span>
                </div>
                <time>{wibDateTime.format(at)} WIB</time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Tidak ada jadwal aktif pada rentang kalender ini.</p>
        )}
      </section>

      <div className="grid-2">
        <section className="panel">
          <div className="section-head">
            <h2>Semua Pengingat</h2>
            <span className="muted">{filteredReminders.length} jadwal</span>
          </div>
          {filteredReminders.length ? (
            <ul className="rows">
              {filteredReminders.map(r => {
                const skips = parseJsonSafe<string[]>(r.skipDates, []);
                return (
                  <li key={r.id}>
                    <div>
                      <strong>{r.title}</strong>
                      <span className="sub">
                        {r.group_name} · {wibDateTime.format(r.next_at)} WIB · {r.active ? 'Aktif' : 'Nonaktif'}
                        {skips.length ? ` · Skip: ${skips.join(', ')}` : ''}
                      </span>
                    </div>
                    <div className="row-actions">
                      <button type="button" className="sm-btn" onClick={() => onEditReminder(r)}>Edit</button>
                      <button
                        type="button"
                        className="sm-btn"
                        disabled={busy}
                        aria-label={`Duplikasi ${r.title}`}
                        onClick={() => void mutate('reminder/duplicate', { id: r.id }, 'Pengingat diduplikasi (nonaktif).')}
                      >
                        <Copy size={14} />
                      </button>
                      <button
                        type="button"
                        className="sm-btn"
                        disabled={busy}
                        onClick={() => void mutate('reminder/status', { id: r.id, active: !r.active }, 'Status pengingat diperbarui.')}
                      >
                        {r.active ? <><Pause size={14} /> Jeda</> : <><Play size={14} /> Aktifkan</>}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="empty">Belum ada pengingat pada filter ini.</p>
          )}
        </section>

        <section className="panel">
          <div className="section-head">
            <h2>Hari Libur Homestay Tercatat</h2>
            <span className="muted">Pengecualian jadwal</span>
          </div>
          {holidays.length ? (
            <ul className="rows">
              {holidays.map(h => (
                <li key={h.group_id + h.day}>
                  <div>
                    <strong>{h.day}</strong>
                    <span className="sub">{groups.find(g => g.id === h.group_id)?.name || h.group_id}</span>
                  </div>
                  <span className="status warn">Libur</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Belum ada tanggal libur khusus.</p>
          )}
        </section>
      </div>
    </>
  );
}
