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
