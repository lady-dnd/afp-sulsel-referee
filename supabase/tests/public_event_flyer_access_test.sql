BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT extensions.plan(17);

DO $fixture$
DECLARE
  v_owner_id uuid := gen_random_uuid();
  v_other_user_id uuid := gen_random_uuid();
  v_province_admin_id uuid := gen_random_uuid();
  v_public_event_id uuid := gen_random_uuid();
  v_rejected_event_id uuid := gen_random_uuid();
  v_deleted_event_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  VALUES
    (v_owner_id, 'public-flyer-owner-' || left(v_owner_id::text, 8) || '@example.test', '{"full_name":"Flyer Owner","whatsapp_number":"6281200000201"}'::jsonb),
    (v_other_user_id, 'public-flyer-other-' || left(v_other_user_id::text, 8) || '@example.test', '{"full_name":"Flyer Other","whatsapp_number":"6281200000202"}'::jsonb),
    (v_province_admin_id, 'public-flyer-admin-' || left(v_province_admin_id::text, 8) || '@example.test', '{"full_name":"Flyer Province Admin","whatsapp_number":"6281200000203"}'::jsonb);

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_province_admin_id, 'admin_provinsi');

  INSERT INTO public.events (id, name, date, status, created_by, flyer_path, public_description)
  VALUES
    (v_public_event_id, 'Public flyer fixture', current_date, 'DISETUJUI', v_owner_id, v_public_event_id::text || '/flyer.jpg', repeat('x', 2001)),
    (v_rejected_event_id, 'Rejected flyer fixture', current_date, 'DITOLAK', v_owner_id, NULL, 'Hidden'),
    (v_deleted_event_id, 'Deleted flyer fixture', current_date, 'DISETUJUI', v_owner_id, NULL, 'Hidden');

  UPDATE public.events
  SET deleted_at = now()
  WHERE id = v_deleted_event_id;

  PERFORM set_config('public_flyer.owner_id', v_owner_id::text, true);
  PERFORM set_config('public_flyer.other_user_id', v_other_user_id::text, true);
  PERFORM set_config('public_flyer.province_admin_id', v_province_admin_id::text, true);
  PERFORM set_config('public_flyer.public_event_id', v_public_event_id::text, true);
  PERFORM set_config('public_flyer.rejected_event_id', v_rejected_event_id::text, true);
  PERFORM set_config('public_flyer.deleted_event_id', v_deleted_event_id::text, true);
END;
$fixture$;

SELECT extensions.ok(
  pg_catalog.has_function_privilege('anon', 'public.get_public_events()', 'EXECUTE')
  AND pg_catalog.has_function_privilege('anon', 'public.get_public_event_detail(uuid)', 'EXECUTE'),
  'anonymous callers can execute the public event projections'
);

SET LOCAL ROLE anon;
SELECT pg_catalog.set_config('request.jwt.claim.sub', '', true);
SELECT extensions.is(
  (SELECT count(*) FROM public.get_public_events() WHERE id = current_setting('public_flyer.public_event_id')::uuid),
  1::bigint,
  'the public calendar includes an approved event'
);
SELECT extensions.is(
  (SELECT count(*) FROM public.get_public_events() WHERE id = current_setting('public_flyer.rejected_event_id')::uuid),
  0::bigint,
  'the public calendar excludes a rejected event'
);
SELECT extensions.is(
  (SELECT count(*) FROM public.get_public_events() WHERE id = current_setting('public_flyer.deleted_event_id')::uuid),
  0::bigint,
  'the public calendar excludes a soft-deleted event'
);
SELECT extensions.is(
  (SELECT count(*) FROM public.get_public_event_detail(current_setting('public_flyer.public_event_id')::uuid)),
  1::bigint,
  'anonymous callers can read an approved event detail'
);
SELECT extensions.is(
  (SELECT length(public_description) FROM public.get_public_event_detail(current_setting('public_flyer.public_event_id')::uuid)),
  2000,
  'public descriptions are capped at 2000 characters'
);
SELECT extensions.is(
  (SELECT categories FROM public.get_public_event_detail(current_setting('public_flyer.public_event_id')::uuid)),
  '[]'::jsonb,
  'event detail returns an empty category list when no categories are active'
);
SELECT extensions.is(
  (SELECT has_flyer FROM public.get_public_events() WHERE id = current_setting('public_flyer.public_event_id')::uuid),
  true,
  'the calendar marks an event with a flyer'
);
SELECT extensions.is(
  (SELECT flyer_path FROM public.get_public_events() WHERE id = current_setting('public_flyer.public_event_id')::uuid),
  current_setting('public_flyer.public_event_id') || '/flyer.jpg',
  'the calendar returns the stored flyer path'
);
SELECT extensions.is(
  (SELECT registration_open_count FROM public.get_public_events() WHERE id = current_setting('public_flyer.public_event_id')::uuid),
  0,
  'the calendar reports no open categories when an event has none'
);
SELECT extensions.is(
  (SELECT count(*) FROM public.get_public_event_detail(current_setting('public_flyer.rejected_event_id')::uuid)),
  0::bigint,
  'anonymous callers cannot read a rejected event detail'
);
RESET ROLE;

SELECT extensions.ok(
  NOT (SELECT public FROM storage.buckets WHERE id = 'event-flyers'),
  'event flyer storage remains private'
);
SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Event flyer update by authorized managers'
      AND qual LIKE '%objects.name%'
      AND with_check LIKE '%objects.name%'
  ),
  'the update policy scopes old and new paths to the storage object'
);
SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Event flyer delete by authorized managers'
      AND qual LIKE '%objects.name%'
  ),
  'the delete policy scopes its path to the storage object'
);

SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('public_flyer.owner_id'), true);
SELECT extensions.lives_ok(
  $$INSERT INTO storage.objects (bucket_id, name, owner)
    VALUES ('event-flyers', current_setting('public_flyer.public_event_id') || '/owner.jpg', auth.uid())$$,
  'the event owner can upload a flyer under the event id'
);

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('public_flyer.other_user_id'), true);
SELECT extensions.throws_ok(
  $$INSERT INTO storage.objects (bucket_id, name, owner)
    VALUES ('event-flyers', current_setting('public_flyer.public_event_id') || '/other.jpg', auth.uid())$$,
  '42501', NULL::text,
  'an unrelated user cannot upload a flyer for another event'
);

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('public_flyer.province_admin_id'), true);
SELECT extensions.lives_ok(
  $$INSERT INTO storage.objects (bucket_id, name, owner)
    VALUES ('event-flyers', current_setting('public_flyer.public_event_id') || '/admin.jpg', auth.uid())$$,
  'a provincial administrator can upload an event flyer'
);

SELECT * FROM extensions.finish();
ROLLBACK;