# Sesi RC bersama Owner

## Pemeriksaan operasional 10 Desember 2026

- Setelah reboot yang disetujui, masuk ke akun Windows pengelola Charisna. Catat waktu boot, PID worker dan induk watchdog, listener 4317, kedua task Tailscale, listener 4319 dan respons HTTPS Charisna serta Serve lama.
- Untuk uji WhatsApp, Owner memilih satu grup percobaan terisolasi dan mengizinkan jendela penautan. Periksa kembali pengingat, antrean, dan kemungkinan balasan dari grup lain. Dari dashboard lokal, gunakan sesi yang masih valid atau Owner memindai QR bila diperlukan. Izin terpisah diperlukan sebelum pesan uji dikirim.
- Di Infinix dan MatePad, pastikan Tailscale terbaru tersambung ke tailnet yang sama, perangkat muncul di Machines, dan browser memakai hostname HTTPS Service. Catat pesan browser jika gagal. Untuk galat DNS, periksa apakah perangkat memakai DNS Tailscale. Untuk timeout, bandingkan Wi-Fi dan data seluler. [Panduan Android](https://tailscale.com/docs/install/android) · [Diagnosis DNS](https://tailscale.com/docs/reference/troubleshooting/resolve-domain-names-failure)

## Prosedur upgrade dan rollback

Gerbang ini berlaku sebelum tag RC. Gunakan installer kandidat yang checksum-nya cocok dengan manifest. Aset kandidat belum ditandatangani.

1. Tentukan jadwal sebelum menyentuh instalasi aktif. Periksa versi, schema, direktori data, profil production dan port. Periksa integritas backup SQLite. Simpan snapshot aktif dan lokasi pemulihan.
2. Hentikan worker lama melalui mekanisme yang sesuai dengan versi terpasang. Pada kandidat baru, petugas Owner bisa membuka Sistem → Backup dan hentikan worker. Pastikan proses dan port lama benar-benar berhenti sebelum instalasi.
3. Pasang kandidat di atas instalasi yang ada. Masuk sendiri dengan akun Owner lama. Cocokkan grup, pengingat, foto, schema dan lokasi data. Jangan mengaktifkan WhatsApp nyata atau mengirim pesan sampai disetujui.
4. Uji dashboard localhost dan HTTPS privat dari komputer utama, Infinix Note 40 Pro+, serta Huawei MatePad SE 11. Gunakan sertifikat yang dipercaya klien. Jangan menambahkan port publik atau mengecualikan validasi sertifikat.
5. Dalam jendela terpisah yang disetujui, uji login Windows, startup, dashboard ditutup, reboot, dan pemulihan koneksi. Reboot dapat menginterupsi soak, jadi jadwalkan setelah run mock selesai atau dokumentasikan penghentiannya.
6. Setelah izin WhatsApp nyata diberikan, cabut atau jeda semua target produksi yang tidak ikut uji. Pilih satu grup percobaan, pindai QR, periksa persistensi sesi dan reconnect. Minta izin terpisah sebelum mengirim teks atau lampiran nyata.

Rollback: backup data schema 4 terbaru, hentikan worker, dan uji snapshot schema 3 sebelum upgrade di lokasi terisolasi. Beta.2 tidak membuka schema 4. Periksa pemulihan backup, login, dan antrean sebelum mengalihkan instalasi aktif. Sesi WhatsApp dan berkas lokal tetap pada profil produksi yang sama.

Catatan preflight 9 Desember 2026. Snapshot produksi yang diverifikasi merupakan skema 0, sehingga untuk rollback gunakan snapshot skema aktual sebelum upgrade dan pasangan executable yang kompatibel. Kandidat telah membuka salinan snapshot sebagai production tanpa Setup Owner. Port 4317 masih ditempati worker lama yang meminta setup. Jangan membuat Owner baru di sana. Untuk sesi aktif, verifikasi kembali snapshot jika data berubah sejak pembuatannya dan hentikan worker lama hanya setelah Owner menyetujui jendela upgrade.

## Aktivasi Phase 9A (12 Desember 2026)

- Backup pra-live `release/pre-live-backup-local/charisna-pre-live-20261212-073433.sqlite` (SHA-256 `3fbfc5550fa3ff2e69b4a1913a2de05d00f5ae0057b02566ece07ad6de217e0c`) lulus `schema=4`, `integrity=ok`, `fk=0`, hanya grup `Khusus` aktif, 0 pengingat dan 0 antrean.
- `CHARISNA_REAL_WHATSAPP=1` aktif pada scope `User`; worker tunggal PID `3676` (watchdog `13656`, desktop `5952`) melaporkan `provider="whatsapp"`, `pairingOnly=false`, `sendAllowed=true`, HTTPS `200`, Hermes `302`, dan 0 burst.
- Uji pesan bertahap di grup `Khusus` (teks, pengingat, `!menu`/`!ping`, checklist Homestay, `!selesai`, foto tervalidasi, dokumen/lampiran, deduplikasi, reconnect/offline queue, uncertain delivery) siap dijalankan bersama Owner sebelum Phase 9B reboot dan Phase 9C rilis `v1.0.0-rc.1`.

## Verifikasi Paket Kandidat v1.1.0 Command Center (branch `feature/command-center-v1.1`)

- Paket kandidat lokal berada di `release/v1.1.0-command-center` (status **unsigned**):
  - `Charisna-Smart-Bot-Setup.exe`: `127.038.161` byte, SHA-256 `89f66fd62fd2101cf1cc05eb07594dddc079d10d79c674250ed6fd802ab8e75d`.
  - `Charisna-Smart-Bot-Portable.exe`: `114.478.979` byte, SHA-256 `aa504db45563abc51a3ba238701c69e8846bbd3f96c9f7563d77ca5e9f25a0e7`.
- `Verify-ReleaseAssets.ps1`, `CHARISNA_PACKAGED` (`test/http.test.mjs`), serta simulasi upgrade NSIS `rc.1-lid-fix-candidate` → `v1.1.0-command-center` (`schema=5`) semuanya lulus.
- **Catatan kontinuitas produksi:** Instalasi produksi live v1.0 (`PID 11016`, `rc.1-lid-fix-candidate`) **belum** diupgrade ke v1.1.0; penerapan ke produksi menunggu selesainya gerbang v1.0, review independen Shion/Codex PC atas `feature/command-center-v1.1`, dan soak biner kandidat v1.1.0.

## Verifikasi Kandidat Final v1.1.0 Pasca-Review (`release/v1.1.0-final-candidate`)

- **Application Freeze Commit:** `533504eef09783062b76ea7657ebd356e5ce6694` di branch `feature/command-center-v1.1`.
- **Artefak Lokal `unsigned`:**
  - `Charisna-Smart-Bot-Setup.exe` (`127.041.939` B): `fd0be88a43a94d680bd4f1b095eefffa2721c89ceb8178f273974180ff8f6509`
  - `Charisna-Smart-Bot-Portable.exe` (`114.482.082` B): `feb2921a87b4640818a93bfd8b02f4ddd06fdd2b8def84cfd1f49cc7b35e0e87`
  - `win-unpacked\Charisna Smart Bot.exe` (`250.806.784` B): `2345273789671364395e398c7e7e09936bbf0b065ba2ce3b3d4729d57a0be14f`
  - `win-unpacked\resources\app.asar` (`59.620.401` B): `a2b9c2a97caebfab3ee0650b1d0b40982b8bbb5830806934aeea597b496c0892`
- **Prosedur Rollback Aman Skema 5 → Skema 4 (Terverifikasi di `scripts/verify-nsis-upgrade.mjs`):**
  1. Ekspor JSON tugas (`/api/export?format=json`) & diagnostik tersanitasi (`/api/diagnostics/export`).
  2. Hentikan worker secara tertib; karena database memakai mode WAL, jalankan `PRAGMA wal_checkpoint(TRUNCATE)` dan buat arsip penuh `recovery/preserved-schema-5.sqlite` via Online Backup API agar perubahan pasca-upgrade (tabel `automations`, `automation_runs`, `automation_run_links`, `template_meta`, `reminder_meta`, `notifications`, `metrics_history`, `trusted_sessions`, serta pembaruan tabel bersama) tetap aman untuk rekonsiliasi.
  3. Hapus `charisna.sqlite-wal` / `-shm`, pulihkan snapshot pra-migrasi `recovery/before-schema-5-*.sqlite` (`user_version=4`), dan pasang kembali `rc.1-lid-fix-candidate`.
- **Gerbang Wajib Sebelum Upgrade Produksi v1.1:** (1) gerbang v1.0 selesai, (2) rollback teruji (lulus), dan (3) selesainya soak 24 jam biner final `release/v1.1.0-final-candidate` (`Charisna Smart Bot v1.1 Final Soak 24h`, sedang berjalan di `%LOCALAPPDATA%\CharisnaSmartBot-Remote\v1.1-soak-20261212-221041`).

## Phase 9A Selesai & Prasyarat Phase 9B Reboot (13 Desember 2026)

- Validasi live grup `Khusus` pada instalasi v1.1.0 (`PID 2872`) telah **PASS** dengan konfirmasi penerima langsung dari Owner (`5` pemanggilan kirim cocok `1:1` dengan `1` balasan perintah + `4` antrean `sent`, `0` duplikat, `0` pengiriman ke grup lain), backup pasca-uji (`ade5b20f...`, Skema `5`) aman, dan `tailscale-bridge.mjs` v1.1 (`9b3e65b9...`) aktif.
- **Kunci waktu Phase 9B:** Jangan me-reboot Windows sebelum `Charisna Smart Bot v1.1 Final Soak 24h` menyelesaikan tick `1.440` dan menulis `summary.json` (sekitar pukul **22.11 WIB malam ini**). Setelah soak 24 jam selesai dan diaudit, lanjutkan Phase 9B Reboot Windows untuk memvalidasi startup `--startup-minimized`, pemulihan sesi WhatsApp pasca-reboot, Tailscale HTTPS, dan Trusted Device Passwordless Reopen.

## Gerbang Soak 24 Jam Terpenuhi & Preflight Phase 9B Siap (13 Desember 2026, 23.30 WIB)

- Soak 24 jam v1.1 (`v1.1-soak-20261212-221041`, `summary.json` `dd5564b9...`) telah **PASS** penuh (`complete=true`, `144/144` sent, `0` missed/duplikat/wrong-target, SQLite Skema 5 `ok/0 FK`) dan task satu-kali soak sudah dilepas.
- Preflight Phase 9B selesai: `globalPause=true` terpersisten, antrean menunggu `0`, dan backup pra-reboot `charisna-pre-reboot-20261213.sqlite` (`SHA-256: 8e063ec9d3b060a56c91113b00e9b6bf118f18ed91802aac69cfa961d6ca7cae`) terverifikasi. Siap melaksanakan **Phase 9B Reboot Windows** bersama logon interaktif Owner, diikuti pemulihan `globalPause=false` setelah seluruh pemeriksaan pasca-reboot lulus.

## Phase 9B Windows Reboot & Pemulihan Operasi Live — PASS (14 Desember 2026)

- Reboot Windows penuh terverifikasi (`LastBootUpTime: 2026-12-13 23:33:01 +07:00`). Auto-start `--startup-minimized` menghidupkan `PID 8108 → watchdog 9040 → worker 9584` (`0` proses renderer desktop) dengan biner cocok kandidat final (`EXE` `23452737...`, `app.asar` `a2b9c2a9...`).
- Layanan `Tailscale` (`Running`/`Automatic`, `ForceDaemon=true`), task Bridge (`4319`, `PID 4280`) & Host (`PID 3688`), `HTTPS /api/session` (`200`), remote `/api/health` (`403`), dan Hermes (`9119` `302`) pulih seluruhnya.
- Sesi WhatsApp otomatis terhubung kembali (`23:41:06 WIB`), *Passwordless Reopen* langsung membuka dashboard `Overview` lintas reboot (`3` trusted session aktif), `Lanjutkan pengiriman` memulihkan `global_pause='0'` dengan `0` pengiriman tak terduga (`Provider send calls=0`, `queue` tetap `4 sent`), backup otomatis `00:09:01 WIB` selesai, dan snapshot `charisna-post-phase9b-20261214.sqlite` (`b6d6a316...`) terverifikasi `schema=5, integrity=ok, fk=0`. Siap audit akhir Shion/Codex PC sebelum finalisasi tag/release.
