-- DRAFT OFFLINE: managed-schema changes must be applied through Lovable.
-- PostgreSQL 15+; do not execute against production without the approved workflow.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regtype('public.app_role') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected AFP event, profile, or role schema is missing';
  END IF;

  IF to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.get_user_kabupaten_kota(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected AFP authorization helpers are missing';
  END IF;

  IF to_regclass('public.event_matches') IS NOT NULL
    OR to_regclass('public.match_incidents') IS NOT NULL THEN
    RAISE EXCEPTION 'Preflight failed: a match-sheet table already exists; inspect its structure first';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RAISE EXCEPTION 'Preflight failed: supabase_realtime publication is missing';
  END IF;
END;
$$;

CREATE TABLE public.event_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  match_number integer NOT NULL CHECK (match_number > 0),
  match_date date NOT NULL,
  kickoff_time time NOT NULL,
  venue_court text,
  team_a_name text NOT NULL CHECK (length(btrim(team_a_name)) BETWEEN 1 AND 120),
  team_b_name text NOT NULL CHECK (length(btrim(team_b_name)) BETWEEN 1 AND 120),
  score_team_a integer NOT NULL DEFAULT 0 CHECK (score_team_a >= 0),
  score_team_b integer NOT NULL DEFAULT 0 CHECK (score_team_b >= 0),
  referee_1_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  referee_2_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  referee_3_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  timekeeper_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  status varchar(20) NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'in_progress', 'completed', 'abandoned')),
  started_at timestamptz,
  ended_at timestamptz,
  match_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_matches_event_match_number_key UNIQUE (event_id, match_number),
  CONSTRAINT event_matches_distinct_teams_check CHECK (team_a_name <> team_b_name),
  CONSTRAINT event_matches_started_at_check CHECK (status <> 'in_progress' OR started_at IS NOT NULL)
);

CREATE TABLE public.match_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.event_matches(id) ON DELETE CASCADE,
  minute integer NOT NULL CHECK (minute BETWEEN 0 AND 120),
  team_name text NOT NULL CHECK (length(btrim(team_name)) BETWEEN 1 AND 120),
  player_number varchar(12),
  incident_type varchar(30) NOT NULL
    CHECK (incident_type IN ('goal', 'yellow_card', 'red_card', 'foul_accumulated')),
  description text CHECK (description IS NULL OR length(description) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX event_matches_event_schedule_idx
  ON public.event_matches (event_id, match_date, kickoff_time, match_number);
CREATE INDEX match_incidents_match_created_idx
  ON public.match_incidents (match_id, created_at, id);

ALTER TABLE public.event_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_incidents ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.event_matches, public.match_incidents FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.event_matches, public.match_incidents TO anon, authenticated;
GRANT INSERT ON TABLE public.event_matches TO authenticated;
GRANT UPDATE (score_team_a, score_team_b, status, started_at, match_notes)
  ON TABLE public.event_matches TO authenticated;
GRANT INSERT ON TABLE public.match_incidents TO authenticated;

CREATE POLICY "Anyone can read event match schedules"
ON public.event_matches FOR SELECT TO anon, authenticated
USING (true);

CREATE POLICY "Anyone can read match incidents"
ON public.match_incidents FOR SELECT TO anon, authenticated
USING (true);

CREATE POLICY "Event admins can create matches in their region"
ON public.event_matches FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.events AS event_row
    WHERE event_row.id = event_matches.event_id
      AND event_row.status = 'DISETUJUI'
      AND (
        public.is_admin_provinsi((SELECT auth.uid()))
        OR (
          public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
        )
      )
  )
);

CREATE POLICY "Assigned referees and event admins can update match sheets"
ON public.event_matches FOR UPDATE TO authenticated
USING (
  (
    public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
    AND (SELECT auth.uid()) IN (
      referee_1_id, referee_2_id, referee_3_id, timekeeper_id
    )
  )
  OR public.is_admin_provinsi((SELECT auth.uid()))
  OR (
    public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
    AND EXISTS (
      SELECT 1 FROM public.events AS event_row
      WHERE event_row.id = event_matches.event_id
        AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
    )
  )
)
WITH CHECK (
  (
    public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
    AND (SELECT auth.uid()) IN (
      referee_1_id, referee_2_id, referee_3_id, timekeeper_id
    )
  )
  OR public.is_admin_provinsi((SELECT auth.uid()))
  OR (
    public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
    AND EXISTS (
      SELECT 1 FROM public.events AS event_row
      WHERE event_row.id = event_matches.event_id
        AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
    )
  )
);

CREATE POLICY "Assigned referees and event admins can record incidents"
ON public.match_incidents FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.event_matches AS match_row
    WHERE match_row.id = match_incidents.match_id
      AND match_row.status = 'in_progress'
      AND (
        (
          public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
          AND (SELECT auth.uid()) IN (
            match_row.referee_1_id, match_row.referee_2_id,
            match_row.referee_3_id, match_row.timekeeper_id
          )
        )
        OR public.is_admin_provinsi((SELECT auth.uid()))
        OR (
          public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND EXISTS (
            SELECT 1 FROM public.events AS event_row
            WHERE event_row.id = match_row.event_id
              AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
          )
        )
      )
  )
);

CREATE FUNCTION public.apply_match_incident_goal()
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

  IF match_row.id IS NULL OR match_row.status <> 'in_progress' THEN
    RAISE EXCEPTION 'MATCH_NOT_IN_PROGRESS';
  END IF;

  IF NEW.team_name NOT IN (match_row.team_a_name, match_row.team_b_name) THEN
    RAISE EXCEPTION 'INCIDENT_TEAM_NOT_IN_MATCH';
  END IF;

  IF NEW.incident_type = 'goal' THEN
    IF NEW.team_name = match_row.team_a_name THEN
      UPDATE public.event_matches
      SET score_team_a = score_team_a + 1
      WHERE id = match_row.id;
    ELSE
      UPDATE public.event_matches
      SET score_team_b = score_team_b + 1
      WHERE id = match_row.id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER apply_match_incident_goal_trigger
BEFORE INSERT ON public.match_incidents
FOR EACH ROW EXECUTE FUNCTION public.apply_match_incident_goal();

CREATE FUNCTION public.prevent_finalized_match_changes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.status IN ('completed', 'abandoned') THEN
    RAISE EXCEPTION 'MATCH_SHEET_FINALIZED';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
    AND NOT (
      (OLD.status = 'scheduled' AND NEW.status IN ('in_progress', 'abandoned'))
      OR (OLD.status = 'in_progress' AND NEW.status IN ('completed', 'abandoned'))
    ) THEN
    RAISE EXCEPTION 'INVALID_MATCH_STATUS_TRANSITION: % -> %', OLD.status, NEW.status;
  END IF;

  IF NEW.status = 'in_progress' AND NEW.started_at IS NULL THEN
    NEW.started_at := now();
  END IF;
  IF NEW.status IN ('completed', 'abandoned') AND NEW.ended_at IS NULL THEN
    NEW.ended_at := now();
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER prevent_finalized_match_changes_trigger
BEFORE UPDATE ON public.event_matches
FOR EACH ROW EXECUTE FUNCTION public.prevent_finalized_match_changes();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'event_matches'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.event_matches;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'match_incidents'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.match_incidents;
  END IF;
END;
$$;

COMMIT;