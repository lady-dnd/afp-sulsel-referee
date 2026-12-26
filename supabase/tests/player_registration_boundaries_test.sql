-- pgTAP role matrix for migration 0061_player_registration_boundaries.sql.
-- Run only against an isolated test database after migrations 0022, 0029, 0030,
-- 0059, and 0061 are present. All auth, organization, and player fixtures roll back.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT extensions.plan(22);

DO $fixture$
DECLARE
  v_province_id uuid := pg_catalog.gen_random_uuid();
  v_region_a uuid := pg_catalog.gen_random_uuid();
  v_region_b uuid := pg_catalog.gen_random_uuid();
  v_school_id uuid := pg_catalog.gen_random_uuid();
  v_actor record;
  v_actor_id uuid;
  v_email text;
  v_test_nik text;
  v_test_nisn text;
  v_alternate_nik text;
BEGIN
  INSERT INTO public.provinsi (id, name, code)
  VALUES (v_province_id, 'PGTAP Registration Province', 'PR');
  INSERT INTO public.kabupaten_kota (id, name, provinsi_id)
  VALUES
    (v_region_a, 'PGTAP Registration Region A', v_province_id),
    (v_region_b, 'PGTAP Registration Region B', v_province_id);
  PERFORM pg_catalog.set_config('player_registration_fixture.region_a_id', v_region_a::text, true);
  PERFORM pg_catalog.set_config('player_registration_fixture.region_b_id', v_region_b::text, true);

  FOR v_actor IN
    SELECT actor_data.actor_key, actor_data.actor_role, actor_data.actor_region
    FROM (VALUES
      ('province_admin', 'admin_provinsi'::public.app_role, v_region_a),
      ('regional_admin_a', 'admin_kab_kota'::public.app_role, v_region_a),
      ('regional_admin_b', 'admin_kab_kota'::public.app_role, v_region_b),
      ('school_manager', 'official_sekolah'::public.app_role, v_region_a),
      ('panitia', 'panitia'::public.app_role, v_region_a)
    ) AS actor_data(actor_key, actor_role, actor_region)
  LOOP
    v_actor_id := pg_catalog.gen_random_uuid();
    v_email := pg_catalog.format('player-registration-%s-%s@example.test', v_actor.actor_key, pg_catalog.left(v_actor_id::text, 8));
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (
      v_actor_id,
      v_email,
      pg_catalog.jsonb_build_object(
        'full_name', pg_catalog.format('PGTAP %s', v_actor.actor_key),
        'kabupaten_kota_id', v_actor.actor_region::text,
        'requested_role', v_actor.actor_role::text
      )
    );
    INSERT INTO public.user_roles (user_id, email, role)
    VALUES (v_actor_id, v_email, v_actor.actor_role);
    PERFORM pg_catalog.set_config(
      pg_catalog.format('player_registration_fixture.%s_id', v_actor.actor_key),
      v_actor_id::text,
      true
    );
  END LOOP;

  PERFORM pg_catalog.set_config(
    'request.jwt.claim.sub',
    current_setting('player_registration_fixture.province_admin_id'),
    true
  );
  UPDATE public.profiles
  SET registration_status = 'approved',
      approved_at = pg_catalog.now(),
      approved_by = current_setting('player_registration_fixture.province_admin_id')::uuid,
      is_active = true
  WHERE id IN (
    current_setting('player_registration_fixture.province_admin_id')::uuid,
    current_setting('player_registration_fixture.regional_admin_a_id')::uuid,
    current_setting('player_registration_fixture.regional_admin_b_id')::uuid,
    current_setting('player_registration_fixture.school_manager_id')::uuid,
    current_setting('player_registration_fixture.panitia_id')::uuid
  );

  INSERT INTO public.schools (id, name, kabupaten_kota_id, owner_user_id, is_verified)
  VALUES (
    v_school_id,
    'PGTAP Registration School',
    v_region_a,
    current_setting('player_registration_fixture.school_manager_id')::uuid,
    false
  );
  INSERT INTO public.school_managers (school_id, user_id, is_active)
  VALUES (v_school_id, current_setting('player_registration_fixture.school_manager_id')::uuid, true);
  PERFORM pg_catalog.set_config('player_registration_fixture.school_id', v_school_id::text, true);

  LOOP
    v_test_nik := pg_catalog.lpad(
      (9000000000000000::bigint + pg_catalog.floor(pg_catalog.random() * 999999999999999)::bigint)::text,
      16,
      '0'
    );
    v_test_nisn := pg_catalog.lpad(
      pg_catalog.floor(pg_catalog.random() * 10000000000)::bigint::text,
      10,
      '0'
    );
    v_alternate_nik := pg_catalog.lpad(
      (9000000000000000::bigint + pg_catalog.floor(pg_catalog.random() * 999999999999999)::bigint)::text,
      16,
      '0'
    );
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.players WHERE nik IN (v_test_nik, v_alternate_nik))
      AND NOT EXISTS (SELECT 1 FROM public.players WHERE nisn = v_test_nisn);
  END LOOP;
  PERFORM pg_catalog.set_config('player_registration_fixture.player_nik', v_test_nik, true);
  PERFORM pg_catalog.set_config('player_registration_fixture.player_nisn', v_test_nisn, true);
  PERFORM pg_catalog.set_config('player_registration_fixture.alternate_nik', v_alternate_nik, true);
END;
$fixture$;

SELECT extensions.ok(
  NOT has_table_privilege('authenticated', 'public.players', 'INSERT'),
  'authenticated clients cannot directly insert player rows'
);
SELECT extensions.ok(
  has_function_privilege(
    'authenticated',
    'public.register_player_for_organization_rpc(text,uuid,text,text,text,text,text,text,date,text,integer,integer,text,text)',
    'EXECUTE'
  ),
  'authenticated callers can use the organization registration RPC'
);
SELECT extensions.ok(
  NOT has_function_privilege(
    'anon',
    'public.register_player_for_organization_rpc(text,uuid,text,text,text,text,text,text,date,text,integer,integer,text,text)',
    'EXECUTE'
  ),
  'anonymous callers cannot use the organization registration RPC'
);

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub',
  current_setting('player_registration_fixture.school_manager_id'),
  true
);
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config(
  'player_registration_fixture.player_id',
  public.register_player_for_organization_rpc(
    'school',
    current_setting('player_registration_fixture.school_id')::uuid,
    current_setting('player_registration_fixture.player_nik'),
    current_setting('player_registration_fixture.player_nisn'),
    'PGTAP Registration Player',
    NULL,
    'M',
    'Makassar',
    CURRENT_DATE - INTERVAL '12 years',
    NULL,
    NULL,
    NULL,
    NULL,
    NULL
  )::text,
  true
);
RESET ROLE;

SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM public.players AS player_row
    WHERE player_row.id = current_setting('player_registration_fixture.player_id')::uuid
      AND player_row.registered_school_id = current_setting('player_registration_fixture.school_id')::uuid
      AND player_row.kabupaten_kota_id = current_setting('player_registration_fixture.region_a_id', true)::uuid
  ),
  'registration stores the managed school and derives its region'
);

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub',
  current_setting('player_registration_fixture.school_manager_id'),
  true
);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $sql$SELECT public.register_player_for_organization_rpc(
    'school', current_setting('player_registration_fixture.school_id')::uuid,
    current_setting('player_registration_fixture.player_nik'),
    current_setting('player_registration_fixture.player_nisn'),
    'Duplicate by NIK', NULL, 'M', 'Makassar',
    CURRENT_DATE - INTERVAL '12 years', NULL, NULL, NULL, NULL, NULL
  )$sql$,
  'P0001',
  'PLAYER_ALREADY_REGISTERED: use the existing player registration',
  'the same NIK cannot register a second player'
);
SELECT extensions.throws_ok(
  $sql$SELECT public.register_player_for_organization_rpc(
    'school', current_setting('player_registration_fixture.school_id')::uuid,
    current_setting('player_registration_fixture.alternate_nik'),
    current_setting('player_registration_fixture.player_nisn'),
    'Duplicate by NISN', NULL, 'M', 'Makassar',
    CURRENT_DATE - INTERVAL '12 years', NULL, NULL, NULL, NULL, NULL
  )$sql$,
  'P0001',
  'PLAYER_ALREADY_REGISTERED: use the existing player registration',
  'the same NISN cannot register a second player'
);
SELECT extensions.throws_ok(
  $sql$SELECT public.register_player_for_organization_rpc(
    'school', gen_random_uuid(), '9000000000006103', '9000006103',
    'Wrong organization', NULL, 'M', 'Makassar', CURRENT_DATE - INTERVAL '12 years',
    NULL, NULL, NULL, NULL, NULL
  )$sql$,
  'P0001',
  NULL::text,
  'a manager cannot register a player through an organization they do not manage'
);
SELECT extensions.throws_ok(
  $sql$INSERT INTO public.players (
    nik, nisn, full_name, gender, birth_place, date_of_birth,
    kabupaten_kota_id, created_by, registered_school_id
  ) VALUES (
    '9000000000006106', '9000006106', 'Manager Direct Insert', 'M', 'Makassar',
    CURRENT_DATE - INTERVAL '12 years',
    current_setting('player_registration_fixture.region_a_id')::uuid,
    auth.uid(), current_setting('player_registration_fixture.school_id')::uuid
  )$sql$,
  '42501',
  NULL::text,
  'school managers cannot bypass the registration RPC with direct inserts'
);
SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM public.players AS player_row
    WHERE player_row.id = current_setting('player_registration_fixture.player_id')::uuid
  ),
  'the registering manager can see their submitted player'
);
INSERT INTO public.player_verification_documents (
  player_id, document_type, file_url, uploaded_by
)
VALUES
  (
    current_setting('player_registration_fixture.player_id')::uuid,
    'akta_kelahiran'::public.player_document_type,
    current_setting('player_registration_fixture.player_id') || '/documents/pgtap-birth.pdf',
    auth.uid()
  ),
  (
    current_setting('player_registration_fixture.player_id')::uuid,
    'kia'::public.player_document_type,
    current_setting('player_registration_fixture.player_id') || '/documents/pgtap-kia.pdf',
    auth.uid()
  );
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub',
  current_setting('player_registration_fixture.province_admin_id'),
  true
);
SET LOCAL ROLE authenticated;
SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM public.players AS player_row
    WHERE player_row.id = current_setting('player_registration_fixture.player_id')::uuid
  ),
  'AFP can read the player registration in the fixture'
);
SELECT extensions.ok(
  (public.get_player_admin_directory_rpc(
    'all', NULL, NULL, 'PGTAP Registration Player', 50, 0
  )->'items') @> pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
    'id', current_setting('player_registration_fixture.player_id')::uuid
  )),
  'AFP directory RPC includes a player from any region'
);
SELECT extensions.throws_ok(
  $sql$INSERT INTO public.players (
    nik, nisn, full_name, gender, birth_place, date_of_birth,
    kabupaten_kota_id, created_by, registered_school_id
  ) VALUES (
    '9000000000006104', '9000006104', 'Admin Direct Insert', 'M', 'Makassar',
    CURRENT_DATE - INTERVAL '12 years',
    current_setting('player_registration_fixture.region_a_id')::uuid,
    auth.uid(), current_setting('player_registration_fixture.school_id')::uuid
  )$sql$,
  '42501',
  NULL::text,
  'AFP cannot directly insert players'
);
UPDATE public.player_verification_documents
SET is_valid = true, notes = 'Synthetic KIA approval'
WHERE player_id = current_setting('player_registration_fixture.player_id')::uuid;
SELECT extensions.is(
  (WITH reviewed AS (
    UPDATE public.players
    SET verification_status = 'verified'::public.player_verification_status
    WHERE id = current_setting('player_registration_fixture.player_id')::uuid
    RETURNING id
  ) SELECT count(*)::integer FROM reviewed),
  1,
  'AFP can verify a registration with a valid KIA alternative'
);
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub',
  current_setting('player_registration_fixture.regional_admin_a_id'),
  true
);
SET LOCAL ROLE authenticated;
SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM public.players AS player_row
    WHERE player_row.id = current_setting('player_registration_fixture.player_id')::uuid
  ),
  'AFK can read players in its own region'
);
SELECT extensions.ok(
  (public.get_player_admin_directory_rpc(
    'all', NULL, NULL, 'PGTAP Registration Player', 50, 0
  )->'items') @> pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
    'id', current_setting('player_registration_fixture.player_id')::uuid
  )),
  'AFK directory RPC includes a player in its own region'
);
SELECT extensions.throws_ok(
  $sql$SELECT public.get_player_admin_directory_rpc(
    'all', current_setting('player_registration_fixture.region_b_id')::uuid,
    NULL, 'PGTAP Registration Player', 50, 0
  )$sql$,
  'P0001',
  'Admin Kab/Kota may only access its own region',
  'AFK cannot override the directory to another region'
);
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub',
  current_setting('player_registration_fixture.regional_admin_b_id'),
  true
);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.players AS player_row
   WHERE player_row.id = current_setting('player_registration_fixture.player_id')::uuid),
  0,
  'AFK cannot read a player registered in another region'
);
SELECT extensions.is(
  (public.get_player_admin_directory_rpc(
    'all', NULL, NULL, 'PGTAP Registration Player', 50, 0
  )->'total')::integer,
  0,
  'AFK directory RPC returns no player from another region'
);
SELECT extensions.throws_ok(
  $sql$INSERT INTO public.players (
    nik, nisn, full_name, gender, birth_place, date_of_birth,
    kabupaten_kota_id, created_by, registered_school_id
  ) VALUES (
    '9000000000006107', '9000006107', 'AFK Direct Insert', 'M', 'Makassar',
    CURRENT_DATE - INTERVAL '12 years',
    current_setting('player_registration_fixture.region_b_id')::uuid,
    auth.uid(), current_setting('player_registration_fixture.school_id')::uuid
  )$sql$,
  '42501',
  NULL::text,
  'AFK cannot directly insert players'
);
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub',
  current_setting('player_registration_fixture.panitia_id'),
  true
);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $sql$SELECT public.register_player_for_organization_rpc(
    'school', current_setting('player_registration_fixture.school_id')::uuid,
    '9000000000006105', '9000006105', 'Panitia Registration', NULL, 'M', 'Makassar',
    CURRENT_DATE - INTERVAL '12 years', NULL, NULL, NULL, NULL, NULL
  )$sql$,
  'P0001',
  NULL::text,
  'panitia cannot use the player registration RPC'
);
SELECT extensions.throws_ok(
  $sql$INSERT INTO public.players (
    nik, nisn, full_name, gender, birth_place, date_of_birth,
    kabupaten_kota_id, created_by, registered_school_id
  ) VALUES (
    '9000000000006108', '9000006108', 'Panitia Direct Insert', 'M', 'Makassar',
    CURRENT_DATE - INTERVAL '12 years',
    current_setting('player_registration_fixture.region_a_id')::uuid,
    auth.uid(), current_setting('player_registration_fixture.school_id')::uuid
  )$sql$,
  '42501',
  NULL::text,
  'panitia cannot directly insert players'
);
RESET ROLE;

SET LOCAL ROLE anon;
SELECT extensions.throws_ok(
  $sql$SELECT * FROM public.players$sql$,
  '42501',
  NULL::text,
  'anon cannot read the private player table'
);
RESET ROLE;

SELECT * FROM extensions.finish();
ROLLBACK;