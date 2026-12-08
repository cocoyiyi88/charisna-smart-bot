# Status Charisna Smart Bot

Build pemulihan akun mempertahankan identitas paket yang sama. Mode production memakai folder data lama dan provider dijeda sampai Owner menyetujui. Mode mock dipilih eksplisit. Migrasi SQLite membuat snapshot dan menguji integritasnya sebelum skema diperbarui.

Repo target adalah private milik akun cocoyiyi88. Status push, branch remote, kuota Actions dan nomor beta bergantung pada autentikasi serta riwayat remote.

Masih perlu uji upgrade melalui NSIS, reboot Windows, uji perangkat fisik, soak 24 jam dan verifikasi WhatsApp nyata setelah izin. Foto, RBAC dashboard, template dinamis, kalender dan restore lewat UI belum tersedia. Build ini belum memenuhi gate produksi.

## Pratinjau operasional lokal

Template, kalender pengingat, CPU worker dan RSS tersedia untuk pengujian. Fitur foto, RBAC dashboard, restore dari UI, kontrol startup, update otomatis, dan pengujian perangkat fisik masih terbuka. Audit tooling dibahas pada [audit build](docs/build-security.md).
