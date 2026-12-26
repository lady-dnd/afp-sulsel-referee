-- Read-only metadata verification for draft 0059.
-- Run only after the migration has been reviewed and applied to an isolated staging database.
BEGIN;
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  scan_oid oid := to_regprocedure('public.screen_event_player_barcode_rpc(uuid,text)');
  directory_oid oid := to_regprocedure('public.get_player_admin_directory_rpc(text,uuid,text,text,integer,integer)');
  details_oid oid := to_regprocedure('public.get_team_screening_details_rpc(uuid)');
  document_guard_oid oid := to_regprocedure('public.can_review_tournament_player(uuid)');
  scan_definition text;
  details_definition text;
  document_guard_definition text;
BEGIN
  IF scan_oid IS NULL OR directory_oid IS NULL OR details_oid IS NULL OR document_guard_oid IS NULL THEN
    RAISE EXCEPTION 'Verification failed: expected player workflow RPCs are missing';
  END IF;

  IF NOT (SELECT prosecdef FROM pg_catalog.pg_proc WHERE oid = scan_oid)
    OR NOT (SELECT prosecdef FROM pg_catalog.pg_proc WHERE oid = directory_oid)
    OR NOT (SELECT prosecdef FROM pg_catalog.pg_proc WHERE oid = details_oid) THEN
    RAISE EXCEPTION 'Verification failed: an access-controlled RPC is not SECURITY DEFINER';
  END IF;

  IF has_function_privilege('anon', scan_oid, 'EXECUTE')
    OR has_function_privilege('anon', directory_oid, 'EXECUTE')
    OR has_function_privilege('anon', details_oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'Verification failed: anon can execute a private workflow RPC';
  END IF;

  IF NOT has_function_privilege('authenticated', scan_oid, 'EXECUTE')
    OR NOT has_function_privilege('authenticated', directory_oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'Verification failed: authenticated role cannot call the expected RPCs';
  END IF;

  SELECT pg_catalog.pg_get_functiondef(scan_oid) INTO scan_definition;
  IF scan_definition ~* '''(nik|nisn|student_id_number|document_number|file_url|date_of_birth)''' THEN
    RAISE EXCEPTION 'Verification failed: scan response references sensitive identity/document fields';
  END IF;

  SELECT pg_catalog.pg_get_functiondef(details_oid) INTO details_definition;
  SELECT pg_catalog.pg_get_functiondef(document_guard_oid) INTO document_guard_definition;
  IF pg_catalog.position('panitia' IN pg_catalog.lower(details_definition)) > 0
    OR pg_catalog.position('panitia' IN pg_catalog.lower(document_guard_definition)) > 0 THEN
    RAISE EXCEPTION 'Verification failed: panitia remains in a private roster/document guard';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger AS trigger_row
    WHERE trigger_row.tgrelid = 'public.event_teams'::regclass
      AND trigger_row.tgname = 'zz_guard_event_team_association_screening'
      AND trigger_row.tgenabled = 'O'
      AND NOT trigger_row.tgisinternal
  ) THEN
    RAISE EXCEPTION 'Verification failed: association screening/freeze guard trigger is missing or disabled';
  END IF;
END;
$$;

ROLLBACK;
