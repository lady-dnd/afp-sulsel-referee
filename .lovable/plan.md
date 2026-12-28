# Penyusunan DSP oleh klub/sekolah dan hasil pertandingan tim

## Tujuan

1. Manajer klub dan ofisial sekolah dapat menyusun DSP (Daftar Susunan Pemain) timnya sendiri untuk setiap pertandingan.
2. Klub dan sekolah dapat melihat hasil semua pertandingan yang sudah dijalani timnya.

## Keputusan yang sudah ditetapkan

- DSP boleh disusun dan diubah klub/sekolah **sampai laga dimulai**, tanpa tenggat. Setelah laga berjalan, DSP terkunci bagi klub/sekolah.
- DSP **langsung sah** begitu dikirim. Petugas pertandingan hanya mengoreksi bila perlu.

## Kondisi saat ini

- Layar DSP sudah ada di lembar pertandingan, tetapi hanya petugas dan admin yang dapat menyimpannya. Klub/sekolah tidak punya halaman atau izin untuk mengisi.
- Starter dan cadangan ditentukan otomatis menurut urutan klik. Kapten dan posisi tidak bisa dipilih.
- Menyimpan DSP menghapus lalu menulis ulang susunan **kedua tim** dalam dua langkah terpisah. Jika langkah kedua gagal, susunan lama hilang.
- Pemain yang terkena sanksi kartu masih bisa dipilih di layar DSP, lalu baru ditolak saat check-in.
- Manajer tim dapat membaca susunan dan nomor telepon ofisial lawan sebelum laga lewat dokumen DSP.
- Tab "Jadwal Tim" menampilkan jadwal dan status, tetapi tidak menampilkan skor. Belum ada daftar hasil atau detail laga untuk klub/sekolah.
- Data aktif: 27 pertandingan, semuanya masih terjadwal, dan belum ada DSP tersimpan. 16 tim uji sudah punya roster yang bisa dipakai menyusun DSP.

## Yang akan dibangun

### 1. Halaman Susun DSP

Klub/sekolah membukanya dari tab **Turnamen & Liga** dan dari **Jadwal Tim**.

- Informasi laga: lawan, tanggal, jam, lapangan, dan babak.
- Daftar pemain dari roster resmi tim, masing-masing dengan pilihan **Starter / Cadangan / Tidak dibawa**, posisi untuk laga ini, dan penanda kapten.
- Penghitung langsung: starter 5/5, kiper 1/1, cadangan maksimal 9, kapten 1.
- Pemain yang tidak boleh bermain tetap terlihat tetapi tidak bisa dipilih, disertai alasannya (denda belum lunas, sanksi kartu, atau tidak lolos skrining).
- Tombol **Salin DSP laga sebelumnya**. Pemain yang sedang tidak boleh bermain otomatis dilewati.
- Tombol **Kirim DSP** dan **Cetak DSP** untuk tim sendiri.
- Setelah laga dimulai, halaman menjadi baca-saja.

Aturan pengiriman:

| Aturan | Akibat bila tidak terpenuhi |
|---|---|
| Tepat 5 starter, tepat 1 kiper di antaranya | Ditolak |
| Maksimal 9 cadangan | Ditolak |
| Tepat 1 kapten | Ditolak |
| Pemain berasal dari roster resmi dan boleh bermain | Ditolak |
| Tim sudah disahkan dan roster terkunci | Ditolak |
| Pelatih kepala dan lisensinya tercantum | Peringatan saja |

### 2. Layar DSP petugas

- Memakai susunan pilihan yang sama: starter/cadangan, posisi, dan kapten.
- Setiap tim disimpan terpisah, sehingga koreksi satu tim tidak mengubah tim lain.
- Tampil status **Belum dikirim / Sudah dikirim** per tim, beserta nama pengubah terakhir dan waktunya.
- Petugas yang boleh mengoreksi: wasit yang bertugas, pengawas pertandingan, panitia pemilik event, dan admin sesuai wilayah. Koreksi tetap bisa dilakukan sampai lembar laga disahkan.
- Koreksi petugas tercatat dan terlihat oleh klub/sekolah. Sebelum laga dimulai, klub masih dapat mengubahnya lagi; perubahan terakhir yang berlaku.

### 3. Kerahasiaan susunan

- Klub/sekolah hanya melihat DSP timnya sendiri sebelum laga dimulai.
- Susunan lawan terbuka setelah laga dimulai.
- Nomor telepon ofisial lawan tidak pernah ditampilkan kepada klub/sekolah.

### 4. Hasil Pertandingan

Tab baru **Pertandingan** di dashboard klub dan sekolah, dengan dua bagian:

- **Akan datang:** jadwal laga, status DSP, dan tombol **Susun DSP** atau **Lihat DSP**.
- **Hasil:** laga yang sudah selesai.

Kolom hasil: Tanggal, Turnamen & Kategori, Babak, Lawan, Skor, Hasil (**Menang / Seri / Kalah**), dan tombol **Lihat Detail**. Tersedia pencarian, filter turnamen dan hasil, serta ringkasan jumlah main, menang, seri, kalah, gol masuk, dan gol kebobolan. Skor selalu ditulis dari sisi tim sendiri.

**Detail laga** berisi skor akhir, skor babak pertama, pencetak gol, kartu, susunan pemain kedua tim, dan nama wasit. Halaman ini baca-saja.

Di layar lebar tampil sebagai tabel; di ponsel sebagai kartu padat dengan tombol yang mudah disentuh. Tab **Jadwal Tim** di halaman klasemen juga akan menampilkan skor laga yang selesai.

## Hal yang perlu diketahui

- **Masa sanksi kartu:** aturan yang sekarang dipakai saat check-in membuat pemain dengan kartu merah, atau dua kartu kuning dari laga sebelumnya, tidak bisa bermain **sampai turnamen berakhir**. Rencana ini memakai aturan yang sama di DSP agar hasilnya konsisten. Jika sanksi seharusnya hanya satu laga, sampaikan sebelum menyetujui rencana agar DSP dan check-in diubah bersamaan.
- **Adu penalti:** gol adu penalti saat ini ikut dijumlahkan ke skor akhir. Laga yang ditentukan lewat adu penalti akan diberi keterangan **"termasuk adu penalti"**; cara menghitung skornya tidak diubah.
- Daftar hasil akan kosong sampai ada pertandingan yang diselesaikan.

## Urutan pengerjaan

1. Aturan penyimpanan, izin, dan kerahasiaan DSP di backend.
2. Halaman Susun DSP dan pembaruan layar DSP petugas.
3. Tab Pertandingan, hasil, dan detail laga.
4. Pengujian.

## Pengujian

- Klub hanya dapat mengubah DSP timnya sendiri; tim lawan ditolak.
- Pengiriman klub ditolak setelah laga dimulai, sedangkan koreksi petugas masih diterima sampai lembar disahkan.
- Setiap aturan pada tabel di atas diuji satu per satu.
- Menyimpan DSP satu tim tidak mengubah tim lain, dan penyimpanan yang gagal tidak menghapus susunan lama.
- Susunan lawan tersembunyi sebelum laga dan terbuka sesudah laga dimulai.
- Menang, seri, dan kalah benar untuk tim di sisi kandang maupun tandang.
- Alur dengan data turnamen uji 16 klub dijalankan di basis data uji terpisah, sehingga data aktif tidak berubah.
- Tampilan setelah login perlu diperiksa dengan akun klub, karena sesi login tidak dapat saya sediakan sendiri.

## Di luar lingkup

- Persetujuan DSP oleh petugas, tenggat DSP, dan notifikasi WhatsApp terkait DSP.
- Perubahan cara menghitung skor, klasemen, atau aturan check-in.
- Paket lain yang sudah dirancang sebelumnya, seperti tiketing dan tabel Turnamen Saya.

## Rincian teknis

**Backend** (satu migrasi aditif dan transaksional melalui alat migrasi, dengan salinan di `database/migrations/`; tanpa tabel atau kolom baru)

- `save_match_team_lineup_rpc(p_match_id, p_team_id, p_players jsonb)`: `SECURITY DEFINER`, `SET search_path = public`, `EXECUTE` hanya untuk `authenticated`. Mengunci baris laga dengan `FOR UPDATE`, memeriksa `team_id` termasuk `home_team_id`/`away_team_id`, menjalankan semua aturan, lalu mengganti baris tim tersebut secara atomik. Nomor punggung dan `roster_id` diambil dari roster, bukan dari kiriman browser.
- Hak klub: pengelola aktif di `club_managers`/`school_managers` atau `manager_user_id`, dan hanya saat status `scheduled` atau `postponed`. Hak petugas: `can_operate_match_checkin`, sampai `finalized_at` terisi.
- Pemeriksaan sanksi dan denda disatukan dalam fungsi internal dengan aturan yang sama seperti `check_in_match_player_rpc`; fungsi check-in tidak diubah.
- Setiap penyimpanan dicatat ke `audit_logs` (`MATCH_LINEUP_SAVED`) dengan data lama dan baru. Nama pengubah terakhir dibaca dari catatan ini melalui RPC.
- `get_match_team_lineup_editor_rpc(p_match_id, p_team_id)`: roster, kelayakan beserta alasan, susunan tersimpan, susunan laga sebelumnya, dan pengubah terakhir.
- `get_my_organization_matches_rpc(p_entity_type, p_entity_id)`: jadwal dan hasil tim milik organisasi, termasuk sisi tim, skor, status DSP, dan penanda adu penalti.
- `get_organization_match_detail_rpc(p_match_id)`: proyeksi aman untuk detail laga, tanpa NIK, telepon, atau catatan internal.
- `get_match_dsp_official_document_rpc`: untuk pemanggil yang hanya manajer tim, `lineup` lawan dikosongkan sebelum laga dimulai dan `phone` lawan selalu dihapus. Peran petugas tidak berubah.
- Hak tulis langsung `authenticated` pada `match_lineups` dicabut setelah layar petugas memakai RPC, agar aturan tidak bisa dilewati. Hak baca tetap.

**Frontend**

- Komponen bersama `src/components/match/MatchLineupEditor.tsx`, dipakai halaman klub dan tab DSP petugas.
- Route `src/routes/events.$id.matches.$matchId_.dsp.tsx` dan `src/routes/events.$id.matches.$matchId_.result.tsx`, keduanya memakai `ProtectedRoute` untuk `manajer_klub` dan `official_sekolah`.
- Hook `useMatchTeamLineup.ts` dan `useOrganizationMatches.ts`. `useSaveMatchLineups` diganti penyimpanan per tim.
- `validateLineupCounts` di `src/lib/matchLineupEligibility.ts` ditambah aturan kapten; aturan hasil laga ditempatkan di `src/lib/matchResult.ts`.
- Komponen `src/components/organization/OrganizationMatchesTab.tsx` dipasang di `OrganizationManagerDashboard.tsx`; `events.$id.standings.tsx` ditambah skor pada Jadwal Tim.
- Tes ditempatkan di `src/test/` bersama tes DSP dan check-in yang sudah ada.
