-- Read-only preflight for database/migrations/0034_fix_register_organization_rpc_ambiguous_ids.sql.
DO $$
BEGIN
  IF to_regprocedure('public.register_school_rpc(text,text,uuid,text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: register_school_rpc(text,text,uuid,text,text,text) is missing';
  END IF;
  IF to_regprocedure('public.register_club_rpc(text,text,uuid,text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: register_club_rpc(text,text,uuid,text,text,text) is missing';
  END IF;
  IF to_regclass('public.school_managers') IS NULL OR to_regclass('public.club_managers') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: organization manager tables are missing';
  END IF;
END;
$$;

SELECT
  to_regprocedure('public.register_school_rpc(text,text,uuid,text,text,text)') AS register_school_rpc,
  to_regprocedure('public.register_club_rpc(text,text,uuid,text,text,text)') AS register_club_rpc;

SELECT table_name, column_name, data_type, udt_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('school_managers', 'club_managers')
  AND column_name IN ('school_id', 'club_id', 'user_id', 'is_active')
ORDER BY table_name, ordinal_position;