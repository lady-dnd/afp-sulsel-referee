-- DRAFT OFFLINE: approval and staging verification required before use.
-- Depends on tournament entry (0024), player identity (0022), event organizer link (0037), and 0039.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.event_categories') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.event_team_rosters') IS NULL
    OR to_regclass('public.event_team_officials') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL
    OR to_regclass('public.player_verification_documents') IS NULL
    OR to_regtype('public.event_team_status') IS NULL
    OR to_regtype('public.roster_player_status') IS NULL
    OR to_regtype('public.app_role') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required screening, player, region, or authorization objects are missing';
  END IF;

  IF EXISTS (
    SELECT required.table_name, required.column_name
    FROM (VALUES
      ('events', 'created_by'), ('events', 'organizer_user_id'), ('events', 'kabupaten_kota_id'),
      ('event_categories', 'min_players'), ('event_categories', 'max_players'),
      ('event_teams', 'event_id'), ('event_teams', 'category_id'), ('event_teams', 'status'),
      ('event_teams', 'payment_status'), ('event_teams', 'payment_proof_url'),
      ('event_teams', 'roster_locked'),
      ('event_team_rosters', 'id'), ('event_team_rosters', 'team_id'), ('event_team_rosters', 'player_id'),
      ('event_team_rosters', 'jersey_number'), ('event_team_rosters', 'position'),
      ('event_team_rosters', 'is_captain'), ('event_team_rosters', 'screening_status'),
      ('event_team_rosters', 'screening_reason'),
      ('event_team_officials', 'team_id'), ('players', 'date_of_birth'),
      ('players', 'id'), ('players', 'full_name'), ('players', 'nisn'), ('players', 'barcode_value'),
      ('players', 'primary_position'), ('players', 'verification_status'), ('players', 'photo_url'),
      ('profiles', 'id'), ('kabupaten_kota', 'id'),
      ('player_verification_documents', 'player_id'), ('player_verification_documents', 'file_url'),
      ('player_verification_documents', 'id'), ('player_verification_documents', 'document_type'),
      ('player_verification_documents', 'document_number'), ('player_verification_documents', 'is_valid'),
      ('player_verification_documents', 'notes'), ('player_verification_documents', 'created_at'),
      ('player_academic_history', 'player_id'), ('player_academic_history', 'tier'),
      ('player_academic_history', 'institution_name'), ('player_academic_history', 'student_id_number'),
      ('player_academic_history', 'is_current'), ('player_academic_history', 'year_start')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required screening desk columns are missing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'event_teams'
      AND column_name IN ('payment_status', 'roster_locked', 'payment_proof_url')
    GROUP BY table_name
    HAVING pg_catalog.count(*) <> 3
  ) THEN
    RAISE EXCEPTION 'Preflight failed: migration 0039 payment and roster-lock columns are incomplete';
  END IF;
END;
$$;

ALTER TABLE public.event_teams
  ADD COLUMN IF NOT EXISTS payment_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS payment_verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payment_notes text,
  ADD COLUMN IF NOT EXISTS roster_locked_at timestamptz,
  ADD COLUMN IF NOT EXISTS roster_locked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS screening_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS screening_verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.can_review_tournament_player(p_player_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.event_team_rosters AS roster_row
      JOIN public.event_teams AS team_row ON team_row.id = roster_row.team_id
      JOIN public.events AS event_row ON event_row.id = team_row.event_id
      WHERE roster_row.player_id = p_player_id
        AND (
          public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
          )
          OR (
            public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
            AND (event_row.created_by = (SELECT auth.uid())
              OR event_row.organizer_user_id = (SELECT auth.uid()))
          )
        )
    );
$$;
REVOKE ALL ON FUNCTION public.can_review_tournament_player(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_review_tournament_player(uuid) TO authenticated;

DROP POLICY IF EXISTS "Event officials inspect roster player documents" ON public.player_verification_documents;
CREATE POLICY "Event officials inspect roster player documents"
  ON public.player_verification_documents FOR SELECT TO authenticated
  USING (public.can_review_tournament_player(player_id));

DROP POLICY IF EXISTS "Event officials read roster player files" ON storage.objects;
CREATE POLICY "Event officials read roster player files"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'player-verification'
    AND public.can_review_tournament_player(((storage.foldername(name))[1])::uuid)
  );

CREATE OR REPLACE FUNCTION public.get_team_screening_details_rpc(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_event public.events%ROWTYPE;
  v_roster jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT event_row.* INTO v_event
  FROM public.events AS event_row
  JOIN public.event_teams AS team_row ON team_row.event_id = event_row.id
  WHERE team_row.id = p_team_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found'; END IF;
  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR (
      public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_event.kabupaten_kota_id, v_actor)
    )
    OR (
      public.has_role(v_actor, 'panitia'::public.app_role)
      AND (v_event.created_by = v_actor OR v_event.organizer_user_id = v_actor)
    )
  ) THEN RAISE EXCEPTION 'Not authorized to inspect this team'; END IF;

  SELECT coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', roster_row.id,
        'team_id', roster_row.team_id,
        'player_id', roster_row.player_id,
        'jersey_number', roster_row.jersey_number,
        'position', roster_row.position,
        'is_captain', roster_row.is_captain,
        'screening_status', roster_row.screening_status,
        'screening_reason', roster_row.screening_reason,
        'player', pg_catalog.jsonb_build_object(
          'id', player_row.id,
          'full_name', player_row.full_name,
          'date_of_birth', player_row.date_of_birth,
          'age_years', pg_catalog.date_part('year', pg_catalog.age(CURRENT_DATE, player_row.date_of_birth))::integer,
          'photo_url', player_row.photo_url,
          'barcode_value', player_row.barcode_value,
          'nisn', player_row.nisn,
          'primary_position', player_row.primary_position,
          'verification_status', player_row.verification_status
        ),
        'documents', coalesce((
          SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'id', document_row.id,
            'document_type', document_row.document_type,
            'document_number', document_row.document_number,
            'file_url', document_row.file_url,
            'is_valid', document_row.is_valid,
            'notes', document_row.notes
          ) ORDER BY document_row.created_at DESC)
          FROM public.player_verification_documents AS document_row
          WHERE document_row.player_id = player_row.id
        ), '[]'::jsonb),
        'academic_history', coalesce((
          SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'tier', history_row.tier,
            'institution_name', history_row.institution_name,
            'student_id_number', history_row.student_id_number,
            'is_current', history_row.is_current,
            'status', history_row.status
          ) ORDER BY history_row.year_start DESC)
          FROM public.player_academic_history AS history_row
          WHERE history_row.player_id = player_row.id
        ), '[]'::jsonb)
      ) ORDER BY roster_row.jersey_number
    ), '[]'::jsonb
  ) INTO v_roster
  FROM public.event_team_rosters AS roster_row
  JOIN public.players AS player_row ON player_row.id = roster_row.player_id
  WHERE roster_row.team_id = p_team_id;

  RETURN pg_catalog.jsonb_build_object('roster', v_roster);
END;
$$;

DROP POLICY IF EXISTS "Frozen roster rejects inserts" ON public.event_team_rosters;
CREATE POLICY "Frozen roster rejects inserts"
  ON public.event_team_rosters AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    NOT EXISTS (
      SELECT 1 FROM public.event_teams AS team_row
      WHERE team_row.id = event_team_rosters.team_id AND team_row.roster_locked
    )
  );

DROP POLICY IF EXISTS "Frozen roster rejects updates" ON public.event_team_rosters;
CREATE POLICY "Frozen roster rejects updates"
  ON public.event_team_rosters AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (
    NOT EXISTS (
      SELECT 1 FROM public.event_teams AS team_row
      WHERE team_row.id = event_team_rosters.team_id AND team_row.roster_locked
    )
  )
  WITH CHECK (
    NOT EXISTS (
      SELECT 1 FROM public.event_teams AS team_row
      WHERE team_row.id = event_team_rosters.team_id AND team_row.roster_locked
    )
  );

DROP POLICY IF EXISTS "Frozen roster rejects deletes" ON public.event_team_rosters;
CREATE POLICY "Frozen roster rejects deletes"
  ON public.event_team_rosters AS RESTRICTIVE FOR DELETE TO authenticated
  USING (
    NOT EXISTS (
      SELECT 1 FROM public.event_teams AS team_row
      WHERE team_row.id = event_team_rosters.team_id AND team_row.roster_locked
    )
  );

DROP POLICY IF EXISTS "Event organizers read team official details" ON public.event_team_officials;
CREATE POLICY "Event organizers read team official details"
  ON public.event_team_officials FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.event_teams AS team_row
      JOIN public.events AS event_row ON event_row.id = team_row.event_id
      WHERE team_row.id = event_team_officials.team_id
        AND public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
        AND (event_row.created_by = (SELECT auth.uid())
          OR event_row.organizer_user_id = (SELECT auth.uid()))
    )
  );

CREATE OR REPLACE FUNCTION public.verify_team_payment_rpc(
  p_team_id uuid,
  p_payment_status varchar,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_team public.event_teams%ROWTYPE;
  v_event public.events%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_payment_status NOT IN ('PAID', 'WAIVED', 'UNPAID', 'PENDING_VERIFICATION') THEN
    RAISE EXCEPTION 'Invalid payment status';
  END IF;

  SELECT * INTO v_team FROM public.event_teams WHERE id = p_team_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found'; END IF;
  SELECT * INTO v_event FROM public.events WHERE id = v_team.event_id;

  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR (
      public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_event.kabupaten_kota_id, v_actor)
    )
    OR (
      public.has_role(v_actor, 'panitia'::public.app_role)
      AND (v_event.created_by = v_actor OR v_event.organizer_user_id = v_actor)
    )
  ) THEN RAISE EXCEPTION 'Not authorized to verify this event payment'; END IF;

  IF v_team.roster_locked AND p_payment_status NOT IN ('PAID', 'WAIVED') THEN
    RAISE EXCEPTION 'Unlock the official roster before changing a confirmed payment';
  END IF;

  UPDATE public.event_teams
  SET payment_status = p_payment_status,
      payment_notes = p_notes,
      payment_verified_at = CASE WHEN p_payment_status IN ('PAID', 'WAIVED') THEN pg_catalog.now() ELSE NULL END,
      payment_verified_by = CASE WHEN p_payment_status IN ('PAID', 'WAIVED') THEN v_actor ELSE NULL END,
      updated_at = pg_catalog.now()
  WHERE id = p_team_id;

  RETURN pg_catalog.jsonb_build_object(
    'success', true, 'team_id', p_team_id, 'payment_status', p_payment_status
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_team_screening_rpc(
  p_team_id uuid,
  p_status varchar,
  p_notes text DEFAULT NULL,
  p_player_verdicts jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_team public.event_teams%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_category public.event_categories%ROWTYPE;
  v_verdict_count integer;
  v_player_count integer;
  v_goalkeeper_count integer;
  v_captain_count integer;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_status NOT IN ('OFFICIALLY_APPROVED', 'NEEDS_REVISION', 'REJECTED') THEN
    RAISE EXCEPTION 'Invalid screening status';
  END IF;
  IF pg_catalog.jsonb_typeof(p_player_verdicts) <> 'array' THEN
    RAISE EXCEPTION 'Player verdicts must be a JSON array';
  END IF;

  SELECT * INTO v_team FROM public.event_teams WHERE id = p_team_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found'; END IF;
  SELECT * INTO v_event FROM public.events WHERE id = v_team.event_id;
  SELECT * INTO v_category FROM public.event_categories WHERE id = v_team.category_id;

  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR (
      public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_event.kabupaten_kota_id, v_actor)
    )
    OR (
      public.has_role(v_actor, 'panitia'::public.app_role)
      AND (v_event.created_by = v_actor OR v_event.organizer_user_id = v_actor)
    )
  ) THEN RAISE EXCEPTION 'Not authorized to verify this team'; END IF;
  IF v_team.roster_locked THEN
    RAISE EXCEPTION 'Unlock the official roster before changing screening decisions';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_player_verdicts) AS verdict(value)
    WHERE verdict.value->>'roster_id' IS NULL
      OR verdict.value->>'screening_status' NOT IN (
        'ELIGIBLE', 'AGE_INVALID', 'AFFILIATION_INVALID', 'DUAL_REPRESENTATION', 'DOCUMENT_UNVERIFIED', 'SUSPENDED'
      )
  ) THEN RAISE EXCEPTION 'A player verdict contains an invalid roster id or status'; END IF;
  SELECT pg_catalog.count(*) INTO v_verdict_count
  FROM pg_catalog.jsonb_array_elements(p_player_verdicts);
  IF (SELECT pg_catalog.count(DISTINCT value->>'roster_id')
      FROM pg_catalog.jsonb_array_elements(p_player_verdicts)) <> v_verdict_count THEN
    RAISE EXCEPTION 'Duplicate player verdicts are not allowed';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_player_verdicts) AS verdict(value)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.event_team_rosters AS roster_row
      WHERE roster_row.id = (verdict.value->>'roster_id')::uuid
        AND roster_row.team_id = p_team_id
    )
  ) THEN RAISE EXCEPTION 'A player verdict references a roster row outside this team'; END IF;

  UPDATE public.event_team_rosters AS roster_row
  SET screening_status = (verdict.value->>'screening_status')::public.roster_player_status,
      screening_reason = nullif(verdict.value->>'screening_reason', '')
  FROM pg_catalog.jsonb_array_elements(p_player_verdicts) AS verdict(value)
  WHERE roster_row.id = (verdict.value->>'roster_id')::uuid
    AND roster_row.team_id = p_team_id;

  IF p_status = 'OFFICIALLY_APPROVED' THEN
    SELECT pg_catalog.count(*) INTO v_player_count
    FROM public.event_team_rosters WHERE team_id = p_team_id;
    SELECT pg_catalog.count(*) INTO v_goalkeeper_count
    FROM public.event_team_rosters
    WHERE team_id = p_team_id AND position = 'GK';
    SELECT pg_catalog.count(*) INTO v_captain_count
    FROM public.event_team_rosters
    WHERE team_id = p_team_id AND is_captain;

    IF v_player_count < greatest(v_category.min_players, 10)
      OR v_player_count > least(v_category.max_players, 14)
      OR v_goalkeeper_count < 2 OR v_captain_count <> 1
      OR EXISTS (
        SELECT 1 FROM public.event_team_rosters
        WHERE team_id = p_team_id AND screening_status <> 'ELIGIBLE'::public.roster_player_status
      )
      OR EXISTS (
        SELECT 1 FROM public.event_team_rosters
        WHERE team_id = p_team_id
        GROUP BY jersey_number HAVING pg_catalog.count(*) > 1
      ) THEN
      RAISE EXCEPTION 'Roster belum memenuhi kuota, komposisi, nomor punggung, atau verdict kelayakan';
    END IF;
  END IF;

  UPDATE public.event_teams
  SET status = p_status::public.event_team_status,
      screening_notes = p_notes,
      screening_verified_at = pg_catalog.now(),
      screening_verified_by = v_actor,
      updated_at = pg_catalog.now()
  WHERE id = p_team_id;

  RETURN pg_catalog.jsonb_build_object(
    'success', true, 'team_id', p_team_id, 'status', p_status
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.lock_team_roster_rpc(
  p_team_id uuid,
  p_locked boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_team public.event_teams%ROWTYPE;
  v_event public.events%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_locked IS NULL THEN RAISE EXCEPTION 'Lock state is required'; END IF;
  SELECT * INTO v_team FROM public.event_teams WHERE id = p_team_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found'; END IF;
  SELECT * INTO v_event FROM public.events WHERE id = v_team.event_id;

  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR (
      public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_event.kabupaten_kota_id, v_actor)
    )
    OR (
      public.has_role(v_actor, 'panitia'::public.app_role)
      AND (v_event.created_by = v_actor OR v_event.organizer_user_id = v_actor)
    )
  ) THEN RAISE EXCEPTION 'Not authorized to lock this team roster'; END IF;

  IF p_locked AND (
    v_team.payment_status NOT IN ('PAID', 'WAIVED')
    OR v_team.status NOT IN ('OFFICIALLY_APPROVED', 'SCREENING_PASSED')
  ) THEN
    RAISE EXCEPTION 'Gagal mengunci: Tim wajib melunasi pembayaran dan disahkan keabsahannya sebelum Roster Freeze';
  END IF;

  UPDATE public.event_teams
  SET roster_locked = p_locked,
      roster_locked_at = CASE WHEN p_locked THEN pg_catalog.now() ELSE NULL END,
      roster_locked_by = CASE WHEN p_locked THEN v_actor ELSE NULL END,
      updated_at = pg_catalog.now()
  WHERE id = p_team_id;

  RETURN pg_catalog.jsonb_build_object(
    'success', true, 'team_id', p_team_id, 'roster_locked', p_locked
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_event_screening_stats_rpc(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_event public.events%ROWTYPE;
  v_stats jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR (
      public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_event.kabupaten_kota_id, v_actor)
    )
    OR (
      public.has_role(v_actor, 'panitia'::public.app_role)
      AND (v_event.created_by = v_actor OR v_event.organizer_user_id = v_actor)
    )
  ) THEN RAISE EXCEPTION 'Not authorized to view event screening stats'; END IF;

  SELECT pg_catalog.jsonb_build_object(
    'total_teams', pg_catalog.count(*),
    'pending_screening', pg_catalog.count(*) FILTER (WHERE team_row.status = 'SUBMITTED'::public.event_team_status),
    'needs_revision', pg_catalog.count(*) FILTER (WHERE team_row.status = 'NEEDS_REVISION'::public.event_team_status),
    'approved_teams', pg_catalog.count(*) FILTER (WHERE team_row.status = 'OFFICIALLY_APPROVED'::public.event_team_status),
    'paid_teams', pg_catalog.count(*) FILTER (WHERE team_row.payment_status IN ('PAID', 'WAIVED')),
    'unpaid_teams', pg_catalog.count(*) FILTER (WHERE team_row.payment_status IN ('UNPAID', 'PENDING_VERIFICATION')),
    'locked_teams', pg_catalog.count(*) FILTER (WHERE team_row.roster_locked)
  ) INTO v_stats
  FROM public.event_teams AS team_row
  WHERE team_row.event_id = p_event_id;

  RETURN v_stats;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_team_payment_rpc(uuid, varchar, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.verify_team_screening_rpc(uuid, varchar, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lock_team_roster_rpc(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_event_screening_stats_rpc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_team_screening_details_rpc(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_team_payment_rpc(uuid, varchar, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_team_screening_rpc(uuid, varchar, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lock_team_roster_rpc(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_event_screening_stats_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_team_screening_details_rpc(uuid) TO authenticated;

COMMIT;