# Deployment GitHub private

Target repo cocoyiyi88/charisna-smart-bot. Masuk melalui Git Credential Manager atau GitHub CLI resmi dan verifikasi akun. Verifikasi visibility PRIVATE, riwayat main/develop, identitas proyek, dan tag sebelum mendorong perubahan. Jika target belum ada, buat repository private yang kosong. Gunakan riwayat yang ada jika remote sudah berisi pekerjaan.

CI Windows dijalankan pada perubahan source dan memakai SQLite terisolasi serta mock. Packaging Windows dijalankan manual atau pada tag. Workflow menggunakan izin baca dan menyimpan artefak selama tiga hari. Posting pre-release dilakukan terpisah setelah memeriksa commit, versi, checksum, dan gate recovery. Jangan memublikasikan data runtime atau executable dari commit lain.

Untuk update manual, ambil executable dan SHA256SUMS.txt dari release repo yang sama, verifikasi hash dengan Get-FileHash, buat snapshot database, hentikan worker versi lama, dan pasang build yang sudah diperiksa. Paket lokal belum ditandatangani. Tidak ada auto-update yang memakai token GitHub dari aplikasi.

Untuk build pratinjau terbaru, gunakan folder release/operational-preview. Paket tersebut merupakan artefak lokal unsigned. Nomor beta ditentukan setelah repo private dan tag remote diverifikasi.

## Deployment beta pertama
- Repo private: https://github.com/cocoyiyi88/charisna-smart-bot
- Pre-release: https://github.com/cocoyiyi88/charisna-smart-bot/releases/tag/v1.0.0-beta.1
- Commit beta: 6fbbce2ad299fb1d44d69d18758a7cbc9d7b8e99.
- CI tag: https://github.com/cocoyiyi88/charisna-smart-bot/actions/runs/48046210452
- Aset unsigned dibangun dari tag dan diverifikasi sebelum diunggah. Workflow packaging mematikan publikasi implisit agar token pribadi tidak diperlukan pada runner.
- Kelanjutan develop menambahkan riwayat backup dan verifikasi SQLite pada halaman Sistem. Pengujian UI pada 375 px lulus. Restore produksi masih mengikuti prosedur offline.

## Pemeriksaan update manual

Ambil kedua executable dan SHA256SUMS.txt dari pre-release private yang sama. Dari source pada tag tersebut, jalankan:

    & ./scripts/Verify-ReleaseAssets.ps1 -Directory 'C:\folder\rilis'

Skrip memeriksa kedua digest tanpa mengeksekusi paket. Jika hasilnya cocok, buat backup di halaman Sistem, catat skema, dan hentikan worker lama sebelum memasang update. Cocokkan akun serta grup setelah membuka aplikasi. Panduan rollback ada di [pemulihan data](data-recovery.md). Workflow packaging tersedia lewat dispatch manual agar pemberian tag pada build yang sudah lolos uji lokal tidak mengulang packaging di GitHub.
