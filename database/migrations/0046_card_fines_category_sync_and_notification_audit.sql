-- DRAFT OFFLINE: use category-specific card fines when creating match fines.
-- Depends on 0026_match_roster_and_card_fines.sql and event category fine columns.
-- Review preflight and test against an isolated database before staging or production use.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.event_matches') IS NULL
    OR to_regclass('public.events') IS NULL
    OR to_regclass('public.event_categories') IS NULL
    OR to_regclass('public.match_incidents') IS NULL
    OR to_regclass('public.match_card_fines') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: match, category, event, or card-fine tables are missing';
  END IF;

  IF EXISTS (
    SELECT required.table_name, required.column_name
    FROM (VALUES
      ('event_matches', 'id'),
      ('event_matches', 'event_id'),
      ('event_matches', 'category_id'),
      ('events', 'id'),
      ('events', 'yellow_card_fine'),
      ('events', 'red_card_fine'),
      ('event_categories', 'id'),
      ('event_categories', 'yellow_card_fine'),
      ('event_categories', 'red_card_fine'),
      ('match_incidents', 'id'),
      ('match_incidents', 'match_id'),
      ('match_incidents', 'incident_type_code'),
      ('match_incidents', 'player_id'),
      ('match_incidents', 'team_id'),
      ('match_card_fines', 'event_id'),
      ('match_card_fines', 'match_id'),
      ('match_card_fines', 'team_id'),
      ('match_card_fines', 'player_id'),
      ('match_card_fines', 'incident_id'),
      ('match_card_fines', 'card_type'),
      ('match_card_fines', 'fine_amount'),
      ('match_card_fines', 'payment_status')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required match card-fine columns are missing';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_card_fine_on_incident()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_event_id uuid;
  v_category_id uuid;
  v_event_yellow_fine numeric(12, 2);
  v_event_red_fine numeric(12, 2);
  v_category_yellow_fine numeric(12, 2);
  v_category_red_fine numeric(12, 2);
  v_fine_amount numeric(12, 2);
BEGIN
  IF NEW.incident_type_code IN ('yellow_card', 'red_card')
    AND NEW.player_id IS NOT NULL
    AND NEW.team_id IS NOT NULL THEN
    SELECT m.event_id, m.category_id, e.yellow_card_fine, e.red_card_fine
    INTO v_event_id, v_category_id, v_event_yellow_fine, v_event_red_fine
    FROM public.event_matches AS m
    JOIN public.events AS e ON e.id = m.event_id
    WHERE m.id = NEW.match_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Match or event not found for card incident';
    END IF;

    IF v_category_id IS NOT NULL THEN
      SELECT c.yellow_card_fine, c.red_card_fine
      INTO v_category_yellow_fine, v_category_red_fine
      FROM public.event_categories AS c
      WHERE c.id = v_category_id;
    END IF;

    v_fine_amount := CASE
      WHEN NEW.incident_type_code = 'yellow_card'
        THEN coalesce(v_category_yellow_fine, v_event_yellow_fine, 25000)
      ELSE coalesce(v_category_red_fine, v_event_red_fine, 50000)
    END;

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

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.match_incidents'::regclass
      AND tgname = 'trigger_generate_card_fine'
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER trigger_generate_card_fine
    AFTER INSERT ON public.match_incidents
    FOR EACH ROW EXECUTE FUNCTION public.generate_card_fine_on_incident();
  END IF;

  ALTER TABLE public.match_incidents ENABLE TRIGGER trigger_generate_card_fine;
END;
$$;

COMMIT;