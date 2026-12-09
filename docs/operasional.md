# Operasional Charisna Smart Bot

## Mode uji saat ini

Worker memakai provider mock secara default. Sesi simulasi tidak mengakses WhatsApp. Sinkronisasi mock menyediakan dua grup lokal untuk menguji aktivasi, pengingat dan Homestay. Folder default mock adalah %LOCALAPPDATA%\CharisnaSmartBot-Mock. Data produksi lama berada di %LOCALAPPDATA%\CharisnaSmartBot dan tidak dipindahkan.

Provider nyata tetap tersedia melalui konfigurasi CHARISNA_REAL_WHATSAPP=1 setelah owner memberi izin. Pastikan worker mock dihentikan terlebih dahulu, karena dashboard lokal memakai port yang sama. Pemindaian QR dan pengiriman sungguhan belum diuji. Jangan gunakan salinan setelan uji sebagai data operasional.

## Worker Windows

Dashboard Electron memulai watchdog terpisah. Watchdog memeriksa PID dan heartbeat pada loopback, memulai ulang proses yang berhenti dan menyimpan tiga arsip log saat rotasi pada restart. Port loopback mencegah dua worker memakai port default yang sama. Jadwal dan antrean tetap disimpan di SQLite. Hasil yang tidak pasti setelah crash masuk status Perlu diperiksa.

Untuk source yang sudah dibangun, jalankan desktop/Register-WorkerStartup.ps1 dengan -WhatIf untuk pratinjau. Jalankan tanpa -WhatIf hanya saat owner ingin mendaftarkan task. Task berjalan saat akun Windows owner masuk, tanpa elevasi, dengan percobaan pemulihan Task Scheduler. Untuk menonaktifkan startup, gunakan Disable pada task Charisna Smart Bot Worker. Task belum terdaftar dan reboot belum diuji. Startup sebelum pengguna masuk masih memerlukan mekanisme layanan Windows terpisah.

## Homestay

Sinkronkan grup, aktifkan grup tujuan dan buka Homestay. Isi JID owner dan operator yang diizinkan untuk grup tersebut. Simpan dan aktifkan. Senin dan Kamis untuk Kos Depan. Selasa dan Jumat untuk Kos Belakang. Jadwal standar 07.00, 11.00, 14.00 WIB dan rekap Jumat 17.00. Gunakan pengecualian untuk hari libur. Konfirmasi !selesai menghentikan pengingat lanjutan dan menyimpan identitas serta waktu di riwayat internal.

Gunakan !menu untuk melihat perintah. Owner per grup dapat memakai !botstatus, !pause, !resume dan !rekap. Operator memakai perintah operasional dan !laporan bulanan untuk rekap bulanan. Kiriman sendiri dan ID perintah yang sudah diproses diabaikan. JID anggota harus sesuai dengan identitas yang disampaikan provider, termasuk LID bila digunakan.

## LAN dan Tailscale

Untuk Tailscale Serve dengan hostname HTTPS tersendiri, ikuti [panduan akses privat](remote-access.md).

Loopback tetap aktif pada 127.0.0.1:4317. Pemilik dapat menambahkan listener HTTPS pada alamat privat yang terpasang di laptop:

| Variabel | Isi |
| --- | --- |
| CHARISNA_NETWORK_IP | IPv4 LAN privat atau IPv4 Tailscale laptop |
| CHARISNA_NETWORK_NAME | Nama yang dicantumkan pada sertifikat, atau IP bila sertifikat memakai IP |
| CHARISNA_NETWORK_PORT | Port HTTPS, default 44317 |
| CHARISNA_TLS_CERT | Path absolut sertifikat dan rantai TLS |
| CHARISNA_TLS_KEY | Path absolut kunci privat TLS |

Atur variabel untuk proses worker lalu mulai kembali. Gunakan sertifikat yang dipercaya setiap perangkat. Cadangkan kunci dengan izin file terbatas. Owner dibuat dari laptop server. Setelah login, halaman Sistem menampilkan alamat dan QR. Sesi jaringan memakai cookie Secure. Atur firewall hanya untuk profil atau perangkat yang diizinkan jika Windows memblokir akses. Untuk akses luar rumah, gunakan Tailscale pada laptop dan perangkat klien dengan alamat tailnet dan sertifikat yang sesuai. Aplikasi tidak mengubah firewall, router atau konfigurasi Tailscale. Akses ini belum diuji dari perangkat fisik.

## Backup dan pembaruan

Snapshot harian dan manual tersimpan di folder backups. Status backup berasal dari database dan tetap tersedia setelah restart. File sesi provider berada di luar snapshot. Laporan tugas dapat diunduh dari halaman Sistem sebagai CSV atau JSON. Pemulihan masih mengikuti prosedur cadangan offline pada panduan utama.

Sebelum memasang pembaruan, buat snapshot, tutup dashboard dan hentikan watchdog/worker lama melalui Task Scheduler atau proses yang menjalankannya. Pertahankan folder data dan konfigurasi lingkungan. Paket mempertahankan app ID; pengujian migrasi melalui pemasangan di atas versi lama masih tertunda.

## Foto tugas dan startup pada beta.2

Foto diunggah dari detail tugas Homestay. Owner dan Operator grup dapat menambahkan JPEG/PNG sampai 2 MiB per foto, maksimal lima foto per tugas. Viewer hanya membaca tugas dan foto grup yang ditetapkan. Foto adalah dokumentasi, bukan penilaian kualitas pekerjaan. Foto tersimpan sebagai BLOB di SQLite dan ikut dalam backup skema 3.

Pada installer Windows, buka menu tray lalu pilih Jalankan saat masuk Windows. Pengaturan berlaku setelah pengguna Windows login. Opsi tersedia untuk instalasi produksi dan memulai worker dengan dashboard tersembunyi. Untuk menghindari pengelola startup ganda, gunakan menu tray atau Task Scheduler manual sesuai kebutuhan. Pengujian reboot nyata masih memerlukan jadwal dan konfirmasi Owner.

## Pengerjaan RC

Develop menolak sertifikat HTTPS yang kedaluwarsa, belum berlaku, namanya tidak cocok dengan URL, atau kunci privatnya tidak cocok. Konfigurasi gagal menonaktifkan akses privat dan mempertahankan localhost. Gunakan sertifikat dengan SAN persis sesuai IP atau nama yang akan dibuka dari klien. Periksa firewall dan lakukan uji akses perangkat fisik sebelum menggunakan jaringan untuk operasi.

## Kandidat RC.1

- Owner memberi izin Administrator lewat halaman Akun. Pilih grup aktif dan izin modul. Izin tulis mencakup baca. Delegasi Homestay mengatur akses foto. Delegasi Pengingat mengatur tampilan serta perubahan status pengingat. Owner tetap memegang pengaturan akun, koneksi, backup, dan pemulihan.
- Untuk foto WhatsApp, kirim JPEG/PNG maksimal 2 MiB dengan caption !foto dari anggota Homestay terdaftar, pada hari dan grup tugas yang sudah tersedia. Foto tidak mendapat balasan otomatis. Penerimaan hanya diproses untuk pesan baru pada hari WIB yang sama. Pengujian WhatsApp nyata memerlukan sesi yang disetujui.
- Atur CHARISNA_PHOTO_RETENTION_DAYS antara 30 dan 3650 untuk menghapus foto operasional yang melewati batas setelah backup harian berikutnya. Jika kosong, retensi otomatis tidak berjalan. Snapshot lama tetap memuat foto yang ada saat snapshot dibuat.
- Untuk update, buka Sistem → Periksa rilis GitHub. Tag tanpa akhiran adalah Stable, tag beta adalah Beta, dan tag rc adalah RC. Periksa aset di repository private serta checksum. Dari laptop server pilih Backup dan hentikan worker, masukkan ulang kata sandi Owner, lalu keluar dari dashboard sebelum memasang installer manual. Watchdog tidak akan memulai ulang setelah penghentian terencana.
- Panduan [pemulihan](data-recovery.md) berlaku juga pada schema 4. Rollback ke beta.2 memakai snapshot schema 3 sebelum upgrade. Simpan backup schema 4 terlebih dahulu dan uji pemulihan pada direktori terisolasi.
- Atur `CHARISNA_REAL_WHATSAPP=pairing` untuk menautkan WhatsApp melalui QR, menyimpan sesi, dan menyinkronkan metadata grup tanpa mengirim pesan keluar. Mode `pairing` bersifat fail-closed: scheduler pengingat, scheduler Homestay, antrean keluar (`queue` dan `homestay_queue`), balasan perintah grup (`!menu`, `!ping`, `!selesai`, dll.), penerimaan foto WhatsApp (`!foto`), dan pemanggilan `provider.send()` semuanya diblokir tanpa menandai antrean sebagai terkirim atau gagal. Dashboard menampilkan status `Pairing Only — Pengiriman Diblokir`. Nilai tidak dikenal selain `0`, `pairing`, atau `1` ditolak saat startup worker. Nilai `1` (live) hanya boleh dipakai setelah persetujuan tertulis Owner.
- Uji stabilitas mode mock normal dijalankan dengan `node scripts/soak-mock.mjs`, dan uji terarah tanpa pengiriman untuk mode pairing dijalankan dengan `node scripts/soak-pairing.mjs` (atur `CHARISNA_SOAK_SECONDS`, misalnya `3600`–`7200` untuk 1–2 jam). Kedua skrip mencatat sampel JSONL dan ringkasan di direktori temp terpisah. Proses harus tetap hidup selama durasi. Angka duplikasi pada laporan mengukur baris kejadian antrean, sedangkan uji unit mengukur panggilan kirim mock.
