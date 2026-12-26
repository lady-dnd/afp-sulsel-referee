# Migrasi lokal AFP Sulsel

Folder ini menyimpan **draft SQL untuk database production eksternal** yang dikelola tim di VS Code. Tidak ada runner yang menerapkan SQL ke database dan tidak ada koneksi production yang disimpan di repo. GitHub Actions hanya memeriksa sintaks SQL; penambahan file tidak menjalankan SQL.

## Validasi sintaks di CI

Workflow `.github/workflows/validate-database-sql.yml` menjalankan `database/scripts/validate_sql_syntax.py` pada draft migrasi dan skrip audit. Pemeriksaan memakai parser PostgreSQL `pglast`; ini hanya memvalidasi sintaks pernyataan SQL tingkat luar. Workflow tidak mengeksekusi SQL, memvalidasi referensi terhadap skema AFP, atau memeriksa sintaks di dalam body PL/pgSQL. Preflight, verifikasi metadata, pengujian RLS dengan sesi tiap role, dan uji aplikasi tetap harus dilakukan di staging sesuai prosedur di bawah.

## Struktur dan sumber kebenaran

```text
drizzle/migrations/                  # Riwayat yang dikelola Lovable; jangan diedit
database/
  migrations/
    0011_add_whatsapp_settings.sql   # Draft rekonsiliasi; tidak terdaftar di journal
    0012_add_referee_bank_and_honor_disbursement.sql # Draft honor; tidak terdaftar di journal
    0013_event_match_sheet.sql       # Draft match sheet; tidak terdaftar di journal
    0014_referee_assessments.sql   # Draft evaluasi teknis wasit; tidak terdaftar di journal
    0015_referee_license_fitness_logbook.sql # Draft logbook lisensi/tes; tidak terdaftar di journal
    0016_digital_match_sheet.sql    # Draft extension match sheet; tidak terdaftar di journal
    0018_event_recommendation.sql   # Draft biodata pemohon dan surat rekomendasi resmi
    0019_protect_applicant_contact_privacy.sql # Draft pemisahan kontak pemohon event dengan RLS
    0020_referee_assessor_grading_enhancements.sql # Draft RPC leaderboard dan publication lock penilaian
    0021_referee_license_fitness_readiness.sql # Draft lisensi permanen, fitness tahunan, readiness dispatcher
    0038_tournament_categories_and_event_config.sql # Draft config kategori, statistik kuota, RLS, dan screening usia
    0039_atomic_team_registration_and_officials.sql # Draft pendaftaran atomik, ofisial tim, dan validasi roster FFI
    0040_screening_desk_payment_and_roster_freeze.sql # Draft meja keabsahan, audit pembayaran, dan roster freeze
    0041_tournament_draw_schedule_and_dsp_lineup.sql # Draft undian anti-collision, jadwal matchday, dan DSP resmi
    README.md
  scripts/
    verify_whatsapp_settings.sql     # Audit read-only, tidak mencetak secret
    verify_referee_license_fitness.sql # Verifikasi metadata logbook tanpa membaca isi
    preflight_0012_honor_disbursement.sql # Preflight read-only sebelum draft 0012
    verify_0012_honor_disbursement.sql # Verifikasi metadata sesudah draft 0012
    verify_0016_digital_match_sheet.sql # Audit metadata read-only extension match sheet
    preflight_0018_event_recommendation.sql # Preflight read-only sebelum draft 0018
    verify_0018_event_recommendation.sql # Verifikasi metadata sesudah draft 0018
    preflight_0019_event_applicant_contact_privacy.sql # Preflight read-only sebelum draft 0019
    verify_0019_event_applicant_contact_privacy.sql # Verifikasi metadata sesudah draft 0019
    verify_0020_referee_assessor.sql # Verifikasi RPC dan publication lock sesudah draft 0020
    preflight_0021_referee_license_fitness.sql # Preflight read-only sebelum draft 0021
    verify_0021_referee_license_fitness.sql # Verifikasi metadata dan RPC sesudah draft 0021
    preflight_0038_tournament_categories_and_event_config.sql # Preflight read-only sebelum draft 0038
    verify_0038_tournament_categories_and_event_config.sql # Verifikasi metadata, grants, RLS, dan trigger sesudah draft 0038
  templates/
    migration.sql.template          # Salin sebelum menulis perubahan baru
  COPILOT_INSTRUCTIONS.md
```

`private_whatsapp_settings` sudah didefinisikan pada migrasi historis `0003`. Draft `0011` hanya untuk production eksternal yang kekurangan objek tersebut. **Jangan replay migrasi 0000–0010 pada database live**: beberapa berisi penggantian skema dan data baseline.

Draft `0013_event_match_sheet.sql` menambahkan jadwal pertandingan, insiden, policy baca publik, izin tulis wasit yang ditugaskan/admin event, sinkron skor gol, serta penguncian lembar final. Draft juga menambah tabel ke publikasi Realtime. `started_at` dan `ended_at` menyimpan durasi pertandingan agar timer bertahan setelah halaman dimuat ulang dan finalisasi. Konfirmasi riwayat dan persetujuan tim database terlebih dahulu; nomor file bukan bukti status applied. Jangan menambah draft ini ke `drizzle/migrations/meta/_journal.json` atau menjalankannya melalui runner.

Sesudah draft 0013 disetujui dan diterapkan ke staging, jalankan `database/scripts/verify_match_sheet.sql` untuk memeriksa tabel, kolom, RLS, grants, policy, trigger, dan publikasi Realtime tanpa membaca data pertandingan.

Draft `0014_referee_assessments.sql` bergantung pada `event_matches` dari draft 0013 dan PostgreSQL 15+. Draft ini menyimpan skor akhir berbobot sebagai generated column, membatasi baca wasit ke penilaian `published`, menyediakan agregat per tahun/wilayah, serta RPC leaderboard khusus Admin Provinsi. Terapkan draft 0013 lebih dahulu dan pastikan `event_matches`, helpers otorisasi, grants baca `events`/`profiles`, serta role evaluator telah disetujui di staging.

Setelah review keamanan, ekspos `referee_assessments`, `referee_performance_index`, dan RPC pada pengaturan Data API proyek; grants SQL dan RLS tidak mengekspos objek baru secara otomatis.

Setelah draft 0014 disetujui dan diterapkan ke staging, jalankan `database/scripts/verify_referee_assessments.sql` untuk memeriksa objek, kolom, policy, grants, dan izin RPC tanpa membaca isi penilaian. Uji matriks evaluator, Admin Provinsi, Admin Kabupaten/Kota lintas wilayah, serta wasit sebelum deploy UI.

Draft `0015_referee_license_fitness_logbook.sql` menambah logbook lisensi dan tes fisik dengan RLS self-read untuk wasit serta write/verify untuk Admin Provinsi dan Admin Kabupaten/Kota sesuai wilayah. Draft tidak membackfill atau menghapus `profiles.license_level`/`license_expiry`; aplikasi tetap memakai nilai lama sebagai fallback. Setelah disetujui dan diterapkan ke staging, jalankan `database/scripts/verify_referee_license_fitness.sql`, ekspos kedua tabel pada Data API, dan uji matriks role.

Draft `0016_digital_match_sheet.sql` memperluas kontrak draft 0013 secara additive setelah nomor 0013-0015 yang sudah dipakai. Draft mempertahankan kolom lama yang dibaca 0014 dan aplikasi, menambahkan kickoff bertimestamp, babak, skor/foul canonical, identitas tim/pemain insiden, kru opsional, timeout per babak, kartu merah akumulasi, RLS authenticated ber-role, validasi assignment kru, serta finalisasi transaksional yang hanya dapat dipanggil `service_role`. Jalankan `database/scripts/verify_0016_digital_match_sheet.sql` sebagai audit read-only setelah persetujuan staging; jangan menjalankannya pada production tanpa alur persetujuan tim. Ekspos tabel match pada Data API secara eksplisit, uji matriks role, finalisasi bersamaan dengan input insiden, timeout/foul, dan pemetaan kolom kompatibilitas sebelum deploy kode.

Draft `0018_event_recommendation.sql` menambah data pemohon event, index token verifikasi, nomor dokumen `AFP-SULSEL/REK-EVENT/YYYY/NNNNNN`, keluaran snapshot yang menyaring kontak pemohon pada RPC verifikasi publik, dan policy baca dokumen terbatas untuk pemohon/admin. Fungsi verifikasi tetap dapat dipanggil `anon` menggunakan token dokumen; jangan berikan akses SELECT tabel issued documents kepada `anon`. **Deployment blocker:** policy `Authenticated users can view events` saat ini memberi semua akun terautentikasi akses baca row event. Karena itu nilai `applicant_phone` dan `applicant_email` yang ditulis ke `events` dapat dibaca lintas akun; jangan terapkan draft atau deploy form sampai kontak dipindah ke penyimpanan privat atau akses kolom/event disempitkan dan seluruh query client disesuaikan. Jalankan `database/scripts/preflight_0018_event_recommendation.sql` untuk memeriksa objek, tipe kolom, policy, duplikasi dokumen, dan grants tanpa membaca data pemohon. Unique partial index pada source event mencegah penerbitan ganda; hentikan bila preflight menemukan duplikasi lama. Setelah persetujuan dan penerapan staging, jalankan `database/scripts/verify_0018_event_recommendation.sql`, ekspos objek yang diperlukan hanya bila Data API settings menuntutnya, lalu uji akses admin/panitia/anon dan alur publik dengan data sintetis. Template Meta `afp_sulsel_event_recommendation_approved` berbahasa `id` harus disetujui sebelum pengiriman; OneGate memerlukan secret server `ONEGATE_EVENT_APPROVAL_TEMPLATE_ID`. Jangan kirim pesan nyata dari staging.

Draft `0019_protect_applicant_contact_privacy.sql` membuat `event_applicant_contacts` dengan RLS SELECT/INSERT/UPDATE terbatas pada Admin Provinsi, Admin Kab/Kota sesuai wilayah event, dan pembuat event. Draft membackfill lalu mengosongkan nilai kontak lama pada `events`, mempertahankan kolom lama, dan memasang trigger yang memindahkan setiap write legacy berikutnya sebelum kembali ke klien. Kode aplikasi baru berhenti menulis kontak ke `events`. `event_id UNIQUE` sudah menyediakan indeks lookup dan mencegah duplikasi, sehingga tidak dibuat indeks duplikat. Jalankan `database/scripts/preflight_0019_event_applicant_contact_privacy.sql` sebelum review penerapan dan `database/scripts/verify_0019_event_applicant_contact_privacy.sql` sesudahnya. Uji RLS memakai sesi Admin Provinsi, Admin Kab/Kota dalam dan luar wilayah, pemilik, wasit/panitia lain, serta anon. Tabel perlu diizinkan pada konfigurasi Data API proyek bila tabel baru tidak terekspos otomatis; grants saja tidak menambahkan tabel ke allowlist API. Jangan drop kolom legacy sebelum semua klien lama berhenti membacanya/menulisnya dan ada persetujuan terpisah.

Draft `0020_referee_assessor_grading_enhancements.sql` mengulang kontrak RPC `get_referee_leaderboard` dengan akses Admin Provinsi dan evaluator saja, sejalan dengan route/server task; role lain dan anon ditolak. Draft juga memasang publication lock yang mencegah non-admin mengubah skor, tingkat kesulitan, catatan, status, atau waktu terbit setelah publikasi. Trigger menetapkan `published_at` saat status berubah menjadi `published`; Admin Provinsi tetap dapat melakukan revisi. Setelah persetujuan dan penerapan staging, jalankan `database/scripts/verify_0020_referee_assessor.sql`, lalu uji evaluator/admin, revisi Admin Provinsi, serta penolakan edit dan downgrade oleh non-admin dengan sesi database terpisah. Draft ini tidak mengedit riwayat `drizzle/`/Supabase terkelola.

Draft `0021_referee_license_fitness_readiness.sql` menetapkan lisensi aktif sebagai permanen dan mempertahankan `expiry_date` hanya sebagai metadata legacy nullable tanpa check expiry atau izin tulis Data API. Draft memperbarui RLS lisensi/tes fisik, menyediakan RPC readiness yang dibatasi Admin Provinsi/Admin Kab/Kota sesuai wilayah, menilai tes fisik terbaru untuk clearance 365 hari dan bentrok jadwal, serta mengganti RPC auto-issue ID card agar tidak mengisi `expires_at` dari tanggal lisensi. Jalankan `database/scripts/preflight_0021_referee_license_fitness.sql` sebelum review staging dan `database/scripts/verify_0021_referee_license_fitness.sql` sesudah penerapan. Uji matriks Wasit, Admin Provinsi, Admin Kab/Kota dalam dan luar wilayah, serta RPC dengan event yang disetujui; jangan mengirim reminder expiry lisensi karena lisensi berlaku permanen.

Draft `0022_player_identity_and_academic_journey.sql` menambah identitas pemain, nomor/barcode tahunan, riwayat pendidikan, dokumen keabsahan, audit verifikator, penguncian identitas persisten, bucket privat `player-verification`, serta paspor publik melalui RPC `verify_player_passport`. Public API tidak memberikan SELECT `anon` ke tabel pemain/dokumen dan tidak mengembalikan NIK/NISN/NIM; foto hanya disajikan oleh route server setelah status pemain diverifikasi. Role unggah memakai role `panitia` yang sudah ada karena role sekolah/klub belum didefinisikan di `AppRole` atau `app_role`. Jalankan `database/scripts/preflight_0022_player_identity.sql` pada staging clone sebelum review. Setelah migration disetujui dan diterapkan ke staging, ekspos hanya tabel yang dibutuhkan pada Data API, jangan ekspos schema `player_private`, jalankan `database/scripts/verify_0022_player_identity.sql`, uji RLS dengan sesi terpisah Panitia, Admin Kab/Kota dalam/luar wilayah, Admin Provinsi, dan anon, serta jalankan uji trigger pada database staging/fixture. Migration ini masih draft dan belum dijalankan pada database mana pun; penerapan memerlukan persetujuan database/Lovable, backup, dan rencana kepatuhan PDP untuk pemrosesan data anak/NIK.

Endpoint reminder harian `POST /api/public/license-expiry-check` dilindungi `LOVABLE_CRON_SECRET`; jadwalkan pemanggilan harian dari scheduler deployment/eksternal dengan header `Authorization: Bearer <secret>`. Simpan secret hanya di konfigurasi Lovable, bukan di repository. Template WhatsApp `afp_sulsel_referee_license_expiry` (bahasa `id`, empat parameter: nama, level, tanggal berakhir, sisa hari) harus disetujui pada provider dan mengarahkan wasit ke pendaftaran refreshing. Untuk OneGate, isi secret `ONEGATE_LICENSE_EXPIRY_TEMPLATE_ID` dengan ID template yang disetujui. Uji endpoint di staging dengan pengiriman WhatsApp dinonaktifkan terlebih dahulu.

Notifikasi event selesai memakai template Meta `afp_sulsel_event_selesai_honor` dengan bahasa `id` dan parameter berurutan `referee_name`, `event_name`, `role_label`. Jika provider aktif OneGate, set secret server `ONEGATE_EVENT_COMPLETION_TEMPLATE_ID` ke ID numerik template yang disetujui dengan variabel bernama sama. Jangan menaruh ID konfigurasi atau kredensial provider pada kode browser; verifikasi pengiriman pada staging sebelum mengaktifkan provider.

Pastikan `event_matches` dan `match_incidents` juga diekspos pada pengaturan Data API proyek. Grant SQL dan RLS tidak mengaktifkan eksposur API secara otomatis pada proyek Supabase baru.

Draft `0012_add_referee_bank_and_honor_disbursement.sql` menambah rekening wasit, metadata tanggal/referensi pencairan, pembatasan honor admin per wilayah event, outbox privat notifikasi status, dan bucket privat `honor-proofs`. `transfer_proof_url` harus berisi path objek bucket privat, bukan URL publik. Draft mencabut SELECT tabel profil dan mengembalikan hak baca kolom nonrekening; kode membaca detail rekening melalui server task atau milik wasit sendiri. Trigger memvalidasi nama pemilik terhadap nama profil. Template WhatsApp `afp_sulsel_honor_disbursed` (bahasa `id`, empat parameter body: nama wasit, event, nominal, referensi) harus disetujui di Meta. Untuk OneGate, isi secret `ONEGATE_HONOR_TEMPLATE_ID` dengan ID template yang sesuai; variabel template adalah `referee_name`, `event_name`, `amount`, dan `payment_reference`. Notifikasi verified memerlukan template Meta `afp_sulsel_honor_verified` dengan tiga parameter body (nama, event, nominal), atau secret OneGate `ONEGATE_HONOR_VERIFIED_TEMPLATE_ID` untuk template yang setara. Terapkan draft melalui alur persetujuan Lovable/tim database, lalu deploy kode; jangan jalankan langsung dari aplikasi.

Jalankan `database/scripts/preflight_0012_honor_disbursement.sql` sebelum migrasi. Setelah draft disetujui dan diterapkan ke staging, pastikan `honor_status_notification_outbox` diekspos ke Data API agar task server dapat memprosesnya; grant tetap hanya untuk `service_role`, dan RLS tetap aktif tanpa policy untuk client roles. Jalankan `database/scripts/verify_0012_honor_disbursement.sql` untuk memeriksa metadata kolom, akses rekening, policy, bucket privat, outbox, dan trigger tanpa membaca nilai rekening.

Draft `0033_fix_organization_summary_rpc_varchar_returns.sql` memperbaiki `get_my_organization_summary_rpc()` yang gagal dengan PostgreSQL `42804`: kolom kontak `phone` dan `email` bertipe `varchar`, sementara kontrak RPC bertipe `text`. Keempat kolom dikonversi eksplisit ke `text`, tanpa mengubah struktur hasil atau hak eksekusi. Jalankan `database/scripts/preflight_0033_organization_summary_rpc.sql`, terapkan hanya melalui alur persetujuan Lovable/tim database, lalu jalankan `database/scripts/verify_0033_organization_summary_rpc.sql` dan uji dengan sesi official sekolah/manajer klub di staging. File ini draft offline, bukan bukti fungsi production sudah diperbaiki.

Draft `0034_fix_register_organization_rpc_ambiguous_ids.sql` memperbaiki PostgreSQL `42702` pada `register_school_rpc()` dengan mengganti variabel lokal `school_id`/`club_id` menjadi `v_school_id`/`v_club_id`; kedua RPC diperbarui karena keduanya memakai pola `ON CONFLICT` yang sama. Draft juga mencabut `EXECUTE` dari `PUBLIC` dan `anon`, lalu memberi akses hanya kepada `authenticated`. Jalankan `database/scripts/preflight_0034_register_organization_rpc.sql`, terapkan melalui persetujuan Lovable/tim database, lalu jalankan `database/scripts/verify_0034_register_organization_rpc.sql` dan uji registrasi sekolah serta klub dengan sesi authenticated di staging. File ini draft offline dan belum diterapkan.

Draft `0036_organization_verification_status.sql` menambahkan status eksplisit `pending`, `verified`, dan `rejected` untuk sekolah dan klub sambil menjaga `is_verified` sinkron agar pembacaan lama tetap kompatibel. Status lama `is_verified = false` dipertahankan sebagai pending karena data historis tidak dapat membedakan penolakan. RPC baru hanya mengizinkan Admin Provinsi dan Admin Kab/Kota sesuai wilayah, serta membatasi eksekusi ke `authenticated`; UI dapat melihat daftar pending/ditolak dan mengembalikan penolakan ke antrean. Karena antrean pemain menggunakan RPC dari draft 0035, terapkan dan verifikasi 0035 lebih dahulu, baru 0036. Jalankan `database/scripts/preflight_0036_organization_verification_status.sql`, review jumlah baris dan ukuran tabel, terapkan hanya melalui persetujuan Lovable/tim database di staging, lalu jalankan `database/scripts/verify_0036_organization_verification_status.sql` dan uji matriks role. Draft ini belum diterapkan; deploy kode yang memanggil RPC baru hanya setelah objek database staging diverifikasi.

Draft `0037_event_organizer_account_link.sql` menambah relasi opsional `events.organizer_user_id`, lookup akun Panitia yang hanya dapat dipanggil Admin Provinsi, validasi agar Admin Provinsi memilih akun ber-role `panitia`, serta akses baca kontak/dokumen rekomendasi untuk akun organizer tanpa memberi hak mengubah event. Event lama tetap tidak tertaut. Jalankan `database/scripts/preflight_0037_event_organizer_account_link.sql`, terapkan lewat persetujuan Lovable/tim database, jalankan `database/scripts/verify_0037_event_organizer_account_link.sql`, lalu uji akun Admin Provinsi, organizer terpilih, panitia lain, Admin Kab/Kota, dan anon. Terapkan draft ini sebelum deploy kode pencarian organizer; PDF rekomendasi tetap menggunakan penerbitan dan QR verifikasi yang sudah ada.

Draft `0038_tournament_categories_and_event_config.sql` bergantung pada identitas pemain dari 0022, tabel kategori/tim dan RPC screening dari 0024, serta `events.organizer_user_id` dari 0037. Draft ini menambah biaya, durasi, babak tambahan, jeda, denda kartu, dan deskripsi; menyediakan RPC publik yang hanya mengembalikan konfigurasi kategori serta agregat jumlah tim; memperluas RLS agar semua kategori dapat dibaca publik dan hanya Admin Provinsi, Admin Kab/Kota sesuai wilayah, pembuat event, atau organizer tertaut yang dapat mengelola. Trigger menolak penghapusan kategori yang masih direferensikan dan menegakkan kuota/masa pendaftaran secara serialized saat tim dibuat. Draft juga memperbaiki orientasi batas tanggal lahir pada screening agar tanggal minimum adalah tanggal tertua dan tanggal maksimum adalah tanggal termuda. Jalankan `database/scripts/preflight_0038_tournament_categories_and_event_config.sql`; terapkan 0022, 0024, dan 0037 terlebih dahulu melalui prosedur persetujuan Lovable/tim database, lalu 0038 hanya di staging setelah backup. Jalankan `database/scripts/verify_0038_tournament_categories_and_event_config.sql` dan uji RLS dengan anon, Admin Provinsi, Admin Kab/Kota lintas wilayah, pembuat event, organizer, dan Panitia lain; uji dua pendaftaran bersamaan pada kuota terakhir serta screening umur batas. File ini tetap draft offline dan belum diterapkan.

Draft `0039_atomic_team_registration_and_officials.sql` bergantung pada 0024, 0029, dan 0038 beserta helper otorisasi AFP. Draft ini menambah tabel ofisial, status pembayaran dan roster freeze, mengganti constraint `NULLS NOT DISTINCT` yang membatasi satu kategori hanya satu tim menjadi keunikan per entitas, serta menyediakan RPC pendaftaran tunggal yang mengunci kategori, memeriksa kuota, afiliasi, umur, komposisi roster futsal 10–14, dan ofisial sebelum insert. Listing publik ofisial hanya memberi akses anonim ke nama/peran; NIK, telepon, dan lisensi tetap dibatasi ke manajer/admin. Sebelum review staging, pastikan tidak ada duplikasi organisasi per kategori; fungsi screening yang dipanggil RPC juga dapat memperbarui status final menjadi `SCREENING_PASSED` atau `NEEDS_REVISION`. Terapkan hanya setelah 0022, 0024, 0029, 0037, dan 0038 diverifikasi di staging; uji pendaftaran simultan pada slot terakhir, rollback transaksi, matriks RLS, dan seleksi pemain managed school/club. File ini draft offline dan belum diterapkan.

Draft `0040_screening_desk_payment_and_roster_freeze.sql` bergantung pada 0022, 0024, 0037, dan 0039. Draft ini menambah jejak verifikasi pembayaran/keabsahan/freeze, empat RPC meja keabsahan, ringkasan statistik event, projection roster yang hanya mengembalikan kolom inspeksi, dan akses dokumen privat yang dibatasi pada admin atau panitia event terkait. RLS restrictive menolak tulis roster setelah `roster_locked`; RPC freeze mensyaratkan pembayaran `PAID`/`WAIVED` serta status `OFFICIALLY_APPROVED`/`SCREENING_PASSED`. Jalankan setelah dependensi diverifikasi; uji matriks peran, pembayaran, verdict roster, akses storage dokumen, lock/unlock, serta penolakan edit roster manajer pada staging. File ini tetap draft offline dan belum diterapkan.

Draft `0041_tournament_draw_schedule_and_dsp_lineup.sql` bergantung pada 0016, 0024, 0025, 0026, 0038, 0039, dan 0040. Generator mengunci kategori untuk mencegah jadwal ganda, hanya memakai tim `OFFICIALLY_APPROVED` dengan roster terkunci, menyebar sekolah/klub/AFK yang sama ke grup berbeda, lalu menyimpan jadwal memakai foreign key tim. RPC DSP membatasi pembacaan pada admin, panitia event, manajer kedua tim, dan perangkat pertandingan yang ditugaskan. Terapkan hanya di staging setelah semua dependensi; uji group draw berbasis pot/afiliasi, format jumlah grup, slot lintas hari/lapangan, RLS/grants DSP, dan lineup valid/tidak valid. File ini draft offline dan belum diterapkan.

Draft `0053_match_player_checkin.sql` menambah check-in satu kali per roster pemain per pertandingan. RPC hanya mengizinkan wasit yang ditugaskan atau Admin Provinsi/Admin Kab-Kota sesuai wilayah; data check-in tidak dapat dibaca/ditulis langsung lewat Data API. Check-in hanya menerima pemain verified dan `ELIGIBLE` dari tim `OFFICIALLY_APPROVED` dengan roster terkunci yang menjadi home/away tim pertandingan, serta hanya ketika status pertandingan `scheduled` atau `in_progress`. QR memakai barcode ID Card yang sudah ada; duplikasi scan idempoten dan tidak mengubah waktu/pemindai pertama. Fixture sintetis dan role-matrix pgTAP berada di `supabase/tests/match_player_checkin_test.sql`; semua row fixture dibuat dalam transaksi yang di-rollback. Pada 2026-12-26, 21/21 assertion lulus di container test lokal setelah repair 0054; seluruh fixture ter-rollback dan tidak ada seed yang dijalankan. Tes staging dan production tetap wajib.

Draft `0054_fix_player_identity_code_generator.sql` memperbaiki konflik nama variabel `registration_year` dengan kolom yang digunakan `ON CONFLICT` pada trigger dari 0022. Error ini terdeteksi ketika fixture pgTAP mencoba memasukkan pemain; semua baris fixture ter-rollback. Repair 0054 telah diterapkan dan diverifikasi hanya pada container test lokal. Terapkan di staging setelah `database/scripts/preflight_0054_fix_player_identity_code_generator.sql`, jalankan `database/scripts/verify_0054_fix_player_identity_code_generator.sql`, lalu ulangi fixture pgTAP sebelum deploy. Belum diterapkan di staging/production.

Draft `0049_organization_competition_discovery_safe_reads.sql` menambah dua RPC aman untuk akun official sekolah/manajer klub: discovery hanya mengembalikan event `DISETUJUI` yang belum soft-deleted; detail hanya mengembalikan `DISETUJUI/SELESAI` untuk organisasi yang dikelola pemanggil. Proyeksi membatasi wilayah, scope, allowlist, kategori, kuota, tenggat, dan status kelayakan regional tanpa kontak, proposal, token rekomendasi, atau profil pembuat. Trigger insert `event_teams` menolak pendaftaran kecuali event masih `DISETUJUI`. Draft berada di kedua direktori migration, identik, dan belum diterapkan. Jalankan hanya staging setelah preflight: bandingkan signature/grant/policy, uji official sekolah/manajer klub, direct event_id, draft/Ditolak/soft-deleted, selesai, wilayah lokal/lintas, serta anon/PUBLIC. Verifikasi `get_public_events` tetap dipertahankan tanpa perubahan return type untuk kalender booking. Tidak ada perintah deploy production dalam repo ini.

Draft `0056_tournament_confirmation_deposit_withdrawal.sql` bergantung pada draft hybrid `0055` serta kontrak event team/payment dari 0039–0040. Panitia membuat calon peserta berisi kategori, sekolah/klub, dan nama tim; calon ini disimpan terpisah dan belum mengambil slot. Manager melihat nama event/jadwal/lokasi, kategori, kuota/slot tersisa, biaya, DP 50%, tenggat, dan kebutuhan surat lintas wilayah. Konfirmasi manager mengunci kategori, memeriksa kuota terakhir secara atomik, lalu membuat tim aktif dengan snapshot biaya dan deadline. Pendaftaran mandiri tetap menggunakan alur lama, tetapi snapshot DP/tenggat berlaku juga untuknya.

Migration menambah histori submission DP, bucket privat `tournament-payment-proofs`, review panitia yang dibatasi pada event terkait, serta keputusan manual untuk DP terverifikasi setelah withdrawal. DP bukan status pelunasan; `payment_status` lama tetap mewakili pelunasan penuh dan syarat roster freeze. Withdrawal menandai tim `REJECTED` untuk kompatibilitas downstream, menyimpan `registration_state = WITHDRAWN`, membebaskan slot, dan membuat indeks aktif mengizinkan pendaftaran ulang tanpa menghapus roster/audit lama. DP yang sedang menunggu verifikasi dibatalkan ketika tim mundur; DP yang telah diverifikasi menunggu keputusan `RETAINED` atau `REFUND_COMPLETED` dengan referensi transaksi.

Kategori berbayar aktif tanpa `registration_deadline` adalah preflight blocker. Tetapkan deadline pada kategori sebelum 0056; fallback event tidak digunakan. Jalankan `database/scripts/preflight_0056_tournament_confirmation_deposit_withdrawal.sql` setelah 0055 terverifikasi, review duplicate active registrations serta kategori berbayar tanpa deadline, lalu terapkan 0056 hanya di staging. Jalankan `database/scripts/verify_0056_tournament_confirmation_deposit_withdrawal.sql`; uji manager sekolah/klub, panitia event terkait dan panitia lain, kuota penuh/slot terakhir paralel, decline, re-entry setelah withdrawal, DP diterima/ditolak/unggah ulang, bukti privat, refund/retensi, serta anon. Jangan mengeksekusi SQL ini pada staging atau production tanpa persetujuan deployment terpisah. Kedua migration tetap draft offline sampai tim DB menyetujui dan menerapkannya.

## Alur eksekusi aman

1. Backup database serta berkas storage yang dibutuhkan; uji restore pada lingkungan terpisah. Dump skema/data saja bukan backup lengkap layanan auth, storage fisik, secrets, webhook, dan scheduler.
2. Gunakan staging terpisah dengan data sintetis atau data restore yang telah dianonimkan. Nonaktifkan pengiriman WhatsApp/email dan scheduler production di staging.
3. Jalankan audit di bawah dan simpan hasil non-rahasia. Pastikan PostgreSQL 15+, dependensi role/trigger, PK/default, dan kebijakan akses cocok. Audit terbatas ini bukan bukti seluruh database identik.
4. Review SQL; jalankan draft pada staging. Periksa jumlah baris konfigurasi sebelum/sesudah secara manual dan uji akses Admin Provinsi, Admin Kabupaten, Panitia, Wasit, dan anon dengan sesi masing-masing. Akses konfigurasi harus mengikuti policy spesifik draft; pada 0038, Admin Provinsi, Admin Kab/Kota sesuai wilayah, pembuat event, dan organizer tertaut dapat mengelola kategori. Service role hanya untuk server terpercaya.
5. Uji ulang draft pada staging: pengulangan tidak boleh mengubah baris konfigurasi. `IF NOT EXISTS` bukan pemeriksaan kesetaraan skema.
6. Catat persetujuan, commit/hash file, target, waktu, hasil audit, dan eksekutor pada catatan deployment tim. Pastikan ada backup dan jendela perubahan dengan beban rendah.
7. Terapkan perubahan **additive yang kompatibel dengan aplikasi lama terlebih dahulu**, verifikasi, baru deploy kode yang memakai struktur baru. Jangan deploy kode yang memerlukan kolom/tabel belum tersedia.
8. Uji alur utama, pantau error/latensi/lock. Jika gagal, hentikan deploy kode. Untuk rollback kode setelah SQL berhasil, biarkan objek additive; jangan drop tabel atau data baru.

## Perintah manual di VS Code

Memerlukan PostgreSQL CLI (`psql`) lokal. Nama `PGSERVICE` merujuk service yang dikonfigurasi di luar repo, dengan kredensial aman di luar source control. Periksa targetnya secara lokal; jangan kirim connection string ke chat atau log.

```bash
# Audit staging: tidak mengubah database
PGSERVICE=afp_staging psql -X --set=ON_ERROR_STOP=1 \
  --file=database/scripts/verify_whatsapp_settings.sql

# Hanya setelah review dan backup: mengubah STAGING, bukan production
PGSERVICE=afp_staging psql -X --set=ON_ERROR_STOP=1 \
  --file=database/migrations/0011_add_whatsapp_settings.sql
```

Production menggunakan prosedur manual tim yang disetujui, bukan tombol/scheduler otomatis. Repo ini **tidak menyediakan** script `db:migrate`; jangan menganggap perintah itu tersedia. Jangan menjalankan `db push`, `db reset`, `drizzle-kit migrate`, seed, atau perintah sinkronisasi otomatis terhadap production yang belum dibaseline.

## Uji lokal dengan Docker

Draft 0012 tidak terdaftar sebagai migrasi Supabase/Drizzle dan repositori ini tidak menyediakan baseline database lokal lengkap. Gunakan hanya proyek Supabase lokal khusus uji yang sudah dimuat dengan baseline tersanitasi dan dependensi `auth`/`storage`; jangan replay `drizzle/migrations/0000` sampai `0010` sebagai baseline production. Jika baseline lokal belum tersedia, hentikan di sini dan siapkan melalui prosedur Lovable/tim database.

Urutan manual pada container lokal khusus uji:

```bash
supabase start
supabase status
# Opsional hanya untuk volume uji lokal yang boleh dihapus, lalu pulihkan
# baseline tersanitasi memakai prosedur tim yang tidak disimpan di repository:
supabase db reset --local
# Jalankan langkah selanjutnya hanya setelah baseline dan dependensi tersedia.
PGSERVICE=afp_local psql -X --set=ON_ERROR_STOP=1 --file=database/scripts/preflight_0012_honor_disbursement.sql
PGSERVICE=afp_local psql -X --set=ON_ERROR_STOP=1 --file=database/migrations/0012_add_referee_bank_and_honor_disbursement.sql
PGSERVICE=afp_local psql -X --set=ON_ERROR_STOP=1 --file=database/scripts/verify_0012_honor_disbursement.sql
bun test
```

Konfigurasikan `afp_local` di service file PostgreSQL di luar repository. Jalankan reset hanya pada proyek lokal yang memang boleh dihapus; perintah itu akan menghilangkan data lokal dan tidak boleh diarahkan ke staging/production. Preflight harus menunjukkan seluruh tabel dan helper yang dibutuhkan sebelum migrasi dijalankan. Uji RLS lanjutan harus memakai sesi terpisah Admin Provinsi, Admin Kab/Kota lintas wilayah, Wasit, Panitia, dan anon; hasil metadata saja bukan bukti isolasi baris.

## Batasan dan keamanan

- Transaksi melindungi perubahan SQL dalam draft ini; bukan jaminan tanpa kehilangan data atau tanpa downtime. Timeout lock 5 detik sengaja membuat SQL gagal daripada menunggu lama. Setelah kegagalan pada SQL Editor, lakukan `ROLLBACK` bila sesi masih dalam transaksi gagal.
- Operasi seperti `CREATE INDEX CONCURRENTLY` tidak boleh dibungkus transaksi; gunakan migration terpisah dengan runbook khusus bila diperlukan.
- Tidak ada INSERT, UPDATE data, DELETE data, TRUNCATE, DROP TABLE, atau DROP COLUMN dalam draft ini. Penggantian policy/trigger/view tetap mengubah perilaku akses dan wajib diuji.
- Draft mengikuti kontrak historis: Admin Provinsi mempunyai akses tabel rahasia; view tidak menampilkan ciphertext. Ini bukan redesign keamanan secret atau bukti pengiriman Meta berfungsi.
- Secret dan kunci enkripsi hanya pada konfigurasi server, tidak dalam SQL/repo. Baris konfigurasi baru tidak dibuat otomatis.
- File `.env*`, `.pgpass`, `.pg_service.conf`, backup, dan data production tidak boleh di-commit. Pastikan aturan ignore dan penyimpanan tim mencakupnya sebelum membuat file tersebut.
- Validasi database nyata, uji restore, dan uji sesi role di staging tetap wajib; file-file ini tidak menjalankannya secara otomatis.