# CODEX LAPTOP → CODEX PC HANDOVER REPORT

## A. Project Identity

- Charisna Smart Bot. Versi awal dan saat ini `1.0.0-rc.1` kandidat. Aktivasi dan uji 9 Desember 2026 sekitar pukul 23.15 WIB.
- Checkout `D:\Charisna Smart Bot`, branch `develop`, [repository private](https://github.com/cocoyiyi88/charisna-smart-bot).
- Baseline sesi `f5028e3785aef4749585aad3b556ddf0c1ebeb71`. Commit fungsional tetap `8ea89ebe25e4df12156946b13b17ad717743ff49`. SHA pembaruan dokumentasi terlihat di [branch develop](https://github.com/cocoyiyi88/charisna-smart-bot/tree/develop).

## B. Development Summary

Laptop memakai node Tailscale tambahan lewat SDK resmi `tsnet`. Service TCP 443 memakai sertifikat dari Tailscale, meneruskan ke bridge loopback 4319, dan bridge meneruskan ke worker port 4317. Host dan aturan baru khusus Charisna menjaga identitas laptop serta Serve aplikasi lama. Fallback berbagi hostname dengan port berbeda belum dipakai karena cookie browser tidak dipisahkan berdasarkan port.

Source dan regresi ada di `scripts/tsnet-host`. Aturan handover disimpan di AGENTS.md global pengguna dan AGENTS.md proyek. Panduan arsitektur, pengujian, masalah, roadmap dan deployment menautkan catatan yang sudah ada.

Codex PC mengamati DNS Service menjawab `100.87.147.39` dan koneksi TCP 443 timeout setelah lima detik. Laptop mengulang kedua hasil itu. Proses host tidak aktif pada awal pemeriksaan dan Scheduled Task host belum pernah berjalan. Executable dengan checksum yang cocok dijalankan ulang dari state yang sama dan melaporkan `NeedsLogin`. Tailscale mengeluarkan alur login interaktif baru. Tidak ada perubahan source runtime, aturan tailnet atau port untuk memperbaiki timeout.

Owner menyelesaikan login. Konsol menampilkan `csb-node` dengan `tag:csb-host`. Host disetujui hanya untuk `svc:csb-server` pada TCP 443 dan terbaca Online. Proses enrolment dihentikan sebelum Task Scheduler menjalankan executable dari state yang sama. Satu proses host ditemukan. TCP 443 sempat timeout setelah persetujuan, kemudian HTTPS berhasil tanpa perubahan rute atau konfigurasi Serve lama.

## C. Data dan keamanan

Tidak ada perubahan skema, migrasi atau akses tulis data produksi pada sesi ini. Worker lama tetap aktif dan akun Owner tetap pada profil produksi. Backup pra-upgrade sebelumnya telah diverifikasi. Bridge memeriksa identitas, origin dan jalur akses. Charisna tetap memeriksa sesi dan role. Pembuatan tag dan izin khusus Service tidak mengubah aturan lama. Pada tailnet dengan izin wildcard yang dipertahankan, allowlist identitas bridge tetap diperlukan dan harus diuji. Tidak ada perubahan Funnel, port router, firewall, atau paket.

## D. Testing & Verification

| Pemeriksaan | Status | Bukti |
| --- | --- | --- |
| Unit, integrasi dan regresi Node | PASS | 24 lulus, 0 gagal, termasuk role dan filter bridge |
| Unit/integrasi Go | PASS | Uji proxy meneruskan header Serve dan mempertahankan respons autentikasi bridge |
| Lint, typecheck, build dashboard | PASS | Semua perintah npm selesai dengan kode 0 |
| Audit dependensi Node runtime | PASS | 0 kerentanan pada `npm audit --omit=dev` |
| Audit Go dan verifikasi modul | PASS | `govulncheck` melaporkan tidak ada kerentanan. `go mod verify` memverifikasi seluruh modul |
| Build Windows dan smoke host | PASS | EXE Windows x64 dibangun dan mulai berjalan hingga status Tailscale `NeedsLogin` |
| Serve sebelumnya dan worker lokal | PASS | Respons HTTPS lama 302 sebelum dan sesudah perubahan. Hash konfigurasi Serve tetap sama. Worker 4317 siap, bridge 4319 menolak akses langsung dengan HTTP 403 |
| E2E HTTPS dari laptop di tailnet | PASS | URL beranda dan sesi HTTP 200, TLS 1.2 dengan validasi Windows, sertifikat Let's Encrypt cocok dan kedaluwarsa 9 Maret 2027 pukul 22.15 WIB |
| Penolakan tanpa sesi aplikasi | PASS | Dashboard dan ekspor HTTP 401. Profil production, Setup Owner tidak dibutuhkan |
| Login Owner dan role melalui HTTPS, klien tanpa izin tailnet | NOT TESTED | Perlu pengujian perangkat dan akun yang tepat. Uji unit role dan simulasi header tetap lulus |
| Task Scheduler host dan state enrolment | PASS | Task Running, trigger logon dan satu proses. Host Online setelah pindah dari proses enrolment ke task |
| Perangkat fisik, putus/sambung dan reboot | NOT TESTED | Perlu komputer utama, Infinix dan MatePad serta izin reboot terpisah |
| Smoke executable kandidat RC dan soak mock | NOT TESTED | Sesi ini tidak mengganti executable. Bukti uji sebelumnya dan soak PASS ada di [laporan RC](hasil-uji.md) |

Baris unit, integrasi, build, audit, serta smoke host merujuk pada sesi implementasi sebelumnya untuk executable yang sama. Setelah aktivasi, Windows memasang rute ke alamat Service. TSMP dan HTTPS berhasil. Serve lama tetap HTTP 302 dengan hash konfigurasi sama. Worker produksi tetap PID 5848 dan bridge tetap aktif. Funnel laptop tetap nonaktif. Snapshot RAM host saat pemeriksaan 35,2 MiB, tanpa uji beban.

## E. Deployment & Release

- [GitHub Actions](https://github.com/cocoyiyi88/charisna-smart-bot/actions) tidak dipicu untuk laporan ini.
- API GitHub yang diautentikasi dari laptop mengonfirmasi repository private dan Git remote menampilkan branch develop. Laporan HTTP 404 dari PC berasal dari konteks autentikasi PC yang tidak valid. Pulihkan autentikasi GitHub CLI pada PC sebelum memakai hasil 404 untuk menyimpulkan file atau branch hilang.
- RC.1 belum dirilis. [Beta.2](https://github.com/cocoyiyi88/charisna-smart-bot/releases/tag/v1.0.0-beta.2) adalah rilis terdahulu.
- Installer dan portable RC.1 unsigned ada di `release/rc.1-candidate`. Manifest lokal `SHA256SUMS.txt` berlaku untuk kandidat `f8f213f14905fe2ed8dc793e189b36642c4403de`. Verifikasi sesi sebelumnya menghasilkan SHA-256 installer `deb9505b3730702d3847b20b6a35af2d976a2b8646bf90ae96562960957db8c0` dan portable `92fc2f005bf74b641f4c358e5b42e70f81371c57fcb90be3ba00f9e3aea54c52`.
- Host Go terpisah berada di `%LOCALAPPDATA%\CharisnaSmartBot-Remote\csb-tsnet-host.exe`. Build lokal unsigned ini memiliki SHA-256 `c8c31b435dd5375a6796041945c770ec9d511d8bf7d130e03931d4062de1acdc`. Task **Charisna Smart Bot Tailscale Host** berstatus Running. [URL dashboard privat](https://csb-server.tail139a83.ts.net).
- Update instalasi harus mengikuti [prosedur upgrade dan rollback](rc-verification.md). Rollback jaringan memakai penghentian task dan pencabutan persetujuan host Charisna dari Service. Worker dan data tidak perlu diubah.

## F. Current Project Status

- **COMPLETED & VERIFIED**. Enrolment, persetujuan host, DNS, TLS, autentikasi wajib untuk dashboard dan ekspor, task host aktif, bridge, dashboard lokal dan regresi.
- **IMPLEMENTED BUT NOT VERIFIED**. Startup host dan bridge setelah reboot.
- **IN PROGRESS**. Verifikasi operasional lintas perangkat.
- **PENDING**. Uji login Owner dan role melalui HTTPS, koneksi ulang, RC.1 dan Stable.
- **BLOCKED**. Bukti perangkat fisik dan reboot menunggu akses serta izin Owner.
- **REQUIRES OWNER ACTION**. Uji dari PC, Infinix dan MatePad. Reboot atau WhatsApp nyata memerlukan persetujuan terpisah.

## G. Outstanding Issues

- P1. Perangkat fisik dan pemulihan jaringan belum diuji. Perlu Owner menggunakan perangkat dan memeriksa login, sertifikat serta hasil percobaan akses tanpa izin.
- P1. Kandidat RC belum diterbitkan sambil menunggu gerbang operasional dan uji artefak yang cocok dengan commit rilis.

## H. Recommended Next Steps

1. **P0**. Verifikasi akses tanpa identitas ditolak, route lama tetap sehat, data tetap pada worker yang sama, dan tidak ada Funnel atau port publik baru.
2. **P1**. Selesaikan enrolment, startup Windows dan matriks uji perangkat. Tutup gerbang RC.1 dan cocokkan checksum artefak sebelum publikasi.
3. **P2**. Catat hasil pemulihan dan prosedur operasional yang belum teruji.
4. **P3**. Tunda fitur tambahan selama finalisasi.

## I. Questions for Codex PC

Apakah kebijakan grant tambahan dan allowlist bridge memenuhi kebutuhan akses hanya oleh Owner sambil mempertahankan wildcard tailnet lama? Rekomendasi Laptop adalah tetap memakai node terpisah dan uji klien tidak berizin secara langsung. Alternatif port berbeda lebih sederhana, tetapi memakai hostname dan cakupan cookie yang sama serta harus ditinjau ulang sebelum dipakai.

## J. Ready-to-Copy Continuation Prompt

> Review Charisna Smart Bot kandidat 1.0.0-rc.1 pada develop private cocoyiyi88/charisna-smart-bot. Baca PROJECT_STATUS.md, ROADMAP.md dan docs/CODEX_HANDOVER.md. Node csb-node bertag csb-host aktif dari Task Scheduler. HTTPS https://csb-server.tail139a83.ts.net memberi HTTP 200 pada beranda dan sesi serta 401 pada dashboard dan ekspor tanpa login. Sertifikat Let's Encrypt lolos validasi Windows. Verifikasi ulang dari PC, Infinix dan MatePad, termasuk login Owner, role, klien tidak berizin dan koneksi ulang. Akses GitHub dari PC perlu autentikasi terpisah. Pertahankan Serve lama, worker 4317, bridge 4319, data dan bukti soak PASS. Jangan membuka port publik, memakai Funnel, reboot atau mengirim WhatsApp nyata tanpa izin. Tahan RC.1 sampai gerbang lulus.
