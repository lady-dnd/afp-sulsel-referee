BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT extensions.plan(17);

DO $$
DECLARE
  v_panitia_id uuid := gen_random_uuid();
  v_province_admin_id uuid := gen_random_uuid();
  v_referee_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  VALUES
    (v_panitia_id, 'banner-panitia-' || left(v_panitia_id::text, 8) || '@example.test', '{"full_name":"Banner Panitia","whatsapp_number":"6281200000001"}'::jsonb),
    (v_province_admin_id, 'banner-admin-' || left(v_province_admin_id::text, 8) || '@example.test', '{"full_name":"Banner Admin","whatsapp_number":"6281200000002"}'::jsonb),
    (v_referee_id, 'banner-referee-' || left(v_referee_id::text, 8) || '@example.test', '{"full_name":"Banner Wasit","whatsapp_number":"6281200000003"}'::jsonb);

  INSERT INTO public.user_roles (user_id, email, role)
  VALUES
    (v_panitia_id, 'banner-panitia-' || left(v_panitia_id::text, 8) || '@example.test', 'panitia'),
    (v_province_admin_id, 'banner-admin-' || left(v_province_admin_id::text, 8) || '@example.test', 'admin_provinsi'),
    (v_referee_id, 'banner-referee-' || left(v_referee_id::text, 8) || '@example.test', 'wasit');

  PERFORM set_config('banner_fixture.panitia_id', v_panitia_id::text, true);
  PERFORM set_config('banner_fixture.province_admin_id', v_province_admin_id::text, true);
  PERFORM set_config('banner_fixture.referee_id', v_referee_id::text, true);
END;
$$;

SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('banner_fixture.panitia_id'), true);

SELECT extensions.throws_ok(
  $$INSERT INTO public.app_banners (id, owner_id, title, category, placements, status, approval_status)
    VALUES ('00000000-0000-4000-8000-000000000001', auth.uid(), 'Must remain draft', 'official', ARRAY['home'], 'active', 'approved')$$,
  'P0001', 'BANNER_INITIAL_STATE_REQUIRED',
  'an owner cannot insert an already-approved banner'
);

SELECT extensions.lives_ok(
  $$INSERT INTO public.app_banners (id, owner_id, title, category, placements, target_all, target_roles)
    VALUES ('00000000-0000-4000-8000-000000000002', auth.uid(), 'Role-targeted notice', 'official', ARRAY['home'], false, ARRAY['wasit'])$$,
  'an owner can create a draft banner'
);

UPDATE public.app_banners
SET approval_status = 'approved', status = 'active'
WHERE id = '00000000-0000-4000-8000-000000000002';

SELECT extensions.is(
  (SELECT approval_status FROM public.app_banners WHERE id = '00000000-0000-4000-8000-000000000002'),
  'draft'::text,
  'direct table updates cannot approve a draft'
);

SELECT extensions.lives_ok(
  $$SELECT public.submit_banner_for_review('00000000-0000-4000-8000-000000000002')$$,
  'the owner can submit a draft for review'
);

SELECT extensions.is(
  (SELECT approval_status FROM public.app_banners WHERE id = '00000000-0000-4000-8000-000000000002'),
  'pending'::text,
  'submission moves the banner into pending review'
);

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('banner_fixture.province_admin_id'), true);
SELECT extensions.lives_ok(
  $$SELECT public.review_banner('00000000-0000-4000-8000-000000000002', 'approved', NULL)$$,
  'a provincial admin can approve a pending banner'
);

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('banner_fixture.referee_id'), true);
SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('banner_fixture.panitia_id'), true);
SELECT pg_catalog.set_config('app.banner_review_write', 'on', true);
UPDATE public.app_banners
SET approval_status = 'approved', status = 'active'
WHERE id = '00000000-0000-4000-8000-000000000002';
SELECT pg_catalog.set_config('app.banner_review_write', 'off', true);
SELECT extensions.is(
  (SELECT approval_status FROM public.app_banners WHERE id = '00000000-0000-4000-8000-000000000002'),
  'approved'::text,
  'a caller cannot spoof the internal review-write marker'
);

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('banner_fixture.referee_id'), true);
SELECT pg_catalog.set_config('app.banner_metric_write', 'on', true);
RESET ROLE;
SELECT extensions.throws_ok(
  $$UPDATE public.app_banners SET title = 'Unauthorized content change' WHERE id = '00000000-0000-4000-8000-000000000002'$$,
  'P0001', 'FORBIDDEN_BANNER_UPDATE',
  'the metric write path cannot change banner content'
);
SELECT extensions.throws_ok(
  $$UPDATE public.app_banners SET impressions = impressions + 1 WHERE id = '00000000-0000-4000-8000-000000000002'$$,
  'P0001', 'BANNER_METRICS_ARE_SERVER_MANAGED',
  'a caller cannot spoof the internal metric-write marker'
);
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('app.banner_metric_write', 'off', true);

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('banner_fixture.panitia_id'), true);
SELECT extensions.is(
  (SELECT count(*) FROM public.get_active_banners('home', NULL, 'wasit')),
  0::bigint,
  'a caller cannot impersonate a role in the active-banner RPC'
);

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('banner_fixture.referee_id'), true);
SELECT extensions.is(
  (SELECT count(*) FROM public.get_active_banners('home', NULL, 'panitia')),
  1::bigint,
  'role targeting follows the caller role instead of the supplied role'
);

SET LOCAL ROLE anon;
SELECT pg_catalog.set_config('request.jwt.claim.sub', '', true);
SELECT extensions.is(
  (SELECT count(*) FROM public.get_active_banners('home', NULL, 'wasit')),
  0::bigint,
  'anonymous callers cannot view role-targeted banners'
);
SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege('anon', 'public.record_banner_metric(uuid,text)', 'EXECUTE'),
  'anonymous callers cannot invoke the legacy metric RPC'
);

SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('banner_fixture.referee_id'), true);
SELECT extensions.ok(
  pg_catalog.has_function_privilege('authenticated', 'public.record_banner_metric(uuid,text,text)', 'EXECUTE'),
  'authenticated callers can invoke the scoped metric RPC'
);
SELECT extensions.ok(
  public.record_banner_metric('00000000-0000-4000-8000-000000000002', 'impression', 'home'),
  'the first eligible impression is recorded'
);
SELECT extensions.is(
  public.record_banner_metric('00000000-0000-4000-8000-000000000002', 'impression', 'home'),
  false,
  'duplicate impressions within the rate-limit window are ignored'
);
RESET ROLE;
SELECT extensions.is(
  (SELECT impressions FROM public.app_banners WHERE id = '00000000-0000-4000-8000-000000000002'),
  1::bigint,
  'the counter increments only once'
);
SET LOCAL ROLE authenticated;

SELECT * FROM extensions.finish();
ROLLBACK;