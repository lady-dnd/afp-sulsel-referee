BEGIN;
SET LOCAL statement_timeout = '30s';

DO $preflight$
DECLARE
  v_has_user_id boolean;
  v_duplicates boolean;
BEGIN
  IF to_regtype('public.app_role') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.tournament_official_directory') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: registration role or identity tables are missing';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'players' AND column_name = 'user_id'
  ) INTO v_has_user_id;
  IF v_has_user_id THEN
    IF (SELECT data_type FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'players' AND column_name = 'user_id') <> 'uuid' THEN
      RAISE EXCEPTION 'Preflight failed: players.user_id exists with an incompatible type';
    END IF;
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.players WHERE user_id IS NOT NULL GROUP BY user_id HAVING count(*) > 1)'
      INTO v_duplicates;
    IF v_duplicates THEN RAISE EXCEPTION 'Preflight failed: duplicate player user links exist'; END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tournament_official_directory' AND column_name = 'user_id'
  ) INTO v_has_user_id;
  IF v_has_user_id THEN
    IF (SELECT data_type FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'tournament_official_directory' AND column_name = 'user_id') <> 'uuid' THEN
      RAISE EXCEPTION 'Preflight failed: tournament_official_directory.user_id exists with an incompatible type';
    END IF;
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.tournament_official_directory WHERE user_id IS NOT NULL GROUP BY user_id HAVING count(*) > 1)'
      INTO v_duplicates;
    IF v_duplicates THEN RAISE EXCEPTION 'Preflight failed: duplicate coach user links exist'; END IF;
  END IF;
END;
$preflight$;

ROLLBACK;