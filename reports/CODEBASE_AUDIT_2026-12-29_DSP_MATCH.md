# Audit Codebase AFP Sulsel: DSP dan Match Sheet

Tanggal: 2026-12-29  
Jenis: review statis seluruh workspace dengan pendalaman pada alur DSP/match sheet, tes aplikasi, typecheck, parser SQL, dan build. Tidak ada koneksi atau perubahan database.

## Ringkasan

Alur DSP sebelumnya tidak mempunyai batas T-30. RPC save mengizinkan manajer mengubah lineup selama status pertandingan masih `scheduled`, sedangkan trigger hanya mengunci perubahan setelah kickoff. Petugas pertandingan bisa membaca/mengelola DSP dari match route, tetapi tidak ada permintaan review yang tercatat. Match summary sudah mempunyai versi landscape, namun belum mempunyai mekanisme yang mengukur konten aktual sebelum mencetak; jumlah insiden dan catatan yang panjang dapat memecah dokumen.

Perubahan source menambahkan batas T-30, antrean privat permintaan DSP, review oleh operator pertandingan, informasi status kepada tim, serta skala cetak dinamis satu halaman landscape tanpa membuang kejadian. SQL masih draft eksternal dan belum diterapkan. Karena itu perilaku database target belum dapat dinyatakan aktif.

## Temuan Prioritas

### P1 - Database belum menegakkan batas T-30 sampai draft 0074 diterapkan

Draft `database/migrations/0074_match_lineup_submission_deadline.sql` menambah trigger yang menolak semua mutasi lineup setelah T-30, request RPC manajer, status RPC yang dibatasi berdasarkan tim, dan review RPC petugas. Persetujuan memanggil kembali `save_match_team_lineup_rpc` sehingga validasi roster/kapten/kiper yang sudah ada tetap dijalankan dalam transaksi. RLS aktif dan akses tabel request langsung dicabut.

Draft belum diterapkan atau dipasangkan ke migration CLI. Sebelum deployment, lakukan preflight pada staging yang disetujui, review fungsi dan ACL efektif, lalu uji dengan sesi manajer klub/sekolah, Wasit 1/2/3, Match Commissioner, Panitia event terkait/lain, Admin Provinsi, Admin Kab/Kota dalam/luar wilayah, dan anon. Tes wajib mencakup tepat T-30, approval/rejection, self-approval, request ganda, roster yang berubah menjadi tidak eligible, serta review bersamaan dengan kickoff. Parser sintaks tidak membuktikan body PL/pgSQL, trigger ordering, RLS, atau hak efektif.

### P1 - Suite penuh masih gagal pada tes organisasi/registrasi

`bun run test`: 596 lulus, 8 gagal, 11 dilewati dari 615 tes. Kegagalan berada di lima file: `tournamentRegistrationWizard.test.ts`, `organizationTournamentConnectivity.test.ts`, `matchRefereePlacementAndRoleBoundaries.test.ts`, `organizationDashboardGapClosure.test.ts`, dan `organizationDashboardAndRoles.test.ts`. Tes terarah DSP, batas waktu, dan cetak lulus; kegagalan ini tidak berasal dari file alur DSP yang diubah. Perlu triase terpisah sebelum menganggap gate repo lulus.

### P1 - Build membuat artefak tetapi berakhir dengan exit code 1

`bun run build` menghasilkan bundle dan `.output/nitro.json`, tetapi command berakhir dengan code 1. Filter log yang dijalankan hanya menampilkan keberhasilan bundling; sumber exit non-zero tidak terisolasi. Jangan menyebut build sebagai lulus sampai exit status tersebut ditemukan dan ditutup.

### P2 - Persetujuan belum mengirim notifikasi push

Tim melihat deadline dan status request di halaman editor DSP; query status diperbarui setiap 15 detik selama halaman terbuka. Tidak ada email/WhatsApp/push ketika petugas menyetujui atau menolak. Manajer yang tidak sedang membuka editor tidak menerima pemberitahuan. Tambahkan notifikasi hanya setelah kontrak channel/template dan preferensi penerima disetujui.

### P2 - Request pending belum dapat dibatalkan atau diganti oleh tim

Satu request pending per tim/laga mencegah duplikasi, tetapi tim harus menunggu petugas menolak atau menyetujui sebelum dapat mengajukan payload baru. Pertimbangkan aksi pembatalan oleh pemohon sebelum kickoff; jika ditambah, audit status dan kontrol database harus tetap mencegah pembatalan oleh pihak lain.

### P2 - Fit satu halaman belum diverifikasi melalui print driver

Laporan memakai A4 landscape bernama khusus, mengukur tinggi lembar pada event `beforeprint`, lalu menyesuaikan `zoom` dan lebar sambil mempertahankan seluruh kejadian. Tes saat ini menguji kalkulasi skala dan kontrak source, bukan jumlah halaman dari browser/PDF. Driver/browser dapat berbeda; lakukan validasi screenshot/PDF landscape pada data ringan dan padat sebelum produksi. Pada pertandingan dengan banyak insiden, seluruh informasi dipertahankan tetapi teks dapat menjadi sangat kecil.

### P2 - Audit repository luas masih memiliki residual lint dan integrasi

Lint terarah pada source yang disentuh bersih dengan rule Prettier dikecualikan; repo memiliki debt format/line-ending yang dilaporkan audit sebelumnya dan belum diperbaiki secara massal. Audit baseline [2026-12-27](CODEBASE_AUDIT_2026-12-27.md) juga mencatat kebutuhan tes database/RLS, import database yang belum atomik, dan validasi operasional provider/storage/backup. Hal-hal itu di luar perubahan DSP ini dan belum diverifikasi ulang terhadap production.

## Perubahan pada Slice Pertandingan

- Batas sumber kebenaran memakai `event_matches.scheduled_kickoff` dan `clock_timestamp()`; sebelum T-30 save langsung, pada/selewat T-30 request perlu review, dan setelah kickoff request/review ditutup.
- Hak review mengikuti `can_operate_match_checkin`: petugas assigned, Match Commissioner, Panitia event terkait, Admin Provinsi, dan Admin Kab/Kota sesuai wilayah. Pemohon tidak dapat menyetujui request sendiri.
- Informasi deadline, status terakhir, reviewer, dan catatan penolakan ditampilkan pada editor tim. Editor gagal-tertutup bila status deadline tidak bisa diverifikasi.
- Match route menyamakan editor dengan predicate operator database dan menyediakan panel review. Approval queue menampilkan roster yang diminta serta alasan saat menolak.
- Match summary tetap memuat semua kejadian, lineup, skor tiap fase, foul/timeout dan tanda tangan. Sebelum cetak, ukuran disesuaikan ke satu halaman A4 landscape; skala akan mengecil jika konten terlalu padat.

## Bukti Validasi

- Tes terarah: 22 lulus pada workflow DSP, batas T-30, match summary dan dokumen cetak.
- `bun run typecheck`: lulus.
- ESLint terarah untuk file perubahan, dengan `prettier/prettier` dimatikan untuk menghindari debt CRLF lama: lulus.
- `python database/scripts/validate_sql_syntax.py`: 241/241 file SQL lulus parser tingkat luar.
- `bun run test`: 596 lulus, 8 gagal, 11 dilewati; kegagalan organisasi/registrasi dicatat di atas.
- `bun run build`: artefak dibuat, command code 1; belum lulus.
- Tidak menjalankan preflight, migration, reset, seed, push, atau query ke database/staging/production.

## Urutan Deployment

1. Pastikan DBA/Lovable menyetujui jalur migration database-only atau menetapkan padanan CLI; file 0074 saat ini bukan migration applied.
2. Pada staging terisolasi, jalankan `database/scripts/preflight_0074_match_lineup_submission_deadline.sql`, review skema/ACL dan role matrix, lalu terapkan draft secara manual sesuai prosedur tim.
3. Jalankan `database/scripts/verify_0074_match_lineup_submission_deadline.sql` dan tes RPC/trigger dengan sesi role terpisah, termasuk race approval-kickoff.
4. Baru deploy UI yang memanggil RPC tersebut. Uji satu halaman cetak melalui preview/PDF pada browser yang dipakai operator.
5. Jangan terapkan ke production sebelum seluruh precondition dan blocker staging ditutup.