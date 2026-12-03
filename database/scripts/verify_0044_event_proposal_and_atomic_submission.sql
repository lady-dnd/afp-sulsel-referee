-- Verification for 0044 draft migration.
-- Run against staging only after applying 0044.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute
    WHERE attrelid = 'public.events'::regclass
      AND attname = 'document_path'
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'Missing public.events.document_path';
  END IF;

  IF to_regprocedure('public.submit_event_with_details_rpc(text,date,date,text,text,text,uuid,text,uuid[],uuid,text,text,text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Missing public.submit_event_with_details_rpc';
  END IF;

  IF NOT has_function_privilege('authenticated', 'public.submit_event_with_details_rpc(text,date,date,text,text,text,uuid,text,uuid[],uuid,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated lacks EXECUTE on submit_event_with_details_rpc';
  END IF;

  IF has_function_privilege('PUBLIC', 'public.submit_event_with_details_rpc(text,date,date,text,text,text,uuid,text,uuid[],uuid,text,text,text,text,text)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.submit_event_with_details_rpc(text,date,date,text,text,text,uuid,text,uuid[],uuid,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'PUBLIC or anon has EXECUTE on submit_event_with_details_rpc';
  END IF;
END $$;

SELECT id, name, document_path
FROM public.events
WHERE document_path IS NOT NULL
ORDER BY created_at DESC
LIMIT 20;
