# Audit Codebase AFP Sulsel

Tanggal pemeriksaan: 2026-12-27  
Jenis audit: statis dan validasi lokal; tidak mengubah source atau database.

## Ringkasan Eksekutif

Codebase memiliki cakupan produk yang luas: sekitar 77 route, 43 server task, domain wasit/event, honor, notifikasi provider, organisasi, turnamen, identitas pemain, pertandingan, laporan, dan administrasi. Suite aplikasi lulus, tetapi pemeriksaan typecheck eksplisit menemukan 12 error pada 6 file, beberapa di antaranya merupakan referensi runtime yang akan mematahkan alur pendaftaran tim, refund, dan unggah dokumen.

Ada tiga risiko yang perlu ditangani sebelum menyatakan alur terkait siap dipakai:

1. Route pendaftaran tim merujuk `organizationSummary` yang tidak dideklarasikan. Route screening juga memakai `Label` dan `Input` tanpa import. Error ini tidak menghalangi Vite menghasilkan artefak, tetapi jalur UI terkait dapat gagal saat dieksekusi.
2. Fitur check-in memanggil dua RPC yang didefinisikan di draft `database/migrations/0053_match_player_checkin.sql`, tetapi tidak ditemukan migration pembuat tabel/RPC tersebut di `supabase/migrations/`. Bila objek itu belum dipasang manual pada target, `supabase db push` tidak menyediakan backend yang diperlukan UI.
3. Task `seed-database` tetap tersedia dalam registry server dan dapat dipanggil Admin Provinsi. Saya tidak menemukan guard environment produksi pada handler. Menghilangkan tombol/UI tidak menonaktifkan endpoint tersebut.

Temuan lama bahwa screening ulang belum mengizinkan organizer dan tidak memeriksa afiliasi kategori mahasiswa telah berubah di source: migration 0055 memasukkan kedua kondisi. Namun, matriks pgTAP hybrid pada laporan sebelumnya belum dijalankan; source yang sudah diperbaiki belum menjadi bukti perilaku database target.

**Kesimpulan:** source testable dan fitur-fiturnya luas, tetapi belum ada dasar untuk menyebut keseluruhan aplikasi terverifikasi production-ready. Bukti database live, role matrix lintas modul, dan alur browser/E2E masih terbatas.

## Cakupan dan Batas Audit

- Route React/TanStack, hook, repository auth, komponen domain, server task/registry, integrasi Supabase, dan konfigurasi package/CI.
- Draft migration `database/`, migration managed `supabase/`, tes SQL pgTAP, skrip preflight/verify, serta laporan audit 25-26 Desember.
- Pemeriksaan berbasis pembacaan kode, pencarian statis, suite lokal, parser SQL, dan typecheck.
- Tidak membaca atau mencetak secrets, tidak menghubungkan database, tidak menjalankan migration/seed, dan tidak menguji provider eksternal.
- Terminal mencatat `supabase db push --remote --yes` berakhir dengan exit code 0 sebelum audit ini. Saya tidak menjalankan query atau `migration list` untuk mengonfirmasi objek remote dan tidak menganggap exit code tersebut membuktikan setiap RPC/RLS berfungsi.

## Temuan Prioritas

### P1 - Ada jalur UI yang rusak dan typecheck tidak lulus

- [src/routes/events.$id.register-team.tsx](../src/routes/events.$id.register-team.tsx#L386) membaca `organizationSummary.isLoading`, tetapi tidak ada deklarasi/import `organizationSummary` dalam file. Untuk role non-panitia, ekspresi render mengevaluasi properti ini dan dapat melempar `ReferenceError`.
- [src/routes/events.$id.screening.tsx](../src/routes/events.$id.screening.tsx#L289) merender `Label` dan `Input` pada keputusan refund tanpa import kedua komponen. Cabang ini akan bermasalah saat withdrawal masuk status `PENDING_DECISION`.
- [src/components/organization/OrganizationManagerDashboard.tsx](../src/components/organization/OrganizationManagerDashboard.tsx#L348) memakai `supabase` untuk upload surat lintas wilayah tanpa binding import di file.
- `bunx tsc --noEmit` berakhir gagal dengan 12 error di 6 file: tiga temuan di atas, `ImageUpload` membandingkan literal varian yang bertentangan, dua nama RPC ofisial tidak ada pada generated types beserta cast respons tidak cocok, dan object query pemain mendefinisikan `enabled` dua kali.
- Build Vite membuat artefak dan log berakhir dengan “built”, tetapi command build tetap keluar dengan status 1. Penyebab exit non-zero tidak dapat ditentukan dari ringkasan log ini; jangan memakai build tersebut sebagai gate lulus.

**Tindakan:** perbaiki error runtime terlebih dahulu, tambahkan command typecheck ke gate CI, kemudian ulangi typecheck dan build dengan exit code 0.

### P1 - Fitur check-in belum tercakup migration Supabase CLI

[src/hooks/useMatchDiscipline.ts](../src/hooks/useMatchDiscipline.ts#L98) memanggil `get_match_player_checkin_roster_rpc` dan `check_in_match_player_rpc`. Definisi tabel dan fungsi berada di [database/migrations/0053_match_player_checkin.sql](../database/migrations/0053_match_player_checkin.sql), tetapi pencarian seluruh `supabase/migrations/` tidak menemukan objek atau fungsi tersebut dan tidak menemukan mirror migration 0053.

Tes [src/test/match-player-checkin.test.ts](../src/test/match-player-checkin.test.ts) memeriksa teks migration dan kontrak UI, bukan koneksi ke backend. Laporan audit sebelumnya juga menyatakan 0053 pernah diuji hanya pada container lokal dan belum di staging/production. Kode check-in karena itu bergantung pada langkah deployment manual yang tidak tercermin pada migration history CLI.

**Dampak:** halaman match sheet dapat menampilkan fitur tetapi pemanggilan RPC akan gagal pada database yang tidak memiliki objek tersebut.  
**Tindakan:** tetapkan satu jalur deployment yang resmi, sediakan migration managed yang sesuai atau nyatakan instalasi manual dan versinya, lalu buktikan dengan `migration list`, verifikasi skema, dan pgTAP pada database terisolasi/staging. Jangan menganggap `db push` sukses sebagai bukti RPC hidup.

### P1 - Endpoint pembuatan seed masih dapat dipanggil di server

[registry.ts](../src/server/edge/registry.ts#L20) mendaftarkan `seed-database`; [seed-database.ts](../src/server/edge/seed-database.ts#L40) hanya membatasi caller ke role Admin Provinsi. Handler membuat pengguna dan data sintetis, memakai alamat akun contoh tetap, dan tidak terlihat memeriksa environment non-production. Tes [phase-8-3d-seed-exposure.test.ts](../src/test/phase-8-3d-seed-exposure.test.ts) memastikan halaman export tidak memanggil seed, tetapi itu tidak menutup route task di server.

**Dampak:** Admin Provinsi yang memanggil nama task tersebut masih dapat menambahkan fixture ke database aktif. Ini risiko integritas data, meski bukan akses anonim.

**Tindakan:** keluarkan task dari registry production atau tambahkan guard server-side yang fail-closed berdasarkan environment yang eksplisit; tambahkan tes bahwa task ditolak di production. Audit terpisah seed SQL lama yang disebut di laporan terdahulu tetap berlaku.

### P2 - Filter dan format ekspor tidak sampai ke handler

[useExportDatabase.ts](../src/hooks/useExportDatabase.ts#L56) membentuk query parameter `tables`, `format`, `start_date`, dan `end_date`, tetapi tidak mengirim `params` itu pada pemanggilan `invokeServerTask` (body dikirim `null`). [export-database.ts](../src/server/edge/export-database.ts#L88) membaca parameter tersebut dari `req.url`.

**Dampak:** pilihan tabel, tanggal, dan CSV pada UI tidak mengontrol query server. Handler dapat menjalankan default export seluruh tabel dalam format JSON, sementara UI melaporkan pilihan pengguna.

**Tindakan:** kirim parameter melalui URL/body dengan kontrak yang sama di kedua sisi; tambahkan tes hook-handler untuk pilihan tabel, format, rentang tanggal, dan hasil kosong. Tambahkan pagination/streaming serta batas ukuran agar export besar tidak terpotong atau memori server tumbuh tanpa kendali.

### P2 - CSV tidak round-trip dengan aman; impor tidak atomik

Writer CSV di [export-database.ts](../src/server/edge/export-database.ts#L25) mengutip nilai berisi delimiter, kutip, atau baris baru. Parser di [useImportDatabase.ts](../src/hooks/useImportDatabase.ts#L27) dan parser server [import-database.ts](../src/server/edge/import-database.ts#L39) membagi baris dan kolom dengan `split`, sehingga nilai quoted berisi koma atau newline akan terpecah dan berubah saat diimpor. Ekspor juga tidak menetralkan nilai teks yang dapat ditafsirkan spreadsheet sebagai formula.

Selain itu, import memproses record satu per satu dengan service-role dan melaporkan sebagian kegagalan setelah sebagian data tersimpan; tidak ada transaksi lintas batch atau mode validasi/dry-run. Payload dan jumlah record tidak tampak memiliki batas eksplisit.

**Tindakan:** gunakan parser/serializer CSV standar, netralkan formula pada ekspor, validasi skema dan ukuran payload, sediakan dry-run serta ringkasan konflik, dan tetapkan perilaku atomicity yang eksplisit. Uji round-trip untuk koma, kutip, multiline, Unicode, formula-leading values, konflik, dan kegagalan di tengah batch.

### P2 - CI tidak menjalankan test aplikasi, lint, atau typecheck

Workflow yang ada, [validate-database-sql.yml](../.github/workflows/validate-database-sql.yml), hanya mem-parse SQL luar melalui pglast. Tidak ditemukan workflow CI aplikasi yang menjalankan Vitest, ESLint, TypeScript, atau pgTAP. Parser lulus 184/184 file, tetapi parser tidak memvalidasi body PL/pgSQL, objek target, grants efektif, RLS, atau hasil RPC.

Lint repo gagal: **89.471 masalah** (89.452 error, 19 warning), didominasi Prettier/line ending; 89.352 error dilaporkan berpotensi diperbaiki otomatis. Typecheck menghasilkan 12 error. Tanpa gate, perubahan bisa masuk walau pemeriksaan kualitas ini gagal.

**Tindakan:** buat gate bertahap dan terpisah: lint/typecheck/test aplikasi; parser dan validasi kesetaraan mirror SQL; PostgreSQL test terisolasi untuk pgTAP/RLS/RPC. Jangan melakukan format massal bercampur fitur; tetapkan baseline lalu turunkan debt per modul.

### P2 - Uji DB untuk migration terbaru belum menjadi bukti deploy

Tes SQL 0053/0055/0061 tersedia, termasuk [player_registration_boundaries_test.sql](../supabase/tests/player_registration_boundaries_test.sql), namun tidak dijalankan oleh workflow CI. Laporan 26 Desember menyatakan fixture hybrid 0055 dan boundaries 0061 belum dieksekusi terhadap PostgreSQL. Tes aplikasi yang lulus banyak menguji helper dan pola source; bukan bukti role database, grants, RLS, trigger, atau concurrency.

Migration 0055 sudah memperbaiki source screening untuk organizer dan kategori `MAHASISWA`, tetapi belum ada hasil role-matrix database yang saya temukan untuk memastikan helper, permission efektif, dan target schema sesuai.

**Tindakan:** jalankan tes migrasi pada container/database sintetis bersih, integrasikan ke CI, lalu staging dengan role AFP, AFK dua wilayah, panitia organizer, manager organisasi, wasit, authenticated non-role, dan anon. Pertahankan pemeriksaan concurrency untuk booking, registrasi, dan check-in.

### P2 - Migration mirror belum dijaga otomatis

Skema bergerak melalui `database/migrations/` (draft/runbook) dan `supabase/migrations/` (CLI managed), dengan laporan audit yang mengharuskan mirror. Check-in 0053 adalah contoh konkret bahwa fitur dapat mempunyai draft dan tes tetapi tidak masuk daftar migration CLI. Workflow SQL sekarang tidak memeriksa keberadaan/kesetaraan mirror maupun urutan dependency.

**Tindakan:** definisikan migration source of truth untuk tiap jenis perubahan, tetapkan aturan nama/versi yang tidak ambigu, dan tambahkan CI yang menolak file wajib-mirror hilang atau berbeda. Pertahankan pengecualian untuk draft produksi eksternal yang memang tidak boleh masuk managed history.

### P2 - Cakupan ekspor/impor dan role aman belum didukung tes kontrak

Export/import menggunakan service-role yang melewati RLS. Handler membatasi role ke Admin Provinsi, namun pembatasan UI bukan batas keamanan dan setiap perubahan whitelist, filter tabel, kolom import, format, dan strategi konflik harus diuji di server. Pada jalur ekspor, kesalahan fetch per tabel ditampung lalu respons tetap HTTP 200; keberhasilan parsial mudah disalahartikan sebagai ekspor lengkap.

**Tindakan:** tambah tes handler untuk caller tanpa role, role regional, Admin Provinsi, parameter invalid, tabel tidak diizinkan, error audit log, hasil parsial, dan ukuran output; respons harus menjelaskan dengan tegas ekspor lengkap atau parsial.

### P3 - Type suppression dan tipe hasil/generated schema tertinggal

Pencarian menemukan 24 file `src/` dengan `@ts-nocheck`: 23 file source/test non-generated dan satu `routeTree.gen.ts`. Selain itu ada penggunaan `any` pada hook/route/server. Tipe generated tidak mengenali dua RPC direktori ofisial walaupun kode memanggilnya, menandakan generated schema belum mengikuti seluruh kontrak migration atau kontrak legacy belum dimodelkan.

**Tindakan:** hapus suppression bertahap pada boundary auth/server/data yang berdampak keamanan, regenerasi tipe hanya dari schema yang memang menjadi sumbernya, dan jangan menyelesaikan mismatch dengan cast luas.

## Peta Gap per Modul

| Modul | Kondisi yang tampak | Gap tersisa / bukti berikutnya |
|---|---|---|
| Auth, profil, multi-role, approval akun | Repository auth dan tes role/pending approval tersedia. | Belum ada matriks browser/API+RLS otomatis lintas semua role. Typecheck CI belum ada; beberapa role dan akses data tetap bergantung fungsi SQL yang belum dites live. |
| Event, approval, booking, assignment | State machine, izin wilayah, booking kategori, batch action, dan kalender punya helper/test khusus. | Uji konkuren booking dan seluruh mutasi di DB belum otomatis. Workflow penyelesaian event, honor, dan dispatch notifikasi masih operasi terpisah; lihat baseline audit terdahulu. |
| Wasit, kartu, lisensi, evaluasi, pembelajaran | Route dan hook tersedia, ada test eligibility, assessment, kartu, review, serta materi belajar. | Masih ada file dengan type suppression dan belum ada validasi E2E lintas peran, akses objek, expiry lisensi, dan alur publikasi evaluasi. |
| Honor dan rekening | Workflow status dan handler pencairan/rekonsiliasi ada. | Status aplikasi tidak membuktikan transfer bank; uji provider/rekonsiliasi live tidak dilakukan. Idempotensi dan audit hasil multi-operasi perlu bukti DB konkuren. |
| WhatsApp, email, webhook | Ada sender Meta/OneGate, signature tests, retry, ledger, dan status UI. | Template provider, callback end-to-end, kredensial, scheduler, retry/backoff, dan monitoring operasional tidak dapat diverifikasi secara lokal. Konsistensi dua jalur konfigurasi tetap mengikuti baseline audit 26 Desember. |
| Sekolah, klub, afiliasi, direktori ofisial | Dashboard, discovery RPC, pendaftaran, verifikasi, dan direktori sudah luas. | Typecheck menemukan `supabase` undefined pada unggah surat; RPC direktori ofisial tidak ada pada generated types. Rekonsiliasi orphan/no-affiliation dan mutasi profil global direktori pelatih masih gap yang tercatat sebelumnya. |
| Turnamen dan manajemen pertandingan | Registrasi, screening, roster, deposit, withdrawal, jadwal, DSP, standings, match sheet, sertifikat, serta QR tersedia. | Check-in belum memiliki migration pada rangkaian CLI. Skrining 0055 dan registrasi 0061 memerlukan pgTAP role matrix; pencatatan DP/refund adalah pencatatan administratif, bukan bukti arus dana. |
| Pemain dan dokumen identitas | Pendaftaran organisasi, NIK/NISN, verifikasi dokumen, ID card/passport, dan workflow regional tersedia. | Rekonsiliasi data asal organisasi lama, potensi duplikasi identitas lintas nomor, dan upload/storage yang terpisah dari transaksi DB belum ditutup; baca gap 0061 pada audit terdahulu. |
| Laporan dan ekspor/impor | Dashboard, analitik, laporan tahunan, PDF, CSV, database import/export tersedia. | Filter ekspor saat ini tidak terkirim; CSV parser merusak field kompleks; import bersifat parsial dan belum terlihat dry-run/pagination atau E2E/contract tests. |
| PWA, browser, aksesibilitas | Manifest, service worker, navigasi responsif, komponen UI tersedia. | Tidak ada bukti audit keyboard/screen reader, browser matrix, ukuran layar, install/offline/update lifecycle, atau Playwright end-to-end pada audit ini. |
| Database, storage, migrasi | 184 file SQL lulus parser sintaks tingkat luar; ada preflight/verify untuk banyak perubahan. | Parser bukan eksekusi database; pgTAP belum menjadi gate; migration mirror 0053 hilang; objek target, grant efektif, RLS, restore, dan storage policy tidak diuji live. |

## Validasi yang Dilakukan

- `bun run test`: **103 file lulus, 1 dilewati; 522 tes lulus, 5 dilewati**.
- `python database/scripts/validate_sql_syntax.py`: **185/185 file SQL ter-parse**.
- `bun run typecheck`: lulus; 12 error terdahulu sudah tertutup.
- `bun run lint:pilot`: lulus untuk helper CSV dan dua contract test. Lint repo penuh belum ditutup; baseline audit sebelumnya **89.471 masalah**.
- `bun run build`: lulus dan menghasilkan `.output`.
- `supabase migration list --remote`: target production tercatat sampai `20261226233000`; check-in `20261227000000` belum memiliki versi remote.
- Stack Supabase lokal mengaplikasikan migration saat startup tetapi gagal health-check analytics/realtime; koneksi `supabase test db` timeout. Fixture pgTAP role matrix **belum lulus/belum dapat diverifikasi** pada sesi ini.
- Tidak menerapkan migration ke production, menjalankan seed, mengirim provider, atau melakukan browser E2E.

## Status Penutupan Gap

1. **Ditutup pada source:** referensi loading pendaftaran tim memakai query managed entity; `Label`/`Input` dan binding `supabase` tersedia. Typecheck kini lulus. Mismatch RPC ofisial dimodelkan pada wrapper lokal yang mengikuti signature draft SQL 0058; generated schema belum diregenerasi.
2. **Sebagian ditutup:** migration `supabase/migrations/20261227000000_match_player_checkin.sql` identik dengan draft 0053; skrip preflight/verify dan fixture pgTAP 21 assertion sudah ada. Riwayat production membuktikan migration belum applied. Fixture lokal belum teruji pada sesi ini karena stack ancillary gagal health-check; perlu jalankan pada CI atau staging terisolasi, kemudian preflight/verify dan persetujuan deployment.
3. **Ditutup pada source:** task seed hanya diizinkan saat `NODE_ENV` eksplisit `development` atau `test`; production dan nilai environment yang hilang ditolak sebelum membuat client database. Pastikan konfigurasi runtime production tetap menetapkan `NODE_ENV=production`.
4. **Diperbaiki, dengan batas:** filter export dikirim sebagai JSON; validasi tabel/format/tanggal, pagination, batas 10.000 row per tabel dan 25.000 total, serta penanda partial ditambahkan. CSV memakai PapaParse dan encoding JSON bertipe, dengan pembacaan kompatibel untuk CSV lama. Import dibatasi 5 MiB/10.000 record, memiliki dry-run dan respons skipped/parsial; dry-run hanya memvalidasi bentuk/allowlist, bukan constraints database. Import masih menulis per-record dan tidak atomik.
5. **Ditambahkan:** workflow CI menjalankan typecheck, lint pilot, suite aplikasi, build, parser SQL/mirror, reset database lokal ephemeral, dan tiga fixture pgTAP. Lint pilot hanya menjaga file baru; lint repo penuh dan keberhasilan workflow GitHub belum diverifikasi.
6. **Masih terbuka:** role matrix semua modul, provider/webhook sandbox nyata, scheduler, backup/restore, aksesibilitas browser/mobile, dan bukti operasional production. Jangan menyatakan aplikasi production-ready sebelum bukti tersebut tersedia.

## Batas Kesimpulan

Audit ini menyatakan apa yang terlihat dan terukur pada source/workspace. Tidak menyatakan bahwa remote Supabase telah sesuai, bahwa migration tertentu berhasil diterapkan hanya karena command push keluar 0, bahwa provider aktif, atau bahwa seluruh pengguna/role sudah diuji. Temuan P1/P2 di atas layak ditutup dengan tes perilaku dan bukti database sebelum perubahan deployment berikutnya.
