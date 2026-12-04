-- =========================================================================
-- MIGRATION: 0047_seed_all_roles_and_100_stress_test_accounts.sql (REVISED)
-- DESKRIPSI: Seed akun 7 Role Utama + 100 User Dummy Stress Test
-- PASSWORD SEMUA AKUN: Password123!
-- =========================================================================

BEGIN;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '120s';

DO $$
DECLARE
  v_encrypted_pw text;
  v_default_regency_id uuid;
  v_regencies uuid[];
  v_reg_count int;
  v_idx int;
  v_target_reg_id uuid;

  -- Kredensial 9 Akun Inti
  uid_admin_prov uuid := 'a0000001-0000-0000-0000-000000000001';
  uid_admin_mks  uuid := 'a0000002-0000-0000-0000-000000000002';
  uid_admin_gwa  uuid := 'a0000003-0000-0000-0000-000000000003';
  uid_panitia    uuid := 'a0000004-0000-0000-0000-000000000004';
  uid_wasit1     uuid := 'a0000005-0000-0000-0000-000000000005';
  uid_wasit2     uuid := 'a0000006-0000-0000-0000-000000000006';
  uid_evaluator  uuid := 'a0000007-0000-0000-0000-000000000007';
  uid_klub       uuid := 'a0000008-0000-0000-0000-000000000008';
  uid_sekolah    uuid := 'a0000009-0000-0000-0000-000000000009';

  -- Variabel Loop
  v_uid uuid;
  v_email text;
  v_name text;
  v_role public.app_role;
  v_cert_no text;
  v_phone text;
BEGIN
  -- 1. Ekstensi pgcrypto
  CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

  -- 2. Ambil referensi kabupaten/kota
  SELECT array_agg(id) INTO v_regencies FROM public.kabupaten_kota;
  v_reg_count := coalesce(array_length(v_regencies, 1), 0);
  
  IF v_reg_count = 0 THEN
    RAISE EXCEPTION 'Preflight gagal: Data public.kabupaten_kota masih kosong.';
  END IF;

  v_default_regency_id := v_regencies[1];

  -- Hash untuk "Password123!"
  v_encrypted_pw := extensions.crypt('Password123!', extensions.gen_salt('bf'));

  -- Tabel temporary untuk buffer seed
  CREATE TEMP TABLE tmp_all_seed_users (
    id uuid PRIMARY KEY,
    email text UNIQUE,
    full_name text,
    role public.app_role,
    kabupaten_kota_id uuid
  ) ON COMMIT DROP;

  -- =========================================================================
  -- A. DAFTAR 9 AKUN INTI (7 Role Utama)
  -- =========================================================================
  INSERT INTO tmp_all_seed_users (id, email, full_name, role, kabupaten_kota_id) VALUES
    (uid_admin_prov, 'admin.provinsi@afpsulsel.id', 'Admin Eksekutif AFP Sulsel', 'admin_provinsi', v_default_regency_id),
    (uid_admin_mks,  'admin.makassar@afpsulsel.id', 'Admin AFK Kota Makassar',    'admin_kab_kota', v_default_regency_id),
    (uid_admin_gwa,  'admin.gowa@afpsulsel.id',     'Admin AFK Kab. Gowa',        'admin_kab_kota', coalesce(v_regencies[2], v_default_regency_id)),
    (uid_panitia,    'panitia.makassar@afpsulsel.id','Panitia Turnamen Futsal',    'panitia',        v_default_regency_id),
    (uid_wasit1,     'wasit1.sulsel@afpsulsel.id',  'Muh. Fadli Ramadhan, S.Pd',  'wasit',          v_default_regency_id),
    (uid_wasit2,     'wasit2.sulsel@afpsulsel.id',  'Andi Syahrul Fajar',         'wasit',          coalesce(v_regencies[2], v_default_regency_id)),
    (uid_evaluator,  'assessor.sulsel@afpsulsel.id','H. Syamsuddin, M.Pd (Assessor)','evaluator',    v_default_regency_id),
    (uid_klub,       'manajer.klub@afpsulsel.id',   'Ahmad Risal (Manajer Klub)', 'manajer_klub',   v_default_regency_id),
    (uid_sekolah,    'official.sekolah@afpsulsel.id','Drs. H. Mappanyukki (Official)','official_sekolah', v_default_regency_id)
  ON CONFLICT (id) DO NOTHING;

  -- =========================================================================
  -- B. GENERATE 100 AKUN DUMMY STRESS TEST
  -- =========================================================================
  FOR v_idx IN 1..100 LOOP
    v_target_reg_id := v_regencies[((v_idx - 1) % v_reg_count) + 1];

    IF v_idx <= 40 THEN
      -- 40 Wasit
      v_uid := ('b0000000-0000-0000-0000-' || lpad(v_idx::text, 12, '0'))::uuid;
      v_email := 'wasit.test.' || lpad(v_idx::text, 2, '0') || '@afpsulsel.id';
      v_name := 'Wasit Simulasi ' || lpad(v_idx::text, 2, '0');
      v_role := 'wasit'::public.app_role;

    ELSIF v_idx <= 60 THEN
      -- 20 Official Sekolah
      v_uid := ('b0000000-0000-0000-0000-' || lpad(v_idx::text, 12, '0'))::uuid;
      v_email := 'sekolah.test.' || lpad((v_idx - 40)::text, 2, '0') || '@afpsulsel.id';
      v_name := 'Pembina Sekolah ' || lpad((v_idx - 40)::text, 2, '0');
      v_role := 'official_sekolah'::public.app_role;

    ELSIF v_idx <= 75 THEN
      -- 15 Manajer Klub
      v_uid := ('b0000000-0000-0000-0000-' || lpad(v_idx::text, 12, '0'))::uuid;
      v_email := 'klub.test.' || lpad((v_idx - 60)::text, 2, '0') || '@afpsulsel.id';
      v_name := 'Manajer Klub ' || lpad((v_idx - 60)::text, 2, '0');
      v_role := 'manajer_klub'::public.app_role;

    ELSIF v_idx <= 85 THEN
      -- 10 Panitia Penyelenggara
      v_uid := ('b0000000-0000-0000-0000-' || lpad(v_idx::text, 12, '0'))::uuid;
      v_email := 'panitia.test.' || lpad((v_idx - 75)::text, 2, '0') || '@afpsulsel.id';
      v_name := 'Panitia Penyelenggara ' || lpad((v_idx - 75)::text, 2, '0');
      v_role := 'panitia'::public.app_role;

    ELSIF v_idx <= 95 THEN
      -- 10 Admin AFK Daerah
      v_uid := ('b0000000-0000-0000-0000-' || lpad(v_idx::text, 12, '0'))::uuid;
      v_email := 'afk.test.' || lpad((v_idx - 85)::text, 2, '0') || '@afpsulsel.id';
      v_name := 'Admin AFK Wilayah ' || lpad((v_idx - 85)::text, 2, '0');
      v_role := 'admin_kab_kota'::public.app_role;

    ELSE
      -- 5 Evaluator
      v_uid := ('b0000000-0000-0000-0000-' || lpad(v_idx::text, 12, '0'))::uuid;
      v_email := 'evaluator.test.' || lpad((v_idx - 95)::text, 2, '0') || '@afpsulsel.id';
      v_name := 'Assessor Futsal ' || lpad((v_idx - 95)::text, 2, '0');
      v_role := 'evaluator'::public.app_role;
    END IF;

    INSERT INTO tmp_all_seed_users (id, email, full_name, role, kabupaten_kota_id)
    VALUES (v_uid, v_email, v_name, v_role, v_target_reg_id)
    ON CONFLICT (id) DO UPDATE SET
      email = EXCLUDED.email,
      full_name = EXCLUDED.full_name,
      role = EXCLUDED.role,
      kabupaten_kota_id = EXCLUDED.kabupaten_kota_id;
  END LOOP;

  -- =========================================================================
  -- C. SINKRONISASI AUTH.USERS (GoTrue Safe)
  -- =========================================================================
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, confirmation_token, recovery_token,
    email_change_token_current, email_change_token_new,
    raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, is_sso_user, is_anonymous
  )
  SELECT
    t.id,
    '00000000-0000-0000-0000-000000000000'::uuid,
    'authenticated',
    'authenticated',
    t.email,
    v_encrypted_pw,
    now(),
    '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'full_name', t.full_name,
      'requested_role', t.role::text,
      'kabupaten_kota_id', t.kabupaten_kota_id
    ),
    now(),
    now(),
    false,
    false
  FROM tmp_all_seed_users t
  ON CONFLICT (id) DO UPDATE SET
    encrypted_password = EXCLUDED.encrypted_password,
    email_confirmed_at = coalesce(auth.users.email_confirmed_at, now()),
    raw_user_meta_data = EXCLUDED.raw_user_meta_data,
    updated_at = now();

  -- =========================================================================
  -- D. SINKRONISASI AUTH.IDENTITIES
  -- =========================================================================
  INSERT INTO auth.identities (
    id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
  )
  SELECT
    t.id,
    t.id,
    jsonb_build_object('sub', t.id::text, 'email', t.email),
    'email',
    t.id::text,
    now(),
    now(),
    now()
  FROM tmp_all_seed_users t
  ON CONFLICT (provider, provider_id) DO UPDATE SET
    identity_data = EXCLUDED.identity_data,
    updated_at = now();

  -- =========================================================================
  -- E. SINKRONISASI PUBLIC.PROFILES
  -- =========================================================================
  INSERT INTO public.profiles (
    id, email, full_name, kabupaten_kota_id, requested_role,
    registration_status, is_active, is_profile_complete, created_at, updated_at
  )
  SELECT
    t.id,
    t.email,
    t.full_name,
    t.kabupaten_kota_id,
    t.role::text,
    'approved',
    true,
    true,
    now(),
    now()
  FROM tmp_all_seed_users t
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    full_name = EXCLUDED.full_name,
    kabupaten_kota_id = EXCLUDED.kabupaten_kota_id,
    requested_role = EXCLUDED.requested_role,
    registration_status = 'approved',
    is_active = true,
    is_profile_complete = true,
    updated_at = now();

  -- =========================================================================
  -- F. ASSIGN ROLE KE PUBLIC.USER_ROLES
  -- =========================================================================
  DELETE FROM public.user_roles WHERE user_id IN (SELECT id FROM tmp_all_seed_users);

  INSERT INTO public.user_roles (user_id, role, email)
  SELECT t.id, t.role, t.email
  FROM tmp_all_seed_users t;

  -- =========================================================================
  -- G. KELENGKAPAN WASIT (Lisensi Seumur Hidup, Tes Fisik, WhatsApp)
  -- =========================================================================
  
  -- 1. Lisensi & Kelayakan untuk 40 Wasit Dummy
  FOR v_idx IN 1..40 LOOP
    v_uid := ('b0000000-0000-0000-0000-' || lpad(v_idx::text, 12, '0'))::uuid;
    v_cert_no := 'AFP-STRESS-L' || (((v_idx % 3) + 1)::text) || '-' || lpad(v_idx::text, 4, '0');
    v_phone := '62899' || lpad(v_idx::text, 8, '0'); -- Total 13 digit valid regex ^62[0-9]{9,13}$

    INSERT INTO public.referee_licenses (
      user_id, license_level, certificate_number, issued_date, expiry_date, is_active, verified_by
    ) VALUES (
      v_uid,
      CASE (v_idx % 3)
        WHEN 0 THEN 'Level 1 Nasional'
        WHEN 1 THEN 'Level 2 Provinsi'
        ELSE 'Level 3 Kab/Kota' -- Memenuhi check constraint: Level 3 Kab/Kota
      END,
      v_cert_no,
      CURRENT_DATE - INTERVAL '180 days',
      NULL, -- Aturan AFP Sulsel: Tanpa batas kedaluwarsa
      true,
      uid_admin_prov
    ) ON CONFLICT (certificate_number) DO UPDATE SET
      is_active = true,
      expiry_date = NULL;

    -- Logbook Tes Fisik Valid
    DELETE FROM public.referee_fitness_tests WHERE user_id = v_uid;
    INSERT INTO public.referee_fitness_tests (
      user_id, test_date, test_type, level_achieved, distance_meters, status, assessor_id, notes
    ) VALUES (
      v_uid,
      CURRENT_DATE - ((v_idx * 5) || ' days')::interval,
      'Yo-Yo Intermittent Recovery',
      17.5 + ((v_idx % 10) * 0.1),
      1600 + (v_idx * 20),
      'passed',
      uid_evaluator,
      'Lulus uji kebugaran fisik berkala'
    );

    -- Kontak WhatsApp
    INSERT INTO public.referee_contacts (referee_id, whatsapp_number)
    VALUES (v_uid, v_phone)
    ON CONFLICT (referee_id) DO UPDATE SET
      whatsapp_number = EXCLUDED.whatsapp_number,
      updated_at = now();
  END LOOP;

  -- 2. Lisensi & Kelayakan untuk 2 Wasit Inti
  INSERT INTO public.referee_licenses (user_id, license_level, certificate_number, issued_date, expiry_date, is_active, verified_by)
  VALUES 
    (uid_wasit1, 'Level 1 Nasional', 'AFP-SULSEL-L1-001', '2023-01-15', NULL, true, uid_admin_prov),
    (uid_wasit2, 'Level 2 Provinsi', 'AFP-SULSEL-L2-002', '2023-06-20', NULL, true, uid_admin_prov)
  ON CONFLICT (certificate_number) DO UPDATE SET is_active = true, expiry_date = NULL;

  DELETE FROM public.referee_fitness_tests WHERE user_id IN (uid_wasit1, uid_wasit2);
  INSERT INTO public.referee_fitness_tests (user_id, test_date, test_type, level_achieved, distance_meters, status, assessor_id, notes)
  VALUES 
    (uid_wasit1, CURRENT_DATE - INTERVAL '30 days', 'Yo-Yo Intermittent Recovery', 18.4, 1840, 'passed', uid_evaluator, 'Prima Nasional'),
    (uid_wasit2, CURRENT_DATE - INTERVAL '45 days', 'Yo-Yo Intermittent Recovery', 17.2, 1560, 'passed', uid_evaluator, 'Prima Provinsi');

  INSERT INTO public.referee_contacts (referee_id, whatsapp_number)
  VALUES 
    (uid_wasit1, '6281234567891'),
    (uid_wasit2, '6281234567892')
  ON CONFLICT (referee_id) DO UPDATE SET whatsapp_number = EXCLUDED.whatsapp_number, updated_at = now();

  RAISE NOTICE 'Seed sukses: 9 Akun Inti dan 100 Akun Dummy Stress Test telah berhasil dibuat.';
END $$;

COMMIT;



