BEGIN;

-- Backfill profile email from the authentication source of truth.
UPDATE public.profiles AS p
SET email = u.email,
    updated_at = now()
FROM auth.users AS u
WHERE u.id = p.id
  AND NULLIF(btrim(u.email), '') IS NOT NULL
  AND (p.email IS DISTINCT FROM u.email);

-- Ensure new auth accounts also create profiles with email populated.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    full_name,
    email,
    kabupaten_kota_id,
    requested_role,
    registration_status,
    is_profile_complete,
    is_active
  )
  VALUES (
    NEW.id,
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data->>'full_name'), ''), NEW.email),
    NEW.email,
    NULLIF(NEW.raw_user_meta_data->>'kabupaten_kota_id', '')::uuid,
    NEW.raw_user_meta_data->>'requested_role',
    'pending',
    false,
    true
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      full_name = COALESCE(NULLIF(public.profiles.full_name, ''), EXCLUDED.full_name),
      updated_at = now();

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_user_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.profiles
  SET email = NEW.email,
      updated_at = now()
  WHERE id = NEW.id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_email_updated ON auth.users;
CREATE TRIGGER on_auth_user_email_updated
AFTER UPDATE OF email ON auth.users
FOR EACH ROW
WHEN (OLD.email IS DISTINCT FROM NEW.email)
EXECUTE FUNCTION public.sync_user_email();

DROP FUNCTION IF EXISTS public.get_pending_registrations();
CREATE FUNCTION public.get_pending_registrations()
RETURNS TABLE(
  id uuid,
  full_name text,
  email text,
  kabupaten_kota_id uuid,
  kabupaten_kota_name text,
  requested_role text,
  registration_status text,
  created_at timestamp with time zone
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id,
    p.full_name,
    p.email,
    p.kabupaten_kota_id,
    kk.name,
    p.requested_role,
    p.registration_status,
    p.created_at
  FROM public.profiles AS p
  LEFT JOIN public.kabupaten_kota AS kk ON kk.id = p.kabupaten_kota_id
  WHERE p.registration_status = 'pending'
    AND (
      public.is_admin_provinsi(auth.uid())
      OR (
        public.has_role(auth.uid(), 'admin_kab_kota')
        AND p.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
      )
    )
  ORDER BY p.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sync_user_email() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_pending_registrations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO service_role;
GRANT EXECUTE ON FUNCTION public.sync_user_email() TO service_role;
GRANT EXECUTE ON FUNCTION public.get_pending_registrations() TO authenticated, service_role;

COMMIT;
