BEGIN;

CREATE OR REPLACE FUNCTION public.get_match_team_lineup_editor_rpc(p_match_id uuid, p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_match public.event_matches%ROWTYPE;
  v_team public.event_teams%ROWTYPE;
  v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;

  SELECT * INTO v_team FROM public.event_teams WHERE id = p_team_id;
  IF NOT FOUND OR v_team.id NOT IN (v_match.home_team_id, v_match.away_team_id) THEN
    RAISE EXCEPTION 'Tim tidak termasuk dalam pertandingan ini';
  END IF;

  IF NOT (
    public.can_operate_match_checkin(v_actor, p_match_id)
    OR v_team.manager_user_id = v_actor
    OR (v_team.club_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.club_managers AS manager_row
      WHERE manager_row.club_id = v_team.club_id
        AND manager_row.user_id = v_actor AND manager_row.is_active
    ))
    OR (v_team.school_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.school_managers AS manager_row
      WHERE manager_row.school_id = v_team.school_id
        AND manager_row.user_id = v_actor AND manager_row.is_active
    ))
  ) THEN RAISE EXCEPTION 'Anda tidak berwenang membuka editor DSP tim ini'; END IF;

  SELECT jsonb_build_object(
    'match', jsonb_build_object(
      'id', v_match.id,
      'match_date', v_match.match_date,
      'kickoff_time', v_match.kickoff_time,
      'court_name', coalesce(v_match.court_name, v_match.venue_court),
      'stage_round', v_match.stage_round,
      'status', v_match.status_code,
      'finalized_at', v_match.finalized_at
    ),
    'team', jsonb_build_object(
      'id', v_team.id,
      'name', v_team.team_name,
      'status', v_team.status,
      'roster_locked', v_team.roster_locked
    ),
    'roster', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'roster_id', roster_row.id,
        'player_id', roster_row.player_id,
        'player_name', player_row.full_name,
        'jersey_number', roster_row.jersey_number,
        'position', roster_row.position,
        'screening_status', roster_row.screening_status,
        'is_captain', roster_row.is_captain,
        'eligible', roster_row.screening_status::text = 'ELIGIBLE'
          AND player_row.is_verified
          AND NOT EXISTS (
            SELECT 1 FROM public.match_card_fines AS fine_row
            WHERE fine_row.event_id = v_match.event_id
              AND fine_row.match_id <> p_match_id
              AND fine_row.player_id = player_row.id
              AND fine_row.payment_status::text = 'UNPAID'
          )
          AND NOT EXISTS (
            SELECT 1 FROM public.match_incidents AS incident_row
            JOIN public.event_matches AS prior_match ON prior_match.id = incident_row.match_id
            WHERE prior_match.event_id = v_match.event_id
              AND prior_match.status_code::text = 'completed'
              AND incident_row.match_id <> p_match_id
              AND incident_row.player_id = player_row.id
              AND incident_row.incident_type_code::text IN ('red_card', 'yellow_card')
          ),
        'reason', CASE
          WHEN roster_row.screening_status::text <> 'ELIGIBLE' THEN 'Tidak lolos skrining'
          WHEN EXISTS (
            SELECT 1 FROM public.match_card_fines AS fine_row
            WHERE fine_row.event_id = v_match.event_id
              AND fine_row.match_id <> p_match_id
              AND fine_row.player_id = player_row.id
              AND fine_row.payment_status::text = 'UNPAID'
          ) THEN 'Denda belum lunas'
          WHEN EXISTS (
            SELECT 1 FROM public.match_incidents AS incident_row
            JOIN public.event_matches AS prior_match ON prior_match.id = incident_row.match_id
            WHERE prior_match.event_id = v_match.event_id
              AND prior_match.status_code::text = 'completed'
              AND incident_row.match_id <> p_match_id
              AND incident_row.player_id = player_row.id
              AND incident_row.incident_type_code::text = 'red_card'
          ) THEN 'Sanksi kartu merah'
          WHEN (
            SELECT count(*) FROM public.match_incidents AS incident_row
            JOIN public.event_matches AS prior_match ON prior_match.id = incident_row.match_id
            WHERE prior_match.event_id = v_match.event_id
              AND prior_match.status_code::text = 'completed'
              AND incident_row.match_id <> p_match_id
              AND incident_row.player_id = player_row.id
              AND incident_row.incident_type_code::text = 'yellow_card'
          ) >= 2 THEN 'Sanksi akumulasi dua kartu kuning'
          ELSE NULL
        END
      ) ORDER BY roster_row.jersey_number)
      FROM public.event_team_rosters AS roster_row
      JOIN public.players AS player_row ON player_row.id = roster_row.player_id
      WHERE roster_row.team_id = p_team_id
    ), '[]'::jsonb),
    'lineup', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'lineup_id', lineup_row.id,
        'roster_id', lineup_row.roster_id,
        'player_id', lineup_row.player_id,
        'jersey_number', lineup_row.jersey_number,
        'lineup_role', lineup_row.lineup_role,
        'position', lineup_row.position,
        'is_captain', lineup_row.is_captain
      ) ORDER BY lineup_row.jersey_number)
      FROM public.match_lineups AS lineup_row
      WHERE lineup_row.match_id = p_match_id AND lineup_row.team_id = p_team_id
    ), '[]'::jsonb),
    'previous_lineup', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'roster_id', lineup_row.roster_id,
        'player_id', lineup_row.player_id,
        'lineup_role', lineup_row.lineup_role,
        'position', lineup_row.position,
        'is_captain', lineup_row.is_captain
      ) ORDER BY lineup_row.jersey_number)
      FROM public.match_lineups AS lineup_row
      WHERE lineup_row.team_id = p_team_id
        AND lineup_row.match_id = (
          SELECT prior_match.id
          FROM public.event_matches AS prior_match
          WHERE prior_match.event_id = v_match.event_id
            AND prior_match.id <> p_match_id
            AND prior_match.scheduled_kickoff < coalesce(v_match.scheduled_kickoff, now())
          ORDER BY prior_match.scheduled_kickoff DESC
          LIMIT 1
        )
    ), '[]'::jsonb),
    'last_changed', (
      SELECT jsonb_build_object(
        'name', coalesce(changer.full_name, 'Pengguna'),
        'changed_at', audit_row.created_at
      )
      FROM public.audit_logs AS audit_row
      LEFT JOIN public.profiles AS changer ON changer.id = audit_row.actor_id
      WHERE audit_row.action = 'MATCH_LINEUP_SAVED'
        AND audit_row.entity_type = 'event_match_team'
        AND audit_row.entity_id = p_match_id
        AND (audit_row.metadata->>'team_id')::uuid = p_team_id
      ORDER BY audit_row.created_at DESC
      LIMIT 1
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_match_team_lineup_editor_rpc(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_match_team_lineup_editor_rpc(uuid,uuid) TO authenticated;

COMMIT;
