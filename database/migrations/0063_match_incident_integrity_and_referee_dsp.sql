-- DRAFT OFFLINE: approval and staging verification required before use.
-- Depends on 0016_digital_match_sheet.sql and 0026_match_roster_and_card_fines.sql.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $preflight$
BEGIN
  IF to_regclass('public.event_matches') IS NULL
    OR to_regclass('public.match_incidents') IS NULL
    OR to_regclass('public.match_lineups') IS NULL
    OR to_regclass('public.match_card_fines') IS NULL
    OR to_regclass('public.events') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: digital match, lineup, fine, or event tables are missing';
  END IF;

  IF to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: AFP role and region helpers are missing';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.match_incidents'::regclass)
    OR NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.match_lineups'::regclass)
    OR NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.match_card_fines'::regclass) THEN
    RAISE EXCEPTION 'Preflight failed: RLS must already be enabled on incidents, lineups, and fines';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'event_matches'
      AND column_name = 'finalized_at' AND data_type = 'timestamp with time zone'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'match_incidents'
      AND column_name = 'recorded_by' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'match_incidents'
      AND column_name = 'player_id' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'match_incidents'
      AND column_name = 'team_id' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'match_card_fines'
      AND column_name = 'payment_status' AND udt_name = 'fine_payment_status'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: match finalization, incident identity, or fine status columns differ';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'event_matches'
      AND column_name IN (
        'fouls_a_extra_time_1', 'fouls_b_extra_time_1',
        'fouls_a_extra_time_2', 'fouls_b_extra_time_2'
      )
      AND data_type <> 'integer'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: an extra-time foul total exists with a non-integer type';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.match_incidents
    WHERE incident_type_code = 'red_card'
      AND notes = 'Kartu merah akumulasi dua kartu kuning'
      AND (player_id IS NULL OR team_id IS NULL)
  ) THEN
    RAISE EXCEPTION 'Preflight failed: accumulated red cards without player/team identity need manual reconciliation';
  END IF;
END;
$preflight$;

ALTER TABLE public.event_matches
  ADD COLUMN IF NOT EXISTS fouls_a_extra_time_1 INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fouls_b_extra_time_1 INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fouls_a_extra_time_2 INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fouls_b_extra_time_2 INTEGER NOT NULL DEFAULT 0;

DO $column_check$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    LEFT JOIN pg_catalog.pg_attrdef AS default_row
      ON default_row.adrelid = attribute.attrelid AND default_row.adnum = attribute.attnum
    WHERE attribute.attrelid = 'public.event_matches'::regclass
      AND attribute.attname IN (
        'fouls_a_extra_time_1', 'fouls_b_extra_time_1',
        'fouls_a_extra_time_2', 'fouls_b_extra_time_2'
      )
      AND NOT attribute.attisdropped
      AND (
        attribute.atttypid <> 'integer'::regtype
        OR NOT attribute.attnotnull
        OR pg_catalog.pg_get_expr(default_row.adbin, default_row.adrelid) IS DISTINCT FROM '0'
      )
  ) THEN
    RAISE EXCEPTION 'Migration stopped: extra-time foul columns must be integer NOT NULL DEFAULT 0';
  END IF;
END;
$column_check$;

GRANT SELECT, INSERT ON TABLE public.match_incidents TO authenticated;
GRANT UPDATE (
  team, team_name, player_number, player_name, minute, period,
  incident_type, incident_type_code, notes, description, player_id, team_id
) ON TABLE public.match_incidents TO authenticated;
GRANT DELETE ON TABLE public.match_incidents TO authenticated;
REVOKE ALL ON TABLE public.match_incidents FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.match_lineups, public.match_card_fines FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.match_lineups TO authenticated;
GRANT SELECT ON TABLE public.match_card_fines TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_match_in_progress_incident_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  match_status text;
BEGIN
  SELECT match_row.status::text
  INTO match_status
  FROM public.event_matches AS match_row
  WHERE match_row.id = NEW.match_id
  FOR UPDATE;

  IF match_status IS DISTINCT FROM 'in_progress' THEN
    RAISE EXCEPTION 'MATCH_NOT_IN_PROGRESS';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_match_in_progress_incident_insert() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS enforce_match_in_progress_incident_insert_trigger ON public.match_incidents;
CREATE TRIGGER enforce_match_in_progress_incident_insert_trigger
BEFORE INSERT ON public.match_incidents
FOR EACH ROW EXECUTE FUNCTION public.enforce_match_in_progress_incident_insert();

CREATE OR REPLACE FUNCTION public.prevent_settled_card_fine_incident_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (
      SELECT 1 FROM public.match_card_fines AS fine_row
      WHERE fine_row.incident_id = OLD.id
        AND fine_row.payment_status <> 'UNPAID'::public.fine_payment_status
    ) THEN
      RAISE EXCEPTION 'SETTLED_CARD_FINE_CANNOT_BE_DELETED';
    END IF;
    RETURN OLD;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.match_card_fines AS fine_row
    WHERE fine_row.incident_id = OLD.id
      AND fine_row.payment_status <> 'UNPAID'::public.fine_payment_status
  ) AND (
    NEW.incident_type_code IS DISTINCT FROM OLD.incident_type_code
    OR NEW.team IS DISTINCT FROM OLD.team
    OR NEW.player_id IS DISTINCT FROM OLD.player_id
    OR NEW.team_id IS DISTINCT FROM OLD.team_id
    OR NEW.player_number IS DISTINCT FROM OLD.player_number
    OR NEW.player_name IS DISTINCT FROM OLD.player_name
  ) THEN
    RAISE EXCEPTION 'SETTLED_CARD_FINE_IDENTITY_CANNOT_BE_CHANGED';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_settled_card_fine_incident_mutation() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS prevent_settled_card_fine_incident_mutation_trigger ON public.match_incidents;
CREATE TRIGGER prevent_settled_card_fine_incident_mutation_trigger
BEFORE UPDATE OR DELETE ON public.match_incidents
FOR EACH ROW EXECUTE FUNCTION public.prevent_settled_card_fine_incident_mutation();

CREATE OR REPLACE FUNCTION public.sync_card_fine_after_incident_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  event_id uuid;
  yellow_fine numeric(12, 2);
  red_fine numeric(12, 2);
BEGIN
  IF NEW.incident_type_code IN ('yellow_card', 'red_card')
    AND NEW.player_id IS NOT NULL
    AND NEW.team_id IS NOT NULL THEN
    SELECT match_row.event_id, event_row.yellow_card_fine, event_row.red_card_fine
    INTO event_id, yellow_fine, red_fine
    FROM public.event_matches AS match_row
    JOIN public.events AS event_row ON event_row.id = match_row.event_id
    WHERE match_row.id = NEW.match_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Match or event not found for card incident';
    END IF;

    INSERT INTO public.match_card_fines (
      event_id, match_id, team_id, player_id, incident_id, card_type, fine_amount, payment_status
    ) VALUES (
      event_id, NEW.match_id, NEW.team_id, NEW.player_id, NEW.id,
      NEW.incident_type_code::text,
      CASE NEW.incident_type_code
        WHEN 'yellow_card' THEN COALESCE(yellow_fine, 25000)
        ELSE COALESCE(red_fine, 50000)
      END,
      'UNPAID'
    )
    ON CONFLICT (incident_id) DO UPDATE
    SET event_id = EXCLUDED.event_id,
        match_id = EXCLUDED.match_id,
        team_id = EXCLUDED.team_id,
        player_id = EXCLUDED.player_id,
        card_type = EXCLUDED.card_type,
        fine_amount = EXCLUDED.fine_amount,
        updated_at = pg_catalog.now()
    WHERE public.match_card_fines.payment_status = 'UNPAID'::public.fine_payment_status;
  ELSE
    DELETE FROM public.match_card_fines AS fine_row
    WHERE fine_row.incident_id = NEW.id
      AND fine_row.payment_status = 'UNPAID'::public.fine_payment_status;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_card_fine_after_incident_update() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sync_card_fine_after_incident_update_trigger ON public.match_incidents;
CREATE TRIGGER sync_card_fine_after_incident_update_trigger
AFTER UPDATE ON public.match_incidents
FOR EACH ROW EXECUTE FUNCTION public.sync_card_fine_after_incident_update();

CREATE OR REPLACE FUNCTION public.reconcile_accumulated_red_card_for(
  target_match_id uuid,
  target_team text,
  target_player_number text,
  target_player_name text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  yellow_card_count integer;
BEGIN
  SELECT pg_catalog.count(*)::integer
  INTO yellow_card_count
  FROM public.match_incidents AS incident
  WHERE incident.match_id = target_match_id
    AND incident.team = target_team
    AND incident.incident_type_code = 'yellow_card'
    AND (
      (target_player_number IS NOT NULL AND incident.player_number = target_player_number)
      OR (
        target_player_number IS NULL
        AND pg_catalog.lower(pg_catalog.btrim(incident.player_name)) = pg_catalog.lower(pg_catalog.btrim(target_player_name))
      )
    );

  IF yellow_card_count < 2 THEN
    DELETE FROM public.match_incidents AS generated_red
    WHERE generated_red.match_id = target_match_id
      AND generated_red.team = target_team
      AND generated_red.incident_type_code = 'red_card'
      AND generated_red.notes = 'Kartu merah akumulasi dua kartu kuning'
      AND (
        (target_player_number IS NOT NULL AND generated_red.player_number = target_player_number)
        OR (
          target_player_number IS NULL
          AND pg_catalog.lower(pg_catalog.btrim(generated_red.player_name)) = pg_catalog.lower(pg_catalog.btrim(target_player_name))
        )
      );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_accumulated_red_card_for(uuid, text, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.reconcile_accumulated_red_card_after_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.incident_type_code = 'yellow_card' THEN
    PERFORM public.reconcile_accumulated_red_card_for(
      OLD.match_id, OLD.team, OLD.player_number, OLD.player_name
    );
  END IF;

  IF TG_OP <> 'DELETE' AND NEW.incident_type_code = 'yellow_card' THEN
    PERFORM public.reconcile_accumulated_red_card_for(
      NEW.match_id, NEW.team, NEW.player_number, NEW.player_name
    );
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_accumulated_red_card_after_mutation() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS reconcile_accumulated_red_card_after_mutation_trigger ON public.match_incidents;
CREATE TRIGGER reconcile_accumulated_red_card_after_mutation_trigger
AFTER UPDATE OR DELETE ON public.match_incidents
FOR EACH ROW EXECUTE FUNCTION public.reconcile_accumulated_red_card_after_mutation();

CREATE OR REPLACE FUNCTION public.record_accumulated_red_card()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.incident_type_code = 'yellow_card'
    AND (
      TG_OP <> 'UPDATE'
      OR EXISTS (
        SELECT 1 FROM public.event_matches AS match_row
        WHERE match_row.id = NEW.match_id
          AND match_row.status = 'in_progress'
      )
    )
    AND (
      SELECT pg_catalog.count(*)
      FROM public.match_incidents AS incident
      WHERE incident.match_id = NEW.match_id
        AND incident.team = NEW.team
        AND (
          (NEW.player_number IS NOT NULL AND incident.player_number = NEW.player_number)
          OR (NEW.player_number IS NULL AND pg_catalog.lower(pg_catalog.btrim(incident.player_name)) = pg_catalog.lower(pg_catalog.btrim(NEW.player_name)))
        )
        AND incident.incident_type_code = 'yellow_card'
    ) >= 2
    AND NOT EXISTS (
      SELECT 1 FROM public.match_incidents AS incident
      WHERE incident.match_id = NEW.match_id
        AND incident.team = NEW.team
        AND (
          (NEW.player_number IS NOT NULL AND incident.player_number = NEW.player_number)
          OR (NEW.player_number IS NULL AND pg_catalog.lower(pg_catalog.btrim(incident.player_name)) = pg_catalog.lower(pg_catalog.btrim(NEW.player_name)))
        )
        AND incident.incident_type_code = 'red_card'
    ) THEN
    INSERT INTO public.match_incidents (
      match_id, team, team_name, player_number, player_name, player_id, team_id,
      minute, period, incident_type, incident_type_code, description, notes, recorded_by
    ) VALUES (
      NEW.match_id, NEW.team, NEW.team_name, NEW.player_number, NEW.player_name,
      NEW.player_id, NEW.team_id, NEW.minute, NEW.period,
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
AFTER INSERT OR UPDATE ON public.match_incidents
FOR EACH ROW EXECUTE FUNCTION public.record_accumulated_red_card();

CREATE OR REPLACE FUNCTION public.recalculate_digital_match_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_match_id uuid;
  target_match_ids uuid[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    target_match_ids := ARRAY[NEW.match_id];
  ELSIF TG_OP = 'DELETE' THEN
    target_match_ids := ARRAY[OLD.match_id];
  ELSIF OLD.match_id IS DISTINCT FROM NEW.match_id THEN
    target_match_ids := ARRAY[OLD.match_id, NEW.match_id];
  ELSE
    target_match_ids := ARRAY[NEW.match_id];
  END IF;

  FOREACH target_match_id IN ARRAY target_match_ids LOOP
    UPDATE public.event_matches AS match_row
    SET score_a = totals.score_a,
        score_b = totals.score_b,
        score_team_a = totals.score_a,
        score_team_b = totals.score_b,
        fouls_a_half_1 = totals.fouls_a_half_1,
        fouls_b_half_1 = totals.fouls_b_half_1,
        fouls_a_half_2 = totals.fouls_a_half_2,
        fouls_b_half_2 = totals.fouls_b_half_2,
        fouls_a_extra_time_1 = totals.fouls_a_extra_time_1,
        fouls_b_extra_time_1 = totals.fouls_b_extra_time_1,
        fouls_a_extra_time_2 = totals.fouls_a_extra_time_2,
        fouls_b_extra_time_2 = totals.fouls_b_extra_time_2,
        updated_at = pg_catalog.now()
    FROM (
      SELECT
        COALESCE(pg_catalog.sum(CASE
          WHEN incident_type_code IN ('goal', 'penalty_goal') AND team = 'team_a' THEN 1
          WHEN incident_type_code = 'own_goal' AND team = 'team_b' THEN 1
          ELSE 0
        END), 0)::integer AS score_a,
        COALESCE(pg_catalog.sum(CASE
          WHEN incident_type_code IN ('goal', 'penalty_goal') AND team = 'team_b' THEN 1
          WHEN incident_type_code = 'own_goal' AND team = 'team_a' THEN 1
          ELSE 0
        END), 0)::integer AS score_b,
        pg_catalog.count(*) FILTER (WHERE incident_type_code = 'foul' AND team = 'team_a' AND period = 'half_1')::integer AS fouls_a_half_1,
        pg_catalog.count(*) FILTER (WHERE incident_type_code = 'foul' AND team = 'team_b' AND period = 'half_1')::integer AS fouls_b_half_1,
        pg_catalog.count(*) FILTER (WHERE incident_type_code = 'foul' AND team = 'team_a' AND period = 'half_2')::integer AS fouls_a_half_2,
        pg_catalog.count(*) FILTER (WHERE incident_type_code = 'foul' AND team = 'team_b' AND period = 'half_2')::integer AS fouls_b_half_2,
        pg_catalog.count(*) FILTER (WHERE incident_type_code = 'foul' AND team = 'team_a' AND period = 'extra_time_1')::integer AS fouls_a_extra_time_1,
        pg_catalog.count(*) FILTER (WHERE incident_type_code = 'foul' AND team = 'team_b' AND period = 'extra_time_1')::integer AS fouls_b_extra_time_1,
        pg_catalog.count(*) FILTER (WHERE incident_type_code = 'foul' AND team = 'team_a' AND period = 'extra_time_2')::integer AS fouls_a_extra_time_2,
        pg_catalog.count(*) FILTER (WHERE incident_type_code = 'foul' AND team = 'team_b' AND period = 'extra_time_2')::integer AS fouls_b_extra_time_2
      FROM public.match_incidents
      WHERE match_id = target_match_id
    ) AS totals
    WHERE match_row.id = target_match_id;
  END LOOP;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_digital_match_totals() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS recalculate_digital_match_totals_trigger ON public.match_incidents;
CREATE TRIGGER recalculate_digital_match_totals_trigger
AFTER INSERT OR UPDATE OR DELETE ON public.match_incidents
FOR EACH ROW EXECUTE FUNCTION public.recalculate_digital_match_totals();

DROP POLICY IF EXISTS "Assigned crew and regional admins can insert incidents" ON public.match_incidents;
CREATE POLICY "Assigned crew and regional admins can insert incidents"
ON public.match_incidents FOR INSERT TO authenticated
WITH CHECK (
  recorded_by = (SELECT auth.uid())
  AND EXISTS (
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
        OR EXISTS (
          SELECT 1 FROM public.events AS event_row
          WHERE event_row.id = match_row.event_id
            AND public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
        )
      )
  )
);

DROP POLICY IF EXISTS "Assigned crew and regional admins can update incidents" ON public.match_incidents;
CREATE POLICY "Assigned crew and regional admins can update incidents"
ON public.match_incidents FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.event_matches AS match_row
    WHERE match_row.id = match_incidents.match_id
      AND match_row.status NOT IN ('completed', 'abandoned')
      AND match_row.finalized_at IS NULL
      AND (
        (
          public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
          AND (SELECT auth.uid()) IN (
            match_row.referee_1_id, match_row.referee_2_id,
            match_row.referee_3_id, match_row.timekeeper_id
          )
        )
        OR public.is_admin_provinsi((SELECT auth.uid()))
        OR EXISTS (
          SELECT 1 FROM public.events AS event_row
          WHERE event_row.id = match_row.event_id
            AND public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
        )
      )
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.event_matches AS match_row
    WHERE match_row.id = match_incidents.match_id
      AND match_row.status NOT IN ('completed', 'abandoned')
      AND match_row.finalized_at IS NULL
      AND (
        (
          public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
          AND (SELECT auth.uid()) IN (
            match_row.referee_1_id, match_row.referee_2_id,
            match_row.referee_3_id, match_row.timekeeper_id
          )
        )
        OR public.is_admin_provinsi((SELECT auth.uid()))
        OR EXISTS (
          SELECT 1 FROM public.events AS event_row
          WHERE event_row.id = match_row.event_id
            AND public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
        )
      )
  )
);

DROP POLICY IF EXISTS "Assigned crew and regional admins can delete incidents" ON public.match_incidents;
CREATE POLICY "Assigned crew and regional admins can delete incidents"
ON public.match_incidents FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.event_matches AS match_row
    WHERE match_row.id = match_incidents.match_id
      AND match_row.status NOT IN ('completed', 'abandoned')
      AND match_row.finalized_at IS NULL
      AND (
        (
          public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
          AND (SELECT auth.uid()) IN (
            match_row.referee_1_id, match_row.referee_2_id,
            match_row.referee_3_id, match_row.timekeeper_id
          )
        )
        OR public.is_admin_provinsi((SELECT auth.uid()))
        OR EXISTS (
          SELECT 1 FROM public.events AS event_row
          WHERE event_row.id = match_row.event_id
            AND public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
        )
      )
  )
);

DROP POLICY IF EXISTS "Match actors can read lineups" ON public.match_lineups;
CREATE POLICY "Match actors can read lineups"
ON public.match_lineups FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.event_matches AS match_row
    JOIN public.events AS event_row ON event_row.id = match_row.event_id
    WHERE match_row.id = match_lineups.match_id
      AND (
        event_row.created_by = (SELECT auth.uid())
        OR public.is_admin_provinsi((SELECT auth.uid()))
        OR (
          public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
        )
        OR (
          public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
          AND (SELECT auth.uid()) IN (
            match_row.referee_1_id, match_row.referee_2_id,
            match_row.referee_3_id, match_row.timekeeper_id
          )
        )
      )
  )
  OR EXISTS (
    SELECT 1 FROM public.event_team_rosters AS roster_row
    JOIN public.event_teams AS team_row ON team_row.id = roster_row.team_id
    WHERE roster_row.team_id = match_lineups.team_id
      AND team_row.manager_user_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS "Authorized actors can manage lineups" ON public.match_lineups;
DROP POLICY IF EXISTS "Match crew and administrators can insert lineups" ON public.match_lineups;
DROP POLICY IF EXISTS "Match crew and administrators can update lineups" ON public.match_lineups;
DROP POLICY IF EXISTS "Match crew and administrators can delete lineups" ON public.match_lineups;

CREATE POLICY "Match crew and administrators can insert lineups"
ON public.match_lineups FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.event_matches AS match_row
    JOIN public.events AS event_row ON event_row.id = match_row.event_id
    JOIN public.event_teams AS team_row ON team_row.id = match_lineups.team_id
    WHERE match_row.id = match_lineups.match_id
      AND team_row.event_id = match_row.event_id
      AND team_row.team_name IN (match_row.team_a_name, match_row.team_b_name)
      AND match_row.status NOT IN ('completed', 'abandoned')
      AND match_row.finalized_at IS NULL
      AND (
        event_row.created_by = (SELECT auth.uid())
        OR public.is_admin_provinsi((SELECT auth.uid()))
        OR (
          public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
        )
        OR (
          public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
          AND (SELECT auth.uid()) IN (
            match_row.referee_1_id, match_row.referee_2_id,
            match_row.referee_3_id, match_row.timekeeper_id
          )
        )
      )
  )
);

CREATE POLICY "Match crew and administrators can update lineups"
ON public.match_lineups FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.event_matches AS match_row
    JOIN public.events AS event_row ON event_row.id = match_row.event_id
    JOIN public.event_teams AS team_row ON team_row.id = match_lineups.team_id
    WHERE match_row.id = match_lineups.match_id
      AND team_row.event_id = match_row.event_id
      AND team_row.team_name IN (match_row.team_a_name, match_row.team_b_name)
      AND match_row.status NOT IN ('completed', 'abandoned')
      AND match_row.finalized_at IS NULL
      AND (
        event_row.created_by = (SELECT auth.uid())
        OR public.is_admin_provinsi((SELECT auth.uid()))
        OR (
          public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
        )
        OR (
          public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
          AND (SELECT auth.uid()) IN (
            match_row.referee_1_id, match_row.referee_2_id,
            match_row.referee_3_id, match_row.timekeeper_id
          )
        )
      )
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.event_matches AS match_row
    JOIN public.events AS event_row ON event_row.id = match_row.event_id
    JOIN public.event_teams AS team_row ON team_row.id = match_lineups.team_id
    WHERE match_row.id = match_lineups.match_id
      AND team_row.event_id = match_row.event_id
      AND team_row.team_name IN (match_row.team_a_name, match_row.team_b_name)
      AND match_row.status NOT IN ('completed', 'abandoned')
      AND match_row.finalized_at IS NULL
      AND (
        event_row.created_by = (SELECT auth.uid())
        OR public.is_admin_provinsi((SELECT auth.uid()))
        OR (
          public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
        )
        OR (
          public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
          AND (SELECT auth.uid()) IN (
            match_row.referee_1_id, match_row.referee_2_id,
            match_row.referee_3_id, match_row.timekeeper_id
          )
        )
      )
  )
);

CREATE POLICY "Match crew and administrators can delete lineups"
ON public.match_lineups FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.event_matches AS match_row
    JOIN public.events AS event_row ON event_row.id = match_row.event_id
    JOIN public.event_teams AS team_row ON team_row.id = match_lineups.team_id
    WHERE match_row.id = match_lineups.match_id
      AND team_row.event_id = match_row.event_id
      AND team_row.team_name IN (match_row.team_a_name, match_row.team_b_name)
      AND match_row.status NOT IN ('completed', 'abandoned')
      AND match_row.finalized_at IS NULL
      AND (
        event_row.created_by = (SELECT auth.uid())
        OR public.is_admin_provinsi((SELECT auth.uid()))
        OR (
          public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
        )
        OR (
          public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
          AND (SELECT auth.uid()) IN (
            match_row.referee_1_id, match_row.referee_2_id,
            match_row.referee_3_id, match_row.timekeeper_id
          )
        )
      )
  )
);

DROP POLICY IF EXISTS "Authorized actors can read card fines" ON public.match_card_fines;
CREATE POLICY "Authorized actors can read card fines"
ON public.match_card_fines FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.events AS event_row
    WHERE event_row.id = match_card_fines.event_id
      AND (
        event_row.created_by = (SELECT auth.uid())
        OR public.is_admin_provinsi((SELECT auth.uid()))
        OR (
          public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
        )
      )
  )
  OR EXISTS (
    SELECT 1 FROM public.event_matches AS match_row
    WHERE match_row.id = match_card_fines.match_id
      AND public.has_role((SELECT auth.uid()), 'wasit'::public.app_role)
      AND (SELECT auth.uid()) IN (
        match_row.referee_1_id, match_row.referee_2_id,
        match_row.referee_3_id, match_row.timekeeper_id
      )
  )
);

COMMIT;