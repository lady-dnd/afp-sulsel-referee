-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on profiles, events, event_assignments, user_roles, app_role, and AFP role/region helpers.
-- Licenses are permanent; expiry_date is retained only as nullable legacy metadata and is ignored.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL
    OR to_regclass('public.events') IS NULL
    OR to_regclass('public.event_assignments') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regclass('public.referee_cards') IS NULL
    OR to_regprocedure('public.issue_my_referee_card()') IS NULL
    OR to_regtype('public.app_role') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected AFP profile, event, assignment, or role schema is missing';
  END IF;

  IF to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected AFP authorization helpers are missing';
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.referee_licenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  license_level varchar(32) NOT NULL
    CHECK (license_level IN ('Level 3 Kab/Kota', 'Level 2 Provinsi', 'Level 1 Nasional', 'FIFA Futsal')),
  certificate_number varchar(100) UNIQUE,
  issued_date date,
  expiry_date date,
  certificate_file_url text,
  verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.referee_fitness_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  test_date date NOT NULL,
  test_type varchar(40) NOT NULL
    CHECK (test_type IN ('Yo-Yo Intermittent Recovery', 'ARIET', 'CODA', 'Speed 20m')),
  level_achieved numeric NOT NULL CHECK (level_achieved >= 0),
  distance_meters integer CHECK (distance_meters IS NULL OR distance_meters >= 0),
  status varchar(8) NOT NULL CHECK (status IN ('passed', 'failed')),
  assessor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.referee_licenses
  ADD COLUMN IF NOT EXISTS expiry_date date;

ALTER TABLE public.referee_licenses
  DROP CONSTRAINT IF EXISTS referee_licenses_date_order_check;

CREATE INDEX IF NOT EXISTS idx_referee_licenses_user_active
  ON public.referee_licenses (user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_referee_fitness_user_date
  ON public.referee_fitness_tests (user_id, test_date DESC);

ALTER TABLE public.referee_licenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referee_fitness_tests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.referee_licenses FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.referee_fitness_tests FROM PUBLIC, anon, authenticated;
REVOKE INSERT (expiry_date), UPDATE (expiry_date)
  ON TABLE public.referee_licenses FROM authenticated;
GRANT SELECT ON TABLE public.referee_licenses, public.referee_fitness_tests TO authenticated;
GRANT INSERT (
  user_id, license_level, certificate_number, issued_date,
  certificate_file_url, verified_by, is_active
) ON TABLE public.referee_licenses TO authenticated;
GRANT UPDATE (
  license_level, certificate_number, issued_date,
  certificate_file_url, verified_by, is_active
) ON TABLE public.referee_licenses TO authenticated;
GRANT INSERT (
  user_id, test_date, test_type, level_achieved, distance_meters,
  status, assessor_id, notes
) ON TABLE public.referee_fitness_tests TO authenticated;

DROP POLICY IF EXISTS "Referees and regional admins read license logbooks"
  ON public.referee_licenses;
CREATE POLICY "Referees and regional admins read license logbooks"
  ON public.referee_licenses FOR SELECT TO authenticated
  USING (
    (user_id = (SELECT auth.uid()) AND public.has_role((SELECT auth.uid()), 'wasit'::public.app_role))
    OR public.is_admin_provinsi((SELECT auth.uid()))
    OR (
      public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.profiles AS referee_profile
        WHERE referee_profile.id = referee_licenses.user_id
          AND public.is_same_region(referee_profile.kabupaten_kota_id, (SELECT auth.uid()))
      )
    )
  );

DROP POLICY IF EXISTS "Provincial and regional admins insert licenses"
  ON public.referee_licenses;
CREATE POLICY "Provincial and regional admins insert licenses"
  ON public.referee_licenses FOR INSERT TO authenticated
  WITH CHECK (
    verified_by = (SELECT auth.uid())
    AND public.has_role(user_id, 'wasit'::public.app_role)
    AND (
      public.is_admin_provinsi((SELECT auth.uid()))
      OR (
        public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
        AND EXISTS (
          SELECT 1 FROM public.profiles AS referee_profile
          WHERE referee_profile.id = referee_licenses.user_id
            AND public.is_same_region(referee_profile.kabupaten_kota_id, (SELECT auth.uid()))
        )
      )
    )
  );

DROP POLICY IF EXISTS "Provincial and regional admins update licenses"
  ON public.referee_licenses;
CREATE POLICY "Provincial and regional admins update licenses"
  ON public.referee_licenses FOR UPDATE TO authenticated
  USING (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR (
      public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.profiles AS referee_profile
        WHERE referee_profile.id = referee_licenses.user_id
          AND public.is_same_region(referee_profile.kabupaten_kota_id, (SELECT auth.uid()))
      )
    )
  )
  WITH CHECK (
    verified_by = (SELECT auth.uid())
    AND public.has_role(referee_licenses.user_id, 'wasit'::public.app_role)
    AND (
      public.is_admin_provinsi((SELECT auth.uid()))
      OR (
        public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
        AND EXISTS (
          SELECT 1 FROM public.profiles AS referee_profile
          WHERE referee_profile.id = referee_licenses.user_id
            AND public.is_same_region(referee_profile.kabupaten_kota_id, (SELECT auth.uid()))
        )
      )
    )
  );

DROP POLICY IF EXISTS "Referees and regional admins read fitness logbooks"
  ON public.referee_fitness_tests;
CREATE POLICY "Referees and regional admins read fitness logbooks"
  ON public.referee_fitness_tests FOR SELECT TO authenticated
  USING (
    (user_id = (SELECT auth.uid()) AND public.has_role((SELECT auth.uid()), 'wasit'::public.app_role))
    OR public.is_admin_provinsi((SELECT auth.uid()))
    OR (
      public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.profiles AS referee_profile
        WHERE referee_profile.id = referee_fitness_tests.user_id
          AND public.is_same_region(referee_profile.kabupaten_kota_id, (SELECT auth.uid()))
      )
    )
  );

DROP POLICY IF EXISTS "Provincial and regional admins insert fitness tests"
  ON public.referee_fitness_tests;
CREATE POLICY "Provincial and regional admins insert fitness tests"
  ON public.referee_fitness_tests FOR INSERT TO authenticated
  WITH CHECK (
    assessor_id = (SELECT auth.uid())
    AND test_date <= current_date
    AND public.has_role(user_id, 'wasit'::public.app_role)
    AND (
      public.is_admin_provinsi((SELECT auth.uid()))
      OR (
        public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
        AND EXISTS (
          SELECT 1 FROM public.profiles AS referee_profile
          WHERE referee_profile.id = referee_fitness_tests.user_id
            AND public.is_same_region(referee_profile.kabupaten_kota_id, (SELECT auth.uid()))
        )
      )
    )
  );

CREATE OR REPLACE FUNCTION public.get_referee_dispatcher_readiness(
  p_event_id uuid,
  p_kabupaten_kota_id uuid
)
RETURNS TABLE (
  referee_id uuid,
  full_name text,
  kabupaten_kota_id uuid,
  kabupaten_kota_name text,
  license_level text,
  is_license_active boolean,
  latest_fitness_date date,
  latest_fitness_type text,
  latest_fitness_status text,
  fitness_clearance_status text,
  has_schedule_conflict boolean
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  event_region_id uuid;
  event_start_date date;
  event_end_date date;
  event_status text;
  caller_id uuid := (SELECT auth.uid());
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  SELECT e.kabupaten_kota_id, e.start_date, e.end_date, e.status
    INTO event_region_id, event_start_date, event_end_date, event_status
  FROM public.events AS e
  WHERE e.id = p_event_id;

  IF NOT FOUND OR event_region_id IS DISTINCT FROM p_kabupaten_kota_id THEN
    RAISE EXCEPTION 'EVENT_REGION_MISMATCH' USING ERRCODE = '22023';
  END IF;
  IF event_status <> 'DISETUJUI' THEN
    RAISE EXCEPTION 'EVENT_NOT_APPROVED' USING ERRCODE = '22023';
  END IF;
  IF event_start_date IS NULL THEN
    RAISE EXCEPTION 'EVENT_DATES_MISSING' USING ERRCODE = '22023';
  END IF;
  IF NOT public.is_admin_provinsi(caller_id)
    AND NOT (
      public.has_role(caller_id, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(p_kabupaten_kota_id, caller_id)
    ) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    referee_profile.id,
    referee_profile.full_name::text,
    referee_profile.kabupaten_kota_id,
    region.name::text,
    coalesce(active_license.license_level::text, referee_profile.license_level::text),
    coalesce(active_license.is_active, referee_profile.license_level IS NOT NULL AND referee_profile.is_active, false),
    latest_test.test_date,
    latest_test.test_type::text,
    latest_test.status::text,
    CASE
      WHEN latest_test.test_date IS NULL THEN 'missing'
      WHEN latest_test.status = 'failed' THEN 'failed'
      WHEN latest_test.test_date < current_date - 365 THEN 'stale'
      ELSE 'passed'
    END::text,
    EXISTS (
      SELECT 1
      FROM public.event_assignments AS assignment
      JOIN public.events AS assigned_event ON assigned_event.id = assignment.event_id
      WHERE assignment.referee_id = referee_profile.id
        AND assignment.event_id <> p_event_id
        AND assignment.status IN ('pending', 'confirmed')
        AND assigned_event.deleted_at IS NULL
        AND assigned_event.start_date <= coalesce(event_end_date, event_start_date)
        AND coalesce(assigned_event.end_date, assigned_event.start_date) >= event_start_date
    )
  FROM public.profiles AS referee_profile
  JOIN public.kabupaten_kota AS region ON region.id = referee_profile.kabupaten_kota_id
  LEFT JOIN LATERAL (
    SELECT license.license_level, license.is_active
    FROM public.referee_licenses AS license
    WHERE license.user_id = referee_profile.id
    ORDER BY license.is_active DESC, license.issued_date DESC NULLS LAST, license.created_at DESC
    LIMIT 1
  ) AS active_license ON true
  LEFT JOIN LATERAL (
    SELECT fitness.test_date, fitness.test_type, fitness.status
    FROM public.referee_fitness_tests AS fitness
    WHERE fitness.user_id = referee_profile.id
    ORDER BY fitness.test_date DESC, fitness.created_at DESC
    LIMIT 1
  ) AS latest_test ON true
  WHERE referee_profile.is_active IS TRUE
    AND public.has_role(referee_profile.id, 'wasit'::public.app_role)
    AND (
      public.is_admin_provinsi(caller_id)
      OR referee_profile.kabupaten_kota_id = p_kabupaten_kota_id
    )
  ORDER BY referee_profile.full_name;
END;
$$;

REVOKE ALL ON FUNCTION public.get_referee_dispatcher_readiness(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_referee_dispatcher_readiness(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.issue_my_referee_card()
RETURNS public.referee_cards
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := (SELECT auth.uid());
  issued_card public.referee_cards;
  referee_profile public.profiles;
BEGIN
  IF actor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED_ACTOR';
  END IF;

  SELECT * INTO issued_card
  FROM public.referee_cards
  WHERE referee_id = actor_id
  LIMIT 1;
  IF issued_card.id IS NOT NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO referee_profile
  FROM public.profiles
  WHERE id = actor_id;
  IF referee_profile.id IS NULL
    OR NOT public.has_role(actor_id, 'wasit'::public.app_role)
    OR coalesce(referee_profile.is_profile_complete, false) = false
    OR coalesce(referee_profile.registration_status, 'approved') <> 'approved' THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.referee_cards (
    referee_id,
    card_number,
    verification_code,
    expires_at,
    status
  )
  VALUES (
    actor_id,
    public.generate_card_number(actor_id),
    pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''),
    NULL,
    'active'
  )
  RETURNING * INTO issued_card;

  RETURN issued_card;
END;
$$;

REVOKE ALL ON FUNCTION public.issue_my_referee_card() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.issue_my_referee_card() TO authenticated, service_role;

COMMIT;