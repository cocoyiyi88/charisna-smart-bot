import React, { useEffect, useState } from 'react';
import { Activity, Download, RefreshCw } from 'lucide-react';
import { connectionLabel, formatBytes, formatDuration, request, wibDateTime } from '../api';
import { AreaLineChart } from '../charts';
import { RemoteAccess } from '../remote-access';
import type { Dashboard } from '../types';

export function SystemMonitorPage({
  data,
  autoRefresh,
  setAutoRefresh,
  onRefreshNow
}: {
  data: Dashboard;
  autoRefresh: boolean;
  setAutoRefresh: (next: boolean) => void;
  onRefreshNow: () => void;
}) {
  const [logs, setLogs] = useState<string[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  async function loadLogs() {
    setLoadingLogs(true);
    try {
      const res = await request<{ lines: string[] }>('system/logs');
      setLogs(res.lines);
    } catch {
      setLogs(['Gagal memuat log ter-sanitasi.']);
    } finally {
      setLoadingLogs(false);
    }
  }

  useEffect(() => {
    void loadLogs();
  }, []);

  const history = data.metricsHistory ?? [];
  const cpuSeries = history.map(p => ({
    label: new Date(p.sampled_at + 25_200_000).toISOString().slice(11, 16),
    value: p.cpu ?? 0
  }));
  const rssSeries = history.map(p => ({
    label: new Date(p.sampled_at + 25_200_000).toISOString().slice(11, 16),
    value: (p.worker_rss ?? 0) / 1048576
  }));

  const diskFree = data.stats.storage?.free ?? 0;
  const diskTotal = data.stats.storage?.total ?? 0;
  const diskLow = diskTotal > 0 && diskFree < 2 * 1073741824;
  const heartbeatAge = Date.now() - data.stats.heartbeat;

  return (
    <>
      {diskLow && (
        <div className="warn-banner" role="status">
          <strong>Peringatan Kapasitas Disk:</strong> Ruang bebas tersisa {formatBytes(diskFree)}. Pertimbangkan membersihkan snapshot lama di luar DB aktif.
        </div>
      )}

      <section className="panel" style={{ marginBottom: 16 }}>
        <div className="section-head">
          <h2><Activity size={18} style={{ verticalAlign: 'text-bottom' }} /> System Monitor</h2>
          <div className="section-actions">
            <label className="check">
              <input type="checkbox" checked={autoRefresh} onChange={e => setAutoRefresh(e.target.checked)} />
              Auto-refresh (3.5d)
            </label>
            <button type="button" className="sm-btn" onClick={onRefreshNow}>
              <RefreshCw size={14} /> Muat ulang
            </button>
            <a className="sm-btn" href="/api/diagnostics/export" download style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '5px 10px' }}>
              <Download size={14} /> Export Diagnostics (Sanitized)
            </a>
          </div>
        </div>

        <div className="grid-3">
          <div>
            <h3>Proses & Runtime</h3>
            <dl className="kv">
              <div><dt>Uptime Worker</dt><dd>{formatDuration(data.stats.uptime)}</dd></div>
              <div><dt>Heartbeat terakhir</dt><dd>{wibDateTime.format(data.stats.heartbeat)} ({Math.max(0, Math.round(heartbeatAge / 1000))}d lalu)</dd></div>
              <div><dt>Watchdog</dt><dd><span className="status good">Aktif (supervisi)</span></dd></div>
              <div><dt>CPU Worker</dt><dd>{data.stats.cpu === null ? 'Mengukur…' : `${data.stats.cpu.toFixed(2)}%`}</dd></div>
              <div><dt>RAM Worker (RSS)</dt><dd>{formatBytes(data.stats.workerRss)}</dd></div>
            </dl>
          </div>
          <div>
            <h3>Server & Penyimpanan</h3>
            <dl className="kv">
              <div><dt>RAM Server</dt><dd>{formatBytes(data.stats.ram)} / {formatBytes(data.stats.totalRam)}</dd></div>
              <div><dt>Disk Bebas</dt><dd>{data.stats.storage ? `${formatBytes(diskFree)} / ${formatBytes(diskTotal)}` : '—'}</dd></div>
              <div><dt>Database SQLite</dt><dd>{formatBytes(data.dbSizes?.dbBytes)} (skema {data.diagnostics.schema})</dd></div>
              <div><dt>WAL Size</dt><dd>{formatBytes(data.dbSizes?.walBytes)}</dd></div>
              <div><dt>Log Worker</dt><dd>{formatBytes(data.dbSizes?.logBytes)}</dd></div>
            </dl>
          </div>
          <div>
            <h3>Jaringan & WhatsApp</h3>
            <dl className="kv">
              <div><dt>WhatsApp</dt><dd><span className={`status ${data.whatsapp === 'connected' ? 'good' : 'warn'}`}>{connectionLabel[data.whatsapp]}</span></dd></div>
              <div><dt>Mode Provider</dt><dd>{data.diagnostics.provider}</dd></div>
              <div><dt>HTTPS Privat</dt><dd>{data.network?.mode === 'tailscale' && data.network.connected ? 'Tailscale Terhubung' : 'Loopback Lokal'}</dd></div>
              <div><dt>Tailscale Serve</dt><dd>{data.network?.url || '127.0.0.1'}</dd></div>
            </dl>
          </div>
        </div>
      </section>

      <div className="grid-2">
        <section className="panel">
          <div className="section-head">
            <h2>Riwayat CPU Worker (%)</h2>
            <span className="muted">{history.length} sampel</span>
          </div>
          <AreaLineChart title="Riwayat CPU Worker" data={cpuSeries} unit="%" color="#3B82F6" />
        </section>
        <section className="panel">
          <div className="section-head">
            <h2>Riwayat RAM Worker (MiB)</h2>
            <span className="muted">{history.length} sampel</span>
          </div>
          <AreaLineChart title="Riwayat RAM Worker" data={rssSeries} unit=" MiB" color="#10B981" />
        </section>
      </div>

      <div className="grid-2">
        <section className="panel">
          <div className="section-head">
            <h2>Log Worker (Tersanitasi)</h2>
            <button type="button" className="sm-btn" disabled={loadingLogs} onClick={() => void loadLogs()}>
              <RefreshCw size={14} /> Segarkan log
            </button>
          </div>
          <p className="sub">JID, token, dan jalur user lokal disamarkan otomatis.</p>
          <div className="log-box">
            {logs.length ? logs.join('\n') : 'Belum ada baris log worker.'}
          </div>
        </section>

        <section className="panel">
          <RemoteAccess network={data.network} error={data.networkError} />
        </section>
      </div>
    </>
  );
}
