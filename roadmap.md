# Rencana tugas

- [x] Audit seluruh jalur WhatsApp terhadap dokumentasi resmi OneGate dan catat temuan.
- [x] Satukan pengiriman OneGate, perbaiki parameter template dan pesan uji, serta jalankan regresi (cadangan teks bila template ditolak, ID template penugasan diperbaiki).
- [ ] Verifikasi pengiriman nyata setelah login; tertahan jika sesi atau nomor tujuan belum tersedia.

- [x] Fix PostgreSQL UUID validation in event WhatsApp and honor handlers and consume retry promise errors.
- [x] Run retry and UUID regressions: 35 tests passed; preview build clean and signed-out event redirects to login without runtime errors.
- [ ] Verify event WhatsApp retry after login: blocked because a session cannot be supplied for this user-managed backend.

- [x] Perbaiki penolakan provider OneGate pada pencatatan notifikasi dan finalisasi klaim; diterapkan pada backend aktif dengan izin pengguna.
- [x] Uji migrasi tanpa menghapus riwayat pesan: 21 tes lulus; verifikasi aturan dan finalisasi OneGate pada backend aktif berhasil.
- [ ] Verifikasi pengiriman notifikasi OneGate dari event setelah login: sesi tidak dapat disediakan untuk backend yang dikelola pengguna; halaman tanpa sesi mengarah ke login tanpa error dan endpoint menolak akses tanpa login (401).

- [ ] Audit dan batasi seluruh akses data wasit Admin Kab/Kota ke wilayahnya pada RPC, RLS, tampilan, statistik, dan ekspor; Admin Provinsi tetap mencakup Sulawesi Selatan.
- [ ] Tambahkan serta jalankan tes aturan wilayah wasit dan verifikasi alur Admin Kab/Kota dengan akun nyata.

- [x] Simulasikan tiga event TEST tanggal sama melalui AFP, verifikasi tiga penolakan benturan wilayah; pengajuan panitia gagal karena trigger penautan live.
- [x] Uji dua klub, registrasi pemain dan pertandingan dengan akun uji; enam konfirmasi wasit dan tiga pertandingan manual AFP berhasil; pemain/tim tertahan trigger dan panitia tertahan RLS.
- [x] Jalankan smoke 10 akun, readback Match Center tiga wilayah, 300 permintaan baca dan 35 regresi; laporan tersedia di reports/MASS_TEST_2026-12-04.md.
- [ ] Retest E2E penuh pengajuan panitia, roster/tim, screening dan generator jadwal: terhalang rekonsiliasi trigger penautan, izin manajer, generator identitas pemain dan akses pertandingan live; perubahan aturan di luar lingkup permintaan pengujian.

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

- [x] Buat latar dan kartu pemain dua sisi ukuran 85,6 × 54 mm, siap cetak.
- [x] Pemindai membaca QR dan barcode batang; diuji dengan kamera tiruan dari kartu hasil cetak.
- [ ] Verifikasi kartu dan pemindaian dengan pemain nyata serta kamera ponsel: tertahan karena belum ada data pemain dan sesi login.

- [x] Tombol Scan QR di menu bawah ponsel (panitia dan wasit) menawarkan Scan Check-In (pemindai kartu) dan Scan Tiket; diuji dengan kamera tiruan dan data contoh.
