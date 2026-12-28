# Nomor punggung tetap per turnamen dan alur Roster → DSP → Check-in

## Tujuan

1. Nomor punggung pemain tidak dapat berubah selama satu turnamen. Di turnamen lain, pemain yang sama boleh memakai nomor berbeda.
2. Peserta turnamen mengikuti satu urutan: pilih pemain dari database klub/sekolah → tetapkan nomor punggung → daftarkan di DSP pertandingan → check-in sebelum laga.

Rencana ini menggantikan rencana DSP sebelumnya. Halaman Susun DSP, tab Pertandingan, dan detail hasil laga ternyata sudah ditambahkan lewat pembaruan terbaru, jadi tidak dibangun ulang.

## Kondisi saat ini

| Langkah | Sudah berjalan | Yang masih kurang |
|---|---|---|
| Pilih pemain | Hanya pemain terverifikasi yang masih terdaftar di klub/sekolah itu | — |
| Nomor punggung | Nomor 1–99, tidak boleh kembar dalam satu tim, disimpan per turnamen | Bila roster dibuka lagi untuk perbaikan, nomor masih bisa diganti |
| DSP | Klub/sekolah punya halamannya sendiri; nomor diambil dari roster | **Tombol Kirim DSP selalu gagal**, lihat di bawah |
| Check-in | Pemain yang tidak ada di DSP sudah ditolak | Jumlah hadir dihitung dari seluruh roster, bukan dari pemain di DSP |

Masalah lain yang ditemukan pada alur ini:

- **Kirim DSP selalu ditolak di layar baru.** Susunan yang benar pun mendapat pesan "Nomor punggung tidak boleh duplikat". Akibatnya, klub/sekolah belum bisa mengirim DSP sama sekali.
- **Perbaikan roster memutus DSP.** Menyimpan ulang roster membuat pemain di DSP lama tidak lagi dikenali saat check-in. Bila sudah ada check-in, roster tidak bisa disimpan.
- **Satu kartu kuning sudah membuat pemain tidak bisa dipilih di DSP**, tanpa alasan. Saat check-in, batasnya dua kartu kuning.
- **Kartu kuning dari turnamen lain ikut dihitung** saat DSP dikirim.
- **Layar DSP petugas menampilkan dua penyusun sekaligus.** Penyusun lama tidak menyediakan pilihan kapten.

Data aktif: 192 pemain di roster, belum ada DSP atau check-in tersimpan, dan belum ada pemain dengan nomor berbeda dalam satu turnamen.

## Aturan nomor punggung

- Nomor ditetapkan klub/sekolah saat memilih pemain untuk turnamen.
- Nomor masih dapat diperbaiki sampai tim **disahkan** AFP/AFK.
- Setelah disahkan, nomor tetap sampai turnamen selesai. Klub/sekolah, panitia, dan admin tidak dapat mengubahnya, termasuk saat roster dibuka kembali.
- Bila pemain diganti setelah pengesahan, nomornya **tidak dipakai pemain lain** di turnamen itu. Bila ia dimasukkan lagi, nomornya kembali sama.
- Bila tim mundur atau ditolak, kunci nomornya dilepas.
- Kunci hanya berlaku untuk turnamen tersebut.

Waktu penguncian (saat tim disahkan) dan nomor pemain yang diganti adalah pilihan saya. Bila Anda ingin nomor terkunci sejak pendaftaran dikirim, atau nomor lama boleh dipakai pengganti, sampaikan sebelum menyetujui rencana.

## Yang akan dikerjakan

### 1. Roster dan nomor punggung

- Kolom nomor memberi tanda langsung pada pemain yang nomornya kembar atau belum diisi.
- Sebelum mengirim, muncul ringkasan nama dan nomor dengan peringatan bahwa nomor tidak bisa diubah setelah tim disahkan.
- Setelah disahkan, nomor tampil dengan tanda **Tetap** dan tidak bisa diedit.
- Perbaikan roster mempertahankan DSP dan check-in pemain yang tidak diganti. Pemain yang sudah pernah check-in tidak dapat dikeluarkan dari roster.

### 2. DSP pertandingan

- Kirim DSP diperbaiki sehingga susunan yang benar diterima.
- Hanya pemain dari roster turnamen yang bisa dipilih. Nomornya tampil baca-saja.
- Aturan denda dan kartu disamakan dengan check-in, dan alasan selalu tampil bila pemain tidak bisa dipilih.
- Layar petugas hanya memakai satu penyusun per tim, lengkap dengan posisi dan kapten.

### 3. Check-in sebelum laga

- Daftar utama berisi pemain yang ada di DSP. Pemain roster di luar DSP dipisahkan.
- Jumlah hadir dihitung dari pemain DSP, misalnya **8 / 12 hadir**.
- Bila DSP satu tim belum dikirim, layar menampilkan "DSP belum dikirim" untuk tim itu.
- Bila pemain yang sudah check-in dikeluarkan dari DSP, check-in-nya dibatalkan otomatis dan tercatat.
- Syarat minimal 5 pemain hadir per tim sebelum laga dimulai tetap berlaku.

## Pengujian

- Nomor bisa diperbaiki sebelum tim disahkan dan ditolak sesudahnya, untuk semua peran.
- Pemain yang sama dapat memakai nomor berbeda di turnamen lain.
- Nomor pemain yang diganti ditolak untuk pemain baru.
- Susunan DSP yang benar terkirim; pemain di luar roster ditolak.
- Satu kartu kuning tidak menghalangi; dua kartu kuning di turnamen yang sama menghalangi; kartu dari turnamen lain tidak dihitung.
- DSP dan check-in tetap utuh setelah roster diperbaiki.
- Satu alur penuh dari roster sampai laga dimulai dijalankan di basis data uji terpisah.
- Tampilan setelah login perlu Anda periksa dengan akun klub/sekolah, karena sesi login tidak dapat saya sediakan sendiri.

## Di luar lingkup

- Lama sanksi: dua kartu kuning atau satu kartu merah tetap menghalangi pemain sampai turnamen selesai, seperti aturan check-in sekarang.
- Perhitungan skor, klasemen, tiketing, dan tampilan tab Pertandingan.

## Rincian teknis

**Backend** — satu migrasi aditif dan transaksional, dengan salinan di `database/migrations/`.

- Tabel baru `event_player_jersey_locks`: `event_id`, `team_id`, `player_id`, `jersey_number`, `locked_at`; unik pada `(event_id, player_id)` dan `(team_id, jersey_number)`. RLS aktif, tanpa akses langsung untuk `anon`/`authenticated`; `service_role` diberi hak akses.
- Trigger pada `event_teams`: mengisi kunci saat status menjadi `OFFICIALLY_APPROVED` atau `roster_locked` menjadi true, termasuk pemain baru saat pengesahan ulang; menghapusnya saat `WITHDRAWN`/`REJECTED`.
- Trigger pada `event_team_rosters` (`INSERT`/`UPDATE`): menolak nomor yang berbeda dari kunci pemain atau yang dikunci untuk pemain lain di tim itu (`JERSEY_NUMBER_LOCKED`). Berlaku untuk semua jalur tulis.
- Pengisian awal kunci untuk tim yang sudah disahkan (16 tim, 192 pemain).
- `save_manager_tournament_roster_rpc`: `DELETE` + `INSERT` diganti pembaruan per `player_id` agar `event_team_rosters.id` tidak berubah. Saat ini `match_lineups.roster_id` menjadi `NULL` dan `match_player_checkins.roster_id` menolak penghapusan. Pertukaran nomor sebelum pengesahan ditangani tanpa melanggar `uq_team_jersey`.
- `get_team_jersey_locks_rpc(p_team_id)`: untuk pengelola tim, panitia event, dan admin sesuai wilayah.
- Fungsi internal `match_player_ineligibility_reason(p_match_id, p_player_id)` memuat aturan denda dan kartu dari `check_in_match_player_rpc`; dipakai editor DSP, penyimpanan DSP, dan check-in.
- `save_match_team_lineup_rpc`: membatalkan check-in pemain yang keluar dari DSP dan mencatatnya di `match_player_checkin_audit`.
- Semua fungsi memakai `SECURITY DEFINER` dan `SET search_path = public`; fungsi internal tidak dapat dipanggil dari browser.

**Frontend**

- `MatchLineupEditor.tsx`: kirim `jersey_number` dari roster ke `validateLineupCounts`, bukan `0`.
- `events.$id.matches.$matchId.tsx`: hapus penyusun lama, `draftLineups`, dan tombol "Simpan DSP"; pertahankan daftar ofisial dan cetak. Hapus `useSaveMatchLineups` bila tidak lagi dipakai.
- `events.$id.register-team.tsx` dan `events.$id.team.$teamId.tsx`: komponen bersama untuk baris pemain, penanda nomor kembar, tanda Tetap, dan ringkasan konfirmasi.
- `MatchPlayerCheckIn.tsx`: pengelompokan dan hitungan berdasarkan `dsp_status`.
- Tes perilaku di `src/test/` melengkapi `teamDspWorkflow.test.ts`, yang kini hanya memeriksa isi teks berkas.
