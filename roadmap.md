# Rencana tugas

- [x] Audit sinkronisasi pengajuan penyelenggara dan persetujuan AFP/AFK: petakan 13 temuan, verifikasi data read-only, dan jalankan 54 tes terkait; laporan tersedia untuk persetujuan tanpa perubahan aplikasi atau data.

- [x] Perbaiki shell mobile: header, navigasi, safe-area dan dialog.
- [x] Terapkan daftar/detail mobile pada persetujuan event dan akun.
- [x] Rapikan tab event, dashboard penyelenggara dan pusat kendali.
- [x] Tambahkan roster mobile, klasemen ringkas dan kontrol lembar laga ramah sentuh.
- [x] Jalankan regresi: 82 berkas / 392 tes lulus; preview tanpa sesi bebas overflow pada 360, 393 dan 1280px; komponen header, dossier dan menu diuji terisolasi dengan data uji.
- [ ] Verifikasi alur mobile menggunakan akun nyata pada persetujuan, dashboard, screening, klasemen dan lembar laga: terhalang sesi login yang tidak dapat disediakan untuk backend yang dikelola pengguna.

- [x] Pulihkan impor kontak pemohon pada Persetujuan Event dan selesaikan kesalahan pemeriksaan kode terkait; pemeriksaan otomatis berhasil.
- [x] Jalankan pengujian regresi kontak pemohon, dossier persetujuan, dan dokumen rekomendasi; 29 tes lulus.
- [x] Verifikasi ekspor fungsi kontak pada browser dan pengalihan Persetujuan Event tanpa sesi ke login; tidak ada error runtime.
- [ ] Verifikasi dossier Persetujuan Event setelah login: sesi admin tidak dapat disediakan untuk backend yang dikelola pengguna.

- [x] Siapkan skrip rekonsiliasi WhatsApp lokal tanpa eksekusi database.
- [x] Tambahkan panduan migrasi aman dan instruksi Copilot.
- [x] Validasi sintaks SQL serta kelengkapan file; siap disimpan di repositori.

- [x] Pulihkan pemuatan fungsi izin turnamen melalui impor langsung dengan kompatibilitas pemanggil lama.
- [x] Selesaikan kesalahan pemeriksaan kode yang menghambat pembaruan preview; pemeriksaan otomatis berhasil.
- [x] Uji izin dan regresi: 371 tes lulus; pembukaan event tanpa sesi mengarah ke login tanpa kesalahan runtime.
- [ ] Verifikasi detail event setelah login: terhalang sesi yang tidak dapat disediakan untuk akun backend yang dikelola pengguna.