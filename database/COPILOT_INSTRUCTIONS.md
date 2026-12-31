# Instruksi Copilot: migrasi production AFP Sulsel

Lampirkan file ini ke konteks Copilot bersama `AGENTS.md`, `TECHNICAL_DOCUMENTATION.md`, dan `database/migrations/README.md` saat meminta pengembangan; penempatan di folder ini tidak menjamin Copilot membacanya otomatis.

> Bangun satu vertical slice hingga selesai: SQL draft, akses role/RLS, server, hook, UI, automated test, dan runbook deploy. Baca kontrak kode dan skema nyata; jangan menyimpulkan sinkron hanya dari nama tabel. Jangan menghubungkan pengujian penulisan ke production. Jangan menjalankan migrasi, reset, push, seed, atau mengubah secrets tanpa persetujuan eksplisit. Untuk proyek yang masih dikelola Lovable, ikuti blok managed di AGENTS.md.

## Kontrak wajib untuk database live

Database Supabase remote adalah database live. Aturan ini mengalahkan instruksi umum lain yang tampak membolehkan perubahan langsung.

- Agent dilarang menjalankan `supabase db pull` atau `supabase migration repair` pada target mana pun, serta dilarang mereset database live. Reset hanya boleh dilakukan pada container Docker test lokal yang disposable sesuai workflow. Jangan mengubah `supabase_migrations.schema_migrations` secara langsung.
- Jangan mengedit, menimpa, mengganti nama, atau menghapus file migrasi yang sudah ada/applied untuk memperbaiki database. Setiap perbaikan SQL harus berupa file migrasi baru yang additive di `database/migrations/` sebagai draft offline.
- Sebelum promosi atau push, wajib terapkan setiap draft SQL pada Docker Testcontainer baru dan disposable yang dibangun dari baseline migrasi saat ini. Jalankan verifikasi SQL/schema, integritas data, role/RLS yang relevan, dan automated test terhadap container tersebut; tes statis yang hanya membaca teks migrasi tidak cukup. Gunakan kredensial test terisolasi dari `.env.local`, jangan pernah gunakan kredensial production. Jika Docker/Testcontainer tidak tersedia atau validasi gagal, hentikan proses dan laporkan blocker; jangan promosikan atau push.
- Setelah seluruh tes dan verifikasi draft lulus, promosikan dengan menyalin SQL yang sama persis ke file timestamped baru di `supabase/migrations/`. Pertahankan draft offline dan pastikan kedua file identik. Jangan promosikan draft yang belum lulus tes.
- `supabase db push`/deploy remote tetap memerlukan persetujuan eksplisit user untuk target dan migrasi yang disebutkan. Sebelum push, tampilkan target project/environment, nama migrasi, hasil tes, serta precondition. Jangan push bila history remote/local tidak sinkron.
- Jika push terhalang migration history yang hilang/drift, berhenti. Jangan jalankan pull, reset, repair, atau menebak isi migrasi. Laporkan versi yang berbeda dan minta keputusan user setelah menyediakan diagnosis read-only serta rencana pemulihan.

## Aturan kerja

1. Simpan SQL eksternal sebagai draft baru di `database/migrations/`; setelah tes lulus, promosikan salinan identiknya ke `supabase/migrations/`. Jangan edit riwayat applied atau file migrasi lama. Periksa nomor lokal terakhir sebelum memilih nomor baru.
2. Prioritaskan perubahan additive dan backward-compatible. Jangan DROP TABLE/COLUMN, TRUNCATE, rename, perubahan tipe in-place, atau hapus data untuk menyelaraskan skema.
3. Preflight struktur, tipe, default, constraints, grants, policies, fungsi, serta data yang mungkin melanggar aturan baru. `IF NOT EXISTS` bukan validasi struktur.
4. Kolom baru pada tabel berisi data harus nullable atau mempunyai default yang sesuai. Uji dampak default dan lock pada ukuran staging realistis.
5. Gunakan transaksi bila operasinya mendukung; tetapkan timeout. Index concurrent dan operasi khusus harus mempunyai prosedur terpisah.
6. Tabel public baru memerlukan GRANT, RLS, dan policy spesifik sesuai penggunanya. Jangan menambah `USING (true)` untuk data privat. Service-role hanya pada server setelah pemeriksaan caller.
7. User ID aplikasi berupa UUID atau relasi ke public.profiles; ikuti pengecualian lifecycle yang sudah terdokumentasi. Jangan ubah schema managed.
8. Pertahankan matriks role aplikasi: Panitia mengajukan event tanpa approval/penugasan; Admin Provinsi mengelola seluruh wilayah; Admin Kabupaten hanya wilayah sendiri; wasit hanya data yang diizinkan.
9. Jangan commit kredensial, connection string, secret terenkripsi, backup, atau data personal production. Jangan mengirim WhatsApp/email nyata dari staging.
10. Sebelum promosi, uji SQL pada Docker Testcontainer disposable dari baseline bersih; jalankan preflight, migrasi draft, verifikasi schema/data, matriks role/RLS, dan tes aplikasi relevan. Uji staging dan alur UI dengan sesi autentik bila tersedia. Catat apa yang benar-benar diuji; jangan menjanjikan bebas risiko atau 100% identik.
11. Deploy SQL kompatibel terlebih dahulu, verifikasi, baru kode pemakainya. Rollback kode tidak boleh otomatis menghapus objek/data baru.
12. Berikan daftar file, risiko, precondition, tes, langkah deploy, dan blocker; jangan menyebut draft sebagai migration applied.