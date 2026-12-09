# Sesi RC bersama Owner

## Pemeriksaan operasional 10 Desember 2026

- Setelah reboot yang disetujui, masuk ke akun Windows pengelola Charisna. Catat waktu boot, PID worker dan induk watchdog, listener 4317, kedua task Tailscale, listener 4319 dan respons HTTPS Charisna serta Serve lama.
- Untuk uji WhatsApp, Owner memilih satu grup percobaan terisolasi dan mengizinkan jendela penautan. Periksa kembali pengingat, antrean, dan kemungkinan balasan dari grup lain. Dari dashboard lokal, gunakan sesi yang masih valid atau Owner memindai QR bila diperlukan. Izin terpisah diperlukan sebelum pesan uji dikirim.
- Di Infinix dan MatePad, pastikan Tailscale terbaru tersambung ke tailnet yang sama, perangkat muncul di Machines, dan browser memakai hostname HTTPS Service. Catat pesan browser jika gagal. Untuk galat DNS, periksa apakah perangkat memakai DNS Tailscale. Untuk timeout, bandingkan Wi-Fi dan data seluler. [Panduan Android](https://tailscale.com/docs/install/android) · [Diagnosis DNS](https://tailscale.com/docs/reference/troubleshooting/resolve-domain-names-failure)

## Prosedur upgrade dan rollback

Gerbang ini berlaku sebelum tag RC. Gunakan installer kandidat yang checksum-nya cocok dengan manifest. Aset kandidat belum ditandatangani.

1. Tentukan jadwal sebelum menyentuh instalasi aktif. Periksa versi, schema, direktori data, profil production dan port. Periksa integritas backup SQLite. Simpan snapshot aktif dan lokasi pemulihan.
2. Hentikan worker lama melalui mekanisme yang sesuai dengan versi terpasang. Pada kandidat baru, petugas Owner bisa membuka Sistem → Backup dan hentikan worker. Pastikan proses dan port lama benar-benar berhenti sebelum instalasi.
3. Pasang kandidat di atas instalasi yang ada. Masuk sendiri dengan akun Owner lama. Cocokkan grup, pengingat, foto, schema dan lokasi data. Jangan mengaktifkan WhatsApp nyata atau mengirim pesan sampai disetujui.
4. Uji dashboard localhost dan HTTPS privat dari komputer utama, Infinix Note 40 Pro+, serta Huawei MatePad SE 11. Gunakan sertifikat yang dipercaya klien. Jangan menambahkan port publik atau mengecualikan validasi sertifikat.
5. Dalam jendela terpisah yang disetujui, uji login Windows, startup, dashboard ditutup, reboot, dan pemulihan koneksi. Reboot dapat menginterupsi soak, jadi jadwalkan setelah run mock selesai atau dokumentasikan penghentiannya.
6. Setelah izin WhatsApp nyata diberikan, cabut atau jeda semua target produksi yang tidak ikut uji. Pilih satu grup percobaan, pindai QR, periksa persistensi sesi dan reconnect. Minta izin terpisah sebelum mengirim teks atau lampiran nyata.

Rollback: backup data schema 4 terbaru, hentikan worker, dan uji snapshot schema 3 sebelum upgrade di lokasi terisolasi. Beta.2 tidak membuka schema 4. Periksa pemulihan backup, login, dan antrean sebelum mengalihkan instalasi aktif. Sesi WhatsApp dan berkas lokal tetap pada profil produksi yang sama.

Catatan preflight 9 Desember 2026. Snapshot produksi yang diverifikasi merupakan skema 0, sehingga untuk rollback gunakan snapshot skema aktual sebelum upgrade dan pasangan executable yang kompatibel. Kandidat telah membuka salinan snapshot sebagai production tanpa Setup Owner. Port 4317 masih ditempati worker lama yang meminta setup. Jangan membuat Owner baru di sana. Untuk sesi aktif, verifikasi kembali snapshot jika data berubah sejak pembuatannya dan hentikan worker lama hanya setelah Owner menyetujui jendela upgrade.
