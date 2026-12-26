BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $migration$
DECLARE
  v_signature text;
  v_function_oid oid;
  v_definition text;
  v_old_check text := $old$nullif(pg_catalog.btrim(entry.value->>'license_number'), '') IS NULL$old$;
  v_new_check text := $new$(nullif(pg_catalog.btrim(entry.value->>'license_number'), '') IS NULL
        AND nullif(pg_catalog.btrim(entry.value->>'license_type'), '') IS DISTINCT FROM 'Belum Berlisensi')$new$;
BEGIN
  FOREACH v_signature IN ARRAY ARRAY[
    'public.submit_tournament_entry_rpc(uuid, uuid, uuid, uuid, uuid, character varying, character varying, character varying, character varying, character varying, jsonb, jsonb, text)',
    'public.save_manager_tournament_officials_rpc(uuid, jsonb)'
  ]
  LOOP
    v_function_oid := pg_catalog.to_regprocedure(v_signature);
    IF v_function_oid IS NULL THEN
      RAISE EXCEPTION 'Expected function signature is missing: %', v_signature;
    END IF;

    v_definition := pg_catalog.pg_get_functiondef(v_function_oid);
    IF pg_catalog.strpos(v_definition, v_new_check) > 0 THEN
      IF pg_catalog.strpos(v_definition, v_old_check) > 0 THEN
        RAISE EXCEPTION 'Function has mixed old and new license checks: %', v_signature;
      END IF;
      CONTINUE;
    END IF;
    IF pg_catalog.strpos(v_definition, v_old_check) = 0
      OR pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old_check, '')) <> pg_catalog.length(v_old_check) THEN
      RAISE EXCEPTION 'Expected license-number check was not found exactly once: %', v_signature;
    END IF;

    EXECUTE pg_catalog.replace(v_definition, v_old_check, v_new_check);
  END LOOP;
END;
$migration$;

COMMIT;