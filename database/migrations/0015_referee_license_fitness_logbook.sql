-- DRAFT OFFLINE: managed-schema changes must be applied through Lovable.
-- Does not backfill or delete profile license data; application code keeps a legacy fallback.
-- Do not execute against production without the approved staging workflow.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL
    OR to_regclass('public.notifications') IS NULL
    OR to_regclass('public.referee_contacts') IS NULL
    OR to_regtype('public.app_role') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected AFP profile, contact, notification, or role schema is missing';
  END IF;

  IF to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected AFP authorization helpers are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumtypid = 'public.app_role'::regtype AND enumlabel = 'admin_provinsi'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumtypid = 'public.app_role'::regtype AND enumlabel = 'admin_kab_kota'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumtypid = 'public.app_role'::regtype AND enumlabel = 'wasit'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: expected application roles are missing';
  END IF;

  IF to_regclass('public.referee_licenses') IS NOT NULL
    OR to_regclass('public.referee_fitness_tests') IS NOT NULL THEN
    RAISE EXCEPTION 'Preflight failed: a referee logbook table already exists; inspect its structure first';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'id' AND udt_name = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'kabupaten_kota_id' AND udt_name = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'license_expiry' AND data_type = 'date'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: profiles does not match the current AFP legacy-license contract';
  END IF;

  IF (
    SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'notifications'
      AND column_name IN ('id', 'user_id', 'type', 'action', 'title', 'message', 'entity_type', 'entity_id', 'created_at')
  ) <> 9 OR (
    SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'referee_contacts'
      AND column_name IN ('referee_id', 'whatsapp_number')
  ) <> 2 OR (
    SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'public_application_settings'
      AND column_name IN ('key', 'value')
  ) <> 2 THEN
    RAISE EXCEPTION 'Preflight failed: notification, WhatsApp contact, or provider-setting schema is incomplete';
  END IF;
END;
$$;

CREATE TABLE public.referee_licenses (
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
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referee_licenses_date_order_check
    CHECK (issued_date IS NULL OR expiry_date IS NULL OR expiry_date >= issued_date)
);

CREATE TABLE public.referee_fitness_tests (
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

CREATE INDEX referee_licenses_user_active_expiry_idx
  ON public.referee_licenses (user_id, is_active, expiry_date DESC);
CREATE INDEX referee_licenses_active_expiry_idx
  ON public.referee_licenses (expiry_date)
  WHERE is_active = true AND expiry_date IS NOT NULL;
CREATE INDEX referee_fitness_tests_user_date_idx
  ON public.referee_fitness_tests (user_id, test_date DESC, created_at DESC);

ALTER TABLE public.referee_licenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referee_fitness_tests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.referee_licenses FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.referee_fitness_tests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.referee_licenses, public.referee_fitness_tests TO authenticated;
GRANT INSERT (
  user_id, license_level, certificate_number, issued_date, expiry_date,
  certificate_file_url, verified_by, is_active
) ON public.referee_licenses TO authenticated;
GRANT UPDATE (
  license_level, certificate_number, issued_date, expiry_date,
  certificate_file_url, verified_by, is_active
) ON public.referee_licenses TO authenticated;
GRANT INSERT (
  user_id, test_date, test_type, level_achieved, distance_meters,
  status, assessor_id, notes
) ON public.referee_fitness_tests TO authenticated;

CREATE POLICY "Referees and regional admins read license logbooks"
ON public.referee_licenses FOR SELECT TO authenticated
USING (
  (
    user_id = (SELECT auth.uid())
    AND public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
  )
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

CREATE POLICY "Provincial and regional admins insert licenses"
ON public.referee_licenses FOR INSERT TO authenticated
WITH CHECK (
  verified_by = (SELECT auth.uid())
  AND public.has_role(user_id, 'wasit'::public.app_role)
  AND (NOT is_active OR expiry_date IS NULL OR expiry_date >= current_date)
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
  public.has_role(referee_licenses.user_id, 'wasit'::public.app_role)
  AND (NOT referee_licenses.is_active OR referee_licenses.expiry_date IS NULL OR referee_licenses.expiry_date >= current_date)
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

CREATE POLICY "Referees and regional admins read fitness logbooks"
ON public.referee_fitness_tests FOR SELECT TO authenticated
USING (
  (
    user_id = (SELECT auth.uid())
    AND public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
  )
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

COMMIT;