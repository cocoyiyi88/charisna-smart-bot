# Status Charisna Smart Bot

Cabang pengembangan **Command Center Edition (`feature/command-center-v1.1`, v1.1.0)** telah dibangun dan diverifikasi penuh secara terisolasi pada 12 Desember 2026 pukul 14.38 WIB (`lint`, `typecheck`, `vite build`, `npm test` `39/39 PASS`, `npm audit --omit=dev` 0 kerentanan, E2E Edge CDP *passwordless reopen* + responsivitas `360px`–`1920px`, `CHARISNA_PACKAGED` `1/1 PASS`, NSIS upgrade `rc.1-lid-fix-candidate` -> `v1.1.0-command-center` Skema 4→5 `PASS`, dan benchmark worker `workerRss: 67,49 MiB`). **Produksi live v1.0 (`develop` `d927547`, Worker PID `11016`, `provider="whatsapp"`, `sendAllowed=true`) tetap berjalan utuh tanpa tersentuh** sambil menunggu review independen Shion/Codex PC dan penyelesaian gerbang v1.0 Stable serta soak 24 jam sebelum upgrade produksi v1.1.0. [Handover terkini](docs/CODEX_HANDOVER.md#charisna-smart-bot-v110--command-center-edition-12-desember-2026-1438-wib)

Perbaikan resolusi pengirim `@lid` / `participantAlt` + unwrap `ephemeralMessage` (`server/whatsapp.mjs`, `server/homestay.mjs`, `server/whatsapp-photos.mjs`) lulus QA `35/35`, `CHARISNA_PACKAGED`, dan NSIS upgrade/rollback dua arah pada 12 Desember 2026 pukul 08.16 WIB. Produksi terupgrade aman ke kandidat `rc.1-lid-fix-candidate` (`Setup` `bcf900fb...`, Worker PID `11016`, `provider="whatsapp"`, `sendAllowed=true`, backup `59b6ba08...`). Siap menguji ulang `!ping` dan rangkaian Phase 9A grup `Khusus` bersama Owner. [Handover terkini](docs/CODEX_HANDOVER.md#perbaikan-resolusi-pengirim-lid--participantalt--upgrade-live-12-desember-2026-0816-wib)

Pembaruan UI/API daftar nomor & grup Homestay (`client/homestay.tsx`, `client/main.tsx`, `server/index.mjs`, `test/http.test.mjs`) lulus QA `34/34`, packaged smoke, dan NSIS upgrade/rollback dua arah pada 12 Desember 2026 pukul 08.05 WIB. Produksi terupgrade aman ke kandidat `rc.1-homestay-members-candidate` (`Setup` `20450849...`, Worker PID `7948`, `provider="whatsapp"`, `sendAllowed=true`, backup `45b58d8d...`). Siap melanjutkan uji nyata grup `Khusus` (Phase 9A butir 7–10) bersama Owner. [Handover terkini](docs/CODEX_HANDOVER.md#pembaruan-ui-peserta-homestay-rebuild-kandidat--upgrade-live-12-desember-2026-0805-wib)

Phase 9A tahap 1–6 **PASS** pada 12 Desember 2026 pukul 07.43 WIB: live mode `CHARISNA_REAL_WHATSAPP=1` aktif dengan worker tunggal PID `3676` (watchdog `13656`, desktop `5952`), `provider="whatsapp"`, `pairingOnly=false`, `sendAllowed=true`, hanya grup `Khusus` aktif, 0 burst, HTTPS `200`, Hermes `302`, dan backup pra-live `3fbfc555...` terverifikasi. Menunggu login dashboard Owner & pesan uji grup `Khusus` (Phase 9A butir 7–10) serta koordinasi logon Phase 9B reboot sebelum Phase 9C `v1.0.0-rc.1`. [Handover Phase 9A](docs/CODEX_HANDOVER.md#phase-9a-tahap-16--aktivasi-live-mode-terkendali-12-desember-2026-0743-wib)

Pra-live QA penuh, audit ZIP bukti privat Phase 8 (`d54032e9...`), verifikasi upgrade/rollback NSIS dua arah, dan snapshot backup SQLite pra-live (`3fbfc555...`) **PASS** pada 12 Desember 2026 pukul 07.35 WIB. Aplikasi tetap beku pada `3542159d` dengan runtime produksi pairing-only aktif (PID `16240`). Siap untuk jendela Validasi WhatsApp Live (grup Khusus) dan reboot terencana bersama Owner; Huawei MatePad SE 11 tetap ditunda. [Handover terkini](docs/CODEX_HANDOVER.md#verifikasi-mandiri-pra-live-qa-penuh--audit-zip-phase-8-12-desember-2026-0735-wib)

Phase 8 **PASS** pada 12 Desember 2026. Audit observasi pairing-only 24 jam merekonsiliasi 1.441 sampel valid, 0 gagal, HTTPS 200 dan nol panggilan kirim. RC.1 dan Stable tetap HOLD. [Bukti Phase 8](docs/CODEX_HANDOVER.md#audit-akhir-phase-8--pass-12-desember-2026)

Pada 11 Desember 2026 kandidat Phase 7 yang disetujui sudah terpasang. Pairing-only, sinkronisasi Khusus, nol pemanggilan kirim dan reconnect dengan sesi lama lulus. Huawei ditunda oleh Owner. RC.1 dan Stable tetap ditahan. [Hasil Phase 7](docs/CODEX_HANDOVER.md#phase-7--status-terkini-11-desember-2026-sekitar-0009-wib)

## Bukti pra-upgrade Phase 2–6

Application commit tetap beku pada `3542159d5490e211837c7b4623b31e79b9ea134a` (Runner commit `a715ee868c6ef2ce90c29e097c9983052676fba3`, Build HEAD `34b11d4`). Eksekusi langsung di laptop Windows `D:\Charisna Smart Bot` meluluskan: (1) **Phase 4 Regresi Penuh (`33/33 PASS, 0 FAIL, 0 SKIPPED`)** termasuk `notBefore`, `proxy guard`, dan PowerShell updater, plus `lint`, `typecheck`, `build`; (2) **Phase 2 Completion** pada host laptop (`ForceDaemon: True`, `Tailscale.lnk` startup, `csb-node` & Serve lama `Running` stabil, klarifikasi port `127.0.0.1:9119` adalah layanan lokal **Hermes** `uvicorn` yang me-redirect `HTTP 302` ke `/auth/login?provider=nous&next=%2F` terpisah total dari Charisna) dan **akses HTTPS dashboard dari Infinix Note 40 Pro+ (`PASS`)** ke `https://csb-server.tail139a83.ts.net`; (3) **Phase 5 Packaging Aman** (`release\rc.1-pairing-candidate`, Electron `45.6.1`, Setup SHA-256 `fb8f3547...`, Portable `08cbacfd...`, `Verify-ReleaseAssets.ps1` `Verified: True`, `test/http.test.mjs` `CHARISNA_PACKAGED` `PASS`, `verify-nsis-upgrade.mjs` `PASS`, dan smoke EXE 15 menit `PASS` `matchExe=True`/`matchAsar=True`); dan (4) **Phase 6 Packaged Soak Berurutan (`2h + 2h PASS`)** di profil/port terisolasi dengan 0 proses sisa (`Pairing-Only` `120/120` sampel, `0` restart, `providerSendCalls=0`, SQLite `ok/0 FK`; `Normal Mock` `120/120` sampel, `0` restart, `sent=4`, `providerSendCalls=4`, `0` missed/duplicate/uncertain, SQLite `ok/0 FK`) plus snapshot backup SQLite pra-upgrade terverifikasi (`schema 4`, `integrity=ok`, `0 FK`). Bukti soak 24 jam lama tetap terikat pada `f8f213f1`. Gerbang tersisa sebelum **Phase 7 (`HOLD`)** & tag `v1.0.0-rc.1`: rekaman `tailscale status` peer Android + verifikasi login/refresh Infinix & uji fisik Huawei MatePad SE 11, sign-off review akhir Codex PC, dan persetujuan eksplisit Owner (pengiriman WhatsApp nyata tetap dilarang).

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
