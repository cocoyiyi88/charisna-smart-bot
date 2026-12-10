# Status Charisna Smart Bot

Application commit tetap beku pada `3542159d5490e211837c7b4623b31e79b9ea134a` (`develop`), sementara Runner/Test commit terbaru `a715ee868c6ef2ce90c29e097c9983052676fba3` (melanjutkan `748594e1`) memperluas `test/pairing-only.test.mjs` menjadi **33 subtest** (`notBefore` komprehensif & `proxy guard` dengan `createServeBridge` via raw HTTP; lulus **32 PASS / 0 FAIL / 1 SKIP** di Linux, Go host `0.017s`, runtime audit `0 vulnerabilities`, smoke 15 detik dengan `runtimeProof` + 16 metrik lulus) tanpa menyentuh `server/`, `desktop/`, atau `client/`. Review independen Codex PC menerima Phase 1 & Phase 4 Windows (`31/31 PASS`), mencatat ZENN-PC berhasil membuka dashboard Charisna (`100.87.147.39`), sedangkan Serve lama (`https://desktop-02bq18t.tail139a83.ts.net`, DNS `100.118.131.6`) teramati mengarah ke `portal.nousresearch.com` sehingga klarifikasi proses `127.0.0.1:9119`, persistensi GUI Windows startup, serta pemeriksaan Tailscale Admin Console untuk Infinix & MatePad masih `PENDING`. Phase 5 (`package:win`, Electron `45.6.1`, smoke `CHARISNA_PACKAGED` 15 menit) dan Phase 6 (soak berurutan 2+2 jam Windows) siap dijalankan di `D:\Charisna Smart Bot`. Phase 7 & rilis `v1.0.0-rc.1` tetap ditahan (`HOLD`).

Reboot kandidat terbaru pada 10 Desember 2026 meluluskan startup desktop, watchdog, worker dan bridge. Klien utama Tailscale mengalami NoState setelah reboot, meskipun node khusus Charisna tercatat Online pada konsol. Verifikasi ulang HTTPS dari PC serta perangkat seluler masih terbuka. RC.1 belum dirilis.

Kandidat startup 60 detik sudah terpasang pada 10 Desember 2026. Login Owner lama, petunjuk Administrator, backup dan konfigurasi, satu worker dan HTTPS lulus pemeriksaan. Pengujian startup saat logon dengan paket terbaru ditunda bersama reboot. RC.1 masih menunggu pengujian perangkat seluler dan WhatsApp.

Pada 10 Desember 2026, Codex PC melaporkan login Owner melalui HTTPS lulus di komputer utama. Pilihan peran awal memang Viewer dan Operator. Izin Administrator diberikan melalui tindakan pada akun yang sudah ada. Kandidat lokal baru memperjelas alur itu dan lulus uji terisolasi. Instalasi aktif masih memakai paket yang lulus soak. Perangkat seluler dan WhatsApp nyata masih menjadi gerbang pengujian.

Reboot yang disetujui memulihkan worker, watchdog, bridge, host dan HTTPS. Paket terpasang menghasilkan dialog startup sebelum worker siap. Kandidat desktop terbaru menunggu hingga 60 detik dan berbagi satu startup saat ada permintaan bersamaan. Regresi dan smoke terisolasi lulus. Uji logon kandidat terbaru masih terbuka.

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

Setelah upgrade RC.1 pada laptop server, Owner berhasil masuk dan satu worker produksi melayani dashboard pada loopback. Source bridge dan panel akses privat tersedia di develop. Bridge berjalan dari Windows Task Scheduler. Lihat [panduan akses privat](docs/remote-access.md).

Host userspace Windows untuk Service Charisna ada pada `scripts/tsnet-host`. Node tambahan sudah terdaftar, disetujui dan berjalan dari Task Scheduler. Dari laptop, HTTPS lulus validasi sertifikat dan endpoint dashboard serta ekspor meminta login. Pengujian login, role, perangkat fisik dan persistensi setelah reboot masih terbuka. Lihat [handover terkini](docs/CODEX_HANDOVER.md).
