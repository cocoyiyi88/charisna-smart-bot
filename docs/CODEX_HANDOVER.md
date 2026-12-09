# CODEX LAPTOP → CODEX PC HANDOVER REPORT

## A. Project Identity

- **Tanggal & Waktu Laporan:** 10 Desember 2026, 04.45 WIB (takeover sementara oleh Antigravity pada sesi Remote Cloud Linux VM sambil menjaga sinkronisasi penuh dengan `D:\Charisna Smart Bot`).
- **Aplikasi & Kandidat:** Charisna Smart Bot `1.0.0-rc.1` (pre-release publik terakhir tetap `v1.0.0-beta.2`; RC.1 belum dirilis).
- **Repositori & Branch:** Private `https://github.com/cocoyiyi88/charisna-smart-bot`, branch `develop` (`main` tetap di `a8058fe`, tidak disentuh).
- **Starting Commit:** `93bbf702dd389c19cfb6c8dcafd631d48e86de3b` (logon validation & Tailscale recovery blocker).
- **Functional Commit Terbaru:** `d5583ad52968ee7274ee6b483326188c0e37e3e8` (`feat: add fail-closed WhatsApp pairing-only mode and regression tests`; SHA commit dokumentasi laporan ini terlihat pada [branch develop](https://github.com/cocoyiyi88/charisna-smart-bot/tree/develop)).
- **Otorisasi Owner Aktif:** Reboot awal sudah selesai; QR pairing dan sinkronisasi grup `Khusus` disetujui bersyarat setelah gerbang jaringan & safety guard terpenuhi; **pengiriman pesan WhatsApp nyata secara eksplisit BELUM diizinkan**. Upgrade paket produksi baru memerlukan persetujuan Owner setelah build Windows dan soak terarah selesai.

## B. Development Summary & Guard Pairing-Only

- **Akar Masalah Tailscale (`NoState` — Analisis Source & Status Runtime):**
  - Inspeksi kode sumber `tailscale.com v1.106.4` (`cmd/tailscaled/tailscaled.go:748-760`, `ipn/ipnlocal/profiles.go:913-988`, `ipn/ipnlocal/local.go:5170-5298, 7269, 8906`) menunjukkan `tailscaled.exe` pada Windows tanpa `ForceDaemon` (`--unattended=true`) memakai profil per-user Windows dan memerlukan koneksi pipe LocalAPI persisten dari GUI `tailscale-ipn.exe`. Jika GUI tidak terhubung pada sesi pengguna yang benar, perintah CLI singkat memanggil `SetCurrentUser(nil)` saat pipe ditutup sehingga daemon kembali ke `NoState`, sedangkan node `csb-node` (`scripts/tsnet-host/main.go`) berjalan independen berbasis `tsnet`. Kemungkinan sekunder yang juga harus diperiksa dari log runtime adalah gangguan `StateStoreHealth`.
  - **Status Runtime Aktual (`PENDING`):** Karena sesi saat ini berjalan di Remote Linux VM (bukan di host Windows laptop server), inspeksi runtime PowerShell (`tailscale-ipn.exe`, `ForceDaemon`, `Health`, `StateStoreHealth`, `tailscale serve status` untuk URL Serve lama, serta pemulihan non-destruktif klien utama) belum dieksekusi dan menjadi prioritas #1 di laptop Windows.
- **Perubahan Guard `CHARISNA_REAL_WHATSAPP=pairing` (`d5583ad5`):**
  - `server/runtime.cjs`: Validasi ketat `CHARISNA_REAL_WHATSAPP` (`0`, `pairing`, `1`; default kosong = `0`). Nilai lain ditolak dengan error saat startup (`fail-closed`). Memetakan mode `production` ke `disabled | pairing | whatsapp` dan mode `mock` ke `mock | mock-pairing`, dengan `profile` hash terpisah serta flag `pairingOnly` dan `sendAllowed`.
  - `server/whatsapp.mjs`: `createWhatsApp` menerima `options.deliveryMode` (`'pairing' | 'live'`, default `'pairing'`). Seluruh operasi keluar `socket.sendMessage` dipusatkan pada satu wrapper `sendGuarded()` dengan `assertSendAllowed()` yang menolak pemanggilan dengan `code: 'PAIRING_ONLY_BLOCKED'`. Callback `messages.upsert` (termasuk perintah `!menu`, `!ping`, `!selesai`, dan unduhan/penerimaan `!foto`) diblokir total pada baris pertama saat `pairingOnly || !canSend`. Reconnect otomatis mempertahankan `pairingOnly` (`const`) dan tidak pernah beralih ke `live`. `listGroups()`, QR event, dan `saveCreds()` tetap aktif.
  - `server/mock.mjs`: `createMockWhatsApp({ pairingOnly })` memblokir `send()` saat `pairingOnly` (`PAIRING_ONLY_BLOCKED`) sambil mempertahankan `connect()` dan `listGroups()` untuk uji terisolasi.
  - `server/scheduler.mjs` & `server/homestay.mjs`: `fillQueue()`, `deliver()`, `homestayDue()`, `deliverHomestay()`, dan `routeCommand()` langsung berhenti aman bila `pairingOnly` aktif atau `sendAllowed/canSend === false`. Antrean lama (`queue` dan `homestay_queue`) tetap berstatus `waiting` tanpa ditandai `sent`, `missed`, `uncertain`, atau `cancelled`. Jika stub memicu `PAIRING_ONLY_BLOCKED`, status dikembalikan ke `waiting`.
  - `server/index.mjs`: Mengkonstruksi `provider` dalam mode `pairing` (`handleCommand=null`, `handlePhoto=null`, `{ deliveryMode: 'pairing' }`), menonaktifkan pemanggilan `fillQueue`, `homestayDue`, `deliver`, dan `deliverHomestay` dalam interval 2 detik saat `pairingOnly || !sendAllowed`, mengizinkan auto-connect sesi tersimpan saat startup pada mode `pairing` (tetap tanpa kirim), membatasi `/api/connect` hanya untuk `local`, dan mengekspos `pairingOnly`/`sendAllowed` pada `/api/health` dan `/api/dashboard`.
  - `client/main.tsx`: Menampilkan status eksplisit **`Pairing Only — Pengiriman Diblokir`** pada heading eyebrow, kartu Ringkasan (`Mode pengiriman`), tab WhatsApp, dan tab Sistem.
  - `.env.example` & `docs/operasional.md`: Mendokumentasikan nilai `0 | pairing | 1` dan `scripts/soak-pairing.mjs`.
- **Daftar Jalur Pengiriman yang Diaudit (Audit Statis `rg`):**
  1. `server/whatsapp.mjs:28` — `sendGuarded()` (satu-satunya panggilan `socket.sendMessage` di seluruh repositori, menggantikan `socket.sendMessage` langsung di `send()` dan balasan `messages.upsert`).
  2. `server/whatsapp.mjs:50-80` — handler `messages.upsert` untuk perintah teks (`routeCommand`) dan foto (`acceptWhatsAppPhoto`).
  3. `server/scheduler.mjs:3-51` — `fillQueue()` dan `deliver()` (pesan teks + lampiran gambar/PDF ke `provider.send`).
  4. `server/homestay.mjs:41-95` — `homestayDue()`, `deliverHomestay()`, dan `routeCommand()` (`!menu`, `!ping`, `!selesai`, dll.).
  5. `server/mock.mjs:14-22` — `provider.send()` pada mode mock.
  6. `server/index.mjs:36-54, 219-235, 443-457` — inisiasi provider, `/api/connect`, `/api/sync`, loop 2 detik worker, dan auto-connect startup.
  7. `scripts/tailscale-bridge.mjs:6-12` — memastikan `/api/connect` dan `/api/backup/restore` tidak ada di `writePaths` (ditolak HTTP 403 dari akses jarak jauh).

## C. Data, Keamanan & Verifikasi PC Terbaru

- **Verifikasi Independen Codex PC (10 Desember 2026, 04.32 WIB — `PASS` pada dashboard privat):**
  - DNS `csb-server.tail139a83.ts.net` -> `100.87.147.39`.
  - Browser HTTPS berhasil setelah refresh, sesi Owner bertahan, mode produksi SQLite skema 4, uptime worker 110 menit, RAM worker 62 MiB, CPU worker 0,0%, disk tersedia 35,2 GiB, WhatsApp terputus.
  - `curl` Windows menghasilkan `CRYPT_E_REVOCATION_OFFLINE` (validasi TLS tetap dipertahankan dan tidak dinonaktifkan).
  - URL Serve lama belum diuji karena belum diekstrak dari laptop server (`PENDING`).
- **Keamanan Data Produksi:** Database produksi (`%LOCALAPPDATA%\CharisnaSmartBot\charisna.sqlite`, skema 4, 155.648 byte, 3 snapshot backup skema 4) tidak disentuh oleh sesi Linux VM ini. Seluruh pengembangan dan uji dijalankan di sandbox temp terisolasi.

## D. Testing & Verification

| Pemeriksaan | Status | Bukti |
| --- | --- | --- |
| Lint (`npm run lint`), Typecheck (`npm run typecheck`), Build (`npm run build`) | PASS | Selesai kode 0 di sandbox Linux (`dist/` terbangun 448 ms, 24 modul) |
| Unit, integrasi, regresi Node.js (`npm test`) | PASS (Linux) / PENDING (Windows PS) | 30 tes: **29 PASS, 0 FAIL, 1 SKIPPED** (`test/update-verifier.test.mjs` khusus `powershell.exe` Windows). Termasuk 12 skenario baru di `test/pairing-only.test.mjs` |
| Audit statis jalur `sendMessage` | PASS | Hanya 1 pemanggilan `socket.sendMessage` di seluruh `server/`, `desktop/`, `client/`, `scripts/` (`sendGuarded` di `server/whatsapp.mjs`) |
| Uji Go `tsnet-host` (`go test -count=1 -v ./...`) | PASS | `TestBridgeProxyPreservesServeIdentityAndOrigin` lulus (`0.011s`, Go `1.27.4`) |
| Audit npm runtime (`npm audit --omit=dev`) | PASS | 0 kerentanan runtime |
| Audit npm penuh (`npm audit`) | FAIL | 11 temuan moderat hanya pada tooling build (`electron-builder`, `glob`, `minimatch`, `rimraf`, `temp`). Tidak menjalankan `npm audit fix --force` |
| Smoke soak pairing-only 15s (`scripts/soak-pairing.mjs`) | PASS | `complete: true`, 9 sampel, 0 gagal, 0 restart, 0 pelanggaran; `pairingOnly: true`, `sendAllowed: false`, `queue` & `homestay_queue` tetap `waiting=1, sent=0` |
| Smoke soak mock normal 15s (`scripts/soak-mock.mjs`) | PASS | `complete: true`, 8 sampel, 0 gagal, 0 restart, `sent: 4`, `missed: 0`, `duplicateOccurrences: 0` |
| Soak terarah 1–2 jam (`soak-pairing.mjs` & `soak-mock.mjs`) di Windows | PENDING | Skrip siap; wajib dijalankan 3600–7200 detik di laptop Windows sebelum upgrade/pairing |
| Soak 24 jam terdahulu | PASS (terikat baseline lama) | Tetap melekat pada paket `f8f213f14905fe2ed8dc793e189b36642c4403de` (86.400,014s, 1.440 sampel, 0 gagal, 48/48 terkirim). Tidak diklaim untuk binary baru; evaluasi ulang setelah soak 1–2 jam & review PC |
| Packaging Windows (`package:win`), SHA-256, smoke executable, PowerShell test | PENDING | Belum dibangun karena sesi berada di Linux VM; paket terpasang di produksi masih kandidat startup `81e2b626` |
| Diagnostik Tailscale Windows utama (`NoState`), Serve lama, Infinix, MatePad | PENDING | Menunggu eksekusi skrip PowerShell read-only pada laptop server dan pengujian perangkat fisik |
| Upgrade produksi & QR pairing grup `Khusus` | BLOCKED | Menunggu gerbang jaringan, build Windows + SHA-256, backup + izin upgrade Owner, dan soak terarah 1–2 jam |

## E. Deployment & Release

- **GitHub Actions & Pre-release:** Tidak dipicu. `v1.0.0-rc.1` tetap ditahan (`Beta.2` adalah pre-release terakhir).
- **Artefak Windows Terpasang & Rollback Saat Ini (di laptop server, tidak diubah):**
  - Executable terpasang (`81e2b626`): SHA-256 `94482764f7eea4c7177befe67568e62d3f52f40fcc50a4a30b2d4777d837c791`, `app.asar` SHA-256 `60d17d83e86f4102ba0fe787492fddd1afb27e7891b9cccf416312bc541a6a2c`.
  - Installer startup (`release/rc.1-startup-installer/Charisna-Smart-Bot-Setup.exe`): `97b541655b2216d33fe54dc0780e61cc99bbafbf8a934514682f7513fa297952`.
  - Baseline soak (`release/rc.1-candidate`, `f8f213f1`): installer `deb9505b3730702d3847b20b6a35af2d976a2b8646bf90ae96562960957db8c0`, portable `92fc2f005bf74b641f4c358e5b42e70f81371c57fcb90be3ba00f9e3aea54c52`.
  - `csb-tsnet-host.exe` (`%LOCALAPPDATA%\CharisnaSmartBot-Remote`): `c8c31b435dd5375a6796041945c770ec9d511d8bf7d130e03931d4062de1acdc`.
- **Artefak Baru (`d5583ad5`):** `NOT BUILT YET` — harus dibangun di laptop Windows (`npm.cmd run package:win`), diverifikasi lewat `scripts/Verify-ReleaseAssets.ps1`, dan dicatat SHA-256 installer + portable barunya sebelum upgrade produksi.

## F. Current Project Status

- **COMPLETED & VERIFIED (Sandbox Linux):** Guard fail-closed `CHARISNA_REAL_WHATSAPP=pairing`, banner UI `Pairing Only — Pengiriman Diblokir`, 12 skenario regresi `test/pairing-only.test.mjs`, runner `scripts/soak-pairing.mjs`, lint, typecheck, build, Go test, audit runtime, dan smoke soak 15 detik; plus verifikasi PC untuk HTTPS `csb-server.tail139a83.ts.net` (`100.87.147.39`).
- **PENDING:** Diagnostik runtime Tailscale PowerShell di laptop server, URL Serve lama, pemulihan `NoState`, pengujian Infinix Note 40 Pro+ dan Huawei MatePad SE 11, tes PowerShell Windows, build `package:win` + SHA-256, dan soak terarah 1–2 jam.
- **BLOCKED:** Upgrade produksi ke build ber-guard `pairing-only`, QR pairing WhatsApp & sinkronisasi grup `Khusus`, serta rilis `v1.0.0-rc.1`.
- **REQUIRES OWNER ACTION:** Menjalankan perintah diagnostik PowerShell read-only di laptop server, menguji perangkat fisik Infinix & MatePad, memberi persetujuan upgrade produksi setelah build & soak 1–2 jam lulus, serta memindai QR dari `127.0.0.1:4317` setelah mode `Pairing Only — Pengiriman Diblokir` aktif di produksi.

## G. Outstanding Issues & Release Gates

- **P0 — Tailscale Utama `NoState` (Runtime belum terkonfirmasi):** Belum ada output runtime PowerShell (`tailscale-ipn.exe`, `ForceDaemon`, `StateStoreHealth`, `tailscale serve status` untuk URL Serve lama).
- **P0 — Build Windows & Soak Terarah Belum Dieksekusi:** Paket installer/portable dari `d5583ad5` belum dibuat dan belum diuji di Windows (`package:win`, `Verify-ReleaseAssets.ps1`, `soak-pairing.mjs` + `soak-mock.mjs` 1–2 jam).
- **P1 — Perangkat Fisik & Serve Lama:** Akses Infinix Note 40 Pro+ belum terpecahkan, Huawei MatePad SE 11 belum diuji, dan URL Serve lama belum diverifikasi dari Codex PC.
- **P1 — Evaluasi Kebutuhan Soak 24 Jam:** Karena `d5583ad5` mengubah `server/index.mjs`, `scheduler.mjs`, `homestay.mjs`, `whatsapp.mjs`, dan `runtime.cjs`, bukti soak 24 jam lama tidak boleh diklaim langsung ke binary baru; evaluasi bersama Codex PC setelah soak 1–2 jam apakah diperlukan pengulangan soak 24 jam penuh sebelum tag RC.1/Stable.
- **P1 — QR Pairing & Grup `Khusus`:** Masih `BLOCKED` hingga gerbang jaringan lulus dan build ber-guard `pairing-only` terpasang di produksi.
- **P2 — Audit Tooling & Executable Unsigned:** 11 advisori moderat di devDependencies pemaket dan binary belum bertanda tangan digital.

## H. Recommended Next Steps

1. **P0 (Laptop Windows Server):** `git pull` branch `develop`, jalankan diagnostik PowerShell read-only Tailscale + catat `tailscale serve status` (berikan URL Serve lama ke Codex PC), verifikasi `tailscale-ipn.exe` / `ForceDaemon` / `StateStoreHealth`, dan pulihkan klien utama dari `NoState` secara non-destruktif.
2. **P0 (Laptop Windows Server):** Jalankan seluruh suite tes Windows (`npm.cmd test`, termasuk `test/update-verifier.test.mjs`), build paket baru (`npm.cmd run package:win`), verifikasi checksum (`SHA256SUMS.txt` + `Verify-ReleaseAssets.ps1`), jalankan smoke executable (`CHARISNA_PACKAGED`), dan jalankan soak terarah 1–2 jam (`scripts/soak-pairing.mjs` dan `scripts/soak-mock.mjs`).
3. **P1 (Perangkat Fisik & PC):** Verifikasi URL Serve lama dari PC, serta diagnosa dan uji HTTPS pada Infinix Note 40 Pro+ (cek Private DNS Android = Off, VPN, login Tailscale) dan Huawei MatePad SE 11.
4. **P1 (Upgrade & Pairing Bersyarat):** Setelah backup skema 4 diverifikasi dan Owner menyetujui upgrade, pasang kandidat baru, konfirmasi status dashboard `Pairing Only — Pengiriman Diblokir` pada `CHARISNA_REAL_WHATSAPP=pairing`, baru lakukan scan QR lokal oleh Owner dan catat ID unik grup `Khusus` dengan verifikasi nol pesan keluar.

## I. Questions for Codex PC

1. Dengan perubahan pada `server/runtime.cjs`, `server/index.mjs`, `server/whatsapp.mjs`, `server/scheduler.mjs`, dan `server/homestay.mjs` untuk guard `pairing-only` (`d5583ad5`), apakah hasil soak terarah 1–2 jam (`soak-pairing.mjs` + `soak-mock.mjs`) beserta regresi lengkap Windows sudah memadai untuk melanjutkan ke `v1.0.0-rc.1`, ataukah PC mewajibkan pengulangan soak mock 24 jam penuh sebelum tag RC.1 (atau cukup sebelum Stable)?
2. Setelah URL Serve lama diekstrak dari laptop server melalui `tailscale serve status`, mohon verifikasi respons dan sertifikat URL tersebut dari Codex PC (tanpa melemahkan validasi TLS; catat juga apakah `CRYPT_E_REVOCATION_OFFLINE` hanya terjadi pada `curl.exe` Schannel atau juga pada browser).

## J. Ready-to-Copy Continuation Prompts

### A. Prompt untuk Codex PC / Shion (Independent Review)

> Lakukan review independen atas Charisna Smart Bot kandidat v1.0.0-rc.1 pada branch develop (starting commit 93bbf702dd389c19cfb6c8dcafd631d48e86de3b, commit fungsional baru d5583ad52968ee7274ee6b483326188c0e37e3e8). Karena akses private repo dari PC mengembalikan HTTP 404, gunakan ringkasan fakta terverifikasi berikut:
>
> 1. Perubahan pairing-only fail-closed (d5583ad5): server/runtime.cjs memvalidasi ketat CHARISNA_REAL_WHATSAPP=0|pairing|1 (nilai lain ditolak saat startup) dan memisahkan hash profile 'pairing' / 'mock-pairing'. server/whatsapp.mjs memusatkan seluruh panggilan socket.sendMessage ke satu wrapper sendGuarded() dengan default deliveryMode='pairing', menolak send() langsung (PAIRING_ONLY_BLOCKED), memblokir messages.upsert (!menu, !ping, !selesai, !foto) termasuk setelah reconnect. server/scheduler.mjs dan server/homestay.mjs menjaga antrean waiting lama tanpa menandai sent/missed/uncertain/cancelled. server/index.mjs menonaktifkan scheduler/deliver loop 2 detik dan membatasi /api/connect ke localhost. client/main.tsx menampilkan banner "Pairing Only — Pengiriman Diblokir".
> 2. Hasil uji sandbox Linux (Ubuntu 24.04): npm run lint PASS, npm run typecheck PASS, npm run build PASS, go test -count=1 -v ./... PASS (0.011s), npm audit --omit=dev PASS (0 kerentanan runtime; full audit 11 moderat tooling build), audit statis sendMessage hanya 1 lokasi di sendGuarded, npm test 29/30 PASS (0 FAIL, 1 SKIPPED khusus PowerShell Windows test/update-verifier.test.mjs), termasuk 12 skenario regresi baru di test/pairing-only.test.mjs. Smoke soak 15 detik scripts/soak-pairing.mjs (9 sampel, 0 pelanggaran, sent=0, waiting=1) dan scripts/soak-mock.mjs (8 sampel, 0 gagal, sent=4) PASS.
> 3. Yang BELUM dieksekusi karena sesi berjalan di Linux VM: diagnostik runtime PowerShell Tailscale NoState di laptop server, URL Serve lama (belum diekstrak), uji Infinix & MatePad, tes PowerShell Windows, npm.cmd run package:win + SHA-256, dan soak terarah 1–2 jam. Bukti soak 24 jam terdahulu tetap melekat pada artefak f8f213f1 dan tidak diklaim untuk binary baru.
>
> Tinjau: (a) kecukupan arsitektur fail-closed pairing-only dan audit jalur keluar; (b) apakah perubahan pada server/index.mjs, scheduler.mjs, homestay.mjs, whatsapp.mjs, dan runtime.cjs cukup divalidasi dengan soak terarah 1–2 jam + regresi Windows untuk RC.1 atau mewajibkan soak 24 jam ulang sebelum RC.1; (c) setelah Owner memberikan URL Serve lama dari output laptop, verifikasi endpoint Serve lama dari PC sambil mempertahankan validasi TLS penuh.

### B. Prompt untuk Codex Laptop atau Antigravity Windows (Resume Implementation)

> Lanjutkan Charisna Smart Bot kandidat v1.0.0-rc.1 di D:\Charisna Smart Bot pada branch develop (checkpoint 93bbf702dd389c19cfb6c8dcafd631d48e86de3b + commit pairing-only d5583ad52968ee7274ee6b483326188c0e37e3e8). Baca docs/CODEX_HANDOVER.md dan jalankan dalam bahasa Indonesia.
>
> Pertama: pastikan git status lokal D:\Charisna Smart Bot bersih lalu tarik pembaruan develop (git pull --ff-only origin develop).
> Kedua (Pekerjaan 1 — Tailscale): jalankan diagnostik PowerShell read-only pada laptop server untuk memeriksa proses tailscale-ipn.exe, status Tailscale service, tailscale status --json, tailscale debug prefs (ForceDaemon/WantRunning/LoggedOut), Health/StateStoreHealth dari log tailscale-service, dan tailscale serve status (catat dan berikan URL Serve lama ke Codex PC). Pulihkan GUI tailscale-ipn.exe pada sesi pengguna yang benar dan/atau evaluasi tailscale set --unattended=true tanpa logout, reset identitas, reset Serve, atau re-enrollment. Verifikasi koeksistensi klien utama + csb-node dan lanjutkan diagnostik Infinix Note 40 Pro+ (Android Private DNS = Off, VPN, Tailscale-User-Login) serta Huawei MatePad SE 11.
> Ketiga (Pekerjaan 3 — Uji & Packaging Windows): jalankan penuh npm.cmd run lint, npm.cmd run typecheck, npm.cmd run build, npm.cmd test (seluruh 30/30 termasuk PowerShell test/update-verifier.test.mjs), npm.cmd audit --omit=dev, dan go test ./... di scripts/tsnet-host. Bangun kandidat baru via npm.cmd run package:win (jangan timpa folder artefak rollback terdahulu), buat SHA256SUMS.txt, verifikasi dengan scripts/Verify-ReleaseAssets.ps1, jalankan smoke executable (CHARISNA_PACKAGED), dan jalankan soak terarah 1–2 jam: CHARISNA_SOAK_SECONDS=3600 node scripts/soak-pairing.mjs dan CHARISNA_SOAK_SECONDS=3600 node scripts/soak-mock.mjs.
> Keempat (Pekerjaan 4 — Upgrade & Pairing Bersyarat): hanya setelah gerbang jaringan lulus, soak 1–2 jam lulus, backup SQLite skema 4 terverifikasi, dan Owner menyetujui pemasangan build baru: pasang kandidat, pastikan status dashboard menampilkan "Pairing Only — Pengiriman Diblokir" pada CHARISNA_REAL_WHATSAPP=pairing, pandu Owner memindai QR lewat http://127.0.0.1:4317, dan sinkronkan ID unik grup Khusus dengan nol pesan terkirim. Perbarui docs/CODEX_HANDOVER.md sebelum selesai.
