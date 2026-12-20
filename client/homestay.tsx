import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { advanceWeeklyOccurrence, weekdayNames, weeklyHomestayTag, weeklySlot } from '../server/weekly-schedule.mjs';
import { wibDateTime } from './api';
import type { Reminder } from './types';
import { TaskPhotos, type Photo, type Task } from './task-photos';

type Group = { id: string; name: string; active: number };
type Member = { sender: string; owner: number };
type Module = { group_id: string; name: string; paused: number; members?: Member[] };
type Holiday = { group_id: string; day: string };
type Props = {
  groups: Group[];
  reminders: Reminder[];
  openReminder: (item: Reminder | null, day?: number) => void;
  modules: Module[];
  tasks: Task[];
  holidays: Holiday[];
  photos: Photo[];
  upload: (body: object) => Promise<unknown>;
  busy: boolean;
  mutate: (path: string, body: object, message: string) => Promise<void>;
};

function formatJid(sender: string) {
  const match = /^(\d+)@s\.whatsapp\.net$/.exec(sender.trim());
  return match ? '+' + match[1] + ' (' + sender.trim() + ')' : sender;
}

export function Homestay({ groups, reminders, openReminder, modules, tasks, holidays, photos, upload, busy, mutate }: Props) {
  const [filter, setFilter] = useState('');
  const [group, setGroup] = useState('');
  const [owner, setOwner] = useState('');
  const [members, setMembers] = useState('');
  const selectedGroup = groups.find(item => item.id === group);
  const operatorList = members.split(/[\s,]+/).filter(Boolean);

  const todayWib = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const filteredTasks = tasks.filter(task => !filter || task.group_id === filter);
  const todaysTasks = filteredTasks.filter(task => task.day === todayWib);
  const completedCount = filteredTasks.filter(t => t.status === 'selesai').length;
  const pendingCount = filteredTasks.filter(t => t.status !== 'selesai').length;
  const completionRate = filteredTasks.length ? Math.round((completedCount / filteredTasks.length) * 100) : 0;

  function pickGroup(id: string) {
    setGroup(id);
    const existing = modules.find(item => item.group_id === id);
    if (!existing) { setOwner(''); setMembers(''); return; }
    const list = existing.members ?? [];
    setOwner(list.find(item => item.owner)?.sender ?? '');
    setMembers(list.filter(item => !item.owner).map(item => item.sender).join('\n'));
  }

  return (
    <>
      <section className="kpi-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <div className="kpi-card">
          <div className="kpi-top"><span>Checklist Hari Ini</span></div>
          <div className="kpi-val">{todaysTasks.length}</div>
          <div className="kpi-sub">Senin/Kam Kos Depan · Sel/Jum Kos Belakang</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Selesai / Tertunda</span></div>
          <div className="kpi-val">{completedCount} / {pendingCount}</div>
          <div className="kpi-sub">Perintah WA: !selesai membatalkan follow-up</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Completion Rate</span></div>
          <div className="kpi-val">{completionRate}%</div>
          <div className="progress-track"><div className="progress-fill" style={{ width: `${completionRate}%` }} /></div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Dokumentasi Foto</span></div>
          <div className="kpi-val">{photos.length}</div>
          <div className="kpi-sub">JPEG/PNG maks 2 MiB · maks 5 foto/tugas</div>
        </div>
      </section>

      <WeeklyMessages reminders={reminders} groups={groups} busy={busy} openReminder={openReminder} mutate={mutate} />

      <div className="overview">
        <section className="panel">
          <div className="section-head">
            <h2>Riwayat & Checklist Kebersihan</h2>
            <div className="section-actions">
              <a className="sm-btn" href="/api/export?format=csv" download style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '5px 10px' }}>
                <Download size={14} /> CSV
              </a>
              <a className="sm-btn" href="/api/export?format=json" download style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '5px 10px' }}>
                <Download size={14} /> JSON
              </a>
            </div>
          </div>
          <label className="filter" style={{ marginBottom: 12 }}>
            Grup
            <select value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="">Semua grup Homestay</option>
              {modules.map(module => <option key={module.group_id} value={module.group_id}>{module.name}</option>)}
            </select>
          </label>
          <ul className="rows">
            {filteredTasks.map(task => (
              <li key={task.group_id + task.day}>
                <details style={{ width: '100%' }}>
                  <summary>
                    <strong>{task.title}</strong> · {task.day} · <span className={`status ${task.status === 'selesai' ? 'good' : 'warn'}`}>{task.status}</span>
                  </summary>
                  <p className="sub">{task.name}</p>
                  <ol>{(JSON.parse(task.checklist) as string[]).map(item => <li key={item}>{item}</li>)}</ol>
                  <TaskPhotos
                    task={task}
                    photos={photos.filter(photo => photo.group_id === task.group_id && photo.day === task.day)}
                    canUpload
                    upload={upload}
                  />
                </details>
              </li>
            ))}
          </ul>
          {!filteredTasks.length && <p className="empty">Belum ada pekerjaan tercatat.</p>}
        </section>

        <section className="panel">
          <h2>Aktifkan Modul & Peserta</h2>
          <p className="sub">Jadwal baku: Senin & Kamis Kos Depan · Selasa & Jumat Kos Belakang. Perintah bot !selesai membatalkan pengingat lanjutan.</p>
          {!!modules.length && (
            <ul className="rows" style={{ marginBottom: 14 }}>
              {modules.map(module => {
                const registered = module.members ?? [];
                return (
                  <li key={module.group_id}>
                    <div>
                      <strong>{module.name}</strong> · <span className={`status ${module.paused ? 'warn' : 'good'}`}>{module.paused ? 'Dijeda' : 'Aktif'}</span>
                      {registered.length > 0 && (
                        <div className="muted" style={{ fontSize: '0.82rem', marginTop: 4 }}>
                          {registered.map(member => (
                            <div key={member.sender}>
                              {member.owner ? 'Owner' : 'Operator'}: {formatJid(member.sender)} · Grup {module.name}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void mutate('homestay/status', { group: module.group_id, paused: !module.paused }, 'Status modul diperbarui.')}
                    >
                      {module.paused ? 'Lanjutkan' : 'Jeda'}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {groups.some(item => item.active) ? (
            <form onSubmit={event => {
              event.preventDefault();
              void mutate('homestay', { group, owner, members }, 'Modul Homestay diperbarui.');
            }}>
              <label>
                Grup tujuan
                <select name="group" required value={group} onChange={event => pickGroup(event.target.value)}>
                  <option value="">Pilih grup aktif</option>
                  {groups.filter(item => item.active).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
              <label>
                JID WhatsApp owner
                <input name="owner" value={owner} onChange={event => setOwner(event.target.value)} placeholder="628123456789@s.whatsapp.net" required maxLength={128} />
              </label>
              <label>
                JID operator
                <textarea name="members" rows={3} value={members} onChange={event => setMembers(event.target.value)} placeholder="Satu JID per baris" />
              </label>
              {selectedGroup && (owner.trim() || operatorList.length > 0) && (
                <div className="muted" style={{ fontSize: '0.84rem' }}>
                  Terdaftar untuk grup <strong>{selectedGroup.name}</strong>:
                  {owner.trim() && <div>Owner: {formatJid(owner)}</div>}
                  {operatorList.map(item => <div key={item}>Operator: {formatJid(item)}</div>)}
                </div>
              )}
              <p className="muted" style={{ fontSize: '0.82rem' }}>Menyimpan formulir mengganti daftar peserta pada grup terpilih.</p>
              <button type="submit" className="primary" disabled={busy}>Simpan dan aktifkan</button>
            </form>
          ) : (
            <p className="empty">Aktifkan grup tujuan melalui WhatsApp Center.</p>
          )}

          {!!modules.length && (
            <div style={{ marginTop: 18 }}>
              <h3>Pengecualian Hari Libur</h3>
              <form onSubmit={event => {
                event.preventDefault();
                void mutate('homestay/holiday', Object.fromEntries(new FormData(event.currentTarget)), 'Hari libur disimpan.');
              }}>
                <label>
                  Grup
                  <select name="group" required>
                    {modules.map(module => <option key={module.group_id} value={module.group_id}>{module.name}</option>)}
                  </select>
                </label>
                <label>Tanggal WIB<input name="date" type="date" required /></label>
                <button type="submit" disabled={busy}>Tambah hari libur</button>
              </form>
              <ul className="rows">
                {holidays.map(item => (
                  <li key={item.group_id + item.day}>
                    <span>{item.day} · {modules.find(module => module.group_id === item.group_id)?.name}</span>
                    <button
                      type="button"
                      className="sm-btn"
                      disabled={busy}
                      onClick={() => void mutate('homestay/holiday', { group: item.group_id, date: item.day, remove: true }, 'Pengecualian dihapus.')}
                    >
                      Hapus
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function WeeklyMessages({ reminders, groups, busy, openReminder, mutate }: Pick<Props, 'reminders' | 'groups' | 'busy' | 'openReminder' | 'mutate'>) {
  const activeGroups = new Set(groups.filter(group => group.active).map(group => group.id));
  const entries = reminders
    .filter(item => item.moduleTag === weeklyHomestayTag)
    .map(item => ({ item, slot: weeklySlot(item.next_at) }))
    .sort((left, right) => left.slot.time.localeCompare(right.slot.time));
  const now = Date.now();

  return (
    <section className="panel" aria-labelledby="weekly-messages">
      <h2 id="weekly-messages">Jadwal pesan mingguan</h2>
      <p className="sub">Jadwal tambahan berulang tiap minggu. Simpan nonaktif, lalu pilih Aktifkan saat siap.</p>
      {!activeGroups.size && <p className="sub">Aktifkan grup tujuan untuk menambah jadwal.</p>}
      {[1, 2, 3, 4, 5, 6, 0].map(day => {
        const entriesForDay = entries.filter(entry => entry.slot.day === day);
        return (
          <section key={day} className="weekly-day" aria-labelledby={`weekly-day-${day}`}>
            <div className="section-head">
              <h3 id={`weekly-day-${day}`}>{weekdayNames[day]}</h3>
              <button type="button" disabled={busy || !activeGroups.size} aria-label={`Tambah jadwal ${weekdayNames[day]}`}
                onClick={() => openReminder(null, day)}>
                Tambah jadwal
              </button>
            </div>
            {entriesForDay.length ? (
              <ul className="rows">
                {entriesForDay.map(({ item, slot }) => {
                  const groupActive = activeGroups.has(item.group_id);
                  const next = item.active ? item.next_at : advanceWeeklyOccurrence(item.next_at, now);
                  return (
                    <li key={item.id}>
                      <div className="weekly-message">
                        <strong>{slot.time} WIB · {item.group_name}</strong>
                        <span className={`status ${item.active && groupActive ? 'good' : 'warn'}`}>
                          {item.active ? (groupActive ? 'Aktif' : 'Grup nonaktif') : 'Nonaktif'}
                        </span>
                        <p className="preview">{item.message}</p>
                        {!!item.mentions?.length && <p className="sub">{item.mentions.length} peserta ditag</p>}
                        <p className="sub">
                          {item.active ? 'Jadwal berikutnya' : 'Jika diaktifkan, kirim'} {wibDateTime.format(next)} WIB
                        </p>
                      </div>
                      <div className="row-actions">
                        <button type="button" disabled={busy || !activeGroups.size} onClick={() => openReminder(item)}>Edit</button>
                        <button
                          type="button"
                          disabled={busy || (!item.active && !groupActive)}
                          onClick={() => void mutate('reminder/status', { id: item.id, active: !item.active },
                            item.active ? 'Jadwal dijeda.' : 'Jadwal diaktifkan.')}
                        >
                          {item.active ? 'Jeda' : 'Aktifkan'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="sub">Belum ada jadwal tambahan.</p>}
          </section>
        );
      })}
    </section>
  );
}
