BEGIN;

-- Atomic, per-team DSP persistence and safe lineup projections.
CREATE OR REPLACE FUNCTION public.save_match_team_lineup_rpc(p_match_id uuid, p_team_id uuid, p_players jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_match public.event_matches%ROWTYPE;
  v_team public.event_teams%ROWTYPE;
  v_old jsonb := '[]'::jsonb;
  v_new jsonb := '[]'::jsonb;
  v_is_club_manager boolean := false;
  v_is_school_manager boolean := false;
  v_is_official boolean := false;
  v_starters integer;
  v_substitutes integer;
  v_goalkeepers integer;
  v_captains integer;
  v_unlicensed_head_coach boolean := false;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_players IS NULL OR jsonb_typeof(p_players) <> 'array' THEN
    RAISE EXCEPTION 'Format pemain DSP tidak valid';
  END IF;

  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;
  SELECT * INTO v_team FROM public.event_teams WHERE id = p_team_id;
  IF NOT FOUND OR v_team.id NOT IN (v_match.home_team_id, v_match.away_team_id) THEN
    RAISE EXCEPTION 'Tim tidak termasuk dalam pertandingan ini';
  END IF;
  IF v_team.event_id <> v_match.event_id THEN RAISE EXCEPTION 'Tim bukan bagian dari event pertandingan'; END IF;

  v_is_club_manager := v_team.club_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.club_managers m WHERE m.club_id = v_team.club_id
      AND m.user_id = v_actor AND m.is_active
  );
  v_is_school_manager := v_team.school_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.school_managers m WHERE m.school_id = v_team.school_id
      AND m.user_id = v_actor AND m.is_active
  );
  v_is_official := public.can_operate_match_checkin(v_actor, p_match_id);
  IF NOT (v_is_club_manager OR v_is_school_manager OR v_team.manager_user_id = v_actor OR v_is_official) THEN
    RAISE EXCEPTION 'Anda tidak berwenang mengubah DSP tim ini';
  END IF;

  IF NOT v_is_official THEN
    IF v_match.status_code::text NOT IN ('scheduled', 'postponed') OR v_match.finalized_at IS NOT NULL THEN
      RAISE EXCEPTION 'DSP klub/sekolah terkunci setelah laga dimulai atau lembar disahkan';
    END IF;
  ELSE
    IF v_match.finalized_at IS NOT NULL THEN
      RAISE EXCEPTION 'Lembar pertandingan sudah disahkan';
    END IF;
  END IF;

  IF v_team.status::text <> 'OFFICIALLY_APPROVED' OR NOT v_team.roster_locked THEN
    RAISE EXCEPTION 'Tim belum disahkan dan roster belum dikunci';
  END IF;

  WITH roster AS (
    SELECT roster_row.id, roster_row.player_id, roster_row.jersey_number,
           roster_row.position::text AS roster_position, roster_row.screening_status::text
    FROM public.event_team_rosters roster_row
    WHERE roster_row.team_id = p_team_id
  ), supplied AS (
    SELECT (item->>'roster_id')::uuid AS roster_id,
           (item->>'player_id')::uuid AS player_id,
           coalesce((item->>'lineup_role')::text, '') AS lineup_role,
           coalesce(item->>'position', '') AS position,
           coalesce((item->>'is_captain')::boolean, false) AS is_captain
    FROM jsonb_array_elements(p_players) item
  )
  SELECT
    count(*) FILTER (WHERE supplied.lineup_role = 'STARTER'),
    count(*) FILTER (WHERE supplied.lineup_role = 'SUBSTITUTE'),
    count(*) FILTER (WHERE supplied.lineup_role = 'STARTER' AND supplied.position = 'GK'),
    count(*) FILTER (WHERE supplied.is_captain)
  INTO v_starters, v_substitutes, v_goalkeepers, v_captains
  FROM supplied;

  IF v_starters <> 5 THEN RAISE EXCEPTION 'Tepat 5 pemain starter diperlukan'; END IF;
  IF v_goalkeepers <> 1 THEN RAISE EXCEPTION 'Tepat 1 kiper di antaranya diperlukan'; END IF;
  IF v_substitutes > 9 THEN RAISE EXCEPTION 'Maksimal 9 pemain cadangan diperbolehkan'; END IF;
  IF v_captains <> 1 THEN RAISE EXCEPTION 'Tepat 1 kapten diperlukan'; END IF;

  IF EXISTS (
    WITH supplied AS (
      SELECT (item->>'roster_id')::uuid AS roster_id,
             (item->>'player_id')::uuid AS player_id,
             item->>'lineup_role' AS lineup_role,
             item->>'position' AS position
      FROM jsonb_array_elements(p_players) item
    )
    SELECT 1 FROM supplied s
    LEFT JOIN public.event_team_rosters r ON r.id = s.roster_id AND r.team_id = p_team_id AND r.player_id = s.player_id
    WHERE r.id IS NULL
       OR r.screening_status::text <> 'ELIGIBLE'
       OR s.lineup_role NOT IN ('STARTER', 'SUBSTITUTE')
       OR s.position NOT IN ('GK', 'ANKER', 'FLANK', 'PIVOT', 'ALL_ROUND')
  ) THEN RAISE EXCEPTION 'Pemain harus berasal dari roster resmi dan memiliki kelayakan bermain'; END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_players) item
    JOIN public.event_team_rosters r ON r.id = (item->>'roster_id')::uuid
      AND r.team_id = p_team_id AND r.player_id = (item->>'player_id')::uuid
    JOIN public.match_card_fines f ON f.event_id = v_match.event_id AND f.player_id = r.player_id
      AND f.match_id <> p_match_id AND f.payment_status::text = 'UNPAID'
  ) THEN RAISE EXCEPTION 'Pemain memiliki denda kartu yang belum lunas'; END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_players) item
    JOIN public.event_team_rosters r ON r.id = (item->>'roster_id')::uuid
      AND r.team_id = p_team_id AND r.player_id = r.player_id
    JOIN public.match_incidents incident ON incident.player_id = r.player_id
      AND incident.match_id <> p_match_id
      AND incident.incident_type_code::text IN ('red_card', 'yellow_card')
    JOIN public.event_matches prior_match ON prior_match.id = incident.match_id
    WHERE prior_match.event_id = v_match.event_id
      AND prior_match.status_code::text = 'completed'
      AND (
        incident.incident_type_code::text = 'red_card'
        OR (SELECT count(*) FROM public.match_incidents y
            WHERE y.match_id <> p_match_id AND y.player_id = r.player_id
              AND y.incident_type_code::text = 'yellow_card') >= 2
      )
  ) THEN RAISE EXCEPTION 'Pemain sedang dikenai sanksi kartu'; END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_players) item
    JOIN public.event_team_rosters r ON r.id = (item->>'roster_id')::uuid
      AND r.team_id = p_team_id AND r.player_id = (item->>'player_id')::uuid
    WHERE r.position::text <> item->>'position'
  ) THEN
    -- Position is intentionally editable for the match; the roster position is only the fallback.
    NULL;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'lineup_id', l.id, 'roster_id', l.roster_id, 'player_id', l.player_id,
    'jersey_number', l.jersey_number, 'lineup_role', l.lineup_role,
    'position', l.position, 'is_captain', l.is_captain
  ) ORDER BY l.jersey_number), '[]'::jsonb)
  INTO v_old
  FROM public.match_lineups l WHERE l.match_id = p_match_id AND l.team_id = p_team_id;

  DELETE FROM public.match_lineups WHERE match_id = p_match_id AND team_id = p_team_id;

  INSERT INTO public.match_lineups (match_id, team_id, player_id, roster_id, jersey_number, lineup_role, position, is_captain)
  SELECT p_match_id, p_team_id, r.player_id, r.id, r.jersey_number,
         (item->>'lineup_role')::public.match_lineup_role,
         (item->>'position')::varchar,
         coalesce((item->>'is_captain')::boolean, false)
  FROM jsonb_array_elements(p_players) item
  JOIN public.event_team_rosters r ON r.id = (item->>'roster_id')::uuid
    AND r.team_id = p_team_id AND r.player_id = (item->>'player_id')::uuid;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'lineup_id', l.id, 'roster_id', l.roster_id, 'player_id', l.player_id,
    'jersey_number', l.jersey_number, 'lineup_role', l.lineup_role,
    'position', l.position, 'is_captain', l.is_captain
  ) ORDER BY l.jersey_number), '[]'::jsonb)
  INTO v_new
  FROM public.match_lineups l WHERE l.match_id = p_match_id AND l.team_id = p_team_id;

  INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_id, old_data, new_data, metadata)
  VALUES ('MATCH_LINEUP_SAVED', 'event_match_team', p_match_id, v_actor, v_old, v_new,
          jsonb_build_object('team_id', p_team_id, 'saved_by', 'club_manager'));

  SELECT EXISTS (
    SELECT 1 FROM public.organization_official_affiliations a
    JOIN public.tournament_official_directory o ON o.id = a.official_id
    WHERE (a.club_id = v_team.club_id OR a.school_id = v_team.school_id)
      AND a.role = 'HEAD_COACH' AND o.is_active
      AND o.license_type IS NOT NULL AND o.license_type NOT IN ('Belum Berlisensi')
  ) INTO v_unlicensed_head_coach;

  RETURN jsonb_build_object('ok', true, 'lineup', v_new, 'coach_warning', NOT v_unlicensed_head_coach);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_match_team_lineup_editor_rpc(p_match_id uuid, p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_actor uuid := (SELECT auth.uid()); v_match public.event_matches%ROWTYPE; v_team public.event_teams%ROWTYPE; v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;
  SELECT * INTO v_team FROM public.event_teams WHERE id = p_team_id;
  IF NOT FOUND OR v_team.id NOT IN (v_match.home_team_id, v_match.away_team_id) THEN RAISE EXCEPTION 'Tim tidak termasuk dalam pertandingan ini'; END IF;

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
    'match', jsonb_build_object('id', v_match.id, 'match_date', v_match.match_date, 'kickoff_time', v_match.kickoff_time,
      'court_name', coalesce(v_match.court_name, v_match.venue_court), 'stage_round', v_match.stage_round,
      'status', v_match.status_code, 'finalized_at', v_match.finalized_at),
    'team', jsonb_build_object('id', v_team.id, 'name', v_team.team_name, 'status', v_team.status, 'roster_locked', v_team.roster_locked),
    'roster', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'roster_id', r.id, 'player_id', r.player_id, 'player_name', p.full_name,
        'jersey_number', r.jersey_number, 'position', r.position,
        'screening_status', r.screening_status, 'is_captain', r.is_captain,
        'eligible', r.screening_status::text = 'ELIGIBLE' AND p.is_verified
          AND NOT EXISTS (SELECT 1 FROM public.match_card_fines f WHERE f.event_id=v_match.event_id AND f.match_id<>p_match_id AND f.player_id=p.id AND f.payment_status::text='UNPAID')
          AND NOT EXISTS (SELECT 1 FROM public.match_incidents i JOIN public.event_matches pm ON pm.id=i.match_id
             WHERE pm.event_id=v_match.event_id AND pm.status_code::text='completed' AND i.match_id<>p_match_id
               AND i.player_id=p.id AND i.incident_type_code::text IN ('red_card','yellow_card')),
        'reason', CASE
          WHEN r.screening_status::text <> 'ELIGIBLE' THEN 'Tidak lolos skrining'
          WHEN EXISTS (SELECT 1 FROM public.match_card_fines f WHERE f.event_id=v_match.event_id AND f.match_id<>p_match_id AND f.player_id=p.id AND f.payment_status::text='UNPAID') THEN 'Denda belum lunas'
          WHEN EXISTS (SELECT 1 FROM public.match_incidents i JOIN public.event_matches pm ON pm.id=i.match_id WHERE pm.event_id=v_match.event_id AND pm.status_code::text='completed' AND i.match_id<>p_match_id AND i.player_id=p.id AND i.incident_type_code::text='red_card') THEN 'Sanksi kartu merah'
          WHEN (SELECT count(*) FROM public.match_incidents i JOIN public.event_matches pm ON pm.id=i.match_id WHERE pm.event_id=v_match.event_id AND pm.status_code::text='completed' AND i.match_id<>p_match_id AND i.player_id=p.id AND i.incident_type_code::text='yellow_card') >= 2 THEN 'Sanksi akumulasi dua kartu kuning'
          ELSE NULL END
      ) ORDER BY r.jersey_number) FROM public.event_team_rosters r JOIN public.players p ON p.id=r.player_id
      WHERE r.team_id=p_team_id), '[]'::jsonb),
    'lineup', coalesce((SELECT jsonb_agg(jsonb_build_object('lineup_id',l.id,'roster_id',l.roster_id,'player_id',l.player_id,
      'jersey_number',l.jersey_number,'lineup_role',l.lineup_role,'position',l.position,'is_captain',l.is_captain)
      ORDER BY l.jersey_number) FROM public.match_lineups l WHERE l.match_id=p_match_id AND l.team_id=p_team_id),'[]'::jsonb),
    'previous_lineup', coalesce((
      SELECT jsonb_agg(jsonb_build_object('roster_id',l.roster_id,'player_id',l.player_id,
        'lineup_role',l.lineup_role,'position',l.position,'is_captain',l.is_captain) ORDER BY l.jersey_number)
      FROM public.event_matches previous_match
      JOIN public.match_lineups l ON l.match_id=previous_match.id AND l.team_id=p_team_id
      WHERE previous_match.event_id=v_match.event_id AND previous_match.id<>p_match_id
        AND previous_match.scheduled_kickoff<coalesce(v_match.scheduled_kickoff,now())
      ORDER BY previous_match.scheduled_kickoff DESC LIMIT 1
    ),'[]'::jsonb),
    'last_changed', (SELECT jsonb_build_object('name',coalesce(pr.full_name,'Pengguna'), 'changed_at',a.created_at)
      FROM public.audit_logs a LEFT JOIN public.profiles pr ON pr.id=a.actor_id
      WHERE a.action='MATCH_LINEUP_SAVED' AND a.entity_type='event_match_team' AND a.entity_id=p_match_id
        AND (a.metadata->>'team_id')::uuid=p_team_id ORDER BY a.created_at DESC LIMIT 1)
  ) INTO v_result;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_organization_matches_rpc(p_entity_type text, p_entity_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_actor uuid := (SELECT auth.uid()); v_rows jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_entity_type NOT IN ('club','school') THEN RAISE EXCEPTION 'Jenis organisasi tidak valid'; END IF;
  SELECT coalesce(jsonb_agg(row_data ORDER BY match_date, kickoff_time, match_number), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT m.match_date, m.kickoff_time, m.match_number, m.scheduled_kickoff,
      jsonb_build_object(
        'id',m.id,'event_id',m.event_id,'event_name',e.name,'category_id',m.category_id,'category_name',c.name,
        'stage_round',m.stage_round,'match_date',m.match_date,'kickoff_time',m.kickoff_time,
        'court_name',coalesce(m.court_name,m.venue_court),'team_side',case when team.id=m.home_team_id then 'home' else 'away' end,
        'opponent_name',case when team.id=m.home_team_id then m.team_b_name else m.team_a_name end,
        'score_for',case when team.id=m.home_team_id then m.score_a else m.score_b end,
        'score_against',case when team.id=m.home_team_id then m.score_b else m.score_a end,
        'status',m.status_code,'dsp_status',case when exists(select 1 from public.match_lineups l where l.match_id=m.id and l.team_id=team.id) then 'submitted' else 'missing' end,
        'penalty_shootout',exists(select 1 from public.match_incidents i where i.match_id=m.id and i.period='penalty_shootout'),
        'finalized_at',m.finalized_at
      ) AS row_data
    FROM public.event_matches m
    JOIN public.events e ON e.id=m.event_id
    LEFT JOIN public.event_categories c ON c.id=m.category_id
    JOIN public.event_teams team ON team.id IN (m.home_team_id,m.away_team_id)
      AND ((p_entity_type='club' AND team.club_id=p_entity_id) OR (p_entity_type='school' AND team.school_id=p_entity_id))
    WHERE ((p_entity_type='club' AND EXISTS(select 1 from public.club_managers cm where cm.club_id=p_entity_id and cm.user_id=v_actor and cm.is_active))
        OR (p_entity_type='school' AND EXISTS(select 1 from public.school_managers sm where sm.school_id=p_entity_id and sm.user_id=v_actor and sm.is_active)))
  ) r;
  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_organization_match_detail_rpc(p_match_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_actor uuid:=auth.uid(); v_match public.event_matches%ROWTYPE; v_event public.events%ROWTYPE; v_team public.event_teams%ROWTYPE; v_result jsonb;
BEGIN
 IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 SELECT * INTO v_match FROM public.event_matches WHERE id=p_match_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;
 SELECT * INTO v_event FROM public.events WHERE id=v_match.event_id;
 SELECT team.* INTO v_team FROM public.event_teams team WHERE team.id IN(v_match.home_team_id,v_match.away_team_id)
   AND ((team.club_id IS NOT NULL AND EXISTS(select 1 from public.club_managers cm where cm.club_id=team.club_id and cm.user_id=v_actor and cm.is_active))
     OR (team.school_id IS NOT NULL AND EXISTS(select 1 from public.school_managers sm where sm.school_id=team.school_id and sm.user_id=v_actor and sm.is_active)));
 IF NOT FOUND THEN RAISE EXCEPTION 'Anda tidak berwenang melihat detail laga ini'; END IF;
 SELECT jsonb_build_object(
   'match',jsonb_build_object('id',v_match.id,'match_number',v_match.match_number,'match_date',v_match.match_date,'kickoff_time',v_match.kickoff_time,
     'court_name',coalesce(v_match.court_name,v_match.venue_court),'stage_round',v_match.stage_round,'status',v_match.status_code,
     'score_a',v_match.score_a,'score_b',v_match.score_b,'first_half_a',(select count(*) from public.match_incidents i where i.match_id=p_match_id and i.period='half_1' and i.team='team_a' and i.incident_type_code::text in ('goal','penalty_goal')),
     'first_half_b',(select count(*) from public.match_incidents i where i.match_id=p_match_id and i.period='half_1' and i.team='team_b' and i.incident_type_code::text in ('goal','penalty_goal')),
     'penalty_shootout',exists(select 1 from public.match_incidents i where i.match_id=p_match_id and i.period='penalty_shootout')),
   'event',jsonb_build_object('id',v_event.id,'name',v_event.name),
   'teams',jsonb_build_object('team_a',v_match.team_a_name,'team_b',v_match.team_b_name),
   'lineups',jsonb_build_object(
     'team_a',coalesce((select jsonb_agg(jsonb_build_object('player_name',p.full_name,'jersey_number',l.jersey_number,'lineup_role',l.lineup_role,'position',l.position,'is_captain',l.is_captain) order by l.jersey_number) from public.match_lineups l join public.players p on p.id=l.player_id where l.match_id=p_match_id and l.team_id=v_match.home_team_id),'[]'),
     'team_b',coalesce((select jsonb_agg(jsonb_build_object('player_name',p.full_name,'jersey_number',l.jersey_number,'lineup_role',l.lineup_role,'position',l.position,'is_captain',l.is_captain) order by l.jersey_number) from public.match_lineups l join public.players p on p.id=l.player_id where l.match_id=p_match_id and l.team_id=v_match.away_team_id),'[]')),
   'incidents',coalesce((select jsonb_agg(jsonb_build_object('team',i.team,'period',i.period,'minute',i.minute,'incident_type',i.incident_type_code,'player_name',i.player_name) order by i.minute,i.created_at) from public.match_incidents i where i.match_id=p_match_id),'[]'),
   'referee',coalesce((select pr.full_name from public.profiles pr where pr.id=v_match.referee_1_id),'Belum ditentukan')
 ) INTO v_result; RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.save_match_team_lineup_rpc(uuid,uuid,jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_match_team_lineup_editor_rpc(uuid,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_organization_matches_rpc(text,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_organization_match_detail_rpc(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_match_team_lineup_rpc(uuid,uuid,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_match_team_lineup_editor_rpc(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_organization_matches_rpc(text,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_organization_match_detail_rpc(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_match_dsp_official_document_rpc(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_match public.event_matches%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_category public.event_categories%ROWTYPE;
  v_home public.event_teams%ROWTYPE;
  v_away public.event_teams%ROWTYPE;
  v_is_official boolean := false;
  v_managed_team_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;

  SELECT * INTO v_event FROM public.events WHERE id = v_match.event_id;
  SELECT * INTO v_category FROM public.event_categories WHERE id = v_match.category_id;
  SELECT * INTO v_home FROM public.event_teams WHERE id = v_match.home_team_id;
  SELECT * INTO v_away FROM public.event_teams WHERE id = v_match.away_team_id;

  v_is_official := public.can_operate_match_checkin(v_actor, p_match_id);
  SELECT team_row.id INTO v_managed_team_id
  FROM public.event_teams AS team_row
  WHERE team_row.id IN (v_match.home_team_id, v_match.away_team_id)
    AND (
      (team_row.club_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.club_managers AS manager_row
        WHERE manager_row.club_id = team_row.club_id
          AND manager_row.user_id = v_actor
          AND manager_row.is_active
      ))
      OR (team_row.school_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.school_managers AS manager_row
        WHERE manager_row.school_id = team_row.school_id
          AND manager_row.user_id = v_actor
          AND manager_row.is_active
      ))
      OR team_row.manager_user_id = v_actor
    )
  LIMIT 1;

  IF NOT v_is_official AND v_managed_team_id IS NULL THEN
    RAISE EXCEPTION 'Anda tidak berwenang melihat DSP pertandingan ini';
  END IF;

  RETURN jsonb_build_object(
    'match', jsonb_build_object(
      'id', v_match.id,
      'match_number', v_match.match_number,
      'match_date', v_match.match_date,
      'kickoff_time', v_match.kickoff_time,
      'scheduled_kickoff', v_match.scheduled_kickoff,
      'court_name', coalesce(v_match.court_name, v_match.venue_court),
      'stage_round', coalesce(v_match.stage_round, 'Babak Penyisihan'),
      'status', v_match.status_code
    ),
    'event', jsonb_build_object('id', v_event.id, 'name', v_event.name, 'location', v_event.location),
    'category', jsonb_build_object(
      'id', v_category.id,
      'name', v_category.name,
      'gender', v_category.gender,
      'match_duration_minutes', v_category.match_duration_minutes
    ),
    'officials_match', jsonb_build_object(
      'referee_1', coalesce((SELECT full_name FROM public.profiles WHERE id = v_match.referee_1_id), 'Belum ditentukan'),
      'referee_2', coalesce((SELECT full_name FROM public.profiles WHERE id = v_match.referee_2_id), 'Belum ditentukan'),
      'referee_3', coalesce((SELECT full_name FROM public.profiles WHERE id = v_match.referee_3_id), 'Belum ditentukan'),
      'timekeeper', coalesce((SELECT full_name FROM public.profiles WHERE id = v_match.timekeeper_id), 'Belum ditentukan'),
      'match_commissioner', coalesce((SELECT full_name FROM public.profiles WHERE id = v_match.match_commissioner_id), 'Belum ditentukan')
    ),
    'team_a', jsonb_build_object(
      'id', v_home.id,
      'name', v_home.team_name,
      'jersey_color', v_home.official_color_primary,
      'manager_name', v_home.manager_name,
      'lineup', CASE WHEN v_is_official
        OR v_match.status_code::text IN ('in_progress', 'completed', 'abandoned')
        OR v_managed_team_id = v_home.id
        THEN coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'lineup_id', lineup_row.id,
            'player_id', lineup_row.player_id,
            'jersey_number', lineup_row.jersey_number,
            'player_name', player_row.full_name,
            'lineup_role', lineup_row.lineup_role,
            'position', lineup_row.position,
            'is_captain', lineup_row.is_captain
          ) ORDER BY lineup_row.jersey_number)
          FROM public.match_lineups AS lineup_row
          JOIN public.players AS player_row ON player_row.id = lineup_row.player_id
          WHERE lineup_row.match_id = p_match_id
            AND lineup_row.team_id = v_home.id
        ), '[]'::jsonb)
        ELSE '[]'::jsonb
      END,
      'officials', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'role', affiliation_row.role,
          'full_name', official_row.full_name,
          'license_type', official_row.license_type,
          'license_number', official_row.license_number,
          'phone', CASE WHEN v_is_official THEN official_row.phone ELSE NULL END
        ) ORDER BY affiliation_row.role)
        FROM public.organization_official_affiliations AS affiliation_row
        JOIN public.tournament_official_directory AS official_row
          ON official_row.id = affiliation_row.official_id
        WHERE (v_home.club_id IS NOT NULL AND affiliation_row.club_id = v_home.club_id)
           OR (v_home.school_id IS NOT NULL AND affiliation_row.school_id = v_home.school_id)
      ), '[]'::jsonb)
    ),
    'team_b', jsonb_build_object(
      'id', v_away.id,
      'name', v_away.team_name,
      'jersey_color', v_away.official_color_primary,
      'manager_name', v_away.manager_name,
      'lineup', CASE WHEN v_is_official
        OR v_match.status_code::text IN ('in_progress', 'completed', 'abandoned')
        OR v_managed_team_id = v_away.id
        THEN coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'lineup_id', lineup_row.id,
            'player_id', lineup_row.player_id,
            'jersey_number', lineup_row.jersey_number,
            'player_name', player_row.full_name,
            'lineup_role', lineup_row.lineup_role,
            'position', lineup_row.position,
            'is_captain', lineup_row.is_captain
          ) ORDER BY lineup_row.jersey_number)
          FROM public.match_lineups AS lineup_row
          JOIN public.players AS player_row ON player_row.id = lineup_row.player_id
          WHERE lineup_row.match_id = p_match_id
            AND lineup_row.team_id = v_away.id
        ), '[]'::jsonb)
        ELSE '[]'::jsonb
      END,
      'officials', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'role', affiliation_row.role,
          'full_name', official_row.full_name,
          'license_type', official_row.license_type,
          'license_number', official_row.license_number,
          'phone', CASE WHEN v_is_official THEN official_row.phone ELSE NULL END
        ) ORDER BY affiliation_row.role)
        FROM public.organization_official_affiliations AS affiliation_row
        JOIN public.tournament_official_directory AS official_row
          ON official_row.id = affiliation_row.official_id
        WHERE (v_away.club_id IS NOT NULL AND affiliation_row.club_id = v_away.club_id)
           OR (v_away.school_id IS NOT NULL AND affiliation_row.school_id = v_away.school_id)
      ), '[]'::jsonb)
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_match_dsp_official_document_rpc(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_match_dsp_official_document_rpc(uuid) TO authenticated;

REVOKE INSERT, UPDATE, DELETE ON TABLE public.match_lineups FROM authenticated;
DROP POLICY IF EXISTS "Authorized actors can manage lineups" ON public.match_lineups;
DROP POLICY IF EXISTS "Match crew and administrators can insert lineups" ON public.match_lineups;
DROP POLICY IF EXISTS "Match crew and administrators can update lineups" ON public.match_lineups;
DROP POLICY IF EXISTS "Match crew and administrators can delete lineups" ON public.match_lineups;

COMMIT;
