# Instruksi Copilot: migrasi production AFP Sulsel

Lampirkan file ini ke konteks Copilot bersama `AGENTS.md`, `TECHNICAL_DOCUMENTATION.md`, dan `database/migrations/README.md` saat meminta pengembangan; penempatan di folder ini tidak menjamin Copilot membacanya otomatis.

> Bangun satu vertical slice hingga selesai: SQL draft, akses role/RLS, server, hook, UI, automated test, dan runbook deploy. Baca kontrak kode dan skema nyata; jangan menyimpulkan sinkron hanya dari nama tabel. Jangan menghubungkan pengujian penulisan ke production. Jangan menjalankan migrasi, reset, push, seed, atau mengubah secrets tanpa persetujuan eksplisit. Untuk proyek yang masih dikelola Lovable, ikuti blok managed di AGENTS.md.

## Aturan kerja

1. Simpan SQL eksternal sebagai draft di `database/migrations/`; jangan edit riwayat applied atau journal terkelola. Periksa nomor terakhir sebelum memilih nomor baru.
2. Prioritaskan perubahan additive dan backward-compatible. Jangan DROP TABLE/COLUMN, TRUNCATE, rename, perubahan tipe in-place, atau hapus data untuk menyelaraskan skema.
3. Preflight struktur, tipe, default, constraints, grants, policies, fungsi, serta data yang mungkin melanggar aturan baru. `IF NOT EXISTS` bukan validasi struktur.
4. Kolom baru pada tabel berisi data harus nullable atau mempunyai default yang sesuai. Uji dampak default dan lock pada ukuran staging realistis.
5. Gunakan transaksi bila operasinya mendukung; tetapkan timeout. Index concurrent dan operasi khusus harus mempunyai prosedur terpisah.
6. Tabel public baru memerlukan GRANT, RLS, dan policy spesifik sesuai penggunanya. Jangan menambah `USING (true)` untuk data privat. Service-role hanya pada server setelah pemeriksaan caller.
7. User ID aplikasi berupa UUID atau relasi ke public.profiles; ikuti pengecualian lifecycle yang sudah terdokumentasi. Jangan ubah schema managed.
8. Pertahankan matriks role aplikasi: Panitia mengajukan event tanpa approval/penugasan; Admin Provinsi mengelola seluruh wilayah; Admin Kabupaten hanya wilayah sendiri; wasit hanya data yang diizinkan.
9. Jangan commit kredensial, connection string, secret terenkripsi, backup, atau data personal production. Jangan mengirim WhatsApp/email nyata dari staging.
10. Uji staging, matriks role, alur UI dengan sesi autentik, jumlah baris dan integritas referensi. Catat apa yang benar-benar diuji; jangan menjanjikan bebas risiko atau 100% identik.
11. Deploy SQL kompatibel terlebih dahulu, verifikasi, baru kode pemakainya. Rollback kode tidak boleh otomatis menghapus objek/data baru.
12. Berikan daftar file, risiko, precondition, tes, langkah deploy, dan blocker; jangan menyebut draft sebagai migration applied.