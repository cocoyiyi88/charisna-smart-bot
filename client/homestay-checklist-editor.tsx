import React, { useRef, useState } from 'react';
import { formatHomestayChecklist, homestayTaskLength, homestayTaskLimit, homestayTitleLength } from '../server/homestay-checklist.mjs';
import { weekdayNames } from '../server/weekly-schedule.mjs';
import type { HomestayDailyPlan, HomestayModule } from './types';

type SavePlan = (group: string, plan: HomestayDailyPlan) => Promise<HomestayDailyPlan>;

export function HomestayChecklistEditor({ modules, busy, save }: { modules: HomestayModule[]; busy: boolean; save: SavePlan }) {
  const [group, setGroup] = useState('');
  const [weekday, setWeekday] = useState(() => new Date(Date.now() + 7 * 3600000).getUTCDay());
  const selected = modules.find(item => item.group_id === group) ?? modules[0];
  const plans = selected?.dailyPlans ?? [];
  const plan = plans.find(item => item.weekday === weekday);

  return <section className="panel" aria-labelledby="homestay-daily-checklist">
    <h2 id="homestay-daily-checklist">Checklist tugas harian</h2>
    <p className="sub">Atur tugas per hari untuk balasan !tugas dan pengingat bawaan. Simpan sebelum berpindah hari.</p>
    {plan ? <>
      <div className="form-grid checklist-selectors">
        <label>Grup
          <select value={selected.group_id} onChange={event => setGroup(event.target.value)}>
            {modules.map(item => <option key={item.group_id} value={item.group_id}>{item.name}</option>)}
          </select>
        </label>
        <label>Hari
          <select value={weekday} onChange={event => setWeekday(Number(event.target.value))}>
            {plans.map(item => <option key={item.weekday} value={item.weekday}>
              {weekdayNames[item.weekday]} · {item.items.length ? `${item.items.length} tugas` : 'Libur'}
            </option>)}
          </select>
        </label>
      </div>
      <ChecklistDay key={selected.group_id + ':' + weekday} plan={plan} group={selected} busy={busy} save={save} />
    </> : <p className="sub">Aktifkan modul Homestay untuk grup yang ingin diatur.</p>}
  </section>;
}

function ChecklistDay({ group, plan, busy, save }: { group: HomestayModule; plan: HomestayDailyPlan; busy: boolean; save: SavePlan }) {
  const [original, setOriginal] = useState(plan);
  const [title, setTitle] = useState(plan.title);
  const [rows, setRows] = useState(() => plan.items.map((text, id) => ({ id, text })));
  const nextId = useRef(rows.length);
  const pendingFocus = useRef<number | null>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const [previewKind, setPreviewKind] = useState('');
  const [status, setStatus] = useState<{ error: boolean; message: string }>();
  const [saving, setSaving] = useState(false);
  const available = (group.defaultReminders ?? []).filter(item => item.kind !== 'weekly');
  const items = rows.map(row => row.text.trim());
  const previewItems = items.filter(Boolean);
  const reminder = available.find(item => item.kind === previewKind);
  const preview = reminder && !previewItems.length ? 'Bot tidak mengirim pengingat checklist saat daftar tugas kosong.'
    : formatHomestayChecklist({ title: title.trim() || 'Checklist kebersihan', items: previewItems }, reminder?.message);
  const changed = title.trim() !== original.title || items.length !== original.items.length
    || items.some((item, index) => item !== original.items[index]);
  const stale = plan.revision > original.revision;

  function usePlan(saved: HomestayDailyPlan) {
    setOriginal(saved);
    setTitle(saved.title);
    setRows(saved.items.map(text => ({ id: nextId.current++, text })));
  }

  return <form onSubmit={async event => {
    event.preventDefault();
    if (!changed || stale || items.some(item => !item)) return;
    setSaving(true);
    setStatus(undefined);
    try {
      const saved = await save(group.group_id, { weekday: plan.weekday, title: title.trim(), items, revision: original.revision });
      setOriginal(saved);
      setStatus({ error: false, message: `Checklist ${weekdayNames[plan.weekday]} disimpan.` });
    } catch (error) {
      setStatus({ error: true, message: (error as Error).message });
    } finally {
      setSaving(false);
    }
  }}>
    <button type="button" className="checklist-preview-link" onClick={() => {
      previewHeading.current?.scrollIntoView({ block: 'start' });
      previewHeading.current?.focus({ preventScroll: true });
    }}>Lihat pratinjau</button>
    <div className="checklist-editor">
      <div className="checklist-editor-fields">
        <label>Judul checklist
          <input value={title} onChange={event => setTitle(event.target.value)} maxLength={homestayTitleLength} required />
        </label>
        <ol className="checklist-task-list">
          {rows.map((row, index) => <li key={row.id}>
            <label>Tugas {index + 1}
              <textarea className="checklist-task-input" rows={1} required maxLength={homestayTaskLength} value={row.text}
                ref={input => {
                  if (input && pendingFocus.current === row.id) {
                    pendingFocus.current = null;
                    input.focus();
                  }
                }}
                onChange={event => {
                  const text = event.target.value.replace(/[\r\n]+/g, ' ');
                  setRows(current => current.map(item => item.id === row.id ? { ...item, text } : item));
                }} />
            </label>
            <button className="danger-btn" type="button" aria-label={`Hapus tugas ${index + 1}`}
              onClick={() => setRows(current => current.filter(item => item.id !== row.id))}>Hapus</button>
          </li>)}
        </ol>
        <button type="button" disabled={rows.length >= homestayTaskLimit} onClick={() => {
          const id = nextId.current++;
          pendingFocus.current = id;
          setRows(current => [...current, { id, text: '' }]);
        }}>Tambah tugas</button>
      </div>
      <div className="checklist-preview">
        <h3 ref={previewHeading} tabIndex={-1}>Pratinjau WhatsApp</h3>
        <label>Jenis pesan
          <select value={previewKind} onChange={event => setPreviewKind(event.target.value)}>
            <option value="">Balasan !tugas</option>
            {available.map(item => <option key={item.kind} value={item.kind}>{item.title}</option>)}
          </select>
        </label>
        <p className="preview">{preview}</p>
        <p className="sub">Pratinjau tidak mengirim pesan. Hari tanpa tugas dianggap libur. Untuk checklist yang sudah selesai, catatan hari itu tetap tersimpan.</p>
      </div>
    </div>
    {stale && <p className="alert" role="alert">Checklist sudah diubah di sesi lain. <button type="button" onClick={() => {
      usePlan(plan);
      setStatus(undefined);
    }}>Muat versi terbaru</button></p>}
    {status && <p role={status.error ? 'alert' : 'status'} className={status.error ? 'alert' : 'notice'}>{status.message}</p>}
    <div className="row-actions">
      <button className="primary" type="submit" disabled={busy || saving || !changed || stale || !title.trim() || items.some(item => !item)}>
        {saving ? 'Menyimpan…' : 'Simpan checklist'}
      </button>
    </div>
  </form>;
}
