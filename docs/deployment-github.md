# Deployment GitHub private

Target repo cocoyiyi88/charisna-smart-bot. Masuk melalui Git Credential Manager atau GitHub CLI resmi dan verifikasi akun. Verifikasi visibility PRIVATE, riwayat main/develop, identitas proyek, dan tag sebelum mendorong perubahan. Jika target belum ada, buat repository private yang kosong. Gunakan riwayat yang ada jika remote sudah berisi pekerjaan.

CI Windows dijalankan pada perubahan source dan memakai SQLite terisolasi serta mock. Packaging Windows dijalankan manual atau pada tag. Workflow menggunakan izin baca dan menyimpan artefak selama tiga hari. Posting pre-release dilakukan terpisah setelah memeriksa commit, versi, checksum, dan gate recovery. Jangan memublikasikan data runtime atau executable dari commit lain.

Untuk update manual, ambil executable dan SHA256SUMS.txt dari release repo yang sama, verifikasi hash dengan Get-FileHash, buat snapshot database, hentikan worker versi lama, dan pasang build yang sudah diperiksa. Paket lokal belum ditandatangani. Tidak ada auto-update yang memakai token GitHub dari aplikasi.

Untuk build pratinjau terbaru, gunakan folder release/operational-preview. Paket tersebut merupakan artefak lokal unsigned. Nomor beta ditentukan setelah repo private dan tag remote diverifikasi.
