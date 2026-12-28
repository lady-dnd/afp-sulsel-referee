-- DRAFT OFFLINE: approval and isolated staging verification required before use.
-- Adds event-scoped jersey reservations and aligns the roster -> DSP -> check-in flow.
-- Apply only after a backup and preflight on an isolated test database.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $preflight$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.event_team_rosters') IS NULL
    OR to_regclass('public.event_matches') IS NULL
    OR to_regclass('public.match_lineups') IS NULL
    OR to_regclass('public.match_player_checkins') IS NULL
    OR to_regclass('public.match_player_checkin_audit') IS NULL
    OR to_regclass('public.match_card_fines') IS NULL
    OR to_regclass('public.match_incidents') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: tournament roster, match, DSP, discipline, or check-in tables are missing';
  END IF;

  IF to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL
    OR to_regprocedure('public.can_operate_match_checkin(uuid,uuid)') IS NULL
    OR to_regprocedure('public.validate_team_roster_screening(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected authorization or roster-screening helpers are missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.event_team_rosters roster_row
    JOIN public.event_teams team_row ON team_row.id = roster_row.team_id
    WHERE team_row.status::text = 'OFFICIALLY_APPROVED' OR team_row.roster_locked
    GROUP BY team_row.event_id, team_row.id, roster_row.player_id
    HAVING count(DISTINCT roster_row.jersey_number) > 1
  ) THEN
    RAISE EXCEPTION 'Preflight failed: an approved roster has conflicting jersey numbers for one player';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.event_team_rosters roster_row
    JOIN public.event_teams team_row ON team_row.id = roster_row.team_id
    WHERE team_row.status::text = 'OFFICIALLY_APPROVED' OR team_row.roster_locked
    GROUP BY team_row.event_id, roster_row.player_id
    HAVING count(DISTINCT team_row.id) > 1 OR count(DISTINCT roster_row.jersey_number) > 1
  ) THEN
    RAISE EXCEPTION 'Preflight failed: an approved player has multiple event jersey assignments';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.event_team_rosters'::regclass
      AND conname = 'uq_team_jersey' AND contype = 'u'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: expected uq_team_jersey constraint is missing';
  END IF;

  IF (
    SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND (table_name, column_name) IN (
      ('event_teams', 'registration_state'), ('event_teams', 'manager_user_id'),
      ('event_teams', 'club_id'), ('event_teams', 'school_id'),
      ('event_team_rosters', 'id'), ('event_team_rosters', 'team_id'),
      ('event_team_rosters', 'player_id'), ('event_team_rosters', 'jersey_number'),
      ('event_team_rosters', 'position'), ('event_team_rosters', 'is_captain'),
      ('event_team_rosters', 'screening_status'), ('match_lineups', 'roster_id'),
      ('match_lineups', 'lineup_role'), ('match_lineups', 'is_captain'),
      ('match_player_checkin_audit', 'action'), ('match_player_checkin_audit', 'reason')
    )
  ) <> 16 THEN
    RAISE EXCEPTION 'Preflight failed: tournament roster or DSP/check-in audit columns differ from expected contracts';
  END IF;

  IF to_regclass('public.event_player_jersey_locks') IS NOT NULL AND (
    SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'event_player_jersey_locks'
      AND (column_name, data_type) IN (
        ('event_id', 'uuid'), ('team_id', 'uuid'), ('player_id', 'uuid'),
        ('jersey_number', 'integer'), ('locked_at', 'timestamp with time zone')
      )
  ) <> 5 THEN
    RAISE EXCEPTION 'Preflight failed: existing event_player_jersey_locks table has an incompatible structure';
  END IF;
END;
$preflight$;

CREATE TABLE IF NOT EXISTS public.event_player_jersey_locks (
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.event_teams(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE RESTRICT,
  jersey_number integer NOT NULL CHECK (jersey_number BETWEEN 1 AND 99),
  locked_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_player_jersey_locks_event_player_key UNIQUE (event_id, player_id),
  CONSTRAINT event_player_jersey_locks_team_number_key UNIQUE (team_id, jersey_number)
);

ALTER TABLE public.event_player_jersey_locks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.event_player_jersey_locks FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.event_player_jersey_locks TO service_role;

CREATE INDEX IF NOT EXISTS idx_event_player_jersey_locks_player
  ON public.event_player_jersey_locks (player_id, event_id);

ALTER TABLE public.event_team_rosters DROP CONSTRAINT IF EXISTS uq_team_jersey;
ALTER TABLE public.event_team_rosters
  ADD CONSTRAINT uq_team_jersey UNIQUE (team_id, jersey_number) DEFERRABLE INITIALLY IMMEDIATE;

CREATE OR REPLACE FUNCTION public.sync_event_player_jersey_locks()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status::text IN ('WITHDRAWN', 'REJECTED') OR NEW.registration_state::text = 'WITHDRAWN' THEN
    DELETE FROM public.event_player_jersey_locks WHERE team_id = NEW.id;
    RETURN NEW;
  END IF;

  IF NEW.status::text = 'OFFICIALLY_APPROVED' OR NEW.roster_locked THEN
    INSERT INTO public.event_player_jersey_locks (event_id, team_id, player_id, jersey_number)
    SELECT NEW.event_id, roster_row.team_id, roster_row.player_id, roster_row.jersey_number
    FROM public.event_team_rosters roster_row
    WHERE roster_row.team_id = NEW.id
    ON CONFLICT DO NOTHING;

    IF EXISTS (
      SELECT 1
      FROM public.event_team_rosters roster_row
      LEFT JOIN public.event_player_jersey_locks lock_row
        ON lock_row.event_id = NEW.event_id AND lock_row.player_id = roster_row.player_id
      WHERE roster_row.team_id = NEW.id
        AND (lock_row.player_id IS NULL OR lock_row.team_id <> NEW.id
          OR lock_row.jersey_number <> roster_row.jersey_number)
    ) THEN
      RAISE EXCEPTION 'JERSEY_NUMBER_LOCKED: nomor punggung roster tidak sesuai dengan kunci turnamen';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_event_player_jersey_locks() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sync_event_player_jersey_locks_trigger ON public.event_teams;
CREATE TRIGGER sync_event_player_jersey_locks_trigger
AFTER INSERT OR UPDATE OF status, roster_locked, registration_state ON public.event_teams
FOR EACH ROW EXECUTE FUNCTION public.sync_event_player_jersey_locks();

CREATE OR REPLACE FUNCTION public.enforce_event_player_jersey_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_id uuid;
  v_team_status text;
  v_roster_locked boolean;
  v_lock public.event_player_jersey_locks%ROWTYPE;
BEGIN
  SELECT team_row.event_id, team_row.status::text, team_row.roster_locked
  INTO v_event_id, v_team_status, v_roster_locked
  FROM public.event_teams team_row WHERE team_row.id = NEW.team_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tim turnamen tidak ditemukan'; END IF;

  SELECT * INTO v_lock
  FROM public.event_player_jersey_locks lock_row
  WHERE lock_row.event_id = v_event_id AND lock_row.player_id = NEW.player_id;

  IF FOUND AND (v_lock.team_id <> NEW.team_id OR v_lock.jersey_number <> NEW.jersey_number) THEN
    RAISE EXCEPTION 'JERSEY_NUMBER_LOCKED: nomor pemain sudah tetap untuk turnamen ini';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.event_player_jersey_locks lock_row
    WHERE lock_row.event_id = v_event_id AND lock_row.team_id = NEW.team_id
      AND lock_row.jersey_number = NEW.jersey_number AND lock_row.player_id <> NEW.player_id
  ) THEN
    RAISE EXCEPTION 'JERSEY_NUMBER_LOCKED: nomor ini sudah dicadangkan untuk pemain lain';
  END IF;

  IF NOT FOUND AND (v_team_status = 'OFFICIALLY_APPROVED' OR v_roster_locked) THEN
    INSERT INTO public.event_player_jersey_locks (event_id, team_id, player_id, jersey_number)
    VALUES (v_event_id, NEW.team_id, NEW.player_id, NEW.jersey_number);
  END IF;

  RETURN NEW;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'JERSEY_NUMBER_LOCKED: pemain atau nomor sudah dikunci untuk turnamen ini';
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_event_player_jersey_lock() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS enforce_event_player_jersey_lock_trigger ON public.event_team_rosters;
CREATE TRIGGER enforce_event_player_jersey_lock_trigger
BEFORE INSERT OR UPDATE OF team_id, player_id, jersey_number ON public.event_team_rosters
FOR EACH ROW EXECUTE FUNCTION public.enforce_event_player_jersey_lock();

CREATE OR REPLACE FUNCTION public.prevent_roster_removal_after_checkin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.match_player_checkins checkin_row
    WHERE checkin_row.roster_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'ROSTER_PLAYER_ALREADY_CHECKED_IN: pemain yang pernah check-in tidak dapat dikeluarkan dari roster';
  END IF;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_roster_removal_after_checkin() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS prevent_roster_removal_after_checkin_trigger ON public.event_team_rosters;
CREATE TRIGGER prevent_roster_removal_after_checkin_trigger
BEFORE DELETE ON public.event_team_rosters
FOR EACH ROW EXECUTE FUNCTION public.prevent_roster_removal_after_checkin();

INSERT INTO public.event_player_jersey_locks (event_id, team_id, player_id, jersey_number)
SELECT team_row.event_id, team_row.id, roster_row.player_id, roster_row.jersey_number
FROM public.event_teams team_row
JOIN public.event_team_rosters roster_row ON roster_row.team_id = team_row.id
WHERE team_row.status::text = 'OFFICIALLY_APPROVED' OR team_row.roster_locked
ON CONFLICT DO NOTHING;

DO $backfill_check$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.event_teams team_row
    JOIN public.event_team_rosters roster_row ON roster_row.team_id = team_row.id
    LEFT JOIN public.event_player_jersey_locks lock_row
      ON lock_row.event_id = team_row.event_id AND lock_row.player_id = roster_row.player_id
    WHERE (team_row.status::text = 'OFFICIALLY_APPROVED' OR team_row.roster_locked)
      AND (lock_row.player_id IS NULL OR lock_row.team_id <> team_row.id
        OR lock_row.jersey_number <> roster_row.jersey_number)
  ) THEN
    RAISE EXCEPTION 'Backfill failed: approved roster conflicts with a jersey lock';
  END IF;
END;
$backfill_check$;

CREATE OR REPLACE FUNCTION public.get_team_jersey_locks_rpc(p_team_id uuid)
RETURNS TABLE (player_id uuid, jersey_number integer, locked_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_team public.event_teams%ROWTYPE;
  v_event public.events%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_team FROM public.event_teams WHERE id = p_team_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tim turnamen tidak ditemukan'; END IF;
  SELECT * INTO v_event FROM public.events WHERE id = v_team.event_id;

  IF NOT (
    v_team.manager_user_id = v_actor
    OR (v_team.club_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.club_managers manager_row
      WHERE manager_row.club_id = v_team.club_id AND manager_row.user_id = v_actor AND manager_row.is_active
    ))
    OR (v_team.school_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.school_managers manager_row
      WHERE manager_row.school_id = v_team.school_id AND manager_row.user_id = v_actor AND manager_row.is_active
    ))
    OR public.is_admin_provinsi(v_actor)
    OR (public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_actor, v_event.kabupaten_kota_id))
    OR (public.has_role(v_actor, 'panitia'::public.app_role)
      AND v_actor IN (v_event.created_by, v_event.organizer_user_id))
  ) THEN RAISE EXCEPTION 'Anda tidak berwenang melihat kunci nomor tim ini'; END IF;

  RETURN QUERY
  SELECT lock_row.player_id, lock_row.jersey_number, lock_row.locked_at
  FROM public.event_player_jersey_locks lock_row
  WHERE lock_row.team_id = p_team_id
  ORDER BY lock_row.jersey_number;
END;
$$;

REVOKE ALL ON FUNCTION public.get_team_jersey_locks_rpc(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_team_jersey_locks_rpc(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.match_player_ineligibility_reason(p_match_id uuid, p_player_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match public.event_matches%ROWTYPE;
  v_team public.event_teams%ROWTYPE;
  v_roster public.event_team_rosters%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_unpaid_amount numeric(12, 2) := 0;
  v_red_card boolean := false;
  v_yellow_count integer := 0;
  v_reason_code text;
  v_reason text;
BEGIN
  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('reason_code', 'MATCH_NOT_FOUND', 'reason', 'Pertandingan tidak ditemukan',
      'unpaid_fine_amount', 0, 'discipline_status', 'UNKNOWN');
  END IF;

  SELECT team_row.* INTO v_team
  FROM public.event_teams team_row
  JOIN public.event_team_rosters roster_row ON roster_row.team_id = team_row.id
  WHERE team_row.id IN (v_match.home_team_id, v_match.away_team_id)
    AND team_row.event_id = v_match.event_id AND roster_row.player_id = p_player_id
  LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('reason_code', 'WRONG_MATCH_TEAM',
      'reason', 'Pemain tidak terdaftar pada tim di pertandingan ini',
      'unpaid_fine_amount', 0, 'discipline_status', 'UNKNOWN');
  END IF;
  SELECT * INTO v_roster
  FROM public.event_team_rosters roster_row
  WHERE roster_row.team_id = v_team.id AND roster_row.player_id = p_player_id;

  SELECT * INTO v_player FROM public.players WHERE id = p_player_id;

  SELECT coalesce(sum(fine_row.fine_amount), 0)
  INTO v_unpaid_amount
  FROM public.match_card_fines fine_row
  WHERE fine_row.event_id = v_match.event_id AND fine_row.match_id <> p_match_id
    AND fine_row.player_id = p_player_id AND fine_row.payment_status::text = 'UNPAID';

  SELECT coalesce(bool_or(incident.incident_type_code::text = 'red_card'), false)
  INTO v_red_card
  FROM public.match_incidents incident
  JOIN public.event_matches prior_match ON prior_match.id = incident.match_id
  WHERE prior_match.event_id = v_match.event_id AND prior_match.id <> p_match_id
    AND prior_match.status_code::text = 'completed' AND prior_match.match_date <= v_match.match_date
    AND incident.player_id = p_player_id AND incident.incident_type_code::text = 'red_card';

  SELECT count(*)::integer
  INTO v_yellow_count
  FROM public.match_incidents incident
  JOIN public.event_matches prior_match ON prior_match.id = incident.match_id
  WHERE prior_match.event_id = v_match.event_id AND prior_match.id <> p_match_id
    AND prior_match.status_code::text = 'completed'
    AND incident.player_id = p_player_id AND incident.incident_type_code::text = 'yellow_card';

  IF NOT v_player.is_verified OR v_player.verification_status::text <> 'verified' THEN
    v_reason_code := 'PLAYER_UNVERIFIED';
    v_reason := 'Identitas pemain belum terverifikasi';
  ELSIF v_team.status::text <> 'OFFICIALLY_APPROVED' THEN
    v_reason_code := 'TEAM_NOT_APPROVED';
    v_reason := 'Tim belum disahkan untuk bertanding';
  ELSIF NOT v_team.roster_locked THEN
    v_reason_code := 'ROSTER_NOT_LOCKED';
    v_reason := 'Roster tim belum dikunci';
  ELSIF v_roster.screening_status::text = 'SUSPENDED' THEN
    v_reason_code := 'SUSPENDED';
    v_reason := 'Pemain berstatus terkena sanksi';
  ELSIF v_roster.screening_status::text <> 'ELIGIBLE' THEN
    v_reason_code := 'SCREENING_FAILED';
    v_reason := 'Pemain tidak lolos screening roster';
  ELSIF v_unpaid_amount > 0 THEN
    v_reason_code := 'UNPAID_FINE';
    v_reason := 'Pemain memiliki denda kartu yang belum lunas';
  ELSIF v_red_card OR v_yellow_count >= 2 THEN
    v_reason_code := 'SUSPENDED';
    v_reason := CASE WHEN v_red_card THEN 'Pemain terkena sanksi kartu merah'
      ELSE 'Pemain terkena sanksi akumulasi kartu kuning' END;
  END IF;

  RETURN jsonb_build_object(
    'reason_code', v_reason_code,
    'reason', v_reason,
    'unpaid_fine_amount', v_unpaid_amount,
    'discipline_status', CASE
      WHEN v_red_card THEN 'SUSPENDED_RED_CARD'
      WHEN v_yellow_count >= 2 THEN 'SUSPENDED_YELLOW_ACCUMULATION'
      WHEN v_roster.screening_status::text = 'SUSPENDED' THEN 'SUSPENDED_ROSTER'
      ELSE 'CLEAR'
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.match_player_ineligibility_reason(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_manager_tournament_roster_rpc(p_team_id uuid, p_roster jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_team public.event_teams%ROWTYPE;
  v_category public.event_categories%ROWTYPE;
  v_count integer;
  v_goalkeepers integer;
  v_captains integer;
  v_screening jsonb;
BEGIN
  IF v_actor IS NULL OR p_roster IS NULL OR jsonb_typeof(p_roster) <> 'array' THEN
    RAISE EXCEPTION 'Authentication and a JSON roster array are required';
  END IF;
  SELECT * INTO v_team FROM public.event_teams WHERE id = p_team_id FOR UPDATE;
  IF NOT FOUND OR v_team.manager_user_id <> v_actor THEN
    RAISE EXCEPTION 'Team not found or manager is not authorized';
  END IF;
  IF v_team.registration_state <> 'CONFIRMED'
    OR v_team.status NOT IN ('DRAFT'::public.event_team_status, 'NEEDS_REVISION'::public.event_team_status)
    OR v_team.roster_locked THEN
    RAISE EXCEPTION 'Team roster is not editable';
  END IF;

  SELECT * INTO v_category FROM public.event_categories WHERE id = v_team.category_id;
  SELECT count(*) INTO v_count FROM jsonb_array_elements(p_roster);
  IF v_count < greatest(v_category.min_players, 10) OR v_count > least(v_category.max_players, 14) THEN
    RAISE EXCEPTION 'Roster must contain between % and % players', greatest(v_category.min_players, 10), least(v_category.max_players, 14);
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_roster) entry(value)
    WHERE entry.value->>'player_id' IS NULL
      OR entry.value->>'position' NOT IN ('GK', 'ANKER', 'FLANK', 'PIVOT', 'ALL_ROUND')
      OR coalesce(entry.value->>'jersey_number', '') !~ '^[0-9]{1,2}$'
      OR (entry.value->>'jersey_number')::integer NOT BETWEEN 1 AND 99
  ) THEN RAISE EXCEPTION 'Roster contains an invalid player, position, or jersey number'; END IF;
  IF (SELECT count(DISTINCT value->>'player_id') FROM jsonb_array_elements(p_roster)) <> v_count
    OR (SELECT count(DISTINCT (value->>'jersey_number')::integer) FROM jsonb_array_elements(p_roster)) <> v_count THEN
    RAISE EXCEPTION 'Players and jersey numbers must be unique';
  END IF;
  SELECT count(*) INTO v_goalkeepers FROM jsonb_array_elements(p_roster) entry(value) WHERE entry.value->>'position' = 'GK';
  SELECT count(*) INTO v_captains FROM jsonb_array_elements(p_roster) entry(value) WHERE coalesce(entry.value->>'is_captain', 'false') = 'true';
  IF v_goalkeepers < 2 THEN RAISE EXCEPTION 'A futsal roster requires at least two goalkeepers'; END IF;
  IF v_captains <> 1 THEN RAISE EXCEPTION 'A futsal roster requires exactly one captain'; END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_roster) entry(value)
    LEFT JOIN public.players player_row ON player_row.id = (entry.value->>'player_id')::uuid
    WHERE player_row.id IS NULL OR NOT player_row.is_verified
      OR player_row.verification_status <> 'verified'::public.player_verification_status
      OR (v_category.min_birth_date IS NOT NULL AND player_row.date_of_birth < v_category.min_birth_date)
      OR (v_category.max_birth_date IS NOT NULL AND player_row.date_of_birth > v_category.max_birth_date)
      OR (v_team.school_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.player_academic_history history_row
        WHERE history_row.player_id = player_row.id AND history_row.school_id = v_team.school_id
          AND history_row.is_current AND history_row.status = 'aktif'
      ))
      OR (v_team.club_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.player_club_affiliations affiliation_row
        WHERE affiliation_row.player_id = player_row.id AND affiliation_row.club_id = v_team.club_id AND affiliation_row.is_active
      ))
  ) THEN RAISE EXCEPTION 'Roster contains a player who is unverified, age-ineligible, or not affiliated'; END IF;

  SET CONSTRAINTS uq_team_jersey DEFERRED;

  DELETE FROM public.match_lineups lineup_row
  USING public.event_team_rosters roster_row
  WHERE roster_row.team_id = p_team_id AND lineup_row.roster_id = roster_row.id
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_roster) entry(value)
      WHERE (entry.value->>'player_id')::uuid = roster_row.player_id
    );

  DELETE FROM public.event_team_rosters roster_row
  WHERE roster_row.team_id = p_team_id
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_roster) entry(value)
      WHERE (entry.value->>'player_id')::uuid = roster_row.player_id
    );

  UPDATE public.event_team_rosters roster_row
  SET jersey_number = (entry.value->>'jersey_number')::integer,
      position = entry.value->>'position',
      is_captain = coalesce((entry.value->>'is_captain')::boolean, false)
  FROM jsonb_array_elements(p_roster) entry(value)
  WHERE roster_row.team_id = p_team_id
    AND roster_row.player_id = (entry.value->>'player_id')::uuid;

  INSERT INTO public.event_team_rosters (team_id, player_id, jersey_number, position, is_captain)
  SELECT p_team_id, (entry.value->>'player_id')::uuid,
    (entry.value->>'jersey_number')::integer, entry.value->>'position',
    coalesce((entry.value->>'is_captain')::boolean, false)
  FROM jsonb_array_elements(p_roster) entry(value)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.event_team_rosters roster_row
    WHERE roster_row.team_id = p_team_id AND roster_row.player_id = (entry.value->>'player_id')::uuid
  );

  SET CONSTRAINTS uq_team_jersey IMMEDIATE;
  v_screening := public.validate_team_roster_screening(p_team_id);
  RETURN jsonb_build_object('success', true, 'screening', v_screening);
END;
$$;

REVOKE ALL ON FUNCTION public.save_manager_tournament_roster_rpc(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_manager_tournament_roster_rpc(uuid, jsonb) TO authenticated;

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
  v_is_official boolean;
  v_starters integer;
  v_substitutes integer;
  v_goalkeepers integer;
  v_captains integer;
  v_bad_reason text;
  v_unlicensed_head_coach boolean := false;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_players IS NULL OR jsonb_typeof(p_players) <> 'array' THEN
    RAISE EXCEPTION 'Format pemain DSP tidak valid';
  END IF;

  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;
  SELECT * INTO v_team FROM public.event_teams WHERE id = p_team_id;
  IF NOT FOUND OR v_team.id NOT IN (v_match.home_team_id, v_match.away_team_id)
    OR v_team.event_id <> v_match.event_id THEN
    RAISE EXCEPTION 'Tim tidak termasuk dalam pertandingan ini';
  END IF;

  v_is_official := public.can_operate_match_checkin(v_actor, p_match_id);
  IF NOT (v_team.manager_user_id = v_actor OR (v_team.club_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.club_managers manager_row WHERE manager_row.club_id = v_team.club_id
      AND manager_row.user_id = v_actor AND manager_row.is_active
  )) OR (v_team.school_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.school_managers manager_row WHERE manager_row.school_id = v_team.school_id
      AND manager_row.user_id = v_actor AND manager_row.is_active
  )) OR v_is_official) THEN
    RAISE EXCEPTION 'Anda tidak berwenang mengubah DSP tim ini';
  END IF;
  IF NOT v_is_official AND (v_match.status_code::text NOT IN ('scheduled', 'postponed') OR v_match.finalized_at IS NOT NULL) THEN
    RAISE EXCEPTION 'DSP klub/sekolah terkunci setelah laga dimulai atau lembar disahkan';
  ELSIF v_is_official AND v_match.finalized_at IS NOT NULL THEN
    RAISE EXCEPTION 'Lembar pertandingan sudah disahkan';
  END IF;
  IF v_team.status::text <> 'OFFICIALLY_APPROVED' OR NOT v_team.roster_locked THEN
    RAISE EXCEPTION 'Tim belum disahkan dan roster belum dikunci';
  END IF;

  WITH supplied AS (
    SELECT (item->>'roster_id')::uuid AS roster_id,
      (item->>'player_id')::uuid AS player_id,
      item->>'lineup_role' AS lineup_role,
      item->>'position' AS position,
      coalesce((item->>'is_captain')::boolean, false) AS is_captain
    FROM jsonb_array_elements(p_players) item
  )
  SELECT count(*) FILTER (WHERE lineup_role = 'STARTER'),
    count(*) FILTER (WHERE lineup_role = 'SUBSTITUTE'),
    count(*) FILTER (WHERE lineup_role = 'STARTER' AND position = 'GK'),
    count(*) FILTER (WHERE is_captain)
  INTO v_starters, v_substitutes, v_goalkeepers, v_captains FROM supplied;

  IF v_starters <> 5 THEN RAISE EXCEPTION 'Tepat 5 pemain starter diperlukan'; END IF;
  IF v_goalkeepers <> 1 THEN RAISE EXCEPTION 'Tepat 1 kiper di antaranya diperlukan'; END IF;
  IF v_substitutes > 9 THEN RAISE EXCEPTION 'Maksimal 9 pemain cadangan diperbolehkan'; END IF;
  IF v_captains <> 1 THEN RAISE EXCEPTION 'Tepat 1 kapten diperlukan'; END IF;
  IF (SELECT count(DISTINCT (item->>'player_id')::uuid) FROM jsonb_array_elements(p_players) item) <> jsonb_array_length(p_players) THEN
    RAISE EXCEPTION 'Pemain tidak boleh didaftarkan lebih dari satu kali';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_players) item
    LEFT JOIN public.event_team_rosters roster_row
      ON roster_row.id = (item->>'roster_id')::uuid AND roster_row.team_id = p_team_id
      AND roster_row.player_id = (item->>'player_id')::uuid
    WHERE roster_row.id IS NULL
      OR item->>'lineup_role' NOT IN ('STARTER', 'SUBSTITUTE')
      OR item->>'position' NOT IN ('GK', 'ANKER', 'FLANK', 'PIVOT', 'ALL_ROUND')
  ) THEN RAISE EXCEPTION 'Pemain harus berasal dari roster resmi'; END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_players) item
    JOIN public.event_team_rosters roster_row ON roster_row.id = (item->>'roster_id')::uuid
      AND roster_row.team_id = p_team_id AND roster_row.player_id = (item->>'player_id')::uuid
    WHERE public.match_player_ineligibility_reason(p_match_id, roster_row.player_id)->>'reason' IS NOT NULL
  ) THEN
    SELECT public.match_player_ineligibility_reason(p_match_id, roster_row.player_id)->>'reason'
    INTO v_bad_reason
    FROM jsonb_array_elements(p_players) item
    JOIN public.event_team_rosters roster_row ON roster_row.id = (item->>'roster_id')::uuid
      AND roster_row.team_id = p_team_id AND roster_row.player_id = (item->>'player_id')::uuid
    WHERE public.match_player_ineligibility_reason(p_match_id, roster_row.player_id)->>'reason' IS NOT NULL
    LIMIT 1;
    RAISE EXCEPTION 'Pemain tidak memenuhi syarat DSP: %', v_bad_reason;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('lineup_id', l.id, 'roster_id', l.roster_id,
    'player_id', l.player_id, 'jersey_number', l.jersey_number, 'lineup_role', l.lineup_role,
    'position', l.position, 'is_captain', l.is_captain) ORDER BY l.jersey_number), '[]'::jsonb)
  INTO v_old FROM public.match_lineups l WHERE l.match_id = p_match_id AND l.team_id = p_team_id;

  WITH undone AS (
    UPDATE public.match_player_checkins checkin_row
    SET undone_at = now(), undone_by = v_actor,
        undo_reason = 'DSP diubah: pemain dikeluarkan dari susunan.'
    WHERE checkin_row.match_id = p_match_id AND checkin_row.undone_at IS NULL
      AND EXISTS (SELECT 1 FROM public.match_lineups old_lineup
        WHERE old_lineup.match_id = p_match_id AND old_lineup.team_id = p_team_id
          AND old_lineup.player_id = checkin_row.player_id)
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_players) item
        WHERE (item->>'player_id')::uuid = checkin_row.player_id)
    RETURNING checkin_row.match_id, checkin_row.player_id
  )
  INSERT INTO public.match_player_checkin_audit (match_id, player_id, action, performed_by, reason)
  SELECT match_id, player_id, 'UNDO', v_actor, 'DSP diubah: pemain dikeluarkan dari susunan.'
  FROM undone;

  DELETE FROM public.match_lineups WHERE match_id = p_match_id AND team_id = p_team_id;
  INSERT INTO public.match_lineups (match_id, team_id, player_id, roster_id, jersey_number, lineup_role, position, is_captain)
  SELECT p_match_id, p_team_id, roster_row.player_id, roster_row.id, roster_row.jersey_number,
    (item->>'lineup_role')::public.match_lineup_role, (item->>'position')::varchar,
    coalesce((item->>'is_captain')::boolean, false)
  FROM jsonb_array_elements(p_players) item
  JOIN public.event_team_rosters roster_row ON roster_row.id = (item->>'roster_id')::uuid
    AND roster_row.team_id = p_team_id AND roster_row.player_id = (item->>'player_id')::uuid;

  SELECT coalesce(jsonb_agg(jsonb_build_object('lineup_id', l.id, 'roster_id', l.roster_id,
    'player_id', l.player_id, 'jersey_number', l.jersey_number, 'lineup_role', l.lineup_role,
    'position', l.position, 'is_captain', l.is_captain) ORDER BY l.jersey_number), '[]'::jsonb)
  INTO v_new FROM public.match_lineups l WHERE l.match_id = p_match_id AND l.team_id = p_team_id;
  INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_id, old_data, new_data, metadata)
  VALUES ('MATCH_LINEUP_SAVED', 'event_match_team', p_match_id, v_actor, v_old, v_new,
    jsonb_build_object('team_id', p_team_id, 'saved_by', CASE WHEN v_is_official THEN 'match_official' ELSE 'club_manager' END));

  SELECT EXISTS (
    SELECT 1 FROM public.organization_official_affiliations affiliation
    JOIN public.tournament_official_directory official ON official.id = affiliation.official_id
    WHERE (affiliation.club_id = v_team.club_id OR affiliation.school_id = v_team.school_id)
      AND affiliation.role = 'HEAD_COACH' AND official.is_active
      AND official.license_type IS NOT NULL AND official.license_type NOT IN ('Belum Berlisensi')
  ) INTO v_unlicensed_head_coach;

  RETURN jsonb_build_object('ok', true, 'lineup', v_new, 'coach_warning', NOT v_unlicensed_head_coach);
END;
$$;

REVOKE ALL ON FUNCTION public.save_match_team_lineup_rpc(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_match_team_lineup_rpc(uuid, uuid, jsonb) TO authenticated;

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
  IF NOT (public.can_operate_match_checkin(v_actor, p_match_id) OR v_team.manager_user_id = v_actor
    OR (v_team.club_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.club_managers manager_row
      WHERE manager_row.club_id = v_team.club_id AND manager_row.user_id = v_actor AND manager_row.is_active))
    OR (v_team.school_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.school_managers manager_row
      WHERE manager_row.school_id = v_team.school_id AND manager_row.user_id = v_actor AND manager_row.is_active))) THEN
    RAISE EXCEPTION 'Anda tidak berwenang membuka editor DSP tim ini';
  END IF;

  SELECT jsonb_build_object(
    'match', jsonb_build_object('id', v_match.id, 'match_date', v_match.match_date,
      'kickoff_time', v_match.kickoff_time, 'court_name', coalesce(v_match.court_name, v_match.venue_court),
      'stage_round', v_match.stage_round, 'status', v_match.status_code, 'finalized_at', v_match.finalized_at),
    'team', jsonb_build_object('id', v_team.id, 'name', v_team.team_name,
      'status', v_team.status, 'roster_locked', v_team.roster_locked),
    'roster', coalesce((
      SELECT jsonb_agg(jsonb_build_object('roster_id', roster_row.id, 'player_id', roster_row.player_id,
        'player_name', player_row.full_name, 'jersey_number', roster_row.jersey_number,
        'position', roster_row.position, 'screening_status', roster_row.screening_status,
        'is_captain', roster_row.is_captain,
        'eligible', public.match_player_ineligibility_reason(p_match_id, player_row.id)->>'reason' IS NULL,
        'reason', public.match_player_ineligibility_reason(p_match_id, player_row.id)->>'reason')
        ORDER BY roster_row.jersey_number)
      FROM public.event_team_rosters roster_row
      JOIN public.players player_row ON player_row.id = roster_row.player_id
      WHERE roster_row.team_id = p_team_id
    ), '[]'::jsonb),
    'lineup', coalesce((SELECT jsonb_agg(jsonb_build_object('lineup_id', lineup_row.id,
      'roster_id', lineup_row.roster_id, 'player_id', lineup_row.player_id,
      'jersey_number', lineup_row.jersey_number, 'lineup_role', lineup_row.lineup_role,
      'position', lineup_row.position, 'is_captain', lineup_row.is_captain)
      ORDER BY lineup_row.jersey_number)
      FROM public.match_lineups lineup_row WHERE lineup_row.match_id = p_match_id AND lineup_row.team_id = p_team_id), '[]'::jsonb),
    'previous_lineup', coalesce((
      SELECT jsonb_agg(jsonb_build_object('roster_id', lineup_row.roster_id,
        'player_id', lineup_row.player_id, 'lineup_role', lineup_row.lineup_role,
        'position', lineup_row.position, 'is_captain', lineup_row.is_captain)
        ORDER BY lineup_row.jersey_number)
      FROM public.match_lineups lineup_row
      WHERE lineup_row.team_id = p_team_id AND lineup_row.match_id = (
        SELECT prior_match.id FROM public.event_matches prior_match
        WHERE prior_match.event_id = v_match.event_id AND prior_match.id <> p_match_id
          AND prior_match.scheduled_kickoff < coalesce(v_match.scheduled_kickoff, now())
        ORDER BY prior_match.scheduled_kickoff DESC LIMIT 1
      )
    ), '[]'::jsonb),
    'last_changed', (SELECT jsonb_build_object('name', coalesce(profile_row.full_name, 'Pengguna'),
      'changed_at', audit_row.created_at)
      FROM public.audit_logs audit_row LEFT JOIN public.profiles profile_row ON profile_row.id = audit_row.actor_id
      WHERE audit_row.action = 'MATCH_LINEUP_SAVED' AND audit_row.entity_type = 'event_match_team'
        AND audit_row.entity_id = p_match_id AND (audit_row.metadata->>'team_id')::uuid = p_team_id
      ORDER BY audit_row.created_at DESC LIMIT 1)
  ) INTO v_result;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_match_team_lineup_editor_rpc(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_match_team_lineup_editor_rpc(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.check_in_match_player_rpc(p_match_id uuid, p_barcode text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_match public.event_matches%ROWTYPE;
  v_player public.players%ROWTYPE;
  v_row record;
  v_checkin public.match_player_checkins%ROWTYPE;
  v_eligibility jsonb;
  v_reason_code text;
  v_reason text;
  v_payload jsonb;
  v_already_checked_in boolean := false;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF upper(btrim(coalesce(p_barcode, ''))) !~ '^AFP-PL-[0-9]{4}-[0-9]{5}$' THEN
    RETURN jsonb_build_object('verdict', 'INVALID', 'reason_code', 'INVALID_BARCODE',
      'reason', 'Kode ID Card pemain tidak valid');
  END IF;
  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;
  IF NOT public.can_operate_match_checkin(v_actor, p_match_id) THEN
    RAISE EXCEPTION 'Anda tidak berwenang melakukan check-in pertandingan ini';
  END IF;
  IF v_match.status_code::text NOT IN ('scheduled', 'in_progress') THEN
    RAISE EXCEPTION 'Check-in hanya tersedia saat pertandingan terjadwal atau berlangsung';
  END IF;
  SELECT * INTO v_player FROM public.players WHERE barcode_value = upper(btrim(p_barcode));
  IF NOT FOUND THEN
    RETURN jsonb_build_object('verdict', 'INVALID', 'reason_code', 'PLAYER_NOT_FOUND', 'reason', 'ID Card tidak terdaftar');
  END IF;

  SELECT roster_row.id AS roster_id, team_row.id AS team_id, team_row.team_name::text AS team_name,
    roster_row.jersey_number, roster_row.position::text AS position,
    roster_row.screening_status::text AS screening_status, lineup_row.lineup_role::text AS dsp_status
  INTO v_row
  FROM public.event_teams team_row
  JOIN public.event_team_rosters roster_row ON roster_row.team_id = team_row.id
  LEFT JOIN public.match_lineups lineup_row ON lineup_row.match_id = p_match_id
    AND lineup_row.team_id = team_row.id AND lineup_row.player_id = v_player.id
    AND lineup_row.roster_id = roster_row.id
  WHERE team_row.id IN (v_match.home_team_id, v_match.away_team_id)
    AND team_row.event_id = v_match.event_id AND roster_row.player_id = v_player.id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('verdict', 'INVALID', 'reason_code', 'WRONG_MATCH_TEAM',
      'reason', 'Pemain tidak terdaftar pada tim di pertandingan ini',
      'player_id', v_player.id, 'player_name', v_player.full_name,
      'player_id_number', v_player.player_id_number, 'barcode_value', v_player.barcode_value,
      'photo_url', CASE WHEN v_player.is_verified AND v_player.verification_status::text = 'verified'
        AND v_player.photo_url IS NOT NULL THEN '/api/public/players/' || v_player.barcode_value || '/photo' END,
      'team_id', NULL, 'team_side', NULL, 'team_name', NULL, 'jersey_number', NULL,
      'position', NULL, 'screening_status', NULL, 'dsp_status', NULL,
      'unpaid_fine_amount', 0, 'discipline_status', 'UNKNOWN', 'was_already_checked_in', false);
  END IF;

  v_eligibility := public.match_player_ineligibility_reason(p_match_id, v_player.id);
  IF v_row.dsp_status IS NULL THEN
    v_reason_code := 'NOT_IN_DSP';
    v_reason := 'Pemain tidak tercantum dalam DSP pertandingan ini';
  ELSE
    v_reason_code := v_eligibility->>'reason_code';
    v_reason := v_eligibility->>'reason';
  END IF;

  v_payload := jsonb_build_object('player_id', v_player.id, 'player_name', v_player.full_name,
    'player_id_number', v_player.player_id_number, 'barcode_value', v_player.barcode_value,
    'photo_url', CASE WHEN v_player.photo_url IS NOT NULL
      THEN '/api/public/players/' || v_player.barcode_value || '/photo' END,
    'team_id', v_row.team_id,
    'team_side', CASE WHEN v_row.team_id = v_match.home_team_id THEN 'team_a' ELSE 'team_b' END,
    'team_name', v_row.team_name, 'jersey_number', v_row.jersey_number, 'position', v_row.position,
    'screening_status', v_row.screening_status, 'dsp_status', v_row.dsp_status,
    'unpaid_fine_amount', coalesce((v_eligibility->>'unpaid_fine_amount')::numeric, 0),
    'discipline_status', v_eligibility->>'discipline_status');

  IF v_reason_code IS NOT NULL THEN
    RETURN v_payload || jsonb_build_object('verdict', 'INVALID', 'reason_code', v_reason_code,
      'reason', v_reason, 'was_already_checked_in', false);
  END IF;

  SELECT * INTO v_checkin FROM public.match_player_checkins
  WHERE match_id = p_match_id AND player_id = v_player.id FOR UPDATE;
  IF FOUND AND v_checkin.undone_at IS NULL THEN
    v_already_checked_in := true;
  ELSE
    INSERT INTO public.match_player_checkins (match_id, roster_id, player_id, checked_in_by,
      checked_in_at, undone_at, undone_by, undo_reason)
    VALUES (p_match_id, v_row.roster_id, v_player.id, v_actor, now(), NULL, NULL, NULL)
    ON CONFLICT (match_id, player_id) DO UPDATE
    SET roster_id = EXCLUDED.roster_id, checked_in_by = EXCLUDED.checked_in_by,
      checked_in_at = EXCLUDED.checked_in_at, undone_at = NULL, undone_by = NULL, undo_reason = NULL
    RETURNING * INTO v_checkin;
    INSERT INTO public.match_player_checkin_audit (match_id, player_id, action, performed_by)
    VALUES (p_match_id, v_player.id, 'CHECK_IN', v_actor);
  END IF;

  RETURN v_payload || jsonb_build_object(
    'verdict', CASE WHEN v_already_checked_in THEN 'WARNING' ELSE 'VALID' END,
    'reason_code', CASE WHEN v_already_checked_in THEN 'ALREADY_CHECKED_IN' END,
    'reason', CASE WHEN v_already_checked_in THEN 'Pemain sudah check-in sebelumnya' END,
    'checked_in_at', v_checkin.checked_in_at,
    'checked_in_by_name', (SELECT profile_row.full_name::text FROM public.profiles profile_row WHERE profile_row.id = v_checkin.checked_in_by),
    'was_already_checked_in', v_already_checked_in);
END;
$$;

REVOKE ALL ON FUNCTION public.check_in_match_player_rpc(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_in_match_player_rpc(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_match_player_checkin_roster_details_rpc(p_match_id uuid)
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
    RAISE EXCEPTION 'Anda tidak berwenang melihat check-in pertandingan ini';
  END IF;
  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;

  SELECT coalesce(jsonb_agg(row_data ORDER BY side_order, jersey_number, player_name), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT CASE WHEN team_row.id = v_match.home_team_id THEN 0 ELSE 1 END AS side_order,
      roster_row.jersey_number, player_row.full_name::text AS player_name,
      jsonb_build_object('roster_id', roster_row.id, 'team_id', team_row.id,
        'team_side', CASE WHEN team_row.id = v_match.home_team_id THEN 'team_a' ELSE 'team_b' END,
        'team_name', team_row.team_name, 'player_id', player_row.id,
        'player_name', player_row.full_name, 'player_id_number', player_row.player_id_number,
        'barcode_value', player_row.barcode_value,
        'photo_url', CASE WHEN player_row.photo_url IS NOT NULL
          THEN '/api/public/players/' || player_row.barcode_value || '/photo' END,
        'jersey_number', roster_row.jersey_number, 'position', roster_row.position,
        'screening_status', roster_row.screening_status, 'dsp_status', lineup_row.lineup_role,
        'dsp_submitted', EXISTS (SELECT 1 FROM public.match_lineups team_lineup
          WHERE team_lineup.match_id = p_match_id AND team_lineup.team_id = team_row.id),
        'unpaid_fine_amount', coalesce(fines.unpaid_amount, 0),
        'discipline_status', discipline.reason->>'discipline_status',
        'checked_in_at', CASE WHEN checkin_row.undone_at IS NULL THEN checkin_row.checked_in_at END,
        'checked_in_by_name', CASE WHEN checkin_row.undone_at IS NULL THEN checker.full_name END) AS row_data
    FROM public.event_teams team_row
    JOIN public.event_team_rosters roster_row ON roster_row.team_id = team_row.id
    JOIN public.players player_row ON player_row.id = roster_row.player_id
    LEFT JOIN public.match_lineups lineup_row ON lineup_row.match_id = p_match_id
      AND lineup_row.team_id = team_row.id AND lineup_row.player_id = player_row.id
      AND lineup_row.roster_id = roster_row.id
    LEFT JOIN public.match_player_checkins checkin_row ON checkin_row.match_id = p_match_id
      AND checkin_row.roster_id = roster_row.id
    LEFT JOIN public.profiles checker ON checker.id = checkin_row.checked_in_by AND checkin_row.undone_at IS NULL
    LEFT JOIN LATERAL (
      SELECT coalesce(sum(fine_row.fine_amount), 0) AS unpaid_amount
      FROM public.match_card_fines fine_row
      WHERE fine_row.event_id = v_match.event_id AND fine_row.match_id <> p_match_id
        AND fine_row.player_id = player_row.id AND fine_row.payment_status::text = 'UNPAID'
    ) fines ON true
    LEFT JOIN LATERAL (SELECT public.match_player_ineligibility_reason(p_match_id, player_row.id) AS reason) discipline ON true
    WHERE team_row.id IN (v_match.home_team_id, v_match.away_team_id)
      AND team_row.event_id = v_match.event_id AND team_row.status::text = 'OFFICIALLY_APPROVED'
      AND team_row.roster_locked AND roster_row.screening_status::text = 'ELIGIBLE'
      AND player_row.is_verified AND player_row.verification_status::text = 'verified'
  ) eligible_rows;
  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.get_match_player_checkin_roster_details_rpc(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_match_player_checkin_roster_details_rpc(uuid) TO authenticated;

COMMIT;