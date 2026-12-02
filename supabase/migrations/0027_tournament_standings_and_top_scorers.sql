-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on approved 0016 match-sheet, 0024 tournament-entry, 0025 draw/standings drafts.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.event_matches') IS NULL
    OR to_regclass('public.match_incidents') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.event_team_rosters') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.events') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required standings, match, player, and roster tables are missing';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_tournament_standings_rpc(
  p_event_id UUID,
  p_category_id UUID DEFAULT NULL,
  p_group_name VARCHAR DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rows JSONB;
BEGIN
  WITH approved_teams AS (
    SELECT team.id, team.team_name,
      COALESCE(team.group_name, 'Umum') AS group_name,
      team.category_id
    FROM public.event_teams AS team
    WHERE team.event_id = p_event_id
      AND team.status = 'OFFICIALLY_APPROVED'
      AND (p_category_id IS NULL OR team.category_id = p_category_id)
      AND (p_group_name IS NULL OR COALESCE(team.group_name, 'Umum') = p_group_name)
  ), completed_matches AS (
    SELECT m.*
    FROM public.event_matches AS m
    WHERE m.event_id = p_event_id
      AND (m.status = 'completed' OR m.status_code = 'completed')
      AND (p_category_id IS NULL OR m.category_id = p_category_id)
      AND (p_group_name IS NULL OR COALESCE(m.group_name, 'Umum') = p_group_name)
  ), match_sides AS (
    SELECT m.id AS match_id,
      COALESCE(m.home_team_id,
        (SELECT team.id FROM approved_teams AS team WHERE team.team_name = m.team_a_name LIMIT 1)
      ) AS team_id,
      COALESCE(m.score_a, m.score_team_a, 0) AS goals_for,
      COALESCE(m.score_b, m.score_team_b, 0) AS goals_against,
      COALESCE(m.score_a, m.score_team_a, 0) AS team_score,
      COALESCE(m.score_b, m.score_team_b, 0) AS opponent_score
    FROM completed_matches AS m
    UNION ALL
    SELECT m.id AS match_id,
      COALESCE(m.away_team_id,
        (SELECT team.id FROM approved_teams AS team WHERE team.team_name = m.team_b_name LIMIT 1)
      ) AS team_id,
      COALESCE(m.score_b, m.score_team_b, 0) AS goals_for,
      COALESCE(m.score_a, m.score_team_a, 0) AS goals_against,
      COALESCE(m.score_b, m.score_team_b, 0) AS team_score,
      COALESCE(m.score_a, m.score_team_a, 0) AS opponent_score
    FROM completed_matches AS m
  ), stats AS (
    SELECT team.id, team.team_name, team.group_name,
      COUNT(side.match_id)::integer AS played,
      COUNT(side.match_id) FILTER (WHERE side.team_score > side.opponent_score)::integer AS won,
      COUNT(side.match_id) FILTER (WHERE side.team_score = side.opponent_score)::integer AS drawn,
      COUNT(side.match_id) FILTER (WHERE side.team_score < side.opponent_score)::integer AS lost,
      COALESCE(SUM(side.goals_for), 0)::integer AS goals_for,
      COALESCE(SUM(side.goals_against), 0)::integer AS goals_against,
      (COALESCE(SUM(side.goals_for), 0) - COALESCE(SUM(side.goals_against), 0))::integer AS goal_difference,
      (3 * COUNT(side.match_id) FILTER (WHERE side.team_score > side.opponent_score)
       + COUNT(side.match_id) FILTER (WHERE side.team_score = side.opponent_score))::integer AS points
    FROM approved_teams AS team
    LEFT JOIN match_sides AS side ON side.team_id = team.id
    GROUP BY team.id, team.team_name, team.group_name
  ), fairplay AS (
    SELECT team_id,
      COUNT(*) FILTER (WHERE incident_type_code = 'yellow_card')::integer AS yellow_cards,
      COUNT(*) FILTER (WHERE incident_type_code = 'red_card')::integer AS red_cards,
      (COUNT(*) FILTER (WHERE incident_type_code = 'yellow_card')
       + 3 * COUNT(*) FILTER (WHERE incident_type_code = 'red_card'))::integer AS fair_play_points
    FROM public.match_incidents AS incident
    JOIN public.event_matches AS match_row ON match_row.id = incident.match_id
    WHERE match_row.event_id = p_event_id
      AND (p_category_id IS NULL OR match_row.category_id = p_category_id)
      AND incident.team_id IS NOT NULL
    GROUP BY team_id
  ), ranked AS (
    SELECT stats.*,
      COALESCE(fairplay.yellow_cards, 0) AS yellow_cards,
      COALESCE(fairplay.red_cards, 0) AS red_cards,
      COALESCE(fairplay.fair_play_points, 0) AS fair_play_points,
      pg_catalog.row_number() OVER (
        PARTITION BY stats.group_name
        ORDER BY stats.points DESC,
          stats.goal_difference DESC,
          stats.goals_for DESC,
          COALESCE(fairplay.fair_play_points, 0) ASC,
          stats.team_name ASC
      )::integer AS rank
    FROM stats
    LEFT JOIN fairplay ON fairplay.team_id = stats.id
  )
  SELECT COALESCE(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'teamId', id,
      'teamName', team_name,
      'groupName', group_name,
      'played', played,
      'won', won,
      'drawn', drawn,
      'lost', lost,
      'goalsFor', goals_for,
      'goalsAgainst', goals_against,
      'goalDifference', goal_difference,
      'points', points,
      'yellowCards', yellow_cards,
      'redCards', red_cards,
      'fairPlayPoints', fair_play_points,
      'rank', rank
    ) ORDER BY group_name, rank
  ), '[]'::jsonb)
  INTO v_rows
  FROM ranked;

  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_tournament_top_scorers_rpc(
  p_event_id UUID,
  p_category_id UUID DEFAULT NULL,
  p_limit INTEGER DEFAULT 25
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rows JSONB;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 THEN
    RAISE EXCEPTION 'Limit must be positive';
  END IF;

  WITH goals AS (
    SELECT incident.player_id,
      COALESCE(incident.team_id, roster.team_id) AS team_id,
      SUM(CASE WHEN incident.incident_type_code = 'goal' THEN 1 ELSE 0 END)::integer AS regular_goals,
      SUM(CASE WHEN incident.incident_type_code = 'penalty_goal' THEN 1 ELSE 0 END)::integer AS penalty_goals,
      COUNT(*)::integer AS total_goals
    FROM public.match_incidents AS incident
    JOIN public.event_matches AS match_row ON match_row.id = incident.match_id
    LEFT JOIN public.event_team_rosters AS roster
      ON roster.team_id = incident.team_id
     AND roster.player_id = incident.player_id
    WHERE match_row.event_id = p_event_id
      AND (p_category_id IS NULL OR match_row.category_id = p_category_id)
      AND incident.incident_type_code IN ('goal', 'penalty_goal')
      AND incident.player_id IS NOT NULL
    GROUP BY incident.player_id, COALESCE(incident.team_id, roster.team_id)
  ), ranked AS (
    SELECT goals.*,
      player.full_name,
      team.team_name,
      roster.jersey_number,
      pg_catalog.row_number() OVER (
        ORDER BY goals.total_goals DESC, player.full_name ASC, team.team_name ASC
      )::integer AS rank
    FROM goals
    JOIN public.players AS player ON player.id = goals.player_id
    LEFT JOIN public.event_teams AS team ON team.id = goals.team_id
    LEFT JOIN public.event_team_rosters AS roster
      ON roster.team_id = goals.team_id
     AND roster.player_id = goals.player_id
  )
  SELECT COALESCE(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'player_id', player_id,
      'full_name', full_name,
      'team_id', team_id,
      'team_name', team_name,
      'jersey_number', jersey_number,
      'total_goals', total_goals,
      'regular_goals', regular_goals,
      'penalty_goals', penalty_goals,
      'rank', rank
    ) ORDER BY rank
  ), '[]'::jsonb)
  INTO v_rows
  FROM (SELECT * FROM ranked ORDER BY rank LIMIT p_limit) AS limited;

  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_tournament_fairplay_rpc(
  p_event_id UUID,
  p_category_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rows JSONB;
BEGIN
  WITH team_cards AS (
    SELECT incident.team_id,
      COUNT(*) FILTER (WHERE incident.incident_type_code = 'yellow_card')::integer AS yellow_cards,
      COUNT(*) FILTER (WHERE incident.incident_type_code = 'red_card')::integer AS red_cards
    FROM public.match_incidents AS incident
    JOIN public.event_matches AS match_row ON match_row.id = incident.match_id
    WHERE match_row.event_id = p_event_id
      AND (p_category_id IS NULL OR match_row.category_id = p_category_id)
      AND incident.team_id IS NOT NULL
      AND incident.incident_type_code IN ('yellow_card', 'red_card')
    GROUP BY incident.team_id
  )
  SELECT COALESCE(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'team_id', team.id,
      'team_name', team.team_name,
      'yellow_cards', COALESCE(cards.yellow_cards, 0),
      'red_cards', COALESCE(cards.red_cards, 0),
      'fair_play_points', COALESCE(cards.yellow_cards, 0) + 3 * COALESCE(cards.red_cards, 0)
    ) ORDER BY
      COALESCE(cards.yellow_cards, 0) + 3 * COALESCE(cards.red_cards, 0) ASC,
      team.team_name ASC
  ), '[]'::jsonb)
  INTO v_rows
  FROM public.event_teams AS team
  LEFT JOIN team_cards AS cards ON cards.team_id = team.id
  WHERE team.event_id = p_event_id
    AND team.status = 'OFFICIALLY_APPROVED'
    AND (p_category_id IS NULL OR team.category_id = p_category_id);

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.get_tournament_standings_rpc(uuid,uuid,varchar) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_tournament_top_scorers_rpc(uuid,uuid,integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_tournament_fairplay_rpc(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_tournament_standings_rpc(uuid,uuid,varchar) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_tournament_top_scorers_rpc(uuid,uuid,integer) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_tournament_fairplay_rpc(uuid,uuid) TO authenticated, anon;

COMMIT;
