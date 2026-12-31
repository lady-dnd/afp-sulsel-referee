SELECT enum_row.enumlabel AS role_label
FROM pg_catalog.pg_enum AS enum_row
JOIN pg_catalog.pg_type AS type_row ON type_row.oid = enum_row.enumtypid
JOIN pg_catalog.pg_namespace AS namespace_row ON namespace_row.oid = type_row.typnamespace
WHERE namespace_row.nspname = 'public'
  AND type_row.typname = 'app_role'
  AND enum_row.enumlabel IN ('pelatih', 'pemantau', 'pemain')
ORDER BY enum_row.enumlabel;

SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (table_name, column_name) IN (
    ('players', 'user_id'),
    ('tournament_official_directory', 'user_id')
  )
ORDER BY table_name;

SELECT indexname, tablename
FROM pg_catalog.pg_indexes
WHERE schemaname = 'public'
  AND indexname IN ('players_user_id_unique_idx', 'tournament_official_directory_user_id_unique_idx')
ORDER BY indexname;