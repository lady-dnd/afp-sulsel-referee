-- DRAFT OFFLINE: requires staging preflight, role-matrix verification, and approval before deployment.
-- Depends on match lineup RPCs from 0072 and kickoff lock trigger from 0073.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $preflight$
BEGIN
  IF to_regclass('public.event_matches') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.match_lineups') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.audit_logs') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: match, team, lineup, profile, or audit table is missing';
  END IF;
  IF to_regprocedure('public.can_operate_match_checkin(uuid,uuid)') IS NULL
    OR to_regprocedure('public.save_match_team_lineup_rpc(uuid,uuid,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: match operator or lineup save RPC is missing';
  END IF;
  IF (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (table_name, column_name) IN (
        ('event_matches', 'scheduled_kickoff'),
        ('event_matches', 'status_code'),
        ('event_matches', 'finalized_at'),
        ('event_teams', 'manager_user_id'),
        ('event_teams', 'club_id'),
        ('event_teams', 'school_id'),
        ('match_lineups', 'match_id'),
        ('match_lineups', 'team_id')
      )
  ) <> 8 THEN
    RAISE EXCEPTION 'Preflight failed: DSP cutoff columns differ from expected schema';
  END IF;
END;
$preflight$;

CREATE TABLE IF NOT EXISTS public.match_lineup_change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.event_matches(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.event_teams(id) ON DELETE RESTRICT,
  requested_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  requested_players jsonb NOT NULL CHECK (jsonb_typeof(requested_players) = 'array'),
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  review_note text
);

DO $validate_existing$
BEGIN
  IF (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'match_lineup_change_requests'
      AND (column_name, data_type) IN (
        ('id', 'uuid'), ('match_id', 'uuid'), ('team_id', 'uuid'),
        ('requested_by', 'uuid'), ('requested_players', 'jsonb'),
        ('status', 'text'), ('requested_at', 'timestamp with time zone'),
        ('reviewed_by', 'uuid'), ('reviewed_at', 'timestamp with time zone'),
        ('review_note', 'text')
      )
  ) <> 10 THEN
    RAISE EXCEPTION 'Preflight failed: existing match_lineup_change_requests structure differs';
  END IF;
END;
$validate_existing$;

CREATE INDEX IF NOT EXISTS idx_match_lineup_change_requests_match_status_time
  ON public.match_lineup_change_requests (match_id, status, requested_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_match_lineup_change_requests_pending_team
  ON public.match_lineup_change_requests (match_id, team_id)
  WHERE status = 'PENDING';

ALTER TABLE public.match_lineup_change_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.match_lineup_change_requests FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.request_match_lineup_change_rpc(
  p_match_id uuid,
  p_team_id uuid,
  p_players jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_match public.event_matches%ROWTYPE;
  v_team public.event_teams%ROWTYPE;
  v_request_id uuid;
  v_deadline timestamptz;
  v_starters integer;
  v_substitutes integer;
  v_goalkeepers integer;
  v_captains integer;
  v_now timestamptz := clock_timestamp();
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_players IS NULL OR jsonb_typeof(p_players) <> 'array'
    OR jsonb_array_length(p_players) < 5 OR jsonb_array_length(p_players) > 14 THEN
    RAISE EXCEPTION 'Format pemain DSP tidak valid';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_players) item(value)
    WHERE jsonb_typeof(item.value) <> 'object'
      OR item.value->>'lineup_role' NOT IN ('STARTER', 'SUBSTITUTE')
      OR item.value->>'position' NOT IN ('GK', 'ANKER', 'FLANK', 'PIVOT', 'ALL_ROUND')
  ) THEN
    RAISE EXCEPTION 'Format susunan atau posisi pemain DSP tidak valid';
  END IF;

  SELECT count(*) FILTER (WHERE item.value->>'lineup_role' = 'STARTER'),
    count(*) FILTER (WHERE item.value->>'lineup_role' = 'SUBSTITUTE'),
    count(*) FILTER (WHERE item.value->>'lineup_role' = 'STARTER' AND item.value->>'position' = 'GK'),
    count(*) FILTER (WHERE coalesce((item.value->>'is_captain')::boolean, false))
  INTO v_starters, v_substitutes, v_goalkeepers, v_captains
  FROM jsonb_array_elements(p_players) item(value);
  IF v_starters <> 5 OR v_goalkeepers <> 1 OR v_substitutes > 9 OR v_captains <> 1 THEN
    RAISE EXCEPTION 'DSP harus berisi 5 starter dengan 1 GK, maksimal 9 cadangan, dan 1 kapten';
  END IF;
  IF (SELECT count(DISTINCT (item.value->>'player_id')::uuid)
    FROM jsonb_array_elements(p_players) item(value)) <> jsonb_array_length(p_players) THEN
    RAISE EXCEPTION 'Pemain tidak boleh didaftarkan lebih dari satu kali';
  END IF;

  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;
  SELECT * INTO v_team FROM public.event_teams WHERE id = p_team_id;
  IF NOT FOUND OR v_team.id NOT IN (v_match.home_team_id, v_match.away_team_id)
    OR v_team.event_id <> v_match.event_id THEN
    RAISE EXCEPTION 'Tim tidak termasuk dalam pertandingan ini';
  END IF;
  IF NOT coalesce((
    v_team.manager_user_id = v_actor
    OR (v_team.club_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.club_managers manager_row
      WHERE manager_row.club_id = v_team.club_id
        AND manager_row.user_id = v_actor AND manager_row.is_active
    ))
    OR (v_team.school_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.school_managers manager_row
      WHERE manager_row.school_id = v_team.school_id
        AND manager_row.user_id = v_actor AND manager_row.is_active
    ))
  ), false) THEN
    RAISE EXCEPTION 'Hanya manajer resmi tim yang dapat mengajukan perubahan DSP';
  END IF;
  IF v_team.status::text <> 'OFFICIALLY_APPROVED' OR NOT v_team.roster_locked THEN
    RAISE EXCEPTION 'Tim belum disahkan dan roster belum dikunci';
  END IF;
  IF v_match.status::text NOT IN ('scheduled', 'postponed')
    OR v_match.status_code::text NOT IN ('scheduled', 'postponed') OR v_match.finalized_at IS NOT NULL THEN
    RAISE EXCEPTION 'DSP tidak dapat diubah setelah pertandingan dimulai atau lembar disahkan';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_players) item(value)
    LEFT JOIN public.event_team_rosters roster_row
      ON roster_row.id = (item.value->>'roster_id')::uuid
      AND roster_row.team_id = p_team_id
      AND roster_row.player_id = (item.value->>'player_id')::uuid
    WHERE roster_row.id IS NULL
      OR public.match_player_ineligibility_reason(p_match_id, roster_row.player_id)->>'reason' IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Pemain DSP harus berasal dari roster tim yang memenuhi syarat';
  END IF;

  v_deadline := v_match.scheduled_kickoff - interval '30 minutes';
  IF v_now < v_deadline THEN
    RAISE EXCEPTION 'DSP_DIRECT_SUBMISSION_OPEN: Kirim atau ubah DSP langsung sebelum %', v_deadline;
  END IF;
  IF v_match.scheduled_kickoff <= v_now THEN
    RAISE EXCEPTION 'DSP_KICKOFF_PASSED: Perubahan DSP tidak dapat diajukan setelah jadwal kick-off';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.match_lineup_change_requests request_row
    WHERE request_row.match_id = p_match_id AND request_row.team_id = p_team_id
      AND request_row.status = 'PENDING'
  ) THEN
    RAISE EXCEPTION 'DSP_CHANGE_ALREADY_PENDING: Tunggu keputusan petugas atau batalkan permintaan sebelumnya';
  END IF;

  INSERT INTO public.match_lineup_change_requests (
    match_id, team_id, requested_by, requested_players
  ) VALUES (
    p_match_id, p_team_id, v_actor, p_players
  ) RETURNING id INTO v_request_id;

  INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_id, metadata)
  VALUES ('MATCH_LINEUP_CHANGE_REQUESTED', 'event_match_team', p_match_id, v_actor,
    jsonb_build_object('team_id', p_team_id, 'request_id', v_request_id));

  RETURN jsonb_build_object(
    'pending_approval', true,
    'request_id', v_request_id,
    'status', 'PENDING',
    'requested_at', v_now,
    'deadline_at', v_deadline
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_match_lineup_change_status_rpc(
  p_match_id uuid,
  p_team_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_match public.event_matches%ROWTYPE;
  v_team public.event_teams%ROWTYPE;
  v_is_manager boolean;
  v_latest jsonb;
  v_now timestamptz := clock_timestamp();
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;
  SELECT * INTO v_team FROM public.event_teams WHERE id = p_team_id;
  IF NOT FOUND OR v_team.id NOT IN (v_match.home_team_id, v_match.away_team_id)
    OR v_team.event_id <> v_match.event_id THEN
    RAISE EXCEPTION 'Tim tidak termasuk dalam pertandingan ini';
  END IF;

  v_is_manager := coalesce(v_team.manager_user_id = v_actor
    OR (v_team.club_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.club_managers manager_row
      WHERE manager_row.club_id = v_team.club_id
        AND manager_row.user_id = v_actor AND manager_row.is_active
    ))
    OR (v_team.school_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.school_managers manager_row
      WHERE manager_row.school_id = v_team.school_id
        AND manager_row.user_id = v_actor AND manager_row.is_active
    )), false);
  IF NOT v_is_manager AND NOT coalesce(public.can_operate_match_checkin(v_actor, p_match_id), false) THEN
    RAISE EXCEPTION 'Anda tidak berwenang melihat status perubahan DSP tim ini';
  END IF;

  SELECT jsonb_build_object(
    'id', request_row.id,
    'status', request_row.status,
    'requested_at', request_row.requested_at,
    'requested_by_name', requester.full_name,
    'reviewed_at', request_row.reviewed_at,
    'reviewed_by_name', reviewer.full_name,
    'review_note', request_row.review_note
  ) INTO v_latest
  FROM public.match_lineup_change_requests request_row
  LEFT JOIN public.profiles requester ON requester.id = request_row.requested_by
  LEFT JOIN public.profiles reviewer ON reviewer.id = request_row.reviewed_by
  WHERE request_row.match_id = p_match_id AND request_row.team_id = p_team_id
  ORDER BY request_row.requested_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'match_id', p_match_id,
    'team_id', p_team_id,
    'scheduled_kickoff', v_match.scheduled_kickoff,
    'deadline_at', v_match.scheduled_kickoff - interval '30 minutes',
    'submission_state', CASE
      WHEN v_match.status::text NOT IN ('scheduled', 'postponed')
        OR v_match.status_code::text NOT IN ('scheduled', 'postponed') OR v_match.finalized_at IS NOT NULL
        OR v_match.scheduled_kickoff <= v_now THEN 'CLOSED'
      WHEN v_now < v_match.scheduled_kickoff - interval '30 minutes' THEN 'OPEN'
      ELSE 'APPROVAL_REQUIRED'
    END,
    'latest_request', v_latest
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_pending_match_lineup_change_requests_rpc(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_match public.event_matches%ROWTYPE;
  v_rows jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT public.can_operate_match_checkin(v_actor, p_match_id) THEN
    RAISE EXCEPTION 'Anda tidak berwenang meninjau perubahan DSP pertandingan ini';
  END IF;
  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', request_row.id,
    'team_id', request_row.team_id,
    'team_name', team_row.team_name,
    'requested_by', request_row.requested_by,
    'requested_by_name', requester.full_name,
    'requested_at', request_row.requested_at,
    'players', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'player_name', player_row.full_name,
        'jersey_number', roster_row.jersey_number,
        'lineup_role', item.value->>'lineup_role',
        'position', item.value->>'position',
        'is_captain', coalesce((item.value->>'is_captain')::boolean, false)
      ) ORDER BY roster_row.jersey_number), '[]'::jsonb)
      FROM jsonb_array_elements(request_row.requested_players) item(value)
      JOIN public.event_team_rosters roster_row
        ON roster_row.id = (item.value->>'roster_id')::uuid
        AND roster_row.team_id = request_row.team_id
        AND roster_row.player_id = (item.value->>'player_id')::uuid
      JOIN public.players player_row ON player_row.id = roster_row.player_id
    )
  ) ORDER BY request_row.requested_at), '[]'::jsonb)
  INTO v_rows
  FROM public.match_lineup_change_requests request_row
  JOIN public.event_teams team_row ON team_row.id = request_row.team_id
  LEFT JOIN public.profiles requester ON requester.id = request_row.requested_by
  WHERE request_row.match_id = p_match_id AND request_row.status = 'PENDING';

  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_match_lineup_change_rpc(
  p_request_id uuid,
  p_decision text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_request public.match_lineup_change_requests%ROWTYPE;
  v_match public.event_matches%ROWTYPE;
  v_result jsonb;
  v_note text := nullif(btrim(p_note), '');
  v_now timestamptz := clock_timestamp();
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF upper(coalesce(p_decision, '')) NOT IN ('APPROVE', 'REJECT') THEN
    RAISE EXCEPTION 'Keputusan harus APPROVE atau REJECT';
  END IF;
  IF length(coalesce(p_note, '')) > 500 THEN
    RAISE EXCEPTION 'Catatan persetujuan maksimal 500 karakter';
  END IF;

  SELECT * INTO v_request
  FROM public.match_lineup_change_requests
  WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'PENDING' THEN
    RAISE EXCEPTION 'DSP_REQUEST_NOT_PENDING: Permintaan tidak ditemukan atau sudah ditinjau';
  END IF;
  SELECT * INTO v_match FROM public.event_matches WHERE id = v_request.match_id FOR UPDATE;
  IF NOT public.can_operate_match_checkin(v_actor, v_request.match_id) THEN
    RAISE EXCEPTION 'Anda tidak berwenang meninjau perubahan DSP pertandingan ini';
  END IF;
  IF v_request.requested_by = v_actor THEN
    RAISE EXCEPTION 'DSP_SELF_APPROVAL_BLOCKED: Pemohon tidak dapat menyetujui permintaannya sendiri';
  END IF;
  IF v_match.status::text NOT IN ('scheduled', 'postponed')
    OR v_match.status_code::text NOT IN ('scheduled', 'postponed')
    OR v_match.finalized_at IS NOT NULL OR v_match.scheduled_kickoff <= v_now THEN
    RAISE EXCEPTION 'DSP_REVIEW_WINDOW_CLOSED: Perubahan DSP harus ditinjau sebelum kick-off';
  END IF;

  IF upper(p_decision) = 'REJECT' THEN
    UPDATE public.match_lineup_change_requests
    SET status = 'REJECTED', reviewed_by = v_actor, reviewed_at = v_now, review_note = v_note
    WHERE id = p_request_id;
    INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_id, metadata)
    VALUES ('MATCH_LINEUP_CHANGE_REJECTED', 'event_match_team', v_request.match_id, v_actor,
      jsonb_build_object('team_id', v_request.team_id, 'request_id', p_request_id, 'note', v_note));
    RETURN jsonb_build_object('approved', false, 'status', 'REJECTED', 'request_id', p_request_id);
  END IF;

  UPDATE public.match_lineup_change_requests
  SET status = 'APPROVED', reviewed_by = v_actor, reviewed_at = v_now, review_note = v_note
  WHERE id = p_request_id;
  PERFORM set_config('app.approving_match_lineup_request', p_request_id::text, true);
  v_result := public.save_match_team_lineup_rpc(
    v_request.match_id, v_request.team_id, v_request.requested_players
  );
  INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_id, metadata)
  VALUES ('MATCH_LINEUP_CHANGE_APPROVED', 'event_match_team', v_request.match_id, v_actor,
    jsonb_build_object('team_id', v_request.team_id, 'request_id', p_request_id, 'note', v_note));
  RETURN jsonb_build_object('approved', true, 'status', 'APPROVED', 'request_id', p_request_id,
    'lineup_result', v_result);
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_match_lineup_submission_deadline()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match_id uuid;
  v_team_id uuid;
  v_deadline timestamptz;
  v_request_id uuid;
  v_actor uuid := (SELECT auth.uid());
  v_now timestamptz := clock_timestamp();
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_match_id := OLD.match_id;
    v_team_id := OLD.team_id;
  ELSE
    v_match_id := NEW.match_id;
    v_team_id := NEW.team_id;
  END IF;

  SELECT match_row.scheduled_kickoff - interval '30 minutes'
  INTO v_deadline
  FROM public.event_matches match_row
  WHERE match_row.id = v_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;
  IF v_now < v_deadline THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  v_request_id := nullif(current_setting('app.approving_match_lineup_request', true), '')::uuid;
  IF v_request_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.match_lineup_change_requests request_row
    WHERE request_row.id = v_request_id
      AND request_row.match_id = v_match_id
      AND request_row.team_id = v_team_id
      AND request_row.status = 'APPROVED'
      AND request_row.reviewed_by = v_actor
  ) THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'DSP_APPROVAL_REQUIRED: Lewat batas T-30, perubahan DSP harus disetujui Panitia, Wasit, atau Match Commissioner';
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_match_lineup_submission_deadline() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS enforce_match_lineup_submission_deadline_trigger ON public.match_lineups;
CREATE TRIGGER enforce_match_lineup_submission_deadline_trigger
BEFORE INSERT OR UPDATE OR DELETE ON public.match_lineups
FOR EACH ROW EXECUTE FUNCTION public.enforce_match_lineup_submission_deadline();

REVOKE ALL ON FUNCTION public.request_match_lineup_change_rpc(uuid, uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_match_lineup_change_status_rpc(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_pending_match_lineup_change_requests_rpc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_match_lineup_change_rpc(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_match_lineup_change_rpc(uuid, uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_match_lineup_change_status_rpc(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_pending_match_lineup_change_requests_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_match_lineup_change_rpc(uuid, text, text) TO authenticated;

COMMIT;