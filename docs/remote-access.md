# Akses privat dengan Tailscale HTTPS

Dashboard tetap tersedia pada `http://127.0.0.1:4317` di laptop server. Untuk perangkat lain, Tailscale Serve menangani HTTPS dan meneruskan permintaan ke bridge loopback. Bridge memeriksa identitas Tailscale dan origin sebelum meneruskan permintaan. Login dan izin grup tetap diperiksa Charisna. Reset akun awal, pemulihan SQLite, pemeliharaan worker, dan penautan WhatsApp dilakukan dari laptop server.

## Persiapan oleh admin tailnet

1. Pastikan MagicDNS dan HTTPS Certificates aktif di pengaturan DNS. Nama sertifikat tercatat di log Certificate Transparency publik. Setujui nama sebelum sertifikat diminta.
2. Tambahkan Service `csb-server` dengan endpoint `tcp:443` di konsol Tailscale. Tentukan perangkat bertag yang menjalankan bridge dan batasi akses Service pada pengguna yang diizinkan. Pertahankan aturan serta konfigurasi Serve aplikasi lain. Host Tailscale dengan identitas pengguna tidak memenuhi syarat menjadi Service host. [Panduan Tailscale Services](https://tailscale.com/docs/features/tailscale-services)
3. Siapkan konfigurasi bridge di direktori lokal di luar Git. Gunakan nama HTTPS Service aktual dan login Tailscale yang diizinkan, persis seperti yang dikirim oleh Serve. Klien masuk sebagai pengguna karena perangkat bertag tidak mendapatkan header identitas pengguna. [Header identitas Serve](https://tailscale.com/docs/features/tailscale-serve#identity-headers)

```json
{
  "origin": "https://csb-server.example.ts.net",
  "allowedLogin": "pengguna@example.com",
  "backendPort": 4317,
  "listenPort": 4319
}
```

4. Jalankan bridge pada host Serve yang dapat mencapai worker lokal. Di Windows, task **Charisna Smart Bot Tailscale Bridge** menjalankan `node.exe` dengan path absolut ke skrip dan konfigurasi. Task berjalan dengan hak pengguna biasa saat pengguna masuk ke Windows. Atur satu instans dan tiga percobaan restart dengan jeda satu menit. Jalankan task dari Task Scheduler untuk verifikasi awal. Bridge hanya mendengarkan pada `127.0.0.1:4319`.
5. Pada host bertag yang disetujui, jalankan perintah di bawah lalu setujui host di konsol Tailscale. Serve mengelola TLS, termasuk perpanjangan sertifikat. Periksa sertifikat di browser dan status Serve pada host setelah aktivasi. [Panduan HTTPS Tailscale](https://tailscale.com/docs/how-to/set-up-https-certificates)

```powershell
tailscale serve --service=svc:csb-server --https=443 http://127.0.0.1:4319
```

Gunakan hostname khusus agar cookie sesi browser terpisah dari layanan lain. Simpan file konfigurasi dan material autentikasi hanya di laptop server. Konfigurasi ini memakai Serve privat tanpa Funnel maupun penerusan port router.

Sebelum mengubah identitas host yang sudah melayani aplikasi lain, periksa dependensi pada identitas pengguna, aturan `autogroup:self`, atribut Funnel dan akses dari perangkat terkait. Untuk host bertag, pengguna yang membuka dashboard dari host itu sendiri dapat memakai URL localhost. [Dampak tag pada identitas perangkat](https://tailscale.com/docs/features/tags)

## Perangkat klien

| Perangkat | Langkah |
| --- | --- |
| Komputer utama Windows | Instal Tailscale, lalu masuk dengan akun Tailscale yang diberi akses. [Panduan Windows](https://tailscale.com/docs/install/windows) |
| Infinix Note 40 Pro+ | Instal Tailscale melalui Play Store, setujui sambungan VPN, lalu masuk ke tailnet yang sama. [Panduan Android](https://tailscale.com/docs/install/android) |
| Huawei MatePad SE 11 | Jika Play Store tidak tersedia, gunakan APK dari situs resmi Tailscale. Setujui sambungan VPN dan masuk ke tailnet yang sama. [Unduhan Android resmi](https://tailscale.com/download/android) |
| Laptop server | Buka dashboard lokal melalui tray atau `http://127.0.0.1:4317`. |

Setelah Service aktif, buka URL HTTPS yang diberikan admin. Masuk dengan akun Charisna yang sudah ada. Pada dashboard Owner, buka **Sistem → Akses perangkat lain** untuk melihat status dan menyalin URL. Perangkat klien hanya memerlukan Tailscale dan browser. Laptop server perlu tetap menyala.

## Verifikasi operasional

- Uji login Owner serta izin Viewer, Operator dan Administrator dengan grup uji. Pastikan browser mempercayai sertifikat.
- Uji dari komputer utama, Infinix, dan MatePad. Ulangi dari klien yang keluar dari Tailscale serta dari akun yang tidak diberi izin.
- Putuskan Tailscale pada klien, cek dashboard lokal dan heartbeat worker di laptop server, lalu sambungkan kembali dan cek pemulihan URL.
- Setelah izin reboot diberikan, periksa status service Tailscale, bridge, Serve, watchdog, dan jumlah worker yang membuka port produksi. Periksa periode kedaluwarsa sertifikat sebagai bagian dari pemeliharaan.
