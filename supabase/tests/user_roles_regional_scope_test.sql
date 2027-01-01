BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT extensions.plan(9);

DO $fixture$
DECLARE
  v_province_id uuid := gen_random_uuid();
  v_region_a uuid := gen_random_uuid();
  v_region_b uuid := gen_random_uuid();
  v_province_admin_id uuid := gen_random_uuid();
  v_super_admin_id uuid := gen_random_uuid();
  v_admin_a_id uuid := gen_random_uuid();
  v_admin_b_id uuid := gen_random_uuid();
  v_target_a_id uuid := gen_random_uuid();
  v_target_b_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.provinsi (id, name, code)
  VALUES (v_province_id, 'Role Scope Test Province', left(v_province_id::text, 8));
  INSERT INTO public.kabupaten_kota (id, name, provinsi_id)
  VALUES
    (v_region_a, 'Role Scope Test Region A', v_province_id),
    (v_region_b, 'Role Scope Test Region B', v_province_id);

  INSERT INTO auth.users (id, email, raw_user_meta_data)
  VALUES
    (v_province_admin_id, 'role-scope-prov-' || left(v_province_admin_id::text, 8) || '@example.test', jsonb_build_object('full_name', 'Role Scope Province Admin', 'whatsapp_number', '6281200000111')),
    (v_super_admin_id, 'role-scope-super-' || left(v_super_admin_id::text, 8) || '@example.test', jsonb_build_object('full_name', 'Role Scope Super Admin', 'whatsapp_number', '6281200000112')),
    (v_admin_a_id, 'role-scope-a-' || left(v_admin_a_id::text, 8) || '@example.test', jsonb_build_object('full_name', 'Role Scope Admin A', 'whatsapp_number', '6281200000113')),
    (v_admin_b_id, 'role-scope-b-' || left(v_admin_b_id::text, 8) || '@example.test', jsonb_build_object('full_name', 'Role Scope Admin B', 'whatsapp_number', '6281200000114')),
    (v_target_a_id, 'role-scope-target-a-' || left(v_target_a_id::text, 8) || '@example.test', jsonb_build_object('full_name', 'Role Scope Target A', 'whatsapp_number', '6281200000115')),
    (v_target_b_id, 'role-scope-target-b-' || left(v_target_b_id::text, 8) || '@example.test', jsonb_build_object('full_name', 'Role Scope Target B', 'whatsapp_number', '6281200000116'));

  UPDATE public.profiles
  SET kabupaten_kota_id = CASE
        WHEN id IN (v_admin_a_id, v_target_a_id) THEN v_region_a
        WHEN id IN (v_admin_b_id, v_target_b_id) THEN v_region_b
        ELSE NULL
      END,
      registration_status = 'approved',
      is_profile_complete = true
  WHERE id IN (v_province_admin_id, v_super_admin_id, v_admin_a_id, v_admin_b_id, v_target_a_id, v_target_b_id);

  INSERT INTO public.user_roles (user_id, role)
  VALUES
    (v_province_admin_id, 'admin_provinsi'),
    (v_super_admin_id, 'super_admin'),
    (v_admin_a_id, 'admin_kab_kota'),
    (v_admin_b_id, 'admin_kab_kota'),
    (v_target_b_id, 'wasit');

  PERFORM set_config('role_scope.province_admin_id', v_province_admin_id::text, true);
  PERFORM set_config('role_scope.super_admin_id', v_super_admin_id::text, true);
  PERFORM set_config('role_scope.admin_a_id', v_admin_a_id::text, true);
  PERFORM set_config('role_scope.target_a_id', v_target_a_id::text, true);
  PERFORM set_config('role_scope.target_b_id', v_target_b_id::text, true);
END;
$fixture$;

SELECT set_config('request.jwt.claim.sub', current_setting('role_scope.admin_a_id'), true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT count(*) FROM public.user_roles WHERE user_id = current_setting('role_scope.target_b_id')::uuid),
  0::bigint,
  'regional administrators cannot read role rows from another region'
);
INSERT INTO public.user_roles (user_id, role)
VALUES (current_setting('role_scope.target_a_id')::uuid, 'wasit');
SELECT extensions.is(
  (SELECT count(*) FROM public.user_roles WHERE user_id = current_setting('role_scope.target_a_id')::uuid AND role = 'wasit'),
  1::bigint,
  'regional administrators can assign an allowed role within their region'
);
SELECT extensions.throws_ok(
  $sql$INSERT INTO public.user_roles (user_id, role) VALUES (current_setting('role_scope.target_a_id')::uuid, 'admin_provinsi')$sql$,
  '42501', NULL::text,
  'regional administrators cannot assign provincial administrator roles'
);
SELECT extensions.throws_ok(
  $sql$INSERT INTO public.user_roles (user_id, role) VALUES (current_setting('role_scope.target_b_id')::uuid, 'panitia')$sql$,
  '42501', NULL::text,
  'regional administrators cannot assign roles to another region'
);
DELETE FROM public.user_roles
WHERE user_id = current_setting('role_scope.target_b_id')::uuid AND role = 'wasit';
SELECT extensions.is(
  (SELECT count(*) FROM public.user_roles WHERE user_id = current_setting('role_scope.target_b_id')::uuid AND role = 'wasit'),
  0::bigint,
  'regional administrators cannot see role rows from another region after a delete attempt'
);
RESET ROLE;

SELECT set_config('request.jwt.claim.sub', current_setting('role_scope.province_admin_id'), true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT count(*) FROM public.user_roles WHERE user_id = current_setting('role_scope.target_b_id')::uuid AND role = 'wasit'),
  1::bigint,
  'a cross-region delete attempt does not remove the target role'
);
INSERT INTO public.user_roles (user_id, role)
VALUES (current_setting('role_scope.target_b_id')::uuid, 'panitia');
SELECT extensions.is(
  (SELECT count(*) FROM public.user_roles WHERE user_id = current_setting('role_scope.target_b_id')::uuid AND role = 'panitia'),
  1::bigint,
  'provincial administrators retain cross-region role management'
);
RESET ROLE;

SELECT set_config('request.jwt.claim.sub', current_setting('role_scope.super_admin_id'), true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT count(*) FROM public.user_roles WHERE user_id = current_setting('role_scope.target_b_id')::uuid),
  2::bigint,
  'super administrators retain cross-region role visibility'
);
RESET ROLE;

SET LOCAL ROLE anon;
SELECT extensions.is(
  (SELECT count(*) FROM public.user_roles),
  0::bigint,
  'anonymous callers cannot read user role rows'
);
RESET ROLE;

SELECT * FROM extensions.finish();
ROLLBACK;
