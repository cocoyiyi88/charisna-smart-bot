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

## Kandidat RC.1 di develop

Izin Administrator per grup/modul, alur foto WhatsApp dengan mock, lampiran pengingat, kalender WIB, metrik penyimpanan, jeda modul Homestay dan pemeliharaan lokal telah dikerjakan. Versi package kandidat adalah v1.0.0-rc.1. Tag dan pre-release RC menunggu sesi upgrade aktif, perangkat fisik, dan stabilitas 24 jam. Auto-update tetap manual sampai penandatanganan dan verifikasi keaslian memadai. Koneksi dan pengiriman WhatsApp nyata tetap memerlukan persetujuan.

Upgrade aktif dijadwalkan setelah hasil soak mock 24 jam tersedia. Instruksi produksi tidak dieksekusi pada sesi pengembangan ini. Rekaman lokal proses soak ada pada release/rc-soak/stdout.log dan mengarah ke samples.jsonl. Kandidat unsigned tersedia pada release/rc.1-candidate.

Finalisasi menemukan kelemahan autentikasi pencatat soak. Run lama dihentikan terencana dan run 24 jam pengganti dimulai dari fixture baru dengan relogin HTTP 401. Fix ini hanya mengubah perangkat pengujian, bukan executable kandidat. Backup produksi dan upgrade aktif menunggu hasil lengkap.

Soak mock pengganti 24 jam lulus pada 9 Desember 2026. Backup produksi pra-upgrade telah diverifikasi. Uji salinan snapshot asli lulus hingga skema 4. Database aktif dan worker lama tetap di tempatnya. Tag RC menunggu upgrade aktif, login Owner, verifikasi akses perangkat fisik, startup/reboot dengan izin, dan sesi WhatsApp terkontrol.

Setelah upgrade RC.1 pada laptop server, Owner berhasil masuk dan satu worker produksi melayani dashboard pada loopback. Source bridge dan panel akses privat tersedia di develop. Service Tailscale sudah terdaftar dan DNS privat menjawab. Bridge berhasil berjalan dari Windows Task Scheduler. Service masih memerlukan host bertag yang disetujui. Sertifikat, akses klien fisik, pemulihan sambungan dan persistensi Serve setelah reboot masih menunggu pengujian. Lihat [panduan akses privat](docs/remote-access.md).

Host userspace Windows untuk Service Charisna ada pada `scripts/tsnet-host`. Host memakai identitas node tersendiri, dengan tag dan izin Service khusus. Lihat [handover terkini](docs/CODEX_HANDOVER.md) untuk status pendaftaran, pengujian, dan rilis.
