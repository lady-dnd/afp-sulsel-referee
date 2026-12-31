BEGIN;
SET LOCAL statement_timeout = '30s';

DO $preflight$
BEGIN
  IF to_regclass('public.registration_documents') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: public.registration_documents is missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'registration_documents'
      AND column_name = 'document_type'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: registration_documents.document_type is missing';
  END IF;
END;
$preflight$;

ROLLBACK;
