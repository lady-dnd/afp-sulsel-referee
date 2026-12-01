-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on 0016, 0022, 0024, and 0025 match/roster/tournament drafts.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.event_matches') IS NULL
    OR to_regclass('public.match_incidents') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.event_team_rosters') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.events') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required base match, player, event, and roster tables are missing';
  END IF;

  IF to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required AFP authorization helpers are missing';
  END IF;
END;
$$;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS yellow_card_fine NUMERIC(12, 2) NOT NULL DEFAULT 25000,
  ADD COLUMN IF NOT EXISTS red_card_fine NUMERIC(12, 2) NOT NULL DEFAULT 50000;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_type WHERE typname = 'fine_payment_status') THEN
    CREATE TYPE public.fine_payment_status AS ENUM ('UNPAID', 'PAID', 'WAIVED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_type WHERE typname = 'match_lineup_role') THEN
    CREATE TYPE public.match_lineup_role AS ENUM ('STARTER', 'SUBSTITUTE');
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.match_lineups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.event_matches(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.event_teams(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE RESTRICT,
  roster_id UUID REFERENCES public.event_team_rosters(id) ON DELETE SET NULL,
  jersey_number INTEGER NOT NULL CHECK (jersey_number BETWEEN 1 AND 99),
  lineup_role public.match_lineup_role NOT NULL DEFAULT 'STARTER',
  position VARCHAR(20) NOT NULL CHECK (position IN ('GK', 'ANKER', 'FLANK', 'PIVOT', 'ALL_ROUND')),
  is_captain BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_match_lineup_player UNIQUE (match_id, player_id),
  CONSTRAINT uq_match_team_jersey UNIQUE (match_id, team_id, jersey_number)
);

CREATE TABLE IF NOT EXISTS public.match_card_fines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  match_id UUID NOT NULL REFERENCES public.event_matches(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.event_teams(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE RESTRICT,
  incident_id UUID REFERENCES public.match_incidents(id) ON DELETE CASCADE,
  card_type VARCHAR(20) NOT NULL CHECK (card_type IN ('yellow_card', 'red_card')),
  fine_amount NUMERIC(12, 2) NOT NULL CHECK (fine_amount >= 0),
  payment_status public.fine_payment_status NOT NULL DEFAULT 'UNPAID',
  paid_at TIMESTAMPTZ,
  paid_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  paid_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  receipt_number VARCHAR(100),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_match_card_fine_incident UNIQUE (incident_id)
);

ALTER TABLE public.match_incidents
  ADD COLUMN IF NOT EXISTS player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS team_id UUID REFERENCES public.event_teams(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assist_player_id UUID REFERENCES public.players(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_match_lineups_match_team ON public.match_lineups (match_id, team_id);
CREATE INDEX IF NOT EXISTS idx_match_card_fines_event_status ON public.match_card_fines (event_id, payment_status, player_id);
CREATE INDEX IF NOT EXISTS idx_match_incidents_player ON public.match_incidents (player_id, incident_type_code);

ALTER TABLE public.match_lineups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_card_fines ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.match_lineups, public.match_card_fines FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.match_lineups, public.match_card_fines TO authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.match_lineups TO authenticated;
GRANT UPDATE ON TABLE public.match_card_fines TO authenticated;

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
CREATE POLICY "Authorized actors can manage lineups"
  ON public.match_lineups FOR ALL TO authenticated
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
        )
    )
  )
  WITH CHECK (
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
  );

DROP POLICY IF EXISTS "Administrators can settle card fines" ON public.match_card_fines;
CREATE POLICY "Administrators can settle card fines"
  ON public.match_card_fines FOR UPDATE TO authenticated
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
  )
  WITH CHECK (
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
  );

CREATE OR REPLACE FUNCTION public.generate_card_fine_on_incident()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_event_id UUID;
  v_yellow_fine NUMERIC(12, 2);
  v_red_fine NUMERIC(12, 2);
  v_fine_amount NUMERIC(12, 2) := 0;
BEGIN
  IF NEW.incident_type_code IN ('yellow_card', 'red_card')
    AND NEW.player_id IS NOT NULL
    AND NEW.team_id IS NOT NULL THEN
    SELECT m.event_id, e.yellow_card_fine, e.red_card_fine
    INTO v_event_id, v_yellow_fine, v_red_fine
    FROM public.event_matches AS m
    JOIN public.events AS e ON e.id = m.event_id
    WHERE m.id = NEW.match_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Match or event not found for card incident';
    END IF;

    IF NEW.incident_type_code = 'yellow_card' THEN
      v_fine_amount := COALESCE(v_yellow_fine, 25000);
    ELSE
      v_fine_amount := COALESCE(v_red_fine, 50000);
    END IF;

    INSERT INTO public.match_card_fines (
      event_id, match_id, team_id, player_id, incident_id, card_type, fine_amount, payment_status
    ) VALUES (
      v_event_id, NEW.match_id, NEW.team_id, NEW.player_id, NEW.id,
      NEW.incident_type_code::text, v_fine_amount, 'UNPAID'
    )
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_card_fine_on_incident() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_card_fine_on_incident() TO service_role;

DROP TRIGGER IF EXISTS trigger_generate_card_fine ON public.match_incidents;
CREATE TRIGGER trigger_generate_card_fine
AFTER INSERT ON public.match_incidents
FOR EACH ROW EXECUTE FUNCTION public.generate_card_fine_on_incident();

CREATE OR REPLACE FUNCTION public.check_player_match_eligibility(
  p_match_id UUID,
  p_player_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_event_id UUID;
  v_match_date DATE;
  v_unpaid_count INTEGER := 0;
  v_unpaid_total NUMERIC(12, 2) := 0;
  v_has_red_card BOOLEAN := false;
  v_yellow_count INTEGER := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT event_id, match_date
  INTO v_event_id, v_match_date
  FROM public.event_matches
  WHERE id = p_match_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match not found';
  END IF;

  SELECT COUNT(*), COALESCE(SUM(fine_amount), 0)
  INTO v_unpaid_count, v_unpaid_total
  FROM public.match_card_fines
  WHERE event_id = v_event_id
    AND player_id = p_player_id
    AND match_id <> p_match_id
    AND payment_status = 'UNPAID';

  IF v_unpaid_count > 0 THEN
    RETURN pg_catalog.jsonb_build_object(
      'is_eligible', false,
      'code', 'UNPAID_FINE',
      'unpaid_fines_count', v_unpaid_count,
      'unpaid_amount', v_unpaid_total,
      'message', 'Pemain memiliki denda kartu belum lunas sebesar Rp ' || v_unpaid_total::text
    );
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.match_incidents AS i
    JOIN public.event_matches AS m ON m.id = i.match_id
    WHERE m.event_id = v_event_id
      AND i.player_id = p_player_id
      AND i.incident_type_code = 'red_card'
      AND i.match_id <> p_match_id
      AND COALESCE(m.status_code, m.status::public.match_status) = 'completed'
      AND m.match_date <= v_match_date
  ) INTO v_has_red_card;

  IF v_has_red_card THEN
    RETURN pg_catalog.jsonb_build_object(
      'is_eligible', false,
      'code', 'RED_CARD_SUSPENSION',
      'message', 'Pemain sedang dalam masa sanksi kartu merah'
    );
  END IF;

  SELECT COUNT(*)
  INTO v_yellow_count
  FROM public.match_incidents AS i
  JOIN public.event_matches AS m ON m.id = i.match_id
  WHERE m.event_id = v_event_id
    AND i.player_id = p_player_id
    AND i.match_id <> p_match_id
    AND i.incident_type_code = 'yellow_card'
    AND COALESCE(m.status_code, m.status::public.match_status) = 'completed';

  IF v_yellow_count >= 2 THEN
    RETURN pg_catalog.jsonb_build_object(
      'is_eligible', false,
      'code', 'YELLOW_ACCUMULATION',
      'yellow_cards', v_yellow_count,
      'message', 'Pemain sedang dalam masa sanksi akumulasi kartu kuning'
    );
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'is_eligible', true,
    'code', 'ELIGIBLE',
    'message', 'Pemain memenuhi syarat bertanding'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_player_match_eligibility(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_player_match_eligibility(uuid, uuid) TO authenticated;

COMMIT;
