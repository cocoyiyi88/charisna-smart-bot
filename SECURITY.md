# Keamanan
Dashboard mendengarkan 127.0.0.1 dan memeriksa Host serta Origin. Sesi berupa cookie HttpOnly SameSite=Strict dengan batas delapan jam. Kata sandi disimpan sebagai hash scrypt dengan salt acak. Percobaan masuk dibatasi.

Jaga akses ke akun Windows yang menyimpan database dan sesi WhatsApp. Saat ini sesi provider bergantung pada perlindungan profil pengguna Windows. Paket Windows lokal belum ditandatangani. Laporkan masalah langsung ke pengelola proyek tanpa menyertakan kredensial, QR atau file sesi.
