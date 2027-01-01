BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT extensions.plan(18);

DO $$
DECLARE
  v_owner_id uuid := gen_random_uuid();
  v_province_admin_id uuid := gen_random_uuid();
  v_super_admin_id uuid := gen_random_uuid();
  v_district_admin_id uuid := gen_random_uuid();
  v_first_event_id uuid := gen_random_uuid();
  v_second_event_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  VALUES
    (v_owner_id, 'banner-draft-owner-' || left(v_owner_id::text, 8) || '@example.test', '{"full_name":"Banner Draft Owner","whatsapp_number":"6281200000101"}'::jsonb),
    (v_province_admin_id, 'banner-draft-admin-' || left(v_province_admin_id::text, 8) || '@example.test', '{"full_name":"Banner Draft Admin","whatsapp_number":"6281200000102"}'::jsonb),
    (v_super_admin_id, 'banner-draft-super-' || left(v_super_admin_id::text, 8) || '@example.test', '{"full_name":"Banner Draft Super Admin","whatsapp_number":"6281200000103"}'::jsonb),
    (v_district_admin_id, 'banner-draft-district-' || left(v_district_admin_id::text, 8) || '@example.test', '{"full_name":"Banner Draft District Admin","whatsapp_number":"6281200000104"}'::jsonb);

  INSERT INTO public.user_roles (user_id, email, role)
  VALUES
    (v_owner_id, 'banner-draft-owner-' || left(v_owner_id::text, 8) || '@example.test', 'panitia'),
    (v_province_admin_id, 'banner-draft-admin-' || left(v_province_admin_id::text, 8) || '@example.test', 'admin_provinsi'),
    (v_super_admin_id, 'banner-draft-super-' || left(v_super_admin_id::text, 8) || '@example.test', 'super_admin'),
    (v_district_admin_id, 'banner-draft-district-' || left(v_district_admin_id::text, 8) || '@example.test', 'admin_kab_kota');

  INSERT INTO public.events (id, name, date, created_by)
  VALUES
    (v_first_event_id, 'Banner test event one', current_date, v_owner_id),
    (v_second_event_id, 'Banner test event two', current_date, v_owner_id);

  PERFORM set_config('banner_draft_fixture.owner_id', v_owner_id::text, true);
  PERFORM set_config('banner_draft_fixture.province_admin_id', v_province_admin_id::text, true);
  PERFORM set_config('banner_draft_fixture.super_admin_id', v_super_admin_id::text, true);
  PERFORM set_config('banner_draft_fixture.district_admin_id', v_district_admin_id::text, true);
  PERFORM set_config('banner_draft_fixture.first_event_id', v_first_event_id::text, true);
  PERFORM set_config('banner_draft_fixture.second_event_id', v_second_event_id::text, true);
END;
$$;

SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claim.sub', '', true);
SET LOCAL ROLE anon;
SELECT extensions.throws_ok(
  $$SELECT public.activate_banner_draft('00000000-0000-4000-8000-000000000701')$$,
  '42501', 'permission denied for function activate_banner_draft',
  'anonymous callers cannot execute the activation RPC'
);

SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('banner_draft_fixture.owner_id'), true);
SELECT extensions.lives_ok(
  $$INSERT INTO public.app_banners (id, owner_id, title, category, placements)
    VALUES ('00000000-0000-4000-8000-000000000701', auth.uid(), 'Immediate draft', 'official', ARRAY['home'])$$,
  'the owner creates an immediate draft'
);
SELECT extensions.lives_ok(
  $$INSERT INTO public.app_banners (id, owner_id, title, category, placements, start_at, end_at)
    VALUES ('00000000-0000-4000-8000-000000000702', auth.uid(), 'Future draft', 'official', ARRAY['home'], now() + interval '1 day', now() + interval '2 days')$$,
  'the owner creates a scheduled draft'
);
SELECT extensions.lives_ok(
  $$INSERT INTO public.app_banners (id, owner_id, title, category, placements, end_at)
    VALUES ('00000000-0000-4000-8000-000000000703', auth.uid(), 'Expired draft', 'official', ARRAY['home'], now() - interval '1 day')$$,
  'the owner creates an expired draft'
);
SELECT extensions.lives_ok(
  $$INSERT INTO public.app_banners (id, owner_id, title, category, placements)
    VALUES ('00000000-0000-4000-8000-000000000704', auth.uid(), 'Rejected draft', 'official', ARRAY['home'])$$,
  'the owner creates a draft for rejection and reactivation'
);
SELECT public.submit_banner_for_review('00000000-0000-4000-8000-000000000704');
SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('banner_draft_fixture.province_admin_id'), true);
SELECT public.review_banner('00000000-0000-4000-8000-000000000704', 'rejected', 'Please revise');

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('banner_draft_fixture.district_admin_id'), true);
SELECT extensions.throws_ok(
  $$SELECT public.activate_banner_draft('00000000-0000-4000-8000-000000000701')$$,
  'P0001', 'FORBIDDEN_BANNER_ACTIVATE',
  'a district admin cannot directly activate a draft'
);
SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('banner_draft_fixture.owner_id'), true);
SELECT extensions.throws_ok(
  $$SELECT public.activate_banner_draft('00000000-0000-4000-8000-000000000701')$$,
  'P0001', 'FORBIDDEN_BANNER_ACTIVATE',
  'a panitia owner cannot directly activate a draft'
);

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('banner_draft_fixture.province_admin_id'), true);
SELECT extensions.is(
  public.activate_banner_draft('00000000-0000-4000-8000-000000000701'),
  true,
  'a provincial admin can activate an immediate draft'
);
SELECT extensions.is(
  (SELECT approval_status FROM public.app_banners WHERE id = '00000000-0000-4000-8000-000000000701'),
  'approved'::text,
  'immediate activation approves the draft'
);
SELECT extensions.is(
  (SELECT status FROM public.app_banners WHERE id = '00000000-0000-4000-8000-000000000701'),
  'active'::text,
  'immediate activation makes the draft active'
);

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('banner_draft_fixture.super_admin_id'), true);
SELECT extensions.is(
  public.activate_banner_draft('00000000-0000-4000-8000-000000000702'),
  true,
  'a super admin can activate a future draft'
);
SELECT extensions.is(
  (SELECT status FROM public.app_banners WHERE id = '00000000-0000-4000-8000-000000000702'),
  'scheduled'::text,
  'future activation remains scheduled'
);
SELECT extensions.is(
  public.activate_banner_draft('00000000-0000-4000-8000-000000000704'),
  true,
  'a rejected draft can be directly activated'
);

RESET ROLE;
UPDATE public.app_banners
SET approval_status = 'archived', status = 'archived'
WHERE id = '00000000-0000-4000-8000-000000000701';
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('banner_draft_fixture.province_admin_id'), true);
SELECT extensions.throws_ok(
  $$SELECT public.activate_banner_draft('00000000-0000-4000-8000-000000000703')$$,
  'P0001', 'BANNER_EXPIRED',
  'expired drafts are rejected'
);
SELECT extensions.throws_ok(
  $$SELECT public.activate_banner_draft('00000000-0000-4000-8000-000000000701')$$,
  'P0001', 'BANNER_NOT_ACTIVATABLE',
  'archived banners are not activatable'
);

SELECT extensions.throws_ok(
  $$SELECT public.activate_banner_draft('00000000-0000-4000-8000-000000000702')$$,
  'P0001', 'BANNER_NOT_ACTIVATABLE',
  'already-approved banners are not activatable'
);

RESET ROLE;
UPDATE public.app_banners
SET approval_status = 'approved',
    status = 'active',
    reviewed_by = current_setting('banner_draft_fixture.province_admin_id')::uuid,
    reviewed_at = now()
WHERE id = '00000000-0000-4000-8000-000000000701';
UPDATE public.app_banners
SET event_id = current_setting('banner_draft_fixture.first_event_id')::uuid
WHERE id = '00000000-0000-4000-8000-000000000701';
SELECT extensions.is(
  (SELECT approval_status FROM public.app_banners WHERE id = '00000000-0000-4000-8000-000000000701'),
  'pending'::text,
  'changing an approved banner event sends it back to review'
);
SELECT extensions.is(
  (SELECT reviewed_by FROM public.app_banners WHERE id = '00000000-0000-4000-8000-000000000701'),
  NULL::uuid,
  'changing the approved banner event clears reviewer metadata'
);

SELECT * FROM extensions.finish();
ROLLBACK;