# CODEX LAPTOP → CODEX PC HANDOVER REPORT

## A. Project Identity & Git Continuity

- **Tanggal & Waktu Laporan:** 10 Desember 2026, 21.38 WIB (konsolidasi eksekusi aktual Windows Phase 2, Phase 4 `33/33`, Phase 5 packaging + smoke 15 menit, dan Phase 6 packaged soak 2+2 jam pada `D:\Charisna Smart Bot`).
- **Aplikasi & Kandidat:** Charisna Smart Bot `1.0.0-rc.1` (latest published pre-release `v1.0.0-beta.2`; RC.1 & Stable ditahan `HOLD`). Versi terpasang di lockfile: Electron `45.6.1`, `electron-builder` `26.18.1`, `@whiskeysockets/baileys` `7.1.1`.
- **Repositori & Branch:** Private `https://github.com/cocoyiyi88/charisna-smart-bot`, branch aktif `develop` (`main` tetap di `a8058fe`).
- **Identitas Commit Terverifikasi (`develop`):**
  - Starting checkpoint: `93bbf702dd389c19cfb6c8dcafd631d48e86de3b`
  - **Application commit (BEKU):** `3542159d5490e211837c7b4623b31e79b9ea134a` (`git diff --exit-code 3542159..HEAD -- server/ desktop/ client/ package.json electron-builder.yml` lulus kode `0` langsung di Windows & Linux VM = 0 perubahan kode aplikasi).
  - **Runner & Test commit:** `a715ee868c6ef2ce90c29e097c9983052676fba3` (melanjutkan `748594e1f80a9d1082a71e6093616f5f307413d7`).
  - **Build HEAD commit saat Phase 5 (`VERIFIED-COMMIT.txt`):** `34b11d4734fe3fb37647345fbe483284370e2f00`.
  - **Documentation commit terbaru:** commit dokumentasi ini di `origin/develop` (langsung setelah `34b11d47`).
- **Status Working Tree & Keutuhan Produksi:** Bersih di Linux VM; produksi Windows aktif (`127.0.0.1:4317` & `127.0.0.1:4319` & `%LOCALAPPDATA%\CharisnaSmartBot\charisna.sqlite`) tidak disentuh/tidak ditimpa selama W1–W3.
- **Keputusan Review PC & Kebijakan Soak 24 Jam:**
  - Phase 1 & Phase 4 sebelumnya (`31/31 PASS`) DITERIMA.
  - Karena **0 perubahan aplikasi sejak `3542159d`** (hanya pengamanan `notBefore` saat mode live, pembatasan proxy lokal-only, dan counter observabilitas) serta seluruh regresi Windows (`33/33 PASS`) dan Phase 6 packaged soak (`2h + 2h PASS`) telah lulus, pengulangan soak 24 jam sebelum RC.1 tidak otomatis diwajibkan (menunggu konfirmasi akhir review PC); **soak 24 jam penuh pada executable final tetap wajib sebelum Stable**. Bukti soak 24 jam lama tetap terikat pada `f8f213f1`.

## B. Phase 2 — Network Validation Completion (`PASS` kecuali Android Admin Console `PENDING`)

- **Persistensi GUI & Unattended Tailscale (`PASS`):**
  - Root cause `NoState` teratasi dan terverifikasi permanen: `ForceDaemon: True` (`WantRunning: True`, `LoggedOut: False`, `CorpDNS: True`) dan shortcut startup `C:\ProgramData\Microsoft\Windows\Start Menu\Programs\StartUp\Tailscale.lnk` tersedia. Pada pemeriksaan W1, meski `tailscale-ipn.exe` tidak sedang terbuka di daftar proses, `tailscaled` (Session 0, PID `932` & `12648`) tetap menjaga `BackendState: Running`, `SelfOnline: True`, `SelfDNSName: desktop-02bq18t.tail139a83.ts.net.`, `MagicDNSSuffix: tail139a83.ts.net`, `Health` bersih (kosong), dan Serve aktif.
  - Login item Charisna di registry Run aktif: `HKCU/HKLM Run -> Charisna Smart Bot` menunjuk `"%LOCALAPPDATA%\Programs\charisna-smart-bot\Charisna Smart Bot.exe" --startup-minimized`.
  - Task Scheduler: `Charisna Smart Bot Tailscale Bridge` (`Running`) dan `Charisna Smart Bot Tailscale Host` (`Running`, `csb-tsnet-host` PID `4680`, IP `100.94.39.115`, `Online: True`). Peer lain aktif: `ZENN-PC` (`100.90.176.110`, `Online: True`).
- **Klarifikasi Serve Lama & Upstream `127.0.0.1:9119` (`PASS` — Terkonfirmasi Layanan Non-Charisna Sah):**
  - `tailscale serve status`: `https://desktop-02bq18t.tail139a83.ts.net (tailnet only)` -> `|-- / proxy http://127.0.0.1:9119`.
  - Pemilik listener `127.0.0.1:9119` (`Listen` & `Established`): `PID 8752` (`python.exe` -> `"%LOCALAPPDATA%\hermes\bin\hermes.exe" serve --port 9119 --host 127.0.0.1 --skip-build` yang dijalankan oleh `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Hermes_Serve.vbs`).
  - Uji HTTP aman tanpa mengikuti redirect (`GET http://127.0.0.1:9119/`, `AllowAutoRedirect=false`): **`HTTP 302`**, `Location: /auth/login?provider=nous&next=%2F`, `Server: uvicorn`.
  - **Kesimpulan:** Pengalihan browser `ZENN-PC` dari Serve lama menuju `portal.nousresearch.com` terkonfirmasi berasal langsung dari mekanisme OAuth portal **Hermes** lokal pada port `9119`, sama sekali terpisah dari worker Charisna (`4317`) dan bridge/host Charisna (`4319` / `https://csb-server.tail139a83.ts.net`). Tidak ada Funnel, pembukaan port publik, atau bypass TLS.
- **Status Infinix Note 40 Pro+ & Huawei MatePad SE 11 (`PENDING`):**
  - Output `$st.Peer` di laptop masih hanya mencantumkan `csb-node` dan `ZENN-PC`. Karena ketiadaan peer di status lokal belum cukup menyimpulkan status registrasi, pemeriksaan langsung **Tailscale Admin Console** (`Machines`, `Access Controls`), keanggotaan perangkat, status VPN, DNS, dan uji browser HTTPS di Infinix & MatePad masih menunggu laporan Owner.

## C. Phase 4 — Regresi Penuh Windows `33/33` (`PASS`)

- Eksekusi aktual pada `D:\Charisna Smart Bot` (`34b11d4`, `App freeze exit code: 0`):
  - `npm.cmd run lint`: `PASS`
  - `npm.cmd run typecheck`: `PASS`
  - `npm.cmd run build`: `PASS` (`167 ms`)
  - **`npm.cmd test`: `33/33 PASS, 0 FAIL, 0 SKIPPED`** (`12.774,75 ms`)
    - Subtest [`notBefore`](../test/pairing-only.test.mjs#L624) (batas `<`/`===`/`>`, transisi `pairing -> live`, retensi antrean lama `sent`/`uncertain`/`waiting`, crash recovery SQLite `'sending'` -> `'uncertain'`, batas tengah malam WIB, lompatan waktu mundur/maju +2 jam): `PASS` (`1.214,32 ms`).
    - Subtest [`proxy guard`](../test/pairing-only.test.mjs#L804) (worker nyata + `createServeBridge` raw HTTP terhadap localhost sah, remote via bridge, pemalsuan `X-Forwarded-For`/`Forwarded`/`X-Forwarded-Host`/`X-Forwarded-Proto`/`X-Charisna-Proxy`/`Tailscale-User-Login`, invalid `Host`/`Origin`, bypass `/api/connect`, `401` unauthenticated, `403` `viewer`/`operator`): `PASS` (`1.401,80 ms`).
    - Subtest PowerShell [`Windows manual updater validates both artifacts and rejects a changed file`](../test/update-verifier.test.mjs): `PASS` (`1.918,79 ms`, tidak di-skip lagi).
  - Go `tsnet-host` test: `PASS` di Linux VM (`0.017s`); `go.exe` belum tersedia di `PATH` standar Windows.
  - Audit dependensi: `npm audit --omit=dev` `0 vulnerabilities` (`PASS`); full `npm audit` `11 moderate` dev/build-tooling.

## D. Phase 5 — Windows Packaging & Smoke EXE 15 Menit (`PASS`)

- **Folder output terpisah (artefak lama utuh):** `D:\Charisna Smart Bot\release\rc.1-pairing-candidate` (berisi installer, portable, `win-unpacked`, `build.log`, `SHA256SUMS.txt`, `VERIFIED-COMMIT.txt`, `RELEASE-NOTES.md`, dan folder bukti `smoke-15m/`).
- **Metadata `VERIFIED-COMMIT.txt` (build aktif W2 kedua, `2026-12-10 12:24:57 WIB`):**
  - `BUILD_HEAD=34b11d4734fe3fb37647345fbe483284370e2f00`
  - `APPLICATION_COMMIT=3542159d5490e211837c7b4623b31e79b9ea134a`
  - `RUNNER_COMMIT=a715ee868c6ef2ce90c29e097c9983052676fba3`
  - `ELECTRON=45.6.1`, `ELECTRON_BUILDER=26.18.1`
  - Status executable: **UNSIGNED** Windows x64.
- **SHA-256 Artefak Aktif (`Verify-ReleaseAssets.ps1` -> `Verified: True`):**
  - `Charisna-Smart-Bot-Setup.exe`: `fb8f354786e5f2c762beebb566e3467742b015615831a1f8e259063ff28ac42a`
  - `Charisna-Smart-Bot-Portable.exe`: `08cbacfd769676651a7f4e26c90d6d31aff70cc4f246284155b48c05b47ef419`
  - `win-unpacked\Charisna Smart Bot.exe`: `96d577cb31216d362664b7f5af05612c1aeaf59c2533febdd6f9326b01890ff1`
  - `win-unpacked\resources\app.asar`: `74d6e27c79b2a790cd6e30fd8b634de09f48ba91ca64cc1f23ba0fc9484f7556`
  - *(Build pertama W2 pukul `12:05:27 WIB` mencatat installer `d967e3cf...` & portable `bffc919e...` dengan payload EXE & `app.asar` identik `96d577cb...` / `74d6e27c...`.)*
- **Verifikasi `CHARISNA_PACKAGED`:**
  - `node --test test/http.test.mjs` (`CHARISNA_PACKAGED`): **`PASS`** (`1/1`, `4.527,80 ms`).
  - `scripts/verify-nsis-upgrade.mjs`: `NOT TESTED` pada W2 karena `7za.exe` tidak berada di `node_modules\7zip-bin\win\x64\7za.exe` (dimasukkan ke preflight Phase 7 memakai cache `electron-builder`).
  - **Smoke EXE Terkemas 15 Menit (`CHARISNA_SOAK_SECONDS=900`):** **`PASS`** (`%TEMP%\charisna-soak-pairing-u2xlSa`, salinan di `release\rc.1-pairing-candidate\smoke-15m\`, port `57274`, PID `12892`, `runtimeProof.mode="packaged-electron"`, `matchExe=True`, `matchAsar=True`, `elapsedSeconds=900,012`, `samples=15`, `unavailableSamples=0`, `homeHttpStatus=200`, `homeAssetHttpStatus=200`, `restarts=0`, `violations=0`, `providerSendCalls=0`, SQLite `ok / 0 FK`, RSS min/mean/max `58,14 / 59,29 / 60,45 MiB`, CPU rata-rata `0,0534%`).

## E. Phase 6 — Targeted Packaged Soak `2 Jam + 2 Jam` (`PASS`)

Kedua run dieksekusi berurutan dengan `CHARISNA_PACKAGED` (`win-unpacked\Charisna Smart Bot.exe`, `96d577cb...` + `app.asar` `74d6e27c...`, `ELECTRON_RUN_AS_NODE=1`) pada profil & port terisolasi tanpa mengganggu produksi `4317`/`4319`; bukti mentah `summary.json` & `samples.jsonl` disalin ke `D:\Charisna Smart Bot\release\rc.1-pairing-candidate\soak-evidence\`:

| Metrik | Phase 6A — Pairing-Only Packaged (2 Jam) | Phase 6B — Normal Mock Packaged (2 Jam) |
| --- | --- | --- |
| Lokasi Temp & Port Terisolasi | `%TEMP%\charisna-soak-pairing-WnWs8h` (`58029`) | `%TEMP%\charisna-soak-mock-CVQOPV` (`64032`) |
| `runtimeProof` | `packaged-electron` (`matchExe` & `matchAsar` cocok) | `packaged-electron` (`matchExe` & `matchAsar` cocok) |
| Durasi Aktual / Interval Sampel | `7.200,0187 dtk` / `60.000 ms` | `7.200,0181 dtk` / `60.000 ms` |
| Sampel Valid / Gagal | `120` / `0` (`complete: true`) | `120` / `0` (`complete: true`) |
| HTTP Dashboard / HTML / Asset | `200` / `200` / `200` | `200` / `200` / `200` |
| PID & Jumlah Restart | `[15600]` / `0` (`uptime: 7.144,186 dtk`) | `[10452]` / `0` (`uptime: 7.144,144 dtk`) |
| Heartbeat Terakhir | `1796888353114` | `1796895555297` |
| CPU (min / rata-rata / maks) | `0%` / `0,0256%` / `0,7984%` | `0%` / `0,0520%` / `1,4997%` |
| RAM RSS (min / rata-rata / maks) | `58.195.968` / `60.685.073` / `62.660.608 B` | `58.376.192` / `62.724.335` / `66.592.768 B` |
| Pertumbuhan DB / Log / Disk Bebas | `+4.120 B` (`259.568->263.688`) / `0 B` (`43`) / `35,24 GiB` | `+135.960 B` (`222.488->358.448`) / `0 B` (`43`) / `35,23 GiB` |
| SQLite `integrity_check` / `FK` | `ok` / `0` | `ok` / `0` |
| Antrean & Pengiriman | `waiting=1`, `sent=0`, **`providerSendCalls=0`**, `violations=0`, `missed=0`, `duplicateOccurrences=0`, `uncertain=0`, `homestayQueue.waiting=1` | `sent=4`, **`providerSendCalls=4`**, `queuedOccurrences=4`, `waiting=0`, `sending=0`, `missed=0`, `duplicateOccurrences=0`, `uncertain=0` |

*(Catatan terminal Owner: W3 sempat tertempel dua kali di terminal laptop — run kedua 6A di `%TEMP%\charisna-soak-pairing-4rWoj1` port `59762` PID `15624` juga lulus `7.200,008 dtk`, `120/120` sampel, `0` restart, `providerSendCalls=0`, `ok / 0 FK`, dan run kedua 6B sedang berjalan saat log disalin. Instruksi pembersihan & verifikasi `soak-evidence/` disertakan di Blok P1.)*

## F. Production Baseline, Security & Phase 7 Gates (`HOLD`)

- **Artefak produksi aktif (`81e2b626`):** EXE `94482764f7eea4c7177befe67568e62d3f52f40fcc50a4a30b2d4777d837c791`, `app.asar` `60d17d83e86f4102ba0fe787492fddd1afb27e7891b9cccf416312bc541a6a2c`, setup `97b541655b2216d33fe54dc0780e61cc99bbafbf8a934514682f7513fa297952`.
- **Artefak rollback baseline soak 24 jam (`f8f213f1`):** installer `deb9505b3730702d3847b20b6a35af2d976a2b8646bf90ae96562960957db8c0`, portable `92fc2f005bf74b641f4c358e5b42e70f81371c57fcb90be3ba00f9e3aea54c52`.
- **Database produksi (`%LOCALAPPDATA%\CharisnaSmartBot\charisna.sqlite`):** `schema: 4`, `integrity: ok`, `fkViolations: 0`, `activeGroups: 1`, `waitingQueue: 0`, `waitingHomestay: 0` (`PASS`, belum disentuh).
- **WhatsApp produksi:** `DISCONNECTED` (`BLOCKED` / `HOLD` untuk pairing nyata hingga gerbang di bawah tertutup).
- **Gerbang Phase 7 yang masih terbuka / `BLOCKED`:**
  1. Verifikasi **Tailscale Admin Console** (`Machines` + `ACL`) dan uji HTTPS fisik **Infinix Note 40 Pro+** & **Huawei MatePad SE 11** oleh Owner (`PENDING`).
  2. Review akhir **Codex PC / Shion** terhadap bukti Windows W1–W3 (`PENDING`).
  3. **Preflight Phase 7 (`Blok P1`):** pastikan nol proses soak tersisa, verifikasi `soak-evidence/` utuh, jalankan `verify-nsis-upgrade.mjs` memakai `7za.exe` dari cache `electron-builder`, buat snapshot backup produksi via SQLite Backup API (`integrity_check=ok`, `foreign_key_check=0`), catat SHA-256 biner aktif vs kandidat baru, lalu minta **persetujuan eksplisit Owner** untuk memasang `Charisna-Smart-Bot-Setup.exe` (`fb8f3547...`).
  4. Pengiriman pesan, foto, dokumen, maupun balasan perintah WhatsApp nyata tetap **DILARANG**.

## G. GitHub Commit & Push Status

- Branch `develop` sinkron ke `origin/develop` (`3542159d` beku app -> `a715ee86` runner/test -> `34b11d47` pre-W1 docs -> commit handover Phase 5–6 ini). `main` tetap di `a8058fe`.

## H. Ready-to-Copy Continuation Prompts

### A. Prompt untuk Codex PC / Shion (Review Independen Phase 2, 4, 5, & 6)

> Lakukan review akhir pra-Phase-7 atas hasil eksekusi aktual di laptop Windows D:\Charisna Smart Bot (branch develop). Identitas commit: Application commit beku = 3542159d5490e211837c7b4623b31e79b9ea134a (diverifikasi di Windows lewat git diff --exit-code 3542159..HEAD -- server/ desktop/ client/ package.json electron-builder.yml -> exit 0); Runner/Test commit = a715ee868c6ef2ce90c29e097c9983052676fba3; Build HEAD = 34b11d4734fe3fb37647345fbe483284370e2f00; plus commit handover Phase 5–6 terbaru di origin/develop.
>
> Fakta terverifikasi langsung dari PowerShell Windows laptop:
> 1. Phase 4 & Regresi Windows (PASS penuh): npm.cmd run lint, typecheck, build (167 ms) lulus; npm.cmd test = 33/33 PASS, 0 FAIL, 0 SKIPPED (12.774,75 ms), termasuk skenario notBefore (<, ===, >, pairing->live, antrean lama, crash recovery SQLite disk 'sending'->'uncertain', batas tengah malam WIB, lompat waktu -/+2h) serta proxy guard (worker nyata + createServeBridge raw HTTP: localhost sah, X-Forwarded-For/Forwarded/X-Forwarded-Host/X-Forwarded-Proto/X-Charisna-Proxy/Tailscale-User-Login, Host/Origin invalid, bypass /api/connect, 401/403) dan PowerShell update-verifier.test.mjs (1.918,79 ms).
> 2. Phase 2 Completion: ForceDaemon=True, Tailscale.lnk startup ada, BackendState=Running, SelfOnline=True, desktop-02bq18t.tail139a83.ts.net, Health kosong; Charisna startup Run (--startup-minimized) aktif; csb-node (100.94.39.115) & ZENN-PC (100.90.176.110) Online. Klarifikasi Serve lama (https://desktop-02bq18t.tail139a83.ts.net -> http://127.0.0.1:9119): port 9119 dimiliki PID 8752 python.exe (hermes.exe serve --port 9119 --host 127.0.0.1 --skip-build, startup Hermes_Serve.vbs); probe HTTP non-redirect langsung ke http://127.0.0.1:9119/ menghasilkan HTTP 302 Location: /auth/login?provider=nous&next=%2F (Server: uvicorn), membuktikan portal.nousresearch.com memang milik layanan Hermes lokal dan terpisah total dari Charisna. Infinix & MatePad masih belum terlihat di $st.Peer dan sedang menunggu pengecekan Owner di Tailscale Admin Console.
> 3. Phase 5 Windows Packaging (release\rc.1-pairing-candidate, Electron 45.6.1, electron-builder 26.18.1, UNSIGNED Windows x64): Setup SHA-256 = fb8f354786e5f2c762beebb566e3467742b015615831a1f8e259063ff28ac42a; Portable SHA-256 = 08cbacfd769676651a7f4e26c90d6d31aff70cc4f246284155b48c05b47ef419; win-unpacked EXE = 96d577cb31216d362664b7f5af05612c1aeaf59c2533febdd6f9326b01890ff1; resources/app.asar = 74d6e27c79b2a790cd6e30fd8b634de09f48ba91ca64cc1f23ba0fc9484f7556. Verify-ReleaseAssets.ps1 Verified=True; test/http.test.mjs CHARISNA_PACKAGED PASS (4.527,80 ms); smoke EXE 15 menit (CHARISNA_SOAK_SECONDS=900, PID 12892, runtimeProof.mode=packaged-electron, matchExe=True, matchAsar=True, 15/15 sampel, 0 restart, 0 pelanggaran, providerSendCalls=0, integrity=ok/0 FK) PASS. (Catatan: verify-nsis-upgrade.mjs dilewati karena lokasi 7za.exe di cache electron-builder, akan dijalankan pada preflight P1 sebelum Phase 7.)
> 4. Phase 6 Targeted Packaged Soak (CHARISNA_PACKAGED, berurutan, profil & port terisolasi, artefak lama f8f213f1 & produksi utuh):
>    - 6A Pairing-Only 2 Jam (port 58029, PID 15600): elapsed=7.200,0187s, sampleIntervalMs=60000, samples=120/120, unavailable=0, HTTP 200/200/200, restarts=0, CPU min/mean/max 0%/0,0256%/0,7984%, RSS min/mean/max 58,20/60,69/62,66 MB (55,5/57,9/59,8 MiB), DB +4.120 B, log +0 B (43 B), disk bebas 35,24 GiB, heartbeat=1796888353114, integrity=ok, FK=0, waiting=1, homestayQueue.waiting=1, sent=0, providerSendCalls=0, missed=0, duplicateOccurrences=0, uncertain=0, violations=0. (Run pengulangan tak disengaja 4rWoj1 PID 15624 juga PASS 7.200,008s 120/120.)
>    - 6B Normal Mock 2 Jam (port 64032, PID 10452): elapsed=7.200,0181s, sampleIntervalMs=60000, samples=120/120, unavailable=0, HTTP 200/200/200, restarts=0, CPU min/mean/max 0%/0,0520%/1,4997%, RSS min/mean/max 58,38/62,72/66,59 MB (55,7/59,8/63,5 MiB), DB +135.960 B, log +0 B (43 B), disk bebas 35,23 GiB, heartbeat=1796895555297, integrity=ok, FK=0, sent=4, providerSendCalls=4, queuedOccurrences=4, waiting=0, missed=0, duplicateOccurrences=0, uncertain=0.
>
> Mohon putuskan: (1) apakah klarifikasi port 9119 Hermes -> portal.nousresearch.com menutup kekhawatiran Serve lama, (2) apakah bukti W1–W3 memenuhi syarat pengecualian ulang soak 24 jam sebelum RC.1 (dengan catatan soak 24 jam executable final tetap wajib sebelum Stable), dan (3) persetujuan kondisional menuju Phase 7 setelah gate Android (Infinix/MatePad di Tailscale Admin Console) serta preflight P1 (backup + integrity/FK + verify-nsis-upgrade.mjs) + izin Owner terpenuhi (tanpa mengirim pesan WhatsApp nyata).

### B. Prompt untuk Agen di Laptop Windows (`D:\Charisna Smart Bot`) — Preflight & Phase 7 (HOLD hingga Gate Lulus)

> Lanjutkan persiapan Phase 7 Charisna Smart Bot v1.0.0-rc.1 di D:\Charisna Smart Bot (branch develop, Application commit 3542159d5490e211837c7b4623b31e79b9ea134a, Runner commit a715ee868c6ef2ce90c29e097c9983052676fba3 + handover terbaru). Baca docs/CODEX_HANDOVER.md dan respon dalam bahasa Indonesia.
>
> 1. Verifikasi hasil Blok P1: nol proses soak tertinggal, bukti pairing-2h-summary.json & mock-2h-summary.json di release\rc.1-pairing-candidate\soak-evidence\ valid, verify-nsis-upgrade.mjs lulus antara installer lama dan fb8f354786e5f2c762beebb566e3467742b015615831a1f8e259063ff28ac42a, backup SQLite produksi pra-upgrade (Online Backup API) lolos integrity_check=ok & foreign_key_check=0 pada schema 4, dan installer rollback siap.
> 2. Verifikasi penutupan gate Phase 2 untuk Infinix Note 40 Pro+ dan Huawei MatePad SE 11 dari laporan Tailscale Admin Console + uji HTTPS browser oleh Owner, serta terima konfirmasi sign-off dari Codex PC / Shion.
> 3. Hanya setelah seluruh gate di atas PASS dan Owner memberikan persetujuan eksplisit pemasangan: hentikan worker produksi secara aman lewat mekanisme pemeliharaan, pasang release\rc.1-pairing-candidate\Charisna-Smart-Bot-Setup.exe dengan mempertahankan data & akun Owner di %LOCALAPPDATA%\CharisnaSmartBot, jalankan di mode CHARISNA_REAL_WHATSAPP=pairing, pastikan banner dashboard "Pairing Only — Pengiriman Diblokir" aktif serta scheduler/queue/auto-reply terblokir (bahkan setelah restart), lalu pandu Owner scan QR di http://127.0.0.1:4317 dan sinkronisasi ID unik grup Khusus dengan nol pengiriman pesan nyata. Perbarui docs/CODEX_HANDOVER.md dan jangan terbitkan tag RC.1 atau Stable sebelum seluruh verifikasi selesai.
