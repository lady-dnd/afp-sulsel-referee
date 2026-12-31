BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
DECLARE
  duplicate_count integer;
BEGIN
  SELECT COUNT(*)
  INTO duplicate_count
  FROM (
    SELECT user_id, role
    FROM public.user_roles
    GROUP BY user_id, role
    HAVING COUNT(*) > 1
  ) duplicates;

  IF duplicate_count > 0 THEN
    RAISE EXCEPTION 'DUPLICATE_USER_ROLES: ditemukan % pasangan (user_id, role) duplikat', duplicate_count;
  END IF;
END;
$$;

DO $$
DECLARE
  has_matching_constraint boolean;
  has_matching_index boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_constraint constraint_row
    WHERE constraint_row.conrelid = 'public.user_roles'::regclass
      AND constraint_row.contype = 'u'
      AND constraint_row.conname = 'user_roles_user_id_role_key'
      AND ARRAY(
        SELECT attribute_row.attname
        FROM unnest(constraint_row.conkey::smallint[]) WITH ORDINALITY key(attnum, ordinality)
        JOIN pg_attribute attribute_row
          ON attribute_row.attrelid = constraint_row.conrelid
         AND attribute_row.attnum = key.attnum
        ORDER BY key.ordinality
      ) = ARRAY['user_id', 'role']::name[]
  ) INTO has_matching_constraint;

  SELECT EXISTS (
    SELECT 1
    FROM pg_index index_row
    WHERE index_row.indrelid = 'public.user_roles'::regclass
      AND index_row.indisunique
      AND index_row.indisvalid
      AND index_row.indpred IS NULL
      AND ARRAY(
        SELECT attribute_row.attname
        FROM unnest(index_row.indkey::smallint[]) WITH ORDINALITY key(attnum, ordinality)
        JOIN pg_attribute attribute_row
          ON attribute_row.attrelid = index_row.indrelid
         AND attribute_row.attnum = key.attnum
        ORDER BY key.ordinality
      ) = ARRAY['user_id', 'role']::name[]
  ) INTO has_matching_index;

  IF NOT has_matching_constraint AND NOT has_matching_index THEN
    ALTER TABLE public.user_roles
      ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);
  END IF;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint constraint_row
    WHERE constraint_row.conrelid = 'public.school_managers'::regclass
      AND constraint_row.contype = 'p'
      AND ARRAY(
        SELECT attribute_row.attname
        FROM unnest(constraint_row.conkey::smallint[]) WITH ORDINALITY key(attnum, ordinality)
        JOIN pg_attribute attribute_row
          ON attribute_row.attrelid = constraint_row.conrelid
         AND attribute_row.attnum = key.attnum
        ORDER BY key.ordinality
      ) = ARRAY['school_id', 'user_id']::name[]
  ) THEN
    RAISE EXCEPTION 'PREFLIGHT_FAILED: school_managers PRIMARY KEY (school_id, user_id) tidak ditemukan';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint constraint_row
    WHERE constraint_row.conrelid = 'public.club_managers'::regclass
      AND constraint_row.contype = 'p'
      AND ARRAY(
        SELECT attribute_row.attname
        FROM unnest(constraint_row.conkey::smallint[]) WITH ORDINALITY key(attnum, ordinality)
        JOIN pg_attribute attribute_row
          ON attribute_row.attrelid = constraint_row.conrelid
         AND attribute_row.attnum = key.attnum
        ORDER BY key.ordinality
      ) = ARRAY['club_id', 'user_id']::name[]
  ) THEN
    RAISE EXCEPTION 'PREFLIGHT_FAILED: club_managers PRIMARY KEY (club_id, user_id) tidak ditemukan';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint constraint_row
    WHERE constraint_row.conrelid = 'public.registration_submissions'::regclass
      AND constraint_row.contype = 'u'
      AND ARRAY(
        SELECT attribute_row.attname
        FROM unnest(constraint_row.conkey::smallint[]) WITH ORDINALITY key(attnum, ordinality)
        JOIN pg_attribute attribute_row
          ON attribute_row.attrelid = constraint_row.conrelid
         AND attribute_row.attnum = key.attnum
        ORDER BY key.ordinality
      ) = ARRAY['user_id']::name[]
  ) THEN
    RAISE EXCEPTION 'PREFLIGHT_FAILED: registration_submissions UNIQUE (user_id) tidak ditemukan';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_index index_row
    WHERE index_row.indrelid = 'public.registration_documents'::regclass
      AND index_row.indisunique
      AND index_row.indisvalid
      AND index_row.indpred IS NULL
      AND ARRAY(
        SELECT attribute_row.attname
        FROM unnest(index_row.indkey::smallint[]) WITH ORDINALITY key(attnum, ordinality)
        JOIN pg_attribute attribute_row
          ON attribute_row.attrelid = index_row.indrelid
         AND attribute_row.attnum = key.attnum
        ORDER BY key.ordinality
      ) = ARRAY['user_id', 'document_type']::name[]
  ) THEN
    RAISE EXCEPTION 'PREFLIGHT_FAILED: registration_documents UNIQUE (user_id, document_type) tidak ditemukan';
  END IF;
END;
$$;

COMMIT;
