# Desain UI/UX Charisna Smart Bot v1.0

## Desktop dan ponsel

    Charisna Smart Bot  │ Ringkasan                         Tema · Akun
                        │
    Ringkasan           │ Jadwal hari ini                Tambah pengingat
    WhatsApp            │ Semua grup ▾ · Hari ini ▾
    Grup                │ ┌─────────────────────┬───────────────────────┐
    Pengingat           │ │ Waktu, judul, grup  │ Status layanan        │
    Kalender            │ │ dan status         │ Bot · WhatsApp        │
    Tugas               │ │                    │ Database · Backup     │
    …                   │ └─────────────────────┴───────────────────────┘
                        │ Aktivitas terbaru · Ringkasan pengiriman

Desktop memakai sidebar 224 px dan panel layanan sekitar 320 px. Pada tablet, panel layanan pindah ke bawah jadwal. Pada ponsel, navigasi dibuka melalui tombol Menu dan jadwal disusun sebagai daftar, dengan waktu, tujuan, serta status pada setiap baris. Gangguan yang membutuhkan tindakan muncul di atas jadwal, disertai tindakan seperti **Hubungkan WhatsApp** atau **Lihat antrean**.

Jadwal terdekat mendapat penekanan emerald. Ringkasan menampilkan grup aktif, pengingat aktif, pesan berhasil dan gagal, serta tugas selesai dan belum selesai. Panel layanan membedakan status bot dari status WhatsApp, menampilkan uptime, status database dan backup terakhir, serta menautkan detail CPU, RAM, dan disk. Tampilkan waktu pembaruan atau **Data tidak tersedia** saat pembacaan gagal. Angka nol berarti sistem memang mencatat nol kejadian.

## Sistem visual

| Token | Terang | Gelap |
| --- | --- | --- |
| Kanvas | #F3F6F5 | #0C1421 |
| Permukaan | #FFFFFF | #152234 |
| Teks utama | #15243A | #EFF5FA |
| Teks sekunder | #46586D | #ACBDD0 |
| Pemisah | #D8E1E6 | #354860 |
| Aksi primer | #006B52 | #56DAB0 |
| Teks aksi primer | #FFFFFF | #0C1421 |
| Fokus | #007B60 | #78E6C3 |
| Peringatan | #854D0E | #F8CA76 |
| Kegagalan | #A62938 | #FDA4AF |

Sidebar navy, permukaan solid, garis tipis, radius 8 px, dan ritme spasi 4/8 px. Gunakan Segoe UI dengan fallback system-ui. Judul halaman 28 px, judul bagian 18 px, teks operasional 14–16 px, dan digit tabular untuk waktu serta angka. Gunakan satu keluarga ikon garis. Status selalu memiliki label teks.

Arah anti-slop mengutamakan baris jadwal, tabel aktivitas, dan label tindakan yang spesifik. Hilangkan gradien dekoratif, deretan kartu statistik berulang, lencana generik, angka rekaan, dan grafik tanpa kebutuhan operasional.

## Navigasi

| Bagian | Halaman |
| --- | --- |
| Operasional | Ringkasan, WhatsApp, Grup, Pengingat, Kalender, Tugas |
| Konten | Template Pesan, Kontak, Modul |
| Pemantauan | Laporan, Log Aktivitas |
| Sistem | Backup & Pemulihan, Pengaturan Sistem, Bantuan |

Akses mengikuti izin akun. Filter grup selalu terlihat pada halaman yang memuat data lintas grup. Detail tugas, template, dan jadwal menampilkan nama atau alias grup. Sinkronisasi merujuk ke JID agar perubahan nama grup tidak mengubah pengaturannya. Modul yang belum tersedia disembunyikan dari navigasi.

## Alur utama

1. **Penyiapan WhatsApp.** Buat akun owner, tampilkan risiko pemblokiran pada koneksi WhatsApp tidak resmi, tampilkan QR dari provider, sinkronkan grup, lalu aktifkan grup pilihan. Bedakan status Terhubung, Menghubungkan, Menyambungkan ulang, Terputus, Perlu login, dan Gangguan. QR kedaluwarsa menyediakan tindakan **Muat ulang QR**.
2. **Pengingat.** Pilih tujuan yang telah diizinkan, atur pola serta waktu dalam WIB secara default, isi template, lalu tinjau pesan dan jadwal berikutnya. Sediakan **Simpan nonaktif** dan **Aktifkan pengingat**. Pengiriman manual meminta konfirmasi dengan tujuan dan preview pesan. Pengiriman berstatus tidak pasti ditandai **Perlu diperiksa**.
3. **Charisna Homestay.** Senin dan Kamis untuk Kos Depan, Selasa dan Jumat untuk Kos Belakang. Tampilkan hari libur pada kalender. Detail memuat checklist, tenggat, petugas, foto dokumentasi, kendala serta riwayat. Pengingat 07.00, 11.00, 14.00 dan rekap Jumat 17.00 dapat diedit. Jadwal awal berstatus nonaktif sampai owner menyetujui dan memilih grup. Pengingat lanjutan berhenti setelah tugas dikonfirmasi selesai.
4. **Administrasi.** Pengaturan jaringan menampilkan mode aktif dan alamat dashboard. Kontrol LAN dan remote dibatasi menurut izin. Pemulihan backup menampilkan tanggal, integritas dan dampak sebelum konfirmasi.

## Keadaan antarmuka

| Keadaan | Perilaku |
| --- | --- |
| Belum ada grup aktif | Tampilkan Kelola grup bagi pengguna yang berizin. |
| Filter tanpa hasil | Pertahankan filter dan sediakan Reset filter. |
| Memuat | Pertahankan ruang konten dan umumkan pemuatan untuk pembaca layar. |
| Gagal memuat | Tampilkan waktu pembacaan terakhir bila ada dan sediakan Coba lagi. |
| Validasi gagal | Pertahankan input, tandai kolom, dan fokuskan ringkasan kesalahan. |
| Tindakan penting | Sebutkan objek dan dampak. Kembalikan fokus setelah dialog ditutup. |

## Kriteria implementasi

Periksa kedua tema pada lebar 375, 768, 1024, dan 1440 px. Verifikasi fokus keyboard, kontras teks minimal 4,5:1, target sentuh 48 × 48 px pada ponsel, preferensi reduced motion, dan status yang terbaca tanpa warna. Jalankan alur koneksi dan pengiriman melalui provider mock. Gunakan jadwal, antrean dan metrik dari sistem setelah UI terhubung ke backend.

UI/UX Pro Max dijalankan dengan density 8 dan variance 4, dilengkapi pencarian panduan fokus dan validasi. Permukaan solid dan Segoe UI dipilih untuk dashboard lokal berbahasa Indonesia.
