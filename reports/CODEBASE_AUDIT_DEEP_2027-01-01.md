# Audit Mendalam Codebase AFP Sulsel

Tanggal: 2027-01-01  
Ruang lingkup: source, test, workflow CI, migration draft, dan dokumentasi dalam workspace saat ini.  
Metode: inspeksi statis, penelusuran alur risiko, typecheck, lint, build, Vitest, dan parser SQL. Tidak ada perubahan pada aplikasi/database, koneksi ke target remote, reset, seed, atau pengiriman pesan nyata.

## Ringkasan Eksekutif

Codebase memiliki cakupan produk luas dan banyak tes kontrak/domain, tetapi belum memiliki gate kualitas yang hijau dan bukti integrasi database yang menyeluruh. Kondisi validasi saat audit:

- Typecheck: lulus.
- Build produksi: lulus; artefak `.output` dibuat dan proses berakhir normal.
- `lint:pilot`: lulus. Lint seluruh repo masih gagal, tetapi konfigurasi Prettier `endOfLine: auto` menurunkan masalah dari 116.758 menjadi 27.620 (27.589 error, 31 warning); sisa utamanya format debt yang tidak diformat massal.
- Vitest penuh terakhir: gagal, 30 file / 43 tes gagal; 119 file / 747 tes lulus; 2 file / 11 tes dilewati (801 tes total).
- Slice tindak lanjut terakhir: 6 file / 32 tes lulus, 15 tes lain di file tersebut dilewati oleh filter fokus. Typecheck dan build produksi lulus.
- Parser SQL: 382/382 file ter-parse. Ini bukan validasi eksekusi PostgreSQL.
- pgTAP dan migration draft terbaru tidak dijalankan. Stack Docker Supabase lokal sudah berjalan dan tidak terbukti disposable; `.env.local` untuk kredensial test terisolasi tidak tersedia. Stack tersebut tidak di-reset.

Temuan release-blocking utama tetap suite tes penuh yang gagal. Migration cleanup dan repair RLS user roles masih draft offline; jangan rilis pemakai skema sebelum migrasi tervalidasi dan diterapkan. Migration T-30 DSP yang sudah dipakai aplikasi juga masih tidak ditemukan pada jalur migration CLI.

## Temuan Prioritas

### P1 - Suite aplikasi penuh merah

Pada audit awal `bun run test` menghasilkan 46 tes gagal. Tindak lanjut memperbaiki kontrak label CTA, navigasi Admin Kab/Kota, lokasi helper storage, dan role guard reset password; suite terakhir masih menghasilkan 43 tes gagal di 30 file (747 lulus, 11 skip). Sebagian besar temuan adalah assertion migration mirror yang benar-benar berbeda atau source assertion yang tertinggal. Tidak semua 43 failure dapat ditriase satu per satu dari output runner yang tersimpan.

CI menjalankan suite yang sama, sehingga merge gate saat ini masih gagal. Triase setiap failure yang tersisa dengan reporter stabil, pertahankan migration historis yang tidak identik sebagai drift untuk review, lalu pulihkan gate hijau tanpa menutupi test.

### P1 - Dua fitur menyentuh skema yang belum menjadi gate deployment

Migration cleanup akun/fanout WhatsApp tetap draft di [migration offline](../database/migrations/20270101050000_incomplete_account_cleanup_and_admin_whatsapp.sql), tanpa pasangan timestamped di `supabase/migrations/`. Draft kini memiliki kolom lease, fixture lease/evaluator/outbox, serta runbook pemulihan. Fixture [incomplete_account_cleanup_test.sql](../supabase/tests/incomplete_account_cleanup_test.sql) belum masuk CI atau dijalankan pada PostgreSQL.

Tindak lanjut juga menambahkan [draft repair RLS user roles](../database/migrations/20270101060000_scope_admin_user_roles_by_region.sql) dan role-matrix pgTAP. Draft mengganti policy global `is_admin()` dengan akses Admin Provinsi/Super Admin lintas wilayah serta Admin Kab/Kota terbatas wilayah dan whitelist role. Route `/users` tetap hanya untuk Admin Provinsi/Super Admin sampai SQL tervalidasi dan diterapkan; pgTAP repair belum dieksekusi.

Selain itu, RPC DSP T-30 dipakai aplikasi tetapi draft [0074](../database/migrations/0074_match_lineup_submission_deadline.sql) belum muncul pada migration CLI. Status schema remote tidak diketahui dari audit ini, jadi ini risiko kesiapan workspace, bukan klaim bahwa database remote pasti tertinggal.

Jangan promosikan draft cleanup atau DSP berdasarkan hasil parser saja. Jalankan preflight, migration, verifikasi schema/data, role/RLS, dan tes aplikasi pada database disposable yang baru sesuai `AGENTS.md` dan `database/COPILOT_INSTRUCTIONS.md`; baru promosikan SQL identik dan deploy database sebelum kode.

### P1 - Policy user_roles lama memberi Admin Kab/Kota kuasa lintas wilayah

Baseline membuat policy `Admins can manage roles` dan `Admins can view all roles` menggunakan `public.is_admin(auth.uid())`, sedangkan fungsi tersebut memasukkan `admin_kab_kota`. Karena policy RLS permissive digabung dengan OR, policy wilayah yang lebih sempit tidak membatasi policy global ini. Akibatnya Admin Kab/Kota dapat membaca/mengubah `user_roles` lintas wilayah lewat Data API pada database yang masih memakai policy tersebut.

Repair dibuat secara additive pada [migration draft scope role](../database/migrations/20270101060000_scope_admin_user_roles_by_region.sql) dengan fixture role-matrix. Draft belum diterapkan atau dipromosikan, sehingga ini belum menutup akses pada target database. `/users` tetap dibatasi ke Admin Provinsi/Super Admin dan jangan dibuka ke Admin Kab/Kota sampai preflight, PostgreSQL runtime test, deployment SQL yang disetujui, serta pemeriksaan target berhasil. Task update-email juga kini menolak target privileged/out-of-region untuk caller regional, tetapi itu tidak menggantikan RLS repair.

### P2 - Recovery cleanup/outbox sudah disiapkan, menunggu runtime validation

Tindak lanjut menambahkan lease 15 menit untuk klaim warning/cleanup dan mengizinkan reclaim status `active` yang stale. Outbox dapat mencoba kembali status `failed` atau `sending` stale, dengan batas 5 attempts. Unit test mencakup retry gagal; fixture pgTAP mencakup lease/evaluator/outbox tetapi belum dieksekusi.

Sisa gap: belum ada scheduler/worker khusus untuk mencoba ulang baris failed secara periodik, lease belum diuji pada database runtime, dan crash sesudah provider mengirim tetapi sebelum hasil tercatat tetap dapat mengirim duplikat saat reclaim. Tambahkan observability/reconciliation dan uji fault injection sebelum produksi.

### P2 - Dokumen bisa terhapus sebelum keputusan delete menjadi final

Urutan pada [incomplete-accounts-cleanup.ts](../src/server/edge/incomplete-accounts-cleanup.ts) telah diperbaiki: handler memverifikasi ulang eligibility, menulis audit, menghapus Auth user, baru mencoba menghapus dokumen registrasi. Tes baru memastikan kegagalan delete Auth tidak menyentuh storage.

Sisa risiko: bila cleanup Storage gagal setelah Auth user terhapus, file dapat tertinggal tanpa pemilik aktif; audit ditandai gagal untuk follow-up operator, tetapi tidak ada rekonsiliasi storage otomatis. Pastikan operasi delete Auth dan Storage dapat ditelusuri lewat log, tambahkan sweeper untuk orphan files, dan uji kegagalan Storage pada database/storage disposable.

### P2 - Bukti cakupan “operational history” belum lengkap

`hasOperationalHistory()` memeriksa daftar tetap 10 tabel di [account-cleanup.ts](../src/server/edge/_shared/account-cleanup.ts). Keputusan untuk menghapus user bergantung pada hasil negatif pemeriksaan ini, tetapi belum ada tes kontrak yang membuktikan daftar tersebut mencakup semua relasi historis pada domain referee, evaluasi, pertandingan, pembelajaran, honor, organisasi, dan audit. Draft cleanup kini mengecualikan role `evaluator`, tetapi pengecualian itu belum diuji pada PostgreSQL runtime.

Sebelum mengaktifkan penghapusan otomatis, inventarisasi FK/riwayat seluruh role dan tabel, tetapkan retensi/anonymization per domain, dan verifikasi bahwa data historis tidak hilang melalui cascade. Jika bukti belum lengkap, pilihan paling konservatif adalah nonaktifkan penghapusan fisik dan hanya deaktifkan akun.

### P2 - CI PostgreSQL hanya menjalankan 3 dari 10 fixture

Workflow [application-ci.yml](../.github/workflows/application-ci.yml) menjalankan tiga fixture pgTAP: check-in pertandingan, registrasi hybrid, dan batas registrasi pemain. Delapan fixture lain dari 11 file di `supabase/tests/`, termasuk afiliasi, banner, onboarding/resubmission, persetujuan lembar pertandingan, cleanup akun, dan role-scope user baru, belum menjadi gate. Pemeriksaan parser 382 file hanya membuktikan parse statis; tidak membuktikan eksekusi PL/pgSQL, grant efektif, RLS, atau hasil RPC.

Tambahkan seluruh fixture yang kompatibel dengan baseline migration ke job PostgreSQL dan pastikan fixture cleanup serta DSP mendapat role-matrix. Hindari mengandalkan source-text tests sebagai pengganti tes database.

### P2 - Import database tetap berkomit parsial

Handler [import-database.ts](../src/server/edge/import-database.ts) memproses record secara berurutan, melanjutkan setelah kegagalan per record, dan memakai service role. `dryRun` memeriksa struktur/payload, bukan constraint database. Kegagalan di tengah beberapa tabel dapat meninggalkan keadaan parsial; tidak ada transaksi lintas batch atau prosedur rollback/reconcile otomatis.

Kontrak respons memang menyebut partial, tetapi runbook pemulihan dan tes kegagalan lintas tabel/batch belum cukup untuk menjamin operator dapat memulihkan data konsisten. Dokumentasikan partial-commit secara tegas dan sediakan staged import/reconciliation atau batch atomik yang realistis.

### P2 - Lint seluruh repo belum menghasilkan sinyal yang dapat dipakai

`bun run lint` masih gagal dengan 27.620 masalah setelah `endOfLine: auto` menghilangkan mayoritas error CRLF. Output tetap didominasi Prettier; lint langsung pada file yang disentuh masih menemukan 249 masalah format. `lint:pilot` hanya memeriksa tiga file dan CI tidak punya lint baseline per direktori. Turunkan debt bertahap tanpa format massal.

### P2 - Type checking tidak mencakup seluruh source secara normal

Typecheck global lulus, tetapi ditemukan 19 `@ts-nocheck` di source/test selain route tree generated. Lokasinya mencakup hook, route, laporan, dan handler import/export/seed. Hasil typecheck tidak memberikan jaminan yang sama untuk file tersebut. Prioritaskan server/data boundary, khususnya import/export, laporan, dan task yang memakai service role.

## Peta Gap per Domain

| Domain/modul | Bukti saat ini | Gap utama |
|---|---|---|
| Auth, role, profil, registrasi | Guard route, resolusi multi-role, bearer API, tes pending/rejected dan onboarding tersedia. | Belum ada matriks E2E menyeluruh untuk seluruh persona, kombinasi multi-role, disabled/deleted account, dan akses API + RLS. Lifecycle cleanup baru perlu tes Auth/storage race. |
| Event, kalender, approval, rekomendasi | Tes booking kategori, approval, privasi applicant, region, notifikasi dan dokumen tersedia. | RPC DSP T-30 belum masuk CLI migration; E2E role wilayah dan alur admin/panitia end-to-end belum dibuktikan. |
| Turnamen dan pertandingan | Tes registrasi, screening, draw/schedule, standings, roster, check-in, DSP, match sheet, dan hasil tersebar di Vitest. | Suite penuh gagal; fixture DB hanya sebagian; generator jadwal, race kickoff/roster, serta alur live belum diuji lintas role pada PostgreSQL disposable. |
| Wasit dan isolasi AFK | Helper region, RPC, honor, assignment, assessment, kartu dan logbook punya tes/helper. | Belum ada role-matrix PostgreSQL yang menyatukan RLS, RPC, statistik, detail, honor, pencarian, serta ekspor untuk AFK dalam/luar wilayah. |
| Organisasi, sekolah, klub, afiliasi | Tes affiliation, manager roles, discovery RPC, pendaftaran, onboarding dan resubmission tersedia. | Banyak fixture tidak dijalankan CI; perubahan file dan mutasi DB bukan satu transaksi, sehingga orphan/pending upload perlu rekonsiliasi. |
| Honor dan disbursement | Workflow status, rekening privat, bukti transfer dan scope wilayah memiliki validasi/test. | Status aplikasi tidak membuktikan settlement bank; belum ada rekonsiliasi eksternal dan bukti uji race/otorisasi DB menyeluruh. |
| WhatsApp, email, webhook, notifikasi | Provider Meta/OneGate, signature, ledger, queue, OTP dan fallback punya tes kontrak. | Tidak ada verifikasi provider nyata, callback produksi, rotasi kredensial, alerting/scheduler end-to-end; outbox baru belum punya retry/reclaim stale claim. |
| Learning, CPD, quiz, evaluasi, diskusi | Terdapat tes per tahap untuk quiz, video, CPD, diskusi, sertifikat, assessment. | Cakupan role/RLS dan retensi riwayat belum menyeluruh; domain ini juga perlu masuk inventaris perlindungan dari cleanup akun. |
| Laporan, analytics, PDF, dokumen resmi | Ada tes laporan tahunan/dokumen dan route/helper untuk export/PDF. | Beberapa hook/helper laporan masih `@ts-nocheck`; validasi akses data, agregasi besar, dan integritas PDF belum mendapat E2E/load test. |
| Backup, export, import, seed | Ada contract tests CSV/export/import, backup contract, dan guard seed environment. | Import bersifat parsial; restore drill, checksum end-to-end, retention dan pemulihan dari storage/provider belum dibuktikan. |
| UI, mobile, scan, PWA | Ada tes komponen/route responsif dan registrasi service worker. | Tidak ditemukan gate browser otomatis Playwright/Cypress atau audit aksesibilitas; lifecycle offline, update service worker, kamera perangkat nyata, dan alur login mobile belum terverifikasi. |
| Migrasi dan CI | Typecheck/build/pilot lint dan parser SQL tersedia; CI menjalankan local Supabase reset pada runner. | CI pgTAP hanya 3/10; draft baru belum dieksekusi; parser bukan runtime test; state target remote dan history tidak diperiksa dalam audit ini. |

## Urutan Penutupan

1. Pulihkan suite Vitest penuh dan catat/triase setiap failure agar gate CI hijau.
2. Selesaikan uji migration cleanup dan DSP pada database disposable baru; pastikan migration yang diperlukan di-deploy sebelum kode yang menggunakannya.
3. Rancang lease dan recovery untuk cleanup/outbox; lindungi dokumen dan riwayat sebelum mengaktifkan penghapusan fisik.
4. Lengkapi fixture pgTAP CI dan role-matrix AFK, akun, event, organisasi, dan honor.
5. Tetapkan kontrak import parsial serta recovery; lakukan backup/restore drill.
6. Turunkan lint dan `@ts-nocheck` secara bertahap, lalu tambahkan browser E2E, aksesibilitas, PWA, dan verifikasi provider operasional.

## Status Tindak Lanjut

- Selesai pada source/test lokal: klaim cleanup/outbox punya recovery lease/retry terbatas; draft mengecualikan evaluator; dokumen hanya dihapus setelah Auth delete berhasil; task ganti email menolak target istimewa untuk regional admin; helper UI mencegah edit Super Admin; reset password mendukung Super Admin sesuai route; tes kontrak label, navigasi, multi-role, dan helper storage diperbarui.
- Draft siap review, belum diterapkan: migration cleanup yang diperluas dan migration scope user roles beserta preflight, verifier, fixture pgTAP, dan runbook.
- Belum tertutup: 43 kegagalan Vitest, 27.620 masalah lint penuh, drift mirror migration historis, coverage 3/10 pgTAP CI, import parsial, cakupan history cleanup yang belum lengkap, T-30 DSP tidak ada di CLI migration, dan verifikasi runtime/operasional.
- Gerbang database: jangan promosikan atau deploy migration draft sampai Docker Testcontainer baru, preflight, migration, verify, role/RLS tests, serta tes aplikasi lulus sesuai instruksi repo. Jangan memakai stack lokal yang sedang berjalan.

## Catatan Insiden Validasi Lokal

Pada tindak lanjut berikutnya, percobaan membuat stack disposable dengan workdir/port berbeda ternyata tetap diberi label project dan volume Docker yang sama dengan stack lokal utama (`heuhemxbmxpkwyltdzfu`). `supabase db reset` sempat mulai; proses dihentikan ketika PostgreSQL masih unhealthy dan sebelum ada log replay migration. Pemeriksaan read-only sesudahnya tidak menemukan `supabase_migrations.schema_migrations` pada DB di port test. Karena volume bernama sama terpasang, keadaan data lokal sebelumnya tidak dapat dipastikan dan kemungkinan database lokal telah direinisialisasi. Tidak ada query ke tabel domain dan tidak ada tindakan pada database remote. Jangan jalankan perintah Supabase lagi pada stack ini sampai pemilik memeriksa/memulihkan lingkungan lokal atau menyediakan stack/volume disposable yang identitasnya terverifikasi.

## Batas Audit

Temuan menggambarkan workspace lokal pada 2027-01-01. Tidak ada pemeriksaan status skema atau riwayat migration remote, pengiriman provider, browser dengan akun autentik, pgTAP, atau eksekusi migration baru. Tes source/mocked dapat memverifikasi kontrak kode tetapi tidak membuktikan hak akses database efektif. Perubahan yang sudah ter-stage sebelum audit dibiarkan tanpa perubahan.