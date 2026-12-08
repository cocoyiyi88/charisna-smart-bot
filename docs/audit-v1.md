# Audit lanjutan v1.0.0

| Area | Kondisi saat audit | Pekerjaan |
| --- | --- | --- |
| Windows | Worker terpisah, tray dasar, task logon opsional | Heartbeat, watchdog, rotasi, kontrol |
| WhatsApp | Koneksi QR dan reconnect, provider tanpa router | Mock terintegrasi, perintah dan izin grup |
| Scheduler | Sekali/harian/mingguan, deduplikasi | Agenda Homestay, pengecualian, pause, recovery |
| Homestay | Desain saja | Jadwal asli, checklist, dokumentasi, laporan |
| Akses | Loopback, satu owner | LAN/Tailscale, autentikasi dan peran |
| Data | Backup manual, audit ringkas | Backup periodik, restore, export |
| UI | Halaman inti | Modul, template, kalender, laporan, pengaturan |
| QA | Build dan 4 uji | Tipe, lint, integrasi, E2E, Windows dan stabilitas |

Lanjutkan melalui store yang ada dengan migrasi aditif dan uji mock. Pertahankan folder data aplikasi dan installer dengan app ID yang sama.
