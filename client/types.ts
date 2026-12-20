import type { Account } from './accounts';
import type { DashboardNetwork } from './remote-access';
import type { Photo, Task } from './task-photos';

export type Group = { id: string; name: string; active: number };

export type Reminder = {
  id: number;
  title: string;
  group_id: string;
  group_name: string;
  message: string;
  attachmentName?: string | null;
  next_at: number;
  repeat_days: number;
  dynamic: number;
  active: number;
  skipDates?: string;
  moduleTag?: string;
  mentions?: string[];
};

export type TemplateItem = {
  id: number;
  title: string;
  message: string;
  category?: string;
  favorite?: number;
};

export type QueueItem = {
  id: number;
  reminder_id: number;
  archived?: number | null;
  due_at: number;
  status: string;
  title: string;
  message: string;
  group_id: string;
  group_name: string;
};

export type HomestayQueueItem = {
  id: number;
  group_id: string;
  group_name: string;
  day: string;
  kind: string;
  message: string;
  status: string;
};

export type HomestayDefaultReminder = {
  kind: string;
  title: string;
  days: string;
  minute: number;
  message: string;
  defaultMessage: string;
};

export type HomestayDailyPlan = { weekday: number; title: string; items: string[]; revision: number };

export type HomestayModule = {
  group_id: string;
  name: string;
  paused: number;
  start_minute?: number;
  follow_minute?: number;
  check_minute?: number;
  report_minute?: number;
  defaultReminders?: HomestayDefaultReminder[];
  dailyPlans: HomestayDailyPlan[];
  members?: { sender: string; owner: number }[];
};

export type AutomationItem = {
  id: number;
  name: string;
  enabled: number;
  trigger_type: string;
  trigger_config: string;
  conditions: string;
  action_type: string;
  action_config: string;
  cooldown_minutes: number;
  rate_limit_per_day: number;
  last_run_at: number | null;
  created_at: number;
  updated_at: number;
};

export type AutomationRun = {
  id: number;
  automation_id: number;
  automation_name: string;
  ran_at: number;
  mode: string;
  status: string;
  detail: string;
};

export type NotificationItem = {
  id: number;
  created_at: number;
  category: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  body: string;
  page: string;
  read_at: number | null;
};

export type TrustedSessionItem = {
  id: string;
  account: string;
  deviceLabel: string;
  persistent: boolean;
  durationDays: number;
  createdAt: number;
  lastSeen: number;
  expiresAt: number;
  current?: boolean;
};

export type MetricPoint = {
  sampled_at: number;
  cpu: number | null;
  worker_rss: number | null;
  ram_used: number | null;
  disk_free: number | null;
  whatsapp_status: string;
};

export type AnalyticsBucket = {
  label: string;
  short?: string;
  sent: number;
  issue: number;
  total: number;
};

export type AnalyticsData = {
  hourly24: AnalyticsBucket[];
  daily7: AnalyticsBucket[];
  daily30: AnalyticsBucket[];
  automation7: { label: string; short: string; executed: number; dryRun: number }[];
  queueTotals: {
    waiting: number;
    sending: number;
    sent: number;
    uncertain: number;
    missed: number;
    cancelled: number;
    failed: number;
  };
  todaySchedules: number;
  checklist: { total: number; done: number; rate: number };
  automations: { total: number; active: number; runs24h: number; dryRuns24h: number };
};

export type Dashboard = {
  templates: TemplateItem[];
  backupCatalog: { created: number; filename: string }[];
  accounts: Account[];
  photos: Photo[];
  diagnostics: {
    mode: string;
    provider: string;
    data: string;
    database: string;
    schema: number;
    pairingOnly?: boolean;
    sendAllowed?: boolean;
    providerSendCalls?: number;
  };
  mock: boolean;
  homestay: HomestayModule[];
  tasks: Task[];
  holidays: { group_id: string; day: string }[];
  network?: DashboardNetwork | null;
  networkError?: string;
  whatsapp: string;
  lastConnected: number | null;
  whatsappMeta?: {
    maskedNumber: string | null;
    reconnectCount: number;
    connectionEvents: { time: number; status: string; detail: string }[];
  };
  globalPause?: boolean;
  quietHours?: { enabled: boolean; startHour: number; endHour: number };
  qr: string | null;
  groups: Group[];
  reminders: Reminder[];
  queue: QueueItem[];
  homestayQueue?: HomestayQueueItem[];
  automations?: AutomationItem[];
  automationRuns?: AutomationRun[];
  notifications?: NotificationItem[];
  unreadNotifications?: number;
  sessions?: TrustedSessionItem[];
  metricsHistory?: MetricPoint[];
  analytics?: AnalyticsData;
  dbSizes?: { dbBytes: number; walBytes: number; logBytes: number };
  audit: { id: number; time: number; action: string; target: string }[];
  stats: {
    uptime: number;
    hostUptime?: number;
    ram: number;
    totalRam: number;
    cores?: number;
    lastBackup?: number;
    heartbeat: number;
    cpu: number | null;
    storage: { free: number; total: number } | null;
    workerRss: number;
  };
};

export type Session = {
  mode: string;
  setup: boolean;
  signedIn: boolean;
  name: string | null;
  role?: 'owner' | 'operator' | 'viewer' | 'administrator';
  sessionId?: string | null;
  persistent?: boolean;
  durationDays?: number | null;
  expiresAt?: number | null;
};

export type SearchHit = {
  kind: string;
  title: string;
  subtitle: string;
  page: PageId;
  id: string;
};

export type PageId =
  | 'Ringkasan'
  | 'WhatsApp'
  | 'Automation'
  | 'Kalender'
  | 'Pesan'
  | 'Template'
  | 'Homestay'
  | 'Monitor'
  | 'Notifikasi'
  | 'Keamanan'
  | 'Integrasi'
  | 'Backup'
  | 'Pembaruan';

export type ToastMessage = {
  id: number;
  tone: 'success' | 'error' | 'info' | 'warning';
  text: string;
};

export type ThemeMode = 'system' | 'dark' | 'light';
