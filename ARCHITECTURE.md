# Arsitektur

Electron membuka dashboard dan mengelola proses latar belakang Windows. Worker menjalankan HTTP lokal, SQLite, scheduler, dan provider WhatsApp. Profil mock terpisah dari produksi. [Arsitektur dan database](docs/arsitektur-dan-database.md)

Akses privat menambahkan host Tailscale userspace dan bridge HTTP loopback di depan worker. Pemeriksaan login, role, dan grup tetap berada di worker. [Arsitektur akses privat](docs/remote-access.md)
