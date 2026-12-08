# Status Charisna Smart Bot

Pre-release terbaru adalah [v1.0.0-beta.2](https://github.com/cocoyiyi88/charisna-smart-bot/releases/tag/v1.0.0-beta.2), dari commit 6734651bc48688c7b6df7d82481f8770c8ac992b. Paket installer dan portable unsigned telah diperiksa dengan SHA-256. Develop meneruskan pekerjaan RC dengan validasi sertifikat HTTPS.

## Perubahan beta.2

- Restore operasional dari backup yang tercatat, khusus Owner di laptop server. Restore membuat snapshot pengaman, mempertahankan identitas pengguna dan file sesi, dan menjeda pengiriman hasil pemulihan.
- Upload serta preview dokumentasi foto JPEG/PNG untuk tugas Homestay. File terikat grup dan tanggal tugas, maksimal lima foto tiap tugas dan 2 MiB tiap foto.
- Akun Viewer dan Operator per grup aktif. Viewer membaca tugas dan foto. Operator juga boleh mengunggah foto. Owner membuat atau menonaktifkan akun dan mengelola seluruh sistem.
- Pilihan jalankan saat masuk Windows pada tray installer produksi. Pengaturan berjalan pada sesi pengguna setelah login Windows.
- Template dengan empat variabel WIB, kalender pengingat, tray dasar, metrik CPU/RSS, serta listener HTTPS privat tetap tersedia.

## Gate yang masih terbuka

- Uji instalasi di atas instalasi produksi dan login Owner asli, startup/reboot Windows, akses LAN/Tailscale melalui perangkat fisik dan stabilitas 24 jam.
- Integrasi penerimaan foto WhatsApp, varian hak akses Administrator, dan UI update otomatis. Alur update dan rollback masih manual.
- RC dan produksi menunggu hasil pengujian nyata dan persetujuan koneksi WhatsApp.
