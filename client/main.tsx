import { version } from '../package.json';
import { nextWeeklyOccurrence, weekdayNames, weeklyHomestayTag, weeklySlot } from '../server/weekly-schedule.mjs';
import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, Bell, Blocks, CalendarDays, ChevronLeft, ChevronRight, Database,
  FileText, Home, LayoutDashboard, LogOut, Mail, Menu, Monitor, Moon,
  PackageCheck, Plus, Search, ShieldCheck, Smartphone, Sun, Workflow, X
} from 'lucide-react';
import './style.css';
import {
  NAV_GROUPS, connectionLabel, inputTime, parseJsonSafe, request, wibClock, wibDateTime
} from './api';
import { ToastStack } from './components/Toast';
import { CommandPalette } from './components/CommandPalette';
import { OverviewPage } from './pages/Overview';
import { SecurityCenterPage } from './pages/SecurityCenter';
import { TaskPhotos, type Photo, type Task } from './task-photos';
import type { Dashboard, HomestayDailyPlan, HomestayModule, PageId, Reminder, Session, ThemeMode, ToastMessage } from './types';

const WhatsAppCenterPage = lazy(() => import('./pages/WhatsAppCenter').then(m => ({ default: m.WhatsAppCenterPage })));
const AutomationStudioPage = lazy(() => import('./pages/AutomationStudio').then(m => ({ default: m.AutomationStudioPage })));
const SmartSchedulerPage = lazy(() => import('./pages/SmartScheduler').then(m => ({ default: m.SmartSchedulerPage })));
const MessageCenterPage = lazy(() => import('./pages/MessageCenter').then(m => ({ default: m.MessageCenterPage })));
const TemplateStudioPage = lazy(() => import('./pages/TemplateStudio').then(m => ({ default: m.TemplateStudioPage })));
const HomestayPage = lazy(() => import('./homestay').then(m => ({ default: m.Homestay })));
const SystemMonitorPage = lazy(() => import('./pages/SystemMonitor').then(m => ({ default: m.SystemMonitorPage })));
const NotificationCenterPage = lazy(() => import('./pages/NotificationCenter').then(m => ({ default: m.NotificationCenterPage })));
const IntegrationHubPage = lazy(() => import('./pages/IntegrationHub').then(m => ({ default: m.IntegrationHubPage })));
const BackupCenterPage = lazy(() => import('./pages/BackupCenter').then(m => ({ default: m.BackupCenterPage })));
const UpdateCenterPage = lazy(() => import('./pages/UpdateCenter').then(m => ({ default: m.UpdateCenterPage })));

const PAGE_ICONS: Record<PageId, React.ComponentType<{ size?: number }>> = {
  Ringkasan: LayoutDashboard,
  WhatsApp: Smartphone,
  Automation: Workflow,
  Kalender: CalendarDays,
  Pesan: Mail,
  Template: FileText,
  Homestay: Home,
  Monitor: Activity,
  Notifikasi: Bell,
  Keamanan: ShieldCheck,
  Integrasi: Blocks,
  Backup: Database,
  Pembaruan: PackageCheck
};

function WibClockBadge() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="wib-clock" aria-label="Waktu Indonesia Barat">{wibClock.format(now)} WIB</span>;
}

function fileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = () => reject(new Error('Gagal membaca lampiran.'));
    reader.readAsDataURL(file);
  });
}

function App() {
  const [session, setSession] = useState<Session>();
  const [data, setData] = useState<Dashboard>();
  const [dashboardError, setDashboardError] = useState('');
  const [page, setPage] = useState<PageId>('Ringkasan');
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('themeMode');
    return saved === 'dark' || saved === 'light' || saved === 'system' ? saved : 'system';
  });
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebarCollapsed') === '1');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [editing, setEditing] = useState<Reminder | null>(null);
  const [weeklyDay, setWeeklyDay] = useState<number | null>(null);
  const [reminderEditorKey, setReminderEditorKey] = useState(0);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [durationDays, setDurationDays] = useState(90);

  const dialog = useRef<HTMLDialogElement>(null);
  const menuDialog = useRef<HTMLDialogElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const toastId = useRef(0);

  function pushToast(tone: ToastMessage['tone'], text: string) {
    const id = ++toastId.current;
    setToasts(prev => [...prev.slice(-1), { id, tone, text }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4200);
  }

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    function apply() {
      const resolved = themeMode === 'system' ? (media.matches ? 'dark' : 'light') : themeMode;
      document.documentElement.dataset.theme = resolved;
    }
    apply();
    localStorage.setItem('themeMode', themeMode);
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [themeMode]);

  useEffect(() => {
    localStorage.setItem('sidebarCollapsed', collapsed ? '1' : '0');
  }, [collapsed]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (session?.signedIn) setPaletteOpen(prev => !prev);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session?.signedIn]);

  async function check() {
    setSession(await request<Session>('session'));
  }

  useEffect(() => {
    void check().catch(e => setError((e as Error).message));
  }, []);

  async function refresh() {
    setData(await request<Dashboard>('dashboard'));
    setDashboardError('');
  }

  useEffect(() => {
    if (!session?.signedIn || session.role !== 'owner') return;
    let closed = false;
    async function poll() {
      try {
        const snapshot = await request<Dashboard>('dashboard');
        if (!closed) {
          setData(snapshot);
          setDashboardError('');
        }
      } catch (e) {
        if (!closed) {
          setDashboardError((e as Error).message);
          void check().catch(() => {});
        }
      }
    }
    void poll();
    if (!autoRefresh) return () => { closed = true; };
    const timer = setInterval(poll, 3500);
    return () => { closed = true; clearInterval(timer); };
  }, [session?.signedIn, session?.role, autoRefresh]);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  async function perform(operation: () => Promise<unknown>, success = '') {
    setBusy(true);
    setError('');
    try {
      await operation();
      if (success) pushToast('success', success);
    } catch (e) {
      const msg = (e as Error).message;
      setError(msg);
      pushToast('error', msg);
    } finally {
      setBusy(false);
    }
  }

  function mutate(path: string, body: object, message: string) {
    return perform(async () => {
      await request(path, body);
      await refresh();
    }, message);
  }

  function navigate(next: PageId) {
    menuDialog.current?.close();
    setError('');
    if (next === page) return;
    setPage(next);
    window.scrollTo(0, 0);
    requestAnimationFrame(() => pageHeading.current?.focus({ preventScroll: true }));
  }

  function openNavigation() {
    if (menuDialog.current && !menuDialog.current.open) {
      menuTrigger.current?.focus({ preventScroll: true });
      menuDialog.current.showModal();
      setMenu(true);
    }
  }

  function logoutOwner() {
    menuDialog.current?.close();
    void perform(async () => {
      await request('logout', {});
      setData(undefined);
      await check();
    });
  }

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 901px)');
    const closeDrawer = () => { if (desktop.matches) menuDialog.current?.close(); };
    desktop.addEventListener('change', closeDrawer);
    return () => desktop.removeEventListener('change', closeDrawer);
  }, []);

  function openReminder(item: Reminder | null, day?: number) {
    setEditing(item);
    setReminderEditorKey(key => key + 1);
    setWeeklyDay(item?.moduleTag === weeklyHomestayTag ? weeklySlot(item.next_at).day : day ?? null);
    dialog.current?.showModal();
  }

  function cycleTheme() {
    setThemeMode(prev => (prev === 'system' ? 'dark' : prev === 'dark' ? 'light' : 'system'));
  }

  const activeGroups = data?.groups.filter(g => g.active) ?? [];
  const unreadNotifs = data?.unreadNotifications ?? 0;
  const alertEl = error && <p ref={errorRef} tabIndex={-1} role="alert" className="alert">{error}</p>;

  if (!session?.signedIn) {
    return (
      <main className="entry">
        <section className="entry-panel">
          <div className="brand">
            <span className="mark">CS</span>
            <div>
              <strong>Charisna Smart Bot</strong>
              <span className="sub" style={{ display: 'block', fontSize: '0.78rem' }}>Command Center · v{version}</span>
            </div>
          </div>
          {session && (
            <p className="status info" style={{ marginTop: 12 }}>
              {session.mode === 'mock' ? 'Mode pengujian · Mock' : 'Lingkungan Produksi'}
            </p>
          )}
          <h1>{!session ? 'Memuat sesi…' : session.setup ? 'Buat akun owner' : 'Masuk ke Command Center'}</h1>
          {alertEl}
          {session ? (
            <form
              onSubmit={event => {
                event.preventDefault();
                const values = Object.fromEntries(new FormData(event.currentTarget));
                const payload = session.setup
                  ? values
                  : { ...values, remember: rememberDevice, durationDays };
                void perform(async () => {
                  await request(session.setup ? 'setup' : 'login', payload);
                  await check();
                });
              }}
            >
              {session.setup ? (
                <label>Nama owner<input name="name" required maxLength={60} autoComplete="username" /></label>
              ) : (
                <label>Nama pengguna<input name="username" autoComplete="username" defaultValue="owner" required /></label>
              )}
              <label>
                Kata sandi
                <input
                  type="password"
                  name="password"
                  required
                  minLength={session.setup ? 12 : undefined}
                  maxLength={128}
                  autoComplete={session.setup ? 'new-password' : 'current-password'}
                />
              </label>
              {session.setup ? (
                <p className="muted" style={{ fontSize: '0.82rem' }}>Gunakan minimal 12 karakter.</p>
              ) : (
                <>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={rememberDevice}
                      onChange={e => setRememberDevice(e.target.checked)}
                    />
                    Ingat perangkat ini (Passwordless reopen)
                  </label>
                  {rememberDevice && (
                    <label>
                      Durasi sesi terpercaya
                      <select value={durationDays} onChange={e => setDurationDays(Number(e.target.value))}>
                        <option value={30}>30 hari</option>
                        <option value={90}>90 hari (Rekomendasi)</option>
                        <option value={365}>365 hari</option>
                      </select>
                    </label>
                  )}
                  <p className="muted" style={{ fontSize: '0.78rem', margin: 0 }}>
                    Token acak disimpan sebagai hash di server dan cookie HttpOnly aman, bukan kata sandi asli.
                  </p>
                </>
              )}
              <button type="submit" className="primary" disabled={busy}>
                {busy ? 'Memproses…' : session.setup ? 'Buat akun' : 'Masuk'}
              </button>
            </form>
          ) : (
            error && <button type="button" onClick={() => void perform(check)}>Coba lagi</button>
          )}
        </section>
        <ToastStack items={toasts} dismiss={id => setToasts(prev => prev.filter(t => t.id !== id))} />
      </main>
    );
  }

  if (session.role !== 'owner') {
    return (
      <StaffWorkspace
        session={session}
        themeMode={themeMode}
        onCycleTheme={cycleTheme}
        logout={async () => {
          await request('logout', {});
          setData(undefined);
          await check();
        }}
      />
    );
  }

  const pageMeta = NAV_GROUPS.flatMap(g => g.items).find(i => i.id === page);
  const mobilePages: [PageId, string][] = [
    ['Ringkasan', 'Overview'], ['Homestay', 'Homestay'], ['Kalender', 'Jadwal'], ['Pesan', 'Pesan']
  ];
  const navigation = (
        <nav aria-label="Navigasi utama">
          {NAV_GROUPS.map(group => (
            <div key={group.group} className="nav-group">
              <div className="nav-group-label">{group.group}</div>
              {group.items.map(item => {
                const Icon = PAGE_ICONS[item.id];
                const waDot = item.id === 'WhatsApp' && data ? (data.whatsapp === 'connected' ? 'good' : 'warn') : null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={page === item.id ? 'page' : undefined}
                    onClick={() => navigate(item.id)}
                    aria-label={item.label}
                    title={item.label}
                  >
                    <Icon size={17} />
                    <span className="nav-label">{item.label}</span>
                    {waDot && <span className={`nav-dot ${waDot}`} />}
                    {item.id === 'Notifikasi' && unreadNotifs > 0 && (
                      <span className="nav-badge danger">{unreadNotifs}</span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
  );

  return (
    <div className={collapsed ? 'app collapsed' : 'app'}>
      <a className="skip-content" href="#workspace-content">Langsung ke konten</a>
      <aside className="sidebar" aria-label="Navigasi samping">
        <div className="sidebar-top">
          <div className="brand">
            <span className="mark">CS</span>
            <div className="brand-text">
              <strong>Charisna Smart Bot</strong>
              <span>Command Center · v{version}</span>
            </div>
          </div>
          <button
            type="button"
            className="collapse-btn"
            aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        {navigation}

        <div className="sidebar-foot">
          <div className="sidebar-foot-meta">
            <div>{session.name || 'Owner'} · {session.persistent ? 'Trusted' : '8j'}</div>
            <div>v{version} · {session.mode === 'mock' ? 'Mock' : 'Produksi'}</div>
          </div>
          <button
            type="button"
            className="ghost-btn sm-btn"
            style={{ color: '#CBD5E1' }}
            aria-label="Pengaturan Keamanan & Akun"
            onClick={() => navigate('Keamanan')}
          >
            <ShieldCheck size={16} />
          </button>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            <span className="compact-brand">Charisna</span>
            <div className="breadcrumb" aria-label="Breadcrumb">
              <span className="crumb-root">Charisna</span>
              <span className="crumb-root">/</span>
              <strong>{pageMeta?.label || page}</strong>
            </div>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="search-trigger"
              onClick={() => setPaletteOpen(true)}
              aria-label="Buka pencarian global (Ctrl+K)"
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Search size={14} /> Cari…
              </span>
              <span className="kbd">Ctrl+K</span>
            </button>
            <button
              type="button"
              className="icon-btn mobile-search-btn"
              onClick={() => setPaletteOpen(true)}
              aria-label="Cari"
            >
              <Search size={17} />
            </button>
            <WibClockBadge />
            {data && (
              <button
                type="button"
                className={`status topbar-wa ${data.whatsapp === 'connected' ? 'good' : 'warn'}`}
                onClick={() => navigate('WhatsApp')}
                title="Status WhatsApp"
                aria-label={`WhatsApp: ${connectionLabel[data.whatsapp] || data.whatsapp}`}
              >
                <Smartphone size={15} className="topbar-wa-icon" aria-hidden="true" />
                <span className="pulse-dot" /> <span className="topbar-wa-label">{connectionLabel[data.whatsapp] || data.whatsapp}</span>
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              aria-label={`Notifikasi (${unreadNotifs} belum dibaca)`}
              onClick={() => navigate('Notifikasi')}
            >
              <Bell size={17} />
              {unreadNotifs > 0 && <span className="bell-count">{unreadNotifs}</span>}
            </button>
            <button
              type="button"
              className="icon-btn topbar-theme"
              aria-label={`Tema: ${themeMode}`}
              title={`Tema: ${themeMode} (klik untuk ganti)`}
              onClick={cycleTheme}
            >
              {themeMode === 'dark' ? <Moon size={16} /> : themeMode === 'light' ? <Sun size={16} /> : <Monitor size={16} />}
            </button>
            <button
              type="button"
              className="sm-btn logout-btn"
              aria-label="Keluar"
              disabled={busy}
              onClick={logoutOwner}
            >
              <LogOut size={15} /> <span className="logout-label">Keluar</span>
            </button>
          </div>
        </header>

        <main id="workspace-content" tabIndex={-1}>
          <div className="page-head">
            <div>
              <p className="eyebrow">
                <span>{session.mode === 'mock' ? 'Pengujian · Mock' : 'Server Produksi'}</span>
                <span>·</span>
                <span>WIB</span>
                {data?.diagnostics.pairingOnly && <span className="status warn">Pairing Only — Pengiriman Diblokir</span>}
                {data?.globalPause && <span className="status danger">Jeda Global Aktif</span>}
              </p>
              <h1 ref={pageHeading} tabIndex={-1}>{pageMeta?.label || page}</h1>
            </div>
            {page === 'Pesan' && (
              <button type="button" className="primary" onClick={() => (activeGroups.length ? openReminder(null) : navigate('WhatsApp'))}>
                <Plus size={16} /> {activeGroups.length ? 'Tambah pengingat' : 'Kelola grup'}
              </button>
            )}
          </div>

          {alertEl}
          {dashboardError && (
            <div className="alert dashboard-connection">
              <span role="status">{dashboardError}</span>
              <button type="button" disabled={busy} onClick={() => void perform(refresh)}>Muat ulang</button>
            </div>
          )}

          {!data ? (
            <div className="grid-2" role="status" aria-label="Memuat dashboard">
              <div className="skeleton" />
              <div className="skeleton" />
              <div className="skeleton" />
              <div className="skeleton" />
            </div>
          ) : (
            <Suspense fallback={<div className="skeleton" role="status" aria-label="Memuat halaman" />}>
              {page === 'Ringkasan' && (
                <OverviewPage
                  data={data}
                  version={version}
                  busy={busy}
                  onNavigate={navigate}
                  onNewReminder={() => openReminder(null)}
                  onBackup={() => void mutate('backup', {}, 'Backup database dibuat.')}
                  onSyncGroups={() => void mutate('sync', {}, 'Daftar grup disinkronkan.')}
                />
              )}
              {page === 'WhatsApp' && (
                <WhatsAppCenterPage data={data} busy={busy} mutate={mutate} onNavigate={navigate} />
              )}
              {page === 'Automation' && (
                <AutomationStudioPage
                  automations={data.automations ?? []}
                  runs={data.automationRuns ?? []}
                  groups={data.groups}
                  templates={data.templates}
                  busy={busy}
                  mutate={mutate}
                />
              )}
              {page === 'Kalender' && (
                <SmartSchedulerPage
                  reminders={data.reminders}
                  groups={data.groups}
                  holidays={data.holidays}
                  busy={busy}
                  onNewReminder={() => (activeGroups.length ? openReminder(null) : navigate('WhatsApp'))}
                  onEditReminder={openReminder}
                  mutate={mutate}
                />
              )}
              {page === 'Pesan' && (
                <MessageCenterPage
                  queue={data.queue}
                  homestayQueue={data.homestayQueue ?? []}
                  reminders={data.reminders}
                  groups={data.groups}
                  busy={busy}
                  mutate={mutate}
                />
              )}
              {page === 'Template' && (
                <TemplateStudioPage templates={data.templates} busy={busy} mutate={mutate} />
              )}
              {page === 'Homestay' && (
                <HomestayPage
                  groups={data.groups}
                  reminders={data.reminders}
                  openReminder={openReminder}
                  modules={data.homestay}
                  tasks={data.tasks}
                  holidays={data.holidays}
                  photos={data.photos}
                  upload={async body => {
                    await request('homestay/photo', body);
                    await refresh();
                  }}
                  saveChecklist={async (group, plan) => {
                    const saved = await request<{ plan: HomestayDailyPlan }>('homestay/daily-plan', { group, ...plan });
                    void refresh().catch(() => {});
                    return saved.plan;
                  }}
                  busy={busy}
                  mutate={mutate}
                />
              )}
              {page === 'Monitor' && (
                <SystemMonitorPage
                  data={data}
                  autoRefresh={autoRefresh}
                  setAutoRefresh={setAutoRefresh}
                  onRefreshNow={() => void refresh()}
                />
              )}
              {page === 'Notifikasi' && (
                <NotificationCenterPage
                  notifications={data.notifications ?? []}
                  quietHours={data.quietHours ?? { enabled: false, startHour: 22, endHour: 6 }}
                  busy={busy}
                  mutate={mutate}
                  onNavigate={navigate}
                />
              )}
              {page === 'Keamanan' && (
                <SecurityCenterPage
                  data={data}
                  busy={busy}
                  mutate={mutate}
                  onLogoutAll={() => void perform(async () => {
                    await request('sessions/revoke', { all: true, keepCurrent: false, scope: 'all_users' });
                    setData(undefined);
                    await check();
                  }, 'Seluruh sesi perangkat dicabut.')}
                  onRevokeCurrent={id => void perform(async () => {
                    await request('sessions/revoke', { id });
                    setData(undefined);
                    await check();
                  }, 'Sesi perangkat saat ini dicabut.')}
                />
              )}
              {page === 'Integrasi' && <IntegrationHubPage data={data} onNavigate={navigate} />}
              {page === 'Backup' && (
                <BackupCenterPage data={data} busy={busy} mutate={mutate} refreshed={refresh} />
              )}
              {page === 'Pembaruan' && <UpdateCenterPage version={version} data={data} />}
            </Suspense>
          )}
        </main>
      </div>

      <nav className="mobile-bottom-nav" aria-label="Menu cepat mobile">
        {mobilePages.map(([id, label]) => {
          const Icon = PAGE_ICONS[id];
          return (
            <button key={id} type="button" aria-current={page === id ? 'page' : undefined} onClick={() => navigate(id)}>
              <Icon size={18} />
              <span>{label}</span>
            </button>
          );
        })}
        <button ref={menuTrigger} type="button" onClick={openNavigation} aria-controls="navigation-mobile" aria-expanded={menu}
          aria-current={!mobilePages.some(([id]) => page === id) ? 'page' : undefined}>
          <Menu size={18} />
          <span>Menu</span>
        </button>
      </nav>

      <dialog id="navigation-mobile" ref={menuDialog} className="navigation-drawer" aria-labelledby="menu-title"
        onClose={() => setMenu(false)}
        onClick={event => { if (event.target === event.currentTarget) menuDialog.current?.close(); }}>
        <div className="drawer-content">
          <div className="drawer-heading">
            <div className="brand">
              <span className="mark" aria-hidden="true">CS</span>
              <div className="brand-text">
                <h2 id="menu-title">Charisna Smart Bot</h2>
                <span>v{version} · {session.mode === 'mock' ? 'Mock' : 'Produksi'}</span>
              </div>
            </div>
            <button type="button" className="collapse-btn" aria-label="Tutup menu navigasi" onClick={() => menuDialog.current?.close()}>
              <X size={18} />
            </button>
          </div>
          {navigation}
          <div className="drawer-account">
            <button type="button" onClick={cycleTheme} aria-label={`Tema: ${themeMode}`}>
              {themeMode === 'dark' ? <Moon size={16} /> : themeMode === 'light' ? <Sun size={16} /> : <Monitor size={16} />}
              Tema
            </button>
            <button type="button" onClick={logoutOwner} disabled={busy}><LogOut size={16} /> Keluar</button>
          </div>
        </div>
      </dialog>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onNavigate={navigate} />

      <dialog ref={dialog} aria-labelledby="reminder-title">
        <h2 id="reminder-title">{weeklyDay !== null
          ? (editing ? 'Edit jadwal mingguan' : 'Tambah jadwal mingguan')
          : (editing ? 'Edit pengingat' : 'Tambah pengingat')}</h2>
        {weeklyDay !== null ? (
          <WeeklyReminderForm
            key={reminderEditorKey}
            editing={editing}
            initialDay={weeklyDay}
            groups={activeGroups}
            modules={data?.homestay ?? []}
            close={() => dialog.current?.close()}
            done={async () => {
              dialog.current?.close();
              pushToast('success', 'Jadwal mingguan disimpan nonaktif.');
              await refresh();
              navigate('Homestay');
            }}
          />
        ) : (
          <ReminderForm
            key={reminderEditorKey}
            editing={editing}
            groups={activeGroups}
            templates={data?.templates ?? []}
            close={() => dialog.current?.close()}
            done={async () => {
              dialog.current?.close();
              pushToast('success', 'Pengingat disimpan nonaktif.');
              await refresh();
              navigate('Kalender');
            }}
          />
        )}
      </dialog>

      <ToastStack items={toasts} dismiss={id => setToasts(prev => prev.filter(t => t.id !== id))} />
    </div>
  );
}

function StaffWorkspace({
  session,
  themeMode,
  onCycleTheme,
  logout
}: {
  session: Session;
  themeMode: ThemeMode;
  onCycleTheme: () => void;
  logout: () => Promise<void>;
}) {
  const [workspace, setWorkspace] = useState<{
    tasks: (Task & { canUpload: boolean })[];
    photos: Photo[];
    reminders: (Reminder & { canEdit: boolean })[];
  }>();
  const [error, setError] = useState('');

  async function reload() {
    setWorkspace(await request('workspace'));
  }

  useEffect(() => {
    void reload().catch(e => setError((e as Error).message));
  }, []);

  return (
    <div className="workspace">
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <span className="mark">CS</span>
            <strong>Ruang Kerja Homestay</strong>
          </div>
        </div>
        <div className="topbar-right">
          <span className="status info">{session.name} · {session.role}</span>
          <button type="button" className="icon-btn" onClick={onCycleTheme} aria-label={`Tema: ${themeMode}`}>
            {themeMode === 'dark' ? <Moon size={16} /> : themeMode === 'light' ? <Sun size={16} /> : <Monitor size={16} />}
          </button>
          <button type="button" className="sm-btn" onClick={() => void reload().catch(e => setError((e as Error).message))}>
            Muat ulang
          </button>
          <button type="button" className="sm-btn" onClick={() => void logout().catch(e => setError((e as Error).message))}>
            Keluar
          </button>
        </div>
      </header>
      <main>
        <h1>Ruang Kerja Staf</h1>
        {error && <p role="alert" className="alert">{error}</p>}
        {!!workspace?.reminders.length && (
          <section className="panel" style={{ marginBottom: 16 }}>
            <h2>Pengingat Grup</h2>
            <ul className="rows">
              {workspace.reminders.map(item => (
                <li key={item.id}>
                  <div>
                    <strong>{item.title}</strong>
                    <span className="sub">{item.group_name} · {wibDateTime.format(item.next_at)} WIB</span>
                  </div>
                  {item.canEdit && (
                    <button
                      type="button"
                      className="sm-btn"
                      onClick={() => void (async () => {
                        await request('workspace/reminder/status', { id: item.id, active: !item.active });
                        await reload();
                      })().catch(e => setError((e as Error).message))}
                    >
                      {item.active ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {workspace && !workspace.tasks.length && <p className="empty">Belum ada tugas tercatat.</p>}
        <div className="grid-2">
          {workspace?.tasks.map(task => (
            <section className="panel" key={task.group_id + task.day}>
              <h2>{task.title}</h2>
              <p className="sub">{task.name} · {task.day} · {task.status}</p>
              <ol>{(JSON.parse(task.checklist) as string[]).map(item => <li key={item}>{item}</li>)}</ol>
              <TaskPhotos
                task={task}
                photos={workspace.photos.filter(photo => photo.group_id === task.group_id && photo.day === task.day)}
                canUpload={task.canUpload}
                upload={async body => {
                  await request('homestay/photo', body);
                  await reload();
                }}
              />
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}

function WeeklyReminderForm({ editing, initialDay, groups, modules, close, done }: {
  editing: Reminder | null;
  initialDay: number;
  groups: { id: string; name: string }[];
  modules: HomestayModule[];
  close: () => void;
  done: () => Promise<void>;
}) {
  const [day, setDay] = useState(initialDay);
  const [time, setTime] = useState(editing ? weeklySlot(editing.next_at).time : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const next = nextWeeklyOccurrence(day, time, Date.now());
  const [group, setGroup] = useState(() => editing
    ? (groups.find(item => item.id === editing.group_id)?.id ?? '')
    : (groups.length === 1 ? groups[0].id : ''));
  const [mentions, setMentions] = useState(editing?.mentions ?? []);
  const members = (modules.find(item => item.group_id === group)?.members ?? [])
    .filter(member => /^\d+@(?:s\.whatsapp\.net|lid)$/.test(member.sender));
  const selected = mentions.filter(sender => members.some(member => member.sender === sender));

  return (
    <form aria-labelledby="reminder-title" method="post" action="/api/reminder" onSubmit={async event => {
      event.preventDefault();
      const message = new FormData(event.currentTarget).get('message');
      setBusy(true);
      setError('');
      try {
        await request('reminder', { group, message, moduleTag: weeklyHomestayTag, weeklyDay: day,
          weeklyTime: time, id: editing?.id, mentions: selected });
        await done();
      } catch (failure) {
        setError((failure as Error).message);
      } finally {
        setBusy(false);
      }
    }}>
      {error && <p role="alert" className="alert">{error}</p>}
      <label>Grup tujuan
        <select name="group" value={group} onChange={event => { setGroup(event.target.value); setMentions([]); }} required>
          <option value="">Pilih grup aktif</option>
          {groups.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <div className="form-grid">
        <label>Hari
          <select name="weekday" value={day} onChange={event => setDay(Number(event.target.value))}>
            {[1, 2, 3, 4, 5, 6, 0].map(value => <option key={value} value={value}>{weekdayNames[value]}</option>)}
          </select>
        </label>
        <label>Jam kirim (WIB)
          <input name="weeklyTime" type="time" required value={time} onChange={event => setTime(event.target.value)} />
        </label>
      </div>
      <label>Isi pesan
        <textarea name="message" defaultValue={editing?.message} required maxLength={4000} rows={4} />
      </label>
      {group && (
        <fieldset className="weekly-mentions">
          <legend>Tag peserta WhatsApp (opsional)</legend>
          {members.length ? (
            <>
              <p className="sub">Pilih hingga 20 peserta terdaftar. Tag ditambahkan di akhir pesan.</p>
              {members.map(member => {
                const checked = selected.includes(member.sender);
                return (
                  <label key={member.sender} className="check">
                    <input type="checkbox" name="mention" value={member.sender} checked={checked}
                      disabled={!checked && selected.length >= 20}
                      onChange={event => setMentions(event.target.checked
                        ? [...selected, member.sender] : selected.filter(sender => sender !== member.sender))} />
                    {member.sender.endsWith('@lid') ? member.sender : '+' + member.sender.split('@')[0]}
                    {member.owner ? ' · Penanggung jawab' : ''}
                  </label>
                );
              })}
            </>
          ) : <p className="sub">Daftarkan peserta pada pengaturan grup Homestay agar bisa dipilih.</p>}
        </fieldset>
      )}
      {next !== null && <p className="notice">Jika diaktifkan sekarang, kirim {wibDateTime.format(next)} WIB.</p>}
      <div className="row-actions">
        <button type="button" onClick={close}>Batal</button>
        <button type="submit" className="primary" disabled={busy}>Simpan nonaktif</button>
      </div>
    </form>
  );
}

function ReminderForm({
  editing,
  groups,
  templates,
  close,
  done
}: {
  editing: Reminder | null;
  groups: { id: string; name: string }[];
  templates: { id: number; title: string; message: string }[];
  close: () => void;
  done: () => Promise<void>;
}) {
  const [message, setMessage] = useState(editing?.message ?? '');
  const [dynamic, setDynamic] = useState(!!editing?.dynamic);
  const [skipText, setSkipText] = useState(() => parseJsonSafe<string[]>(editing?.skipDates, []).join(', '));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <form
      onSubmit={async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const values = Object.fromEntries(new FormData(form));
        setBusy(true);
        setError('');
        try {
          const { file, removeAttachment, ...fields } = values;
          const attachment = file instanceof File && file.size
            ? { mime: file.type, name: file.name, encoded: await fileBase64(file) }
            : undefined;
          const skipDates = skipText.split(/[\s,]+/).map(s => s.trim()).filter(Boolean);
          await request('reminder', {
            ...fields,
            dynamic,
            skipDates,
            attachment,
            removeAttachment: removeAttachment === 'on',
            id: editing?.id,
            next: Date.parse(String(values.when) + '+07:00')
          });
          form.reset();
          setMessage('');
          await done();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {error && <p role="alert" className="alert">{error}</p>}
      <label>Judul<input name="title" defaultValue={editing?.title} required maxLength={120} /></label>
      <div className="form-grid">
        <label>
          Grup tujuan
          <select name="group" defaultValue={editing?.group_id ?? ''} required>
            <option value="">Pilih grup aktif</option>
            {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
        <label>
          Modul
          <select name="moduleTag" defaultValue={editing?.moduleTag || 'umum'}>
            <option value="umum">Umum</option>
            <option value="homestay">Homestay</option>
            <option value="automation">Automation</option>
          </select>
        </label>
      </div>
      <div className="form-grid">
        <label>Waktu (WIB)<input type="datetime-local" name="when" defaultValue={editing ? inputTime(editing.next_at) : undefined} required /></label>
        <label>
          Pengulangan
          <select name="days" defaultValue={editing?.repeat_days ?? 0}>
            <option value="0">Sekali</option>
            <option value="1">Harian</option>
            <option value="7">Mingguan</option>
            <option value="30">Bulanan (30 hari)</option>
          </select>
        </label>
      </div>
      <label>
        Skip dates (opsional, format YYYY-MM-DD pisah koma)
        <input value={skipText} onChange={e => setSkipText(e.target.value)} placeholder="2026-12-25, 2027-01-01" />
      </label>
      {!!templates.length && (
        <label>
          Salin dari template
          <select
            defaultValue=""
            onChange={event => {
              const item = templates.find(template => template.id === Number(event.target.value));
              if (item) {
                setMessage(item.message);
                setDynamic(true);
              }
            }}
          >
            <option value="">Pilih template</option>
            {templates.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={dynamic} onChange={event => setDynamic(event.target.checked)} />
        Isi variabel template saat dikirim
      </label>
      <label>
        Pesan
        <textarea name="message" value={message} onChange={e => setMessage(e.target.value)} required maxLength={4000} rows={4} />
      </label>
      <label>
        Lampiran opsional JPEG, PNG atau PDF
        <input name="file" type="file" accept="image/jpeg,image/png,application/pdf" />
      </label>
      {editing?.attachmentName && (
        <label className="check"><input name="removeAttachment" type="checkbox" />Hapus lampiran {editing.attachmentName}</label>
      )}
      {message && (
        <details>
          <summary>Pratinjau pesan</summary>
          <p className="preview">{message}</p>
        </details>
      )}
      <div className="row-actions">
        <button type="button" onClick={close}>Batal</button>
        <button type="submit" className="primary" disabled={busy}>Simpan nonaktif</button>
      </div>
    </form>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
