# Audit Codebase AFP Sulsel

Tanggal pemeriksaan: 2026-12-26

## Ringkasan

ID Card pemain dan QR verifikasi sudah tersedia di perubahan lokal yang sedang dikerjakan. Sebelumnya QR hanya memverifikasi paspor publik dan tidak membuat catatan kehadiran pertandingan. Vertical slice check-in kini ditambahkan ke match sheet melalui RPC database yang dibatasi pada perangkat pertandingan yang ditugaskan dan admin sesuai wilayah. Draft migrasi 0053 belum diterapkan; integrasi database belum dapat dianggap siap produksi sampai staging dan role matrix lulus.

Audit kode ini mencakup ulang jalur pemain-roster-screening-match, izin operasional check-in, serta gate otomatis repository. Tidak ada koneksi ke database, eksekusi seed, atau penerapan migrasi.

## Gap Tersisa

### P1 - Seed akun dummy berbahaya untuk database bersama

Temuan pada audit 2026-12-25 tetap terbuka: `database/migrations/dummy_seed.sql` dan repair terkait mencampur seed akun dengan kredensial statis serta operasi penghapusan/pembaruan role dan tes fisik. Jangan menjalankan skrip itu pada staging bersama atau production. Pisahkan fixture lokal, hilangkan kredensial dari source control, dan gunakan guard lingkungan sebelum seed dapat dipanggil. Temuan ini dirujuk dari laporan sebelumnya; isi kredensial tidak dibaca atau dicetak ulang saat audit ini.

### P1 - Pendaftaran pemain gagal karena konflik nama di trigger barcode

Fungsi `player_private.generate_player_identity_codes()` pada [0022](../database/migrations/0022_player_identity_and_academic_journey.sql#L243) memakai variabel PL/pgSQL `registration_year` yang sama dengan kolom conflict target. Insert pemain pada PostgreSQL test gagal dengan pesan `column reference "registration_year" is ambiguous`, sehingga registrasi pemain dan fixture check-in tidak dapat berjalan. Draft repair [0054](../database/migrations/0054_fix_player_identity_code_generator.sql) mengganti nama variabel secara additive; preflight dan verifikasi lulus di container test, tetapi repair belum diterapkan di staging/production.

### P2 - Screening ulang tidak memberi izin kepada organizer tertaut

`validate_team_roster_screening()` di [0038](../database/migrations/0038_tournament_categories_and_event_config.sql#L373) mengizinkan manager tim, Admin Provinsi, atau pembuat event, tetapi tidak memeriksa `events.organizer_user_id`. Sementara projection detail screening di [0040](../database/migrations/0040_screening_desk_payment_and_roster_freeze.sql#L127) sudah mengizinkan organizer. Organizer dapat melihat detail tetapi berpotensi gagal menjalankan screening ulang. Selaraskan izin kedua jalur dan tambahkan tes organizer, pembuat event lain, manager, dan role yang ditolak.

### P2 - Screening ulang kategori mahasiswa tidak memeriksa afiliasi kampus

Fungsi screening pada [0038](../database/migrations/0038_tournament_categories_and_event_config.sql#L373) mengecek `school_id` aktif untuk kategori SD/SMP/SMA dan afiliasi klub untuk kategori klub, tetapi tidak punya cabang `MAHASISWA`. Validasi registrasi awal tidak cukup karena screening ulang harus mempertahankan kontrak yang sama. Tambahkan pemeriksaan riwayat akademik aktif ke kampus tim serta tes positif dan negatif.

### P2 - Tes database dan RLS belum menjadi gate CI

`bun run test` memvalidasi perilaku aplikasi dan kontrak source, bukan eksekusi RPC/RLS pada PostgreSQL. Workflow CI yang ditemukan tidak menjalankan tes database; `database/scripts/validate_sql_syntax.py` hanya mem-parsing pernyataan SQL tingkat luar dan tidak memvalidasi referensi objek atau body PL/pgSQL. Siapkan baseline sintetis terisolasi dan tes pgTAP/integrasi untuk matriks wasit, admin lintas wilayah, panitia, manajer, dan anon. Jangan arahkan harness ke production.

### P2 - Gate lint repository gagal luas

`bun run lint` menghasilkan 88.492 masalah: 88.473 error dan 19 warning, didominasi aturan Prettier/line ending. Lint terarah untuk file baru check-in bersih, tetapi lint pada file legacy yang disentuh tetap memunculkan debt formatting lama. Perbaiki bertahap per modul dan pasang gate yang dapat dipelihara; hindari rewrite massal yang mencampur perubahan fitur.

### P3 - Type checking dilemahkan oleh `@ts-nocheck`

Ada 24 direktif di `src/`, termasuk route tree generated; 23 lainnya berada pada source dan test non-generated. Hapus bertahap saat modul disentuh, mulai dari boundary auth/server yang memengaruhi akses data, dan tambahkan typecheck eksplisit pada CI.

## Status Fitur Check-in

- Match sheet menampilkan tab check-in hanya untuk wasit pertandingan yang ditugaskan atau admin yang lolos izin UI; RPC memeriksa ulang caller di database.
- QR memakai barcode ID Card pemain yang sudah ada. Check-in hanya menerima pemain verified dan eligible pada tim resmi dengan roster terkunci untuk match terkait.
- Tabel check-in menolak akses langsung client melalui grants, mengaktifkan RLS, dan mencatat satu check-in per pemain per pertandingan. Pemindaian ulang idempoten.
- Draft [0053](../database/migrations/0053_match_player_checkin.sql) berada di `database/` di luar managed migration history; pada 2026-12-26 diterapkan hanya ke container Docker test lokal, tidak ke staging atau production.
- Draft repair [0054](../database/migrations/0054_fix_player_identity_code_generator.sql) diterapkan setelah pgTAP pertama menemukan trigger barcode gagal; metadata verifikasi menyatakan fungsi security-definer tetap tidak dapat dipanggil langsung oleh client roles.
- Container test awalnya tidak memiliki tabel event/match dan helper regional. Setelah persetujuan eksplisit, database dibackup ke TEMP, di-reset tanpa seed, lalu CLI menerapkan 56 file dalam `supabase/migrations/` dari baseline `0000` sampai file timestamp terakhir. Preflight 0053 kemudian lulus, draft diterapkan, dan verifikasi metadata mengonfirmasi RLS aktif, tidak ada grant tabel ke client roles, `anon` tidak dapat menjalankan RPC, serta `authenticated` dapat.
- Fixture sintetis dan 21 assertion role-matrix pgTAP tersedia di [match_player_checkin_test.sql](../supabase/tests/match_player_checkin_test.sql). Setelah repair 0054 lokal, semua assertion lulus; hitungan profil, event, tim, pemain, dan akun auth sintetis setelah tes kembali nol karena transaksi rollback.
- Draft [0055](../database/migrations/0055_hybrid_tournament_team_registration.sql) menambahkan pendaftaran tim hybrid. Panitia organizer dapat mencari sekolah/klub terverifikasi dan roster eligible, tetapi RPC menolak panitia lain, mempertahankan pembatasan wilayah, dan menyimpan `manager_user_id` dari owner/manager organisasi. Manager organisasi tetap dapat memakai jalur self-registration lama. Mirror managed tersedia di [0054](../supabase/migrations/0054_fix_player_identity_code_generator.sql) dan [0055](../supabase/migrations/0055_hybrid_tournament_team_registration.sql); keduanya belum diterapkan ke staging/production.
- Sebelum deploy, jalankan preflight dan migrasi hanya pada staging yang disetujui, lalu verifikasi metadata dan uji assigned referee, admin dalam/luar wilayah, manajer, anon, pemain salah match, roster terkunci/tidak terkunci, pemain suspended/non-eligible, scan bersamaan, serta match selesai.
- Pastikan fungsi RPC terekspos pada Data API proyek tanpa memberi role client privilege langsung ke tabel check-in. Uji RLS/RPC dengan sesi tiap role; parser SQL bukan pengganti pengujian ini.

## Validasi

- `bun run test`: 97 file lulus, 1 dilewati; 487 tes lulus, 5 dilewati.
- `bun run build`: sukses; bundle client/server selesai.
- `python database/scripts/validate_sql_syntax.py`: seluruh migration draft/managed, skrip, dan tes pgTAP lulus parsing tingkat luar setelah mirror 0054/0055 ditambahkan.
- `bunx eslint` untuk tiga file baru check-in: lulus. Lint repository penuh tetap gagal seperti temuan di atas.
- Diagnostik TypeScript untuk helper, hook, scanner, komponen, route match, dan tes check-in: tidak ada error.
- `database/scripts/preflight_0053_match_player_checkin.sql` lulus pada container test setelah rebuild; `database/scripts/verify_0053_match_player_checkin.sql` lulus untuk metadata.
- pgTAP check-in menguji sesi assigned referee, Admin Provinsi, Admin Kab-Kota dalam/luar wilayah, manager, panitia organizer, dan anon pada container test lokal. Tes hybrid 0055 dibuat dengan 16 assertion dan belum dijalankan pada database; tidak ada uji staging, production, atau akses Data API proyek yang dilakukan. Container test dibiarkan hidup dan tidak di-seed.

## Batasan

Parser SQL tidak memvalidasi body PL/pgSQL. 0053 dan repair 0054 baru diuji pada container lokal; deployment production tetap menunggu backup, preflight, dan role-matrix pada staging melalui prosedur manual tim. Jangan jalankan seed ke production.

## Addendum: Direktori Pelatih AFP/AFK

Audit slice pelatih menemukan bahwa `tournament_official_directory` sudah menjadi sumber identitas pelatih dan `organization_official_affiliations` menyimpan peran serta sekolah/klub. Tabel tersebut dicabut akses langsung client; sebelum addendum ini, hanya RPC manajer organisasi yang tersedia, belum ada direktori admin AFP/AFK. Route administrasi juga belum mempunyai daftar pelatih.

Implementasi menambahkan RPC baca `get_admin_coach_directory_rpc`, hook React Query, dan route `/admin/coaches`. Hasil dibatasi pada afiliasi pelatih kepala/asisten yang aktif dan organisasi di wilayah terpilih. Admin Kab/Kota dikunci pada wilayah profil oleh database dan override lintas wilayah ditolak; Admin Provinsi dapat memilih seluruh Sulawesi Selatan atau satu kabupaten/kota. UI menyediakan pencarian, filter status/wilayah, paging, detail, dan tautan WhatsApp. Data identitas tidak dapat dibaca langsung dari tabel.

### Gap yang masih terbuka

- Direktori ini bersifat baca/kontak. Tambah, koreksi biodata/lisensi, verifikasi, dan pengaktifan/nonaktifkan belum diberikan kepada admin: identitas ofisial bersifat global dan dapat punya afiliasi lintas wilayah, sementara model saat ini belum menetapkan pemilik wilayah untuk perubahan biodata global. Menambahkan mutasi dari UI AFK sebelum kontrak ini dirancang berisiko mengubah data yang dipakai wilayah lain.
- Entri tanpa afiliasi pelatih kepala/asisten aktif pada sekolah/klub tidak tampil di daftar; tidak ada antrean rekonsiliasi untuk data ofisial orphan atau afiliasi yang dinonaktifkan.
- Migration `0060`/timestamp mirror adalah draft dan belum diterapkan. SQL parser hanya memeriksa sintaks luar; body PL/pgSQL, signature helper pada target, grant efektif, dan isolasi sesi AFK lintas wilayah belum diuji pada PostgreSQL. Penerapan kode harus menunggu migration diverifikasi di staging dan role matrix dijalankan.
- Temuan umum pada audit sebelumnya tetap menjadi pekerjaan terbuka sesuai status laporannya: fixture/seed dummy berbahaya untuk database bersama, deployment repair identitas pemain 0054, izin organizer dan screening mahasiswa, tes database/RLS sebagai gate, lint repository yang gagal luas, serta `@ts-nocheck` pada source legacy. Addendum ini tidak menyatakan seluruh temuan tersebut telah diperbaiki.

### Runbook migration 0060

1. Pastikan role, tabel, kolom wilayah, dan helper otorisasi cocok dengan asumsi migration menggunakan `database/scripts/preflight_0060_admin_coach_directory.sql` pada staging yang disetujui.
2. Setelah backup dan persetujuan tim database, terapkan draft `database/migrations/0060_admin_coach_directory.sql` melalui prosedur manual. Jangan menjalankannya di production dari agent atau menganggap mirror Supabase berarti sudah diterapkan.
3. Jalankan `database/scripts/verify_0060_admin_coach_directory.sql`, lalu uji dengan sesi Admin AFP, Admin AFK wilayah A, Admin AFK wilayah B, role non-admin, dan anon. Pastikan AFK A tidak dapat membaca hasil AFK B meski mengirim `p_region_id` wilayah lain; pastikan organisasi dan wilayah pada respons juga tersaring.
4. Deploy route/hook hanya setelah RPC lolos verifikasi staging. Rollback aplikasi tidak perlu menghapus function additive tersebut.

### Validasi addendum

- Migration baru lulus `python database/scripts/validate_sql_syntax.py`; pemeriksaan ini tidak mengeksekusi function body atau database.
- Kontrak slice: 3 tes terarah lulus; suite Vitest lulus 101 file/508 tes, 1 file/5 tes dilewati. Build lulus dan ESLint terarah untuk file yang disentuh bersih.
- Preflight dan skrip verifikasi adalah runbook read-only yang belum dijalankan ke staging. Diagnostik VS Code bersih untuk hook, route, dan navigasi.
- Tidak ada koneksi, migrasi, reset, seed, atau perubahan data staging/production yang dilakukan.

## Addendum: Registrasi dan Verifikasi Pemain AFP/AFK

Pendaftaran kini dikhususkan untuk manager sekolah/klub aktif. Route admin tidak menampilkan form pendaftaran; AFP/AFK tetap memakai direktori regional yang sudah ada, dengan aksi `Lihat detail` menuju detail dan verifikasi. NIK tidak lagi ditampilkan pada baris tabel, tetapi tetap tersedia pada dialog verifikator yang dilindungi RLS.

Draft `0061_player_registration_boundaries.sql` dan mirror `20261226233000_player_registration_boundaries.sql` menambahkan `registered_school_id`/`registered_club_id`, RPC `register_player_for_organization_rpc`, serta trigger yang mengambil wilayah dari organisasi dan membuat sumber registrasi immutable. Direct `INSERT` ke `players` dicabut dari client roles; RPC menolak admin/panitia dan menolak NIK/NISN yang sudah terdaftar. NISN diberi unique partial index setelah preflight memastikan tidak ada duplikasi. Akses AFK tetap dibatasi `kabupaten_kota_id` dari profil di RPC 0059 dan RLS pemain.

Manager tetap dapat mengakses pemain terdaftar melalui asal organisasi, riwayat sekolah aktif, afiliasi klub aktif, atau kontrak `created_by` lama. Mutasi afiliasi klub sekarang menggunakan RPC terbatas ke manager klub pemilik pendaftaran; write langsung ke tabel afiliasi dicabut dari client. KIA diterima sebagai alternatif KK oleh UI dan trigger verifikasi database.

### Gap dan risiko tersisa

- Kolom asal organisasi baru nullable untuk kompatibilitas data lama. Tidak dilakukan backfill otomatis karena `created_by`, riwayat akademik, dan afiliasi historis dapat menunjuk organisasi yang berbeda; pemain lama tanpa asal kanonik tetap ditandai `Belum tercatat` pada detail. Diperlukan rekonsiliasi manual sebelum kebijakan asal diwajibkan untuk semua row.
- NIK dan NISN menangkap duplikasi identitas yang sama, tetapi dua pendaftaran dengan NIK berbeda dan tanpa NISN tetap memerlukan review manual; belum ada pencocokan fuzzy atau alur tautkan-ke-pemain untuk kasus tersebut.
- Pembuatan row identitas dan upload foto/dokumen masih beberapa request client. Cleanup best-effort menangani error yang tertangkap, tetapi browser tertutup/offline dapat meninggalkan pendaftaran pending atau file orphan. RPC atomik untuk metadata tidak dapat membuat upload Storage menjadi transaksi bersama; perlu status draft/submission dan job rekonsiliasi sebagai pekerjaan berikutnya.
- Migration menambah FK, index NISN, mengganti function trigger/RLS, dan mencabut grant; lakukan preflight, estimasi ukuran index, serta uji pada clone staging. Ini draft, belum diterapkan.
- Fixture pgTAP 22 assertion disiapkan untuk AFP, AFK dua wilayah, manager, panitia, anon, duplicate identity, dan KIA. Fixture belum dijalankan pada PostgreSQL lokal/staging; parser SQL hanya mengecek sintaks statement, bukan body PL/pgSQL atau perilaku RLS.

### Runbook 0061

1. Pastikan state remote migration 0059/0060 dan 0054 terlebih dahulu; jangan mengasumsikan riwayat remote dari file lokal atau exit code CLI. Jangan push dari sesi ini.
2. Jalankan `database/scripts/preflight_0061_player_registration_boundaries.sql` di staging terisolasi. Tinjau duplikasi NISN dan skema helper/owner sebelum lanjut.
3. Terapkan draft `database/migrations/0061_player_registration_boundaries.sql` melalui persetujuan tim database. Verifikasi dengan `database/scripts/verify_0061_player_registration_boundaries.sql`.
4. Jalankan `supabase/tests/player_registration_boundaries_test.sql` pada database test terisolasi setelah dependensi tersedia; semua fixture rollback. Lakukan juga uji UI dengan sesi aktif.
5. Deploy aplikasi sesudah RPC tersedia. Jangan menganggap migration mirror sebagai bukti sudah diterapkan. Jika deployment kode dibatalkan, biarkan objek additive; jangan drop kolom/index/function otomatis.

### Validasi addendum

- Tes terarah source: 38 tes lulus untuk workflow boundaries, adaptive registration, identity verification, dan dashboard organisasi.
- Suite Vitest penuh: 101 file lulus, 1 dilewati; 513 tes lulus, 5 dilewati. Build lulus.
- ESLint seluruh file terkait lulus saat aturan formatter dinonaktifkan. Lint normal masih melaporkan formatter/line-ending legacy pada file touched; tidak dilakukan format massal.
- Parser SQL lulus untuk migration 0061, preflight, verify, dan fixture pgTAP. Plan fixture cocok: 22 assertion.
- Belum menjalankan pgTAP, migration, preflight terhadap database, staging, maupun remote.