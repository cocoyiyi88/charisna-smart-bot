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

## Finalisasi RC — verifikasi soak

Run pertama dihentikan sebagai tindakan terencana setelah menemukan keterbatasan pencatat. Bukti parsial adalah 9 sampel selama 480,154 detik, satu PID worker, uptime terakhir 482,580 detik, 1 pesan mock terkirim, dan 0 kejadian ganda atau terlewat pada sampel. RSS berkisar 74.604.544–76.828.672 byte dengan rata-rata 75.879.765 byte. Sampel CPU non-null pada run tersebut bernilai 0% per inti. Ukuran SQLite beserta WAL naik dari 403.768 menjadi 440.848 byte dan log aktif tetap 43 byte. Run pertama tidak mengukur kapasitas disk dan tidak menghasilkan ringkasan 24 jam.

Akar masalah pencatat adalah sesi dashboard yang berlaku delapan jam, sedangkan autentikasi ulang sebelumnya hanya dipicu bila PID worker berubah. Pencatat sekarang login ulang satu kali ketika pembacaan dashboard menerima HTTP 401, tanpa menyambungkan ulang provider jika worker tidak berganti. Timer durasi memakai waktu monoton. Sampel menambah kapasitas disk, total log aktif dan rotasi, status antrean, serta PID. Restart teramati dari pergantian PID. Penyebab crash perlu dikorelasikan dengan log proses atau log Windows; angka restart bukan hitungan crash yang terverifikasi.

Uji singkat pencatat hasil perbaikan berdurasi 14,029 detik, mengirim 3 pesan mock, dengan 0 sampel gagal, restart, duplikasi antrean dan jadwal terlewat. Uji regresi mencakup HTTP 401 lalu login, kegagalan non-401, dan batas satu percobaan login ulang. Run baru 24 jam dimulai dari folder fixture terpisah; lokasi samples.jsonl dicatat di release/rc-soak-retry/stdout.log. Ringkasan belum tersedia pada saat pencatatan dokumen ini.

Pengujian ulang paket memakai biner kandidat RC yang sudah ada. Checksum kedua executable, smoke HTTP, upgrade beta.2 di sandbox dan HTTPS LAN satu host lulus. Uji watchdog juga memverifikasi worker duplikat ditolak, akun fixture bertahan setelah crash dan worker tidak hidup kembali setelah penghentian pemeliharaan.

## Soak RC.1 selesai — PASS

Run mock pengganti berlangsung 86.400,014 detik pada 8–9 Desember 2026, mulai pukul 19.08.02 WIB. Ringkasan sama dengan keluaran runner. Terdapat 1.440 sampel valid, nol sampel gagal, dan jarak maksimum 60,139 detik. Worker memakai satu PID tanpa penurunan uptime. Uptime di sampel terakhir 86.367,315 detik, sekitar 35 detik sebelum percobaan berakhir. Nol restart teramati dan tidak ditemukan kejadian crash Node atau Charisna pada log Application Windows yang diperiksa.

CPU rata-rata 0,00762% per inti dan puncak 5,4502%, berdasarkan sampel. RSS minimum/rata-rata/maksimum 69.013.504 / 78.674.961 / 81.821.696 byte. SQLite dan WAL bertambah 1.590.320 byte. Log worker tetap 43 byte. Ruang bebas disk berubah dari 37.248.798.720 menjadi 35.651.657.728 byte dan mencakup aktivitas lain pada volume tersebut.

Audit SQLite mock secara read-only menghasilkan integrity_check=ok, nol pelanggaran foreign key, dan snapshot otomatis mock lulus integritas. Seluruh 48 pengingat terjadwal memiliki kejadian antrean berstatus sent. Nol pending, uncertain, terlewat, atau kejadian ganda.

Backup produksi pra-upgrade dibuat dengan SQLite Backup API di luar repository. Snapshot lulus pemeriksaan integritas dan foreign key. Paket kandidat membuka salinan snapshot terisolasi sebagai production dan menjalankan migrasi dari skema aktual 0 ke 4. Kredensial Owner, grup, dan pengingat dibandingkan tanpa mengeluarkan nilai pribadi dan semuanya sama. Uji ini tidak mengubah database aktif atau menguji login dengan kata sandi asli. Paket lokal lulus verifikasi ulang SHA-256. Pengujian dan persetujuan sesi aktif masih diperlukan sebelum tag RC.

## Preflight Tailscale Serve

Konsol mengonfirmasi MagicDNS, HTTPS Certificates dan definisi Service dengan endpoint TCP 443. DNS privat mengembalikan alamat Service. Service belum mempunyai host dan koneksi HTTPS ke alamat Service mengalami timeout.

Task Scheduler berhasil menjalankan bridge pada 127.0.0.1:4319. Permintaan langsung mendapat HTTP 403. Dengan header Serve simulasi, endpoint sesi mendapat HTTP 200 dan dashboard tanpa sesi Charisna mendapat HTTP 401. Worker produksi yang sudah ada tetap siap pada 127.0.0.1:4317. Pengujian ulang 24 tes otomatis lulus, termasuk pembatasan hak Administrator per grup. SHA-256 installer dan portable kandidat cocok dengan manifest. Uji sertifikat dan sesi login melalui Serve, perangkat fisik, dan persistensi setelah reboot masih terbuka.

## Validasi logon kandidat 60 detik pada 10 Desember 2026

- PASS. Boot 02.36.51 WIB. Desktop mulai 02.42.28 melalui login item dan worker dibuat 02.42.33 melalui watchdog. Satu worker dan satu bridge membuka port loopback masing-masing. Tidak terlihat dialog startup pada pemeriksaan. Worker siap tanpa jendela dashboard.
- PASS. Database produksi serta backup skema 4 lolos integritas dan foreign key. Empat belas komponen data dan sesi cocok. Dua antrean nyata kosong, sedangkan deduplikasi dan pemulihan scheduler lulus dalam regresi mock. Seluruh 26 tes, lint, typecheck, build dan smoke lulus. Audit runtime npm bersih, audit tooling masih melaporkan 11 temuan moderat.
- FAIL. Klien Tailscale utama berulang kembali ke NoState setelah up/down dan restart service yang diizinkan. Node khusus Charisna Online di konsol. DNS dan HTTPS Charisna serta Serve lama dari laptop belum pulih pada pemeriksaan. Konfigurasi Serve dan identitas tidak direset.
- PENDING. Uji ulang HTTPS dari PC, Infinix dan MatePad. BLOCKED untuk pairing WhatsApp hingga gerbang jaringan lulus. Tidak ada pesan nyata, Funnel, APK, atau publikasi RC.

## Implementasi mode pairing-only dan regresi pada sandbox Linux (10 Desember 2026)

- **Lingkungan sandbox:** Remote Linux VM Ubuntu 24.04, Node.js `v22.23.5`, npm `12.2.2`, Go `1.27.4` (`GOTOOLCHAIN=auto`), commit fungsional `d5583ad52968ee7274ee6b483326188c0e37e3e8` pada branch `develop`.
- **PASS — Guard fail-closed (`CHARISNA_REAL_WHATSAPP=pairing`):** `server/runtime.cjs` memvalidasi ketat nilai `0 | pairing | 1` (nilai lain gagal saat startup), memisahkan `profile` hash mode `pairing` dan `mock-pairing`, serta mengembalikan `{ pairingOnly, sendAllowed }`. `server/whatsapp.mjs` memusatkan seluruh pemanggilan `socket.sendMessage` ke satu wrapper `sendGuarded()` dengan default `deliveryMode='pairing'`, menolak `send()` langsung (`PAIRING_ONLY_BLOCKED`), dan memblokir handler `messages.upsert` (`!menu`, `!ping`, `!selesai`, `!foto`) termasuk setelah reconnect. `server/scheduler.mjs` dan `server/homestay.mjs` menjaga jadwal dan baris `waiting` di `queue` maupun `homestay_queue` tanpa menandai `sent`, `missed`, `uncertain`, atau `cancelled`. `client/main.tsx` menampilkan label `Pairing Only — Pengiriman Diblokir`. Audit statis `rg -n "sendMessage" server/ desktop/ client/ scripts/` memastikan hanya terdapat 1 pemanggilan `sendMessage` di `server/whatsapp.mjs`.
- **PASS — Lint, typecheck, build, Go test, audit runtime:** `npm run lint` (0 error), `npm run typecheck` (0 error), `npm run build` (`dist/` 448 ms), `go test -count=1 -v ./...` di `scripts/tsnet-host` (PASS 0,011s), dan `npm audit --omit=dev` (0 kerentanan runtime). Audit `npm audit` penuh tetap melaporkan 11 temuan moderat pada tooling build (`electron-builder`, `glob`, `minimatch`, `rimraf`, `temp`).
- **PASS — Regresi Node.js (`npm test`):** 30 subtest total: **29 PASS, 0 FAIL, 1 SKIPPED** (`test/update-verifier.test.mjs` dilewati otomatis di Linux karena memerlukan `powershell.exe` Windows). Suite baru `test/pairing-only.test.mjs` memverifikasi 12 skenario: QR pairing, simpan sesi (`saveCreds`), sinkronisasi grup fixture, penolakan pengiriman teks/media/PDF, blokir scheduler, retensi antrean lama, blokir balasan `!menu`/`!ping`/`!selesai` dan foto `!foto`, blokir setelah reconnect, persistensi mode pairing saat restart watchdog, penolakan konfigurasi invalid secara aman, serta fungsi normal mode mock dan mode live terisolasi.
- **PASS — Smoke soak runner terisolasi (15 detik, bukan pengganti soak 1–2 jam):**
  - `CHARISNA_SOAK_SECONDS=15 node scripts/soak-pairing.mjs`: `complete: true`, `samples: 9`, `unavailableSamples: 0`, `restarts: 0`, `violations: 0`, `pairingOnly: true`, `sendAllowed: false`, `provider: "mock-pairing"`, `queue: { sent: 0, waiting: 1, total: 1 }`, `homestayQueue: { sent: 0, waiting: 1, total: 1 }`.
  - `CHARISNA_SOAK_SECONDS=15 node scripts/soak-mock.mjs`: `complete: true`, `samples: 8`, `unavailableSamples: 0`, `restarts: 0`, `sent: 4`, `missed: 0`, `duplicateOccurrences: 0`.
- **PENDING di laptop Windows produksi:** Verifikasi runtime Tailscale PowerShell (`NoState`, `tailscale-ipn.exe`, `ForceDaemon`, `tailscale serve status`), eksekusi penuh `npm.cmd test` di Windows (termasuk `test/update-verifier.test.mjs`), `npm.cmd run package:win` + manifest `SHA256SUMS.txt` + smoke executable Windows, serta soak terarah 1–2 jam (`scripts/soak-pairing.mjs` dan `scripts/soak-mock.mjs`). Bukti soak 24 jam lama tetap terikat pada paket `f8f213f14905fe2ed8dc793e189b36642c4403de`.

## Hardening Phase 3 & instrumentasi metrik Phase 6 (10 Desember 2026 — sandbox Linux)

- **Commit hardening:** `3542159d5490e211837c7b4623b31e79b9ea134a` (`develop`).
- **PASS — Hardening socket, proxy header, dan transisi live:**
  - `server/whatsapp.mjs`: `socket.sendMessage` dan `socket.relayMessage` langsung dibungkus dengan penolak `PAIRING_ONLY_BLOCKED` saat socket dibuat dalam mode `pairing`, plus metrik `provider.sendCalls` yang hanya bertambah di `sendGuarded()`. Audit statis `rg -n "relayMessage|sendMessage|sendReceipt|readMessages" server/ desktop/ client/ scripts/` menunjukkan tidak ada jalur kirim keluar yang melewati guard.
  - `scripts/tailscale-bridge.mjs` & `server/index.mjs`: setiap permintaan bridge menambahkan `x-charisna-proxy: tailscale-bridge`, dan `handle()` menurunkan `effectiveLocal = local && !hasProxyHeaders` sehingga permintaan berheader proxy/identitas jarak jauh (`X-Charisna-Proxy`, `X-Forwarded-For`, `X-Forwarded-Host`, `X-Forwarded-Proto`, `Forwarded`, `Tailscale-User-Login`) ditolak HTTP 403 untuk `/api/connect`, `/api/setup`, `/api/backup/restore`, `/api/system/maintenance`, dan `/api/health`.
  - `server/scheduler.mjs` & `server/index.mjs`: `fillQueue(..., { notBefore })` memakai `workerStartedAt` saat mode `whatsapp` live sehingga pengingat yang terlewat selama mode pairing otomatis ditandai `missed` dan jadwal berikutnya dimajukan tanpa pengiriman massal.
- **PASS — Verifikasi lengkap sandbox Linux (`3542159`):**
  - `npm run lint`, `npm run typecheck`, `npm run build` (538 ms), `npm audit --omit=dev` (0 kerentanan runtime), `go test -count=1 -v ./...` (`0.020s`).
  - `npm test`: **31** subtest total — **30 PASS, 0 FAIL, 1 SKIPPED** (`test/update-verifier.test.mjs` khusus PowerShell Windows), termasuk verifikasi blokir `relayMessage`/`sendMessage`, spoofing header proxy, transisi `notBefore`, dan default fail-closed env kosong.
  - Smoke soak 15 detik memverifikasi metrik baru Phase 6 (`heartbeat`, `providerSendCalls`, `databaseIntegrity: { integrityCheck: "ok", foreignKeyViolations: 0 }`):
    - `scripts/soak-pairing.mjs`: `complete: true`, `8` sampel, `0` gagal, `0` restart, `0` pelanggaran, `providerSendCalls: 0`, `queue` & `homestay_queue` tetap `waiting=1, sent=0`.
    - `scripts/soak-mock.mjs`: `complete: true`, `8` sampel, `0` gagal, `0` restart, `providerSendCalls: 4`, `sent: 4`, `missed: 0`, `duplicateOccurrences: 0`.
- **BLOCKED (Cloud VM) / PENDING (Laptop Windows):** Phase 1, Phase 2 (Tailscale `NoState`, Serve lama), Phase 4 PowerShell Windows test (`31/31`), Phase 5 (`package:win` + SHA-256 + smoke EXE 15 menit), Phase 6 (soak terarah **2 jam** pairing-only & **2 jam** mock normal di Windows), dan Phase 7 (upgrade produksi + QR pairing).

## Verifikasi Windows aktual Phase 1, 2, dan 4 serta pembaruan runner soak (10 Desember 2026)

- **Lingkungan Windows aktual (`D:\Charisna Smart Bot`, commit tersinkron `ae1b90c`):** Node.js `v26.12.1`, npm `12.2.2`, Git `2.53.0.windows.3`, Tailscale `1.104.5-t788384763-gd9218e278`.
- **PASS — Runtime & SQLite produksi:** Satu worker produksi PID `9056` melayani `127.0.0.1:4317` (`/api/health` -> `ready: true`, `heartbeat: 1796874601502`, profil produksi utuh). Task `Charisna Smart Bot Tailscale Bridge` (`Running`, PID `5576`, `127.0.0.1:4319`) dan `Charisna Smart Bot Tailscale Host` (`Running`, `csb-tsnet-host` PID `4680`) berjalan aktif bersama Electron `Charisna Smart Bot` (Session 1). Pemeriksaan read-only `%LOCALAPPDATA%\CharisnaSmartBot\charisna.sqlite` melaporkan `schema: 4`, `integrity: ok`, `fkViolations: 0`, `activeGroups: 1`, `activeReminders: 0`, `waitingQueue: 0`, `waitingHomestay: 0`.
- **PASS (Pemulihan GUI) / PENDING (`unattended`) — Tailscale NoState & Serve lama:** Terkonfirmasi di runtime bahwa `NoState` terjadi karena `tailscale-ipn.exe` belum berjalan di Session 1 saat `ForceDaemon` kosong/false, sementara profil tersimpan (`ID a78c`) tetap utuh. Memulai `"C:\Program Files\Tailscale\tailscale-ipn.exe"` (PID `13736`, Session 1) memulihkan `BackendState: Running`, `SelfOnline: True`, `SelfDNSName: desktop-02bq18t.tail139a83.ts.net.`, `Health` bersih, `csb-node` (`csb-node.tail139a83.ts.net.`, `100.94.39.115`, `Online: True`), `ZENN-PC` (`100.90.176.110`, `Online: True`), dan konfigurasi Serve lama `https://desktop-02bq18t.tail139a83.ts.net (tailnet only)` -> `proxy http://127.0.0.1:9119`. Permintaan `Invoke-RestMethod https://csb-server.tail139a83.ts.net/api/session` dari laptop berhasil (`{"mode":"production","setup":false,"signedIn":false,"name":null}`). Penguncian `tailscale set --unattended=true` serta uji Codex PC atas URL Serve lama masih `PENDING`.
- **FAIL / PENDING — Akses fisik Infinix Note 40 Pro+ & Huawei MatePad SE 11:** Output `$st.Peer` pada tailnet aktif hanya mencantumkan `csb-node` dan `ZENN-PC`; kedua perangkat Android belum terdaftar di peer tailnet yang sama.
- **PASS — Regresi penuh Windows (Phase 4):** `npm.cmd run lint` lulus, `npm.cmd run typecheck` lulus, `npm.cmd run build` lulus (`487 ms`), **`npm.cmd test` lulus penuh 31/31 (`0 FAIL, 0 SKIPPED`, durasi `11.590 ms`)** termasuk tes PowerShell `test/update-verifier.test.mjs` (`1386,52 ms`), dan `npm.cmd audit --omit=dev` melaporkan `0 vulnerabilities` (`npm.cmd audit` penuh melaporkan 11 temuan moderat tooling build). Binary `go.exe` belum ditemukan di `PATH` standar PowerShell Windows (`NOT TESTED` di Windows; `go test -count=1 -v ./...` sebelumnya lulus di Linux VM tanpa perubahan di `scripts/tsnet-host`).
- **PASS (Smoke Linux `748594e1`) — Dukungan `CHARISNA_PACKAGED` pada runner soak:** `scripts/soak-pairing.mjs` dan `scripts/soak-mock.mjs` kini mendukung `CHARISNA_PACKAGED`, memeriksa HTML dashboard HTTP 200 saat startup, dan mewajibkan nol error antrean/integritas pada exit code. Uji sandbox Linux (`748594e1`): `npm run lint`, `typecheck`, `build`, `npm test` (30 PASS, 0 FAIL, 1 SKIPPED Windows PS), serta smoke 15 detik `soak-pairing.mjs` (9 sampel, `providerSendCalls: 0`, `queue` & `homestay_queue` utuh `waiting=1`, SQLite `ok / 0 FK`) dan `soak-mock.mjs` (9 sampel, `sent: 4`, `providerSendCalls: 4`, `missed: 0`, `duplicateOccurrences: 0`, SQLite `ok / 0 FK`) seluruhnya lulus. Phase 5 (`package:win` + manifest + smoke EXE 15 menit), Phase 6 (soak 2+2 jam Windows), dan Phase 7 (upgrade & QR pairing) masih `PENDING`/`BLOCKED`.

## Perluasan regresi `notBefore` & `proxy guard` + bukti `CHARISNA_PACKAGED` (`a715ee8`, 10 Desember 2026)

- **Keutuhan kode aplikasi:** `git diff --exit-code 3542159..HEAD -- server/ desktop/ client/ package.json electron-builder.yml` mengonfirmasi nol perubahan kode aplikasi (Application commit tetap `3542159d5490e211837c7b4623b31e79b9ea134a`).
- **PASS (Sandbox Linux `a715ee8`) — Regresi `notBefore` & `proxy guard` (`test/pairing-only.test.mjs`):** Suite bertambah menjadi **33 subtest** (**32 PASS, 0 FAIL, 1 SKIPPED** PowerShell Windows; `go test -count=1 -v ./...` PASS `0.017s`; `lint`/`typecheck`/`build` PASS; `npm audit --omit=dev` 0 kerentanan).
  - Test `notBefore` memverifikasi batas `<`, `===`, `>`, transisi simulasi `pairing -> live`, retensi antrean lama (`sent`, `uncertain`, `waiting`), crash recovery SQLite disk (`'sending'` -> `'uncertain'`), batas tengah malam WIB (`23:59:55 -> 00:00:00 -> 00:00:05 WIB`), dan lompatan waktu sistem (mundur dan maju +2 jam).
  - Test `proxy guard` memverifikasi worker nyata + `createServeBridge` via `node:http` mentah terhadap localhost sah, akses remote via bridge, pemalsuan `X-Forwarded-For`/`Forwarded`/`X-Forwarded-Host`/`X-Forwarded-Proto`/`X-Charisna-Proxy`/`Tailscale-User-Login`, `Host`/`Origin` tidak sah, bypass path `/api/connect`, serta permintaan `401` (tanpa sesi) dan `403` (`viewer`/`operator`).
- **PASS (Smoke Linux `a715ee8`) — Runner `CHARISNA_PACKAGED` & 16 metrik:** Smoke 15s `soak-pairing.mjs` (`8` sampel, `homeHttpStatus: 200`, `homeAssetHttpStatus: 200`, `violations: 0`, `providerSendCalls: 0`, `duplicateOccurrences: 0`, SQLite `ok / 0 FK`) & `soak-mock.mjs` (`8` sampel, `homeHttpStatus: 200`, `homeAssetHttpStatus: 200`, `sent: 4`, `providerSendCalls: 4`, `missed: 0`, `duplicateOccurrences: 0`, `uncertain: 0`, SQLite `ok / 0 FK`) lulus.
- **PENDING di Windows Laptop:** Eksekusi ulang **33/33** di Windows, klarifikasi layanan lokal `127.0.0.1:9119` (teramati redirect ke `portal.nousresearch.com` dari Codex PC), pengecekan Tailscale Admin Console untuk Infinix & MatePad, persistensi startup GUI `tailscale-ipn.exe`, **Phase 5** (`package:win`, Electron `45.6.1`, manifest, smoke EXE 15m dengan `CHARISNA_PACKAGED`), dan **Phase 6** (soak berurutan 2+2 jam). Phase 7 tetap `BLOCKED` / `HOLD`.

## Validasi Windows Phase 2, Phase 4 (`33/33`), Phase 5, dan Phase 6 (10 Desember 2026)

- **Keutuhan kode aplikasi terverifikasi di Windows (`D:\Charisna Smart Bot`):** Sinkron ke `34b11d4` (`git pull --ff-only origin develop`) dan `git diff --exit-code 3542159..HEAD -- server/ desktop/ client/ package.json electron-builder.yml` mengembalikan kode `0` (Application commit tetap `3542159d5490e211837c7b4623b31e79b9ea134a`; Runner commit `a715ee868c6ef2ce90c29e097c9983052676fba3`).
- **PASS — Regresi penuh Windows (Phase 4):** `npm.cmd run lint`, `npm.cmd run typecheck`, dan `npm.cmd run build` (`167 ms`) lulus; **`npm.cmd test` lulus penuh 33/33 (`0 FAIL, 0 SKIPPED`, durasi `12.774,75 ms`)**, mencakup tes [`notBefore`](../test/pairing-only.test.mjs#L624) (`1.214,32 ms`), [`proxy guard`](../test/pairing-only.test.mjs#L804) (`1.401,80 ms`), dan tes PowerShell [`update-verifier.test.mjs`](../test/update-verifier.test.mjs) (`1.918,79 ms`).
- **PASS (Serve lama & persistensi) / PENDING (Android Admin Console) — Phase 2 Completion:**
  - `ForceDaemon: True`, `WantRunning: True`, `LoggedOut: False`, `CorpDNS: True`; shortcut startup `C:\ProgramData\Microsoft\Windows\Start Menu\Programs\StartUp\Tailscale.lnk` tersedia; `BackendState: Running`, `SelfOnline: True`, `desktop-02bq18t.tail139a83.ts.net.`, `Health` bersih; `csb-node` (`100.94.39.115`) & `ZENN-PC` (`100.90.176.110`) `Online: True`. Login item registry `Charisna Smart Bot` (`--startup-minimized`) dan Task Scheduler Bridge & Host (`Running`) tetap utuh.
  - Klarifikasi `127.0.0.1:9119` (`tailscale serve status` -> `https://desktop-02bq18t.tail139a83.ts.net proxy http://127.0.0.1:9119`): listener `127.0.0.1:9119` dimiliki `PID 8752` (`python.exe` -> `%LOCALAPPDATA%\hermes\bin\hermes.exe serve --port 9119 --host 127.0.0.1 --skip-build` via `Hermes_Serve.vbs`); probe HTTP aman non-redirect ke `http://127.0.0.1:9119/` menghasilkan `HTTP 302 Location: /auth/login?provider=nous&next=%2F` (`Server: uvicorn`). Pengalihan ke `portal.nousresearch.com` adalah milik layanan lokal Hermes, terpisah sepenuhnya dari Charisna.
  - Peer Infinix Note 40 Pro+ & Huawei MatePad SE 11 belum terlihat di `$st.Peer` dan tetap `PENDING` pemeriksaan Tailscale Admin Console + uji fisik oleh Owner.
- **PASS — Phase 5 Windows Packaging & Smoke EXE 15 Menit (`release\rc.1-pairing-candidate`):**
  - Electron `45.6.1`, `electron-builder` `26.18.1`, status **UNSIGNED** Windows x64 (`BUILD_HEAD=34b11d47`, `TIMESTAMP=2026-12-10 12:24:57 WIB`).
  - SHA-256 manifest (`Verify-ReleaseAssets.ps1` -> `Verified: True`): `Charisna-Smart-Bot-Setup.exe` `fb8f354786e5f2c762beebb566e3467742b015615831a1f8e259063ff28ac42a`, `Charisna-Smart-Bot-Portable.exe` `08cbacfd769676651a7f4e26c90d6d31aff70cc4f246284155b48c05b47ef419`, `win-unpacked\Charisna Smart Bot.exe` `96d577cb31216d362664b7f5af05612c1aeaf59c2533febdd6f9326b01890ff1`, `resources\app.asar` `74d6e27c79b2a790cd6e30fd8b634de09f48ba91ca64cc1f23ba0fc9484f7556`.
  - `node --test test/http.test.mjs` (`CHARISNA_PACKAGED`): `PASS` (`4.527,80 ms`). (`verify-nsis-upgrade.mjs` ditunda ke preflight P1 karena `7za.exe` ada di cache `electron-builder`.)
  - Smoke EXE `900` dtk (`CHARISNA_PACKAGED`, `%TEMP%\charisna-soak-pairing-u2xlSa` port `57274`, `PID 12892`): `PASS`, `runtimeProof.mode="packaged-electron"`, `matchExe=True`, `matchAsar=True`, `15/15` sampel valid, `homeHttpStatus: 200`, `homeAssetHttpStatus: 200`, `restarts: 0`, `violations: 0`, `providerSendCalls: 0`, SQLite `ok / 0 FK`, RSS `60.968.960 / 62.166.084 / 63.385.600 B`, CPU rata-rata `0,0534%`.
- **PASS — Phase 6 Targeted Packaged Soak 2 Jam Pairing-Only + 2 Jam Normal Mock:**
  - **6A Pairing-Only (`7.200,0187 dtk`, `CHARISNA_PACKAGED`, port `58029`, `PID 15600`):** `120/120` sampel valid, interval `60.000 ms`, HTTP `200/200/200`, `restarts: 0`, `violations: 0`, **`providerSendCalls: 0`**, `queue.waiting=1`, `homestayQueue.waiting=1`, `sent=0`, `missed=0`, `duplicateOccurrences=0`, `uncertain=0`, CPU min/mean/max `0% / 0,0256% / 0,7984%`, RSS min/mean/max `58.195.968 / 60.685.073 / 62.660.608 B`, DB `+4.120 B`, log `+0 B`, disk bebas `35,24 GiB`, SQLite `ok / 0 FK`. *(Run pengulangan `4rWoj1` `PID 15624` juga lulus `7.200,008 dtk`, `120/120`, `0` restart, `providerSendCalls=0`, `ok / 0 FK`.)*
  - **6B Normal Mock (`7.200,0181 dtk`, `CHARISNA_PACKAGED`, port `64032`, `PID 10452`):** `120/120` sampel valid, interval `60.000 ms`, HTTP `200/200/200`, `restarts: 0`, **`sent: 4`**, **`providerSendCalls: 4`**, `queuedOccurrences: 4`, `waiting: 0`, `missed: 0`, `duplicateOccurrences: 0`, `uncertain: 0`, CPU min/mean/max `0% / 0,0520% / 1,4997%`, RSS min/mean/max `58.376.192 / 62.724.335 / 66.592.768 B`, DB `+135.960 B`, log `+0 B`, disk bebas `35,23 GiB`, SQLite `ok / 0 FK`.
  - Bukti soak 24 jam lama tetap di `f8f213f1`; Phase 7 dan rilis RC.1 tetap `HOLD`.


