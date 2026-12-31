BEGIN;
SET LOCAL lock_timeout = '5s';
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

ALTER TABLE public.registration_documents
  DROP CONSTRAINT IF EXISTS registration_documents_type_check;

ALTER TABLE public.registration_documents
  ADD CONSTRAINT registration_documents_type_check
  CHECK (document_type IN (
    'profile_photo', 'ktp', 'license', 'organizer_assignment', 'club_assignment',
    'school_assignment', 'organization_legal_document', 'organization_verification',
    'coach_license', 'coach_recommendation', 'observer_assignment', 'birth_certificate',
    'coach_profile', 'observer_profile', 'player_identity'
  ))
  NOT VALID;

ALTER TABLE public.registration_documents
  VALIDATE CONSTRAINT registration_documents_type_check;

COMMIT;
