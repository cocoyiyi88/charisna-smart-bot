# CODEX LAPTOP → CODEX PC HANDOVER REPORT

## A. Project Identity

- **Tanggal & Waktu Laporan:** 10 Desember 2026, 05.00 WIB (sesi Antigravity pada Remote Cloud Linux VM untuk Phase 3 hardening & instrumentasi Phase 6; eksekusi host Windows tetap berada pada `D:\Charisna Smart Bot`).
- **Aplikasi & Kandidat:** Charisna Smart Bot `1.0.0-rc.1` (pre-release publik terakhir `v1.0.0-beta.2`; RC.1 & Stable ditahan).
- **Repositori & Branch:** Private `https://github.com/cocoyiyi88/charisna-smart-bot`, branch `develop` (`main` tetap di `a8058fe`).
- **Riwayat Commit Terbaru di `develop`:**
  - Starting checkpoint: `93bbf702dd389c19cfb6c8dcafd631d48e86de3b`
  - Implementasi pairing-only: `d5583ad52968ee7274ee6b483326188c0e37e3e8`
  - Handover sebelumnya: `9799a8df0f02baa0832978936f452f54cca62210`
  - Hardening Phase 3 & instrumentasi Phase 6: `3542159d5490e211837c7b4623b31e79b9ea134a` (SHA commit dokumentasi ini terlihat di [branch develop](https://github.com/cocoyiyi88/charisna-smart-bot/tree/develop)).
- **Keputusan Review PC:** Conditional approval terhadap desain fail-closed `pairing-only`; penautan WhatsApp nyata **BELUM** disetujui sebelum seluruh gerbang Windows (Phase 1, 2, 4, 5, 6) serta keamanan & jaringan lulus.

## B. Status Phase 1–8 & Ringkasan Perubahan

- **Phase 1 — Lingkungan Windows (`BLOCKED` pada Cloud VM / `PENDING` pada laptop Windows):** Validasi lokal Node.js, npm, Electron Builder, PowerShell, Git, instalasi Tailscale, worker/watchdog aktif, dan SQLite produksi wajib dijalankan langsung di laptop Windows `D:\Charisna Smart Bot`.
- **Phase 2 — Tailscale & Akses Perangkat Fisik (`BLOCKED` pada Cloud VM / `PENDING` pada laptop Windows):**
  - Verifikasi PC (10 Des 2026 04.32 WIB) lulus untuk `https://csb-server.tail139a83.ts.net` (`100.87.147.39`, browser HTTPS, sesi Owner, skema 4, uptime 110 menit, RAM 62 MiB, CPU 0,0%, disk 35,2 GiB; `curl` Windows mencatat `CRYPT_E_REVOCATION_OFFLINE`, validasi TLS tidak dimatikan).
  - Diagnostik runtime `tailscale-ipn.exe`, `ForceDaemon`, `Health`, `StateStoreHealth`, pemulihan non-destruktif klien utama dari `NoState`, ekstraksi URL Serve lama (`tailscale serve status`), serta uji fisik Infinix Note 40 Pro+ & Huawei MatePad SE 11 masih `PENDING` pada laptop server & perangkat fisik.
- **Phase 3 — Pairing-Only Security Hardening (`PASS` pada source & uji terisolasi):**
  - `server/whatsapp.mjs`: Seluruh pemanggilan `socket.sendMessage` melewati `sendGuarded()` + `assertSendAllowed()`, default `deliveryMode='pairing'`. Saat socket dibuat dalam mode `pairing`, `socket.sendMessage` dan `socket.relayMessage` langsung ditimpa oleh wrapper penolak `PAIRING_ONLY_BLOCKED`. `provider.sendCalls` hanya bertambah di `sendGuarded()`. Handler `messages.upsert` (perintah & foto) diblokir total pada baris pertama, sementara QR pairing, `creds.update`, `listGroups()`, dan reconnect aman tanpa beralih ke `live`.
  - `server/mock.mjs`: Menambahkan `sendCalls` yang hanya bertambah saat mode normal mengirim.
  - `server/scheduler.mjs` & `server/index.mjs`: `fillQueue(..., { notBefore })` di mode `whatsapp` live menerima `workerStartedAt` sehingga jadwal yang terlewat selama mode pairing (termasuk <60 detik sebelum live) ditandai `missed` dan dimajukan ke jadwal mendatang tanpa burst pengiriman massal.
  - `scripts/tailscale-bridge.mjs` & `server/index.mjs`: Bridge selalu menyuntikkan header `x-charisna-proxy: tailscale-bridge`. `handle()` menetapkan `effectiveLocal = local && !hasProxyHeaders` (memeriksa `X-Charisna-Proxy`, `X-Forwarded-For`, `X-Forwarded-Host`, `X-Forwarded-Proto`, `Forwarded`, `Tailscale-User-Login`) dan `/api/health` kini ikut menolak akses non-lokal dengan HTTP 403 (bersama `/api/connect`, `/api/setup`, `/api/backup/restore`, `/api/system/maintenance`).
  - `server/runtime.cjs`: Default saat env hilang tetap fail-closed (`provider: 'disabled'`, `sendAllowed: false`); nilai `CHARISNA_REAL_WHATSAPP` selain `0`, `pairing`, `1` gagal saat startup.
- **Audit Jalur Pengiriman & Protokol Keluar (`rg -n "relayMessage|sendMessage|sendReceipt|readMessages" server/ desktop/ client/ scripts/`):**
  - `server/whatsapp.mjs:29` (`sendGuarded` -> satu-satunya pemanggilan `targetSocket.sendMessage` di repo), `server/whatsapp.mjs:52-53` (penimpaan `socket.sendMessage` & `socket.relayMessage` di mode pairing), `server/whatsapp.mjs:55-88` (blokir `messages.upsert`), `server/scheduler.mjs` (`fillQueue` + `deliver`), `server/homestay.mjs` (`homestayDue` + `deliverHomestay` + `routeCommand`), `server/mock.mjs` (`send`), `server/index.mjs` (interval worker + guard `/api/connect`), `scripts/tailscale-bridge.mjs` (allowlist endpoint + header proxy). Tidak ditemukan `relayMessage`, `sendReceipt`, atau `readMessages` di kode aplikasi.

## C. Data, Backup & Rollback

- Database produksi (`%LOCALAPPDATA%\CharisnaSmartBot\charisna.sqlite`, skema 4, 155.648 byte, 3 snapshot skema 4) serta bukti soak 24 jam lama pada `f8f213f1` tetap tidak disentuh di laptop produksi.
- Status backup & rollback sebelum upgrade (`Phase 7`): `PENDING` verifikasi ulang langsung di laptop Windows pada jendela upgrade setelah Phase 1–6 lulus dan Owner memberi persetujuan.

## D. Testing & Verification

| Pemeriksaan | Status | Bukti |
| --- | --- | --- |
| Lint, Typecheck, Build (`npm run lint`, `typecheck`, `build`) | PASS | Selesai kode 0 di sandbox Linux (`dist/` 538 ms) |
| Regresi Node.js (`npm test`) | PASS (Linux) / PENDING (Windows PS) | 31 subtest: **30 PASS, 0 FAIL, 1 SKIPPED** (`test/update-verifier.test.mjs` khusus PowerShell Windows). Mencakup 12+ skenario `test/pairing-only.test.mjs` (termasuk `relayMessage`/`sendMessage`, spoofing proxy header, transisi `notBefore`, default env kosong) & hardening `test/tailscale-bridge.test.mjs` |
| Go `tsnet-host` test (`go test -count=1 -v ./...`) | PASS | `TestBridgeProxyPreservesServeIdentityAndOrigin` lulus (`0.020s`) |
| Audit npm runtime (`npm audit --omit=dev`) | PASS | 0 kerentanan runtime |
| Audit npm penuh (`npm audit`) | FAIL | 11 temuan moderat tooling build (`electron-builder`, `glob`, `minimatch`, `rimraf`, `temp`). `npm audit fix --force` tidak dijalankan |
| Smoke soak 15s + validasi metrik Phase 6 (`scripts/soak-pairing.mjs` & `scripts/soak-mock.mjs`) | PASS (smoke) | Pairing-only: `complete: true`, 8 sampel, 0 gagal, 0 restart, 0 pelanggaran, `providerSendCalls: 0`, `queue` & `homestay_queue` utuh `waiting=1`, `databaseIntegrity: ok / 0 FK`. Mock: `complete: true`, 8 sampel, 0 gagal, 0 restart, `providerSendCalls: 4`, `sent: 4`, `missed: 0`, `duplicateOccurrences: 0`, `databaseIntegrity: ok / 0 FK` |
| Phase 4 — Regresi penuh Windows (termasuk `test/update-verifier.test.mjs`) | PENDING | Harus lulus penuh 31/31 di laptop Windows |
| Phase 5 — Packaging (`package:win`), `SHA256SUMS.txt`, smoke EXE 15 menit | PENDING | Belum dibangun di Windows; binary produksi aktif masih `81e2b626` |
| Phase 6 — Soak terarah 2 jam pairing-only + 2 jam mock normal di Windows | PENDING | Wajib dijalankan di Windows (`CHARISNA_SOAK_SECONDS=7200`); perubahan `fillQueue` (`notBefore`) dan `server/index.mjs` memengaruhi loop worker sehingga bila dianggap perubahan scheduler inti oleh reviewer PC, ulangi soak 24 jam sebelum RC.1 (dan wajib soak 24 jam pada executable final sebelum Stable) |
| Phase 2 — Tailscale Windows `NoState`, URL Serve lama, Infinix, MatePad | PENDING | Belum dieksekusi di laptop Windows / perangkat fisik |
| Phase 7 — Upgrade produksi & QR pairing grup `Khusus` | BLOCKED | Menunggu Phase 1–6 lulus & persetujuan pemasangan dari Owner |

## E. Deployment & Release

- **Artefak terpasang saat ini di laptop Windows (`81e2b626`):** EXE `94482764f7eea4c7177befe67568e62d3f52f40fcc50a4a30b2d4777d837c791`, `app.asar` `60d17d83e86f4102ba0fe787492fddd1afb27e7891b9cccf416312bc541a6a2c`, setup installer `97b541655b2216d33fe54dc0780e61cc99bbafbf8a934514682f7513fa297952`.
- **Artefak rollback baseline soak (`f8f213f1`):** installer `deb9505b3730702d3847b20b6a35af2d976a2b8646bf90ae96562960957db8c0`, portable `92fc2f005bf74b641f4c358e5b42e70f81371c57fcb90be3ba00f9e3aea54c52`.
- **Host `csb-tsnet-host.exe`:** `c8c31b435dd5375a6796041945c770ec9d511d8bf7d130e03931d4062de1acdc`.
- **Artefak build baru (`3542159d`):** `NOT BUILT YET` — harus dibangun di laptop Windows melalui `npm.cmd run package:win` (Phase 5).

## F. Outstanding Release Gates & Owner Actions

- **Release Gates Tersisa:** (1) Diagnostik & pemulihan Tailscale Windows utama dari `NoState`, (2) Verifikasi PC atas URL Serve lama, (3) Akses fisik Infinix Note 40 Pro+ & Huawei MatePad SE 11, (4) Regresi Windows penuh 31/31 tanpa skip, (5) Build `package:win` + `SHA256SUMS.txt` + smoke EXE 15 menit, (6) Soak terarah 2 jam pairing-only + 2 jam mock normal (+ evaluasi soak 24 jam untuk `notBefore`/RC.1 dan wajib untuk Stable), (7) Persetujuan Owner upgrade & backup produksi, (8) QR pairing terkontrol & sinkronisasi grup `Khusus` dengan nol pengiriman nyata.
- **Tindakan Owner:** Jalankan sesi agen lokal (atau PowerShell diagnostik) di laptop Windows `D:\Charisna Smart Bot` untuk Phase 1–2 & Phase 4–6, uji Infinix/MatePad setelah jaringan pulih, setujui pemasangan build baru setelah Phase 5–6 lulus, dan pindai QR di `http://127.0.0.1:4317` hanya setelah mode `Pairing Only — Pengiriman Diblokir` terkonfirmasi aktif.

## G. Ready-to-Copy Continuation Prompts

### A. Prompt untuk Codex PC / Shion (Independent Review)

> Lakukan review independen terhadap update hardening Phase 3 dan instrumentasi Phase 6 pada Charisna Smart Bot (branch develop, commit fungsional terbaru 3542159d5490e211837c7b4623b31e79b9ea134a, melanjutkan d5583ad5 dan 93bbf702). Karena repo private tidak dapat diakses dari PC, gunakan ringkasan fakta terverifikasi berikut:
>
> 1. Hardening Phase 3 (3542159d): server/whatsapp.mjs menimpa socket.sendMessage dan socket.relayMessage dengan guard PAIRING_ONLY_BLOCKED saat mode pairing serta menambah counter provider.sendCalls yang hanya bertambah di sendGuarded(). Audit statis (relayMessage|sendMessage|sendReceipt|readMessages) bersih. scripts/tailscale-bridge.mjs menambahkan header x-charisna-proxy: tailscale-bridge; server/index.mjs menetapkan effectiveLocal = local && !hasProxyHeaders dan memblokir /api/health, /api/connect, /api/setup, /api/backup/restore, /api/system/maintenance dengan HTTP 403 bila ada header proxy/identitas jarak jauh. server/scheduler.mjs menambah options.notBefore (workerStartedAt pada mode live whatsapp) agar jadwal yang terlewat selama pairing ditandai missed dan tidak burst saat live dinyalakan.
> 2. Instrumentasi & verifikasi sandbox Linux: scripts/soak-pairing.mjs & scripts/soak-mock.mjs kini mencatat heartbeat, providerSendCalls, dan databaseIntegrity (PRAGMA integrity_check + foreign_key_check). Uji Linux lulus: lint, typecheck, build, go test (0.020s), npm audit --omit=dev (0 vulns runtime), npm test 30/31 PASS (0 FAIL, 1 SKIPPED khusus PowerShell Windows test/update-verifier.test.mjs), serta smoke soak 15s kedua skrip (pairing providerSendCalls=0, integrity ok, 0 FK violations; mock providerSendCalls=4, sent=4, integrity ok).
> 3. Status Windows: Phase 1, 2 (Tailscale NoState & URL Serve lama), 4 (tes PowerShell 31/31), 5 (package:win + smoke EXE 15 menit), 6 (soak terarah 2 jam pairing-only + 2 jam mock normal), dan 7 (upgrade & pairing) belum dijalankan karena sesi sebelumnya berjalan di Cloud Linux VM.
>
> Mohon putuskan: (a) apakah perubahan options.notBefore pada fillQueue (server/scheduler.mjs) dan guard proxy di server/index.mjs mengharuskan soak 24 jam penuh diulang sebelum tag v1.0.0-rc.1 (setelah soak terarah 2+2 jam lulus), atau cukup sebelum Stable; (b) catat pemeriksaan tambahan untuk Phase 1–2 setelah Owner menyerahkan URL Serve lama dari laptop.

### B. Prompt untuk Agen di Laptop Windows (`D:\Charisna Smart Bot`)

> Lanjutkan validasi Windows dan release gate Charisna Smart Bot v1.0.0-rc.1 langsung di laptop Windows D:\Charisna Smart Bot (branch develop, commit 3542159d5490e211837c7b4623b31e79b9ea134a + commit handover terbaru). Baca docs/CODEX_HANDOVER.md dan respon dalam bahasa Indonesia.
>
> 1. Sinkronkan Git secara aman: cek git status (jangan hapus kerja lokal), git pull --ff-only origin develop.
> 2. Phase 1 & 2 (Lingkungan & Tailscale): validasi Node.js, npm, Electron Builder, PowerShell, Git, SQLite produksi (%LOCALAPPDATA%\CharisnaSmartBot\charisna.sqlite), worker 4317, watchdog, dan bridge 4319. Diagnostik Tailscale NoState (tailscale-ipn.exe, ForceDaemon, Health, StateStoreHealth, tailscale status --json), pulihkan GUI/unattended bila perlu tanpa logout/reset identitas/reset Serve/Funnel. Catat tailscale serve status dan berikan URL Serve lama ke Codex PC. Uji juga akses fisik Infinix Note 40 Pro+ dan Huawei MatePad SE 11.
> 3. Phase 4 (Regresi Windows Penuh): jalankan npm.cmd run lint, npm.cmd run typecheck, npm.cmd run build, npm.cmd test (wajib 31/31 PASS tanpa ada yang di-skip, termasuk PowerShell test/update-verifier.test.mjs), go test ./... di scripts/tsnet-host, dan npm.cmd audit --omit=dev.
> 4. Phase 5 (Packaging & Smoke 15 Menit): jalankan npm.cmd run package:win (pertahankan salinan artefak lama untuk rollback), buat SHA256SUMS.txt, verifikasi lewat scripts/Verify-ReleaseAssets.ps1, lalu jalankan smoke test executable baru minimal 15 menit pada profil terisolasi.
> 5. Phase 6 (Soak Terarah 2+2 Jam): jalankan pada folder terisolasi CHARISNA_SOAK_SECONDS=7200 node scripts/soak-pairing.mjs dan CHARISNA_SOAK_SECONDS=7200 node scripts/soak-mock.mjs, catat seluruh metrik (durasi, sampel, PID, restart, CPU, RAM, disk, heartbeat, integrity_check/FK, queue state, providerSendCalls). Pertahankan bukti soak 24 jam lama pada f8f213f1 dan evaluasi apakah soak 24 jam ulang diperlukan sebelum RC.1.
> 6. Phase 7 (Upgrade & Pairing Terkendali): hanya setelah Phase 1–6 lulus, backup SQLite terverifikasi, dan Owner menyetujui pemasangan build baru: pasang kandidat, pastikan dashboard menampilkan "Pairing Only — Pengiriman Diblokir" pada CHARISNA_REAL_WHATSAPP=pairing, pandu Owner memindai QR lewat http://127.0.0.1:4317 untuk sinkronisasi grup Khusus dengan nol pesan terkirim. Perbarui docs/CODEX_HANDOVER.md sebelum selesai dan tahan rilis RC.1/Stable hingga seluruh gerbang terpenuhi.
