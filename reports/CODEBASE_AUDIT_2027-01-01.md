# Audit Codebase AFP Sulsel

Tanggal: 2027-01-01  
Jenis: audit statis workspace, pemeriksaan alur berisiko, dan validasi lokal. Tidak ada koneksi, query, reset, seed, atau perubahan database remote.

## Kesimpulan

Codebase mencakup alur event, turnamen, wasit, pemain/organisasi, honor, notifikasi, pembelajaran, laporan, dan administrasi. Sejumlah gap audit Desember memang sudah ditutup pada source: query direktori wasit kini mengunci wilayah AFK, export/import memakai kontrak payload dan parsing CSV yang lebih aman, dan task seed memiliki guard environment.

Namun workspace belum punya bukti rilis yang lengkap. Build mengeluarkan artefak tetapi command tetap berakhir dengan exit code 1; suite aplikasi penuh tidak menghasilkan ringkasan yang dapat dipercaya; dan batas DSP T-30 dipakai aplikasi sementara SQL-nya masih draft offline. Validasi SQL statis lulus, tetapi bukan pengganti eksekusi PostgreSQL atau verifikasi target live.

## Temuan Prioritas

### P1 - RPC batas DSP T-30 belum menjadi migration CLI

UI dan hook menggunakan `request_match_lineup_change_rpc`, `get_match_lineup_change_status_rpc`, serta RPC review dari draft [0074](../database/migrations/0074_match_lineup_submission_deadline.sql). Draft tersebut ada di `database/migrations/`, tetapi tidak ada salinan di `supabase/migrations/`. Workflow CI hanya membandingkan mirror check-in 0053 dan tidak memeriksa draft 0074.

Jika aplikasi dipromosikan ke target yang belum memiliki fungsi-fungsi ini, pengajuan/perubahan DSP yang memerlukan review akan gagal di runtime. Status schema remote tidak diperiksa dalam audit ini, jadi ini adalah risiko deployment yang terkonfirmasi dari workspace, bukan klaim bahwa remote pasti belum memiliki RPC.

**Penutupan:** jalankan preflight, migration, verify, serta role-matrix PostgreSQL pada database disposable/staging sesuai [instruksi database](../database/COPILOT_INSTRUCTIONS.md). Uji batas tepat T-30, approval/rejection, self-approval, request ganda, kickoff bersamaan, dan perubahan roster. Baru setelah gate lulus, mirror SQL identik ke migration CLI dan deploy database sebelum UI.

### P1 - Build tidak memberikan status sukses yang dapat dipakai sebagai gate

Sebelum instalasi dependency, typecheck/build gagal karena `barcode-detector/ponyfill` tidak ditemukan. `bun install --frozen-lockfile` memasang dependency sesuai lockfile dan typecheck lalu lulus. Setelah itu build menghasilkan `.output` serta mencetak `built`, tetapi command tetap berakhir dengan exit code 1. Penyebab exit non-zero belum terisolasi.

CI menjalankan build, sehingga status ini berpotensi memblokir integrasi meski artefak terbentuk. Verifikasi ulang pada runner CI Linux dan temukan sumber exit code sebelum menyatakan build lulus.

### P1 - Suite aplikasi penuh belum memperoleh hasil final

Suite Vitest penuh dicoba beberapa kali; runner keluar dengan kode 130 atau terminal berakhir sebelum ringkasan. Reporter dot sempat menampilkan penanda kegagalan, tetapi tidak ada nama file/jumlah final yang dapat dijadikan bukti. Karena itu suite penuh berstatus **tidak konklusif**, bukan pass atau angka kegagalan tertentu.

Slice terarah yang selesai: `referee-regional-isolation.test.ts` dan `teamDspWorkflow.test.ts`, 2 file / 19 tes lulus. Jalankan suite penuh sekali lagi dari terminal/CI yang stabil dan triase tiap kegagalan yang benar-benar dilaporkan.

### P2 - Cakupan pgTAP CI tertinggal dari fixture yang tersedia

Direktori `supabase/tests/` memiliki 10 file, tetapi [application-ci.yml](../.github/workflows/application-ci.yml) hanya menjalankan 3 fixture: check-in pertandingan, registrasi hybrid, dan batas registrasi pemain. Tujuh fixture lain tidak menjadi gate PostgreSQL CI, termasuk alur afiliasi, banner, akun pemain/pelatih, persetujuan lembar pertandingan, resubmission organisasi, dan onboarding resumable/review.

Parser SQL berhasil memproses 374/374 file, tetapi tidak memvalidasi eksekusi PL/pgSQL, grants efektif, RLS, ataupun hasil RPC. Perluas job PostgreSQL untuk menjalankan seluruh fixture yang kompatibel dengan baseline migration, lalu tambahkan pemeriksaan khusus untuk migration 0074.

### P2 - Isolasi wilayah wasit belum dibuktikan lintas seluruh jalur data

Ada kontrol yang baik pada source: migration [0048](../database/migrations/0048_enforce_referee_regional_isolation_and_rls.sql) membatasi `get_referees` dan `count_referees` menurut profil Admin Kab/Kota, UI mengunci filter melalui [refereeRegionAccess.ts](../src/lib/refereeRegionAccess.ts), dan beberapa handler laporan/honor memiliki pemeriksaan wilayah.

Tes saat ini memeriksa pola source dan helper UI; belum ditemukan role-matrix PostgreSQL lintas RPC, RLS, statistik, honor, tampilan, serta ekspor untuk AFK dalam/luar wilayah. Roadmap masih menandai audit cakupan Admin Kab/Kota sebagai terbuka. Ini **gap bukti**, bukan temuan bahwa akses lintas wilayah sudah terbuka.

### P2 - Import database tetap dapat menyimpan hasil parsial

Handler [import-database.ts](../src/server/edge/import-database.ts) memproses record satu per satu memakai service-role, menangkap kegagalan per record, lalu melanjutkan record berikutnya. Tidak ada transaksi lintas record/tabel. `dryRun` hanya memvalidasi bentuk payload, tabel, kolom, ukuran, dan jumlah; ia tidak menjalankan validasi constraint database.

Kegagalan di tengah proses dapat meninggalkan import separuh jalan. Respons memang merangkum sukses/gagal, tetapi pemulihan tetap manual. Tetapkan kontrak partial-commit secara eksplisit, sediakan strategi staging/rollback atau batch atomik yang realistis, serta tes kegagalan di tengah import dan rekonsiliasi audit log.

### P2 - Lint penuh tidak menjadi gate yang dapat dipelihara

`bun run lint` melaporkan 115.273 masalah (115.242 error, 31 warning); 115.080 error terdeteksi dapat diperbaiki otomatis dan output didominasi Prettier/line ending. `lint:pilot` lulus, tetapi hanya mencakup helper CSV dan dua contract test; CI tidak menjalankan lint repo penuh.

Lint saat ini tidak memberi sinyal yang berguna untuk sebagian besar workspace. Buat baseline bertahap per direktori atau gunakan lint pada file yang berubah; hindari format massal bercampur perubahan fitur.

### P3 - Type checking source masih dilemahkan suppression

Pencarian menemukan 20 direktif `@ts-nocheck`, termasuk `routeTree.gen.ts` yang generated; 19 sisanya ada pada source/test, termasuk handler import/export/seed, hooks, route, dan laporan. Typecheck global lulus setelah dependency lokal terpasang, tetapi file-file tersebut tidak memperoleh pemeriksaan normal.

Hapus suppression secara bertahap, mulai dari server/data boundary, dan pertahankan typecheck sebagai gate CI.

## Peta Gap per Domain

| Domain | Yang terverifikasi | Gap tersisa |
|---|---|---|
| Auth dan role | Dispatcher API menolak request tanpa bearer token dan memvalidasi user; server task masih melakukan pemeriksaan role sendiri. | Belum ada matriks browser/API+RLS menyeluruh untuk seluruh role, multi-role, status pending/rejected, dan endpoint sensitif. |
| Wilayah AFK | RPC wasit utama dan filter UI membatasi wilayah; admin-reports dan disbursement juga memeriksa region. | Tes PostgreSQL lintas modul/RPC/export dan bukti schema target masih kurang. |
| Event dan pertandingan | Helper izin event, check-in, DSP, dan test kontrak tersedia. | Draft 0074 belum masuk jalur migration CLI; E2E panitia, organizer, screening, roster, draw/jadwal, dan pertandingan live masih memerlukan sesi aktif serta backend terisolasi. |
| Pemain dan organisasi | Migration onboarding/resubmission dan beberapa fixture pgTAP tersedia. | Tidak seluruh fixture berjalan di CI; upload file dan mutasi DB bukan satu transaksi, sehingga orphan/pending data perlu rekonsiliasi operasional. |
| Honor | Handler memvalidasi wilayah, status transisi, rekening, dan bukti file; status pencairan bersifat idempotent untuk request identik. | Status aplikasi mencatat pencairan, bukan bukti settlement bank. Perlu rekonsiliasi eksternal dan uji race/role database. |
| WhatsApp/email/webhook | Ada ledger, retry, signature/receipt tests, queue, dan alur provider. | Pengiriman nyata, callback provider, scheduler, alerting, rotasi kredensial, dan pemulihan kegagalan belum diverifikasi pada sesi audit. |
| Backup/import/export | Export membatasi tabel/row dan mendukung pagination; CSV memakai parser/serializer; seed menolak environment selain development/test. | Import belum atomik; backup/restore aktual dan integritas hasil restore belum dibuktikan. |
| UI/PWA | Route/component tests dan riwayat smoke responsif tersedia. | Belum ada bukti browser matrix terkini untuk aksesibilitas keyboard/screen reader, lifecycle offline/update PWA, serta alur autentikasi end-to-end. |

## Validasi Audit

- `bun install --frozen-lockfile`: lulus; memasang `barcode-detector` dan `zxing-wasm` yang sebelumnya tidak tersedia lokal.
- `bun run typecheck`: lulus setelah instalasi dependency.
- `bun run lint:pilot`: lulus.
- `bun run lint`: gagal, 115.273 masalah.
- `bun run build`: artefak terbentuk dan log menyatakan `built`, tetapi proses berakhir dengan exit code 1; sumber exit belum ditemukan.
- Vitest terarah: 2 file / 19 tes lulus.
- Vitest penuh: tidak konklusif; runner berhenti sebelum ringkasan final.
- `python database/scripts/validate_sql_syntax.py`: 374/374 file SQL ter-parse.
- Tidak menjalankan Supabase lokal/Testcontainer, pgTAP, migration, seed, query live, provider nyata, maupun E2E dengan akun.

## Urutan Penutupan yang Disarankan

1. Tutup exit code build dan dapatkan hasil final full suite pada runner stabil.
2. Jalankan semua fixture pgTAP pada database disposable; tambahkan role-matrix untuk migration 0074 dan scope AFK.
3. Promosikan/deploy SQL hanya setelah preflight, verifikasi, dan persetujuan target sesuai aturan repo.
4. Putuskan kontrak import parsial/atomik dan uji recovery; jadwalkan backup/restore drill.
5. Turunkan debt lint dan `@ts-nocheck` per slice, tanpa reformat massal.
6. Selesaikan E2E berautentikasi dan uji operasional provider, aksesibilitas, serta PWA sebelum klaim kesiapan produksi.

## Batas Audit

Audit ini menjelaskan bukti yang terlihat pada workspace lokal per 2027-01-01. Audit tidak menetapkan status migration/schema Supabase remote, tidak membuktikan provider aktif, tidak menganggap artefak build sebagai sukses, dan tidak menyatakan seluruh aplikasi siap produksi. Perubahan worktree yang sudah ada pada awal sesi (`.gitignore` dan arsip deploy) tidak diubah.