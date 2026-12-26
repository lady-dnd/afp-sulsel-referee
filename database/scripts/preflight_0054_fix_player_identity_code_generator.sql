-- Read-only preflight for draft 0054. Does not inspect player values.
DO $$
BEGIN
  IF to_regclass('public.players') IS NULL
    OR to_regclass('player_private.player_registration_counters') IS NULL
    OR to_regprocedure('player_private.generate_player_identity_codes()') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected player identity table, counter, or trigger function is missing';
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

SELECT table_schema, table_name, column_name, data_type, udt_name
FROM information_schema.columns
WHERE table_schema = 'player_private'
  AND table_name = 'player_registration_counters'
ORDER BY ordinal_position;