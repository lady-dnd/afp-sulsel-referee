# Audit Mendalam dan Peta Gap Codebase AFP Sulsel

Tanggal: 2027-01-01  
Basis: workspace lokal pada tanggal audit; laporan ini memperbarui [audit mendalam sebelumnya](CODEBASE_AUDIT_DEEP_2027-01-01.md) berdasarkan source, CI, dan validasi terkini.  
Jenis: audit read-only. Tidak ada source aplikasi atau database yang diubah, tidak ada koneksi/query ke database remote, reset, deployment, maupun pengiriman provider.

## Status Perbaikan Build

Pembaruan setelah audit awal pada 2027-01-01:

- 11 blok konflik pada lima file source/test sudah diselesaikan dengan menggabungkan behavior banner, flyer, dan warning cleanup akun.
- Pemakaian Zod diselaraskan ke API v4 yang tercantum pada perubahan manifest lokal.
- Override Rolldown `1.2.1` yang tidak kompatibel dengan Vite `8.4.6` dihapus; `package-lock.json` dan `bun.lock` disinkronkan.
- `bun install --frozen-lockfile`, typecheck, `bun run build`, dan `npm run build` lulus. Empat tes terkait lulus (20/20).
- Full Vitest dan lint penuh belum dijalankan ulang setelah perbaikan; angka failure dalam bagian validasi berikut adalah hasil audit sebelum remediasi dan bukan status terkini.

## Kesimpulan Eksekutif

Codebase saat ini **belum layak dianggap siap rilis**. Temuan paling mendesak adalah marker konflik Git yang tertinggal di lima file source/test: akibat langsungnya `typecheck` dan build gagal, sementara tes/lint juga merah. Di luar itu, 34 tes masih gagal dan draft perubahan database yang menyentuh scope role, cleanup akun, serta alur DSP belum diuji pada PostgreSQL disposable. Risiko akses `user_roles` lintas wilayah dan perilaku lifecycle cleanup karenanya belum terbukti tertutup pada database target.

Audit terdahulu tetap berguna untuk cakupan domain dan risiko operasional, tetapi beberapa angka CI di dalamnya sudah usang. Workflow terkini menjalankan sembilan fixture PostgreSQL, bukan tiga; tiga fixture draft-dependent masih dikecualikan.

## Validasi Terkini

| Pemeriksaan | Hasil | Makna |
|---|---|---|
| `npm run build` | Gagal; route generator menemukan syntax error pada `profile.complete.tsx` dan `events.$id.index.tsx` | Build produksi terblokir oleh marker konflik di source. |
| `bun run typecheck` | Gagal (exit 2); sejumlah `TS1185` serta parse errors pada dua route | Marker konflik mematahkan parser/typecheck. |
| `bun run test` | 28 file gagal, 123 lulus, 2 skip; 34 tes gagal, 752 lulus, 11 skip (797 total) | Gate aplikasi merah. Catatan Stage 1 sebelumnya mengelompokkan sisa failure sebagai kontrak SQL/mirror; output run terkini kembali memperlihatkan mismatch mirror. Perlu triase per failure sebelum menyimpulkan seluruh kategori sama. |
| `bun run lint:pilot` | Gagal; enam pelanggaran Prettier di `database-import-contract.test.ts` | Bahkan lint subset yang dipakai CI tidak hijau. Lint seluruh repo tidak dijalankan ulang dalam audit ini. |
| `python database/scripts/validate_sql_syntax.py` | Lulus, 382/382 file SQL ter-parse | Hanya validasi sintaks; bukan eksekusi fungsi, policy, grants, atau migration di PostgreSQL. |
| `git status --short` | Tidak mengeluarkan perubahan lokal | Marker konflik berada pada snapshot kerja yang diperiksa, bukan sekadar diff yang belum disimpan. |

## Temuan Berdasarkan Risiko

### P0 - Marker merge conflict mematahkan build

Terdapat 11 blok konflik (33 marker) pada lima file:

- `src/routes/events.$id.index.tsx` (enam blok): cabang implementasi flyer publik berbeda pada validasi/upload, penghapusan file lama, dan UI.
- `src/routes/profile.complete.tsx`: import warning cleanup akun belum dipilih.
- `src/components/banners/BannerCarousel.tsx`: pembatasan judul/ringkasan banner berbeda.
- `src/test/bannerPresetContract.test.ts` dan `src/test/publicEventFlyerContract.test.ts`: kontrak tes juga masih dalam keadaan konflik.

Hitungan praktis: lima file terdampak, 11 blok; generator route gagal tepat pada dua route yang memuat marker. Konflik ini bukan aman diselesaikan dengan menghapus marker saja: varian flyer mencakup cleanup upload/storage dan validasi yang berbeda. Resolusi harus mempertahankan perilaku yang memang diinginkan, lalu jalankan typecheck, lint, tes terkait, dan build.

### P1 - Gate aplikasi tidak lulus

Suite Vitest terkini melaporkan 34 failure. Salah satu failure yang terlihat merupakan kesetaraan migration mirror; laporan Stage 1 menyebut seluruh 34 failure saat itu terkait kontrak SQL/migration, tetapi perlu diulang triase setelah konflik source diselesaikan karena jumlah file terlapor sekarang berbeda. Jangan membuat assertion longgar atau mengubah migration historis hanya untuk menghijaukan suite.

`lint:pilot` juga gagal pada enam baris format di tes import database. `typecheck` dan build gagal karena konflik source. Karena workflow CI memerlukan semua gate tersebut, branch saat ini tidak memenuhi merge/release gate.

### P1 - Perbaikan scope `user_roles` belum tervalidasi/deploy

Audit sebelumnya menemukan baseline policy `user_roles` menggunakan `is_admin()` yang turut mencakup Admin Kab/Kota; policy permissive yang luas dapat mengalahkan pembatasan wilayah lain. Draft additive untuk membatasi role wilayah tersedia di `database/migrations/20270101060000_scope_admin_user_roles_by_region.sql`, bersama fixture role-matrix, tetapi belum dijalankan terhadap PostgreSQL disposable. Target remote tidak diperiksa, sehingga status akses remote **tidak diketahui**, bukan diasumsikan sama dengan source lokal.

Route `/users` tetap dibatasi untuk Admin Provinsi/Super Admin sampai migration dan role-matrix benar-benar lolos dan deployment yang disetujui diverifikasi. Jangan promosikan draft atau buka akses regional berdasarkan tes teks/parser.

### P1 - Draft database belum melewati runtime gate

Tiga kelompok perubahan belum tervalidasi pada PostgreSQL disposable:

- Cleanup akun incomplete dan fanout WhatsApp: `database/migrations/20270101050000_incomplete_account_cleanup_and_admin_whatsapp.sql`.
- Scope role regional: `database/migrations/20270101060000_scope_admin_user_roles_by_region.sql`.
- Deadline/approval DSP T-30: `database/migrations/0074_match_lineup_submission_deadline.sql`, belum memiliki pasangan di migration CLI.

Audit terdahulu mencatat percobaan stack lokal memakai identitas/volume Docker yang sama dengan stack utama dan statusnya menjadi tidak pasti. Sesuai aturan repo, stack itu tidak boleh dipakai sebagai target reset atau test sebelum pemilik memverifikasi identitas/volume; jangan jalankan remote migration, `db pull`, repair, atau reset untuk mengatasi mismatch. Draft perlu preflight, eksekusi pada container baru yang terbukti disposable, verifikasi schema/data/grants/RLS, dan fixture role sebelum promosi.

Parser SQL yang lulus saat ini tidak membuktikan bahwa migration dapat dijalankan atau bahwa policy/trigger/RPC berperilaku benar.

### P1 - Drift migration menghambat kepercayaan pada test mirror

Laporan Stage 1 merekam 34 assertion kontrak SQL/migration yang gagal dan daftar file mirror/draft yang berbeda, termasuk grup registrasi dossier, quiz/LMS, notifikasi OneGate, tournament, match sheet, serta `0056_tournament_confirmation_deposit_withdrawal.sql`. Run terkini masih menampilkan mismatch mirror. Perbedaan perlu diklasifikasikan menjadi variasi line-ending/whitespace yang memang dinormalisasi, perubahan substantif, atau fixture yang membandingkan file yang salah.

Migration applied/historis tidak boleh ditulis ulang. Perbaikan harus berupa migration additive baru dan salinan promosi identik setelah runtime validation.

### P1 - Lifecycle cleanup belum memiliki rekonsiliasi otomatis yang lengkap

Urutan handler cleanup sudah melindungi dokumen ketika penghapusan Auth gagal, tetapi jika Auth berhasil dan penghapusan Storage gagal, dokumen dapat tertinggal. Belum ada sweeper terbatasi untuk `REGISTRATION_DOCUMENT_REMOVE_FAILED`. Klaim lease dan retry outbox juga belum disertai scheduler periodik/monitoring; jika provider sudah menerima pesan lalu proses mati sebelum status tersimpan, reclaim dapat mengirim duplikat.

Selain itu, daftar tabel `hasOperationalHistory()` telah diperluas menurut inspeksi source/migration, tetapi belum dibuktikan sebagai inventaris lengkap seluruh foreign key/riwayat lintas domain melalui PostgreSQL. Mengaktifkan physical delete sebelum pembuktian retensi/cascade berisiko menghapus atau meninggalkan data yang salah. Mitigasi sementara paling konservatif adalah menunda aktivasi physical cleanup sampai audit relasi dan fault-injection selesai.

### P2 - Import database menerima partial commit

`src/server/edge/import-database.ts` memproses record bertahap, melanjutkan setelah kegagalan, dan memakai service role. `dryRun` memvalidasi bentuk payload, bukan constraint aktual database. Runbook `database/IMPORT_RECOVERY_RUNBOOK.md` menjelaskan rekonsiliasi manual, tetapi tidak ada transaksi lintas batch atau rollback otomatis. Operator perlu menerima hasil parsial yang rinci dan mengulang hanya record unresolved; uji recovery lintas tabel/batch serta idempotensi masih diperlukan.

### P2 - Cakupan role/RLS dan alur end-to-end masih parsial

Workflow `.github/workflows/application-ci.yml` saat ini memasukkan sembilan fixture pgTAP: affiliation, banner, coach/player, check-in, registrasi hybrid, batas pemain, approval match sheet, resubmission organisasi, dan dukungan role review registrasi. Tiga fixture draft-dependent dikecualikan: cleanup akun, scope `user_roles`, dan resumable registration. Cakupan lebih baik daripada baseline audit terdahulu, tetapi belum menyatukan role-matrix untuk event, wasit/AFK lintas wilayah, organisasi, honor, data historis, serta API dan UI.

Belum ada file konfigurasi Playwright yang ditemukan. Karena itu, alur browser autentik, aksesibilitas, kamera/perangkat nyata, offline/PWA, dan navigasi mobile belum menjadi gate browser otomatis yang tampak di repo. Tes unit/kontrak tidak membuktikan alur pengguna lintas route dan RLS.

### P2 - Debt type/lint dan coverage operasional

Pencarian saat ini menemukan 12 file source dan satu file test non-generated yang masih memakai `@ts-nocheck`; `src/routeTree.gen.ts` juga memakai directive generated. Typecheck global tidak memberi jaminan tipe pada file yang diabaikan, khususnya hook audit/export, route admin/analytics, dan server seed.

Lint seluruh repo memiliki debt format yang besar menurut audit terdahulu. Jumlah lama 27.620 masalah belum diukur ulang; angka aktif yang terverifikasi sekarang hanya enam failure pada `lint:pilot`. Tidak disarankan format massal, tetapi baseline lint harus dapat memberi sinyal yang konsisten dan bertahap.

Domain lain yang masih perlu bukti operasional: backup/restore drill dan checksum; settlement/reconciliation honor terhadap bukti eksternal; retry/alert provider WhatsApp/email dan rotasi secret; beban report/export; serta aksesibilitas. Pemeriksaan audit ini tidak memakai akun autentik, provider live, atau data produksi.

### P2 - Pilihan peran pelatih belum didukung kontrak backend

Laporan Stage 3-5 mengidentifikasi UI belum boleh menawarkan `HEAD_COACH`/`ASSISTANT_COACH`: RPC `create_affiliation_request_rpc` saat ini hanya menerima catatan dan approval selalu menetapkan `HEAD_COACH`. Ini gap produk yang nyata, bukan sekadar UI tertinggal. Perlu perubahan kontrak/database baru beserta role/RLS test sebelum pilihan peran ditampilkan.

## Perkembangan yang Sudah Tercatat

- CI PostgreSQL meningkat menjadi sembilan fixture aktif; tiga fixture yang memerlukan draft tetap dikecualikan secara eksplisit.
- Import parsial sudah memiliki kontrak respons dan runbook recovery.
- Lima prioritas `@ts-nocheck` sudah dihapus pada tindak lanjut sebelumnya; masih ada debt lain seperti di atas.
- Perbaikan banner/flyer, dashboard organisasi, metadata route, serta beberapa kontrak role telah memiliki tes fokus. Sebagian perubahan tersebut kini terjebak konflik marker sehingga tidak dapat dianggap siap hanya karena pernah lulus tes fokus.
- Tidak ada migration draft yang dinyatakan applied oleh laporan ini.

## Urutan Penutupan yang Disarankan

1. Resolusi manual 11 blok konflik pada lima file; pertahankan maksud kedua sisi yang benar, terutama cleanup upload flyer dan helper cleanup akun.
2. Jalankan typecheck, tes spesifik lima file/fitur terdampak, `lint:pilot`, dan build; pastikan gate source hijau sebelum mengejar kegagalan migration.
3. Ekspor daftar lengkap 34 failure Vitest per nama tes/file, klasifikasikan drift mirror vs assertion kontrak substantif, lalu perbaiki test/draft baru tanpa mengubah riwayat applied.
4. Siapkan Docker Testcontainer baru dengan identitas dan volume yang dibuktikan disposable; jalankan preflight, draft migration, verifier, role/RLS matrix, dan tes aplikasi. Jika prasyarat Docker/kredensial terisolasi tidak tersedia, berhenti dan laporkan blocker.
5. Pastikan scope `user_roles` di target database sebelum membuka route/operasi regional. Promosi dan deployment hanya setelah hasil runtime lulus dan persetujuan target/migration spesifik diberikan.
6. Lengkapi worker retry/outbox dan storage reconciliation dengan monitoring, batas percobaan, idempotensi, serta fault-injection test.
7. Perkuat tes role/RLS lintas domain, browser E2E/accessibility, dan backup-restore drill; turunkan `@ts-nocheck`/lint debt secara bertahap.

## Batas Audit

Tidak dilakukan pemeriksaan schema/migration history remote, pgTAP pada database disposable, uji provider nyata, browser dengan sesi autentik, restore backup, atau fault injection pada storage/outbox. Status remote dan efektivitas policy di produksi tidak dapat disimpulkan dari source lokal. Audit sintaks SQL hanya mengonfirmasi 382 file dapat diparse.
