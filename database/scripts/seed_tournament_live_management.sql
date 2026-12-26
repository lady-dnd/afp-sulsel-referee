-- TEST DATA ONLY. Run only on an isolated local/staging database after review.
-- Does not create auth users, alter schema, create matches, or delete existing data.
-- Replace all three SET LOCAL values explicitly before running.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';
SET LOCAL search_path = '';
SET LOCAL app.allow_dummy_tournament_seed = 'NO';
SET LOCAL app.dummy_tournament_event_id = 'REPLACE_WITH_APPROVED_TEST_EVENT_UUID';
SET LOCAL app.dummy_tournament_category_id = 'REPLACE_WITH_ACTIVE_SCHOOL_CATEGORY_UUID';

DO $seed$
DECLARE
  v_confirmation text := current_setting('app.allow_dummy_tournament_seed', true);
  v_event_text text := current_setting('app.dummy_tournament_event_id', true);
  v_category_text text := current_setting('app.dummy_tournament_category_id', true);
  v_event_id uuid;
  v_category_id uuid;
  v_event public.events%ROWTYPE;
  v_category public.event_categories%ROWTYPE;
  v_actor_id uuid;
  v_admin_id uuid;
  v_region_id uuid;
  v_birth_date date;
  v_school_id uuid;
  v_player_id uuid;
  v_school_name text;
  v_category_type text;
  v_academic_tier public.player_academic_tier;
  v_roster_count integer;
  v_roster jsonb;
  v_submission jsonb;
  v_player_index integer;
  v_player_seq integer;
  v_school_index integer;
  v_position text;
  v_manager_name text;
BEGIN
  IF v_confirmation IS DISTINCT FROM 'I_CONFIRM_LOCAL_OR_STAGING_ONLY' THEN
    RAISE EXCEPTION 'Seed stopped: explicitly set app.allow_dummy_tournament_seed to I_CONFIRM_LOCAL_OR_STAGING_ONLY';
  END IF;
  IF v_event_text IS NULL OR v_event_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    OR v_category_text IS NULL OR v_category_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Seed stopped: replace the event and category UUID placeholders';
  END IF;

  v_event_id := v_event_text::uuid;
  v_category_id := v_category_text::uuid;

  SELECT event_row.* INTO v_event
  FROM public.events AS event_row
  WHERE event_row.id = v_event_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Seed stopped: the event does not exist';
  END IF;
  SELECT category_row.* INTO v_category
  FROM public.event_categories AS category_row
  WHERE category_row.id = v_category_id
    AND category_row.event_id = v_event_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Seed stopped: the category does not belong to this event';
  END IF;

  v_actor_id := v_event.organizer_user_id;
  v_region_id := v_event.kabupaten_kota_id;
  v_category_type := v_category.category_type::text;
  SELECT profile_row.full_name INTO v_manager_name
  FROM public.profiles AS profile_row
  WHERE profile_row.id = v_actor_id;
  IF v_manager_name IS NULL THEN
    RAISE EXCEPTION 'Seed stopped: the event organizer profile does not exist';
  END IF;

  IF v_event.status <> 'DISETUJUI'
    OR v_event.organizer_user_id IS NULL
    OR v_event.kabupaten_kota_id IS NULL THEN
    RAISE EXCEPTION 'Seed stopped: choose an approved event with a linked organizer and region';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles AS role_row
    WHERE role_row.user_id = v_actor_id AND role_row.role = 'panitia'::public.app_role
  ) THEN
    RAISE EXCEPTION 'Seed stopped: the event organizer must have the panitia role';
  END IF;
  IF v_category_type NOT IN ('SEKOLAH_SD', 'SEKOLAH_SMP', 'SEKOLAH_SMA', 'MAHASISWA') THEN
    RAISE EXCEPTION 'Seed stopped: select a school or university category';
  END IF;
  IF NOT v_category.is_active
    OR (v_category.registration_deadline IS NOT NULL AND v_category.registration_deadline < now())
    OR v_category.max_teams < 4
    OR v_category.max_officials < 2 THEN
    RAISE EXCEPTION 'Seed stopped: category must be active, open, and allow four teams plus two officials';
  END IF;
  IF (
    SELECT count(*) FROM public.event_teams AS team_row
    WHERE team_row.category_id = v_category_id
      AND team_row.status <> 'REJECTED'::public.event_team_status
  ) + 4 > v_category.max_teams THEN
    RAISE EXCEPTION 'Seed stopped: the category must have four remaining team slots';
  END IF;

  v_roster_count := greatest(10, v_category.min_players);
  IF v_roster_count > 14 OR v_roster_count > least(v_category.max_players, 14) THEN
    RAISE EXCEPTION 'Seed stopped: category must accept a roster between 10 and 14 players';
  END IF;

  SELECT user_row.user_id INTO v_admin_id
  FROM public.user_roles AS user_row
  WHERE user_row.role = 'admin_provinsi'::public.app_role
  ORDER BY user_row.user_id
  LIMIT 1;
  IF v_admin_id IS NULL THEN
    RAISE EXCEPTION 'Seed stopped: an existing provincial admin account is required to verify test players';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.schools AS school_row
    WHERE school_row.id IN (
      'd2000000-0000-0000-0000-000000000001'::uuid,
      'd2000000-0000-0000-0000-000000000002'::uuid,
      'd2000000-0000-0000-0000-000000000003'::uuid,
      'd2000000-0000-0000-0000-000000000004'::uuid
    ) OR school_row.name LIKE 'UJI LIVE - Sekolah Dummy %'
  ) OR EXISTS (
    SELECT 1 FROM public.players AS player_row
    WHERE player_row.id::text LIKE 'd1000000-0000-0000-0000-%'
       OR player_row.full_name LIKE 'Pemain Dummy Live %'
  ) OR EXISTS (
    SELECT 1 FROM public.event_teams AS team_row
    WHERE team_row.event_id = v_event_id
      AND team_row.team_name LIKE 'UJI LIVE - Tim Dummy %'
  ) THEN
    RAISE EXCEPTION 'Seed stopped: dummy records already exist; inspect before running again';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.kabupaten_kota AS region_row WHERE region_row.id = v_region_id
  ) THEN
    RAISE EXCEPTION 'Seed stopped: event region is missing';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.events AS event_row
    WHERE event_row.id = v_event_id
      AND event_row.tournament_scope::text = 'LINTAS_WILAYAH'
      AND event_row.allowed_regency_ids IS NOT NULL
      AND NOT (v_region_id = ANY(event_row.allowed_regency_ids))
  ) THEN
    RAISE EXCEPTION 'Seed stopped: event region is not in the invited regions';
  END IF;

  SELECT CASE v_category_type
    WHEN 'SEKOLAH_SD' THEN 'SD'::public.player_academic_tier
    WHEN 'SEKOLAH_SMP' THEN 'SMP'::public.player_academic_tier
    WHEN 'SEKOLAH_SMA' THEN 'SMA'::public.player_academic_tier
    ELSE 'MAHASISWA'::public.player_academic_tier
  END INTO v_academic_tier;

  v_birth_date := (current_date - interval '17 years')::date;
  IF v_category.min_birth_date IS NOT NULL AND v_birth_date < v_category.min_birth_date THEN
    v_birth_date := v_category.min_birth_date;
  END IF;
  IF v_category.max_birth_date IS NOT NULL AND v_birth_date > v_category.max_birth_date THEN
    v_birth_date := v_category.max_birth_date;
  END IF;
  IF v_birth_date > current_date
    OR (v_category.min_birth_date IS NOT NULL AND v_birth_date < v_category.min_birth_date)
    OR (v_category.max_birth_date IS NOT NULL AND v_birth_date > v_category.max_birth_date) THEN
    RAISE EXCEPTION 'Seed stopped: category birth-date limits do not allow the generated dummy players';
  END IF;

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_actor_id::text, true);
  SELECT profile_row.full_name INTO v_manager_name
  FROM public.profiles AS profile_row WHERE profile_row.id = v_actor_id;

  FOR v_school_index IN 1..4 LOOP
    v_school_id := pg_catalog.format(
      'd2000000-0000-0000-0000-%s', pg_catalog.lpad(v_school_index::text, 12, '0')
    )::uuid;
    v_school_name := pg_catalog.format('UJI LIVE - Sekolah Dummy %s', pg_catalog.lpad(v_school_index::text, 2, '0'));

    INSERT INTO public.schools (id, name, npsn, kabupaten_kota_id, owner_user_id, is_verified)
    VALUES (
      v_school_id, v_school_name,
      pg_catalog.format('DUMMY-LIVE-%s', pg_catalog.lpad(v_school_index::text, 4, '0')),
      v_region_id, v_actor_id, true
    );
    INSERT INTO public.school_managers (school_id, user_id, is_active)
    VALUES (v_school_id, v_actor_id, true);

    v_roster := '[]'::jsonb;
    FOR v_player_index IN 1..v_roster_count LOOP
      v_player_seq := ((v_school_index - 1) * 14) + v_player_index;
      v_player_id := pg_catalog.format(
        'd1000000-0000-0000-0000-%s', pg_catalog.lpad(v_player_seq::text, 12, '0')
      )::uuid;
      v_position := CASE
        WHEN v_player_index <= 2 THEN 'GK'
        WHEN v_player_index = 3 THEN 'ANKER'
        WHEN v_player_index <= 6 THEN 'FLANK'
        WHEN v_player_index <= 8 THEN 'PIVOT'
        ELSE 'ALL_ROUND'
      END;

      INSERT INTO public.players (
        id, nik, nisn, full_name, gender, birth_place, date_of_birth,
        kabupaten_kota_id, primary_position, created_by
      ) VALUES (
        v_player_id,
        '999999999999' || pg_catalog.lpad(v_player_seq::text, 4, '0'),
        '99999' || pg_catalog.lpad(v_player_seq::text, 5, '0'),
        pg_catalog.format('Pemain Dummy Live %s', pg_catalog.lpad(v_player_seq::text, 2, '0')),
        'M', 'Makassar', v_birth_date, v_region_id,
        CASE v_position
          WHEN 'GK' THEN 'goalkeeper'
          WHEN 'ANKER' THEN 'anchor'
          WHEN 'FLANK' THEN 'flank'
          WHEN 'PIVOT' THEN 'pivot'
          ELSE 'flank'
        END,
        v_actor_id
      );

      INSERT INTO public.player_verification_documents (
        player_id, document_type, document_number, file_url, uploaded_by
      ) VALUES
        (v_player_id, 'akta_kelahiran'::public.player_document_type,
          pg_catalog.format('DUMMY-LIVE-AKTA-%s', v_player_seq),
          v_player_id::text || '/documents/dummy-akta.txt', v_actor_id),
        (v_player_id, 'kartu_keluarga'::public.player_document_type,
          pg_catalog.format('DUMMY-LIVE-KK-%s', v_player_seq),
          v_player_id::text || '/documents/dummy-kk.txt', v_actor_id);

      v_roster := v_roster || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'player_id', v_player_id,
        'jersey_number', v_player_index,
        'position', v_position,
        'is_captain', v_player_index = 3
      ));
    END LOOP;
  END LOOP;

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_admin_id::text, true);
  UPDATE public.player_verification_documents AS document_row
  SET is_valid = true, notes = 'Dokumen metadata dummy untuk pengujian lokal/staging.'
  WHERE document_row.document_number LIKE 'DUMMY-LIVE-%';
  UPDATE public.players AS player_row
  SET verification_status = 'verified'::public.player_verification_status
  WHERE player_row.id::text LIKE 'd1000000-0000-0000-0000-%';

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_actor_id::text, true);
  FOR v_school_index IN 1..4 LOOP
    v_school_id := pg_catalog.format(
      'd2000000-0000-0000-0000-%s', pg_catalog.lpad(v_school_index::text, 12, '0')
    )::uuid;

    v_roster := '[]'::jsonb;
    FOR v_player_index IN 1..v_roster_count LOOP
      v_player_seq := ((v_school_index - 1) * 14) + v_player_index;
      v_player_id := pg_catalog.format(
        'd1000000-0000-0000-0000-%s', pg_catalog.lpad(v_player_seq::text, 12, '0')
      )::uuid;
      INSERT INTO public.player_academic_history (
        player_id, tier, institution_name, npsn_or_code, student_id_number,
        year_start, is_current, status, school_id
      ) VALUES (
        v_player_id, v_academic_tier,
        pg_catalog.format('UJI LIVE - Sekolah Dummy %s', pg_catalog.lpad(v_school_index::text, 2, '0')),
        pg_catalog.format('DUMMY-LIVE-%s', pg_catalog.lpad(v_school_index::text, 4, '0')),
        'DUMMY-' || v_player_id::text,
        pg_catalog.date_part('year', current_date)::integer - 2,
        true, 'aktif', v_school_id
      );
      v_position := CASE
        WHEN v_player_index <= 2 THEN 'GK'
        WHEN v_player_index = 3 THEN 'ANKER'
        WHEN v_player_index <= 6 THEN 'FLANK'
        WHEN v_player_index <= 8 THEN 'PIVOT'
        ELSE 'ALL_ROUND'
      END;
      v_roster := v_roster || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'player_id', v_player_id,
        'jersey_number', v_player_index,
        'position', v_position,
        'is_captain', v_player_index = 3
      ));
    END LOOP;

    v_submission := public.submit_tournament_entry_rpc(
      v_event_id, v_category_id, v_school_id, NULL, NULL,
      pg_catalog.format('UJI LIVE - Tim Dummy %s', pg_catalog.lpad(v_school_index::text, 2, '0')),
      coalesce(v_manager_name, 'Panitia Uji Live'),
      pg_catalog.format('62800000000%s', v_school_index),
      'Merah', 'Putih', v_roster,
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'role', 'HEAD_COACH', 'full_name', pg_catalog.format('Pelatih Dummy %s', v_school_index),
          'phone', pg_catalog.format('62800000010%s', v_school_index),
          'id_card_number', pg_catalog.format('DUMMY-KTP-COACH-%s', v_school_index),
          'license_type', 'Lisensi Simulasi',
          'license_number', pg_catalog.format('DUMMY-LICENSE-%s', v_school_index)
        ),
        pg_catalog.jsonb_build_object(
          'role', 'TEAM_MANAGER', 'full_name', pg_catalog.format('Manajer Dummy %s', v_school_index),
          'phone', pg_catalog.format('62800000020%s', v_school_index)
        )
      ),
      NULL
    );
    IF coalesce((v_submission->>'success')::boolean, false) IS NOT TRUE THEN
      RAISE EXCEPTION 'Team registration failed for dummy school %: %', v_school_index, v_submission;
    END IF;
  END LOOP;

  RAISE NOTICE 'Seeded four dummy schools and % dummy players for event % / category %.',
    4 * v_roster_count, v_event_id, v_category_id;
  RAISE NOTICE 'Document metadata is synthetic; no files were uploaded to Storage.';
END;
$seed$;

COMMIT;