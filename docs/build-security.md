# Audit tooling Windows

npm audit melaporkan 11 paket terdampak dengan tingkat sedang melalui tiga advisori dasar. Audit produksi melaporkan nol temuan. Rantai tooling tidak menjadi dependency runtime aplikasi.

| Advisori | Dampak pada build |
| --- | --- |
| GHSA-c6wh-w8c3-cv3g | Pola ignore absolut dapat terabaikan ketika root/cwd mengandung kurung kurawal. Dampaknya adalah file yang seharusnya dikecualikan berpotensi ikut terpilih dalam konteks yang terdampak. |
| GHSA-g3hv-75wg-m249 | Pola glob yang dikendalikan pihak lain dapat memperberat proses pencocokan hingga mengganggu ketersediaan build. |
| GHSA-c859-jr93-m5j4 | Escape pola pada versi terdampak dapat menghasilkan hasil pencocokan yang keliru. |

Matcher Windows app-builder-lib yang menggunakan minimatch 10 kini diarahkan ke 11.0.11. Jalur minimatch 3 dan 5 yang dipakai caller lama tetap memakai major awal. minimatch 9 di jalur pembangun universal macOS, serta glob lama di rantai ASAR dan installer, masih tercatat. Penggantian global lintas major tidak diterapkan karena pemanggil lama menggunakan API yang berbeda.

Build menggunakan daftar file yang eksplisit dan direktori sumber tanpa kurung kurawal. Jangan menjalankan packaging dari sumber yang tidak dipercaya. Periksa isi paket dan daftar file yang akan diunggah sebelum membuat release. Hasil audit dapat berubah setelah database advisori npm diperbarui.
