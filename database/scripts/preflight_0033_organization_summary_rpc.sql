-- Read-only preflight for database/migrations/0033_fix_organization_summary_rpc_varchar_returns.sql.
DO $$
DECLARE
  missing_columns text;
BEGIN
  IF to_regprocedure('public.get_my_organization_summary_rpc()') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: get_my_organization_summary_rpc() is missing';
  END IF;

  SELECT string_agg(required.table_name || '.' || required.column_name, ', ')
  INTO missing_columns
  FROM (VALUES
    ('schools', 'phone'),
    ('schools', 'email'),
    ('clubs', 'phone'),
    ('clubs', 'email')
  ) AS required(table_name, column_name)
  LEFT JOIN information_schema.columns AS column_info
    ON column_info.table_schema = 'public'
    AND column_info.table_name = required.table_name
    AND column_info.column_name = required.column_name
  WHERE column_info.column_name IS NULL;

  IF missing_columns IS NOT NULL THEN
    RAISE EXCEPTION 'Preflight failed: required organization contact columns are missing: %', missing_columns;
  END IF;
END;
$$;

SELECT table_name, column_name, data_type, udt_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('schools', 'clubs')
  AND column_name IN ('phone', 'email')
ORDER BY table_name, column_name;

SELECT pg_get_function_result('public.get_my_organization_summary_rpc()'::regprocedure) AS rpc_result_type;