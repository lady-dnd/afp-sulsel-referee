# Audit Codebase AFP Sulsel

Tanggal pemeriksaan: 2026-12-25

## Ringkasan

Alur turnamen memiliki fondasi yang cukup lengkap: organisasi sekolah, identitas pemain, registrasi tim atomik, screening, penguncian roster, draw/jadwal, DSP, match sheet, klasemen, dan sertifikat. Pemeriksaan otomatis aplikasi bersih pada Vitest dan build, tetapi belum ada bukti uji integrasi database pada sesi ini. Seed uji sudah disiapkan terpisah sebagai script local/staging dan tidak dijalankan.

## Temuan Prioritas

### P1 - Seed akun lama berisiko mengubah data non-test

[`database/migrations/dummy_seed.sql`](../database/migrations/dummy_seed.sql) bukan migration schema biasa: script membuat/memperbarui akun `auth.users`, profil dan role, menggunakan kredensial bersama yang ditanam di file, serta menghapus baris role dan tes fisik untuk ID seed. Jangan jalankan file tersebut pada production atau database bersama. Pisahkan seed akun ke fixture lokal dengan guard environment dan hilangkan kredensial statis dari repositori.

### P2 - Screening ulang tidak mengakui organizer event

[`database/migrations/0038_tournament_categories_and_event_config.sql`](../database/migrations/0038_tournament_categories_and_event_config.sql) membatasi `validate_team_roster_screening()` ke manager tim, admin provinsi, atau pembuat event. Sementara [`database/migrations/0040_screening_desk_payment_and_roster_freeze.sql`](../database/migrations/0040_screening_desk_payment_and_roster_freeze.sql) sudah mengakui `organizer_user_id` untuk detail screening. Akibatnya panitia yang menjadi organizer tetapi bukan `created_by`/manager dapat membuka detail screening, namun mutasi screening ulang melalui [`src/hooks/useTournamentTeams.ts`](../src/hooks/useTournamentTeams.ts) berpotensi ditolak. Selaraskan pemeriksaan otorisasi dengan kontrak organizer yang dipakai UI dan tambahkan tes role.

### P2 - Screening mahasiswa tidak memeriksa afiliasi kampus

Registrasi pada [`database/migrations/0042_cross_region_school_tournaments.sql`](../database/migrations/0042_cross_region_school_tournaments.sql) mensyaratkan riwayat akademik untuk kategori `MAHASISWA`, tetapi fungsi screening di `0038_tournament_categories_and_event_config.sql` hanya memeriksa afiliasi sekolah untuk SD/SMP/SMA. Validasi awal menahan data tidak valid saat submit, tetapi screening ulang tidak mengulangi kontrak yang sama. Tambahkan pemeriksaan `school_id` aktif untuk `MAHASISWA` dan tes negatif/positif.

### P2 - Uji DB tournament belum menjadi gate otomatis

Tes Vitest mencakup helper, scheduler, screening, standings, dan workflow UI, tetapi tidak membuktikan kontrak RPC/RLS dengan PostgreSQL untuk skenario organizer, dokumen pemain, dan satu turnamen lengkap. `database/scripts/validate_sql_syntax.py` hanya memeriksa parsing 80 file SQL, bukan dependency, constraint, policy, atau hasil RPC. Tambahkan integration test ke database Docker terisolasi dengan akun `.env.local`; jangan mengarahkan harness ke production.

### P2 - Lint repository tidak lulus

`bun run lint` gagal dengan 88.217 temuan (88.198 error, 19 warning); output yang terlihat didominasi `prettier/prettier`, termasuk karakter akhir baris pada file konfigurasi. Build dan test lulus, jadi kegagalan ini terutama memblokir gate kualitas/format, bukan bukti build rusak. Inventarisasi `.output`/baris akhir dan terapkan format secara terkontrol, jangan melakukan rewrite massal selama perubahan fitur.

### P3 - Debt type-check masih tersebar

Pemindaian menemukan 23 file dengan `@ts-nocheck` di source selain route tree generated, termasuk hook dan route non-turnamen. Ini melemahkan deteksi kontrak antarmuka; hapus bertahap per file ketika disentuh dan pasang typecheck eksplisit sebagai CI gate.

## Validasi yang Dijalankan

- `bun run test`: 96 file lulus, 1 dilewati; 481 tes lulus, 5 dilewati.
- `bun run build`: sukses.
- `python database/scripts/validate_sql_syntax.py`: 80/80 file SQL yang tersedia lulus parsing sebelum seed baru ditambahkan.
- `bun run lint`: gagal seperti temuan di atas.
- Tidak membaca `.env`, tidak menghubungkan database, dan tidak menjalankan seed/migration.

## Data Uji Live Management

Script [`database/scripts/seed_tournament_live_management.sql`](../database/scripts/seed_tournament_live_management.sql) menyiapkan empat sekolah dummy, 10-14 pemain per sekolah (sesuai batas kategori), dokumen metadata sintetik, afiliasi akademik aktif, dan empat entri tim lewat RPC registrasi yang dipakai aplikasi. Script membutuhkan event berstatus `DISETUJUI`, kategori sekolah aktif yang masih terbuka, role panitia organizer, dan akun admin provinsi yang sudah ada.

Script berhenti default sampai nilai konfirmasi local/staging dan UUID event/kategori diisi. Script tidak membuat auth user atau pertandingan, tidak menghapus data, dan tidak mengunggah file ke Storage. Setelah dijalankan di database terisolasi, panitia dapat menguji screening/pembayaran/penguncian roster, lalu draw dan jadwal dari UI; pertandingan live dimulai setelah jadwal dibuat dan wasit dikonfirmasi.