-- DRAFT OFFLINE: approval and staging verification required before use.
-- Depends on 0022 player identity, 0024 tournament tables, and 0037 events.organizer_user_id.
-- Adds public category configuration and aggregate availability without exposing team rows.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.event_categories') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.event_team_rosters') IS NULL
    OR to_regclass('public.player_academic_history') IS NULL
    OR to_regclass('public.player_club_affiliations') IS NULL
    OR to_regtype('public.app_role') IS NULL
    OR to_regtype('public.tournament_category_type') IS NULL
    OR to_regtype('public.event_team_status') IS NULL
    OR to_regtype('public.player_verification_status') IS NULL
    OR to_regtype('public.roster_player_status') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_admin(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL
    OR to_regprocedure('public.validate_team_roster_screening(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: tournament category tables, types, or authorization helpers are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'events'
      AND column_name = 'organizer_user_id'
      AND data_type = 'uuid'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: apply and verify 0037 before category management';
  END IF;

  IF EXISTS (
    SELECT required.table_name, required.column_name
    FROM (VALUES
      ('events', 'id'), ('events', 'created_by'), ('events', 'kabupaten_kota_id'),
      ('events', 'organizer_user_id'),
      ('event_categories', 'id'), ('event_categories', 'event_id'),
      ('event_categories', 'category_type'), ('event_categories', 'name'),
      ('event_categories', 'gender'), ('event_categories', 'min_birth_date'),
      ('event_categories', 'max_birth_date'), ('event_categories', 'min_players'),
      ('event_categories', 'max_players'), ('event_categories', 'max_officials'),
      ('event_categories', 'max_teams'), ('event_categories', 'registration_deadline'),
      ('event_categories', 'is_active'), ('event_categories', 'created_at'),
      ('event_teams', 'id'), ('event_teams', 'event_id'),
      ('event_teams', 'category_id'), ('event_teams', 'status'),
      ('kabupaten_kota', 'id')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required tournament category columns are missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns AS actual
    JOIN (VALUES
      ('registration_fee', 'numeric', 12, 2, true, true),
      ('match_duration_minutes', 'integer', NULL, NULL, true, true),
      ('extra_time_minutes', 'integer', NULL, NULL, true, true),
      ('break_duration_minutes', 'integer', NULL, NULL, true, true),
      ('yellow_card_fine', 'numeric', 10, 2, true, true),
      ('red_card_fine', 'numeric', 10, 2, true, true),
      ('description', 'text', NULL, NULL, false, false)
    ) AS expected(column_name, data_type, numeric_precision, numeric_scale, must_be_not_null, must_have_default)
      ON expected.column_name = actual.column_name
    WHERE actual.table_schema = 'public'
      AND actual.table_name = 'event_categories'
      AND (
        actual.data_type <> expected.data_type
        OR (expected.numeric_precision IS NOT NULL AND actual.numeric_precision <> expected.numeric_precision)
        OR (expected.numeric_scale IS NOT NULL AND actual.numeric_scale <> expected.numeric_scale)
        OR (expected.must_be_not_null AND actual.is_nullable <> 'NO')
        OR (expected.must_have_default AND actual.column_default IS NULL)
      )
  ) THEN
    RAISE EXCEPTION 'Preflight failed: an existing event category configuration column has an unexpected type or default';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policy AS policy_row
    WHERE policy_row.polrelid = 'public.event_categories'::regclass
      AND policy_row.polname NOT IN (
        'Categories are public to read',
        'Event organizers manage categories',
        'Event categories are publicly readable',
        'Event managers insert categories',
        'Event managers update categories',
        'Event managers delete categories'
      )
  ) THEN
    RAISE EXCEPTION 'Preflight failed: unexpected event_categories RLS policies need manual review';
  END IF;
END;
$$;

ALTER TABLE public.event_categories
  ADD COLUMN IF NOT EXISTS registration_fee numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS match_duration_minutes integer NOT NULL DEFAULT 40,
  ADD COLUMN IF NOT EXISTS extra_time_minutes integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS break_duration_minutes integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS yellow_card_fine numeric(10,2) NOT NULL DEFAULT 25000,
  ADD COLUMN IF NOT EXISTS red_card_fine numeric(10,2) NOT NULL DEFAULT 50000,
  ADD COLUMN IF NOT EXISTS description text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.event_categories'::regclass
      AND conname = 'event_categories_registration_fee_nonnegative'
  ) THEN
    ALTER TABLE public.event_categories
      ADD CONSTRAINT event_categories_registration_fee_nonnegative
      CHECK (registration_fee >= 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.event_categories'::regclass
      AND conname = 'event_categories_match_duration_positive'
  ) THEN
    ALTER TABLE public.event_categories
      ADD CONSTRAINT event_categories_match_duration_positive
      CHECK (match_duration_minutes > 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.event_categories'::regclass
      AND conname = 'event_categories_extra_time_nonnegative'
  ) THEN
    ALTER TABLE public.event_categories
      ADD CONSTRAINT event_categories_extra_time_nonnegative
      CHECK (extra_time_minutes >= 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.event_categories'::regclass
      AND conname = 'event_categories_break_duration_nonnegative'
  ) THEN
    ALTER TABLE public.event_categories
      ADD CONSTRAINT event_categories_break_duration_nonnegative
      CHECK (break_duration_minutes >= 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.event_categories'::regclass
      AND conname = 'event_categories_yellow_card_fine_nonnegative'
  ) THEN
    ALTER TABLE public.event_categories
      ADD CONSTRAINT event_categories_yellow_card_fine_nonnegative
      CHECK (yellow_card_fine >= 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.event_categories'::regclass
      AND conname = 'event_categories_red_card_fine_nonnegative'
  ) THEN
    ALTER TABLE public.event_categories
      ADD CONSTRAINT event_categories_red_card_fine_nonnegative
      CHECK (red_card_fine >= 0) NOT VALID;
  END IF;
END;
$$;

ALTER TABLE public.event_categories
  VALIDATE CONSTRAINT event_categories_registration_fee_nonnegative;
ALTER TABLE public.event_categories
  VALIDATE CONSTRAINT event_categories_match_duration_positive;
ALTER TABLE public.event_categories
  VALIDATE CONSTRAINT event_categories_extra_time_nonnegative;
ALTER TABLE public.event_categories
  VALIDATE CONSTRAINT event_categories_break_duration_nonnegative;
ALTER TABLE public.event_categories
  VALIDATE CONSTRAINT event_categories_yellow_card_fine_nonnegative;
ALTER TABLE public.event_categories
  VALIDATE CONSTRAINT event_categories_red_card_fine_nonnegative;

CREATE OR REPLACE FUNCTION public.get_event_categories_with_stats_rpc(p_event_id uuid)
RETURNS TABLE(
  id uuid,
  event_id uuid,
  category_type public.tournament_category_type,
  name text,
  gender text,
  min_birth_date date,
  max_birth_date date,
  min_players integer,
  max_players integer,
  max_officials integer,
  max_teams integer,
  registration_deadline timestamptz,
  is_active boolean,
  registration_fee numeric,
  match_duration_minutes integer,
  extra_time_minutes integer,
  break_duration_minutes integer,
  yellow_card_fine numeric,
  red_card_fine numeric,
  description text,
  total_registered_teams bigint,
  approved_teams bigint,
  pending_screening_teams bigint,
  team_records_count bigint,
  slots_remaining bigint,
  is_registration_open boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    category.id,
    category.event_id,
    category.category_type,
    category.name::text,
    category.gender::text,
    category.min_birth_date,
    category.max_birth_date,
    category.min_players,
    category.max_players,
    category.max_officials,
    category.max_teams,
    category.registration_deadline,
    category.is_active,
    category.registration_fee,
    category.match_duration_minutes,
    category.extra_time_minutes,
    category.break_duration_minutes,
    category.yellow_card_fine,
    category.red_card_fine,
    category.description,
    team_stats.total_registered_teams,
    team_stats.approved_teams,
    team_stats.pending_screening_teams,
    team_stats.team_records_count,
    greatest(0::bigint, category.max_teams::bigint - team_stats.total_registered_teams) AS slots_remaining,
    category.is_active
      AND greatest(0::bigint, category.max_teams::bigint - team_stats.total_registered_teams) > 0
      AND (category.registration_deadline IS NULL OR category.registration_deadline >= pg_catalog.now())
      AS is_registration_open
  FROM public.event_categories AS category
  CROSS JOIN LATERAL (
    SELECT
      count(*) FILTER (
        WHERE team_row.status <> 'REJECTED'::public.event_team_status
      ) AS total_registered_teams,
      count(*) FILTER (
        WHERE team_row.status IN (
          'SCREENING_PASSED'::public.event_team_status,
          'OFFICIALLY_APPROVED'::public.event_team_status
        )
      ) AS approved_teams,
      count(*) FILTER (
        WHERE team_row.status IN (
          'SUBMITTED'::public.event_team_status,
          'NEEDS_REVISION'::public.event_team_status
        )
      ) AS pending_screening_teams,
      count(*) AS team_records_count
    FROM public.event_teams AS team_row
    WHERE team_row.event_id = category.event_id
      AND team_row.category_id = category.id
  ) AS team_stats
  WHERE category.event_id = p_event_id
  ORDER BY category.created_at, category.name;
$$;

REVOKE ALL ON FUNCTION public.get_event_categories_with_stats_rpc(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_event_categories_with_stats_rpc(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.prevent_event_category_delete_with_teams()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.event_teams AS team_row
    WHERE team_row.category_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'Kategori tidak dapat dihapus karena sudah memiliki tim; nonaktifkan kategori.'
      USING ERRCODE = '23503';
  END IF;

  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_event_category_delete_with_teams() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS prevent_event_category_delete_with_teams ON public.event_categories;
CREATE TRIGGER prevent_event_category_delete_with_teams
BEFORE DELETE ON public.event_categories
FOR EACH ROW
EXECUTE FUNCTION public.prevent_event_category_delete_with_teams();

CREATE OR REPLACE FUNCTION public.validate_event_team_category_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  category_row public.event_categories%ROWTYPE;
  registered_count bigint;
BEGIN
  SELECT *
    INTO category_row
    FROM public.event_categories
    WHERE id = NEW.category_id
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kategori event tidak ditemukan' USING ERRCODE = '23503';
  END IF;
  IF category_row.event_id <> NEW.event_id THEN
    RAISE EXCEPTION 'Kategori tidak termasuk dalam event ini' USING ERRCODE = '23514';
  END IF;
  IF NOT category_row.is_active THEN
    RAISE EXCEPTION 'Pendaftaran kategori ini sudah ditutup' USING ERRCODE = '23514';
  END IF;
  IF category_row.registration_deadline IS NOT NULL
    AND category_row.registration_deadline < pg_catalog.now() THEN
    RAISE EXCEPTION 'Batas pendaftaran kategori sudah lewat' USING ERRCODE = '23514';
  END IF;

  SELECT count(*)
    INTO registered_count
    FROM public.event_teams AS team_row
    WHERE team_row.category_id = NEW.category_id
      AND team_row.status <> 'REJECTED'::public.event_team_status;

  IF registered_count >= category_row.max_teams THEN
    RAISE EXCEPTION 'Kuota tim kategori sudah penuh' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_event_team_category_capacity() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS validate_event_team_category_capacity ON public.event_teams;
CREATE TRIGGER validate_event_team_category_capacity
BEFORE INSERT ON public.event_teams
FOR EACH ROW
EXECUTE FUNCTION public.validate_event_team_category_capacity();

CREATE OR REPLACE FUNCTION public.validate_team_roster_screening(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  team_row public.event_teams%ROWTYPE;
  event_row public.events%ROWTYPE;
  category_row public.event_categories%ROWTYPE;
  roster_row public.event_team_rosters%ROWTYPE;
  player_row public.players%ROWTYPE;
  detail_item jsonb;
  details jsonb := '[]'::jsonb;
  eligible_count integer := 0;
  invalid_count integer := 0;
  total_players integer := 0;
  final_status public.event_team_status;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO team_row FROM public.event_teams WHERE id = p_team_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found'; END IF;

  IF team_row.manager_user_id <> (SELECT auth.uid())
    AND NOT public.is_admin_provinsi((SELECT auth.uid()))
    AND NOT EXISTS (
      SELECT 1 FROM public.events AS source_event
      WHERE source_event.id = team_row.event_id
        AND (source_event.created_by = (SELECT auth.uid())
          OR (public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
              AND source_event.created_by = (SELECT auth.uid())))
    ) THEN
    RAISE EXCEPTION 'Not authorized to screen this team';
  END IF;

  SELECT * INTO event_row FROM public.events WHERE id = team_row.event_id;
  SELECT * INTO category_row FROM public.event_categories WHERE id = team_row.category_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Category not found'; END IF;

  FOR roster_row IN
    SELECT * FROM public.event_team_rosters WHERE team_id = p_team_id
  LOOP
    total_players := total_players + 1;
    SELECT * INTO player_row FROM public.players WHERE id = roster_row.player_id;

    roster_row.screening_status := 'ELIGIBLE';
    roster_row.screening_reason := NULL;

    IF player_row.verification_status = 'suspended'::public.player_verification_status THEN
      roster_row.screening_status := 'SUSPENDED';
      roster_row.screening_reason := 'Pemain sedang dikenakan sanksi disiplin.';
    ELSIF player_row.verification_status <> 'verified'::public.player_verification_status THEN
      roster_row.screening_status := 'DOCUMENT_UNVERIFIED';
      roster_row.screening_reason := 'Status identitas atau dokumen pemain belum VERIFIED.';
    ELSIF category_row.min_birth_date IS NOT NULL
      AND player_row.date_of_birth < category_row.min_birth_date THEN
      roster_row.screening_status := 'AGE_INVALID';
      roster_row.screening_reason := 'Pemain lahir melewati batas usia maksimum.';
    ELSIF category_row.max_birth_date IS NOT NULL
      AND player_row.date_of_birth > category_row.max_birth_date THEN
      roster_row.screening_status := 'AGE_INVALID';
      roster_row.screening_reason := 'Pemain lahir sebelum rentang usia minimum.';
    ELSIF EXISTS (
      SELECT 1
      FROM public.event_team_rosters AS other_roster
      JOIN public.event_teams AS other_team ON other_team.id = other_roster.team_id
      WHERE other_roster.player_id = roster_row.player_id
        AND other_team.event_id = team_row.event_id
        AND other_team.id <> team_row.id
        AND other_team.status <> 'REJECTED'::public.event_team_status
    ) THEN
      roster_row.screening_status := 'DUAL_REPRESENTATION';
      roster_row.screening_reason := 'Pemain sudah terdaftar di tim lain pada event yang sama.';
    ELSIF category_row.category_type IN (
      'SEKOLAH_SD'::public.tournament_category_type,
      'SEKOLAH_SMP'::public.tournament_category_type,
      'SEKOLAH_SMA'::public.tournament_category_type
    ) AND NOT EXISTS (
      SELECT 1 FROM public.player_academic_history AS history_row
      WHERE history_row.player_id = roster_row.player_id
        AND history_row.is_current
        AND history_row.school_id = team_row.school_id
    ) THEN
      roster_row.screening_status := 'AFFILIATION_INVALID';
      roster_row.screening_reason := 'Pemain tidak memiliki afiliasi aktif dengan sekolah tim.';
    ELSIF category_row.category_type IN (
      'AKADEMI_USIA_DINI'::public.tournament_category_type,
      'KLUB_UMUM'::public.tournament_category_type
    ) AND NOT EXISTS (
      SELECT 1 FROM public.player_club_affiliations AS affiliation_row
      WHERE affiliation_row.player_id = roster_row.player_id
        AND affiliation_row.club_id = team_row.club_id
        AND affiliation_row.is_active
    ) THEN
      roster_row.screening_status := 'AFFILIATION_INVALID';
      roster_row.screening_reason := 'Pemain tidak memiliki afiliasi aktif dengan klub tim.';
    END IF;

    IF roster_row.screening_status = 'ELIGIBLE' THEN eligible_count := eligible_count + 1;
    ELSE invalid_count := invalid_count + 1; END IF;

    UPDATE public.event_team_rosters
    SET screening_status = roster_row.screening_status,
        screening_reason = roster_row.screening_reason
    WHERE id = roster_row.id;

    detail_item := jsonb_build_object(
      'player_id', roster_row.player_id,
      'status', roster_row.screening_status,
      'reason', roster_row.screening_reason
    );
    details := details || jsonb_build_array(detail_item);
  END LOOP;

  IF invalid_count > 0 THEN
    final_status := 'NEEDS_REVISION'::public.event_team_status;
  ELSIF total_players < category_row.min_players OR total_players > category_row.max_players THEN
    final_status := 'NEEDS_REVISION'::public.event_team_status;
  ELSE
    final_status := 'SCREENING_PASSED'::public.event_team_status;
  END IF;

  UPDATE public.event_teams
  SET status = final_status,
      screening_notes = CASE
        WHEN invalid_count > 0 THEN 'Ada pemain yang belum lolos seluruh parameter skrining.'
        WHEN total_players < category_row.min_players THEN pg_catalog.format('Kuota kurang dari minimum %s pemain.', category_row.min_players)
        WHEN total_players > category_row.max_players THEN pg_catalog.format('Kuota melebihi maksimum %s pemain.', category_row.max_players)
        ELSE 'Seluruh pemain lolos skrining otomatis.'
      END,
      submitted_at = CASE WHEN final_status = 'SCREENING_PASSED'::public.event_team_status THEN pg_catalog.now() ELSE submitted_at END,
      updated_at = pg_catalog.now()
  WHERE id = p_team_id;

  RETURN jsonb_build_object(
    'total_players', total_players,
    'eligible_count', eligible_count,
    'invalid_count', invalid_count,
    'team_status', final_status,
    'details', details
  );
END;
$$;

REVOKE ALL ON FUNCTION public.validate_team_roster_screening(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_team_roster_screening(uuid) TO authenticated;

ALTER TABLE public.event_categories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.event_categories FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.event_categories TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.event_categories TO authenticated;

DROP POLICY IF EXISTS "Categories are public to read" ON public.event_categories;
DROP POLICY IF EXISTS "Event organizers manage categories" ON public.event_categories;
DROP POLICY IF EXISTS "Event categories are publicly readable" ON public.event_categories;
DROP POLICY IF EXISTS "Event managers insert categories" ON public.event_categories;
DROP POLICY IF EXISTS "Event managers update categories" ON public.event_categories;
DROP POLICY IF EXISTS "Event managers delete categories" ON public.event_categories;

CREATE POLICY "Event categories are publicly readable"
  ON public.event_categories
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Event managers insert categories"
  ON public.event_categories
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.events AS event_row
      WHERE event_row.id = event_categories.event_id
        AND (
          public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
          )
          OR event_row.created_by = (SELECT auth.uid())
          OR event_row.organizer_user_id = (SELECT auth.uid())
        )
    )
  );

CREATE POLICY "Event managers update categories"
  ON public.event_categories
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.events AS event_row
      WHERE event_row.id = event_categories.event_id
        AND (
          public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
          )
          OR event_row.created_by = (SELECT auth.uid())
          OR event_row.organizer_user_id = (SELECT auth.uid())
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.events AS event_row
      WHERE event_row.id = event_categories.event_id
        AND (
          public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
          )
          OR event_row.created_by = (SELECT auth.uid())
          OR event_row.organizer_user_id = (SELECT auth.uid())
        )
    )
  );

CREATE POLICY "Event managers delete categories"
  ON public.event_categories
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.events AS event_row
      WHERE event_row.id = event_categories.event_id
        AND (
          public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
          )
          OR event_row.created_by = (SELECT auth.uid())
          OR event_row.organizer_user_id = (SELECT auth.uid())
        )
    )
  );

COMMIT;