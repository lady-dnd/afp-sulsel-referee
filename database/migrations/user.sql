DO $$
DECLARE
  v_makassar_id uuid;
  v_gowa_id uuid;
  
  -- UUID Akun
  uid_admin_prov uuid := 'a0000001-0000-0000-0000-000000000001';
  uid_admin_mks  uuid := 'a0000002-0000-0000-0000-000000000002';
  uid_admin_gwa  uuid := 'a0000003-0000-0000-0000-000000000003';
  uid_panitia    uuid := 'a0000004-0000-0000-0000-000000000004';
  uid_wasit1     uuid := 'a0000005-0000-0000-0000-000000000005';
  uid_wasit2     uuid := 'a0000006-0000-0000-0000-000000000006';
  uid_evaluator  uuid := 'a0000007-0000-0000-0000-000000000007';
  uid_pembina  uuid := 'a0000008-0000-0000-0000-000000000008';

  v_encrypted_pw text;
BEGIN
  -- 1. Ambil ID Kabupaten/Kota Makassar dan Gowa
  SELECT id INTO v_makassar_id FROM public.kabupaten_kota WHERE name ILIKE '%Makassar%' LIMIT 1;
  SELECT id INTO v_gowa_id FROM public.kabupaten_kota WHERE name ILIKE '%Gowa%' LIMIT 1;

  -- 2. Generate Hash Password untuk "Password123!"
  v_encrypted_pw := extensions.crypt('Password123!', extensions.gen_salt('bf'));

  -- =========================================================================
  -- 3. INSERT KE AUTH.USERS & AUTH.IDENTITIES (Memungkinkan Login Langsung)
  -- =========================================================================

  -- Helper tabel sementara untuk daftar user
  CREATE TEMP TABLE tmp_seed_users (
    id uuid,
    email text,
    full_name text,
    role public.app_role,
    kab_id uuid
  ) ON COMMIT DROP;

  INSERT INTO tmp_seed_users VALUES
    (uid_admin_prov, 'admin.provinsi@afpsulsel.id', 'Admin Eksekutif AFP Sulsel', 'admin_provinsi', v_makassar_id),
    (uid_admin_mks,  'admin.makassar@afpsulsel.id',  'Admin AFK Kota Makassar',    'admin_kab_kota', v_makassar_id),
    (uid_admin_gwa,  'admin.gowa@afpsulsel.id',      'Admin AFK Kab. Gowa',        'admin_kab_kota', v_gowa_id),
    (uid_panitia,    'panitia.makassar@afpsulsel.id','Panitia Makassar Futsal Cup','panitia',        v_makassar_id),
    (uid_wasit1,     'wasit1.sulsel@afpsulsel.id',   'Muh. Fadli Ramadhan, S.Pd',  'wasit',          v_makassar_id),
    (uid_wasit2,     'wasit2.sulsel@afpsulsel.id',   'Andi Syahrul Fajar',         'wasit',          v_gowa_id),
    (uid_wasit2,     'wasit2.sulsel@afpsulsel.id',   'Andi Syahrul Fajar',         'wasit',          v_gowa_id),
    (uid_evaluator,  'assessor.sulsel@afpsulsel.id', 'H. Syamsuddin, M.Pd',        'evaluator',      v_makassar_id),
    (uid_pembina,    'pembina.sulsel@afpsulsel.id',  'Bambang Haryanto, S.Pd',     'pembina',        v_makassar_id);

  -- Insert / Update auth.users
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  )
  SELECT 
    t.id,
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    t.email,
    v_encrypted_pw,
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', t.full_name, 'requested_role', t.role::text, 'kabupaten_kota_id', t.kab_id),
    now(),
    now()
  FROM tmp_seed_users t
  ON CONFLICT (id) DO UPDATE SET
    encrypted_password = EXCLUDED.encrypted_password,
    email_confirmed_at = now(),
    raw_user_meta_data = EXCLUDED.raw_user_meta_data;

  -- Insert / Update auth.identities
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
  FROM tmp_seed_users t
  ON CONFLICT (provider, provider_id) DO UPDATE SET
    identity_data = EXCLUDED.identity_data,
    updated_at = now();

  -- =========================================================================
  -- 4. INSERT / UPDATE PUBLIC.PROFILES
  -- =========================================================================
  INSERT INTO public.profiles (
    id, full_name, email, kabupaten_kota_id,
    requested_role, registration_status, is_profile_complete, is_active,
    created_at, updated_at
  )
  SELECT 
    t.id,
    t.full_name,
    t.email,
    t.kab_id,
    t.role::text,
    'approved',
    true,
    true,
    now(),
    now()
  FROM tmp_seed_users t
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    email = EXCLUDED.email,
    kabupaten_kota_id = EXCLUDED.kabupaten_kota_id,
    requested_role = EXCLUDED.requested_role,
    registration_status = 'approved',
    is_profile_complete = true,
    is_active = true,
    updated_at = now();

  -- =========================================================================
  -- 5. ASSIGN USER ROLES
  -- =========================================================================
  DELETE FROM public.user_roles WHERE user_id IN (
    uid_admin_prov, uid_admin_mks, uid_admin_gwa, uid_panitia, uid_wasit1, uid_wasit2, uid_evaluator, uid_pembina
  );

  INSERT INTO public.user_roles (user_id, role, email)
  SELECT t.id, t.role, t.email FROM tmp_seed_users t;

  -- =========================================================================
  -- 6. DATA KHUSUS WASIT (Lisensi Permanen, Tes Fisik Valid, Kontak WA)
  -- =========================================================================

  -- 6a. Lisensi Wasit 1 (Level 1 Nasional - Aktif Seumur Hidup)
  INSERT INTO public.referee_licenses (
    user_id, license_level, certificate_number, issued_date, expiry_date, is_active, verified_by
  ) VALUES (
    uid_wasit1, 'Level 1 Nasional', 'AFP-SULSEL-L1-001', '2023-01-15', NULL, true, uid_admin_prov
  ) ON CONFLICT (certificate_number) DO UPDATE SET
    is_active = true,
    expiry_date = NULL;

  -- 6b. Lisensi Wasit 2 (Level 2 Provinsi - Aktif Seumur Hidup)
  INSERT INTO public.referee_licenses (
    user_id, license_level, certificate_number, issued_date, expiry_date, is_active, verified_by
  ) VALUES (
    uid_wasit2, 'Level 2 Provinsi', 'AFP-SULSEL-L2-002', '2023-06-20', NULL, true, uid_admin_prov
  ) ON CONFLICT (certificate_number) DO UPDATE SET
    is_active = true,
    expiry_date = NULL;

  -- 6c. Tes Fisik Wasit (Yo-Yo Intermittent Recovery Test - Valid 365 Hari)
  DELETE FROM public.referee_fitness_tests WHERE user_id IN (uid_wasit1, uid_wasit2);

  INSERT INTO public.referee_fitness_tests (
    user_id, test_date, test_type, level_achieved, distance_meters, status, assessor_id, notes
  ) VALUES 
    (uid_wasit1, CURRENT_DATE - INTERVAL '30 days', 'Yo-Yo Intermittent Recovery', 18.4, 1840, 'passed', uid_evaluator, 'Kebugaran fisik prima tingkat Nasional'),
    (uid_wasit2, CURRENT_DATE - INTERVAL '45 days', 'Yo-Yo Intermittent Recovery', 17.2, 1560, 'passed', uid_evaluator, 'Memenuhi standar kebugaran wasit provinsi');

  -- 6d. Kontak WhatsApp Wasit (Valid format 62xxx)
  INSERT INTO public.referee_contacts (referee_id, whatsapp_number)
  VALUES 
    (uid_wasit1, '6281234567891'),
    (uid_wasit2, '6281234567892')
  ON CONFLICT (referee_id) DO UPDATE SET
    whatsapp_number = EXCLUDED.whatsapp_number,
    updated_at = now();

END $$;
