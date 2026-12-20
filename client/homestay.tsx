import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { advanceWeeklyOccurrence, weekdayNames, weeklyHomestayTag, weeklySlot } from '../server/weekly-schedule.mjs';
import { parseJsonSafe, wibDateTime } from './api';
import type { HomestayDailyPlan, HomestayModule, Reminder } from './types';
import { HomestayChecklistEditor } from './homestay-checklist-editor';
import { TaskPhotos, type Photo, type Task } from './task-photos';

type Group = { id: string; name: string; active: number };
type Holiday = { group_id: string; day: string };
type Props = {
  groups: Group[];
  reminders: Reminder[];
  openReminder: (item: Reminder | null, day?: number) => void;
  modules: HomestayModule[];
  tasks: Task[];
  holidays: Holiday[];
  photos: Photo[];
  upload: (body: object) => Promise<unknown>;
  saveChecklist: (group: string, plan: HomestayDailyPlan) => Promise<HomestayDailyPlan>;
  busy: boolean;
  mutate: (path: string, body: object, message: string) => Promise<void>;
};

function formatJid(sender: string) {
  const match = /^(\d+)@s\.whatsapp\.net$/.exec(sender.trim());
  return match ? '+' + match[1] + ' (' + sender.trim() + ')' : sender;
}

export function Homestay({ groups, reminders, openReminder, modules, tasks, holidays, photos, upload, saveChecklist, busy, mutate }: Props) {
  const [filter, setFilter] = useState('');
  const [editingDefault, setEditingDefault] = useState<string | null>(null);
  const [group, setGroup] = useState('');
  const [owner, setOwner] = useState('');
  const [members, setMembers] = useState('');
  const selectedGroup = groups.find(item => item.id === group);
  const operatorList = members.split(/[\s,]+/).filter(Boolean);

  const todayWib = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const filteredTasks = tasks.filter(task => !filter || task.group_id === filter);
  const countedTasks = filteredTasks.filter(task => parseJsonSafe<string[]>(task.checklist, []).length);
  const todaysTasks = countedTasks.filter(task => task.day === todayWib);
  const completedCount = countedTasks.filter(t => t.status === 'selesai').length;
  const pendingCount = countedTasks.length - completedCount;
  const completionRate = countedTasks.length ? Math.round((completedCount / countedTasks.length) * 100) : 0;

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
      <section className="kpi-grid homestay-kpis" aria-label="Ringkasan Homestay">
        <div className="kpi-card">
          <div className="kpi-top"><span>Checklist hari ini</span></div>
          <div className="kpi-val">{todaysTasks.length}</div>
          <div className="kpi-sub">{todaysTasks.map(task => task.title).join(' · ') || 'Belum ada checklist tercatat'}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Selesai / tertunda</span></div>
          <div className="kpi-val">{completedCount} / {pendingCount}</div>
          <div className="kpi-sub">!selesai menghentikan tindak lanjut</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Tingkat penyelesaian</span></div>
          <div className="kpi-val">{completionRate}%</div>
          <div className="progress-track"><div className="progress-fill" style={{ width: `${completionRate}%` }} /></div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Dokumentasi foto</span></div>
          <div className="kpi-val">{photos.length}</div>
          <div className="kpi-sub">Maks. 5 foto per tugas</div>
        </div>
      </section>

      <HomestayChecklistEditor modules={modules} busy={busy} save={saveChecklist} />

      <section className="panel" aria-labelledby="default-homestay-reminders">
        <h2 id="default-homestay-reminders">Jadwal pengingat bawaan</h2>
        <p className="sub">Edit jam dan pembuka pesan. Jika pesan lama sudah masuk antrean, perubahan berlaku mulai hari jadwal berikutnya. Checklist serta riwayat pekerjaan tetap tersimpan.</p>
        {modules.length ? modules.map(module => {
          const active = !module.paused && groups.some(item => item.id === module.group_id && item.active);
          return (
            <section className="weekly-day" key={module.group_id}>
              <div className="section-head">
                <h3>{module.name}</h3>
                <span className={`status ${active ? 'good' : 'warn'}`}>{active ? 'Aktif' : 'Dijeda'}</span>
              </div>
              {module.defaultReminders?.length ? (
                <ul className="rows">
                  {module.defaultReminders.map(reminder => {
                    const key = `${module.group_id}:${reminder.kind}`;
                    const time = `${String(Math.floor(reminder.minute / 60)).padStart(2, '0')}:${String(reminder.minute % 60).padStart(2, '0')}`;
                    const target = { group: module.group_id, kind: reminder.kind };
                    return (
                      <li className="homestay-default-row" key={reminder.kind}>
                        <div className="weekly-message">
                          <strong>{reminder.title} · {time} WIB</strong>
                          <p className="sub">{reminder.days || 'Belum ada hari dengan tugas'}</p>
                          {reminder.message && <p className="preview">{reminder.message}</p>}
                          {editingDefault === key && (
                            <form className="homestay-default-form" onSubmit={event => {
                              event.preventDefault();
                              const fields = Object.fromEntries(new FormData(event.currentTarget));
                              void mutate('homestay/default-reminder', { ...target, ...fields }, 'Pengingat bawaan diperbarui.');
                            }}>
                              <label>Jam kirim (WIB)<input type="time" name="time" defaultValue={time} required /></label>
                              <label>Pembuka pesan
                                <textarea name="message" rows={3} maxLength={3500} defaultValue={reminder.message}
                                  placeholder={reminder.defaultMessage || 'Opsional'} />
                              </label>
                              <p className="sub">Bot menambahkan checklist atau isi rekap secara otomatis.</p>
                              <div className="row-actions">
                                <button type="button" onClick={() => setEditingDefault(null)}>Tutup</button>
                                <button type="submit" className="primary" disabled={busy}>Simpan perubahan</button>
                              </div>
                            </form>
                          )}
                        </div>
                        {editingDefault !== key && <div className="row-actions">
                          <button type="button" disabled={busy} onClick={() => setEditingDefault(key)}>Edit</button>
                          <button type="button" className="danger-btn" disabled={busy} onClick={() => {
                            if (window.confirm(`Hapus pengingat “${reminder.title}” untuk ${module.name}?`)) {
                              void mutate('homestay/default-reminder', { ...target, remove: true }, 'Pengingat bawaan dihapus.');
                            }
                          }}>Hapus</button>
                        </div>}
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="sub">Belum ada pengingat bawaan untuk grup ini.</p>}
            </section>
          );
        }) : <p className="sub">Aktifkan modul Homestay untuk menampilkan pengingat bawaan.</p>}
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
          <p className="sub">Perintah !selesai membatalkan pengingat lanjutan untuk checklist hari itu.</p>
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
                        <button type="button" className="danger-btn" disabled={busy} onClick={() => {
                          if (window.confirm(`Hapus jadwal ${weekdayNames[day]} pukul ${slot.time} WIB untuk ${item.group_name}?`)) {
                            void mutate('homestay/weekly/delete', { id: item.id }, 'Jadwal mingguan dihapus.');
                          }
                        }}>Hapus</button>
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
