# Charisna Smart Bot

Dashboard lokal untuk menghubungkan satu akun WhatsApp, memilih grup, dan mengirim pengingat terjadwal. Antarmuka tersedia dalam bahasa Indonesia dengan waktu WIB dan tema terang serta gelap.

## Menjalankan dari source

Gunakan Node.js 24 atau lebih baru. Dari PowerShell di folder proyek:

    npm.cmd ci
    npm.cmd test
    npm.cmd run build
    npm.cmd start

Buka http://127.0.0.1:4317. Untuk membuka dashboard Electron, gunakan npm.cmd run desktop. Untuk membuat installer dan portable x64, gunakan npm.cmd run package:win.

Di Electron, menutup dashboard meninggalkan worker yang berjalan sendiri. Dari source, npm.cmd start berjalan selama proses Node masih hidup. Untuk sumber lokal, skrip desktop/Register-WorkerStartup.ps1 dapat mendaftarkan task Windows saat pengguna login, dengan tiga percobaan mulai ulang saat gagal. Skrip belum dijalankan pada laptop ini. Worker belum berjalan sebelum pengguna login. Untuk menjaga proses tetap tersedia, biarkan laptop menyala dan tinjau pengaturan sleep, hibernate, dan tindakan saat laptop ditutup.

## Menautkan WhatsApp

1. Buat akun owner dengan kata sandi minimal 12 karakter.
2. Buka **WhatsApp**, baca risiko provider tidak resmi, centang persetujuan dan pilih **Hubungkan WhatsApp**.
3. Di ponsel, buka WhatsApp → Perangkat tertaut → Tautkan perangkat. Pindai QR di dashboard.
4. Buka **Grup**, sinkronkan daftar, pilih grup yang diizinkan, dan aktifkan.
5. Buat pengingat sekali, harian, atau mingguan. Periksa pesan dan tujuan. Pengingat baru disimpan nonaktif. Aktifkan setelah jadwal dan tujuan sudah benar.

Dalam mode mock, status pengiriman hanya mengacu pada simulasi lokal. Aplikasi menandai pengiriman yang hasilnya tidak pasti sebagai **Perlu diperiksa**. Scheduler melewati jadwal yang sudah lewat lebih dari satu menit jika antrean belum terbentuk. Jadwal yang sudah masuk antrean menunggu sesi WhatsApp tersedia selama grup dan pengingat tetap diizinkan.

## Database dan backup

Folder data produksi Windows adalah %LOCALAPPDATA%\CharisnaSmartBot. Mode mock memakai %LOCALAPPDATA%\CharisnaSmartBot-Mock. Ganti lokasi untuk pengujian melalui CHARISNA_DATA dan port melalui CHARISNA_PORT. Folder berisi SQLite, sesi provider dan backup. Simpan folder ini di profil Windows owner dan batasi akses orang lain. Sesi WhatsApp ditulis oleh penyedia ke folder whatsapp, tanpa enkripsi tambahan pada tingkat aplikasi.

Buka **Sistem → Buat backup** untuk membuat snapshot SQLite ke folder backups. Pemulihan manual memerlukan worker dihentikan dan file database saat ini dicadangkan terlebih dahulu. Snapshot hanya berisi database, sehingga sesi WhatsApp berada di luar snapshot.

## Batas implementasi

Mode awal memakai 127.0.0.1. Akses perangkat lain memerlukan konfigurasi listener HTTPS privat dan sertifikat yang dipercaya. Lihat panduan operasional lanjutan. Install build berikutnya hanya setelah backup dan hentikan worker lama sebelum mengganti versi. Tidak ada pembaruan otomatis.

Build ini mencakup akun owner, provider WhatsApp, aktivasi grup, pengingat sekali/harian/mingguan, antrean persisten, riwayat, dan backup manual. RBAC dashboard, foto dokumentasi, kalender, template dinamis, pengulangan lanjutan dan restore melalui UI masih perlu implementasi. Homestay, perintah WhatsApp, watchdog dan backup harian dijelaskan pada panduan operasional lanjutan. Sambungan WhatsApp langsung memerlukan pemindaian QR oleh owner.


## Pembaruan operasional

Lihat [panduan operasional lanjutan](docs/operasional.md) untuk mode mock, watchdog Windows, Homestay, backup harian, dan listener HTTPS opsional. Mode mock kini merupakan mode awal build ini.



## Pemulihan akun Owner

Build pemulihan memakai profil production secara default dan menjeda provider nyata. Gunakan CHARISNA_MODE=mock untuk simulasi terpisah. Lihat [panduan pemulihan](docs/data-recovery.md) untuk meneruskan login lama.

Kalender menampilkan pengingat aktif sekali kirim, harian dan mingguan dalam WIB. Template mendukung nama grup, hari, tanggal dan jam terjadwal ketika opsi variabel dipilih pada formulir pengingat. Pengingat yang sudah ada tetap memakai teks sebelumnya. Halaman Sistem menampilkan CPU dan RAM proses worker.
