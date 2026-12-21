import React, { useState } from 'react';
import {
  Activity, BellRing, CheckCircle2, Clock, Database, HardDrive,
  MessageSquare, Plus, RefreshCw, Server, ShieldCheck, Smartphone,
  Users, Workflow, AlertTriangle, FileText
} from 'lucide-react';
import { connectionLabel, formatBytes, formatDuration, wibDateTime } from '../api';
import { DonutBreakdown, StackedBarChart } from '../charts';
import type { Dashboard, PageId } from '../types';

export function OverviewPage({
  data,
  version,
  busy,
  onNavigate,
  onNewReminder,
  onBackup,
  onSyncGroups
}: {
  data: Dashboard;
  version: string;
  busy: boolean;
  onNavigate: (page: PageId) => void;
  onNewReminder: () => void;
  onBackup: () => void;
  onSyncGroups: () => void;
}) {
  const [range, setRange] = useState<'24h' | '7d' | '30d'>('7d');
  const activeGroups = data.groups.filter(g => g.active);
  const analytics = data.analytics;
  const qTotals = analytics?.queueTotals ?? { waiting: 0, sending: 0, sent: 0, uncertain: 0, missed: 0, cancelled: 0, failed: 0 };
  const upcoming = data.reminders.filter(r => r.active && r.next_at > Date.now()).slice(0, 6);

  const chartSeries =
    range === '24h'
      ? (analytics?.hourly24 ?? []).map(b => ({ label: b.label, primary: b.sent, secondary: b.issue }))
      : range === '7d'
        ? (analytics?.daily7 ?? []).map(b => ({ label: b.short || b.label, primary: b.sent, secondary: b.issue }))
        : (analytics?.daily30 ?? []).map(b => ({ label: b.short || b.label, primary: b.sent, secondary: b.issue }));

  const autoSeries = (analytics?.automation7 ?? []).map(b => ({
    label: b.short || b.label,
    primary: b.executed,
    secondary: b.dryRun
  }));

  const checklistRate = analytics?.checklist.rate ?? 0;

  return (
    <>
      <section className="kpi-grid" aria-label="Ringkasan KPI">
        <div className="kpi-card">
          <div className="kpi-top"><span>WhatsApp</span><Smartphone size={16} /></div>
          <div className="kpi-val">{connectionLabel[data.whatsapp] || data.whatsapp}</div>
          <div className="kpi-sub">
            {data.globalPause ? 'Jeda global aktif' : data.diagnostics.pairingOnly ? 'Pairing Only' : data.diagnostics.sendAllowed ? 'Live siap kirim' : 'Dijeda'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Status Worker</span><Server size={16} /></div>
          <div className="kpi-val">Aktif</div>
          <div className="kpi-sub">Uptime {formatDuration(data.stats.uptime)} · {Math.round(data.stats.workerRss / 1048576)} MiB</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Grup Aktif</span><Users size={16} /></div>
          <div className="kpi-val">{activeGroups.length} / {data.groups.length}</div>
          <div className="kpi-sub">Whitelist aktif</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Automation Aktif</span><Workflow size={16} /></div>
          <div className="kpi-val">{analytics?.automations.active ?? 0} / {analytics?.automations.total ?? 0}</div>
          <div className="kpi-sub">{analytics?.automations.runs24h ?? 0} eksekusi 24j</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Antrean Pending</span><Clock size={16} /></div>
          <div className="kpi-val">{qTotals.waiting + qTotals.sending}</div>
          <div className="kpi-sub">{qTotals.uncertain} ragu-ragu</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Pesan Berhasil</span><CheckCircle2 size={16} /></div>
          <div className="kpi-val">{qTotals.sent}</div>
          <div className="kpi-sub">API kirim: {data.diagnostics.providerSendCalls ?? 0}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Pesan Gagal / Terlewat</span><AlertTriangle size={16} /></div>
          <div className="kpi-val">{qTotals.failed}</div>
          <div className="kpi-sub">{qTotals.missed} terlewat · {qTotals.uncertain} ragu</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Jadwal Hari Ini</span><BellRing size={16} /></div>
          <div className="kpi-val">{analytics?.todaySchedules ?? 0}</div>
          <div className="kpi-sub">Zona waktu WIB</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Checklist Selesai</span><ShieldCheck size={16} /></div>
          <div className="kpi-val">{analytics?.checklist.done ?? 0} / {analytics?.checklist.total ?? 0}</div>
          <div className="kpi-sub">Completion rate {checklistRate}%</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><span>Versi & Backup</span><Database size={16} /></div>
          <div className="kpi-val">v{version}</div>
          <div className="kpi-sub">{data.stats.lastBackup ? wibDateTime.format(data.stats.lastBackup) : 'Belum ada backup'}</div>
        </div>
      </section>

      <section className="panel" style={{ marginBottom: 16 }}>
        <div className="section-head">
          <h2>Tindakan Cepat</h2>
          <span className="muted">Operasional harian dalam satu klik</span>
        </div>
        <div className="section-actions">
          <button type="button" className="primary" onClick={activeGroups.length ? onNewReminder : () => onNavigate('WhatsApp')}>
            <Plus size={16} /> {activeGroups.length ? 'Buat pengingat' : 'Kelola grup'}
          </button>
          <button type="button" onClick={() => onNavigate('Template')}>
            <FileText size={16} /> Buat template
          </button>
          <button type="button" onClick={() => onNavigate('Automation')}>
            <Workflow size={16} /> Tambah automation
          </button>
          <button type="button" onClick={onSyncGroups} disabled={busy || data.whatsapp !== 'connected'}>
            <RefreshCw size={16} /> Sinkronisasi grup
          </button>
          <button type="button" onClick={onBackup} disabled={busy}>
            <Database size={16} /> Buat backup
          </button>
          <button type="button" onClick={() => onNavigate('Monitor')}>
            <Activity size={16} /> Lihat system logs
          </button>
        </div>
      </section>

      <div className="grid-2">
        <section className="panel">
          <div className="section-head">
            <h2>Aktivitas Pengiriman ({range})</h2>
            <div className="chip-row" role="group" aria-label="Rentang grafik pengiriman">
              {(['24h', '7d', '30d'] as const).map(opt => (
                <button
                  key={opt}
                  type="button"
                  className={range === opt ? 'primary sm-btn' : 'sm-btn'}
                  onClick={() => setRange(opt)}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
          <StackedBarChart
            title={`Aktivitas pengiriman ${range}`}
            data={chartSeries}
            primaryLabel="Terkirim"
            secondaryLabel="Terlewat / Ragu"
          />
        </section>

        <section className="panel">
          <div className="section-head">
            <h2>Status Pengiriman & Checklist</h2>
            <span className="muted">Data aktual SQLite</span>
          </div>
          <DonutBreakdown
            title="Distribusi status pesan"
            segments={[
              { label: 'Terkirim', value: qTotals.sent, color: '#10B981' },
              { label: 'Menunggu', value: qTotals.waiting + qTotals.sending, color: '#3B82F6' },
              { label: 'Terlewat / Ragu', value: qTotals.failed, color: '#F59E0B' },
              { label: 'Dibatalkan', value: qTotals.cancelled, color: '#64748B' }
            ]}
          />
          <div style={{ marginTop: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: 6 }}>
              <span>Penyelesaian Checklist Homestay</span>
              <strong>{checklistRate}%</strong>
            </div>
            <div className="progress-track" role="progressbar" aria-valuenow={checklistRate} aria-valuemin={0} aria-valuemax={100}>
              <div className="progress-fill" style={{ width: `${checklistRate}%` }} />
            </div>
          </div>
        </section>
      </div>

      <div className="grid-2">
        <section className="panel">
          <div className="section-head">
            <h2>Aktivitas Automation (7 Hari)</h2>
            <button type="button" className="sm-btn" onClick={() => onNavigate('Automation')}>Buka Studio</button>
          </div>
          <StackedBarChart
            title="Eksekusi automation 7 hari"
            data={autoSeries}
            primaryLabel="Live"
            secondaryLabel="Dry Run"
            primaryColor="#8B5CF6"
            secondaryColor="#3B82F6"
          />
        </section>

        <section className="panel">
          <div className="section-head">
            <h2>Jadwal Mendatang (WIB)</h2>
            <button type="button" className="sm-btn" onClick={() => onNavigate('Kalender')}>Smart Scheduler</button>
          </div>
          {upcoming.length ? (
            <ul className="rows">
              {upcoming.map(item => (
                <li key={item.id}>
                  <div>
                    <strong>{item.title}</strong>
                    <span className="sub">{item.group_name}</span>
                  </div>
                  <time>{wibDateTime.format(item.next_at)}</time>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty">
              <strong>Belum ada jadwal aktif mendatang</strong>
              <p>Buat atau aktifkan pengingat pada grup aktif untuk mulai menjadwalkan pesan.</p>
            </div>
          )}
        </section>
      </div>

      <div className="grid-3">
        <section className="panel">
          <div className="section-head">
            <h2>Kesehatan Sistem & Storage</h2>
            <HardDrive size={16} className="muted" />
          </div>
          <dl className="kv">
            <div><dt>CPU Worker</dt><dd>{data.stats.cpu === null ? 'Mengukur…' : `${data.stats.cpu.toFixed(1)}%`}</dd></div>
            <div><dt>RAM Worker</dt><dd>{Math.round(data.stats.workerRss / 1048576)} MiB</dd></div>
            <div><dt>Ukuran DB / WAL</dt><dd>{formatBytes(data.dbSizes?.dbBytes)} / {formatBytes(data.dbSizes?.walBytes)}</dd></div>
            <div><dt>Ruang Disk Bebas</dt><dd>{data.stats.storage ? formatBytes(data.stats.storage.free) : '—'}</dd></div>
            <div><dt>Heartbeat</dt><dd>{wibDateTime.format(data.stats.heartbeat)}</dd></div>
          </dl>
        </section>

        <section className="panel">
          <div className="section-head">
            <h2>Koneksi & Grup Aktif</h2>
            <MessageSquare size={16} className="muted" />
          </div>
          <dl className="kv">
            <div><dt>Status WA</dt><dd><span className={`status ${data.whatsapp === 'connected' ? 'good' : 'warn'}`}>{connectionLabel[data.whatsapp]}</span></dd></div>
            <div><dt>Provider</dt><dd>{data.diagnostics.provider}</dd></div>
            <div><dt>Reconnect</dt><dd>{data.whatsappMeta?.reconnectCount ?? 0}x</dd></div>
            <div><dt>HTTPS Privat</dt><dd>{data.network?.mode === 'tailscale' && data.network.connected ? 'Tailscale Aktif' : 'Lokal'}</dd></div>
          </dl>
          {activeGroups.length > 0 && (
            <div className="chip-row" style={{ marginTop: 10 }}>
              {activeGroups.map(g => <span key={g.id} className="status good">{g.name}</span>)}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="section-head">
            <h2>Aktivitas Terbaru</h2>
            <button type="button" className="sm-btn" onClick={() => onNavigate('Pesan')}>Riwayat</button>
          </div>
          {data.audit.length ? (
            <ul className="rows">
              {data.audit.slice(0, 6).map(a => (
                <li key={a.id}>
                  <div>
                    <strong>{a.action}</strong>
                    <span className="sub">{wibDateTime.format(a.time)} WIB</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Belum ada aktivitas tercatat.</p>
          )}
        </section>
      </div>
    </>
  );
}
