# Migrasi lokal AFP Sulsel

Folder ini menyimpan **draft SQL untuk database production eksternal** yang dikelola tim di VS Code. Tidak ada runner otomatis dan tidak ada koneksi production yang disimpan di repo. Penambahan file tidak menjalankan SQL.

## Struktur dan sumber kebenaran

```text
drizzle/migrations/                  # Riwayat yang dikelola Lovable; jangan diedit
database/
  migrations/
    0011_add_whatsapp_settings.sql   # Draft rekonsiliasi; tidak terdaftar di journal
    README.md
  scripts/
    verify_whatsapp_settings.sql     # Audit read-only, tidak mencetak secret
  templates/
    migration.sql.template          # Salin sebelum menulis perubahan baru
  COPILOT_INSTRUCTIONS.md
```

`private_whatsapp_settings` sudah didefinisikan pada migrasi historis `0003`. Draft `0011` hanya untuk production eksternal yang kekurangan objek tersebut. **Jangan replay migrasi 0000–0010 pada database live**: beberapa berisi penggantian skema dan data baseline.

Penomoran draft berikutnya dimulai `0012`, setelah memeriksa riwayat tim eksternal. Nomor file bukan bukti sinkronisasi atau status applied. Jangan menambah draft ini ke `drizzle/migrations/meta/_journal.json` dan jangan menduplikasi perubahan dalam dua runner.

## Alur eksekusi aman

1. Backup database serta berkas storage yang dibutuhkan; uji restore pada lingkungan terpisah. Dump skema/data saja bukan backup lengkap layanan auth, storage fisik, secrets, webhook, dan scheduler.
2. Gunakan staging terpisah dengan data sintetis atau data restore yang telah dianonimkan. Nonaktifkan pengiriman WhatsApp/email dan scheduler production di staging.
3. Jalankan audit di bawah dan simpan hasil non-rahasia. Pastikan PostgreSQL 15+, dependensi role/trigger, PK/default, dan kebijakan akses cocok. Audit terbatas ini bukan bukti seluruh database identik.
4. Review SQL; jalankan draft pada staging. Periksa jumlah baris konfigurasi sebelum/sesudah secara manual dan uji akses Admin Provinsi, Admin Kabupaten, Panitia, Wasit, dan anon dengan sesi masing-masing. Hanya Admin Provinsi boleh mengakses konfigurasi; service role hanya untuk server terpercaya.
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

## Batasan dan keamanan

- Transaksi melindungi perubahan SQL dalam draft ini; bukan jaminan tanpa kehilangan data atau tanpa downtime. Timeout lock 5 detik sengaja membuat SQL gagal daripada menunggu lama. Setelah kegagalan pada SQL Editor, lakukan `ROLLBACK` bila sesi masih dalam transaksi gagal.
- Operasi seperti `CREATE INDEX CONCURRENTLY` tidak boleh dibungkus transaksi; gunakan migration terpisah dengan runbook khusus bila diperlukan.
- Tidak ada INSERT, UPDATE data, DELETE data, TRUNCATE, DROP TABLE, atau DROP COLUMN dalam draft ini. Penggantian policy/trigger/view tetap mengubah perilaku akses dan wajib diuji.
- Draft mengikuti kontrak historis: Admin Provinsi mempunyai akses tabel rahasia; view tidak menampilkan ciphertext. Ini bukan redesign keamanan secret atau bukti pengiriman Meta berfungsi.
- Secret dan kunci enkripsi hanya pada konfigurasi server, tidak dalam SQL/repo. Baris konfigurasi baru tidak dibuat otomatis.
- File `.env*`, `.pgpass`, `.pg_service.conf`, backup, dan data production tidak boleh di-commit. Pastikan aturan ignore dan penyimpanan tim mencakupnya sebelum membuat file tersebut.
- Validasi database nyata, uji restore, dan uji sesi role di staging tetap wajib; file-file ini tidak menjalankannya secara otomatis.