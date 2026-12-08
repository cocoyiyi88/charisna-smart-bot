# Pemulihan akun Owner

Pemeriksaan lokal 8 Desember 2026 WIB menemukan satu akun Owner pada database production dan nol pada database mock. Keduanya lulus pemeriksaan integritas SQLite. Update sebelumnya memilih folder mock secara default. Folder tepat untuk login lama adalah %LOCALAPPDATA%\CharisnaSmartBot.

Snapshot kedua database dibuat dengan SQLite Backup API, termasuk perubahan yang tercatat di WAL, lalu diperiksa kembali. Salinan berada di subfolder recovery masing-masing profil. Database lama dan folder sesi dipertahankan. Recovery snapshots bersifat lokal dan memuat data privat.

Build perbaikan memakai profil production secara default di installer, portable, worker, dan Task Scheduler. Sebelum migrasi skema 0 ke 1, worker memvalidasi sumber serta membuat snapshot. Skema ditambah dalam transaksi. Bila database tidak dikenali atau gagal dibuka, dashboard menampilkan error. Profil mock dipilih eksplisit dengan CHARISNA_MODE=mock. Provider production tetap dijeda sampai Owner menyetujui aktivasi WhatsApp nyata.

Sebelum memperbarui, keluar dari dashboard lama dan hentikan watchdog serta worker versi lama dari pengelola proses Windows. Cek status port loopback. Jalankan build terbaru dan masuk dengan kata sandi yang sebelumnya dibuat. Bila ada indikasi lokasi atau profil yang keliru, periksa halaman Sistem setelah masuk. Bila langkah login gagal, pertahankan file database dan WAL serta gunakan snapshot terverifikasi untuk pengujian dalam folder terpisah. Jangan mengganti database aktif dengan menyalin file mentah.

## Upgrade ke skema 2

Skema 2 menambah tabel template dan penanda pengingat dinamis. Pengingat lama tetap literal. Untuk rollback ke versi yang tidak mendukung skema 2, hentikan semua worker, pertahankan backup kondisi terbaru, lalu uji snapshot sebelum upgrade pada direktori terpisah terlebih dahulu. Pengembalian snapshot akan mengembalikan keadaan data ke waktu pembuatan snapshot.
