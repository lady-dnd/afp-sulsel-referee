SELECT conname, pg_catalog.pg_get_constraintdef(oid) AS definition
FROM pg_catalog.pg_constraint
WHERE conrelid = 'public.registration_documents'::regclass
  AND conname = 'registration_documents_type_check'
  AND pg_catalog.pg_get_constraintdef(oid) LIKE '%coach_recommendation%'
  AND pg_catalog.pg_get_constraintdef(oid) LIKE '%player_identity%';
