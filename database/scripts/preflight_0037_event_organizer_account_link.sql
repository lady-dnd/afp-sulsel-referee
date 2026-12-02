-- Read-only preflight for database/migrations/0037_event_organizer_account_link.sql.
DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regclass('public.event_applicant_contacts') IS NULL
    OR to_regclass('public.issued_documents') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL
    OR to_regtype('public.app_role') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_admin(uuid)') IS NULL
    OR to_regprocedure('public.get_user_kabupaten_kota(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required event organizer objects are missing';
  END IF;

  IF EXISTS (
    SELECT required.column_name
    FROM (VALUES
      ('profiles', 'id'), ('profiles', 'full_name'), ('profiles', 'email'),
      ('profiles', 'kabupaten_kota_id'), ('profiles', 'is_active'),
      ('profiles', 'deleted_at'), ('profiles', 'registration_status'),
      ('user_roles', 'user_id'), ('user_roles', 'role'),
      ('events', 'id'), ('events', 'created_by'),
      ('event_applicant_contacts', 'event_id'),
      ('issued_documents', 'source_entity_type'),
      ('issued_documents', 'source_entity_id'),
      ('issued_documents', 'document_type'), ('issued_documents', 'issued_by')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required organizer-link columns are missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'events'
      AND column_name = 'organizer_user_id'
      AND data_type <> 'uuid'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: events.organizer_user_id must be uuid';
  END IF;
END;
$$;

SELECT to_regclass('public.events') AS events_table,
       to_regclass('public.event_applicant_contacts') AS applicant_contacts_table,
       to_regclass('public.issued_documents') AS issued_documents_table,
       to_regprocedure('public.is_admin_provinsi(uuid)') AS admin_province_helper,
       to_regprocedure('public.has_role(uuid,public.app_role)') AS role_helper;

SELECT count(DISTINCT user_role.user_id) AS active_approved_panitia_accounts
FROM public.user_roles AS user_role
JOIN public.profiles AS profile ON profile.id = user_role.user_id
WHERE user_role.role = 'panitia'::public.app_role
  AND profile.is_active IS DISTINCT FROM false
  AND profile.deleted_at IS NULL
  AND (profile.registration_status = 'approved' OR profile.registration_status IS NULL);