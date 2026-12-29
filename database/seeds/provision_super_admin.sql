-- Run only after the user has been created in Supabase Auth.
-- Replace the placeholder email before execution. This script never creates or stores a password.
BEGIN;

DO $$
DECLARE
  v_user_id uuid;
BEGIN
  SELECT id INTO v_user_id
  FROM auth.users
  WHERE lower(email) = lower('superadmin@afpsulsel.org')
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Auth user not found: create superadmin@afpsulsel.org in Supabase Auth before running this script';
  END IF;

  UPDATE public.profiles
  SET registration_status = 'approved',
      is_profile_complete = true,
      full_name = COALESCE(NULLIF(full_name, ''), 'Super Admin AFP Sulsel'),
      updated_at = now()
  WHERE id = v_user_id;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_user_id, 'super_admin'::public.app_role)
  ON CONFLICT (user_id, role) DO NOTHING;
END $$;

COMMIT;
