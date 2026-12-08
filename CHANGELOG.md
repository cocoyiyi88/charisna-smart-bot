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
