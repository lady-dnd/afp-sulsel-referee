-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on 0029 organization objects and 0030 manager roles.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.clubs') IS NULL
    OR to_regclass('public.schools') IS NULL
    OR to_regclass('public.club_managers') IS NULL
    OR to_regclass('public.player_club_affiliations') IS NULL
    OR to_regclass('public.event_teams') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required organization, affiliation, or team tables are missing';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.affiliate_player_to_club_rpc(
  p_player_id uuid,
  p_club_id uuid,
  p_started_at date
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller uuid := (SELECT auth.uid());
  affiliation_id uuid;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  IF NOT (
    public.is_admin_provinsi(caller)
    OR (
      public.has_role(caller, 'admin_kab_kota'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.clubs AS club
        WHERE club.id = p_club_id
          AND public.is_same_region(club.kabupaten_kota_id, caller)
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.clubs AS club
      JOIN public.club_managers AS manager ON manager.club_id = club.id
      WHERE club.id = p_club_id
        AND manager.is_active = true
        AND manager.user_id = caller
    )
  ) THEN
    RAISE EXCEPTION 'Only an active club manager or authorized administrator may affiliate players';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = p_player_id)
  THEN RAISE EXCEPTION 'Player not found'; END IF;

  UPDATE public.player_club_affiliations
  SET is_active = false,
      ended_at = COALESCE(p_started_at, current_date)
  WHERE player_id = p_player_id
    AND is_active = true;

  INSERT INTO public.player_club_affiliations (
    player_id, club_id, is_active, started_at, ended_at
  ) VALUES (
    p_player_id, p_club_id, true, COALESCE(p_started_at, current_date), NULL
  )
  ON CONFLICT (player_id, club_id) DO UPDATE
  SET is_active = true,
      started_at = COALESCE(EXCLUDED.started_at, player_club_affiliations.started_at),
      ended_at = NULL
  RETURNING id INTO affiliation_id;

  RETURN affiliation_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.affiliate_player_to_club_rpc(uuid,uuid,date) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_organization_teams_rpc(
  p_entity_type text,
  p_entity_id uuid
)
RETURNS TABLE(
  team_id uuid,
  team_name text,
  event_id uuid,
  event_name text,
  category_id uuid,
  category_name text,
  category_type text,
  team_status text,
  is_approved boolean,
  screening_notes text,
  roster_count bigint,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    team.id,
    team.team_name::text,
    team.event_id,
    event.name::text,
    team.category_id,
    category.name::text,
    category.category_type::text,
    team.status::text,
    (team.status = 'OFFICIALLY_APPROVED'),
    team.screening_notes,
    (SELECT count(*) FROM public.event_team_rosters roster WHERE roster.team_id = team.id),
    team.created_at
  FROM public.event_teams team
  JOIN public.events event ON event.id = team.event_id
  JOIN public.event_categories category ON category.id = team.category_id
  WHERE (
    p_entity_type = 'club'
    AND team.club_id = p_entity_id
    AND EXISTS (
      SELECT 1 FROM public.clubs club
      JOIN public.club_managers manager ON manager.club_id = club.id
      WHERE club.id = p_entity_id
        AND manager.user_id = (SELECT auth.uid())
        AND manager.is_active = true
    )
  ) OR (
    p_entity_type = 'school'
    AND team.school_id = p_entity_id
    AND EXISTS (
      SELECT 1 FROM public.schools school
      JOIN public.school_managers manager ON manager.school_id = school.id
      WHERE school.id = p_entity_id
        AND manager.user_id = (SELECT auth.uid())
        AND manager.is_active = true
    )
  )
  ORDER BY team.created_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_organization_teams_rpc(text,uuid) TO authenticated;

COMMIT;
