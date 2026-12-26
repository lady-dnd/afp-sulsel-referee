-- DRAFT OFFLINE: review, preflight, and staging role-matrix verification required.
-- Depends on 0055 hybrid registration and 0040 screening/payment contracts.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.event_categories') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.event_team_rosters') IS NULL
    OR to_regclass('public.event_team_officials') IS NULL
    OR to_regclass('public.schools') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regclass('public.school_managers') IS NULL
    OR to_regclass('public.club_managers') IS NULL
    OR to_regprocedure('afp_tournament_private.resolve_registration_manager_user(text,uuid,uuid)') IS NULL
    OR to_regprocedure('public.validate_team_roster_screening(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: apply and verify tournament migrations through 0055 first';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.event_teams
    WHERE school_id IS NOT NULL
    GROUP BY category_id, school_id
    HAVING count(*) FILTER (WHERE status <> 'REJECTED'::public.event_team_status) > 1
  ) OR EXISTS (
    SELECT 1
    FROM public.event_teams
    WHERE club_id IS NOT NULL
    GROUP BY category_id, club_id
    HAVING count(*) FILTER (WHERE status <> 'REJECTED'::public.event_team_status) > 1
  ) OR EXISTS (
    SELECT 1
    FROM public.event_teams
    WHERE afk_regency_id IS NOT NULL
    GROUP BY category_id, afk_regency_id
    HAVING count(*) FILTER (WHERE status <> 'REJECTED'::public.event_team_status) > 1
  ) THEN
    RAISE EXCEPTION 'Preflight failed: duplicate active organization registrations need manual resolution';
  END IF;
END;
$$;

ALTER TABLE public.event_teams
  ADD COLUMN IF NOT EXISTS registration_state text,
  ADD COLUMN IF NOT EXISTS registration_origin text,
  ADD COLUMN IF NOT EXISTS registered_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS registration_fee_snapshot numeric,
  ADD COLUMN IF NOT EXISTS registration_deadline_snapshot timestamptz,
  ADD COLUMN IF NOT EXISTS deposit_amount_due numeric,
  ADD COLUMN IF NOT EXISTS deposit_due_at timestamptz,
  ADD COLUMN IF NOT EXISTS deposit_status text,
  ADD COLUMN IF NOT EXISTS deposit_proof_path text,
  ADD COLUMN IF NOT EXISTS deposit_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS deposit_verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS withdrawn_at timestamptz,
  ADD COLUMN IF NOT EXISTS withdrawn_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS withdrawal_reason text;

UPDATE public.event_teams AS team_row
SET registration_state = CASE
  WHEN team_row.status = 'REJECTED'::public.event_team_status THEN 'REJECTED'
      ELSE 'CONFIRMED'
    END,
    registration_origin = coalesce(team_row.registration_origin, 'SELF_SERVICE'),
    registered_by = coalesce(team_row.registered_by, team_row.manager_user_id),
    registration_fee_snapshot = coalesce(team_row.registration_fee_snapshot, category_row.registration_fee),
    registration_deadline_snapshot = coalesce(team_row.registration_deadline_snapshot, category_row.registration_deadline),
    deposit_amount_due = coalesce(team_row.deposit_amount_due, pg_catalog.round(category_row.registration_fee * 0.50)),
    deposit_due_at = coalesce(team_row.deposit_due_at, category_row.registration_deadline),
    deposit_status = coalesce(
      team_row.deposit_status,
      CASE
        WHEN category_row.registration_fee <= 0 THEN 'NOT_REQUIRED'
        WHEN team_row.payment_status IN ('PAID', 'WAIVED') THEN 'VERIFIED'
        ELSE 'UNPAID'
      END
    )
FROM public.event_categories AS category_row
WHERE category_row.id = team_row.category_id;

ALTER TABLE public.event_teams
  ALTER COLUMN registration_state SET DEFAULT 'CONFIRMED',
  ALTER COLUMN registration_state SET NOT NULL,
  ALTER COLUMN registration_origin SET DEFAULT 'SELF_SERVICE',
  ALTER COLUMN registration_origin SET NOT NULL,
  ALTER COLUMN deposit_status SET DEFAULT 'UNPAID',
  ALTER COLUMN deposit_status SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.event_teams'::regclass
      AND conname = 'event_teams_registration_state_check'
  ) THEN
    ALTER TABLE public.event_teams
      ADD CONSTRAINT event_teams_registration_state_check
      CHECK (registration_state IN ('CONFIRMED', 'WITHDRAWN', 'REJECTED')) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.event_teams'::regclass
      AND conname = 'event_teams_registration_origin_check'
  ) THEN
    ALTER TABLE public.event_teams
      ADD CONSTRAINT event_teams_registration_origin_check
      CHECK (registration_origin IN ('SELF_SERVICE', 'ORGANIZER_INVITE')) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.event_teams'::regclass
      AND conname = 'event_teams_deposit_status_check'
  ) THEN
    ALTER TABLE public.event_teams
      ADD CONSTRAINT event_teams_deposit_status_check
      CHECK (deposit_status IN ('NOT_REQUIRED', 'UNPAID', 'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED')) NOT VALID;
  END IF;
END;
$$;

ALTER TABLE public.event_teams
  VALIDATE CONSTRAINT event_teams_registration_state_check,
  VALIDATE CONSTRAINT event_teams_registration_origin_check,
  VALIDATE CONSTRAINT event_teams_deposit_status_check;

DROP INDEX IF EXISTS public.uq_event_category_school_registration;
DROP INDEX IF EXISTS public.uq_event_category_club_registration;
DROP INDEX IF EXISTS public.uq_event_category_afk_registration;
CREATE UNIQUE INDEX IF NOT EXISTS uq_event_category_school_registration
  ON public.event_teams (category_id, school_id)
  WHERE school_id IS NOT NULL AND status <> 'REJECTED'::public.event_team_status;
CREATE UNIQUE INDEX IF NOT EXISTS uq_event_category_club_registration
  ON public.event_teams (category_id, club_id)
  WHERE club_id IS NOT NULL AND status <> 'REJECTED'::public.event_team_status;
CREATE UNIQUE INDEX IF NOT EXISTS uq_event_category_afk_registration
  ON public.event_teams (category_id, afk_regency_id)
  WHERE afk_regency_id IS NOT NULL AND status <> 'REJECTED'::public.event_team_status;

CREATE TABLE IF NOT EXISTS public.event_team_registration_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.event_categories(id) ON DELETE CASCADE,
  school_id uuid REFERENCES public.schools(id) ON DELETE RESTRICT,
  club_id uuid REFERENCES public.clubs(id) ON DELETE RESTRICT,
  team_name varchar(150) NOT NULL,
  manager_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'PENDING',
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  decided_at timestamptz,
  accepted_team_id uuid REFERENCES public.event_teams(id) ON DELETE SET NULL,
  CONSTRAINT event_team_registration_candidates_entity_check
    CHECK (num_nonnulls(school_id, club_id) = 1),
  CONSTRAINT event_team_registration_candidates_status_check
    CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pending_school_tournament_candidate
  ON public.event_team_registration_candidates (category_id, school_id)
  WHERE school_id IS NOT NULL AND status = 'PENDING';
CREATE UNIQUE INDEX IF NOT EXISTS uq_pending_club_tournament_candidate
  ON public.event_team_registration_candidates (category_id, club_id)
  WHERE club_id IS NOT NULL AND status = 'PENDING';
CREATE INDEX IF NOT EXISTS idx_tournament_candidates_manager_status
  ON public.event_team_registration_candidates (manager_user_id, status, created_at DESC);

ALTER TABLE public.event_team_registration_candidates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.event_team_registration_candidates FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.event_team_deposit_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.event_teams(id) ON DELETE RESTRICT,
  amount numeric NOT NULL CHECK (amount > 0),
  proof_path text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING_VERIFICATION',
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  uploaded_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_notes text,
  CONSTRAINT event_team_deposit_submissions_status_check
    CHECK (status IN ('PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'CANCELLED'))
);

CREATE INDEX IF NOT EXISTS idx_team_deposit_submissions_team_uploaded
  ON public.event_team_deposit_submissions (team_id, uploaded_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_team_pending_deposit_submission
  ON public.event_team_deposit_submissions (team_id)
  WHERE status = 'PENDING_VERIFICATION';
ALTER TABLE public.event_team_deposit_submissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.event_team_deposit_submissions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.event_team_deposit_submissions TO authenticated;
DROP POLICY IF EXISTS "Team managers and event officials read deposit history" ON public.event_team_deposit_submissions;

CREATE POLICY "Team managers and event officials read deposit history"
  ON public.event_team_deposit_submissions FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.event_teams AS team_row
      JOIN public.events AS event_row ON event_row.id = team_row.event_id
      WHERE team_row.id = event_team_deposit_submissions.team_id
        AND (
          team_row.manager_user_id = (SELECT auth.uid())
          OR public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
          )
          OR (
            public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
            AND (event_row.created_by = (SELECT auth.uid()) OR event_row.organizer_user_id = (SELECT auth.uid()))
          )
        )
    )
  );

CREATE TABLE IF NOT EXISTS public.event_team_withdrawal_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL UNIQUE REFERENCES public.event_teams(id) ON DELETE RESTRICT,
  amount numeric NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'PENDING_DECISION',
  requested_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  resolution_notes text,
  refund_reference text,
  CONSTRAINT event_team_withdrawal_reviews_status_check
    CHECK (status IN ('PENDING_DECISION', 'RETAINED', 'REFUND_COMPLETED'))
);

ALTER TABLE public.event_team_withdrawal_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.event_team_withdrawal_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.event_team_withdrawal_reviews TO authenticated;
DROP POLICY IF EXISTS "Team managers and event officials read withdrawal resolutions" ON public.event_team_withdrawal_reviews;
CREATE POLICY "Team managers and event officials read withdrawal resolutions"
  ON public.event_team_withdrawal_reviews FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.event_teams AS team_row
      JOIN public.events AS event_row ON event_row.id = team_row.event_id
      WHERE team_row.id = event_team_withdrawal_reviews.team_id
        AND (
          team_row.manager_user_id = (SELECT auth.uid())
          OR public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
          )
          OR (
            public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
            AND (event_row.created_by = (SELECT auth.uid()) OR event_row.organizer_user_id = (SELECT auth.uid()))
          )
        )
    )
  );

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'tournament-payment-proofs',
  'tournament-payment-proofs',
  false,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf']::text[]
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Tournament team managers upload deposit proofs" ON storage.objects;
CREATE POLICY "Tournament team managers upload deposit proofs"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'tournament-payment-proofs'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    AND EXISTS (
      SELECT 1 FROM public.event_teams AS team_row
      WHERE team_row.id = ((storage.foldername(name))[1])::uuid
        AND team_row.manager_user_id = (SELECT auth.uid())
        AND team_row.status <> 'REJECTED'::public.event_team_status
        AND team_row.roster_locked = false
        AND (storage.foldername(name))[2] = 'deposits'
    )
  );

DROP POLICY IF EXISTS "Tournament managers and event officials read deposit proofs" ON storage.objects;
CREATE POLICY "Tournament managers and event officials read deposit proofs"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'tournament-payment-proofs'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    AND EXISTS (
      SELECT 1
      FROM public.event_teams AS team_row
      JOIN public.events AS event_row ON event_row.id = team_row.event_id
      WHERE team_row.id = ((storage.foldername(name))[1])::uuid
        AND (
          team_row.manager_user_id = (SELECT auth.uid())
          OR public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
          )
          OR (
            public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
            AND (event_row.created_by = (SELECT auth.uid()) OR event_row.organizer_user_id = (SELECT auth.uid()))
          )
        )
        AND (storage.foldername(name))[2] = 'deposits'
    )
  );

DROP POLICY IF EXISTS "Assigned event organizers read cross-region team permits" ON storage.objects;
CREATE POLICY "Assigned event organizers read cross-region team permits"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'documents'
    AND EXISTS (
      SELECT 1
      FROM public.event_teams AS team_row
      JOIN public.events AS event_row ON event_row.id = team_row.event_id
      WHERE team_row.cross_region_permit_url = storage.objects.name
        AND (
          team_row.manager_user_id = (SELECT auth.uid())
          OR (public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
            AND (event_row.created_by = (SELECT auth.uid()) OR event_row.organizer_user_id = (SELECT auth.uid())))
          OR public.is_admin_provinsi((SELECT auth.uid()))
        )
    )
  );

CREATE OR REPLACE FUNCTION public.validate_tournament_category_registration_deadline()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.registration_fee > 0 AND NEW.registration_deadline IS NULL THEN
    RAISE EXCEPTION 'Kategori berbayar wajib memiliki batas akhir pendaftaran';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tournament_category_registration_deadline() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS validate_tournament_category_registration_deadline ON public.event_categories;
CREATE TRIGGER validate_tournament_category_registration_deadline
  BEFORE INSERT OR UPDATE OF registration_fee, registration_deadline
  ON public.event_categories
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_tournament_category_registration_deadline();

CREATE OR REPLACE FUNCTION public.snapshot_tournament_registration_terms()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_category public.event_categories%ROWTYPE;
BEGIN
  SELECT * INTO v_category
  FROM public.event_categories AS category_row
  WHERE category_row.id = NEW.category_id AND category_row.event_id = NEW.event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament category does not belong to this event'; END IF;
  IF v_category.registration_fee > 0 AND v_category.registration_deadline IS NULL THEN
    RAISE EXCEPTION 'Kategori berbayar wajib memiliki batas akhir pendaftaran';
  END IF;

  NEW.registration_state := coalesce(NEW.registration_state, 'CONFIRMED');
  NEW.registration_origin := coalesce(NEW.registration_origin, 'SELF_SERVICE');
  NEW.registered_by := coalesce(NEW.registered_by, (SELECT auth.uid()));
  NEW.registration_fee_snapshot := coalesce(NEW.registration_fee_snapshot, v_category.registration_fee);
  NEW.registration_deadline_snapshot := coalesce(NEW.registration_deadline_snapshot, v_category.registration_deadline);
  NEW.deposit_amount_due := coalesce(NEW.deposit_amount_due, pg_catalog.round(v_category.registration_fee * 0.50));
  NEW.deposit_due_at := coalesce(NEW.deposit_due_at, v_category.registration_deadline);
  IF v_category.registration_fee <= 0 THEN
    NEW.deposit_status := 'NOT_REQUIRED';
  ELSE
    NEW.deposit_status := coalesce(NEW.deposit_status, 'UNPAID');
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.snapshot_tournament_registration_terms() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS snapshot_tournament_registration_terms ON public.event_teams;
CREATE TRIGGER snapshot_tournament_registration_terms
  BEFORE INSERT ON public.event_teams
  FOR EACH ROW
  EXECUTE FUNCTION public.snapshot_tournament_registration_terms();

CREATE OR REPLACE FUNCTION public.sync_tournament_registration_rejection()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'REJECTED'::public.event_team_status
    AND NEW.registration_state = 'CONFIRMED' THEN
    NEW.registration_state := 'REJECTED';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_tournament_registration_rejection() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sync_tournament_registration_rejection ON public.event_teams;
CREATE TRIGGER sync_tournament_registration_rejection
  BEFORE INSERT OR UPDATE OF status, registration_state
  ON public.event_teams
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_tournament_registration_rejection();

CREATE OR REPLACE FUNCTION public.create_tournament_registration_candidate_rpc(
  p_event_id uuid,
  p_category_id uuid,
  p_school_id uuid,
  p_club_id uuid,
  p_team_name varchar
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_event public.events%ROWTYPE;
  v_category public.event_categories%ROWTYPE;
  v_entity_id uuid;
  v_entity_type text;
  v_manager_id uuid;
  v_origin_region uuid;
  v_candidate_id uuid;
  v_registered bigint;
BEGIN
  IF v_actor IS NULL OR NOT public.has_role(v_actor, 'panitia'::public.app_role) THEN
    RAISE EXCEPTION 'Organizer role required';
  END IF;
  IF p_event_id IS NULL OR p_category_id IS NULL
    OR nullif(pg_catalog.btrim(p_team_name), '') IS NULL
    OR num_nonnulls(p_school_id, p_club_id) <> 1 THEN
    RAISE EXCEPTION 'Event, category, organization, and team name are required';
  END IF;

  SELECT * INTO v_event
  FROM public.events AS event_row
  WHERE event_row.id = p_event_id
    AND event_row.status = 'DISETUJUI'
    AND event_row.deleted_at IS NULL
    AND (event_row.created_by = v_actor OR event_row.organizer_user_id = v_actor);
  IF NOT FOUND THEN RAISE EXCEPTION 'Approved event is not organized by caller'; END IF;

  SELECT * INTO v_category
  FROM public.event_categories AS category_row
  WHERE category_row.id = p_category_id
    AND category_row.event_id = p_event_id
    AND category_row.is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active tournament category not found'; END IF;
  IF v_category.registration_deadline IS NOT NULL
    AND v_category.registration_deadline < pg_catalog.now() THEN
    RAISE EXCEPTION 'Registration deadline has passed';
  END IF;
  IF v_category.registration_fee > 0 AND v_category.registration_deadline IS NULL THEN
    RAISE EXCEPTION 'Kategori berbayar wajib memiliki batas akhir pendaftaran';
  END IF;

  IF p_school_id IS NOT NULL THEN
    IF v_category.category_type NOT IN ('SEKOLAH_SD', 'SEKOLAH_SMP', 'SEKOLAH_SMA', 'MAHASISWA') THEN
      RAISE EXCEPTION 'Selected category does not accept a school team';
    END IF;
    SELECT school_row.kabupaten_kota_id INTO v_origin_region
    FROM public.schools AS school_row
    WHERE school_row.id = p_school_id AND school_row.is_verified;
    IF NOT FOUND THEN RAISE EXCEPTION 'Verified school not found'; END IF;
    v_entity_id := p_school_id;
    v_entity_type := 'school';
  ELSE
    IF v_category.category_type NOT IN ('AKADEMI_USIA_DINI', 'KLUB_UMUM') THEN
      RAISE EXCEPTION 'Selected category does not accept a club team';
    END IF;
    SELECT club_row.kabupaten_kota_id INTO v_origin_region
    FROM public.clubs AS club_row
    WHERE club_row.id = p_club_id AND club_row.is_verified;
    IF NOT FOUND THEN RAISE EXCEPTION 'Verified club not found'; END IF;
    v_entity_id := p_club_id;
    v_entity_type := 'club';
  END IF;

  IF v_event.tournament_scope = 'LOKAL_KABUPATEN'::public.tournament_scope
    AND v_origin_region IS DISTINCT FROM v_event.kabupaten_kota_id THEN
    RAISE EXCEPTION 'Organization is outside the local event region';
  END IF;
  IF v_event.tournament_scope = 'LINTAS_WILAYAH'::public.tournament_scope
    AND v_event.allowed_regency_ids IS NOT NULL
    AND NOT (v_origin_region = ANY(v_event.allowed_regency_ids)) THEN
    RAISE EXCEPTION 'Organization is outside the invited event regions';
  END IF;

  v_manager_id := afp_tournament_private.resolve_registration_manager_user(v_entity_type, v_entity_id, NULL);
  IF v_manager_id IS NULL THEN RAISE EXCEPTION 'Organization has no active manager account'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.event_teams AS team_row
    WHERE team_row.category_id = p_category_id
      AND team_row.status <> 'REJECTED'::public.event_team_status
      AND ((p_school_id IS NOT NULL AND team_row.school_id = p_school_id)
        OR (p_club_id IS NOT NULL AND team_row.club_id = p_club_id))
  ) THEN RAISE EXCEPTION 'Organization already has an active team in this category'; END IF;

  SELECT count(*) INTO v_registered
  FROM public.event_teams AS team_row
  WHERE team_row.category_id = p_category_id
    AND team_row.status <> 'REJECTED'::public.event_team_status;

  INSERT INTO public.event_team_registration_candidates (
    event_id, category_id, school_id, club_id, team_name, manager_user_id, created_by
  ) VALUES (
    p_event_id, p_category_id, p_school_id, p_club_id,
    pg_catalog.btrim(p_team_name), v_manager_id, v_actor
  ) RETURNING id INTO v_candidate_id;

  RETURN pg_catalog.jsonb_build_object(
    'candidate_id', v_candidate_id,
    'team_name', pg_catalog.btrim(p_team_name),
    'manager_user_id', v_manager_id,
    'category_name', v_category.name,
    'max_teams', v_category.max_teams,
    'registered_teams', v_registered,
    'slots_remaining', greatest(0::bigint, v_category.max_teams::bigint - v_registered),
    'registration_fee', v_category.registration_fee,
    'deposit_amount_due', pg_catalog.round(v_category.registration_fee * 0.50),
    'registration_deadline', v_category.registration_deadline
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_tournament_registration_candidates_rpc(
  p_entity_type text,
  p_entity_id uuid
)
RETURNS TABLE (
  candidate_id uuid,
  event_id uuid,
  event_name text,
  event_date date,
  start_date date,
  end_date date,
  location text,
  requires_cross_region_letter boolean,
  category_id uuid,
  category_name text,
  category_type text,
  team_name text,
  candidate_status text,
  max_teams integer,
  registered_teams bigint,
  slots_remaining bigint,
  registration_fee numeric,
  deposit_amount_due numeric,
  registration_deadline timestamptz,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
BEGIN
  IF v_actor IS NULL OR p_entity_type NOT IN ('school', 'club') OR p_entity_id IS NULL THEN
    RAISE EXCEPTION 'Organization manager authentication is required';
  END IF;
  IF afp_tournament_private.resolve_registration_manager_user(p_entity_type, p_entity_id, v_actor) IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'Organization not found or caller is not an active manager';
  END IF;

  RETURN QUERY
  SELECT candidate_row.id,
    event_row.id,
    event_row.name::text,
    event_row.date,
    event_row.start_date,
    event_row.end_date,
    event_row.location::text,
    candidate_row.school_id IS NOT NULL
      AND event_row.tournament_scope IN ('LINTAS_WILAYAH'::public.tournament_scope, 'PROVINSI'::public.tournament_scope)
      AND school_row.kabupaten_kota_id IS DISTINCT FROM event_row.kabupaten_kota_id,
    category_row.id,
    category_row.name::text,
    category_row.category_type::text,
    candidate_row.team_name::text,
    candidate_row.status,
    category_row.max_teams,
    team_stats.registered_teams,
    greatest(0::bigint, category_row.max_teams::bigint - team_stats.registered_teams),
    category_row.registration_fee,
    pg_catalog.round(category_row.registration_fee * 0.50),
    category_row.registration_deadline,
    candidate_row.created_at
  FROM public.event_team_registration_candidates AS candidate_row
  JOIN public.events AS event_row ON event_row.id = candidate_row.event_id
  JOIN public.event_categories AS category_row ON category_row.id = candidate_row.category_id
  LEFT JOIN public.schools AS school_row ON school_row.id = candidate_row.school_id
  CROSS JOIN LATERAL (
    SELECT count(*) AS registered_teams
    FROM public.event_teams AS team_row
    WHERE team_row.category_id = category_row.id
      AND team_row.status <> 'REJECTED'::public.event_team_status
  ) AS team_stats
  WHERE candidate_row.status = 'PENDING'
    AND candidate_row.category_id = category_row.id
    AND ((p_entity_type = 'school' AND candidate_row.school_id = p_entity_id)
      OR (p_entity_type = 'club' AND candidate_row.club_id = p_entity_id))
  ORDER BY candidate_row.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_tournament_registration_candidate_rpc(
  p_candidate_id uuid,
  p_accept boolean,
  p_manager_name varchar DEFAULT NULL,
  p_manager_phone varchar DEFAULT NULL,
  p_official_color_primary varchar DEFAULT 'Merah',
  p_official_color_secondary varchar DEFAULT 'Putih',
  p_cross_region_permit_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_candidate public.event_team_registration_candidates%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_category public.event_categories%ROWTYPE;
  v_origin_region uuid;
  v_registered bigint;
  v_team_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_candidate
  FROM public.event_team_registration_candidates AS candidate_row
  WHERE candidate_row.id = p_candidate_id
  FOR UPDATE;
  IF NOT FOUND OR v_candidate.status <> 'PENDING' THEN
    RAISE EXCEPTION 'Pending participant invitation not found';
  END IF;
  IF v_candidate.manager_user_id <> v_actor
    AND afp_tournament_private.resolve_registration_manager_user(
      CASE WHEN v_candidate.school_id IS NOT NULL THEN 'school' ELSE 'club' END,
      coalesce(v_candidate.school_id, v_candidate.club_id),
      v_actor
    ) IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'Caller is not an active manager of this organization';
  END IF;

  IF NOT p_accept THEN
    UPDATE public.event_team_registration_candidates
    SET status = 'DECLINED', decided_at = pg_catalog.now()
    WHERE id = p_candidate_id;
    RETURN pg_catalog.jsonb_build_object('success', true, 'status', 'DECLINED');
  END IF;

  IF nullif(pg_catalog.btrim(p_manager_name), '') IS NULL
    OR nullif(pg_catalog.btrim(p_manager_phone), '') IS NULL THEN
    RAISE EXCEPTION 'Manager name and phone are required to confirm the team';
  END IF;

  SELECT * INTO v_event
  FROM public.events AS event_row
  WHERE event_row.id = v_candidate.event_id
    AND event_row.status = 'DISETUJUI'
    AND event_row.deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Approved event is no longer available'; END IF;

  SELECT * INTO v_category
  FROM public.event_categories AS category_row
  WHERE category_row.id = v_candidate.category_id
    AND category_row.event_id = v_candidate.event_id
  FOR UPDATE;
  IF NOT FOUND OR NOT v_category.is_active THEN RAISE EXCEPTION 'Tournament category is no longer active'; END IF;
  IF v_category.registration_deadline IS NOT NULL
    AND v_category.registration_deadline < pg_catalog.now() THEN
    RAISE EXCEPTION 'Registration deadline has passed';
  END IF;
  IF v_category.registration_fee > 0 AND v_category.registration_deadline IS NULL THEN
    RAISE EXCEPTION 'Paid category must have a registration deadline';
  END IF;

  IF v_candidate.school_id IS NOT NULL THEN
    SELECT school_row.kabupaten_kota_id INTO v_origin_region
    FROM public.schools AS school_row WHERE school_row.id = v_candidate.school_id AND school_row.is_verified;
  ELSE
    SELECT club_row.kabupaten_kota_id INTO v_origin_region
    FROM public.clubs AS club_row WHERE club_row.id = v_candidate.club_id AND club_row.is_verified;
  END IF;
  IF v_origin_region IS NULL THEN RAISE EXCEPTION 'Verified organization not found'; END IF;

  IF v_event.tournament_scope = 'LOKAL_KABUPATEN'::public.tournament_scope
    AND v_origin_region IS DISTINCT FROM v_event.kabupaten_kota_id THEN
    RAISE EXCEPTION 'Organization is outside the local event region';
  END IF;
  IF v_event.tournament_scope = 'LINTAS_WILAYAH'::public.tournament_scope
    AND v_event.allowed_regency_ids IS NOT NULL
    AND NOT (v_origin_region = ANY(v_event.allowed_regency_ids)) THEN
    RAISE EXCEPTION 'Organization is outside the invited event regions';
  END IF;
  IF v_candidate.school_id IS NOT NULL
    AND v_event.tournament_scope IN ('LINTAS_WILAYAH'::public.tournament_scope, 'PROVINSI'::public.tournament_scope)
    AND v_origin_region IS DISTINCT FROM v_event.kabupaten_kota_id
    AND nullif(pg_catalog.btrim(p_cross_region_permit_url), '') IS NULL THEN
    RAISE EXCEPTION 'Guest school teams must attach a cross-region recommendation letter';
  END IF;

  SELECT count(*) INTO v_registered
  FROM public.event_teams AS team_row
  WHERE team_row.category_id = v_candidate.category_id
    AND team_row.status <> 'REJECTED'::public.event_team_status;
  IF v_registered >= v_category.max_teams THEN
    RAISE EXCEPTION 'Tournament category has no remaining team slots';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.event_teams AS team_row
    WHERE team_row.category_id = v_candidate.category_id
      AND team_row.status <> 'REJECTED'::public.event_team_status
      AND ((v_candidate.school_id IS NOT NULL AND team_row.school_id = v_candidate.school_id)
        OR (v_candidate.club_id IS NOT NULL AND team_row.club_id = v_candidate.club_id))
  ) THEN RAISE EXCEPTION 'Organization already has an active team in this category'; END IF;

  INSERT INTO public.event_teams (
    event_id, category_id, school_id, club_id, origin_regency_id,
    cross_region_permit_url, team_name, manager_user_id, manager_name, manager_phone,
    official_color_primary, official_color_secondary, status,
    registration_origin, registered_by, registration_state
  ) VALUES (
    v_candidate.event_id, v_candidate.category_id, v_candidate.school_id, v_candidate.club_id,
    v_origin_region, nullif(pg_catalog.btrim(p_cross_region_permit_url), ''),
    v_candidate.team_name, v_actor, pg_catalog.btrim(p_manager_name), pg_catalog.btrim(p_manager_phone),
    coalesce(p_official_color_primary, 'Merah'), coalesce(p_official_color_secondary, 'Putih'),
    'DRAFT'::public.event_team_status, 'ORGANIZER_INVITE', v_candidate.created_by, 'CONFIRMED'
  ) RETURNING id INTO v_team_id;

  UPDATE public.event_team_registration_candidates
  SET status = 'ACCEPTED', decided_at = pg_catalog.now(), accepted_team_id = v_team_id,
      manager_user_id = v_actor
  WHERE id = p_candidate_id;

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'status', 'ACCEPTED',
    'team_id', v_team_id,
    'registration_fee', v_category.registration_fee,
    'deposit_amount_due', pg_catalog.round(v_category.registration_fee * 0.50),
    'registration_deadline', v_category.registration_deadline,
    'slots_remaining', greatest(0, v_category.max_teams - v_registered - 1)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_tournament_registration_teams_rpc(
  p_entity_type text,
  p_entity_id uuid
)
RETURNS TABLE (
  team_id uuid,
  event_id uuid,
  event_name text,
  event_date date,
  category_id uuid,
  category_name text,
  team_name text,
  team_status text,
  is_approved boolean,
  screening_notes text,
  registration_state text,
  roster_count bigint,
  deposit_amount_due numeric,
  deposit_due_at timestamptz,
  deposit_status text,
  deposit_proof_path text,
  withdrawal_review_status text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
BEGIN
  IF v_actor IS NULL OR p_entity_type NOT IN ('school', 'club') OR p_entity_id IS NULL THEN
    RAISE EXCEPTION 'Organization manager authentication is required';
  END IF;
  IF afp_tournament_private.resolve_registration_manager_user(p_entity_type, p_entity_id, v_actor) IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'Organization not found or caller is not an active manager';
  END IF;

  RETURN QUERY
  SELECT team_row.id,
    team_row.event_id,
    event_row.name::text,
    coalesce(event_row.start_date, event_row.date),
    team_row.category_id,
    category_row.name::text,
    team_row.team_name::text,
    team_row.status::text,
    team_row.status = 'OFFICIALLY_APPROVED'::public.event_team_status,
    team_row.screening_notes,
    team_row.registration_state,
    (SELECT count(*) FROM public.event_team_rosters AS roster_row WHERE roster_row.team_id = team_row.id),
    team_row.deposit_amount_due,
    team_row.deposit_due_at,
    team_row.deposit_status,
    team_row.deposit_proof_path,
    withdrawal_row.status
  FROM public.event_teams AS team_row
  JOIN public.events AS event_row ON event_row.id = team_row.event_id
  JOIN public.event_categories AS category_row ON category_row.id = team_row.category_id
  LEFT JOIN public.event_team_withdrawal_reviews AS withdrawal_row ON withdrawal_row.team_id = team_row.id
  WHERE (p_entity_type = 'school' AND team_row.school_id = p_entity_id)
     OR (p_entity_type = 'club' AND team_row.club_id = p_entity_id)
  ORDER BY team_row.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_manager_tournament_team_rpc(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_result jsonb;
BEGIN
  SELECT pg_catalog.jsonb_build_object(
    'team_id', team_row.id,
    'event_id', team_row.event_id,
    'event_name', event_row.name,
    'event_date', coalesce(event_row.start_date, event_row.date),
    'event_location', event_row.location,
    'category_id', category_row.id,
    'category_name', category_row.name,
    'category_type', category_row.category_type,
    'min_players', category_row.min_players,
    'max_players', category_row.max_players,
    'max_officials', category_row.max_officials,
    'team_name', team_row.team_name,
    'team_status', team_row.status,
    'registration_state', team_row.registration_state,
    'registration_fee', team_row.registration_fee_snapshot,
    'deposit_amount_due', team_row.deposit_amount_due,
    'deposit_due_at', team_row.deposit_due_at,
    'deposit_status', team_row.deposit_status,
    'deposit_proof_path', team_row.deposit_proof_path,
    'screening_notes', team_row.screening_notes,
    'roster_locked', team_row.roster_locked
  ) INTO v_result
  FROM public.event_teams AS team_row
  JOIN public.events AS event_row ON event_row.id = team_row.event_id
  JOIN public.event_categories AS category_row ON category_row.id = team_row.category_id
  WHERE team_row.id = p_team_id AND team_row.manager_user_id = v_actor;
  IF v_actor IS NULL OR v_result IS NULL THEN RAISE EXCEPTION 'Team not found or manager is not authorized'; END IF;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_manager_tournament_roster_rpc(p_team_id uuid)
RETURNS TABLE (
  roster_id uuid,
  player_id uuid,
  full_name text,
  primary_position text,
  jersey_number integer,
  player_position text,
  is_captain boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.event_teams AS team_row
    WHERE team_row.id = p_team_id AND team_row.manager_user_id = v_actor
  ) THEN
    RAISE EXCEPTION 'Team not found or manager is not authorized';
  END IF;

  RETURN QUERY
  SELECT roster_row.id, player_row.id, player_row.full_name::text,
    player_row.primary_position::text, roster_row.jersey_number,
    roster_row.position::text, roster_row.is_captain
  FROM public.event_team_rosters AS roster_row
  JOIN public.players AS player_row ON player_row.id = roster_row.player_id
  WHERE roster_row.team_id = p_team_id
  ORDER BY roster_row.jersey_number;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_manager_team_roster_candidates_rpc(
  p_team_id uuid,
  p_search text DEFAULT NULL
)
RETURNS TABLE (id uuid, full_name text, primary_position text, age_eligible boolean)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_team public.event_teams%ROWTYPE;
  v_category public.event_categories%ROWTYPE;
  v_entity_type text;
  v_entity_id uuid;
BEGIN
  SELECT * INTO v_team
  FROM public.event_teams AS team_row
  WHERE team_row.id = p_team_id AND team_row.manager_user_id = v_actor;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found or manager is not authorized'; END IF;
  IF v_team.status NOT IN ('DRAFT'::public.event_team_status, 'NEEDS_REVISION'::public.event_team_status)
    OR v_team.roster_locked THEN
    RAISE EXCEPTION 'Team roster is not editable';
  END IF;
  SELECT * INTO v_category FROM public.event_categories AS category_row WHERE category_row.id = v_team.category_id;
  v_entity_type := CASE WHEN v_team.school_id IS NOT NULL THEN 'school' ELSE 'club' END;
  v_entity_id := coalesce(v_team.school_id, v_team.club_id);

  IF v_entity_type = 'school' THEN
    RETURN QUERY
    SELECT DISTINCT player_row.id, player_row.full_name::text, player_row.primary_position::text, true
    FROM public.player_academic_history AS history_row
    JOIN public.players AS player_row ON player_row.id = history_row.player_id
    WHERE history_row.school_id = v_entity_id
      AND history_row.is_current AND history_row.status = 'aktif'
      AND player_row.is_verified
      AND player_row.verification_status = 'verified'::public.player_verification_status
      AND (v_category.min_birth_date IS NULL OR player_row.date_of_birth >= v_category.min_birth_date)
      AND (v_category.max_birth_date IS NULL OR player_row.date_of_birth <= v_category.max_birth_date)
      AND (p_search IS NULL OR pg_catalog.strpos(pg_catalog.lower(player_row.full_name), pg_catalog.lower(pg_catalog.btrim(p_search))) > 0)
    ORDER BY player_row.full_name
    LIMIT 250;
  ELSE
    RETURN QUERY
    SELECT DISTINCT player_row.id, player_row.full_name::text, player_row.primary_position::text, true
    FROM public.player_club_affiliations AS affiliation_row
    JOIN public.players AS player_row ON player_row.id = affiliation_row.player_id
    WHERE affiliation_row.club_id = v_entity_id AND affiliation_row.is_active
      AND player_row.is_verified
      AND player_row.verification_status = 'verified'::public.player_verification_status
      AND (v_category.min_birth_date IS NULL OR player_row.date_of_birth >= v_category.min_birth_date)
      AND (v_category.max_birth_date IS NULL OR player_row.date_of_birth <= v_category.max_birth_date)
      AND (p_search IS NULL OR pg_catalog.strpos(pg_catalog.lower(player_row.full_name), pg_catalog.lower(pg_catalog.btrim(p_search))) > 0)
    ORDER BY player_row.full_name
    LIMIT 250;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_manager_tournament_roster_rpc(p_team_id uuid, p_roster jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_team public.event_teams%ROWTYPE;
  v_category public.event_categories%ROWTYPE;
  v_count integer;
  v_goalkeepers integer;
  v_captains integer;
  v_screening jsonb;
BEGIN
  IF v_actor IS NULL OR pg_catalog.jsonb_typeof(p_roster) <> 'array' THEN
    RAISE EXCEPTION 'Authentication and a JSON roster array are required';
  END IF;
  SELECT * INTO v_team FROM public.event_teams AS team_row WHERE team_row.id = p_team_id FOR UPDATE;
  IF NOT FOUND OR v_team.manager_user_id <> v_actor THEN RAISE EXCEPTION 'Team not found or manager is not authorized'; END IF;
  IF v_team.registration_state <> 'CONFIRMED'
    OR v_team.status NOT IN ('DRAFT'::public.event_team_status, 'NEEDS_REVISION'::public.event_team_status)
    OR v_team.roster_locked THEN
    RAISE EXCEPTION 'Team roster is not editable';
  END IF;
  SELECT * INTO v_category FROM public.event_categories AS category_row WHERE category_row.id = v_team.category_id;
  SELECT count(*) INTO v_count FROM pg_catalog.jsonb_array_elements(p_roster);
  IF v_count < greatest(v_category.min_players, 10) OR v_count > least(v_category.max_players, 14) THEN
    RAISE EXCEPTION 'Roster must contain between % and % players', greatest(v_category.min_players, 10), least(v_category.max_players, 14);
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_roster) AS entry(value)
    WHERE entry.value->>'player_id' IS NULL
      OR entry.value->>'position' NOT IN ('GK', 'ANKER', 'FLANK', 'PIVOT', 'ALL_ROUND')
      OR coalesce(entry.value->>'jersey_number', '') !~ '^[0-9]{1,2}$'
      OR (entry.value->>'jersey_number')::integer NOT BETWEEN 1 AND 99
  ) THEN RAISE EXCEPTION 'Roster contains an invalid player, position, or jersey number'; END IF;
  IF (SELECT count(DISTINCT value->>'player_id') FROM pg_catalog.jsonb_array_elements(p_roster)) <> v_count
    OR (SELECT count(DISTINCT (value->>'jersey_number')::integer) FROM pg_catalog.jsonb_array_elements(p_roster)) <> v_count THEN
    RAISE EXCEPTION 'Players and jersey numbers must be unique';
  END IF;
  SELECT count(*) INTO v_goalkeepers FROM pg_catalog.jsonb_array_elements(p_roster) AS entry(value) WHERE entry.value->>'position' = 'GK';
  SELECT count(*) INTO v_captains FROM pg_catalog.jsonb_array_elements(p_roster) AS entry(value) WHERE coalesce(entry.value->>'is_captain', 'false') = 'true';
  IF v_goalkeepers < 2 THEN RAISE EXCEPTION 'A futsal roster requires at least two goalkeepers'; END IF;
  IF v_captains <> 1 THEN RAISE EXCEPTION 'A futsal roster requires exactly one captain'; END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_roster) AS entry(value)
    LEFT JOIN public.players AS player_row ON player_row.id = (entry.value->>'player_id')::uuid
    WHERE player_row.id IS NULL OR NOT player_row.is_verified
      OR player_row.verification_status <> 'verified'::public.player_verification_status
      OR (v_category.min_birth_date IS NOT NULL AND player_row.date_of_birth < v_category.min_birth_date)
      OR (v_category.max_birth_date IS NOT NULL AND player_row.date_of_birth > v_category.max_birth_date)
      OR (v_team.school_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.player_academic_history AS history_row
        WHERE history_row.player_id = player_row.id AND history_row.school_id = v_team.school_id
          AND history_row.is_current AND history_row.status = 'aktif'
      ))
      OR (v_team.club_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.player_club_affiliations AS affiliation_row
        WHERE affiliation_row.player_id = player_row.id AND affiliation_row.club_id = v_team.club_id AND affiliation_row.is_active
      ))
  ) THEN RAISE EXCEPTION 'Roster contains a player who is unverified, age-ineligible, or not affiliated'; END IF;

  DELETE FROM public.event_team_rosters WHERE team_id = p_team_id;
  INSERT INTO public.event_team_rosters (team_id, player_id, jersey_number, position, is_captain)
  SELECT p_team_id, (entry.value->>'player_id')::uuid,
    (entry.value->>'jersey_number')::integer, entry.value->>'position',
    coalesce((entry.value->>'is_captain')::boolean, false)
  FROM pg_catalog.jsonb_array_elements(p_roster) AS entry(value);

  v_screening := public.validate_team_roster_screening(p_team_id);
  RETURN pg_catalog.jsonb_build_object('success', true, 'screening', v_screening);
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_team_deposit_proof_rpc(
  p_team_id uuid,
  p_amount numeric,
  p_proof_path text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_team public.event_teams%ROWTYPE;
  v_submission_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_team FROM public.event_teams AS team_row WHERE team_row.id = p_team_id FOR UPDATE;
  IF NOT FOUND OR v_team.manager_user_id <> v_actor THEN RAISE EXCEPTION 'Team not found or manager is not authorized'; END IF;
  IF v_team.registration_state <> 'CONFIRMED' OR v_team.status = 'REJECTED'::public.event_team_status THEN
    RAISE EXCEPTION 'Deposit can only be submitted for a confirmed team';
  END IF;
  IF v_team.deposit_amount_due IS NULL OR v_team.deposit_amount_due <= 0 OR p_amount <> v_team.deposit_amount_due THEN
    RAISE EXCEPTION 'Deposit amount must equal the confirmed amount of %', v_team.deposit_amount_due;
  END IF;
  IF v_team.deposit_due_at IS NOT NULL AND v_team.deposit_due_at < pg_catalog.now() THEN
    RAISE EXCEPTION 'Deposit deadline has passed';
  END IF;
  IF p_proof_path !~ ('^' || p_team_id::text || '/deposits/[A-Za-z0-9._-]+$') THEN
    RAISE EXCEPTION 'Invalid deposit proof path';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.event_team_deposit_submissions AS submission_row
    WHERE submission_row.team_id = p_team_id AND submission_row.status = 'PENDING_VERIFICATION'
  ) THEN RAISE EXCEPTION 'A deposit proof is already awaiting verification'; END IF;

  INSERT INTO public.event_team_deposit_submissions (team_id, amount, proof_path, uploaded_by)
  VALUES (p_team_id, p_amount, p_proof_path, v_actor)
  RETURNING id INTO v_submission_id;
  UPDATE public.event_teams
  SET deposit_status = 'PENDING_VERIFICATION', deposit_proof_path = p_proof_path,
      deposit_verified_at = NULL, deposit_verified_by = NULL, updated_at = pg_catalog.now()
  WHERE id = p_team_id;

  RETURN pg_catalog.jsonb_build_object('success', true, 'submission_id', v_submission_id, 'status', 'PENDING_VERIFICATION');
END;
$$;

CREATE OR REPLACE FUNCTION public.save_manager_tournament_officials_rpc(p_team_id uuid, p_officials jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_team public.event_teams%ROWTYPE;
  v_category public.event_categories%ROWTYPE;
  v_count integer;
BEGIN
  IF v_actor IS NULL OR pg_catalog.jsonb_typeof(p_officials) <> 'array' THEN
    RAISE EXCEPTION 'Authentication and a JSON officials array are required';
  END IF;
  SELECT * INTO v_team FROM public.event_teams AS team_row WHERE team_row.id = p_team_id FOR UPDATE;
  IF NOT FOUND OR v_team.manager_user_id <> v_actor THEN RAISE EXCEPTION 'Team not found or manager is not authorized'; END IF;
  IF v_team.status IN ('OFFICIALLY_APPROVED'::public.event_team_status, 'REJECTED'::public.event_team_status)
    OR v_team.roster_locked THEN
    RAISE EXCEPTION 'Team officials are not editable';
  END IF;
  SELECT * INTO v_category FROM public.event_categories AS category_row WHERE category_row.id = v_team.category_id;
  SELECT count(*) INTO v_count FROM pg_catalog.jsonb_array_elements(p_officials);
  IF v_count < 2 OR v_count > v_category.max_officials THEN
    RAISE EXCEPTION 'Officials must include at least two people and not exceed %', v_category.max_officials;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_officials) AS entry(value)
    WHERE entry.value->>'role' NOT IN ('HEAD_COACH', 'ASSISTANT_COACH', 'TEAM_MANAGER', 'MEDIC', 'KITMAN')
      OR nullif(pg_catalog.btrim(entry.value->>'full_name'), '') IS NULL
      OR nullif(pg_catalog.btrim(entry.value->>'phone'), '') IS NULL
  ) THEN RAISE EXCEPTION 'Officials contain an invalid role, name, or phone number'; END IF;
  IF (SELECT count(*) FROM pg_catalog.jsonb_array_elements(p_officials) WHERE value->>'role' = 'HEAD_COACH') <> 1
    OR (SELECT count(*) FROM pg_catalog.jsonb_array_elements(p_officials) WHERE value->>'role' = 'TEAM_MANAGER') <> 1 THEN
    RAISE EXCEPTION 'Exactly one head coach and one team manager are required';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_officials) AS entry(value)
    WHERE entry.value->>'role' = 'HEAD_COACH'
      AND (nullif(pg_catalog.btrim(entry.value->>'id_card_number'), '') IS NULL
        OR nullif(pg_catalog.btrim(entry.value->>'license_type'), '') IS NULL
        OR nullif(pg_catalog.btrim(entry.value->>'license_number'), '') IS NULL)
  ) THEN RAISE EXCEPTION 'Head coach identity and license details are required'; END IF;

  DELETE FROM public.event_team_officials WHERE team_id = p_team_id;
  INSERT INTO public.event_team_officials (
    team_id, role, full_name, phone, id_card_number, license_type, license_number
  )
  SELECT p_team_id, entry.value->>'role', pg_catalog.btrim(entry.value->>'full_name'),
    pg_catalog.btrim(entry.value->>'phone'), nullif(pg_catalog.btrim(entry.value->>'id_card_number'), ''),
    nullif(pg_catalog.btrim(entry.value->>'license_type'), ''), nullif(pg_catalog.btrim(entry.value->>'license_number'), '')
  FROM pg_catalog.jsonb_array_elements(p_officials) AS entry(value);

  RETURN pg_catalog.jsonb_build_object('success', true, 'official_count', v_count);
END;
$$;

CREATE OR REPLACE FUNCTION public.review_team_deposit_rpc(
  p_team_id uuid,
  p_submission_id uuid,
  p_approved boolean,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_team public.event_teams%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_submission public.event_team_deposit_submissions%ROWTYPE;
  v_next_status text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_team FROM public.event_teams AS team_row WHERE team_row.id = p_team_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found'; END IF;
  SELECT * INTO v_event FROM public.events AS event_row WHERE event_row.id = v_team.event_id;
  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR (public.has_role(v_actor, 'admin_kab_kota'::public.app_role) AND public.is_same_region(v_event.kabupaten_kota_id, v_actor))
    OR (public.has_role(v_actor, 'panitia'::public.app_role)
      AND (v_event.created_by = v_actor OR v_event.organizer_user_id = v_actor))
  ) THEN RAISE EXCEPTION 'Only administrators or the event organizer may review deposit proofs'; END IF;
  IF v_team.registration_state <> 'CONFIRMED' OR v_team.status = 'REJECTED'::public.event_team_status THEN
    RAISE EXCEPTION 'Withdrawn or inactive teams cannot receive deposit approval';
  END IF;

  SELECT * INTO v_submission
  FROM public.event_team_deposit_submissions AS submission_row
  WHERE submission_row.id = p_submission_id AND submission_row.team_id = p_team_id
  FOR UPDATE;
  IF NOT FOUND OR v_submission.status <> 'PENDING_VERIFICATION' THEN
    RAISE EXCEPTION 'Pending deposit submission not found';
  END IF;
  IF v_submission.amount <> v_team.deposit_amount_due THEN RAISE EXCEPTION 'Submitted deposit amount differs from confirmed due'; END IF;
  v_next_status := CASE WHEN p_approved THEN 'VERIFIED' ELSE 'REJECTED' END;

  UPDATE public.event_team_deposit_submissions
  SET status = v_next_status, reviewed_by = v_actor, reviewed_at = pg_catalog.now(), review_notes = p_notes
  WHERE id = p_submission_id;
  UPDATE public.event_teams
  SET deposit_status = v_next_status,
      deposit_verified_at = CASE WHEN p_approved THEN pg_catalog.now() ELSE NULL END,
      deposit_verified_by = CASE WHEN p_approved THEN v_actor ELSE NULL END,
      updated_at = pg_catalog.now()
  WHERE id = p_team_id;

  RETURN pg_catalog.jsonb_build_object('success', true, 'team_id', p_team_id, 'deposit_status', v_next_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.withdraw_tournament_team_rpc(p_team_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_team public.event_teams%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR nullif(pg_catalog.btrim(p_reason), '') IS NULL THEN
    RAISE EXCEPTION 'Authentication and withdrawal reason are required';
  END IF;
  SELECT * INTO v_team FROM public.event_teams AS team_row WHERE team_row.id = p_team_id FOR UPDATE;
  IF NOT FOUND OR v_team.manager_user_id <> v_actor THEN RAISE EXCEPTION 'Team not found or manager is not authorized'; END IF;
  IF v_team.registration_state <> 'CONFIRMED' OR v_team.status = 'REJECTED'::public.event_team_status THEN
    RAISE EXCEPTION 'Team is not an active registration';
  END IF;

  UPDATE public.event_team_deposit_submissions
  SET status = 'CANCELLED', review_notes = 'Bukti dibatalkan karena tim melakukan withdrawal.'
  WHERE team_id = p_team_id AND status = 'PENDING_VERIFICATION';

  UPDATE public.event_teams
  SET registration_state = 'WITHDRAWN', status = 'REJECTED'::public.event_team_status,
      withdrawn_at = pg_catalog.now(), withdrawn_by = v_actor,
      withdrawal_reason = pg_catalog.btrim(p_reason), roster_locked = false, updated_at = pg_catalog.now()
  WHERE id = p_team_id;

  IF v_team.deposit_status = 'VERIFIED' AND v_team.deposit_amount_due > 0 THEN
    INSERT INTO public.event_team_withdrawal_reviews (team_id, amount)
    VALUES (p_team_id, v_team.deposit_amount_due)
    ON CONFLICT (team_id) DO NOTHING;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'registration_state', 'WITHDRAWN',
    'deposit_resolution_required', v_team.deposit_status = 'VERIFIED' AND v_team.deposit_amount_due > 0
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_tournament_withdrawal_deposit_rpc(
  p_team_id uuid,
  p_decision text,
  p_notes text DEFAULT NULL,
  p_refund_reference text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_team public.event_teams%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_resolution public.event_team_withdrawal_reviews%ROWTYPE;
  v_status text;
BEGIN
  IF v_actor IS NULL OR p_decision NOT IN ('RETAINED', 'REFUND_COMPLETED') THEN
    RAISE EXCEPTION 'A valid withdrawal deposit decision is required';
  END IF;
  SELECT * INTO v_team FROM public.event_teams AS team_row WHERE team_row.id = p_team_id FOR UPDATE;
  IF NOT FOUND OR v_team.registration_state <> 'WITHDRAWN' THEN RAISE EXCEPTION 'Withdrawn team not found'; END IF;
  SELECT * INTO v_event FROM public.events AS event_row WHERE event_row.id = v_team.event_id;
  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR (public.has_role(v_actor, 'admin_kab_kota'::public.app_role) AND public.is_same_region(v_event.kabupaten_kota_id, v_actor))
    OR (public.has_role(v_actor, 'panitia'::public.app_role)
      AND (v_event.created_by = v_actor OR v_event.organizer_user_id = v_actor))
  ) THEN RAISE EXCEPTION 'Only event administrators may resolve a withdrawal deposit'; END IF;
  IF p_decision = 'REFUND_COMPLETED' AND nullif(pg_catalog.btrim(p_refund_reference), '') IS NULL THEN
    RAISE EXCEPTION 'Refund reference is required to record a completed refund';
  END IF;

  SELECT * INTO v_resolution
  FROM public.event_team_withdrawal_reviews AS review_row
  WHERE review_row.team_id = p_team_id
  FOR UPDATE;
  IF NOT FOUND OR v_resolution.status <> 'PENDING_DECISION' THEN
    RAISE EXCEPTION 'Pending withdrawal deposit decision not found';
  END IF;
  v_status := p_decision;
  UPDATE public.event_team_withdrawal_reviews
  SET status = v_status, resolved_by = v_actor, resolved_at = pg_catalog.now(),
      resolution_notes = p_notes, refund_reference = nullif(pg_catalog.btrim(p_refund_reference), '')
  WHERE team_id = p_team_id;
  RETURN pg_catalog.jsonb_build_object('success', true, 'status', v_status, 'team_id', p_team_id);
END;
$$;

DROP POLICY IF EXISTS "Team actors and event administrators read teams" ON public.event_teams;
CREATE POLICY "Team actors and assigned event administrators read teams"
  ON public.event_teams FOR SELECT TO authenticated
  USING (
    manager_user_id = (SELECT auth.uid())
    OR status = 'OFFICIALLY_APPROVED'::public.event_team_status
    OR public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.events AS event_row
      WHERE event_row.id = event_teams.event_id
        AND (
          (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid())))
          OR (public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
            AND (event_row.created_by = (SELECT auth.uid()) OR event_row.organizer_user_id = (SELECT auth.uid())))
        )
    )
  );

REVOKE INSERT, UPDATE ON TABLE public.event_teams FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.event_team_rosters FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.event_team_officials FROM authenticated;
REVOKE UPDATE (
  registration_state, registration_origin, registered_by, registration_fee_snapshot,
  registration_deadline_snapshot, deposit_amount_due, deposit_due_at, deposit_status,
  deposit_proof_path, deposit_verified_at, deposit_verified_by, withdrawn_at,
  withdrawn_by, withdrawal_reason
) ON TABLE public.event_teams FROM authenticated;

REVOKE ALL ON FUNCTION public.create_tournament_registration_candidate_rpc(uuid, uuid, uuid, uuid, varchar) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_my_tournament_registration_candidates_rpc(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.respond_tournament_registration_candidate_rpc(uuid, boolean, varchar, varchar, varchar, varchar, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_my_tournament_registration_teams_rpc(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_manager_tournament_team_rpc(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_manager_tournament_roster_rpc(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_manager_team_roster_candidates_rpc(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_manager_tournament_roster_rpc(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_manager_tournament_officials_rpc(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.submit_team_deposit_proof_rpc(uuid, numeric, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.review_team_deposit_rpc(uuid, uuid, boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.withdraw_tournament_team_rpc(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.resolve_tournament_withdrawal_deposit_rpc(uuid, text, text, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_tournament_registration_candidate_rpc(uuid, uuid, uuid, uuid, varchar) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_tournament_registration_candidates_rpc(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_tournament_registration_candidate_rpc(uuid, boolean, varchar, varchar, varchar, varchar, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_tournament_registration_teams_rpc(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_manager_tournament_team_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_manager_tournament_roster_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_manager_team_roster_candidates_rpc(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_manager_tournament_roster_rpc(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_manager_tournament_officials_rpc(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_team_deposit_proof_rpc(uuid, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_team_deposit_rpc(uuid, uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.withdraw_tournament_team_rpc(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_tournament_withdrawal_deposit_rpc(uuid, text, text, text) TO authenticated;

COMMIT;