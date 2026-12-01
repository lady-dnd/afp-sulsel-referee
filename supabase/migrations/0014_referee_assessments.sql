-- DRAFT OFFLINE: managed-schema changes must be applied through Lovable.
-- Requires the approved 0013 event-match schema and PostgreSQL 15+.
-- Do not execute against production without the approved workflow.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF current_setting('server_version_num')::integer < 150000 THEN
    RAISE EXCEPTION 'Preflight failed: PostgreSQL 15+ is required for security_invoker views';
  END IF;

  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.event_matches') IS NULL
    OR to_regtype('public.app_role') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected AFP profile, event, match, or role schema is missing';
  END IF;

  IF to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected AFP authorization helpers are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumtypid = 'public.app_role'::regtype AND enumlabel = 'evaluator'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumtypid = 'public.app_role'::regtype AND enumlabel = 'admin_kab_kota'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: evaluator/admin_kab_kota roles are missing';
  END IF;

  IF to_regclass('public.referee_assessments') IS NOT NULL
    OR to_regclass('public.referee_performance_index') IS NOT NULL
    OR to_regprocedure('public.get_referee_leaderboard(uuid,text)') IS NOT NULL THEN
    RAISE EXCEPTION 'Preflight failed: an assessment object already exists; inspect its structure first';
  END IF;

  IF (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'event_matches'
      AND (
        (column_name = 'event_id' AND udt_name = 'uuid')
        OR (column_name = 'match_date' AND data_type = 'date')
        OR (column_name IN ('referee_1_id', 'referee_2_id', 'referee_3_id', 'timekeeper_id') AND udt_name = 'uuid')
      )
  ) <> 6 OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'events'
      AND column_name = 'kabupaten_kota_id' AND udt_name = 'uuid'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: event_matches does not match the approved 0013 contract';
  END IF;
END;
$$;

CREATE TABLE public.referee_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.event_matches(id) ON DELETE CASCADE,
  referee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  assessor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  laws_application_score numeric NOT NULL CHECK (laws_application_score BETWEEN 0 AND 100),
  positioning_movement_score numeric NOT NULL CHECK (positioning_movement_score BETWEEN 0 AND 100),
  match_control_score numeric NOT NULL CHECK (match_control_score BETWEEN 0 AND 100),
  teamwork_communication_score numeric NOT NULL CHECK (teamwork_communication_score BETWEEN 0 AND 100),
  final_score numeric GENERATED ALWAYS AS (
    round(
      laws_application_score * 0.30
      + positioning_movement_score * 0.25
      + match_control_score * 0.25
      + teamwork_communication_score * 0.20,
      2
    )
  ) STORED,
  difficulty_level varchar(12) NOT NULL
    CHECK (difficulty_level IN ('low', 'normal', 'high', 'critical')),
  positive_points text,
  areas_for_improvement text,
  incident_notes text,
  status varchar(12) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referee_assessments_match_referee_key UNIQUE (match_id, referee_id),
  CONSTRAINT referee_assessments_publication_timestamp_check
    CHECK ((status = 'published') = (published_at IS NOT NULL))
);

CREATE INDEX referee_assessments_referee_status_match_idx
  ON public.referee_assessments (referee_id, status, match_id);
CREATE INDEX referee_assessments_assessor_match_idx
  ON public.referee_assessments (assessor_id, match_id);

ALTER TABLE public.referee_assessments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.referee_assessments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.referee_assessments TO authenticated;
GRANT INSERT (
  match_id, referee_id, assessor_id,
  laws_application_score, positioning_movement_score,
  match_control_score, teamwork_communication_score,
  difficulty_level, positive_points, areas_for_improvement,
  incident_notes, status
) ON public.referee_assessments TO authenticated;
GRANT UPDATE (
  laws_application_score, positioning_movement_score,
  match_control_score, teamwork_communication_score,
  difficulty_level, positive_points, areas_for_improvement,
  incident_notes, status
) ON public.referee_assessments TO authenticated;

CREATE POLICY "Assessors and admins read authorized assessments"
ON public.referee_assessments FOR SELECT TO authenticated
USING (
  (
    public.has_role((SELECT auth.uid()), 'evaluator'::public.app_role)
    AND assessor_id = (SELECT auth.uid())
  )
  OR public.is_admin_provinsi((SELECT auth.uid()))
  OR (
    public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.event_matches AS match_row
      JOIN public.events AS event_row ON event_row.id = match_row.event_id
      WHERE match_row.id = referee_assessments.match_id
        AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
    )
  )
  OR (referee_id = (SELECT auth.uid()) AND status = 'published')
);

CREATE POLICY "Evaluators and admins create assessments"
ON public.referee_assessments FOR INSERT TO authenticated
WITH CHECK (
  assessor_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.event_matches AS match_row
    WHERE match_row.id = referee_assessments.match_id
      AND match_row.status = 'completed'
      AND referee_assessments.referee_id IN (
        match_row.referee_1_id, match_row.referee_2_id,
        match_row.referee_3_id, match_row.timekeeper_id
      )
  )
  AND (
    public.has_role((SELECT auth.uid()), 'evaluator'::public.app_role)
    OR public.is_admin_provinsi((SELECT auth.uid()))
    OR (
      public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND EXISTS (
        SELECT 1
        FROM public.event_matches AS match_row
        JOIN public.events AS event_row ON event_row.id = match_row.event_id
        WHERE match_row.id = referee_assessments.match_id
          AND referee_assessments.referee_id IN (
            match_row.referee_1_id, match_row.referee_2_id,
            match_row.referee_3_id, match_row.timekeeper_id
          )
          AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
      )
    )
  )
);

CREATE POLICY "Evaluators and admins update authorized assessments"
ON public.referee_assessments FOR UPDATE TO authenticated
USING (
  (
    public.has_role((SELECT auth.uid()), 'evaluator'::public.app_role)
    AND assessor_id = (SELECT auth.uid())
  )
  OR public.is_admin_provinsi((SELECT auth.uid()))
  OR (
    public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.event_matches AS match_row
      JOIN public.events AS event_row ON event_row.id = match_row.event_id
      WHERE match_row.id = referee_assessments.match_id
        AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
    )
  )
)
WITH CHECK (
  public.is_admin_provinsi((SELECT auth.uid()))
  OR (
    public.has_role((SELECT auth.uid()), 'evaluator'::public.app_role)
    AND assessor_id = (SELECT auth.uid())
  )
  OR (
    public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.event_matches AS match_row
      JOIN public.events AS event_row ON event_row.id = match_row.event_id
      WHERE match_row.id = referee_assessments.match_id
        AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
    )
  )
);

CREATE FUNCTION public.set_referee_assessment_timestamps()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' AND NEW.status = 'published' THEN
    NEW.published_at := now();
  ELSIF TG_OP = 'INSERT' THEN
    NEW.published_at := NULL;
  ELSIF NEW.status = 'published' AND OLD.status IS DISTINCT FROM 'published' THEN
    NEW.published_at := now();
  ELSIF NEW.status = 'draft' THEN
    NEW.published_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER set_referee_assessment_timestamps_trigger
BEFORE INSERT OR UPDATE ON public.referee_assessments
FOR EACH ROW EXECUTE FUNCTION public.set_referee_assessment_timestamps();
REVOKE ALL ON FUNCTION public.set_referee_assessment_timestamps() FROM PUBLIC, anon, authenticated;

CREATE VIEW public.referee_performance_index
WITH (security_invoker = true)
AS
SELECT
  assessment.referee_id,
  profile.full_name,
  profile.license_level,
  event_row.kabupaten_kota_id AS region_id,
  EXTRACT(YEAR FROM match_row.match_date)::integer AS season_year,
  count(*)::bigint AS assessment_count,
  round(avg(assessment.final_score), 2) AS avg_final_score,
  round(avg(assessment.laws_application_score), 2) AS avg_laws_application_score,
  round(avg(assessment.positioning_movement_score), 2) AS avg_positioning_movement_score,
  round(avg(assessment.match_control_score), 2) AS avg_match_control_score,
  round(avg(assessment.teamwork_communication_score), 2) AS avg_teamwork_communication_score
FROM public.referee_assessments AS assessment
JOIN public.event_matches AS match_row ON match_row.id = assessment.match_id
JOIN public.events AS event_row ON event_row.id = match_row.event_id
JOIN public.profiles AS profile ON profile.id = assessment.referee_id
WHERE assessment.status = 'published'
GROUP BY
  assessment.referee_id,
  profile.full_name,
  profile.license_level,
  event_row.kabupaten_kota_id,
  EXTRACT(YEAR FROM match_row.match_date)::integer;

REVOKE ALL ON public.referee_performance_index FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.referee_performance_index TO authenticated;

CREATE FUNCTION public.get_referee_leaderboard(
  p_region_id uuid DEFAULT NULL,
  p_license_level text DEFAULT NULL
)
RETURNS TABLE (
  referee_id uuid,
  full_name text,
  license_level text,
  region_id uuid,
  region_name text,
  assessment_count bigint,
  avg_final_score numeric,
  season_year integer,
  rank bigint
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL
    OR NOT public.is_admin_provinsi((SELECT auth.uid())) THEN
    RAISE EXCEPTION 'REFEREE_LEADERBOARD_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    performance.referee_id,
    performance.full_name::text,
    performance.license_level::text,
    performance.region_id,
    region.name::text,
    performance.assessment_count,
    performance.avg_final_score,
    performance.season_year,
    rank() OVER (
      PARTITION BY performance.season_year
      ORDER BY performance.avg_final_score DESC, performance.assessment_count DESC
    )
  FROM public.referee_performance_index AS performance
  LEFT JOIN public.kabupaten_kota AS region ON region.id = performance.region_id
  WHERE (p_region_id IS NULL OR performance.region_id = p_region_id)
    AND performance.license_level IN ('level_1', 'level_2', 'level_3')
    AND (p_license_level IS NULL OR p_license_level = '' OR performance.license_level = p_license_level)
  ORDER BY performance.season_year DESC, performance.avg_final_score DESC, performance.assessment_count DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_referee_leaderboard(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_referee_leaderboard(uuid, text) TO authenticated;

COMMIT;