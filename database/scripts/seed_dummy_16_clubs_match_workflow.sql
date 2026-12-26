-- DATA UJI (DUMMY) — 16 klub, 192 pemain terverifikasi, 1 turnamen uji dengan 16 tim siap undian/jadwal.
-- Semua baris melewati alur resmi (RPC pendaftaran pemain, afiliasi klub, pendaftaran tim, skrining, roster freeze).
-- Tidak membuat akun baru, tidak mengubah skema, tidak mengirim notifikasi, tidak membuat jadwal pertandingan.
-- Penanda: kode klub 'UJI16-NN', NIK pemain '9916…', event 'UJI ALUR 16 KLUB'.
-- Berhenti otomatis bila data penanda sudah ada (aman dijalankan ulang).

BEGIN;

DO $seed$
DECLARE
  c_admin constant uuid := 'a0000001-0000-0000-0000-000000000001';
  c_organizer constant uuid := 'a0000004-0000-0000-0000-000000000004';
  c_event constant uuid := 'e1600000-0000-4000-8000-000000000001';
  c_category constant uuid := 'e1600000-0000-4000-8000-000000000002';
  v_club_names text[] := ARRAY[
    'UJI16 Phinisi Futsal Makassar', 'UJI16 Bulukumba Bahari FC', 'UJI16 Butta Toa Bantaeng FS',
    'UJI16 Turatea Jeneponto FC', 'UJI16 Galesong Takalar FS', 'UJI16 Tanadoang Selayar FC',
    'UJI16 Massenrempulu Enrekang FS', 'UJI16 Lakipadada Toraja FC', 'UJI16 Toraja Utara United FS',
    'UJI16 Belopa Luwu FC', 'UJI16 Sawerigading Palopo FS', 'UJI16 Masamba Luwu Utara FC',
    'UJI16 Malili Luwu Timur FS', 'UJI16 Karebosi Makassar FC', 'UJI16 Sombaopu Gowa FS',
    'UJI16 Salewangang Maros FC'
  ];
  v_managers uuid[] := ARRAY[
    'a0000008-0000-0000-0000-000000000008', 'b0000000-0000-0000-0000-000000000061',
    'b0000000-0000-0000-0000-000000000062', 'b0000000-0000-0000-0000-000000000063',
    'b0000000-0000-0000-0000-000000000064', 'b0000000-0000-0000-0000-000000000065',
    'b0000000-0000-0000-0000-000000000066', 'b0000000-0000-0000-0000-000000000067',
    'b0000000-0000-0000-0000-000000000068', 'b0000000-0000-0000-0000-000000000069',
    'b0000000-0000-0000-0000-000000000070', 'b0000000-0000-0000-0000-000000000071',
    'b0000000-0000-0000-0000-000000000072', 'b0000000-0000-0000-0000-000000000073',
    'b0000000-0000-0000-0000-000000000074', 'b0000000-0000-0000-0000-000000000075'
  ]::uuid[];
  v_first text[] := ARRAY[
    'Andi', 'Muhammad', 'Ahmad', 'Rizal', 'Fajar', 'Syahrul', 'Irfan', 'Asrul', 'Hendra', 'Ilham',
    'Arman', 'Yusuf', 'Wahyu', 'Rahmat', 'Aldi', 'Reza', 'Haikal', 'Akbar', 'Dimas', 'Fikri',
    'Zulkifli', 'Saldi', 'Nurdin', 'Taufik', 'Bayu', 'Agung', 'Ridwan', 'Firman', 'Aswar', 'Kemal',
    'Sandi', 'Iqbal'
  ];
  v_last text[] := ARRAY[
    'Pratama', 'Saputra', 'Ramadhan', 'Syam', 'Hidayat', 'Mappasessu', 'Tenri', 'Pabottingi',
    'Makkawaru', 'Rusdi', 'Latief', 'Hamzah', 'Nurdin', 'Baso', 'Mallarangeng', 'Patarai',
    'Tandiarrang', 'Rante', 'Palallo', 'Arsyad', 'Kadir', 'Amiruddin', 'Sanusi'
  ];
  v_primary_colors text[] := ARRAY['Merah', 'Biru', 'Hijau', 'Kuning', 'Hitam', 'Oranye', 'Ungu', 'Putih'];
  v_rosters jsonb[] := ARRAY[]::jsonb[];
  v_club_id uuid;
  v_manager uuid;
  v_manager_name text;
  v_region uuid;
  v_region_name text;
  v_player uuid;
  v_team uuid;
  v_roster jsonb;
  v_result jsonb;
  v_idx integer;
  v_position text;
  v_full_name text;
  i integer;
  p integer;
  v_notifications bigint := (SELECT count(*) FROM public.notifications);
  v_assignments bigint := (SELECT count(*) FROM public.assignment_notifications);
BEGIN
  IF NOT public.is_admin_provinsi(c_admin) THEN
    RAISE EXCEPTION 'Seed berhenti: akun admin provinsi uji tidak ditemukan';
  END IF;
  IF NOT public.has_role(c_organizer, 'panitia'::public.app_role) THEN
    RAISE EXCEPTION 'Seed berhenti: akun panitia uji tidak ditemukan';
  END IF;
  IF EXISTS (SELECT 1 FROM public.clubs AS club_row WHERE club_row.code LIKE 'UJI16-%')
    OR EXISTS (SELECT 1 FROM public.players AS player_row WHERE player_row.nik LIKE '9916%')
    OR EXISTS (SELECT 1 FROM public.events AS event_row WHERE event_row.id = c_event) THEN
    RAISE EXCEPTION 'Seed berhenti: data uji 16 klub sudah ada';
  END IF;

  FOR i IN 1..16 LOOP
    v_manager := v_managers[i];
    v_club_id := pg_catalog.format('c1600000-0000-4000-8000-%s', pg_catalog.lpad(i::text, 12, '0'))::uuid;

    SELECT profile_row.kabupaten_kota_id, region_row.name
      INTO v_region, v_region_name
    FROM public.profiles AS profile_row
    JOIN public.kabupaten_kota AS region_row ON region_row.id = profile_row.kabupaten_kota_id
    WHERE profile_row.id = v_manager
      AND public.has_role(v_manager, 'manajer_klub'::public.app_role);
    IF v_region IS NULL THEN
      RAISE EXCEPTION 'Seed berhenti: akun manajer klub ke-% tidak siap', i;
    END IF;
    v_region_name := pg_catalog.regexp_replace(v_region_name, '^(Kabupaten|Kota) ', '');

    PERFORM pg_catalog.set_config('request.jwt.claim.sub', c_admin::text, true);
    INSERT INTO public.clubs (
      id, name, code, kabupaten_kota_id, owner_user_id, is_verified, verification_status,
      address, phone, verification_notes
    ) VALUES (
      v_club_id, v_club_names[i], 'UJI16-' || pg_catalog.lpad(i::text, 2, '0'), v_region, v_manager,
      true, 'verified', 'Alamat simulasi ' || v_region_name,
      '628111600' || pg_catalog.lpad(i::text, 4, '0'), 'Data uji alur pertandingan; bukan klub resmi.'
    );
    INSERT INTO public.club_managers (club_id, user_id, is_active) VALUES (v_club_id, v_manager, true);

    PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_manager::text, true);
    v_roster := '[]'::jsonb;
    FOR p IN 1..12 LOOP
      v_idx := (i - 1) * 12 + (p - 1);
      v_position := CASE
        WHEN p <= 2 THEN 'GK' WHEN p = 3 THEN 'ANKER' WHEN p <= 6 THEN 'FLANK'
        WHEN p <= 8 THEN 'PIVOT' ELSE 'ALL_ROUND'
      END;
      v_full_name := v_first[(v_idx % 32) + 1] || ' ' || v_last[((v_idx * 7) % 23) + 1];

      v_player := public.register_player_for_organization_rpc(
        'club', v_club_id,
        '9916' || pg_catalog.lpad(i::text, 2, '0') || pg_catalog.lpad(p::text, 2, '0') || '00000000',
        NULL, v_full_name, pg_catalog.split_part(v_full_name, ' ', 1), 'M', v_region_name,
        (DATE '1997-01-15' + ((v_idx * 53) % 3200)),
        NULL, 162 + (v_idx % 19), 55 + (v_idx % 21),
        CASE WHEN v_idx % 4 = 0 THEN 'left' ELSE 'right' END,
        CASE v_position WHEN 'GK' THEN 'goalkeeper' WHEN 'ANKER' THEN 'anchor' WHEN 'PIVOT' THEN 'pivot' ELSE 'flank' END
      );

      INSERT INTO public.player_verification_documents (
        player_id, document_type, document_number, file_url, uploaded_by
      ) VALUES
        (v_player, 'akta_kelahiran'::public.player_document_type,
          pg_catalog.format('UJI16-AKTA-%s-%s', i, p), v_player::text || '/documents/dummy-akta.txt', v_manager),
        (v_player, 'kartu_keluarga'::public.player_document_type,
          pg_catalog.format('UJI16-KK-%s-%s', i, p), v_player::text || '/documents/dummy-kk.txt', v_manager);

      PERFORM public.affiliate_player_to_club_rpc(v_player, v_club_id, CURRENT_DATE);

      v_roster := v_roster || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'player_id', v_player, 'jersey_number', p, 'position', v_position, 'is_captain', p = 3
      ));
    END LOOP;
    v_rosters := pg_catalog.array_append(v_rosters, v_roster);
  END LOOP;

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', c_admin::text, true);
  UPDATE public.player_verification_documents AS document_row
  SET is_valid = true, notes = 'Dokumen simulasi untuk data uji.'
  WHERE document_row.document_number LIKE 'UJI16-%';
  UPDATE public.players AS player_row
  SET verification_status = 'verified'::public.player_verification_status
  WHERE player_row.nik LIKE '9916%';

  INSERT INTO public.events (
    id, name, date, start_date, end_date, location, category, description, status,
    kabupaten_kota_id, created_by, organizer_user_id, tournament_scope,
    applicant_name, applicant_organization
  ) VALUES (
    c_event, 'UJI ALUR 16 KLUB - Turnamen Simulasi', DATE '2027-02-06', DATE '2027-02-06', DATE '2027-02-14',
    'GOR Simulasi Makassar', 'Futsal',
    'DATA UJI alur pertandingan; bukan kegiatan resmi; jangan kirim notifikasi eksternal.', 'DISETUJUI',
    (SELECT region_row.id FROM public.kabupaten_kota AS region_row WHERE region_row.name = 'Kota Makassar'),
    c_admin, c_organizer, 'PROVINSI'::public.tournament_scope, 'Panitia Uji', 'Organisasi Uji'
  );
  INSERT INTO public.event_categories (
    id, event_id, category_type, name, gender, min_players, max_players, max_officials, max_teams,
    registration_fee, is_active, description
  ) VALUES (
    c_category, c_event, 'KLUB_UMUM'::public.tournament_category_type, 'Klub Umum Putra (Uji)', 'PUTRA',
    10, 14, 4, 16, 0, true, 'Kategori simulasi 16 klub.'
  );

  FOR i IN 1..16 LOOP
    v_manager := v_managers[i];
    v_club_id := pg_catalog.format('c1600000-0000-4000-8000-%s', pg_catalog.lpad(i::text, 12, '0'))::uuid;
    SELECT profile_row.full_name INTO v_manager_name FROM public.profiles AS profile_row WHERE profile_row.id = v_manager;

    -- Didaftarkan admin provinsi (jalur resmi); manager_user_id tetap manajer klub. Pendaftaran langsung oleh
    -- manajer ditolak trigger guard_event_team_association_screening saat skrining otomatis.
    PERFORM pg_catalog.set_config('request.jwt.claim.sub', c_admin::text, true);
    v_result := public.submit_tournament_entry_rpc(
      c_event, c_category, NULL, v_club_id, NULL,
      v_club_names[i]::character varying, v_manager_name::character varying,
      ('628111600' || pg_catalog.lpad(i::text, 4, '0'))::character varying,
      v_primary_colors[((i - 1) % 8) + 1]::character varying,
      v_primary_colors[((i + 2) % 8) + 1]::character varying,
      v_rosters[i],
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'role', 'HEAD_COACH', 'full_name', pg_catalog.format('Pelatih Uji %s', pg_catalog.lpad(i::text, 2, '0')),
          'phone', '628111601' || pg_catalog.lpad(i::text, 4, '0'),
          'id_card_number', pg_catalog.format('UJI16-KTP-PELATIH-%s', i),
          'license_type', 'Level 1 Nasional',
          'license_number', pg_catalog.format('UJI16-LISENSI-%s', i)
        ),
        pg_catalog.jsonb_build_object(
          'role', 'TEAM_MANAGER', 'full_name', v_manager_name,
          'phone', '628111600' || pg_catalog.lpad(i::text, 4, '0')
        )
      ),
      NULL::text
    );
    IF coalesce((v_result->>'success')::boolean, false) IS NOT TRUE
      OR v_result->>'status' <> 'SCREENING_PASSED' THEN
      RAISE EXCEPTION 'Pendaftaran tim uji % gagal: %', i, v_result;
    END IF;
    v_team := (v_result->>'team_id')::uuid;

    PERFORM pg_catalog.set_config('request.jwt.claim.sub', c_admin::text, true);
    PERFORM public.verify_team_payment_rpc(v_team, 'WAIVED', 'Data uji: tanpa biaya pendaftaran.');
    PERFORM public.verify_team_screening_rpc(v_team, 'OFFICIALLY_APPROVED', 'Data uji: disahkan untuk simulasi.', '[]'::jsonb);
    PERFORM public.lock_team_roster_rpc(v_team, true);
  END LOOP;

  IF (SELECT count(*) FROM public.clubs WHERE code LIKE 'UJI16-%') <> 16
    OR (SELECT count(*) FROM public.players WHERE nik LIKE '9916%' AND is_verified) <> 192
    OR (SELECT count(*) FROM public.event_teams AS t JOIN public.clubs AS c ON c.id = t.club_id
        WHERE t.event_id = c_event AND t.status = 'OFFICIALLY_APPROVED' AND t.roster_locked
          AND t.manager_user_id = c.owner_user_id) <> 16
    OR (SELECT count(*) FROM public.event_team_rosters AS r JOIN public.event_teams AS t ON t.id = r.team_id
        WHERE t.event_id = c_event AND r.screening_status = 'ELIGIBLE') <> 192
    OR (SELECT count(*) FROM public.notifications) <> v_notifications
    OR (SELECT count(*) FROM public.assignment_notifications) <> v_assignments THEN
    RAISE EXCEPTION 'Seed dibatalkan: hasil akhir tidak sesuai rencana';
  END IF;

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', '', true);
END;
$seed$;

COMMIT;
