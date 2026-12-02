-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on public.referee_assessments, public.referee_performance_index,
-- public.kabupaten_kota, and public.is_admin_provinsi(uuid) from the approved 0014 contract.
-- Allows Admin Provinsi and evaluator access to the leaderboard; other roles remain denied.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE OR REPLACE FUNCTION public.get_referee_leaderboard(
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
    OR NOT (
      public.is_admin_provinsi((SELECT auth.uid()))
      OR public.has_role((SELECT auth.uid()), 'evaluator'::public.app_role)
    ) THEN
    RAISE EXCEPTION 'REFEREE_LEADERBOARD_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    performance.referee_id,
    performance.full_name::text,
    performance.license_level::text,
    performance.region_id,
    region.name::text AS region_name,
    performance.assessment_count,
    performance.avg_final_score,
    performance.season_year,
    rank() OVER (
      PARTITION BY performance.season_year
      ORDER BY performance.avg_final_score DESC, performance.assessment_count DESC
    ) AS rank
  FROM public.referee_performance_index AS performance
  LEFT JOIN public.kabupaten_kota AS region ON region.id = performance.region_id
  WHERE (p_region_id IS NULL OR performance.region_id = p_region_id)
    AND performance.license_level IN ('level_1', 'level_2', 'level_3')
    AND (p_license_level IS NULL OR p_license_level = '' OR performance.license_level = p_license_level)
  ORDER BY performance.season_year DESC, rank ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_referee_leaderboard(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_referee_leaderboard(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_referee_assessment_publication_lock()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.status = 'published'
    AND NOT public.is_admin_provinsi((SELECT auth.uid()))
    AND (
      NEW.laws_application_score IS DISTINCT FROM OLD.laws_application_score
      OR NEW.positioning_movement_score IS DISTINCT FROM OLD.positioning_movement_score
      OR NEW.match_control_score IS DISTINCT FROM OLD.match_control_score
      OR NEW.teamwork_communication_score IS DISTINCT FROM OLD.teamwork_communication_score
      OR NEW.difficulty_level IS DISTINCT FROM OLD.difficulty_level
      OR NEW.positive_points IS DISTINCT FROM OLD.positive_points
      OR NEW.areas_for_improvement IS DISTINCT FROM OLD.areas_for_improvement
      OR NEW.incident_notes IS DISTINCT FROM OLD.incident_notes
      OR NEW.status IS DISTINCT FROM OLD.status
      OR NEW.published_at IS DISTINCT FROM OLD.published_at
    ) THEN
    RAISE EXCEPTION 'ASSESSMENT_ALREADY_PUBLISHED_LOCKED'
      USING MESSAGE = 'Penilaian yang sudah diterbitkan terkunci dan tidak dapat diubah.';
  END IF;

  IF NEW.status = 'published'
    AND OLD.status IS DISTINCT FROM 'published'
    AND NEW.published_at IS NULL THEN
    NEW.published_at := now();
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_referee_assessment_publication_lock() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_referee_assessment_publication_lock ON public.referee_assessments;
CREATE TRIGGER trg_guard_referee_assessment_publication_lock
  BEFORE UPDATE ON public.referee_assessments
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_referee_assessment_publication_lock();

COMMIT;