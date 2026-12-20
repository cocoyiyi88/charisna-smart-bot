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
  - **Infinix Note 40 Pro+ (`PASS` akses HTTPS) & Huawei MatePad SE 11 (`PENDING` / `NOT TESTED`):** Owner mengonfirmasi **Infinix Note 40 Pro+ berhasil membuka `https://csb-server.tail139a83.ts.net`** setelah menyelaraskan akun tailnet dan mematikan Private DNS/Secure DNS (`Use Tailscale DNS = ON`). Pengambilan `tailscale status --json` peer laptop, uji login/refresh/putus-VPN Infinix, serta uji fisik Huawei MatePad SE 11 tetap `PENDING`.
- **PASS — Phase 5 Windows Packaging & Smoke EXE 15 Menit (`release\rc.1-pairing-candidate`):**
  - Electron `45.6.1`, `electron-builder` `26.18.1`, status **UNSIGNED** Windows x64 (`BUILD_HEAD=34b11d47`, `TIMESTAMP=2026-12-10 12:24:57 WIB`).
  - SHA-256 manifest (`Verify-ReleaseAssets.ps1` -> `Verified: True`): `Charisna-Smart-Bot-Setup.exe` `fb8f354786e5f2c762beebb566e3467742b015615831a1f8e259063ff28ac42a`, `Charisna-Smart-Bot-Portable.exe` `08cbacfd769676651a7f4e26c90d6d31aff70cc4f246284155b48c05b47ef419`, `win-unpacked\Charisna Smart Bot.exe` `96d577cb31216d362664b7f5af05612c1aeaf59c2533febdd6f9326b01890ff1`, `resources\app.asar` `74d6e27c79b2a790cd6e30fd8b634de09f48ba91ca64cc1f23ba0fc9484f7556`.
  - `node --test test/http.test.mjs` (`CHARISNA_PACKAGED`): `PASS` (`4.527,80 ms`).
  - `scripts/verify-nsis-upgrade.mjs` (memakai `7za.exe` dari cache `electron-builder` terhadap `rc.1-startup-installer` -> kandidat `fb8f3547...`): **`PASS`** (`original login, group, reminder, fixture session, schema 4, provider paused`).
  - Smoke EXE `900` dtk (`CHARISNA_PACKAGED`, `%TEMP%\charisna-soak-pairing-u2xlSa` port `57274`, `PID 12892`): `PASS`, `runtimeProof.mode="packaged-electron"`, `matchExe=True`, `matchAsar=True`, `15/15` sampel valid, `homeHttpStatus: 200`, `homeAssetHttpStatus: 200`, `restarts: 0`, `violations: 0`, `providerSendCalls: 0`, SQLite `ok / 0 FK`, RSS `60.968.960 / 62.166.084 / 63.385.600 B`, CPU rata-rata `0,0534%`.
- **PASS — Phase 6 Targeted Packaged Soak 2 Jam Pairing-Only + 2 Jam Normal Mock:**
  - **6A Pairing-Only (`7.200,0187 dtk`, `CHARISNA_PACKAGED`, port `58029`, `PID 15600`):** `120/120` sampel valid, interval `60.000 ms`, HTTP `200/200/200`, `restarts: 0`, `violations: 0`, **`providerSendCalls: 0`**, `queue.waiting=1`, `homestayQueue.waiting=1`, `sent=0`, `missed=0`, `duplicateOccurrences=0`, `uncertain=0`, CPU min/mean/max `0% / 0,0256% / 0,7984%`, RSS min/mean/max `58.195.968 / 60.685.073 / 62.660.608 B`, DB `+4.120 B`, log `+0 B`, disk bebas `35,24 GiB`, SQLite `ok / 0 FK`. *(Run pengulangan `4rWoj1` `PID 15624` juga lulus `7.200,008 dtk`, `120/120`, `0` restart, `providerSendCalls=0`, `ok / 0 FK`.)*
  - **6B Normal Mock (`7.200,0181 dtk`, `CHARISNA_PACKAGED`, port `64032`, `PID 10452`):** `120/120` sampel valid, interval `60.000 ms`, HTTP `200/200/200`, `restarts: 0`, **`sent: 4`**, **`providerSendCalls: 4`**, `queuedOccurrences: 4`, `waiting: 0`, `missed: 0`, `duplicateOccurrences: 0`, `uncertain: 0`, CPU min/mean/max `0% / 0,0520% / 1,4997%`, RSS min/mean/max `58.376.192 / 62.724.335 / 66.592.768 B`, DB `+135.960 B`, log `+0 B`, disk bebas `35,23 GiB`, SQLite `ok / 0 FK`.
- **PASS — Preflight P1 Pra-Phase-7 (10 Desember 2026, 21.43 WIB):** Worker produksi tetap utuh (`PID 9056`, `heartbeat: 1796913758750`, `ready: true`), nol proses soak tersisa, kedua bukti `soak-evidence` valid `Complete=True`, snapshot backup produksi via Online Backup API (`charisna-pre-phase7-20261210-214307.sqlite`) lulus `schema: 4`, `integrity: ok`, `fkViolations: 0`, dan checksum aktif (`94482764...` / `60d17d83...`) tercatat. Bukti soak 24 jam lama tetap di `f8f213f1`; Phase 7 dan rilis RC.1 tetap `HOLD` menunggu verifikasi login/peer Infinix + MatePad SE 11, sign-off PC, dan izin pemasangan Owner.



## Phase 8 — Observasi produksi pairing-only

Pemeriksaan 11 Desember 2026 meluluskan hash terpasang, worker tunggal, watchdog, bridge, HTTPS, Hermes, SQLite aktif dan dua backup serta hash rollback. Lint dan 34 tes lulus. Freeze aplikasi dipertahankan.

Observasi mulai pukul 00.20.32 WIB dengan target 1.441 sampel dan durasi 24 jam. Pada sampel awal, WhatsApp connected, pengiriman 0, antrean kosong, satu grup aktif, HTTP 200, CPU 0% dan RSS 121,9 MiB. Hasil 24 jam masih PENDING. Cue crash memerlukan korelasi log Windows dan tidak disimpulkan hanya dari perubahan PID. Infinix PASS berdasarkan Owner, Huawei PENDING.

### Checkpoint review sementara Phase 8

11 Desember 2026 pukul 01.34 WIB. Task tetap Running. File mentah berisi 75 sampel valid, 0 gagal, tick 0–74 tanpa celah, durasi antarsampel ujung 4.440,006 detik dan gap maksimum 60,023 detik. PID 16240 tetap, tidak ditemukan event crash Charisna pada Event Log Application yang diperiksa, uptime meningkat dan timestamp reconnect sama. CPU rata-rata 0,073% (puncak 1,546%), RSS 119,8–122,6 MiB, usia heartbeat maksimum 1.977 ms dengan satu nilai −1 ms dari pengambilan waktu sebelum probe. Pertumbuhan SQLite, WAL dan log aktif 0 byte. HTTPS 200, WhatsApp connected, dua antrean kosong, satu grup aktif dan providerSendCalls 0 pada semua sampel. EXE dan app.asar cocok. Ringkasan akhir dan integritas akhir PENDING. Tidak ada restart observer atau perubahan produksi.


### Audit akhir Phase 8 — PASS

Observasi produksi pairing-only berjalan dari 11 Desember 2026 pukul 00.20.31,999 WIB hingga 12 Desember 2026 pukul 00.20.32,150 WIB. Durasi monoton **86.400,149 detik**. Task Scheduler selesai dengan hasil 0. Seluruh 1.441 rekaman mentah direkonsiliasi dengan `summary.json`, termasuk hitungan, sampel ujung, PID, nilai maksimum counter kirim, interval maksimum, dan status insiden.

| Pemeriksaan | Hasil |
| --- | --- |
| Cakupan dan interval | **1.441 valid, 0 gagal**. Tick 0–1.440 berurutan. Nol baris rusak, tick hilang, tick duplikat, atau timestamp duplikat/tidak berurutan. Rentang timestamp sampel 86.399,993 detik, 7 ms di bawah 24 jam karena timestamp sampel pertama tercatat 8 ms setelah awal run. Interval min/rata-rata/P95/maks 59,973/60,000/60,017/60,034 detik. |
| CPU per inti | Min/rata-rata/P95/maks 0%/0,034%/0%/3,864%. |
| RAM worker (RSS) | Min/rata-rata/P95/maks 119,80/131,64/134,75/136,73 MiB. Sampel pertama 121,90 MiB dan terakhir 130,63 MiB. |
| Uptime dan heartbeat | Uptime 679,204–87.078,968 detik, nol regresi. Usia heartbeat min/rata-rata/P95/maks −11/988/1.889/1.995 ms. Enam nilai negatif kecil muncul karena timestamp sampel diambil sebelum probe health. |
| Worker, watchdog, Event Log | PID worker 16240 pada seluruh sampel dan watchdog PID 13480 adalah proses induk. Keduanya mulai sebelum observasi pada 11 Desember pukul 00.09.13 dan 00.09.12 WIB. Tidak ada pergantian PID, restart worker teramati, atau event terkait Charisna pada Application 1000/1001/1002/1026. System 41/1074/6005/6006/6008 tidak mencatat kejadian dalam jendela. Log worker aktif terakhir ditulis sebelum observasi. Empat baris yang menyebut crashpad dan satu baris EADDRINUSE sudah ada sebelum observasi. |
| WhatsApp | Seluruh sampel `connected`. Lima pembukaan ulang koneksi dari perubahan `lastConnected` pada 11 Desember pukul 02.09.19,778, 06.09.06,248, 08.23.17,837, 14.00.41,883, dan 17.33.37,812 WIB. Kelimanya berlangsung pada PID yang sama. Tidak ada event NetworkProfile atau WLAN dalam ±90 detik. Penyebab dan lama jeda belum dapat ditentukan dari bukti ini. |
| Guard, counter, antrean, grup | `providerSendCalls=0` pada 1.441/1.441 sampel, termasuk sebelum/sesudah lima reconnect. Counter berada pada instance provider dan tidak diinisialisasi ulang saat socket reconnect. Uptime dan PID yang sama mendukung satu masa hidup proses, tanpa indikasi reset counter. Guard lolos setiap sampel valid, tidak ada berkas insiden, kedua antrean kosong sepanjang sampel, dan satu grup aktif. |
| HTTPS dan Hermes | Probe TLS tervalidasi memberi HTTP 200 pada 1.441/1.441 sampel. Setelah run, Charisna masih 200 dan HTTPS Hermes tetap memberi 302. Listener 4317, 4319, dan 9119 tetap loopback. |
| SQLite, log, dan disk | Integritas awal dan akhir baik, skema 4, 0 pelanggaran foreign key, Owner ada. DB utama 155.648 byte dan log aktif 1.084 byte tetap. WAL 12.392 → 28.872 byte (+16.480). Ruang bebas volume 34,86 → 32,30 GiB (−2,56 GiB), dengan minimum 31,64 GiB. Penurunan ruang adalah pengukuran seluruh volume. |
| Paket dan bukti pembanding | Hash EXE dan app.asar terpasang cocok dengan kandidat `3542159d5490e211837c7b4623b31e79b9ea134a` dan tiga ringkasan packaged sebelumnya. Smoke 15/15 dan dua soak terisolasi masing-masing 120/120 tetap tersedia. Soak mock lama dari `f8f213f1` tetap memiliki bukti mentah dan ringkasan 1.440 sampel, 48 pengiriman simulasi, dan nol restart. |
| Regresi terisolasi dan pemulihan | Uji guard pairing-only dan observer lulus 8/8 pada pemeriksaan akhir. Backup pra-Phase 7 lulus pemeriksaan integritas SQLite skema 4, tanpa pelanggaran FK. SHA-256 installer rollback cocok. |
| Perangkat dan rilis | Infinix **PASS** berdasarkan Owner. Huawei **PENDING**. RC.1 dan Stable **HOLD**. |

Sampling satu menit membatasi pengukuran jeda koneksi dan kejadian singkat di antara probe. Security Event Log tidak dapat dibaca pada sesi ini, Sysmon tidak tersedia, dan riwayat Task Scheduler Operational nonaktif. Kesimpulan stabilitas menggunakan PID, waktu mulai proses, uptime, watchdog, dan log Application/System yang tersedia. Observasi ini mencakup pairing-only dan melengkapi bukti Phase 1–7. Soak final kandidat Stable dan verifikasi perangkat tersisa masih terbuka.

Bukti asli di `%LOCALAPPDATA%/CharisnaSmartBot-Remote/phase8-20261211-001943`. Folder dengan akhiran `-review` berisi `summary.json` tersanitasi, `samples.sanitized.jsonl`, `final-reconciliation.json`, `verification.json`, dan `windows-correlation.json`. SHA-256 ekspor ringkasan `cd8cf28cbde00220fa52febbde15f4fbca0c7da5e31c0053a845f6a695df578b`. SHA-256 ekspor sampel `d8dd044132d55f8d0c0dee68b4d570b7c260a702efa458e556cba3eb7a52eab1`.

## Audit ulang pra-live & QA penuh — PASS (12 Desember 2026, 07.35 WIB)

- **Audit ZIP bukti privat Phase 8 (`PASS`):** `Charisna-Smart-Bot-Phase8-Private-Evidence.zip` cocok SHA-256 `d54032e9cb58d69bddca5f8e0f0b4ef3e478884c2dbf696b93848b42eef8afd1`, seluruh 5 berkas cocok `SHA256SUMS.txt`, dan rekonsiliasi independen 1.441 sampel (`tick` 0..1440) mengonfirmasi `0` gagal, `0` regresi uptime, `0` non-200 HTTPS, `0` non-connected WhatsApp, `5` transisi `lastConnected` pada PID `16240`, antrean kosong, dan `providerSendCalls=0`.
- **QA penuh (`PASS`):** `git diff --exit-code 3542159..HEAD -- server/ desktop/ client/ package.json electron-builder.yml` exit `0`; `npm.cmd run lint`, `typecheck`, `build` (`185 ms`) exit `0`; `npm.cmd test` **`34/34 PASS, 0 FAIL, 0 SKIPPED`** (`13.581,89 ms`); `npm.cmd audit --omit=dev` `0 vulnerabilities` (`npm.cmd audit` penuh: 11 moderat dev/build-tooling); `Verify-ReleaseAssets.ps1` `Verified: True`; hash EXE (`96d577cb...`) & `app.asar` (`74d6e27c...`) terpasang cocok kandidat; `node --test test/http.test.mjs` (`CHARISNA_PACKAGED`) **`1/1 PASS`**; `scripts/verify-nsis-upgrade.mjs` **`PASS`** dua arah (upgrade dan rollback).
- **Backup pra-live & operasional Windows (`PASS`):** Snapshot SQLite Online Backup API `release/pre-live-backup-local/charisna-pre-live-20261212-073433.sqlite` (SHA-256 `3fbfc5550fa3ff2e69b4a1913a2de05d00f5ae0057b02566ece07ad6de217e0c`) lulus `schema=4`, `integrity=ok`, `fk=0`, `activeGroups=1`, `activeReminders=0`, antrean kosong. Runtime produksi pairing-only PID `16240` (watchdog `13480`), HTTPS `200`, Hermes `302`, startup Run, Task Scheduler, dan Tailscale `Running` (`ForceDaemon=true`) terkonfirmasi sehat. Validasi WhatsApp live dan reboot terencana menunggu sesi otentikasi/fisik Owner.

## Phase 9A Tahap 1–6 — Aktivasi Live Mode (`PASS`, 12 Desember 2026, 07.43 WIB)

- **Preflight & transisi (`PASS`):** Backup pra-live `3fbfc555...` terverifikasi cocok, `whatsapp\creds.json` ada, hanya grup `Khusus` aktif (`reminders=0`, `queue=0`, `homestay_queue=0`). Setelah penghentian worker `pairing` (`16240`) secara bersih, `CHARISNA_REAL_WHATSAPP=1` disimpan pada scope `User` dan aplikasi diluncurkan dengan `--startup-minimized` (Desktop `5952` → Watchdog `13656` → Worker `3676`).
- **Verifikasi runtime (`PASS`):** `http://127.0.0.1:4317/api/health` melaporkan `pid=3676`, `ready=true`, `provider="whatsapp"`, `pairingOnly=false`, `sendAllowed=true`. `https://csb-server.tail139a83.ts.net/api/session` mengembalikan HTTP `200`, Hermes `http://127.0.0.1:9119/` tetap HTTP `302`, Task Bridge/Host `Running`, dan SQLite tetap `schema=4`, `integrity=ok`, `fk=0` tanpa burst (`0` antrean). Uji pesan/perintah/lampiran bertahap di grup `Khusus` (butir 7–10) menunggu login dashboard dan pesan uji Owner.

## Pembaruan UI Peserta Homestay & Upgrade Live (`PASS`, 12 Desember 2026, 08.05 WIB)

- **Perubahan & QA (`PASS`):** Menambahkan daftar `homestay[].members` dari `/api/dashboard` serta tampilan nomor/JID dan nama grup di form maupun daftar modul `client/homestay.tsx` (`test/http.test.mjs` diperbarui). `npm.cmd run lint`, `typecheck`, `build` (`191 ms`), `npm.cmd test` (**`34/34 PASS, 0 FAIL, 0 SKIPPED`**, `13.005,56 ms`), dan `npm.cmd audit --omit=dev` (0 vulnerabilities) lulus.
- **Packaging & Upgrade/Rollback (`PASS`):** `release/rc.1-homestay-members-candidate` (`Setup` `20450849...`, `Portable` `dc9bdedc...`, EXE `29aa020e...`, `app.asar` `83c92104...`) lulus `Verify-ReleaseAssets.ps1`, `CHARISNA_PACKAGED` `test/http.test.mjs` (`1/1 PASS`), serta `verify-nsis-upgrade.mjs` dua arah dengan `rc.1-pairing-candidate`.
- **Upgrade Produksi (`PASS`):** Backup `charisna-pre-homestay-ui-20261212-080325.sqlite` (`45b58d8d...`, `schema=4`, `integrity=ok`, `fk=0`), installer `/S` exit `0`, hash biner terpasang cocok, worker `7948` (watchdog `13936`, desktop `4300`) aktif dengan `provider="whatsapp"`, `pairingOnly=false`, `sendAllowed=true`, bundle `/assets/index-JW815SZu.js` aktif, HTTPS `200`, Hermes `302`, dan SQLite `ok / 0 FK`.

## Perbaikan Addressing `@lid` / `participantAlt` & Upgrade Live (`PASS`, 12 Desember 2026, 08.16 WIB)

- **Akar masalah & perbaikan (`PASS`):** Baileys `7.1.1` mengirim `key.participant` berupa `@lid` dengan JID nomor pada `key.participantAlt` / `lidMapping` serta pesan yang dapat terbungkus `ephemeralMessage`. `server/whatsapp.mjs`, `server/homestay.mjs`, dan `server/whatsapp-photos.mjs` diperbarui untuk menyelesaikan semua kandidat pengirim secara aman sambil menjaga guard `pairingOnly`/`sendAllowed`.
- **QA & Paket (`PASS`):** `lint`, `typecheck`, `build` (`189 ms`), **`npm.cmd test` 35/35 PASS** (`14.280,63 ms`), `npm.cmd audit --omit=dev` (0 vulnerabilities); kandidat `release/rc.1-lid-fix-candidate` (`Setup` `bcf900fb...`, `Portable` `7f88209f...`, EXE `d8fbcae3...`, `app.asar` `a915b479...`) lulus `Verify-ReleaseAssets.ps1`, `CHARISNA_PACKAGED` `test/http.test.mjs` (`1/1 PASS`), dan `verify-nsis-upgrade.mjs` dua arah.
- **Upgrade Produksi (`PASS`):** Backup `charisna-pre-lid-fix-20261212-081443.sqlite` (`59b6ba08...`, `schema=4`, `integrity=ok`, `fk=0`), installer `/S` exit `0`, biner terpasang cocok, worker `11016` (watchdog `13700`, desktop `4936`) aktif dengan `provider="whatsapp"`, `pairingOnly=false`, `sendAllowed=true`, HTTPS `200`, Hermes `302`, dan SQLite `ok / 0 FK` (`homestayGroups=1`, `homestayMembers=1`).

## Verifikasi v1.1.0 Command Center Edition — PASS (12 Desember 2026, 14.38 WIB)

- **QA & Audit Dependency (`PASS`):** Pada branch `feature/command-center-v1.1` setelah edit final UI: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build` (`500 ms`, chunk *code-splitting*), **`npm.cmd test` `39/39 PASS, 0 FAIL, 0 SKIPPED`** (`18.065,34 ms`, mencakup `trusted-session.test.mjs`, `automations.test.mjs`, dan `notifications-and-monitor.test.mjs`), serta `npm.cmd audit --omit=dev` (`0 vulnerabilities`).
- **E2E Browser Edge Headless CDP (`PASS`):** Setup Owner terisolasi, login dengan opsi `Ingat perangkat ini` (`rememberChecked: true`), penutupan bersih `Browser.close` dan pembukaan ulang Edge memulihkan dashboard `Overview` secara otomatis tanpa memasukkan ulang kata sandi. Pengujian responsif pada `360px`, `390px`, `768px`, `1024px`, `1440px`, dan `1920px` menghasilkan `scrollWidth <= innerWidth` (`noOverflow: true`) dan tombol keluar masuk penuh di layar (`logoutRight=350` di `360px`, `logoutRight=380` di `390px`).
- **Packaging, Packaged Smoke, Upgrade NSIS & Benchmark (`PASS`):**
  - Artefak `release/v1.1.0-command-center` (`unsigned`): `Charisna-Smart-Bot-Setup.exe` (`127.038.161` B, SHA-256 `89f66fd62fd2101cf1cc05eb07594dddc079d10d79c674250ed6fd802ab8e75d`) dan `Charisna-Smart-Bot-Portable.exe` (`114.478.979` B, SHA-256 `aa504db45563abc51a3ba238701c69e8846bbd3f96c9f7563d77ca5e9f25a0e7`), diverifikasi `Verify-ReleaseAssets.ps1` (`PASS`).
  - `CHARISNA_PACKAGED` `node --test test/http.test.mjs`: **`1/1 PASS`** (`16.578,60 ms`).
  - `scripts/verify-nsis-upgrade.mjs` (`rc.1-lid-fix-candidate` -> `v1.1.0-command-center`): **`PASS`** (`original login, group, reminder, fixture session, schema 5, provider paused`).
  - Benchmark worker packaged terisolasi (mode `mock`, PID `16072`, Skema `5`): `workerRss: 67,49 MiB`, OS `WorkingSet64: 67,52 MiB`, `PrivateMemorySize64: 75,57 MiB`, snapshot CPU awal `13,20%` (`0,53s` CPU saat 2,5 dtk uptime); memori renderer Electron tidak diukur terpisah. Produksi live v1.0 (`PID 11016`, `sendAllowed=true`) dikonfirmasi tidak tersentuh.

## Tindak Lanjut Review Independen v1.1 — PASS Temuan 1–4 & Peluncuran Soak 24 Jam (12 Desember 2026, 22.15 WIB)

- **QA Penuh Pasca-Perbaikan (`PASS`, commit freeze `533504eef09783062b76ea7657ebd356e5ce6694`):** `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build` (`470 ms`), `npm.cmd audit --omit=dev` (`0 vulnerabilities`), serta **`npm.cmd test` `42/42 PASS, 0 FAIL, 0 SKIPPED`** (`20.288,45 ms`, mencakup `global-pause.test.mjs`, `automations.test.mjs`, `trusted-session.test.mjs`, `notifications-and-monitor.test.mjs`, dan `migration-rollback.test.mjs`).
- **E2E Edge CDP (`PASS`):** Passwordless reopen ke `Overview` setelah `Browser.close`, opsi `integration_event` & `send_attachment` `disabled` dengan label jelas, tombol `Cabut sesi ini` pada perangkat aktif, dan 0 *horizontal overflow* di `360`, `390`, `768`, `1024`, `1440`, `1920` px (`logoutFits=true`).
- **Kandidat Final `release/v1.1.0-final-candidate` (`unsigned`, `PASS`):**
  - `Charisna-Smart-Bot-Setup.exe` (`127.041.939` B): `fd0be88a43a94d680bd4f1b095eefffa2721c89ceb8178f273974180ff8f6509`
  - `Charisna-Smart-Bot-Portable.exe` (`114.482.082` B): `feb2921a87b4640818a93bfd8b02f4ddd06fdd2b8def84cfd1f49cc7b35e0e87`
  - `win-unpacked\Charisna Smart Bot.exe` (`250.806.784` B): `2345273789671364395e398c7e7e09936bbf0b065ba2ce3b3d4729d57a0be14f`
  - `win-unpacked\resources\app.asar` (`59.620.401` B): `a2b9c2a97caebfab3ee0650b1d0b40982b8bbb5830806934aeea597b496c0892`
  - `Verify-ReleaseAssets.ps1`: **PASS**; `CHARISNA_PACKAGED` `node --test test/http.test.mjs`: **`1/1 PASS`** (`17.666,80 ms`).
- **Migrasi Skema 4→5, Arsip Skema 5, & Rollback v1.0 (`PASS`):** `scripts/verify-nsis-upgrade.mjs` (`rc.1-lid-fix-candidate` ↔ `v1.1.0-final-candidate`) meluluskan `v4Audit={4,ok,0}` → `v5Audit={5,ok,0}`, penolakan aman v1.0 pada DB Skema 5, arsip `recovery/preserved-schema-5.sqlite` via `PRAGMA wal_checkpoint(TRUNCATE)` + Online Backup API, serta rollback ke `before-schema-5-*.sqlite` dengan `rollbackAudit={4,ok,0}` dan preservasi akun/grup/jadwal/antrean/Homestay/creds.
- **Gladi Soak 80s & Soak Final 24 Jam (`IN PROGRESS`):**
  - Gladi 80s packaged (`CHARISNA_SOAK_SECONDS=80`): **`PASS`** (`complete=true`, `26/26`, `unavailableSamples=0`, `restarts=1`, `sessionRotationVerified=true`, `oldCookieRejectedAfterGrace=true`, `plannedRestartVerified=true`, `sent=6`, `missed=0`, `duplicateOccurrences=0`, `wrongTargetCount=0`, `rss` `64,32–67,84 MiB`, CPU rata-rata `0,93%`, SQLite `schema=5, integrity=ok, fk=0`).
  - Task Scheduler `Charisna Smart Bot v1.1 Final Soak 24h` aktif sejak `2026-12-12T15:10:43.787Z` (bukti privat `%LOCALAPPDATA%\CharisnaSmartBot-Remote\v1.1-soak-20261212-221041`, port `56911`). Observasi `tick 0..3` mengonfirmasi rotasi 2-tab, penolakan token lama `401`, pemulihan worker `2000 -> 11032`, `0` missed/duplicate/wrong-target, `stderr.log` `0 B`, dan live v1.0 (`PID 11016`) tetap utuh. Menunggu selesainya 24 jam penuh.

## Phase 9A Live WhatsApp Validation (v1.1.0-final-candidate) & Checkpoint Soak 16,6 Jam — PASS (13 Desember 2026, 14.50 WIB)

- **Upgrade Lokal & Sinkronisasi Bridge (`PASS`):** Produksi memakai biner final `v1.1.0-final-candidate` (`PID 2872`, `EXE` `23452737...`, `app.asar` `a2b9c2a9...`, SQLite Skema `5` `ok/0 FK`, `recovery/before-schema-5-1797145804756.sqlite`). `tailscale-bridge.mjs` pada port `4319` (`PID 18196`) disinkronkan ke SHA-256 `9b3e65b9...`: `https://csb-server.tail139a83.ts.net/api/session` mengembalikan `200`, remote `/api/health` mengembalikan `403`, dan Hermes (`9119`) tetap `302`. Backup pra-uji `charisna-live-v1.1-preflight-20261213-142000.sqlite` (`a8f55a95...`) dan pasca-uji `charisna-post-phase9a-20261213.sqlite` (`ade5b20f...`) terverifikasi `schema=5, integrity=ok, fk=0`.
- **Validasi WhatsApp Live Grup `Khusus` (`PASS`, Terkonfirmasi Owner):**
  - Perintah masuk WhatsApp tercatat (`homestay_commands: 4 → 5`, `providerSendCalls: 0 → 1`).
  - Empat uji kirim outbound via dashboard ke grup tunggal aktif `Khusus`: `[UJI-9A-1]` Teks & variabel WIB (`queue #1 = sent`, `sendCalls 1→2`), `[UJI-9A-2]` Lampiran PNG `uji-foto-charisna.png` (`178` B, `queue #2 = sent`, `sendCalls 2→3`), `[UJI-9A-3]` Lampiran PDF `uji-dokumen-charisna.pdf` (`623` B, `queue #3 = sent`, `sendCalls 3→4`), `[UJI-9A-4]` Tahan `globalPause=true` melewati `due_at` dan live reconnect (`reconnectCount: 0→2`, `sendCalls` tetap `4`) → resume → terkirim tepat 1× (`queue #4 = sent`, `sendCalls 4→5`, `0` duplikasi, `activeReminders=0`, `global_pause='0'`).
  - Owner mengonfirmasi seluruh balasan perintah dan keempat pesan uji diterima utuh pada WhatsApp grup `Khusus`. Catatan: Minggu 13 Des adalah hari libur jadwal Homestay sehingga uji checklist harian (`!tugas`/`!foto`/`!selesai`) menunggu hari kerja terjadwal.
- **Checkpoint Soak 24 Jam (`RUNNING`, pukul 14.48 WIB):** `997/1.441` sampel valid (`tick 0..996`), `unavailableCount=0`, `stderr.log=0 B`, `crossedMidnightWib=true`, `automationRuns={provider_called:68}`, `sent=101`, `missed=0`, `duplicateOccurrences=0`, `wrongTargetCount=0`, `rss=18,37 MiB`, `cpu=0%`. Dijadwalkan selesai penuh pukul `22.10.43 WIB`.

## Jadwal pesan mingguan Homestay — kandidat v1.1.0

- **PASS** lint, typecheck, Vite build dan regresi 44/44 untuk commit aplikasi `850b1dd799738d3eb5d1e3774c4424c9cf087f3d`. Audit dependensi produksi melaporkan nol temuan.
- **PASS** waktu WIB Minggu ke Senin, batas jam yang sudah lewat, dua jadwal pada hari yang sama, simpan dan edit nonaktif, izin grup, aktivasi, jeda, serta preservasi pengingat lama. Pengiriman mock tepat satu kali per occurrence dan menuju dua grup fixture yang benar setelah store dibuka ulang.
- **PASS** Playwright mock pada lebar 360, 768, dan 1.440 piksel. Urutan Senin–Minggu, grup otomatis jika hanya satu yang aktif, form baru kosong, multiline, edit, jeda, aktivasi, pratinjau dan nol kirim saat simpan diperiksa.
- **PASS** smoke HTTP Electron terkemas 1/1. Smoke watchdog 80,005 detik mencatat 26/26 sampel, satu restart terencana, enam pengiriman simulasi, nol gagal/missed/duplikasi/salah sasaran dan SQLite skema 5 `ok` dengan nol FK.
- **PASS** rehearsal payload NSIS lama → kandidat → lama di database mock skema 5. Login Owner, grup, pengingat, checklist, sesi fixture, integritas SQLite, dan draf baru nonaktif tetap utuh. Hash EXE serta app.asar dari installer cocok dengan payload yang diuji. Rehearsal memakai ekstraksi payload.
- **BLOCKED** pemasangan produksi. Soak 24 jam paket sebelumnya masih berjalan dan checkpoint mencatat tick 1.014 unavailable diikuti perubahan PID worker pada tick 1.015. Aturan runner mensyaratkan nol sampel gagal. Backup pra-pasang aktual dan verifikasi HTTPS dari PC pusat setelah pemasangan masih terbuka. RC.1 dan Stable tetap HOLD.

## Tag peserta WhatsApp pada jadwal mingguan Homestay

- **PASS** lint, typecheck, build dan 44/44 regresi pada commit aplikasi `c7249ad03f938b8f0ffd29c3ba607fde352ea74d`.
- **PASS** mock browser untuk isi multiline, jam WIB, dua pilihan tag, pengosongan pilihan saat grup berubah, persistensi edit, dan nol kirim saat menyimpan nonaktif. Dialog lulus pemeriksaan overflow pada lebar 360 piksel.
- **PASS** uji scheduler setelah SQLite dibuka ulang. Stub Baileys menerima teks dan metadata tag untuk peserta yang sah. Peserta luar grup atau yang sudah dihapus disaring dan setiap pengiriman fixture terjadi sekali.
- **PASS** smoke HTTP paket Windows 1/1 dan rehearsal payload NSIS upgrade serta rollback pada skema 5. Kandidat dapat dibuka kembali dengan tag yang tersimpan dan draf tetap nonaktif. Restore diuji melalui HTTP.
- **RUNNING** soak mock 24 jam kandidat tag. Bukti awal cocok dengan hash payload. Verifikasi produksi dan publikasi Stable menunggu hasil akhir.

## Tampilan Homestay di HP

- Reproduksi pada lebar 355 piksel menemukan empat kolom dan tiga keterangan kartu terpotong.
- Build terbaru lulus pemeriksaan Playwright pada 320, 355, 390, 768 dan 1.440 piksel. Pada 355 piksel kartu tersusun dua kolom, teks membungkus, dan editor menampilkan tag tersimpan. Gagal fetch yang disimulasikan menghasilkan pesan bahasa Indonesia dan pulih setelah Muat ulang.
- Payload Windows build `ef34bc474465fc3fbd1b87cf07eb280530d6c136` lulus smoke HTTP. Soak mock Stable untuk payload ini berjalan mulai 20.13 WIB.
