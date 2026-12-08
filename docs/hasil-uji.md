# Hasil uji

Lingkungan Windows 10 Pro 19045, Intel Core i7-4700MQ, RAM sekitar 15,7 GiB, Node.js 26.12.1, dan Git 2.53.0.

- npm.cmd run build menghasilkan dashboard produksi.
- npm.cmd test menjalankan empat uji lulus untuk setup owner, proteksi sesi, logout, snapshot database, pembatalan pengiriman ke grup nonaktif, kondisi pengiriman tidak pasti, dan pengiriman tunggal dengan provider mock.
- Uji HTTP yang sama lulus saat server dijalankan dari paket Electron Windows x64 yang belum dibungkus installer.
- Uji browser mencakup setup akun, navigasi dashboard dan perubahan tema. Pada viewport 375 px, halaman koneksi tidak meluap horizontal. Browser mencatat satu 404 untuk favicon.
- Uji QR dan pengiriman WhatsApp sungguhan menunggu pemilik akun. Startup setelah restart Windows, daya tahan 24 jam, instalasi NSIS dan koneksi dari perangkat lain belum diuji.

## Audit dan pengujian lanjutan

- Build Vite, lint ESLint dan typecheck TypeScript lulus.
- Audit npm dependensi produksi melaporkan 0 advisori pada saat pemeriksaan.
- Integrasi mock mencakup otorisasi sesi, grup aktif, konfigurasi Homestay, hari libur, export yang memerlukan login, backup, dan pemeriksaan salinan snapshot SQLite.
- Uji watchdog menghentikan worker dalam direktori uji dan memverifikasi PID pengganti serta akun owner tetap tersimpan.
- Uji UI Chromium menyelesaikan setup akun, koneksi mock, sinkronisasi grup dan pengaktifan Homestay. Lebar 1440, 768 dan 375 px tidak menunjukkan luapan horizontal pada halaman Homestay.
- Uji integrasi HTTP juga dijalankan pada executable Electron x64 yang belum dibungkus installer.
- Registrasi Task Scheduler diuji dengan WhatIf. Belum ada perubahan startup, pengujian setelah reboot, pemasangan installer di atas versi lama, pengukuran stabilitas 24 jam atau pengujian LAN/Tailscale dari perangkat fisik.
- Rangkaian terakhir menjalankan 7 uji otomatis lulus, termasuk antrean offline yang diteruskan sekali setelah database dibuka kembali dan provider tersambung.

## Pratinjau operasional terbaru

Sebelas uji otomatis lulus. Uji tambahan mengekstrak payload dari installer NSIS lama dan baru, lalu menjalankan keduanya secara bergantian dengan satu database terisolasi. Akun fixture dapat login dengan kata sandi aslinya. Grup tetap tersedia, skema berpindah ke versi 2, dashboard merujuk ke folder yang sama, dan provider nyata tetap dijeda. Uji ini tidak mengeksekusi tahap instalasi NSIS atau menyentuh database produksi.

Worker dari paket terbaru lulus uji HTTP. Packaging menghasilkan installer dan portable unsigned. Audit produksi melaporkan nol temuan dan audit penuh masih mencatat 11 paket tooling bertingkat sedang. Uji startup pada reboot, akses perangkat fisik, dan soak 24 jam masih tertunda.

## Uji kandidat beta.2

Lima belas uji otomatis lulus, termasuk migrasi dan akun Owner, transaksi restore, pembatasan Viewer/Operator, foto JPEG/PNG, dan kontrol startup melalui unit test aplikasi Electron. Uji HTTP mencakup penolakan lintas grup dan pencabutan sesi akun yang dinonaktifkan. Uji browser mock menyelesaikan restore dan membuka halaman akun pada lebar 1440, 768, dan 375 px tanpa luapan horizontal. Lint, typecheck, dan build berhasil. Audit produksi npm melaporkan nol temuan.
- Pengukuran singkat pada localhost mock dengan 12 request dashboard berurutan mencatat rata-rata 6 ms, maksimum 11 ms, dan RSS worker 68 MiB pada sampel terakhir. Angka ini tidak mengukur stabilitas jangka panjang.

Pengujian beta.2 terakhir mencatat 16 uji otomatis lulus. Uji executable Electron dan upgrade payload NSIS beta.1 ke beta.2 pada direktori uji mempertahankan login fixture, grup, jadwal dan file sesi fixture. Aset release private diverifikasi kembali menggunakan digest GitHub. Develop setelah beta.2 menambah verifikasi identitas HTTPS dengan 17 uji otomatis lulus.

## Kandidat RC.1

Lint, typecheck, build dan 21 uji otomatis lulus pada Windows. Audit npm untuk dependency produksi melaporkan nol temuan. Uji baru mencakup pembatasan Administrator, foto WhatsApp dengan stub unduhan, lampiran queued PDF, interval kalender, serta pemeliharaan dengan snapshot dan penghentian worker. Uji soak singkat mengirim tiga pesan simulasi, tanpa restart, antrean terlewat atau baris kejadian ganda. Uji 24 jam belum selesai.
- Uji UI mock membuat akun staf dan mendelegasikan izin Administrator, lalu membuka kalender bulanan. Lebar 1440, 768 dan 375 px tidak meluap pada tampilan tersebut.
- Uji HTTPS pada alamat LAN laptop sendiri memakai sertifikat fixture yang dipercaya klien uji. Autentikasi, cookie Secure, Origin, penolakan setup dan pemeliharaan jarak jauh lulus. Perangkat fisik dan Tailscale belum diuji.

Upgrade payload NSIS dari beta.2 ke kandidat RC.1 lulus pada direktori terisolasi, termasuk login fixture, grup, jadwal, sesi fixture dan migrasi schema 4. Smoke HTTP dari executable Electron yang dikemas lulus. Installer dan portable unsigned dikeluarkan pada release/rc.1-candidate, sesuai SHA256SUMS.txt. Commit paket tercatat pada VERIFIED-COMMIT.txt. Audit penuh masih melaporkan 11 temuan sedang di tooling build dan tidak menemukan temuan tinggi atau kritis.
