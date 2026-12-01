-- DRAFT OFFLINE: upgrade the existing 0013 match-sheet contract without rewriting it.
-- PostgreSQL 15+; apply only through the approved Lovable/database staging workflow.
-- Compatibility: legacy columns remain for 0014 assessments and the current application.
-- Backup/restore staging test, review, role-matrix tests, and Data API exposure are required.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.event_assignments') IS NULL
    OR to_regclass('public.event_matches') IS NULL
    OR to_regclass('public.match_incidents') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected event, profile, assignment, and 0013 match-sheet tables are required';
  END IF;

  IF to_regprocedure('public.has_any_app_role(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected AFP authorization helpers are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'event_matches' AND column_name = 'match_date'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'match_incidents' AND column_name = 'team_name'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing 0013 match-sheet contract does not match expected legacy columns';
  END IF;

  IF (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'event_matches'
      AND (column_name, udt_name) IN (
        ('event_id', 'uuid'), ('match_date', 'date'), ('kickoff_time', 'time'),
        ('score_team_a', 'int4'), ('score_team_b', 'int4'), ('status', 'varchar'),
        ('referee_1_id', 'uuid'), ('referee_2_id', 'uuid'),
        ('referee_3_id', 'uuid'), ('timekeeper_id', 'uuid')
      )
  ) <> 10 OR (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'match_incidents'
      AND (column_name, udt_name) IN (
        ('match_id', 'uuid'), ('minute', 'int4'), ('team_name', 'text'),
        ('incident_type', 'varchar'), ('player_number', 'varchar')
      )
  ) <> 5 OR (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'event_assignments'
      AND (column_name, udt_name) IN (
        ('event_id', 'uuid'), ('referee_id', 'uuid'), ('status', 'text'),
        ('deleted_at', 'timestamptz')
      )
  ) <> 4 THEN
    RAISE EXCEPTION 'Preflight failed: legacy columns or types differ from the approved 0013/event assignment contract';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.event_matches AS match_row
    WHERE match_row.match_date IS NULL OR match_row.kickoff_time IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing matches need a date and kickoff time before conversion';
  END IF;
END;
$$;

DO $$
BEGIN
  IF to_regtype('public.match_status') IS NOT NULL THEN
    IF (
      SELECT count(*) FROM pg_enum
      WHERE enumtypid = to_regtype('public.match_status')
        AND enumlabel IN ('scheduled', 'in_progress', 'completed', 'postponed', 'cancelled')
    ) <> 5 THEN
      RAISE EXCEPTION 'Preflight failed: public.match_status does not contain the expected values';
    END IF;
  END IF;

  IF to_regtype('public.match_period') IS NOT NULL THEN
    IF (
      SELECT count(*) FROM pg_enum
      WHERE enumtypid = to_regtype('public.match_period')
        AND enumlabel IN ('half_1', 'half_2', 'extra_time_1', 'extra_time_2', 'penalty_shootout')
    ) <> 5 THEN
      RAISE EXCEPTION 'Preflight failed: public.match_period does not contain the expected values';
    END IF;
  END IF;

  IF to_regtype('public.incident_type') IS NOT NULL THEN
    IF (
      SELECT count(*) FROM pg_enum
      WHERE enumtypid = to_regtype('public.incident_type')
        AND enumlabel IN ('goal', 'own_goal', 'penalty_goal', 'yellow_card', 'red_card', 'foul', 'timeout')
    ) <> 7 THEN
      RAISE EXCEPTION 'Preflight failed: public.incident_type does not contain the expected values';
    END IF;
  END IF;
END;
$$;

DO $$
BEGIN
  IF to_regtype('public.match_status') IS NULL THEN
    CREATE TYPE public.match_status AS ENUM (
      'scheduled', 'in_progress', 'completed', 'postponed', 'cancelled'
    );
  END IF;
  IF to_regtype('public.match_period') IS NULL THEN
    CREATE TYPE public.match_period AS ENUM (
      'half_1', 'half_2', 'extra_time_1', 'extra_time_2', 'penalty_shootout'
    );
  END IF;
  IF to_regtype('public.incident_type') IS NULL THEN
    CREATE TYPE public.incident_type AS ENUM (
      'goal', 'own_goal', 'penalty_goal', 'yellow_card', 'red_card', 'foul', 'timeout'
    );
  END IF;
END;
$$;

ALTER TABLE public.event_matches
  ADD COLUMN IF NOT EXISTS stage_round text,
  ADD COLUMN IF NOT EXISTS scheduled_kickoff timestamptz,
  ADD COLUMN IF NOT EXISTS score_a integer NOT NULL DEFAULT 0 CHECK (score_a >= 0),
  ADD COLUMN IF NOT EXISTS score_b integer NOT NULL DEFAULT 0 CHECK (score_b >= 0),
  ADD COLUMN IF NOT EXISTS fouls_a_half_1 integer NOT NULL DEFAULT 0 CHECK (fouls_a_half_1 >= 0),
  ADD COLUMN IF NOT EXISTS fouls_b_half_1 integer NOT NULL DEFAULT 0 CHECK (fouls_b_half_1 >= 0),
  ADD COLUMN IF NOT EXISTS fouls_a_half_2 integer NOT NULL DEFAULT 0 CHECK (fouls_a_half_2 >= 0),
  ADD COLUMN IF NOT EXISTS fouls_b_half_2 integer NOT NULL DEFAULT 0 CHECK (fouls_b_half_2 >= 0),
  ADD COLUMN IF NOT EXISTS match_commissioner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS status_code public.match_status NOT NULL DEFAULT 'scheduled',
  ADD COLUMN IF NOT EXISTS current_period public.match_period NOT NULL DEFAULT 'half_1',
  ADD COLUMN IF NOT EXISTS finalized_at timestamptz,
  ADD COLUMN IF NOT EXISTS finalized_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DROP TRIGGER IF EXISTS prevent_finalized_match_changes_trigger ON public.event_matches;

UPDATE public.event_matches
SET scheduled_kickoff = (match_date + kickoff_time) AT TIME ZONE 'Asia/Makassar',
    score_a = score_team_a,
    score_b = score_team_b,
    status_code = CASE status
      WHEN 'in_progress' THEN 'in_progress'::public.match_status
      WHEN 'completed' THEN 'completed'::public.match_status
      WHEN 'postponed' THEN 'postponed'::public.match_status
      WHEN 'cancelled' THEN 'cancelled'::public.match_status
      WHEN 'abandoned' THEN 'cancelled'::public.match_status
      ELSE 'scheduled'::public.match_status
    END,
    notes = match_notes
WHERE scheduled_kickoff IS NULL;

ALTER TABLE public.event_matches ALTER COLUMN scheduled_kickoff SET NOT NULL;

ALTER TABLE public.match_incidents
  ADD COLUMN IF NOT EXISTS team text,
  ADD COLUMN IF NOT EXISTS player_name text,
  ADD COLUMN IF NOT EXISTS period public.match_period NOT NULL DEFAULT 'half_1',
  ADD COLUMN IF NOT EXISTS incident_type_code public.incident_type,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS recorded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

UPDATE public.match_incidents AS incident
SET team = CASE
      WHEN incident.team_name = match_row.team_a_name THEN 'team_a'
      WHEN incident.team_name = match_row.team_b_name THEN 'team_b'
      ELSE NULL
    END,
    incident_type_code = CASE incident.incident_type
      WHEN 'goal' THEN 'goal'::public.incident_type
      WHEN 'yellow_card' THEN 'yellow_card'::public.incident_type
      WHEN 'red_card' THEN 'red_card'::public.incident_type
      WHEN 'foul_accumulated' THEN 'foul'::public.incident_type
      ELSE NULL
    END,
    notes = incident.description
FROM public.event_matches AS match_row
WHERE match_row.id = incident.match_id
  AND (incident.team IS NULL OR incident.incident_type_code IS NULL OR incident.notes IS NULL);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.match_incidents WHERE team IS NULL OR incident_type_code IS NULL) THEN
    RAISE EXCEPTION 'Preflight failed: existing incidents contain team/type values that cannot be mapped';
  END IF;
END;
$$;

ALTER TABLE public.match_incidents
  DROP CONSTRAINT IF EXISTS match_incidents_team_code_check,
  ALTER COLUMN team SET NOT NULL,
  ALTER COLUMN incident_type_code SET NOT NULL,
  ADD CONSTRAINT match_incidents_team_code_check CHECK (team IN ('team_a', 'team_b'));

ALTER TABLE public.event_matches
  DROP CONSTRAINT IF EXISTS event_matches_status_check,
  ADD CONSTRAINT event_matches_status_check
    CHECK (status IN ('scheduled', 'in_progress', 'completed', 'postponed', 'cancelled', 'abandoned'));

ALTER TABLE public.match_incidents
  DROP CONSTRAINT IF EXISTS match_incidents_incident_type_check,
  ADD CONSTRAINT match_incidents_incident_type_check
    CHECK (incident_type IN ('goal', 'own_goal', 'penalty_goal', 'yellow_card', 'red_card', 'foul', 'foul_accumulated', 'timeout'));

CREATE INDEX IF NOT EXISTS event_matches_event_kickoff_idx
  ON public.event_matches (event_id, scheduled_kickoff, match_number);
CREATE INDEX IF NOT EXISTS match_incidents_match_period_idx
  ON public.match_incidents (match_id, period, minute, created_at);
CREATE INDEX IF NOT EXISTS event_assignments_match_crew_idx
  ON public.event_assignments (event_id, status, referee_id);

CREATE OR REPLACE FUNCTION public.sync_digital_match_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'scheduled';
    NEW.status_code := 'scheduled';
  IF EXISTS (
    SELECT 1
    FROM public.match_incidents
    WHERE (period IN ('half_1', 'half_2') AND minute > 20)
      OR (period IN ('extra_time_1', 'extra_time_2') AND minute > 10)
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing incident minutes exceed their mapped period; review the period mapping before applying';
  END IF;
    NEW.score_a := 0;
    NEW.score_b := 0;
    NEW.score_team_a := 0;
    NEW.score_team_b := 0;
    NEW.finalized_at := NULL;
    NEW.finalized_by := NULL;
    NEW.scheduled_kickoff := COALESCE(
      NEW.scheduled_kickoff,
      (NEW.match_date + NEW.kickoff_time) AT TIME ZONE 'Asia/Makassar'
    );
    NEW.score_a := COALESCE(NEW.score_a, NEW.score_team_a, 0);
    NEW.score_b := COALESCE(NEW.score_b, NEW.score_team_b, 0);
    NEW.score_team_a := NEW.score_a;
    NEW.score_team_b := NEW.score_b;
    NEW.status_code := COALESCE(NEW.status_code, NEW.status::public.match_status);
    NEW.notes := COALESCE(NEW.notes, NEW.match_notes);
    NEW.match_notes := NEW.notes;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.status_code := CASE NEW.status
      WHEN 'abandoned' THEN 'cancelled'::public.match_status
      ELSE NEW.status::public.match_status
    END;
  ELSIF NEW.status_code IS DISTINCT FROM OLD.status_code THEN
    NEW.status := NEW.status_code::text;
  END IF;

  IF NEW.score_a IS DISTINCT FROM OLD.score_a THEN
    NEW.score_team_a := NEW.score_a;
  ELSIF NEW.score_team_a IS DISTINCT FROM OLD.score_team_a THEN
    NEW.score_a := NEW.score_team_a;
  END IF;
  IF NEW.score_b IS DISTINCT FROM OLD.score_b THEN
    NEW.score_team_b := NEW.score_b;
  ELSIF NEW.score_team_b IS DISTINCT FROM OLD.score_team_b THEN
    NEW.score_b := NEW.score_team_b;
  END IF;

  IF NEW.notes IS DISTINCT FROM OLD.notes THEN
    NEW.match_notes := NEW.notes;
  ELSIF NEW.match_notes IS DISTINCT FROM OLD.match_notes THEN
    NEW.notes := NEW.match_notes;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_digital_match_fields_trigger ON public.event_matches;
CREATE TRIGGER sync_digital_match_fields_trigger
BEFORE INSERT OR UPDATE ON public.event_matches
FOR EACH ROW EXECUTE FUNCTION public.sync_digital_match_fields();

CREATE OR REPLACE FUNCTION public.validate_match_official_assignments()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  official_id uuid;
BEGIN
  IF NEW.referee_1_id IS NULL OR NEW.referee_2_id IS NULL THEN
    RAISE EXCEPTION 'LEAD_AND_SECOND_REFEREE_REQUIRED';
  END IF;

  FOREACH official_id IN ARRAY ARRAY[
    NEW.referee_1_id,
    NEW.referee_2_id,
    NEW.referee_3_id,
    NEW.timekeeper_id,
    NEW.match_commissioner_id
  ] LOOP
    IF official_id IS NOT NULL AND NOT EXISTS (
      SELECT 1
      FROM public.event_assignments AS assignment
      WHERE assignment.event_id = NEW.event_id
        AND assignment.referee_id = official_id
        AND assignment.status = 'confirmed'
        AND assignment.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'MATCH_OFFICIAL_NOT_CONFIRMED_FOR_EVENT';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_match_official_assignments() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS validate_match_official_assignments_trigger ON public.event_matches;
CREATE TRIGGER validate_match_official_assignments_trigger
BEFORE INSERT OR UPDATE OF event_id, referee_1_id, referee_2_id, referee_3_id, timekeeper_id, match_commissioner_id
ON public.event_matches
FOR EACH ROW EXECUTE FUNCTION public.validate_match_official_assignments();

CREATE OR REPLACE FUNCTION public.prevent_finalized_match_changes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.status IN ('completed', 'abandoned') OR OLD.status_code = 'completed' THEN
    RAISE EXCEPTION 'MATCH_SHEET_FINALIZED';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status = 'scheduled' AND NEW.status IN ('in_progress', 'postponed', 'cancelled', 'abandoned'))
    OR (OLD.status = 'postponed' AND NEW.status IN ('scheduled', 'cancelled'))
    OR (OLD.status = 'in_progress' AND NEW.status IN ('completed', 'postponed', 'cancelled', 'abandoned'))
  ) THEN
    RAISE EXCEPTION 'INVALID_MATCH_STATUS_TRANSITION: % -> %', OLD.status, NEW.status;
  END IF;

  IF (NEW.status = 'completed' OR NEW.status_code = 'completed')
    AND OLD.status <> 'completed' AND OLD.status_code <> 'completed'
    AND NOT public.is_admin_provinsi((SELECT auth.uid()))
    AND pg_catalog.current_setting('app.match_sheet_finalize_actor', true)
      IS DISTINCT FROM COALESCE(NEW.finalized_by::text, '') THEN
    RAISE EXCEPTION 'FINALIZATION_REQUIRES_AUTHORIZED_SERVER_TASK';
  END IF;

  IF NEW.status = 'in_progress' AND NEW.started_at IS NULL THEN
    NEW.started_at := now();
  END IF;

  IF NEW.status = 'completed' THEN
    NEW.ended_at := COALESCE(NEW.ended_at, now());
    NEW.finalized_at := COALESCE(NEW.finalized_at, now());
    NEW.finalized_by := COALESCE(NEW.finalized_by, (SELECT auth.uid()));
  END IF;
  IF NEW.status_code = 'completed' THEN
    NEW.ended_at := COALESCE(NEW.ended_at, now());
    NEW.finalized_at := COALESCE(NEW.finalized_at, now());
    NEW.finalized_by := COALESCE(NEW.finalized_by, (SELECT auth.uid()));
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER prevent_finalized_match_changes_trigger
BEFORE UPDATE ON public.event_matches
FOR EACH ROW EXECUTE FUNCTION public.prevent_finalized_match_changes();

CREATE OR REPLACE FUNCTION public.validate_match_sheet_incident()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  match_row public.event_matches%ROWTYPE;
BEGIN

  SELECT * INTO match_row
  FROM public.event_matches
  WHERE id = NEW.match_id
  FOR UPDATE;

  IF match_row.id IS NULL THEN
    RAISE EXCEPTION 'MATCH_NOT_FOUND';
  END IF;
  IF match_row.status IN ('completed', 'abandoned') OR match_row.status_code = 'completed' THEN
    RAISE EXCEPTION 'MATCH_SHEET_FINALIZED';
  END IF;
  IF TG_OP = 'INSERT' AND match_row.status <> 'in_progress' AND NOT public.is_admin_provinsi((SELECT auth.uid())) THEN
    RAISE EXCEPTION 'MATCH_NOT_IN_PROGRESS';
  END IF;

  IF NEW.team IS NULL THEN
    NEW.team := CASE
      WHEN NEW.team_name = match_row.team_a_name THEN 'team_a'
      WHEN NEW.team_name = match_row.team_b_name THEN 'team_b'
      ELSE NULL
    END;
  END IF;
  IF NEW.team NOT IN ('team_a', 'team_b') THEN
    RAISE EXCEPTION 'INCIDENT_TEAM_NOT_IN_MATCH';
  END IF;
  IF NEW.minute < 0
    OR (NEW.period IN ('half_1', 'half_2') AND NEW.minute > 20)
    OR (NEW.period IN ('extra_time_1', 'extra_time_2') AND NEW.minute > 10)
    OR (NEW.period = 'penalty_shootout' AND NEW.minute > 120) THEN
    RAISE EXCEPTION 'INVALID_MATCH_MINUTE';
  END IF;
  IF NEW.incident_type IN ('yellow_card', 'red_card')
    AND NULLIF(btrim(NEW.player_number), '') IS NULL
    AND NULLIF(btrim(NEW.player_name), '') IS NULL THEN
    RAISE EXCEPTION 'PLAYER_ID_REQUIRED_FOR_CARD';
  END IF;
  NEW.team_name := CASE NEW.team
    WHEN 'team_a' THEN match_row.team_a_name
    ELSE match_row.team_b_name
  END;

  IF NEW.incident_type_code IS NULL THEN
    NEW.incident_type_code := CASE NEW.incident_type
      WHEN 'goal' THEN 'goal'::public.incident_type
      WHEN 'own_goal' THEN 'own_goal'::public.incident_type
      WHEN 'penalty_goal' THEN 'penalty_goal'::public.incident_type
      WHEN 'yellow_card' THEN 'yellow_card'::public.incident_type
      WHEN 'red_card' THEN 'red_card'::public.incident_type
      WHEN 'timeout' THEN 'timeout'::public.incident_type
      WHEN 'foul' THEN 'foul'::public.incident_type
      WHEN 'foul_accumulated' THEN 'foul'::public.incident_type
      ELSE NULL
    END;
  END IF;
  NEW.incident_type := CASE NEW.incident_type_code
    WHEN 'foul' THEN 'foul_accumulated'
    ELSE NEW.incident_type_code::text
  END;
  NEW.notes := COALESCE(NEW.notes, NEW.description);
  NEW.description := NEW.notes;

  IF NEW.incident_type_code = 'timeout' THEN
    IF EXISTS (
      SELECT 1 FROM public.match_incidents AS existing
      WHERE existing.match_id = NEW.match_id
        AND existing.id <> NEW.id
        AND existing.team = NEW.team
        AND existing.period = NEW.period
        AND existing.incident_type_code = 'timeout'
    ) THEN
      RAISE EXCEPTION 'TEAM_TIMEOUT_LIMIT_REACHED';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS apply_match_incident_goal_trigger ON public.match_incidents;
DROP TRIGGER IF EXISTS validate_match_sheet_incident_trigger ON public.match_incidents;
CREATE TRIGGER validate_match_sheet_incident_trigger
BEFORE INSERT OR UPDATE ON public.match_incidents
FOR EACH ROW EXECUTE FUNCTION public.validate_match_sheet_incident();

CREATE OR REPLACE FUNCTION public.record_accumulated_red_card()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.incident_type_code = 'yellow_card'
    AND (
      SELECT count(*)
      FROM public.match_incidents AS incident
      WHERE incident.match_id = NEW.match_id
        AND incident.team = NEW.team
        AND (
          (NEW.player_number IS NOT NULL AND incident.player_number = NEW.player_number)
          OR (NEW.player_number IS NULL AND lower(btrim(incident.player_name)) = lower(btrim(NEW.player_name)))
        )
        AND incident.incident_type_code = 'yellow_card'
    ) >= 2
    AND NOT EXISTS (
      SELECT 1 FROM public.match_incidents AS incident
      WHERE incident.match_id = NEW.match_id
        AND incident.team = NEW.team
        AND (
          (NEW.player_number IS NOT NULL AND incident.player_number = NEW.player_number)
          OR (NEW.player_number IS NULL AND lower(btrim(incident.player_name)) = lower(btrim(NEW.player_name)))
        )
        AND incident.incident_type_code = 'red_card'
    ) THEN
    INSERT INTO public.match_incidents (
      match_id, team, team_name, player_number, player_name, minute, period,
      incident_type, incident_type_code, description, notes, recorded_by
    ) VALUES (
      NEW.match_id, NEW.team, NEW.team_name, NEW.player_number, NEW.player_name, NEW.minute, NEW.period,
      'red_card', 'red_card', 'Kartu merah akumulasi dua kartu kuning',
      'Kartu merah akumulasi dua kartu kuning', NEW.recorded_by
    );
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.record_accumulated_red_card() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS record_accumulated_red_card_trigger ON public.match_incidents;
CREATE TRIGGER record_accumulated_red_card_trigger
AFTER INSERT ON public.match_incidents
FOR EACH ROW EXECUTE FUNCTION public.record_accumulated_red_card();

CREATE OR REPLACE FUNCTION public.recalculate_digital_match_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_match_id uuid := NEW.match_id;
BEGIN
  UPDATE public.event_matches AS match_row
  SET score_a = totals.score_a,
      score_b = totals.score_b,
      score_team_a = totals.score_a,
      score_team_b = totals.score_b,
      fouls_a_half_1 = totals.fouls_a_half_1,
      fouls_b_half_1 = totals.fouls_b_half_1,
      fouls_a_half_2 = totals.fouls_a_half_2,
      fouls_b_half_2 = totals.fouls_b_half_2,
      updated_at = now()
  FROM (
    SELECT
      COALESCE(sum(CASE
        WHEN incident_type_code IN ('goal', 'penalty_goal') AND team = 'team_a' THEN 1
        WHEN incident_type_code = 'own_goal' AND team = 'team_b' THEN 1
        ELSE 0
      END), 0)::integer AS score_a,
      COALESCE(sum(CASE
        WHEN incident_type_code IN ('goal', 'penalty_goal') AND team = 'team_b' THEN 1
        WHEN incident_type_code = 'own_goal' AND team = 'team_a' THEN 1
        ELSE 0
      END), 0)::integer AS score_b,
      count(*) FILTER (WHERE incident_type_code = 'foul' AND team = 'team_a' AND period = 'half_1')::integer AS fouls_a_half_1,
      count(*) FILTER (WHERE incident_type_code = 'foul' AND team = 'team_b' AND period = 'half_1')::integer AS fouls_b_half_1,
      count(*) FILTER (WHERE incident_type_code = 'foul' AND team = 'team_a' AND period = 'half_2')::integer AS fouls_a_half_2,
      count(*) FILTER (WHERE incident_type_code = 'foul' AND team = 'team_b' AND period = 'half_2')::integer AS fouls_b_half_2
    FROM public.match_incidents
    WHERE match_id = target_match_id
  ) AS totals
  WHERE match_row.id = target_match_id;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_digital_match_totals() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS recalculate_digital_match_totals_trigger ON public.match_incidents;
CREATE TRIGGER recalculate_digital_match_totals_trigger
AFTER INSERT OR UPDATE ON public.match_incidents
FOR EACH ROW EXECUTE FUNCTION public.recalculate_digital_match_totals();

CREATE OR REPLACE FUNCTION public.finalize_digital_match_sheet(
  _match_id uuid,
  _actor_id uuid,
  _notes text DEFAULT NULL
)
RETURNS public.event_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  match_row public.event_matches%ROWTYPE;
  updated_row public.event_matches%ROWTYPE;
  score_a_value integer;
  score_b_value integer;
BEGIN
  SELECT * INTO match_row
  FROM public.event_matches
  WHERE id = _match_id
  FOR UPDATE;

  IF match_row.id IS NULL THEN
    RAISE EXCEPTION 'MATCH_NOT_FOUND';
  END IF;
  IF match_row.status <> 'in_progress' THEN
    RAISE EXCEPTION 'MATCH_NOT_IN_PROGRESS';
  END IF;
  IF _actor_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = _actor_id
  ) THEN
    RAISE EXCEPTION 'INVALID_FINALIZER';
  END IF;

  PERFORM pg_catalog.set_config('app.match_sheet_finalize_actor', _actor_id::text, true);

  SELECT
    COALESCE(sum(CASE
      WHEN incident_type_code IN ('goal', 'penalty_goal') AND team = 'team_a' THEN 1
      WHEN incident_type_code = 'own_goal' AND team = 'team_b' THEN 1
      ELSE 0
    END), 0)::integer,
    COALESCE(sum(CASE
      WHEN incident_type_code IN ('goal', 'penalty_goal') AND team = 'team_b' THEN 1
      WHEN incident_type_code = 'own_goal' AND team = 'team_a' THEN 1
      ELSE 0
    END), 0)::integer
  INTO score_a_value, score_b_value
  FROM public.match_incidents
  WHERE match_id = _match_id;

  UPDATE public.event_matches
  SET score_a = score_a_value,
      score_b = score_b_value,
      score_team_a = score_a_value,
      score_team_b = score_b_value,
      status = 'completed',
      status_code = 'completed',
      finalized_at = now(),
      finalized_by = _actor_id,
      notes = COALESCE(_notes, notes),
      match_notes = COALESCE(_notes, match_notes),
      updated_at = now()
  WHERE id = _match_id
  RETURNING * INTO updated_row;

  INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_id, old_data, new_data, metadata)
  VALUES (
    'MATCH_SHEET_FINALIZED',
    'event_matches',
    _match_id,
    _actor_id,
    pg_catalog.to_jsonb(match_row),
    pg_catalog.to_jsonb(updated_row),
    pg_catalog.jsonb_build_object('score_a', score_a_value, 'score_b', score_b_value)
  );

  RETURN updated_row;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_digital_match_sheet(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_digital_match_sheet(uuid, uuid, text) TO service_role;

DROP POLICY IF EXISTS "Anyone can read event match schedules" ON public.event_matches;
DROP POLICY IF EXISTS "Anyone can read match incidents" ON public.match_incidents;
DROP POLICY IF EXISTS "Event admins can create matches in their region" ON public.event_matches;
DROP POLICY IF EXISTS "Assigned referees and event admins can update match sheets" ON public.event_matches;
DROP POLICY IF EXISTS "Assigned referees and event admins can record incidents" ON public.match_incidents;
DROP POLICY IF EXISTS "Authorized users can read digital matches" ON public.event_matches;
DROP POLICY IF EXISTS "Authorized users can read digital incidents" ON public.match_incidents;
DROP POLICY IF EXISTS "Regional admins can create assigned matches" ON public.event_matches;
DROP POLICY IF EXISTS "Assigned crew and regional admins can update matches" ON public.event_matches;
DROP POLICY IF EXISTS "Assigned crew and regional admins can insert incidents" ON public.match_incidents;
DROP POLICY IF EXISTS "Assigned crew and regional admins can update incidents" ON public.match_incidents;

REVOKE ALL ON TABLE public.event_matches, public.match_incidents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.event_matches TO authenticated;
GRANT UPDATE (status, current_period, notes, match_notes)
  ON TABLE public.event_matches TO authenticated;
GRANT SELECT, INSERT ON TABLE public.match_incidents TO authenticated;
GRANT UPDATE (team, team_name, player_number, player_name, minute, period, incident_type, incident_type_code, notes, description)
  ON TABLE public.match_incidents TO authenticated;

CREATE POLICY "Authorized users can read digital matches"
ON public.event_matches FOR SELECT TO authenticated
USING (public.has_any_app_role((SELECT auth.uid())));

CREATE POLICY "Authorized users can read digital incidents"
ON public.match_incidents FOR SELECT TO authenticated
USING (public.has_any_app_role((SELECT auth.uid())));

CREATE POLICY "Regional admins can create assigned matches"
ON public.event_matches FOR INSERT TO authenticated
WITH CHECK (
  (SELECT public.is_admin_provinsi(auth.uid()))
  OR EXISTS (
    SELECT 1 FROM public.events AS event_row
    WHERE event_row.id = event_matches.event_id
      AND event_row.status = 'DISETUJUI'
      AND public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
  )
);

CREATE POLICY "Assigned crew and regional admins can update matches"
ON public.event_matches FOR UPDATE TO authenticated
USING (
  (
    public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
    AND (SELECT auth.uid()) IN (referee_1_id, referee_2_id, referee_3_id, timekeeper_id)
  )
  OR (SELECT public.is_admin_provinsi(auth.uid()))
  OR EXISTS (
    SELECT 1 FROM public.events AS event_row
    WHERE event_row.id = event_matches.event_id
      AND public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
  )
)
WITH CHECK (
  (
    public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
    AND (SELECT auth.uid()) IN (referee_1_id, referee_2_id, referee_3_id, timekeeper_id)
  )
  OR (SELECT public.is_admin_provinsi(auth.uid()))
  OR EXISTS (
    SELECT 1 FROM public.events AS event_row
    WHERE event_row.id = event_matches.event_id
      AND public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
  )
);

CREATE POLICY "Assigned crew and regional admins can insert incidents"
ON public.match_incidents FOR INSERT TO authenticated
WITH CHECK (
  recorded_by = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.event_matches AS match_row
    WHERE match_row.id = match_incidents.match_id
      AND (
        match_row.status = 'in_progress'
        OR public.is_admin_provinsi((SELECT auth.uid()))
      )
      AND (
        (
          public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
          AND (SELECT auth.uid()) IN (
            match_row.referee_1_id, match_row.referee_2_id,
            match_row.referee_3_id, match_row.timekeeper_id
          )
        )
        OR (SELECT public.is_admin_provinsi(auth.uid()))
        OR EXISTS (
          SELECT 1 FROM public.events AS event_row
          WHERE event_row.id = match_row.event_id
            AND public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
        )
      )
  )
);

CREATE POLICY "Assigned crew and regional admins can update incidents"
ON public.match_incidents FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.event_matches AS match_row
    WHERE match_row.id = match_incidents.match_id
      AND (
        (
          public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
          AND (SELECT auth.uid()) IN (
            match_row.referee_1_id, match_row.referee_2_id,
            match_row.referee_3_id, match_row.timekeeper_id
          )
        )
        OR (SELECT public.is_admin_provinsi(auth.uid()))
        OR EXISTS (
          SELECT 1 FROM public.events AS event_row
          WHERE event_row.id = match_row.event_id
            AND public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
        )
      )
  )
)
WITH CHECK (recorded_by = (SELECT auth.uid()));

COMMIT;
