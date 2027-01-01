# Stage 3-5 Revalidation

Tanggal: 2027-01-01

## Tahap 3: Pengumuman dan Dashboard

- Banner homepage memakai tinggi kartu terbatas, judul maksimal dua baris, ringkasan maksimal empat baris, tombol detail, pratinjau gambar/deskripsi/label sponsor/CTA pada dialog detail, dan state detail manual yang terpisah dari dismiss popup otomatis.
- Form pengajuan, edit, dan detail event memakai editor flyer bersama. Validasi menerima JPG/PNG/WebP hingga 10 MB, preview file terpilih dan flyer yang sudah ada, deskripsi publik, serta hapus/batal. Path lama baru dibersihkan setelah update event berhasil.
- Dashboard pemain menampilkan nama organisasi, request pending dapat dibatalkan oleh pemrakarsa, dan afiliasi accepted diproyeksikan sebagai maksimal satu klub serta satu sekolah terbaru.
- Dashboard pelatih memisahkan afiliasi accepted dari permintaan/undangan dan mempertahankan status/nomor lisensi.
- Dashboard pemantau menyatakan bahwa ringkasan tugas/laporan belum dapat ditampilkan tanpa data penugasan.
- Blocker yang belum diimplementasikan: pilihan `HEAD_COACH`/`ASSISTANT_COACH`. RPC `create_affiliation_request_rpc` hanya menerima `p_note`; saat approval, SQL saat ini selalu menetapkan `HEAD_COACH`. Menampilkan pilihan tanpa mengubah kontrak database akan menyesatkan, sehingga tidak ditambahkan. Perubahan kontrak memerlukan migrasi baru dan validasi PostgreSQL.
- Tes banner 5/5, flyer 6/6, affiliation/dashboard 6/6, dan connectivity organisasi 4/4 lulus.

## Tahap 4: LMS dan Metadata

- Parser video mendukung `drive.google.com/file/d/<ID>/view`, mengubahnya menjadi preview iframe responsif, dan menampilkan petunjuk akses bila file tidak dapat dimuat; YouTube, Vimeo, dan video file tetap didukung.
- Seluruh 24 route yang diminta memakai title, description, `og:title`, `og:description`, `og:type`, dan `twitter:card` unik. Tidak ditambahkan `og:image` placeholder/relatif.
- Tes parser Drive valid/invalid dan tes metadata route lulus.

## Tahap 5: CI, Import, dan Type Debt

- Job PostgreSQL CI sekarang menjalankan 9 fixture yang tersedia pada baseline migration CLI: affiliation, banner, coach/player workflow, match check-in, hybrid registration, player boundaries, match-sheet approvals, organization resubmission, dan registration-review role support.
- Tiga fixture draft-dependent tetap dikecualikan dan dijelaskan di workflow: account cleanup, regional `user_roles`, dan resumable registration. File draft belum dipromosikan/tervalidasi.
- Import memproses record secara bertahap dan melanjutkan setelah error per-record. Kontrak `partial`/dry-run dan recovery tercatat di `database/IMPORT_RECOVERY_RUNBOOK.md`; fault test membuktikan record setelah kegagalan tetap diproses.
- `@ts-nocheck` di lima prioritas yang diminta berhasil dihapus. Tipe RPC opsional di `useReports`, nullability di `useAnalytics`, dan ringkasan status yang mengabaikan status null telah dirapikan.
- Secret checklist produksi/staging tersedia di `database/ENVIRONMENT_SECRET_CHECKLIST.md`; tidak ada nilai secret yang dicatat.

## Validasi Akhir dan Batas

- Tes fokus lintas perubahan: 13 file / 65 tes lulus.
- Vitest penuh: 313 file, 812 tes; 767 lulus, 34 gagal, 11 skip. Seluruh kegagalan tersisa adalah kontrak/assertion migration mirror atau isi SQL draft/mirror, tercatat di `reports/STAGE1_REVALIDATION_2027-01-01.md`.
- Typecheck lulus. Build produksi lulus.
- Tidak ada Testcontainer/pgTAP, uji provider live, atau uji kamera perangkat nyata yang dijalankan. Stack Supabase lokal yang ada belum terbukti disposable dan laporan audit menyatakan volume/state-nya tidak pasti; tidak digunakan untuk reset atau validasi migration.
- Tidak ada file migration yang diubah, dipromosikan, atau diterapkan. Tidak ada perintah database remote/push yang dijalankan.