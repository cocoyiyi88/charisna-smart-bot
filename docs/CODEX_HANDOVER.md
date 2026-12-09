# CODEX LAPTOP → CODEX PC HANDOVER REPORT

## A. Project Identity

- Charisna Smart Bot. Versi awal dan saat ini `1.0.0-rc.1` kandidat. Pemeriksaan balik 9 Desember 2026 pukul 23.10 WIB.
- Checkout `D:\Charisna Smart Bot`, branch `develop`, [repository private](https://github.com/cocoyiyi88/charisna-smart-bot).
- Baseline yang dikirim Codex PC `b6c71a51637a07bfe89eb37ac031a9ca186ef50c` cocok dengan checkout dan remote sebelum pembaruan laporan. Commit fungsional tetap `8ea89ebe25e4df12156946b13b17ad717743ff49`. SHA pembaruan dokumentasi terlihat di [branch develop](https://github.com/cocoyiyi88/charisna-smart-bot/tree/develop).

## B. Development Summary

Laptop memakai node Tailscale tambahan lewat SDK resmi `tsnet`. Service TCP 443 memakai sertifikat dari Tailscale, meneruskan ke bridge loopback 4319, dan bridge meneruskan ke worker port 4317. Host dan aturan baru khusus Charisna menjaga identitas laptop serta Serve aplikasi lama. Fallback berbagi hostname dengan port berbeda belum dipakai karena cookie browser tidak dipisahkan berdasarkan port.

Source dan regresi ada di `scripts/tsnet-host`. Aturan handover disimpan di AGENTS.md global pengguna dan AGENTS.md proyek. Panduan arsitektur, pengujian, masalah, roadmap dan deployment menautkan catatan yang sudah ada.

Codex PC mengamati DNS Service menjawab `100.87.147.39` dan koneksi TCP 443 timeout setelah lima detik. Laptop mengulang kedua hasil itu. Proses host tidak aktif pada awal pemeriksaan dan Scheduled Task host belum pernah berjalan. Executable dengan checksum yang cocok dijalankan ulang dari state yang sama dan melaporkan `NeedsLogin`. Tailscale mengeluarkan alur login interaktif baru. Tidak ada perubahan source runtime, aturan tailnet atau port untuk memperbaiki timeout.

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
| E2E HTTPS Service, sertifikat, role dan penolakan klien | BLOCKED | Pendaftaran interaktif node memerlukan login Owner. Host perlu disetujui sebelum uji |
| Perangkat fisik dan putus/sambung ulang | NOT TESTED | Perlu komputer utama, Infinix dan MatePad |
| Smoke executable kandidat RC dan soak mock | NOT TESTED | Sesi ini tidak mengganti executable. Bukti uji sebelumnya dan soak PASS ada di [laporan RC](hasil-uji.md) |

Baris unit, integrasi, build, audit, serta smoke host merujuk pada sesi implementasi sebelumnya untuk executable yang sama. Pada pemeriksaan balik, DNS lulus dan HTTPS Service **FAIL** pada koneksi TCP setelah sekitar lima detik. TLS, login Owner, role dan penolakan klien melalui Service masih **BLOCKED**. Bridge lokal memberi HTTP 403 tanpa header, HTTP 200 dengan header Serve simulasi dan HTTP 401 pada dashboard tanpa sesi. Akun Owner sudah ada. Serve lama memberi HTTP 302 dan hash konfigurasinya sama. Task bridge berjalan. Task host berstatus Ready dengan trigger saat logon, sedangkan persistensinya setelah restart **NOT TESTED**.

## E. Deployment & Release

- [GitHub Actions](https://github.com/cocoyiyi88/charisna-smart-bot/actions) tidak dipicu untuk laporan ini.
- API GitHub yang diautentikasi dari laptop mengonfirmasi repository private dan Git remote menampilkan branch develop. Laporan HTTP 404 dari PC berasal dari konteks autentikasi PC yang tidak valid. Pulihkan autentikasi GitHub CLI pada PC sebelum memakai hasil 404 untuk menyimpulkan file atau branch hilang.
- RC.1 belum dirilis. [Beta.2](https://github.com/cocoyiyi88/charisna-smart-bot/releases/tag/v1.0.0-beta.2) adalah rilis terdahulu.
- Installer dan portable RC.1 unsigned ada di `release/rc.1-candidate`. Manifest lokal `SHA256SUMS.txt` berlaku untuk kandidat `f8f213f14905fe2ed8dc793e189b36642c4403de`. Verifikasi sesi sebelumnya menghasilkan SHA-256 installer `deb9505b3730702d3847b20b6a35af2d976a2b8646bf90ae96562960957db8c0` dan portable `92fc2f005bf74b641f4c358e5b42e70f81371c57fcb90be3ba00f9e3aea54c52`.
- Host Go terpisah berada di `%LOCALAPPDATA%\CharisnaSmartBot-Remote\csb-tsnet-host.exe`. Build lokal unsigned ini memiliki SHA-256 `c8c31b435dd5375a6796041945c770ec9d511d8bf7d130e03931d4062de1acdc`. Task **Charisna Smart Bot Tailscale Host** sudah terdaftar dan berstatus Ready. Jalankan setelah enrolment selesai dan proses enrolment berhenti.
- Update instalasi harus mengikuti [prosedur upgrade dan rollback](rc-verification.md). Rollback jaringan memakai penghentian task dan pencabutan persetujuan host Charisna dari Service. Worker dan data tidak perlu diubah.

## F. Current Project Status

- **COMPLETED & VERIFIED**. Service dan DNS privat, tag khusus admin, izin Charisna TCP 443, bridge Windows, dashboard lokal, regresi.
- **IMPLEMENTED BUT NOT VERIFIED**. Host Go sebagai endpoint Service privat.
- **IN PROGRESS**. Proses `csb-node` dijalankan ulang hingga tampil login interaktif baru. Task startup host sudah terdaftar dan belum dijalankan.
- **PENDING**. Uji perangkat fisik, uji koneksi ulang, RC.1, Stable.
- **BLOCKED**. Uji sertifikat melalui Tailscale sebelum Service memiliki host aktif.
- **REQUIRES OWNER ACTION**. Selesaikan login pada halaman pemasangan perangkat Tailscale, lalu uji perangkat fisik ketika HTTPS sudah aktif. Reboot atau WhatsApp nyata memerlukan persetujuan terpisah.

## G. Outstanding Issues

- P1. Service tanpa host aktif. Dampak berupa endpoint HTTPS tidak merespons. DNS, tag dan grant telah disiapkan. Lanjutkan enrolment node terpisah dan persetujuan host.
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

> Review Charisna Smart Bot kandidat 1.0.0-rc.1 pada develop private cocoyiyi88/charisna-smart-bot. Commit fungsional host Windows tsnet adalah 8ea89ebe25e4df12156946b13b17ad717743ff49. Baca PROJECT_STATUS.md, ROADMAP.md dan docs/CODEX_HANDOVER.md. Laptop mengulang hasil PC: DNS menjawab dan HTTPS TCP 443 timeout. Executable yang sama kembali mencapai NeedsLogin. Selesaikan login Owner untuk csb-node, cocokkan tag:csb-host, setujui host Service, lalu jalankan task Windows setelah proses enrolment berhenti. Uji sertifikat tanpa melonggarkan validasi, login, izin dan penolakan dari perangkat fisik. Verifikasi ulang akses GitHub dari PC setelah autentikasi pulih. Pertahankan Serve lama, worker 4317, bridge 4319, akun, data dan bukti soak PASS. Jangan membuka port publik, memakai Funnel, reboot atau mengirim WhatsApp nyata tanpa izin. Tahan RC.1 sampai gerbang lulus.
