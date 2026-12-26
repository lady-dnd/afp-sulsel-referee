BEGIN;
SET LOCAL statement_timeout = '30s';

DO $verify$
DECLARE
  v_register oid := to_regprocedure(
    'public.register_player_for_organization_rpc(text,uuid,text,text,text,text,text,text,date,text,integer,integer,text,text)'
  );
  v_manager_guard oid := to_regprocedure('player_private.is_player_organization_manager(uuid,uuid)');
  v_access_guard oid := to_regprocedure('player_private.can_access_player(uuid,boolean)');
  v_edit_guard oid := to_regprocedure('player_private.can_edit_player(uuid)');
  v_submission_guard oid := to_regprocedure('player_private.can_manage_player_submission(uuid)');
BEGIN
  IF v_register IS NULL OR v_manager_guard IS NULL OR v_access_guard IS NULL
    OR v_edit_guard IS NULL OR v_submission_guard IS NULL THEN
    RAISE EXCEPTION 'Verification failed: player registration or access functions are missing';
  END IF;

  IF NOT (SELECT prosecdef FROM pg_catalog.pg_proc WHERE oid = v_register)
    OR NOT (SELECT proconfig @> ARRAY['search_path=public'] FROM pg_catalog.pg_proc WHERE oid = v_register) THEN
    RAISE EXCEPTION 'Verification failed: registration RPC must be SECURITY DEFINER with fixed search_path';
  END IF;
  IF NOT has_function_privilege('authenticated', v_register, 'EXECUTE')
    OR has_function_privilege('anon', v_register, 'EXECUTE') THEN
    RAISE EXCEPTION 'Verification failed: registration RPC grants are not restricted to authenticated';
  END IF;
  IF has_table_privilege('authenticated', 'public.players', 'INSERT')
    OR has_table_privilege('anon', 'public.players', 'INSERT') THEN
    RAISE EXCEPTION 'Verification failed: a client role can directly insert players';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'public.players'::regclass
      AND polcmd = 'a'
      AND polname IN (
        'Authorized uploaders create pending players',
        'Organization managers create pending players'
      )
  ) THEN
    RAISE EXCEPTION 'Verification failed: a direct player INSERT policy remains';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute
    WHERE attrelid = 'public.players'::regclass
      AND attname = 'registered_school_id'
      AND atttypid = 'uuid'::regtype
      AND NOT attisdropped
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute
    WHERE attrelid = 'public.players'::regclass
      AND attname = 'registered_club_id'
      AND atttypid = 'uuid'::regtype
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'Verification failed: registration source columns are missing or have wrong types';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.players'::regclass
      AND conname = 'players_single_registration_organization'
      AND contype = 'c'
      AND convalidated
  ) THEN
    RAISE EXCEPTION 'Verification failed: registration source constraint is missing or unvalidated';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index AS index_row
    JOIN pg_catalog.pg_class AS index_class ON index_class.oid = index_row.indexrelid
    WHERE index_row.indrelid = 'public.players'::regclass
      AND index_class.relname = 'idx_players_nisn_unique_nonnull'
      AND index_row.indisunique
      AND index_row.indisvalid
  ) THEN
    RAISE EXCEPTION 'Verification failed: unique NISN index is missing or invalid';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.players'::regclass
      AND tgname = 'enforce_player_registration_source'
      AND tgenabled = 'O'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Verification failed: registration source trigger is missing or disabled';
  END IF;

  RAISE NOTICE 'Verified player registration RPC, client INSERT denial, organization source, NISN uniqueness, and active trigger';
END;
$verify$;

ROLLBACK;