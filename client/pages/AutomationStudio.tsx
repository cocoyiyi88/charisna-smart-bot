import React, { useState } from 'react';
import { Copy, Play, Plus, Trash2, Workflow } from 'lucide-react';
import { parseJsonSafe, request, wibDateTime } from '../api';
import type { AutomationItem, AutomationRun, Group, TemplateItem } from '../types';

const TRIGGERS: [string, string, boolean?][] = [
  ['schedule_time', 'Waktu tertentu (WIB harian)'],
  ['schedule_recurring', 'Jadwal berulang (interval)'],
  ['weekday', 'Hari & jam tertentu'],
  ['checklist_done', 'Checklist Homestay selesai'],
  ['checklist_pending', 'Checklist Homestay belum selesai'],
  ['whatsapp_command', 'Perintah WhatsApp yang diizinkan'],
  ['integration_event', 'Kondisi data integrasi resmi (Belum tersedia — menunggu API integrasi)', true]
];

const ACTIONS: [string, string, boolean?][] = [
  ['send_reminder', 'Kirim pengingat ke grup'],
  ['send_template', 'Kirim dari template'],
  ['send_report', 'Kirim laporan Homestay'],
  ['send_attachment', 'Kirim lampiran (Belum aktif — gunakan Smart Scheduler)', true],
  ['create_notification', 'Buat notifikasi internal'],
  ['schedule_followup', 'Jadwalkan follow-up']
];

function runStatusInfo(status: string): [string, string] {
  switch (status) {
    case 'evaluated': return ['info', 'Dievaluasi'];
    case 'queued': return ['info', 'Masuk Antrean'];
    case 'provider_called': return ['good', 'Kirim Dipanggil'];
    case 'delivered': return ['good', 'Diterima'];
    case 'uncertain': return ['warn', 'Ragu-ragu'];
    case 'failed': return ['bad', 'Gagal'];
    case 'cancelled': return ['warn', 'Dibatalkan'];
    default: return ['info', status];
  }
}

const DAYS = [
  [1, 'Sen'], [2, 'Sel'], [3, 'Rab'], [4, 'Kam'], [5, 'Jum'], [6, 'Sab'], [0, 'Min']
];

export function AutomationStudioPage({
  automations,
  runs,
  groups,
  templates,
  busy,
  mutate
}: {
  automations: AutomationItem[];
  runs: AutomationRun[];
  groups: Group[];
  templates: TemplateItem[];
  busy: boolean;
  mutate: (path: string, body: object, message: string) => Promise<void>;
}) {
  const activeGroups = groups.filter(g => g.active);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [triggerType, setTriggerType] = useState('schedule_time');
  const [time, setTime] = useState('08:00');
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [command, setCommand] = useState('ping');
  const [commandRole, setCommandRole] = useState<'any' | 'owner'>('any');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [groupId, setGroupId] = useState(activeGroups[0]?.id ?? '');
  const [moduleState, setModuleState] = useState('');
  const [actionType, setActionType] = useState('send_reminder');
  const [templateId, setTemplateId] = useState('');
  const [message, setMessage] = useState('');
  const [delayMinutes, setDelayMinutes] = useState(15);
  const [cooldownMinutes, setCooldownMinutes] = useState(15);
  const [rateLimitPerDay, setRateLimitPerDay] = useState(10);
  const [dryResult, setDryResult] = useState<{ status: string; reason: string; preview: string; groupName: string | null } | null>(null);

  function loadItem(item: AutomationItem) {
    const tc = parseJsonSafe<Record<string, unknown>>(item.trigger_config, {});
    const cond = parseJsonSafe<Record<string, unknown>>(item.conditions, {});
    const ac = parseJsonSafe<Record<string, unknown>>(item.action_config, {});
    setEditingId(item.id);
    setName(item.name);
    setEnabled(Boolean(item.enabled));
    setTriggerType(item.trigger_type);
    setTime(String(tc.time || '08:00'));
    setIntervalMinutes(Number(tc.intervalMinutes || 60));
    setCommand(String(tc.command || 'ping'));
    setCommandRole(cond.role === 'owner' ? 'owner' : 'any');
    setDays(Array.isArray(cond.days) ? cond.days.map(Number) : [1, 2, 3, 4, 5]);
    setGroupId(String(ac.groupId || cond.groupId || tc.groupId || activeGroups[0]?.id || ''));
    setModuleState(String(cond.moduleState || ''));
    setActionType(item.action_type);
    setTemplateId(ac.templateId ? String(ac.templateId) : '');
    setMessage(String(ac.message || ''));
    setDelayMinutes(Number(ac.delayMinutes || 15));
    setCooldownMinutes(item.cooldown_minutes);
    setRateLimitPerDay(item.rate_limit_per_day);
    setDryResult(null);
  }

  function resetForm() {
    setEditingId(null);
    setName('');
    setEnabled(false);
    setTriggerType('schedule_time');
    setTime('08:00');
    setCommand('ping');
    setCommandRole('any');
    setMessage('');
    setDryResult(null);
  }

  function buildPayload() {
    return {
      id: editingId ?? undefined,
      name,
      enabled,
      triggerType,
      triggerConfig: { time, intervalMinutes, days, groupId, command },
      conditions: { days, groupId, moduleState, role: commandRole },
      actionType,
      actionConfig: { groupId, templateId: templateId ? Number(templateId) : undefined, message, delayMinutes },
      cooldownMinutes,
      rateLimitPerDay
    };
  }

  async function runDryCheck(id?: number) {
    const res = await request<{ status: string; reason: string; preview: string; groupName: string | null }>(
      'automation/dry-run',
      id ? { id } : buildPayload()
    );
    setDryResult(res);
  }

  return (
    <div className="overview">
      <section className="panel">
        <div className="section-head">
          <h2><Workflow size={18} style={{ verticalAlign: 'text-bottom' }} /> {editingId ? 'Edit Automation' : 'Rule Builder (WHEN → IF → THEN)'}</h2>
          {editingId && <button type="button" className="sm-btn" onClick={resetForm}>Buat aturan baru</button>}
        </div>

        <form onSubmit={event => {
          event.preventDefault();
          void mutate('automation', buildPayload(), 'Aturan automation disimpan.');
        }}>
          <label>
            Nama aturan
            <input value={name} onChange={e => setName(e.target.value)} maxLength={120} required placeholder="Contoh: Pengingat Sore Kos Depan" />
          </label>

          <div className="form-grid">
            <label>
              WHEN (Trigger)
              <select value={triggerType} onChange={e => setTriggerType(e.target.value)}>
                {TRIGGERS.map(([val, lbl, off]) => <option key={val} value={val} disabled={Boolean(off)}>{lbl}</option>)}
              </select>
            </label>
            {triggerType === 'schedule_recurring' ? (
              <label>
                Interval (menit, min 15)
                <input type="number" min={15} max={1440} value={intervalMinutes} onChange={e => setIntervalMinutes(Number(e.target.value))} />
              </label>
            ) : triggerType === 'whatsapp_command' ? (
              <label>
                Perintah WhatsApp (tanpa !)
                <input value={command} onChange={e => setCommand(e.target.value)} maxLength={24} placeholder="Contoh: ping atau tugas" />
              </label>
            ) : (
              <label>
                Jam target (WIB)
                <input type="time" value={time} onChange={e => setTime(e.target.value)} />
              </label>
            )}
          </div>
          {triggerType === 'whatsapp_command' && (
            <label>
              Hak pengirim perintah
              <select value={commandRole} onChange={e => setCommandRole(e.target.value === 'owner' ? 'owner' : 'any')}>
                <option value="any">Anggota terdaftar pada grup</option>
                <option value="owner">Hanya Owner / Admin grup</option>
              </select>
            </label>
          )}

          <div>
            <span style={{ fontWeight: 600, fontSize: '0.86rem', display: 'block', marginBottom: 6 }}>IF (Hari & Kondisi)</span>
            <div className="chip-row">
              {DAYS.map(([val, lbl]) => {
                const checked = days.includes(Number(val));
                return (
                  <button
                    key={val}
                    type="button"
                    className={checked ? 'primary sm-btn' : 'sm-btn'}
                    onClick={() => setDays(prev => checked ? prev.filter(d => d !== val) : [...prev, Number(val)])}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-grid">
            <label>
              Grup target (Whitelist)
              <select value={groupId} onChange={e => setGroupId(e.target.value)}>
                <option value="">Tidak pilih grup</option>
                {activeGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
            <label>
              Kondisi modul Homestay
              <select value={moduleState} onChange={e => setModuleState(e.target.value)}>
                <option value="">Semua kondisi</option>
                <option value="active">Homestay aktif</option>
                <option value="paused">Homestay dijeda</option>
              </select>
            </label>
          </div>

          <div className="form-grid">
            <label>
              THEN (Aksi)
              <select value={actionType} onChange={e => setActionType(e.target.value)}>
                {ACTIONS.map(([val, lbl, off]) => <option key={val} value={val} disabled={Boolean(off)}>{lbl}</option>)}
              </select>
            </label>
            {actionType === 'send_template' ? (
              <label>
                Template pesan
                <select value={templateId} onChange={e => setTemplateId(e.target.value)}>
                  <option value="">Pilih template</option>
                  {templates.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
              </label>
            ) : actionType === 'schedule_followup' ? (
              <label>
                Tunda follow-up (menit)
                <input type="number" min={1} max={1440} value={delayMinutes} onChange={e => setDelayMinutes(Number(e.target.value))} />
              </label>
            ) : (
              <label>
                Cooldown (menit)
                <input type="number" min={0} max={1440} value={cooldownMinutes} onChange={e => setCooldownMinutes(Number(e.target.value))} />
              </label>
            )}
          </div>

          {actionType !== 'send_template' && actionType !== 'send_report' && (
            <label>
              Isi pesan / notifikasi
              <textarea value={message} onChange={e => setMessage(e.target.value)} rows={3} maxLength={2000} placeholder="Pesan atau {{nama_grup}} {{jam}}…" />
            </label>
          )}

          <div className="form-grid">
            <label>
              Batas maksimal per hari (Rate limit)
              <input type="number" min={1} max={200} value={rateLimitPerDay} onChange={e => setRateLimitPerDay(Number(e.target.value))} />
            </label>
            <label className="check" style={{ alignSelf: 'end' }}>
              <input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} />
              Aktifkan aturan (Idempotency & anti-loop aktif)
            </label>
          </div>

          <div className="section-actions">
            <button type="submit" className="primary" disabled={busy}>
              <Plus size={16} /> {editingId ? 'Simpan perubahan' : 'Simpan automation'}
            </button>
            <button type="button" disabled={busy || !name.trim()} onClick={() => void runDryCheck()}>
              <Play size={16} /> Dry Run (Simulasi)
            </button>
          </div>
        </form>

        {dryResult && (
          <div className="notice" style={{ marginTop: 14 }}>
            <strong>Hasil Dry Run ({dryResult.status})</strong>
            <div className="sub">{dryResult.reason}</div>
            {dryResult.preview && <div className="preview" style={{ marginTop: 8 }}>{dryResult.preview}</div>}
          </div>
        )}
      </section>

      <div style={{ display: 'grid', gap: 16 }}>
        <section className="panel">
          <div className="section-head">
            <h2>Daftar Automation</h2>
            <span className="muted">{automations.length} aturan</span>
          </div>
          {automations.length ? (
            <ul className="rows">
              {automations.map(item => (
                <li key={item.id}>
                  <div>
                    <strong>{item.name}</strong>
                    <span className="sub">
                      {item.trigger_type} → {item.action_type} · Cooldown {item.cooldown_minutes}m · Limit {item.rate_limit_per_day}/hr
                    </span>
                  </div>
                  <div className="row-actions">
                    <span className={`status ${item.enabled ? 'good' : 'warn'}`}>{item.enabled ? 'Aktif' : 'Nonaktif'}</span>
                    <button type="button" className="sm-btn" onClick={() => loadItem(item)}>Edit</button>
                    <button type="button" className="sm-btn" disabled={busy} onClick={() => void runDryCheck(item.id)}>Dry Run</button>
                    <button
                      type="button"
                      className="sm-btn"
                      disabled={busy}
                      onClick={() => void mutate('automation/duplicate', { id: item.id }, 'Automation diduplikasi.')}
                      aria-label={`Duplikasi ${item.name}`}
                    >
                      <Copy size={14} />
                    </button>
                    <button
                      type="button"
                      className="sm-btn"
                      disabled={busy}
                      onClick={() => void mutate('automation/status', { id: item.id, enabled: !item.enabled }, 'Status automation diperbarui.')}
                    >
                      {item.enabled ? 'Jeda' : 'Aktifkan'}
                    </button>
                    <button
                      type="button"
                      className="danger-btn sm-btn"
                      disabled={busy}
                      aria-label={`Hapus ${item.name}`}
                      onClick={() => void mutate('automation/delete', { id: item.id }, 'Automation dihapus.')}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Belum ada aturan automation. Buat aturan pertama melalui form WHEN → IF → THEN.</p>
          )}
        </section>

        <section className="panel">
          <div className="section-head">
            <h2>Riwayat Eksekusi</h2>
            <span className="muted">Dry-run & live</span>
          </div>
          {runs.length ? (
            <ul className="rows">
              {runs.slice(0, 15).map(run => {
                const [tone, label] = runStatusInfo(run.status);
                return (
                  <li key={run.id}>
                    <div>
                      <strong>{run.automation_name}</strong>
                      <span className="sub">{run.mode} · {run.detail}</span>
                    </div>
                    <div className="row-actions">
                      <span className={`status ${tone}`}>{label}</span>
                      <time>{wibDateTime.format(run.ran_at)} WIB</time>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="empty">Belum ada riwayat eksekusi automation.</p>
          )}
        </section>
      </div>
    </div>
  );
}
