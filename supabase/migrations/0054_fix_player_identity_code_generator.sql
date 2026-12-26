-- DRAFT OFFLINE: approval and staging verification required before production use.
-- Repairs the PL/pgSQL variable/column ambiguity in the 0022 player ID trigger.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.players') IS NULL
    OR to_regclass('player_private.player_registration_counters') IS NULL
    OR to_regprocedure('player_private.generate_player_identity_codes()') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected player identity table, counter, or trigger function is missing';
  END IF;

  IF (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'player_private'
      AND table_name = 'player_registration_counters'
      AND (column_name, data_type) IN (
        ('registration_year', 'integer'), ('last_number', 'integer')
      )
  ) <> 2 THEN
    RAISE EXCEPTION 'Preflight failed: player registration counter columns differ from the 0022 contract';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger_row
    WHERE trigger_row.tgrelid = 'public.players'::regclass
      AND trigger_row.tgname = 'players_generate_identity_codes'
      AND trigger_row.tgfoid = 'player_private.generate_player_identity_codes()'::regprocedure::oid
      AND NOT trigger_row.tgisinternal
      AND trigger_row.tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: expected player ID generation trigger is missing or disabled';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION player_private.generate_player_identity_codes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_registration_year integer;
  v_registration_number integer;
BEGIN
  v_registration_year := pg_catalog.date_part(
    'year',
    pg_catalog.timezone('Asia/Makassar', pg_catalog.now())
  )::integer;

  INSERT INTO player_private.player_registration_counters AS registration_counter (
    registration_year,
    last_number
  )
  VALUES (v_registration_year, 1)
  ON CONFLICT (registration_year) DO UPDATE
    SET last_number = registration_counter.last_number + 1
  RETURNING last_number INTO v_registration_number;

  NEW.player_id_number := pg_catalog.format(
    'AFP-PL-%s-%s',
    v_registration_year,
    pg_catalog.lpad(v_registration_number::text, 5, '0')
  );
  NEW.barcode_value := NEW.player_id_number;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION player_private.generate_player_identity_codes() FROM PUBLIC, anon, authenticated;

COMMIT;