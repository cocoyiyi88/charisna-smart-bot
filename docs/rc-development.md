# Pengerjaan release candidate

1. Migrasi aditif untuk izin Administrator per grup dan modul. Uji pembacaan lintas grup, perubahan di luar izin, dan kompatibilitas akun lama.
2. Foto WhatsApp hanya dari grup Homestay aktif, anggota terdaftar, dan tugas yang sudah ada. Batasi stream, validasi foto, dan deduplikasi berdasarkan pesan.
3. Tambahkan penggunaan storage dan pengamatan worker mock yang terisolasi. Uji upgrade beta.2 melalui payload installer dan dashboard mock.
4. Pertahankan update manual dengan checksum dan autentikasi GitHub milik Owner hingga paket dapat ditandatangani. Tahan rilis produksi sampai pengujian fisik dan soak selesai.
