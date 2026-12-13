# Changelog

## 1.0.0 – fondasi lokal
- Setup akun owner, dashboard Indonesia dan tema terang/gelap.
- Provider WhatsApp modular, sinkronisasi dan aktivasi grup.
- Pengingat sekali, harian dan mingguan dengan SQLite dan antrean persisten.
- Riwayat aktivitas, backup manual, dan konfigurasi build Electron untuk Windows.

## Lanjutan 1.0.0
- Worker watchdog, heartbeat dan rotasi pada restart.
- Homestay, izin per grup, pengingat follow-up, rekap dan pengecualian.
- Mode mock terpisah dari data produksi, HTTPS privat opsional, backup harian dan export tugas.

## Pratinjau operasional
- Template pengingat dengan variabel WIB yang diproses bila diaktifkan.
- Kalender pengingat aktif dengan filter grup dan rentang 1, 7 atau 30 hari.
- Pengukuran CPU dan RAM proses worker.
- Skema SQLite 2 aditif dengan snapshot sebelum migrasi.

## Beta.2 dalam pengembangan
- Restore dashboard khusus Owner, snapshot pengaman, dan penjedaan pengiriman hasil pemulihan.
- Dokumentasi foto Homestay dan akun Operator/Viewer yang dibatasi per grup.
- Kontrol startup saat login Windows dari tray pada installer produksi.
- Skema SQLite 3 aditif. Lokasi database dan sesi produksi dipertahankan.

## Kandidat RC.1

- Bridge loopback untuk Tailscale Serve, dengan pemeriksaan identitas dan origin serta cookie sesi Secure. Dashboard menampilkan status akses privat dan menyediakan pilihan salin URL.

- Administrator mendapat izin baca/tulis per grup aktif dan modul Homestay atau Pengingat. Owner tetap mengelola akun dan pengaturan sistem.
- Foto WhatsApp dari anggota terdaftar memakai caption !foto, hanya untuk tugas hari WIB yang sudah ada, dan hanya JPEG/PNG maksimum 2 MiB. Duplikat pesan tidak membuat foto baru. Retensi foto bersifat opsional.
- Lampiran JPEG, PNG, dan PDF pada pengingat, kalender bulanan sesuai batas WIB, penggunaan disk, dan pilihan jeda modul Homestay.
- Pembaruan manual membuka GitHub Releases private pada browser resmi. Pemeliharaan lokal membuat backup dan menghentikan worker beserta watchdog melalui permintaan Owner.

## Finalisasi RC.1
- Perbaiki autentikasi pencatat soak setelah sesi dashboard kedaluwarsa.
- Tambah bukti penolakan worker duplikat dan penghentian terencana pada uji watchdog.
- Jalankan ulang soak mock. Tag RC masih ditahan.

## 1.1.0 — Command Center Edition (branch `feature/command-center-v1.1`)
- **Modern Automation Command Center UI:** Desain baru 13 tampilan terorganisir (`Overview`, `WhatsApp Center`, `Automation Studio`, `Smart Scheduler`, `Message Center`, `Template Studio`, `Homestay`, `System Monitor`, `Security Center`, `Notification Center`, `Integration Hub`, `Backup & Recovery`, `Update Center`) dengan ikon Lucide, grafik SVG interaktif, switcher tema gelap/terang/sistem, sidebar collapsible, navigasi mobile tanpa *horizontal overflow* (`360px`–`1920px`), dan Global Search `Ctrl+K`.
- **Passwordless Reopen (Trusted Device Session):** Login pertama tetap menggunakan kredensial Owner dengan opsi `Ingat perangkat ini` (30/90/365 hari, default 90 hari), penyimpanan hash token `SHA-256` di SQLite (`trusted_sessions`), rotasi geser 24 jam dengan toleransi CAS 60 detik untuk multi-tab (`prev_token_hash`), pencabutan instan termasuk sesi aktif saat ini, dan persistence penuh lintas restart serta reboot Windows (`server/auth.mjs`).
- **Automation Studio (`WHEN -> IF -> THEN`):** Rule builder interaktif dengan trigger `whatsapp_command`, validasi target grup aktif/pesan sebelum aktif, penonaktifan jujur opsi belum siap (`integration_event` & `send_attachment`), preview, *dry run* (0 pengiriman), duplikasi aturan, cooldown, rate limit harian, *idempotency*, pencegahan loop, dan pelacakan siklus hidup 4 tahap (`evaluated -> queued -> provider_called -> delivered`) lewat `automation_run_links` (`server/automations.mjs`).
- **System Monitor, Notification Center, & Integration Hub:** Metrik aktual worker/SQLite/WAL/disk/Tailscale dengan riwayat grafik serta ekspor diagnostik & ekor log 64 KiB tersanitasi (`server/analytics.mjs`), pusat notifikasi dengan *quiet hours* WIB lintas tengah malam (`server/notifications.mjs`), pengecekan `global_pause` real-time pra-kirim lintas scheduler/Homestay/WhatsApp, serta Integration Hub berstatus jujur untuk modul mendatang.
- **Skema SQLite 5 & Keamanan:** Migrasi aditif Skema 4 -> 5 terverifikasi dua arah (lengkap dengan checkpoint WAL & arsip `preserved-schema-5.sqlite` sebelum rollback), pembatasan endpoint sensitif khusus loopback lokal di worker dan `scripts/tailscale-bridge.mjs` (`Secure; HttpOnly; SameSite=Strict`), serta 0 kerentanan pada `npm audit --omit=dev`.
- **Verifikasi & Artefak Final (`533504e`):** `lint`, `typecheck`, `vite build` (`470 ms`), `npm test` (`42/42 PASS`), Edge CDP E2E (*passwordless reopen* & responsivitas `360px`–`1920px`), `CHARISNA_PACKAGED` (`1/1 PASS`), upgrade/rollback NSIS Skema 4⇄5 (`PASS`), Soak Final 24 Jam (`86.400,14s`, `144/144` sent, `0` missed/duplikat, `PASS`), Phase 9A Live WhatsApp grup `Khusus` terkonfirmasi penerima (`PASS`), dan Phase 9B Windows Reboot + `--startup-minimized` + *Passwordless Reopen* (`PASS`). Paket Windows x64 final (`Setup` SHA-256 `fd0be88a...`, `Portable` `feb2921a...`, *unsigned*) tersedia di `release/v1.1.0-final-candidate`.
