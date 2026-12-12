# Arsitektur

Electron membuka dashboard dan mengelola proses latar belakang Windows. Worker menjalankan HTTP lokal, SQLite, scheduler, dan provider WhatsApp. Profil mock terpisah dari produksi. [Arsitektur dan database](docs/arsitektur-dan-database.md)

Akses privat menambahkan host Tailscale userspace dan bridge HTTP loopback di depan worker. Pemeriksaan login, role, dan grup tetap berada di worker. [Arsitektur akses privat](docs/remote-access.md)

## Pembaruan v1.1.0 — Command Center Edition (`feature/command-center-v1.1`)

- **UI Modular 13 Tampilan:** Sidebar collapsible, topbar sticky dengan Global Search (`Ctrl+K`), switcher tema gelap/terang/sistem, dan halaman fitur yang di-load malas (*code splitting* Vite; `SecurityCenter` dimuat penuh untuk menjaga kelengkapan izin awal pada bundle utama) tanpa menambah worker tambahan.
- **Skema SQLite 5 (aditif):** Menambah tabel `trusted_sessions`, `automations`, `automation_runs`, `notifications`, `app_settings`, `metrics_history`, `template_meta`, dan `reminder_meta` dengan migrasi aman dari skema 4.
- **Sesi Perangkat Terpercaya (*Passwordless Reopen*):** `server/auth.mjs` menyimpan hanya hash `SHA-256` dari token sesi di tabel `trusted_sessions` (`30/90/365` hari, default 90 hari) dengan rotasi token geser 24 jam, pencabutan per perangkat / global / saat ganti kata sandi, dan cookie `HttpOnly; SameSite=Strict` (`Secure` di belakang proxy HTTPS).
- **Engine Otomasi, Notifikasi, & Diagnostik:** `server/automations.mjs` menjalankan aturan `WHEN -> IF -> THEN` dengan validasi, *dry run*, *cooldown*, batas harian, *idempotency*, serta pencegahan loop di atas scheduler/provider yang sama; `server/notifications.mjs` mengelola pusat notifikasi dan *quiet hours* WIB; `server/analytics.mjs` menyediakan analitik SQLite aktual, pencarian lintas modul sesuai role, dan ekspor diagnostik/log tersanitasi (JID dan kredensial disamarkan).
- **Pembatasan Bridge Tailscale:** `scripts/tailscale-bridge.mjs` mengizinkan rute operasional v1.1.0 sambil mempertahankan `/api/connect`, `/api/setup`, `/api/backup/restore`, `/api/system/maintenance`, `/api/health`, `/api/whatsapp/reconnect`, dan `/api/account/password` khusus akses loopback lokal.
