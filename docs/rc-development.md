# Pengerjaan release candidate

1. Migrasi aditif untuk izin Administrator per grup dan modul. Uji pembacaan lintas grup, perubahan di luar izin, dan kompatibilitas akun lama.
2. Foto WhatsApp hanya dari grup Homestay aktif, anggota terdaftar, dan tugas yang sudah ada. Batasi stream, validasi foto, dan deduplikasi berdasarkan pesan.
3. Tambahkan penggunaan storage dan pengamatan worker mock yang terisolasi. Uji upgrade beta.2 melalui payload installer dan dashboard mock.
4. Pertahankan update manual dengan checksum dan autentikasi GitHub milik Owner hingga paket dapat ditandatangani. Tahan rilis produksi sampai pengujian fisik dan soak selesai.

## Audit kesenjangan master prompt

| Area | Status kandidat |
| --- | --- |
| WhatsApp | QR, sesi, reconnect, whitelist, status uncertain, lampiran dan foto masuk tersedia di source. Uji akun nyata dan putus-sambung jaringan fisik belum dilakukan. |
| Pengingat | Sekali, harian, mingguan, antrean persisten, templat dasar, lampiran dan kalender WIB tersedia. Recurrence bulanan/tahunan/interval khusus, pengiriman manual, target kontak, dan kebijakan retry fleksibel belum tersedia. Tampilan kalender bulanan hanya mengelompokkan kejadian yang sudah didukung scheduler. |
| Homestay | Checklist, izin grup, dokumentasi foto, hari libur, rekap, perintah dan jeda modul tersedia. Modul POS, finance, wedding dan modul tambahan lainnya belum tersedia. |
| Keamanan | Owner, Viewer, Operator dan Administrator terbatas tersedia. Izin Administrator mencakup foto Homestay dan status pengingat di grup yang ditetapkan. Akses akun serta konfigurasi sistem tetap khusus Owner. |
| Pembaruan | Pemeriksaan manual melalui GitHub, checksum, backup sebelum penghentian worker, migrasi dan prosedur rollback tersedia. Paket belum ditandatangani dan auto-update belum tersedia. |
| Operasional | Startup setelah login, watchdog, backup, restore dan log tersedia. Startup sebelum login, verifikasi setelah reboot, perangkat fisik, serta stabilitas 24 jam masih membutuhkan bukti. |
