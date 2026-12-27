-- DRAFT OFFLINE: approval, preflight, and staging review required before deployment.
-- Aligns the compatibility afk_origin label with kabupaten_kota_id as the authority.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: profiles or kabupaten_kota is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'kabupaten_kota_id'
  ) OR NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'afk_origin'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: profile region columns are missing';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_profile_afk_origin_from_region()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.kabupaten_kota_id IS NULL THEN
    NEW.afk_origin := NULL;
    RETURN NEW;
  END IF;

  SELECT 'AFK ' || region.name
  INTO NEW.afk_origin
  FROM public.kabupaten_kota AS region
  WHERE region.id = NEW.kabupaten_kota_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kabupaten/kota tidak ditemukan: %', NEW.kabupaten_kota_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_profile_afk_origin_from_region ON public.profiles;
CREATE TRIGGER sync_profile_afk_origin_from_region
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.sync_profile_afk_origin_from_region();

UPDATE public.profiles AS profile
SET afk_origin = 'AFK ' || region.name
FROM public.kabupaten_kota AS region
WHERE profile.kabupaten_kota_id = region.id
  AND coalesce(profile.afk_origin, '') IS DISTINCT FROM 'AFK ' || region.name;

COMMIT;
