-- TRANSACTIONAL trigger integration test for database/migrations/0022_player_identity_and_academic_journey.sql.
-- Run only against an approved isolated staging/test database after the draft is applied.
-- Uses existing panitia and admin_provinsi principals; all inserted rows roll back.
-- Does not upload files or print player data.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
DECLARE
  uploader_id uuid;
  province_admin_id uuid;
  region_id uuid;
  player_id uuid;
  test_nik text;
  expected_message text := 'ERROR: Identitas pemain yang telah terverifikasi keabsahannya terkunci permanen untuk mencegah manipulasi usia.';
BEGIN
  SELECT profile_row.id INTO uploader_id
  FROM public.profiles AS profile_row
  JOIN public.user_roles AS role_row ON role_row.user_id = profile_row.id
  WHERE role_row.role = 'panitia'::public.app_role
  ORDER BY profile_row.created_at NULLS LAST
  LIMIT 1;

  SELECT profile_row.id INTO province_admin_id
  FROM public.profiles AS profile_row
  JOIN public.user_roles AS role_row ON role_row.user_id = profile_row.id
  WHERE role_row.role = 'admin_provinsi'::public.app_role
  ORDER BY profile_row.created_at NULLS LAST
  LIMIT 1;

  SELECT id INTO region_id FROM public.kabupaten_kota ORDER BY name LIMIT 1;
  IF uploader_id IS NULL OR province_admin_id IS NULL OR region_id IS NULL THEN
    RAISE EXCEPTION 'Test precondition failed: staging needs one panitia, one provincial admin, and one region';
  END IF;

  test_nik := pg_catalog.lpad(pg_catalog.floor(pg_catalog.random() * 10000000000000000)::bigint::text, 16, '0');
  PERFORM pg_catalog.set_config('request.jwt.claim.sub', uploader_id::text, true);

  INSERT INTO public.players (
    nik, full_name, gender, birth_place, date_of_birth, kabupaten_kota_id, created_by
  ) VALUES (
    test_nik, 'Pemain Uji 0022', 'M', 'Makassar', CURRENT_DATE - INTERVAL '12 years', region_id, uploader_id
  ) RETURNING id INTO player_id;

  INSERT INTO public.player_verification_documents (
    player_id, document_type, file_url, uploaded_by
  ) VALUES
    (player_id, 'akta_kelahiran', player_id::text || '/documents/test-akta.pdf', uploader_id),
    (player_id, 'kartu_keluarga', player_id::text || '/documents/test-kk.pdf', uploader_id);

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', province_admin_id::text, true);
  UPDATE public.player_verification_documents
  SET is_valid = true, notes = 'Validated by isolated trigger test'
  WHERE player_verification_documents.player_id = player_id;

  UPDATE public.players
  SET verification_status = 'verified', is_verified = true
  WHERE players.id = player_id;

  IF NOT EXISTS (
    SELECT 1 FROM public.players
    WHERE id = player_id AND is_verified AND identity_locked_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Test failed: provincial verification did not lock identity';
  END IF;

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', uploader_id::text, true);
  BEGIN
    UPDATE public.players SET date_of_birth = date_of_birth - 1 WHERE id = player_id;
    RAISE EXCEPTION 'Test failed: verified date of birth was editable';
  EXCEPTION
    WHEN insufficient_privilege THEN
      IF SQLERRM <> expected_message THEN
        RAISE EXCEPTION 'Test failed: unexpected identity lock message';
      END IF;
  END;

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', province_admin_id::text, true);
  UPDATE public.players SET date_of_birth = date_of_birth - 1 WHERE id = player_id;
  IF NOT EXISTS (
    SELECT 1 FROM public.players
    WHERE id = player_id AND date_of_birth = CURRENT_DATE - INTERVAL '12 years' - INTERVAL '1 day'
  ) THEN
    RAISE EXCEPTION 'Test failed: provincial administrator could not correct the locked identity';
  END IF;
END;
$$;

ROLLBACK;