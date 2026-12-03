# Audit pengajuan event dan persetujuan AFP/AFK

**Tanggal:** 3 Desember 2026 UTC. **Metode:** code-review, pembacaan data dan definisi fungsi secara read-only, serta pengujian yang sudah tersedia. Tidak ada perubahan kode aplikasi, akun, pengajuan, surat, atau konfigurasi keamanan.

## Kesimpulan

Alur penyelenggara dan alur persetujuan admin **belum konsisten**. Masalah “Akun Penyelenggara Resmi: Belum ditautkan” bukan sekadar teks tampilan: pengajuan panitia memang tidak otomatis menyimpan hubungan akun penyelenggara, sementara dashboard masih menganggap akun pembuat sebagai penyelenggara.

### Fakta pada data yang terhubung

| Pemeriksaan | Hasil |
|---|---:|
| Event yang tidak dihapus | 8 |
| Akun penyelenggara sudah ditautkan | 6 |
| Akun penyelenggara belum ditautkan | 2 |
| Pengajuan panitia tanpa tautan penyelenggara | 1 |
| Event berstatus diajukan | 1, cakupan PROVINSI |
| Event disetujui tanpa tautan penyelenggara | 1 |
| Surat berbeda dari data event saat ini | 1: tanggal mulai, tanggal selesai, dan lokasi |
| Kategori dengan denda berbeda dari denda event | 1 |
| Event disetujui tanpa nomor/token rekomendasi | 0 |
| Event diajukan/ditolak yang sudah mempunyai token rekomendasi | 0 |
| Event tanpa kontak pemohon atau riwayat pengajuan | 0 |
| Akun tertaut dengan profil hilang/nama kosong | 0 |

Angka ini berlaku untuk data yang terhubung saat audit, bukan klaim bahwa semua lingkungan produksi memiliki kondisi yang sama. Tidak ada identitas, kontak, atau token pengguna yang dicantumkan.

## Temuan prioritas 1 — tutup sebelum memperluas penggunaan

### 1. Identitas penyelenggara berbeda antara pengajuan, dashboard, dan dossier

**Terbukti pada kode dan data.** Form hanya menampilkan pemilih akun panitia untuk Admin Provinsi. Panitia mengirim `organizer_user_id: null`. Aturan `validate_event_organizer` hanya mengizinkan Admin Provinsi menetapkan akun non-null; menambahkan ID akun sendiri di form saja akan ditolak oleh aturan yang sekarang.

Dashboard dan izin operasi menerima **akun tertaut ATAU akun pembuat**, tetapi dossier hanya membaca nama akun tertaut. Karena itu, panitia bisa melihat “Turnamen Saya” sementara admin membaca “Belum ditautkan” untuk turnamen yang sama. Enam akun tertaut memiliki profil/nama valid; tidak ditemukan bukti bahwa kegagalan relasi profil menjadi penyebab utama pada data ini.

**Dampak:** admin tidak mendapat identitas penanggung jawab operasional yang konsisten. Akun terverifikasi, PIC pemohon, pembuat pengajuan, dan penyelenggara event adalah empat hal berbeda yang sekarang bercampur.

**Rekomendasi:** tetapkan akun panitia aktif sebagai penyelenggara saat ia mengajukan event; delegasi oleh Admin Provinsi tetap terpisah. Tampilkan status akun dan status tautan event secara terpisah. Rekonsiliasi dua event lama setelah memastikan pemiliknya, jangan mengaitkan seluruh pembuat event secara otomatis.

**Bukti:** `events.submit.tsx:59,175–179,240–256,690`; `useEvents.ts:399–424`; `EventApprovalDossier.tsx:117–118`; `tournamentOperationsPermissions.ts:9–25`; fungsi aktif `validate_event_organizer`; migrasi offline `0037`.

### 2. Proposal berhasil diunggah, tetapi tidak tersimpan sebagai lampiran pengajuan

**Terbukti dari kontrak lengkap.** Form mengunggah berkas dan menyimpan `documentPath` hanya dalam variabel lokal. Nilai tersebut tidak masuk ke pembuatan event, melainkan dikirim sebagai parameter notifikasi. Penerima notifikasi tidak membaca parameter itu; ia mencari `event.document_path`. Kolom `document_path` juga **tidak ada** pada tabel event yang terhubung, walaupun tipe aplikasi dan dossier menganggapnya tersedia.

**Dampak:** admin tidak mendapat tombol proposal; email tidak mengambil lampiran yang baru diunggah; unggahan sementara bisa tertinggal tanpa hubungan ke pengajuan. Ini bukan masalah ukuran atau tampilan tombol.

**Rekomendasi:** sediakan penyimpanan referensi lampiran yang nyata, simpan bersama pengajuan, gunakan referensi yang sama pada dossier dan notifikasi, serta bersihkan unggahan sementara yang tidak dipakai.

**Bukti:** `events.submit.tsx:112–135,213–269`; `useEvents.ts:390–428`; `send-event-notification.ts:15–19,140,245–265`; `EventApprovalDossier.tsx:69–71,158–160`; pemeriksaan kolom tabel aktif.

### 3. Pembuatan pengajuan dapat berhasil sebagian tetapi dilaporkan gagal

**Terbukti pada urutan kode; kegagalan parsial tidak ditemukan pada delapan event saat ini.** Penyimpanan event, kontak pemohon, dan catatan pengajuan dilakukan sebagai permintaan terpisah. Jika kontak gagal, event sudah tersimpan dan tanggal sudah dipesan, tetapi proses melempar error. Jika catatan pengajuan gagal, error hanya dicatat dan pengguna tetap mendapat sukses.

**Dampak:** pengaju bisa mencoba ulang lalu menghadapi tanggal bentrok dengan pengajuannya sendiri; admin bisa menerima dossier tidak lengkap atau kehilangan riwayat awal.

**Rekomendasi:** simpan event, identitas penyelenggara, kontak, dan catatan awal dalam satu transaksi; sediakan penanda permintaan untuk percobaan ulang. Pengiriman pesan dilakukan sesudah transaksi, dengan status terpisah.

**Bukti:** `useEvents.ts:409–457`; pemesanan tanggal aktif pada `prevent_event_region_date_overlap`.

### 4. Surat diterbitkan sebelum keputusan persetujuan tersimpan

**Terbukti pada urutan kode dan fungsi aktif.** `useApproveEvent` memanggil penerbitan rekomendasi dengan `allowPending=true`, lalu mengubah status, lalu menulis catatan persetujuan. Ketiganya bukan satu transaksi. Fungsi penerbitan dokumen aktif tidak mensyaratkan event sudah disetujui. Persetujuan dan penolakan juga memperbarui berdasarkan ID saja, tanpa mensyaratkan status sumber masih `DIAJUKAN`.

**Dampak:** kegagalan perubahan status dapat meninggalkan surat untuk pengajuan yang belum disetujui; kegagalan catatan menghasilkan status disetujui tetapi pesan gagal; keputusan dari dua admin dapat bertabrakan. Ini risiko yang terlihat dari implementasi, **bukan kondisi surat-pending yang ditemukan pada data saat ini**.

**Rekomendasi:** satu proses keputusan dengan pemeriksaan status terkini, penguncian pengajuan, pencatatan keputusan dan penerbitan surat yang konsisten. Percobaan ulang tidak boleh membuat keputusan atau surat kedua.

**Bukti:** `useEvents.ts:254–355,639–659,719–747`; definisi aktif `issue_official_document`.

### 5. Tombol persetujuan AFK tidak mengikuti aturan cakupan yang digunakan halaman detail

**Terbukti pada kode.** Halaman detail menggunakan `canApproveEvent`, yang menolak persetujuan AFK untuk cakupan lintas wilayah/provinsi/nasional. Halaman Persetujuan Event hanya memfilter wilayah tuan rumah, lalu memberi tombol setujui/tolak dan pilihan massal tanpa pemeriksaan yang sama. Aturan aktif menolak perubahan ke `DISETUJUI` untuk event lintas wilayah oleh selain Admin Provinsi, sehingga penolakan baru terjadi belakangan.

**Dampak:** admin AFK ditawari tindakan yang tidak dapat diselesaikan. Digabung dengan temuan 4, penerbitan surat dipanggil sebelum perubahan status tersebut ditolak. Satu pengajuan saat audit berjenis `PROVINSI`, sehingga jalur ini relevan dengan data nyata, walaupun klik dengan akun AFK belum diuji.

**Rekomendasi:** gunakan satu aturan keputusan di detail, dossier, dan tindakan massal; pisahkan “dapat melihat pengajuan” dari “dapat mengesahkan”. Tampilkan penjelasan bahwa pengesahan cakupan provinsi/lintas wilayah menjadi kewenangan AFP.

**Bukti:** `approvals.tsx:66–88,139–172,472–482`; `EventApprovalDossier.tsx:178–182`; `eventPermissions.ts:20–32`; fungsi aktif `enforce_cross_region_event_approval`.

### 6. Surat rekomendasi dan event sudah berbeda pada data nyata

**Terbukti pada data.** Satu surat menyimpan tanggal mulai, tanggal selesai, dan lokasi yang berbeda dari event saat ini. Halaman edit dapat mengubah data event, sedangkan penerbitan ulang mengambil dokumen lama bila sudah ada. Pemulihan pada halaman detail hanya ditawarkan jika nomor/token hilang, bukan jika isi surat sudah berbeda.

**Dampak:** penyelenggara mengunduh surat dengan jadwal/lokasi berbeda dari agenda yang admin lihat; status “Rekomendasi Terbit” tidak menunjukkan perbedaan tersebut. Riwayat perubahan yang menyebabkan selisih ini belum ditelusuri, jadi penyebab data spesifik tidak diasumsikan.

**Rekomendasi:** deteksi perubahan data legal setelah pengesahan; minta tinjauan ulang dan terbitkan revisi dengan jejak dokumen lama, bukan mengubah surat terbit diam-diam. Saat ini tampilkan peringatan ketidakcocokan pada surat yang terdampak.

**Bukti:** pembandingan read-only event dengan snapshot surat; `events.$id.edit.tsx:169–179,220–222`; `useEvents.ts:307–340`; `events.$id.index.tsx:106–108`.

## Temuan prioritas 2 — konsistensi informasi dan pemulihan

### 7. Data belum dimuat atau gagal dibaca ditampilkan sebagai kondisi normal

**Terbukti pada kode.** Pembacaan kontak mengembalikan `null` ketika terjadi error. Dossier tidak mendapat status pemuatan/kegagalan kontak, kategori, riwayat, atau booking. Booking kosong saat memuat atau gagal dibaca langsung menghasilkan “Jadwal Aman”. Daftar approval dan dashboard juga tidak membedakan error pembacaan event dari hasil kosong.

**Dampak:** admin dapat menganggap PIC memang tidak mengisi kontak atau jadwal sudah diperiksa, padahal pemeriksaan belum selesai/gagal.

**Rekomendasi:** tampilkan “memeriksa”, “gagal memuat”, dan “data tidak tersedia” secara berbeda; sediakan coba lagi; tahan tindakan yang membutuhkan pemeriksaan wajib sampai datanya siap.

**Bukti:** `useEventApplicantContact.ts:20–24`; `approvals.tsx:69–88,240,360–370`; `EventApprovalDossier.tsx:56–58,97–105`; `organizer-dashboard.tsx:16,94–96`.

### 8. Halaman edit tidak cocok dengan izin detail dan tidak dapat memperbaiki dossier

**Terbukti pada kode.** Detail mengizinkan AFK mengedit pengajuan di wilayahnya melalui `canEditEvent`; halaman edit hanya menerima Admin Provinsi atau pembuat pengajuan. Halaman edit tidak menyediakan PIC, kontak, organisasi, akun penyelenggara, cakupan, wilayah undangan, atau lampiran. Tidak ditemukan kontrol pengaitan ulang penyelenggara pada halaman approval/detail/edit, walaupun fungsi pembaruan mendukungnya.

**Dampak:** tombol edit dari detail bisa berakhir pada penolakan akses; informasi pengajuan yang salah tidak dapat diperbaiki lewat halaman edit yang tersedia; event lama tanpa penyelenggara tidak punya tindakan pemulihan yang jelas.

**Rekomendasi:** gunakan aturan edit yang sama dan sediakan perbaikan pengajuan sesuai status. Pengaitan/delegasi akun oleh AFP harus menjadi tindakan eksplisit dengan riwayat, terpisah dari pengeditan PIC.

**Bukti:** `eventPermissions.ts:55–66`; `events.$id.index.tsx:121,245`; `events.$id.edit.tsx:48–54,169–179,220–222`; pencarian seluruh pemanggil `useUpdateEvent` dan `organizer_user_id` di halaman/komponen.

### 9. Notifikasi pengajuan dan penolakan tidak menyampaikan hasil sebenarnya

**Terbukti pada kode.** Form menyatakan email berhasil ketika pemanggilan tidak menghasilkan error, tanpa membaca `emailSent`/`success`. Pengirim dapat mengembalikan HTTP 200 ketika layanan belum dikonfigurasi atau pengiriman gagal. Pengajuan selalu diarahkan ke satu email asosiasi, tanpa pemilihan penerima AFP/AFK berdasarkan cakupan. Persetujuan memberi notifikasi dalam aplikasi kepada pembuat dan penyelenggara, tetapi penolakan hanya kepada pembuat; tidak ada pemanggilan pengiriman email/WhatsApp penolakan pada alur tersebut.

**Dampak:** pengguna mendapat klaim email terkirim padahal tidak; penyelenggara yang didelegasikan dapat kehilangan pemberitahuan penolakan; peninjau AFK tidak mendapat pengiriman pengajuan yang setara dengan kewenangannya.

**Rekomendasi:** bedakan hasil pengajuan dari hasil pengiriman; tampilkan terkirim/gagal/dilewati; gunakan penerima sesuai cakupan dan penerima keputusan yang konsisten. Percobaan ulang pesan jangan mengulang keputusan.

**Bukti:** `events.submit.tsx:259–280,360–362`; `send-event-notification.ts:241–243,369–388,459–478`; `useEvents.ts:693–705,749–770`.

### 10. Tindakan massal tidak melaporkan keberhasilan parsial secara akurat

**Terbukti pada kode.** Pemrosesan menggunakan `Promise.all`; satu error menghasilkan pesan gagal keseluruhan walaupun event lain sudah diproses. Daftar diproses dari hasil filter yang sedang terlihat, tetapi angka sukses mengambil seluruh `selectedEventIds`. Pilihan tidak otomatis diselaraskan ketika filter/pencarian berubah.

**Dampak:** jumlah yang dilaporkan bisa berbeda dari event yang diproses; admin tidak tahu mana berhasil/gagal dan berisiko mengulang keputusan.

**Rekomendasi:** hasil per event, ringkasan berhasil/gagal/dilewati, pilihan yang konsisten dengan cakupan/filter, dan coba ulang hanya untuk item gagal yang masih diajukan.

**Bukti:** `approvals.tsx:106–123,139–183`.

### 11. Denda kategori dan denda yang benar-benar ditagih memakai sumber berbeda

**Terbukti pada kode dan data.** Pengelolaan kategori menyimpan denda per kategori. Dossier menampilkan denda tingkat event; fungsi pembentukan denda kartu aktif juga membaca denda tingkat event, bukan kategori pertandingan. Satu kategori saat audit berbeda dari denda event.

**Dampak:** penyelenggara melihat/menetapkan nominal yang berbeda dari informasi persetujuan dan nominal tagihan pertandingan.

**Rekomendasi:** sepakati satu sumber denda efektif, tampilkan sumber yang sama pada pengajuan, dossier dan tagihan; bila mendukung denda per kategori, gunakan kategori pertandingan dengan fallback event yang eksplisit.

**Bukti:** `EventCategoriesTab.tsx:79–84,155–161,203–209`; `EventApprovalDossier.tsx:134–138`; fungsi aktif `generate_card_fine_on_incident`; pembandingan read-only kategori/event.

### 12. Draf dan tanggal tidak dipertahankan secara konsisten

**Terbukti pada kode.** Efek penyimpanan draf dideklarasikan sebelum efek pemulihan; pada mount, form awal dapat menimpa draf lama sebelum dibaca. Cakupan turnamen dan wilayah undangan tidak ikut disimpan. Nama penyimpanan draf tidak dibedakan per akun. Pada edit tanggal, `start_date` berubah tetapi `date` tidak; notifikasi membaca `date`. Pada data sekarang tidak ditemukan perbedaan `date` dan `start_date`.

**Dampak:** draf yang dipulihkan bisa kehilangan isi/cakupan; tanggal pada email bisa berbeda setelah perubahan jadwal. PIC dan cakupan juga tidak dapat diperbaiki melalui form edit yang sekarang.

**Rekomendasi:** pulihkan draf sebelum autosave aktif, sertakan cakupan/undangan, pisahkan per akun, dan gunakan satu tanggal efektif pada penyimpanan maupun notifikasi.

**Bukti:** `events.submit.tsx:139–149,296–332`; `events.$id.edit.tsx:169–179`; `send-event-notification.ts:228–234`.

### 13. Daftar, angka notifikasi, dan kalender belum punya pembaruan yang seragam

**Terbukti pada kode.** Tiga daftar status approval diambil tanpa pagination; dashboard dan pusat kendali mengambil seluruh event yang dapat dibaca lalu memfilter akun di browser. Angka dihitung dari panjang hasil, bukan total terpaginasikan. Setelah create/approve/reject, cache `pending-events-count` tidak dibatalkan; setelah reject/delete, cache booking juga tidak dibatalkan.

**Dampak:** indikator pengajuan dan ketersediaan tanggal bisa tertinggal sampai pembacaan ulang; ketika jumlah event melampaui batas respons layanan, daftar/angka berisiko tidak lengkap. Pemotongan data tersebut belum terjadi pada delapan event saat audit.

**Rekomendasi:** daftar sesuai pengguna/wilayah dengan pagination dan total eksplisit; satu pola penyegaran untuk daftar event, hitungan pending, riwayat, detail, kontak dan kalender setelah perubahan terkait.

**Bukti:** `useEvents.ts:86–115,135–153,499–515,680–684,749–751,860–862`; `approvals.tsx:69–80,237–240`; `organizer-dashboard.tsx:16–21`; `tournament-control-center.tsx:18–25`; pemakaian hitungan pending pada navigasi desktop/mobile.

## Kualitas kode dan pengujian

Masalah di atas bukan alasan untuk menulis ulang aplikasi. Namun, `useEvents.ts` (952 baris) mencampur pembacaan, pengajuan, keputusan, dokumen, pesan, delegasi dan audit; form pengajuan (954 baris) dan detail (934 baris) juga besar. Aturan edit/keputusan yang disalin ke halaman berbeda sudah terbukti menyimpang. Cast `as never`/`unknown` menyamarkan kontrak data; ketidakhadiran kolom lampiran adalah contoh dampaknya.

**12 berkas pengujian / 54 tes terkait lulus** pada audit ini. Banyak tes kontrak memeriksa teks kode, bukan menjalankan proses pengajuan/keputusan. Contohnya tes berjudul penerbitan “after approval” justru hanya memastikan pemanggilan `allowPending=true` ada. Kelulusan tes tersebut tidak membuktikan urutan keputusan, rollback, konkurensi, atau pengiriman pesan benar.

Belum ada verifikasi alur nyata dengan akun penyelenggara, AFP, dan AFK pada audit ini: sesi akun untuk backend yang dikelola pengguna tidak dapat disediakan otomatis. Tidak ada kredensial diminta dan tidak ada keputusan produksi dijalankan untuk pengujian.

## Urutan perbaikan yang disarankan

1. **Satukan identitas dan aturan tindakan.** Auto-taut panitia melalui proses yang diizinkan, tambah pemulihan event lama, samakan keputusan/edit di seluruh halaman. **Verifikasi:** panitia pengaju, panitia delegasi, AFP, AFK lokal dan AFK untuk event provinsi; admin membaca identitas yang sama dengan dashboard penyelenggara.
2. **Perbaiki lampiran dan transaksi pengajuan.** Event, kontak, lampiran dan catatan awal tersimpan utuh atau tidak sama sekali. **Verifikasi:** unggah proposal, baca kembali di dossier/email, simulasi kegagalan kontak dan percobaan ulang tanpa duplikat/booking yatim.
3. **Satukan keputusan dan siklus surat.** Pemeriksaan status/cakupan, pencatatan dan dokumen konsisten, dengan revisi legal. **Verifikasi:** dua admin memproses bersamaan, pengesahan AFK atas event provinsi, kegagalan catatan/penerbitan, serta perubahan tanggal setelah pengesahan.
4. **Rapikan informasi dan pemulihan.** Status pemuatan/error, hasil pesan per kanal/penerima, hasil massal per event, draf, tanggal dan denda efektif. **Verifikasi:** jaringan gagal, layanan pesan dilewati/gagal, penolakan event delegasi, filter pilihan massal, reload draf, dan tagihan kartu dari kategori yang berbeda.
5. **Pisahkan tanggung jawab dan tutup regresi.** Hapus sisa alur unggahan yang tidak terpakai setelah pengganti siap; konsolidasikan aturan; pisahkan dokumen/pesan dari pengelolaan event tanpa mengubah perilaku yang disepakati; tambah pagination dan penyegaran data seragam. **Verifikasi:** tes transaksi/keputusan yang benar-benar menjalankan perilaku, regresi terkait, lalu alur lengkap tiga role di ponsel dan desktop.

Setiap langkah harus meninggalkan aplikasi tetap berfungsi; perubahan data/skema perlu persetujuan, uji staging, dan verifikasi sebelum produksi. Belum ada perbaikan yang dieksekusi.

## Keamanan — hanya ringkasan pemindaian yang tersedia

Hasil pemindaian otomatis yang tersedia mencatat empat temuan tingkat informasi: pemeriksaan password bocor belum aktif, serta akses baca terbuka pada referensi provinsi, kabupaten/kota dan kategori event. Tidak ada hasil pemindaian mendalam yang tersedia dalam respons audit ini; jalankan pemindaian dari tab **Security** sebelum menyimpulkan kondisi keamanan. Tidak ada temuan keamanan yang diperbaiki, diabaikan, atau dinilai ulang secara manual.