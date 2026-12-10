# CODEX LAPTOP → CODEX PC HANDOVER REPORT

## A. Project Identity & Git Continuity

- **Tanggal & Waktu Laporan:** 10 Desember 2026, 11.00 WIB (konsolidasi eksekusi aktual di laptop Windows `D:\Charisna Smart Bot` oleh Owner + pembaruan skrip & dokumentasi dari Remote Cloud Linux VM).
- **Aplikasi & Kandidat:** Charisna Smart Bot `1.0.0-rc.1` (latest published pre-release `v1.0.0-beta.2`; RC.1 & Stable ditahan).
- **Repositori & Branch:** Private `https://github.com/cocoyiyi88/charisna-smart-bot`, branch aktif `develop` (`main` tetap di `a8058fe`).
- **Riwayat Commit Terbaru di `develop`:**
  - Starting checkpoint: `93bbf702dd389c19cfb6c8dcafd631d48e86de3b`
  - Implementasi pairing-only: `d5583ad52968ee7274ee6b483326188c0e37e3e8`
  - Dokumentasi pairing-only: `9799a8df0f02baa0832978936f452f54cca62210`
  - Hardening Phase 3 & instrumentasi Phase 6: `3542159d5490e211837c7b4623b31e79b9ea134a`
  - Dokumentasi Phase 3/6: `ae1b90c49d242ab2549e2055a0bf9abf785cb493`
  - Dukungan `CHARISNA_PACKAGED` pada skrip smoke/soak: `748594e1f80a9d1082a71e6093616f5f307413d7`
  - Dokumentasi handover ini: commit docs terbaru di `origin/develop` (langsung setelah `748594e1f80a9d1082a71e6093616f5f307413d7`).
- **Status Working Tree:** Bersih di Linux VM (sebelum commit handover) dan bersih di laptop Windows `D:\Charisna Smart Bot` saat `ae1b90c` (`git pull --ff-only origin develop` diperlukan di laptop untuk menarik `748594e1` dan commit handover ini).
- **Tool Terpasang / Dimodifikasi di Laptop (`D:\Charisna Smart Bot`):** Tidak ada software baru yang diinstal. Versi tervalidasi: Node.js `v26.12.1`, npm `12.2.2`, Git `2.53.0.windows.3`, Tailscale `1.104.5-t788384763-gd9218e278`.
- **File yang Diubah di Sesi Ini:** `scripts/soak-pairing.mjs`, `scripts/soak-mock.mjs` (`748594e1`), `docs/CODEX_HANDOVER.md`, `docs/hasil-uji.md`, `PROJECT_STATUS.md`.
- **Keputusan Review PC:** Conditional approval terhadap desain fail-closed `pairing-only`; penautan WhatsApp nyata tetap `BLOCKED` hingga gerbang jaringan (perangkat fisik & Serve), packaging (`Phase 5`), dan soak terarah (`Phase 6`) lulus.

## B. Runtime, Windows Service & Tailscale Diagnosis (Phase 1 & 2)

- **Lingkungan Windows (`Phase 1` — `PASS`):**
  - Electron app aktif (`Charisna Smart Bot` PID `8520`, `8928`, `8936`, `8964`, `9056`, Session 1, start `12/10/2026 02.42.28–02.42.33`).
  - Tepat satu production worker: PID `9056` pada `127.0.0.1:4317` (`Listen` & `Established`); `GET http://127.0.0.1:4317/api/health` -> `{"pid":9056,"heartbeat":1796874601502,"profile":"f28a51a0146f19425a084e96bd86f752b1c46f147119d2a382452348e7a90ebb","ready":true}`.
  - Task Scheduler: `Charisna Smart Bot Tailscale Bridge` (`Running`, PID `5576`, `127.0.0.1:4319` `Listen`/`Established`) dan `Charisna Smart Bot Tailscale Host` (`Running`, `csb-tsnet-host` PID `4680`, Session 1).
- **Windows Service Tailscale:** Service `Tailscale` berstatus `Running`, StartType `Automatic`; proses `tailscaled` berjalan di Session 0 (PID `932` & `12648`).
- **Root Cause `NoState` Klien Tailscale Utama (`PROVEN`):**
  - Pada pemeriksaan awal sebelum pemulihan GUI, `tailscale-ipn.exe` tidak berjalan di Session 1 dan `ForceDaemon` bernilai kosong/false sementara profil tersimpan (`ID: a78c`) tetap utuh di tailnet privat. Akibatnya `tailscaled` di Session 0 jatuh ke profil kosong (`BackendState: NoState`, `SelfOnline: False`, `Health` mengeluhkan tidak terhubung ke coordination server, dan `tailscale serve status` menampilkan `No serve config`).
  - Pemulihan non-destruktif dengan menjalankan `"C:\Program Files\Tailscale\tailscale-ipn.exe"` (tanpa logout/reset identitas/reset Serve/re-enrollment) langsung memulihkan GUI pada Session 1 (PID `13736`, start `10:52:12 AM`).
- **Status Klien Tailscale Utama (`PASS` pemulihan sesi; `PENDING` kunci `--unattended=true`):**
  - `BackendState: Running`, `SelfOnline: True`, `SelfDNSName: desktop-02bq18t.tail139a83.ts.net.`, `MagicDNSSuffix: tail139a83.ts.net`, `Health` bersih (kosong).
  - `ForceDaemon` masih kosong/false sehingga evaluasi & penerapan `tailscale set --unattended=true` masih `PENDING` agar tetap `Running` lintas restart service/reboot meskipun GUI belum aktif.
- **Status Node Khusus `csb-node` (`PASS`):**
  - Beroperasi bersama klien utama: `csb-node.tail139a83.ts.net.`, Tailscale IP `100.94.39.115`, `Online: True`.
  - Dari laptop Windows: `Invoke-RestMethod https://csb-server.tail139a83.ts.net/api/session` mengembalikan `{"mode":"production","setup":false,"signedIn":false,"name":null}`.
  - Peer lain yang terlihat pada tailnet `a78c`: `ZENN-PC` (`zenn-pc.tail139a83.ts.net.`, `100.90.176.110`, `Online: True`).
- **Status Serve Lama & URL Uji (`PASS` pulih utuh; `PENDING` verifikasi PC):**
  - `tailscale serve status`:
    `https://desktop-02bq18t.tail139a83.ts.net (tailnet only)`
    `|-- / proxy http://127.0.0.1:9119`
  - **URL Serve lama untuk uji independen Codex PC:** `https://desktop-02bq18t.tail139a83.ts.net` (uji respons langsung dari laptop & PC masih `PENDING`).
- **Status Perangkat Fisik Android (`FAIL` / `PENDING` untuk Infinix; `NOT TESTED` / `PENDING` untuk MatePad):**
  - **Temuan Kritis:** Pada output `tailscale status --json` (`$st.Peer`) saat klien utama & tailnet `a78c` aktif online, **hanya terdapat dua peer** (`csb-node` dan `ZENN-PC`). **Infinix Note 40 Pro+ maupun Huawei MatePad SE 11 TIDAK terdaftar sebagai peer di tailnet yang sama**, sehingga menjelaskan langsung mengapa Infinix gagal membuka dashboard privat.

## C. Security Hardening (Phase 3 — `PASS` pada Source & Uji Terisolasi)

- `server/runtime.cjs`: Validasi ketat `CHARISNA_REAL_WHATSAPP` (`0`, `pairing`, `1`; kosong = `0`; nilai lain melempar error saat startup), pemisahan hash profil `pairing` & `mock-pairing`, serta `pairingOnly` / `sendAllowed`.
- `server/whatsapp.mjs`: Seluruh `socket.sendMessage` melewati `sendGuarded()` + `assertSendAllowed()` (`PAIRING_ONLY_BLOCKED`, default `deliveryMode='pairing'`). Saat socket dibuat pada mode `pairing`, `socket.sendMessage` dan `socket.relayMessage` langsung ditimpa oleh wrapper penolak, `provider.sendCalls` hanya bertambah di `sendGuarded()`, dan handler `messages.upsert` (`!menu`, `!ping`, `!selesai`, `!foto`) diblokir total bahkan setelah reconnect. Audit statis `rg -n "relayMessage|sendMessage|sendReceipt|readMessages" server/ desktop/ client/ scripts/` bersih (satu-satunya panggilan `sendMessage` hanya di `server/whatsapp.mjs:29`).
- `scripts/tailscale-bridge.mjs` & `server/index.mjs`: Bridge selalu menyuntikkan `x-charisna-proxy: tailscale-bridge`; worker menurunkan `effectiveLocal = local && !hasProxyHeaders` (`X-Charisna-Proxy`, `X-Forwarded-For`, `X-Forwarded-Host`, `X-Forwarded-Proto`, `Forwarded`, `Tailscale-User-Login`) dan menolak `/api/health`, `/api/connect`, `/api/setup`, `/api/backup/restore`, serta `/api/system/maintenance` dengan HTTP 403 bila berasal dari jarak jauh/proxy.
- `server/scheduler.mjs` & `server/homestay.mjs` & `client/main.tsx`: Guard mode pairing menjaga antrean `waiting` utuh; `fillQueue(..., { notBefore })` di mode live menerima `workerStartedAt` agar jadwal terlewat selama pairing ditandai `missed` tanpa burst massal; UI menampilkan `Pairing Only — Pengiriman Diblokir`.
- `scripts/soak-pairing.mjs` & `scripts/soak-mock.mjs` (`748594e1`): Mendukung `CHARISNA_PACKAGED` untuk menjalankan `Charisna Smart Bot.exe` (`resources/app.asar/server/watchdog.mjs`, `ELECTRON_RUN_AS_NODE=1`, `CHARISNA_WEB`), memverifikasi HTTP 200 halaman HTML dashboard saat startup, dan memastikan exit code gagal bila ada sampel gagal, pelanggaran pairing, `missed`/`duplicateOccurrences`/`uncertain`, atau galat integritas SQLite.

## D. Production Database, Backup & WhatsApp Readiness

- **Integritas SQLite Produksi (`PASS`):** `%LOCALAPPDATA%\CharisnaSmartBot\charisna.sqlite` diperiksa read-only pada Windows laptop: `schema: 4`, `integrity: ok`, `fkViolations: 0`, `activeGroups: 1`, `activeReminders: 0`, `waitingQueue: 0`, `waitingHomestay: 0`.
- **Status Backup & Rollback:** 3 snapshot skema 4 historis dan bukti soak 24 jam lama pada `f8f213f1` tetap dipertahankan utuh di luar perubahan destruktif; verifikasi backup baru & rencana rollback pra-upgrade untuk `Phase 7` berstatus `PENDING` (menunggu Phase 5–6 lulus dan jendela persetujuan Owner).
- **Status WhatsApp Produksi:** `DISCONNECTED` (`BLOCKED` untuk QR pairing nyata hingga Phase 2, 5, 6 lulus dan mode `CHARISNA_REAL_WHATSAPP=pairing` aktif pada kandidat terbaru).
- **Kesiapan Grup `Khusus`:** `PENDING` sinkronisasi ID unik pasca-pairing terkontrol; pengiriman pesan nyata tetap dilarang dan tidak disetujui Owner.

## E. Testing & Verification

| Pemeriksaan | Status | Bukti |
| --- | --- | --- |
| Lint, Typecheck, Build Windows (`D:\Charisna Smart Bot`) | PASS | `npm.cmd run lint`, `typecheck`, `build` lulus (Vite `dist/` 487 ms, `ae1b90c`) |
| Regresi penuh Windows (`npm.cmd test`) | PASS | **31/31 PASS, 0 FAIL, 0 SKIPPED** (`11,59s`), termasuk tes PowerShell `test/update-verifier.test.mjs` (`1386,52 ms`, `ae1b90c`) |
| Regresi & Smoke Soak 15s Linux (`748594e1`) | PASS (Linux) | `lint`, `typecheck`, `build`, `npm test` (30 PASS, 0 FAIL, 1 SKIPPED Windows PS), serta smoke 15s `soak-pairing.mjs` (9 sampel, 0 gagal, 0 pelanggaran, `providerSendCalls: 0`, `queue` & `homestay_queue` utuh `waiting=1`, SQLite `ok / 0 FK`) & `soak-mock.mjs` (9 sampel, 0 gagal, `sent: 4`, `providerSendCalls: 4`, `missed: 0`, `duplicateOccurrences: 0`, SQLite `ok / 0 FK`) |
| Go `tsnet-host` test (`scripts/tsnet-host`) | PASS (Linux) / NOT TESTED (Windows) | Lulus di Linux VM (`0.020s`, source `tsnet-host` tidak berubah sejak `8ea89eb`); di Windows `go.exe` belum ditemukan pada `PATH` standar (`PENDING` cek lokasi instalasi Go) |
| Audit npm runtime (`npm.cmd audit --omit=dev`) | PASS | `0 vulnerabilities` (terverifikasi langsung di Windows) |
| Audit npm penuh (`npm.cmd audit`) | FAIL | `11 moderate` (`0 info/low/high/critical`) pada dependency tooling build (`electron-builder` dkk); `npm audit fix --force` tidak dijalankan |
| Phase 5 — `package:win`, `SHA256SUMS.txt`, smoke EXE 15 menit | PENDING | Belum dibangun dari commit terbaru; harus diarahkan ke subfolder terpisah mis. `release/rc.1-pairing-candidate` agar artefak lama terjaga |
| Phase 6 — Soak terarah 2 jam pairing-only + 2 jam mock normal | PENDING | Menunggu eksekusi Windows (`CHARISNA_SOAK_SECONDS=7200`) dengan kandidat paket terbaru; bukti soak 24 jam lama `f8f213f1` tetap dipertahankan (evaluasi ulang soak 24 jam sebelum RC.1 vs Stable menunggu keputusan PC atas `notBefore`) |
| Phase 7 — Upgrade produksi + QR pairing grup `Khusus` | BLOCKED | Menunggu Phase 2, 5, 6 lulus + backup & persetujuan pemasangan dari Owner |

## F. Build Artifacts & SHA-256 Checksums

- **Inventaris `D:\Charisna Smart Bot\release\`:** Subfolder `beta.2-candidate`, `github-beta.1`, `operational-preview`, `owner-recovery`, `rc-soak`, `rc-soak-retry`, `rc.1-candidate`, `rc.1-roles-candidate`, `rc.1-startup-candidate`, `rc.1-startup-installer`, `v1.0.0`, `v1.0.0-update`, `win-unpacked`, serta berkas root `12/8/2026` (`Charisna-Smart-Bot-Setup.exe`, `Charisna-Smart-Bot-Portable.exe`, `SHA256SUMS.txt`). Seluruhnya wajib dipertahankan untuk rollback dan bukti soak.
- **Artefak produksi aktif saat ini (`81e2b626`):** EXE `94482764f7eea4c7177befe67568e62d3f52f40fcc50a4a30b2d4777d837c791`, `app.asar` `60d17d83e86f4102ba0fe787492fddd1afb27e7891b9cccf416312bc541a6a2c`, setup installer `97b541655b2216d33fe54dc0780e61cc99bbafbf8a934514682f7513fa297952`.
- **Artefak rollback baseline soak 24 jam (`f8f213f1`):** installer `deb9505b3730702d3847b20b6a35af2d976a2b8646bf90ae96562960957db8c0`, portable `92fc2f005bf74b641f4c358e5b42e70f81371c57fcb90be3ba00f9e3aea54c52`.
- **Host `csb-tsnet-host.exe`:** `c8c31b435dd5375a6796041945c770ec9d511d8bf7d130e03931d4062de1acdc`.
- **Kandidat pairing-only (`3542159d` / `748594e1`):** `NOT TESTED / PENDING` pembangunan ke `release\rc.1-pairing-candidate`.

## G. Security, Bugs & Release Gates

- **Bug / Temuan Terbuka:**
  1. `ForceDaemon` pada klien Tailscale utama belum terkunci (`tailscale set --unattended=true` belum dijalankan).
  2. Infinix Note 40 Pro+ dan Huawei MatePad SE 11 belum terdaftar di peer `$st.Peer` tailnet profil `a78c`.
  3. Binary `go.exe` belum ditemukan di `PATH` standar Windows saat tes C1.
  4. `npm.cmd audit` penuh melaporkan 11 temuan moderat pada paket dev/build (`0` pada runtime produksi).
- **Release Gates RC.1:**
  - Bukti soak 24 jam lama (`f8f213f1`): `PASS` historis; soak terarah 2+2 jam kandidat baru: `PENDING`; evaluasi soak 24 jam ulang untuk `notBefore`: `PENDING` keputusan PC.
  - Integritas SQLite produksi (`schema 4`, `ok`, 0 FK): `PASS`.
  - Login Owner lama & satu worker (`4317`) & bridge (`4319`) & `csb-node` HTTPS: `PASS` pada build terpasang; verifikasi pasca-upgrade pairing candidate: `PENDING`.
  - Pemulihan klien utama Tailscale & Serve lama: `PASS` pemulihan sesi & ekstraksi URL; kunci `--unattended=true` & uji PC Serve lama: `PENDING`.
  - Akses fisik Infinix & MatePad: `FAIL` / `PENDING` (absen dari peer tailnet).
  - Regresi Windows penuh 31/31 tanpa skip: `PASS`.
  - Packaging aman (`package:win` + `SHA256SUMS.txt` + smoke 15 menit): `PENDING`.
  - Upgrade produksi, validasi banner `Pairing Only — Pengiriman Diblokir`, QR pairing & sinkronisasi grup `Khusus`: `BLOCKED` (menunggu gate di atas + persetujuan pemasangan Owner).

## H. Actions Requiring Owner Intervention

1. Jalankan Langkah **D1** di PowerShell Admin laptop Windows: tarik `develop` (`git pull --ff-only origin develop`), evaluasi/terapkan `tailscale set --unattended=true`, uji respons lokal HTTPS Serve lama `https://desktop-02bq18t.tail139a83.ts.net` + `https://csb-server.tail139a83.ts.net/api/session`, dan cek lokasi `go.exe`.
2. Jalankan Langkah **D2** pada Infinix Note 40 Pro+ dan Huawei MatePad SE 11: pastikan Tailscale masuk ke akun/tailnet yang sama (profil `a78c`), VPN aktif, perangkat muncul Online di Tailscale Admin Console -> **Machines**, Private DNS Android disetel Off, lalu uji `https://csb-server.tail139a83.ts.net`.
3. Jalankan Langkah **D3** (Phase 5 packaging ke `release\rc.1-pairing-candidate`, manifest `SHA256SUMS.txt`, `Verify-ReleaseAssets.ps1`, smoke EXE 15 menit) dan **D4** (Phase 6 soak terarah 2 jam pairing-only + 2 jam mock normal pada kandidat paket).
4. Setujui jendela pemasangan build baru (Phase 7) **hanya setelah** D1–D4 lulus dan backup SQLite terbaru terverifikasi; jangan pindai QR sebelum dashboard terkonfirmasi menampilkan `Pairing Only — Pengiriman Diblokir`, dan jangan mengirim pesan WhatsApp nyata.

## I. Next Tasks in Priority Order

1. Pull commit terbaru `develop` (`748594e1` + handover ini) di `D:\Charisna Smart Bot`.
2. Selesaikan Tailscale `--unattended=true`, cek respons Serve lama, dan verifikasi peer Infinix & MatePad di konsol/perangkat fisik.
3. Jalankan uji independen Codex PC pada `https://desktop-02bq18t.tail139a83.ts.net` dan konfirmasi keputusan soak 24 jam vs Stable.
4. Bangun kandidat Phase 5 ke `release\rc.1-pairing-candidate`, catat SHA-256, jalankan `Verify-ReleaseAssets.ps1`, `test/http.test.mjs`, dan smoke test EXE 15 menit dengan `CHARISNA_PACKAGED`.
5. Jalankan Phase 6 soak terarah 2+2 jam (`soak-pairing.mjs` & `soak-mock.mjs`) di Windows.
6. Setelah disetujui Owner, lakukan Phase 7 (backup, rollback check, pasang kandidat, cek banner `Pairing Only — Pengiriman Diblokir`, QR scan untuk grup `Khusus` dengan 0 pengiriman nyata).

## J. Ready-to-Copy Continuation Prompts

### A. Prompt untuk Codex PC / Shion (Independent Review)

> Lakukan review independen atas hasil verifikasi Windows aktual Phase 1, 2, dan 4 serta pembaruan runner soak pada Charisna Smart Bot (branch develop, commit aplikasi 3542159d5490e211837c7b4623b31e79b9ea134a, commit skrip smoke/soak terbaru 748594e1f80a9d1082a71e6093616f5f307413d7 + commit handover terbaru). Karena repo private tidak dapat diakses dari PC, gunakan fakta terverifikasi dari laptop Windows berikut:
>
> 1. Phase 1 & 4 Windows (PASS pada D:\Charisna Smart Bot): Node v26.12.1, npm 12.2.2, Git 2.53.0.windows.3; satu worker produksi PID 9056 (127.0.0.1:4317 ready=true), bridge PID 5576 (127.0.0.1:4319), csb-tsnet-host PID 4680; SQLite produksi (%LOCALAPPDATA%\CharisnaSmartBot\charisna.sqlite) schema 4 integrity=ok, fkViolations=0, activeGroups=1, activeReminders=0, waitingQueue=0, waitingHomestay=0. Regresi penuh Windows: npm.cmd run lint, typecheck, build (487 ms), npm.cmd test 31/31 PASS (0 FAIL, 0 SKIPPED termasuk test/update-verifier.test.mjs PowerShell 1386 ms), npm.cmd audit --omit=dev 0 vulnerabilities (full audit 11 moderate dev/build-tooling). Catatan: go.exe tidak ditemukan pada PATH standar Windows (sudah lulus 0.020s di Linux VM, tsnet-host belum berubah).
> 2. Phase 2 Tailscale (PASS pemulihan; temuan kritis Android): Akar masalah NoState terbukti di runtime karena tailscale-ipn.exe tidak berjalan di Session 1 saat ForceDaemon belum aktif. Menjalankan tailscale-ipn.exe secara non-destruktif memulihkan BackendState=Running, SelfOnline=True, desktop-02bq18t.tail139a83.ts.net, Health kosong, serta koeksistensi csb-node (100.94.39.115 Online) dan ZENN-PC (100.90.176.110 Online). Dari laptop, https://csb-server.tail139a83.ts.net/api/session mengembalikan status production normal.
> 3. URL Serve Lama untuk Uji Independen PC: https://desktop-02bq18t.tail139a83.ts.net (tailnet only, |-- / proxy http://127.0.0.1:9119). Mohon verifikasi dari ZENN-PC bahwa URL Serve lama tersebut maupun https://csb-server.tail139a83.ts.net berjalan normal tanpa konflik.
> 4. Temuan Kritis Infinix Note 40 Pro+ & Huawei MatePad SE 11: Output peer tailnet aktif ($st.Peer) hanya berisi csb-node dan ZENN-PC; kedua perangkat Android tersebut belum terdaftar di tailnet ini, sehingga menjadi penyebab langsung kegagalan akses Infinix.
> 5. Runner Smoke/Soak (748594e1): scripts/soak-pairing.mjs dan scripts/soak-mock.mjs kini mendukung CHARISNA_PACKAGED (memakai Charisna Smart Bot.exe + resources/app.asar dengan ELECTRON_RUN_AS_NODE=1 & CHARISNA_WEB) serta memverifikasi dashboard HTML HTTP 200 tanpa mengubah kode aplikasi (server/, desktop/, client/). Lulus smoke 15 detik kedua skrip di sandbox Linux (pairing: 9 sampel, providerSendCalls=0, integrity ok; mock: 9 sampel, sent=4, providerSendCalls=4, missed=0, duplicateOccurrences=0, integrity ok).
>
> Mohon laporan review independen Anda meliputi: (a) hasil uji ZENN-PC atas Serve lama https://desktop-02bq18t.tail139a83.ts.net dan csb-server.tail139a83.ts.net, (b) keputusan apakah perubahan options.notBefore + proxy guard di 3542159d mewajibkan ulang soak 24 jam sebelum RC.1 setelah soak 2+2 jam Phase 6 lulus atau cukup sebelum Stable, dan (c) catatan gate tambahan sebelum pairing nyata Phase 7 disetujui.

### B. Prompt untuk Agen di Laptop Windows (`D:\Charisna Smart Bot`) / Antigravity Lanjutan

> Lanjutkan validasi Windows dan release gate Charisna Smart Bot v1.0.0-rc.1 pada repository D:\Charisna Smart Bot (branch develop, commit aplikasi 3542159d5490e211837c7b4623b31e79b9ea134a, commit skrip soak 748594e1f80a9d1082a71e6093616f5f307413d7 + commit handover terbaru). Baca docs/CODEX_HANDOVER.md dan respon dalam bahasa Indonesia.
>
> 1. Sinkronkan repo lokal secara aman (git status, git pull --ff-only origin develop — jangan reset --hard atau buang perubahan lokal).
> 2. Selesaikan Langkah D1 & D2 (Tailscale & Perangkat Fisik): kunci klien utama dengan tailscale set --unattended=true (verifikasi ForceDaemon=True, BackendState=Running, tailscale serve status tetap menunjuk https://desktop-02bq18t.tail139a83.ts.net -> http://127.0.0.1:9119, csb-node tetap Online, dan tes respons HTTPS lokal), cek lokasi go.exe bila ada untuk menjalankan go test ./... di scripts/tsnet-host, serta verifikasi Infinix Note 40 Pro+ dan Huawei MatePad SE 11 sudah masuk peer tailnet yang sama dan mampu membuka https://csb-server.tail139a83.ts.net.
> 3. Selesaikan Phase 5 (Packaging Aman & Smoke EXE 15 Menit): bangun ke folder terpisah release\rc.1-pairing-candidate (jangan menimpa artefak lama di release\ atau subfolder rollback), buat SHA256SUMS.txt UTF-8 tanpa BOM dan VERIFIED-COMMIT.txt, validasi dengan scripts/Verify-ReleaseAssets.ps1, jalankan test/http.test.mjs & scripts/verify-nsis-upgrade.mjs bila 7za.exe tersedia, lalu jalankan smoke 15 menit terhadap executable paket lewat CHARISNA_PACKAGED dan CHARISNA_SOAK_SECONDS=900 pada scripts/soak-pairing.mjs di folder temp terisolasi.
> 4. Selesaikan Phase 6 (Soak Terarah 2+2 Jam): jalankan CHARISNA_SOAK_SECONDS=7200 untuk scripts/soak-pairing.mjs dan scripts/soak-mock.mjs terhadap kandidat paket pada folder temp terisolasi; catat seluruh metrik (durasi, sampel valid/gagal, PID, restart, CPU, RAM, disk, heartbeat, SQLite integrity/FK, status queue, providerSendCalls). Pertahankan bukti soak 24 jam lama pada f8f213f1 dan terapkan keputusan PC terkait perlu/tidaknya soak 24 jam ulang sebelum RC.1.
> 5. Phase 7 (Hold sampai Phase 1–6 lulus & Owner menyetujui pemasangan): verifikasi backup SQLite produksi dan rencana rollback, catat SHA-256 EXE lama vs baru, pasang kandidat setelah disetujui Owner, pastikan dashboard menampilkan "Pairing Only — Pengiriman Diblokir" pada CHARISNA_REAL_WHATSAPP=pairing, lalu pandu Owner scan QR di http://127.0.0.1:4317 untuk sinkronisasi ID unik grup Khusus dengan nol pengiriman nyata. Perbarui docs/CODEX_HANDOVER.md dan tahan tag v1.0.0-rc.1 maupun Stable hingga seluruh gate terpenuhi.
