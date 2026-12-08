# Arsitektur dan database

Dashboard React dibangun ke dist. Electron membuka dashboard melalui HTTP loopback. Worker Node mengelola API, autentikasi, SQLite, scheduler dan provider. Worker desktop dijalankan sebagai proses terpisah, sehingga menutup jendela Electron tidak mengubah status proses worker. Server melayani satu alamat, 127.0.0.1, pada port 4317 secara default.

## Tabel SQLite

| Tabel | Isi |
| --- | --- |
| users | Akun owner tunggal dan hash kata sandi. |
| groups | JID, nama dan izin aktif untuk setiap grup. |
| reminders | Pesan, grup tujuan, waktu berikutnya, pengulangan dan status aktivasi. |
| queue | Kejadian pengiriman. Pasangan ID pengingat dan waktu terjadwal bersifat unik. |
| audit | Waktu dan tindakan administratif utama. |

Integritas referensi diaktifkan pada setiap koneksi. Penjadwal memakai transaksi untuk membuat kejadian dan memajukan jadwal. Worker mengambil alih kejadian dengan perubahan status atomik. Jika proses terhenti selama pengiriman, kejadian ditandai perlu diperiksa ketika worker kembali berjalan.

## Pemecahan masalah

| Gejala | Pemeriksaan |
| --- | --- |
| Dashboard gagal terbuka | Periksa worker.log pada folder data Windows, pastikan satu proses memiliki port 4317, dan jalankan build jika memakai source. |
| QR tidak muncul | Periksa koneksi internet laptop dan status pada halaman WhatsApp. Ulangi koneksi jika status menampilkan gangguan. |
| Grup belum muncul | Pastikan akun bot tergabung di grup, lalu sinkronkan ulang. |
| Pengingat tidak terkirim | Periksa status grup, waktu WIB, status WhatsApp dan riwayat pengiriman. Untuk status Perlu diperiksa, cek percakapan di WhatsApp sebelum membuat jadwal pengganti. |
| Worker gagal setelah update | Hentikan instance lama, cadangkan folder data, lalu periksa log dari versi yang baru. |
