import type { PageId } from './types';

export const WIB_OFFSET = 25_200_000;

export const wibDateTime = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Jakarta'
});

export const wibClock = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Asia/Jakarta'
});

export const inputTime = (epoch: number) => new Date(epoch + WIB_OFFSET).toISOString().slice(0, 16);

export const connectionLabel: Record<string, string> = {
  connected: 'Terhubung',
  disconnected: 'Terputus',
  connecting: 'Menghubungkan',
  reconnecting: 'Menyambungkan ulang',
  qr: 'Pindai QR',
  authentication: 'Perlu taut ulang',
  error: 'Gangguan'
};

export const queueStatusLabel: Record<string, string> = {
  waiting: 'Menunggu',
  sending: 'Mengirim',
  sent: 'Terkirim',
  uncertain: 'Ragu-ragu',
  missed: 'Terlewat',
  cancelled: 'Dibatalkan'
};

export async function request<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(
    '/api/' + path,
    body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined
  ).catch((cause: unknown) => {
    throw new Error('Dashboard tidak dapat terhubung ke server.', { cause });
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Gagal memuat data.');
  return data;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!Number.isFinite(bytes) || bytes === null || bytes === undefined) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KiB`;
  if (bytes < 1073741824) return `${(bytes / 1048576).toFixed(1)} MiB`;
  return `${(bytes / 1073741824).toFixed(2)} GiB`;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}h ${h}j ${m}m`;
  if (h > 0) return `${h}j ${m}m`;
  return `${m}m`;
}

export function parseJsonSafe<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const NAV_GROUPS: { group: string; items: { id: PageId; label: string }[] }[] = [
  {
    group: 'Komando Utama',
    items: [
      { id: 'Ringkasan', label: 'Overview' },
      { id: 'WhatsApp', label: 'WhatsApp Center' },
      { id: 'Notifikasi', label: 'Notifikasi' }
    ]
  },
  {
    group: 'Otomasi & Jadwal',
    items: [
      { id: 'Automation', label: 'Automation Studio' },
      { id: 'Kalender', label: 'Smart Scheduler' },
      { id: 'Pesan', label: 'Message Center' },
      { id: 'Template', label: 'Template Studio' },
      { id: 'Homestay', label: 'Homestay' }
    ]
  },
  {
    group: 'Sistem & Keamanan',
    items: [
      { id: 'Monitor', label: 'System Monitor' },
      { id: 'Keamanan', label: 'Security Center' },
      { id: 'Integrasi', label: 'Integration Hub' },
      { id: 'Backup', label: 'Backup & Recovery' },
      { id: 'Pembaruan', label: 'Update Center' }
    ]
  }
];
