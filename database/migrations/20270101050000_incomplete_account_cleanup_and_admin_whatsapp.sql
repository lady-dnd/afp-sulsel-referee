BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $preflight$
BEGIN
  IF to_regclass('public.profiles') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regclass('public.account_registration_contacts') IS NULL
    OR to_regclass('public.referee_contacts') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: profile, role, or private WhatsApp contact dependencies are missing';
  END IF;
  IF to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required administrator authorization helpers are missing';
  END IF;
END;
$preflight$;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS incomplete_warned_at timestamptz,
  ADD COLUMN IF NOT EXISTS incomplete_cleanup_after timestamptz,
  ADD COLUMN IF NOT EXISTS incomplete_cleanup_claimed_at timestamptz,
  ADD COLUMN IF NOT EXISTS incomplete_cleanup_status text,
  ADD COLUMN IF NOT EXISTS incomplete_cleanup_reason text;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_incomplete_cleanup_status_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_incomplete_cleanup_status_check
      CHECK (incomplete_cleanup_status IS NULL OR incomplete_cleanup_status IN (
        'active', 'warned', 'deleted', 'deactivated', 'skipped'
      ));
  END IF;
END;
$constraint$;

CREATE INDEX IF NOT EXISTS idx_profiles_incomplete_warning_due
  ON public.profiles (created_at)
  WHERE is_profile_complete = false
    AND registration_status IN ('pending', 'approved')
    AND incomplete_warned_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_incomplete_cleanup_due
  ON public.profiles (incomplete_cleanup_after)
  WHERE is_profile_complete = false
    AND incomplete_cleanup_after IS NOT NULL;

CREATE OR REPLACE FUNCTION public.reset_incomplete_account_cleanup_when_complete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_profile_complete IS TRUE
    OR NEW.registration_status NOT IN ('pending', 'approved') THEN
    NEW.incomplete_warned_at := NULL;
    NEW.incomplete_cleanup_after := NULL;
    NEW.incomplete_cleanup_claimed_at := NULL;
    NEW.incomplete_cleanup_status := NULL;
    NEW.incomplete_cleanup_reason := NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.reset_incomplete_account_cleanup_when_complete() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_reset_incomplete_account_cleanup_when_complete ON public.profiles;
CREATE TRIGGER trg_reset_incomplete_account_cleanup_when_complete
BEFORE UPDATE OF is_profile_complete, registration_status ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.reset_incomplete_account_cleanup_when_complete();

CREATE OR REPLACE FUNCTION public.claim_incomplete_account_warning(_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH claimed AS (
    UPDATE public.profiles AS profile_row
    SET incomplete_cleanup_status = 'active',
        incomplete_cleanup_claimed_at = now(),
        incomplete_cleanup_reason = NULL
    WHERE profile_row.id = _user_id
      AND profile_row.is_profile_complete IS FALSE
      AND profile_row.registration_status IN ('pending', 'approved')
      AND profile_row.incomplete_warned_at IS NULL
      AND (
        profile_row.incomplete_cleanup_status IS NULL
        OR profile_row.incomplete_cleanup_status = 'skipped'
        OR (
          profile_row.incomplete_cleanup_status = 'active'
          AND profile_row.incomplete_cleanup_claimed_at <= now() - interval '15 minutes'
        )
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.user_roles AS role_row
        WHERE role_row.user_id = profile_row.id
          AND role_row.role IN (
            'super_admin'::public.app_role,
            'admin_provinsi'::public.app_role,
            'admin_kab_kota'::public.app_role,
            'evaluator'::public.app_role
          )
      )
    RETURNING profile_row.id
  )
  SELECT EXISTS (SELECT 1 FROM claimed);
$$;

REVOKE ALL ON FUNCTION public.claim_incomplete_account_warning(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_incomplete_account_warning(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_due_incomplete_account_cleanup(_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH claimed AS (
    UPDATE public.profiles AS profile_row
    SET incomplete_cleanup_status = 'active',
      incomplete_cleanup_claimed_at = now()
    WHERE profile_row.id = _user_id
      AND profile_row.is_profile_complete IS FALSE
      AND profile_row.registration_status IN ('pending', 'approved')
      AND profile_row.incomplete_warned_at IS NOT NULL
      AND profile_row.incomplete_cleanup_after <= now()
      AND (
        profile_row.incomplete_cleanup_status = 'warned'
        OR (
          profile_row.incomplete_cleanup_status = 'active'
          AND profile_row.incomplete_cleanup_claimed_at <= now() - interval '15 minutes'
        )
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.user_roles AS role_row
        WHERE role_row.user_id = profile_row.id
          AND role_row.role IN (
            'super_admin'::public.app_role,
            'admin_provinsi'::public.app_role,
            'admin_kab_kota'::public.app_role,
            'evaluator'::public.app_role
          )
      )
    RETURNING profile_row.id
  )
  SELECT EXISTS (SELECT 1 FROM claimed);
$$;

REVOKE ALL ON FUNCTION public.claim_due_incomplete_account_cleanup(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_incomplete_account_cleanup(uuid) TO service_role;

CREATE TABLE IF NOT EXISTS public.admin_whatsapp_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_type text NOT NULL CHECK (notification_type IN (
    'account_registration_pending', 'event_submission_pending'
  )),
  entity_id uuid NOT NULL,
  kabupaten_kota_id uuid,
  recipient_user_id uuid,
  recipient_role text,
  recipient_phone_hash text NOT NULL,
  whatsapp_status text NOT NULL DEFAULT 'pending' CHECK (whatsapp_status IN (
    'pending', 'sending', 'sent', 'failed', 'skipped'
  )),
  whatsapp_provider text CHECK (whatsapp_provider IS NULL OR whatsapp_provider IN ('meta', 'onegate')),
  whatsapp_message_id text,
  whatsapp_request_id text,
  whatsapp_error_code text,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_attempt_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_whatsapp_notifications_recipient_unique
    UNIQUE (notification_type, entity_id, recipient_phone_hash)
);

CREATE INDEX IF NOT EXISTS idx_admin_whatsapp_notifications_pending
  ON public.admin_whatsapp_notifications (notification_type, entity_id, created_at)
  WHERE whatsapp_status = 'pending';

ALTER TABLE public.admin_whatsapp_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_whatsapp_notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.admin_whatsapp_notifications TO authenticated;
GRANT ALL ON TABLE public.admin_whatsapp_notifications TO service_role;
DROP POLICY IF EXISTS admin_whatsapp_notifications_admin_select ON public.admin_whatsapp_notifications;
CREATE POLICY admin_whatsapp_notifications_admin_select
  ON public.admin_whatsapp_notifications FOR SELECT TO authenticated
  USING (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
  );

CREATE OR REPLACE FUNCTION public.claim_admin_whatsapp_notification(_notification_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH claimed AS (
    UPDATE public.admin_whatsapp_notifications
    SET whatsapp_status = 'sending',
        attempts = attempts + 1,
        last_attempt_at = now(),
        updated_at = now()
    WHERE id = _notification_id
      AND attempts < 5
      AND (
        whatsapp_status IN ('pending', 'failed')
        OR (
          whatsapp_status = 'sending'
          AND last_attempt_at <= now() - interval '15 minutes'
        )
      )
    RETURNING id
  )
  SELECT EXISTS (SELECT 1 FROM claimed);
$$;

REVOKE ALL ON FUNCTION public.claim_admin_whatsapp_notification(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_admin_whatsapp_notification(uuid) TO service_role;

CREATE TABLE IF NOT EXISTS public.account_cleanup_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_user_id uuid NOT NULL,
  requested_role text,
  kabupaten_kota_id uuid,
  registration_status text,
  outcome text NOT NULL CHECK (outcome IN ('warned', 'deleted', 'deactivated', 'skipped', 'failed')),
  reason text,
  error_code text,
  cleanup_source text NOT NULL DEFAULT 'automatic_incomplete_7d',
  executed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_account_cleanup_audit_target_executed
  ON public.account_cleanup_audit_logs (target_user_id, executed_at DESC);

ALTER TABLE public.account_cleanup_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.account_cleanup_audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.account_cleanup_audit_logs TO authenticated;
GRANT ALL ON TABLE public.account_cleanup_audit_logs TO service_role;
DROP POLICY IF EXISTS account_cleanup_audit_admin_select ON public.account_cleanup_audit_logs;
CREATE POLICY account_cleanup_audit_admin_select
  ON public.account_cleanup_audit_logs FOR SELECT TO authenticated
  USING (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
  );

CREATE OR REPLACE FUNCTION public.resolve_admin_whatsapp_recipients(_kabupaten_kota_id uuid)
RETURNS TABLE (user_id uuid, role text, phone text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH eligible_admins AS (
    SELECT DISTINCT ON (role_row.user_id)
      role_row.user_id,
      role_row.role::text AS role
    FROM public.user_roles AS role_row
    JOIN public.profiles AS profile_row ON profile_row.id = role_row.user_id
    WHERE role_row.role IN (
      'super_admin'::public.app_role,
      'admin_provinsi'::public.app_role,
      'admin_kab_kota'::public.app_role
    )
      AND profile_row.is_active IS TRUE
      AND profile_row.deleted_at IS NULL
      AND (
        role_row.role <> 'admin_kab_kota'::public.app_role
        OR profile_row.kabupaten_kota_id = _kabupaten_kota_id
      )
    ORDER BY role_row.user_id,
      CASE role_row.role
        WHEN 'super_admin'::public.app_role THEN 1
        WHEN 'admin_provinsi'::public.app_role THEN 2
        ELSE 3
      END
  )
  SELECT
    eligible.user_id,
    eligible.role,
    coalesce(nullif(btrim(registration_contact.whatsapp_number), ''), nullif(btrim(referee_contact.whatsapp_number), '')) AS phone
  FROM eligible_admins AS eligible
  LEFT JOIN public.account_registration_contacts AS registration_contact
    ON registration_contact.user_id = eligible.user_id
  LEFT JOIN public.referee_contacts AS referee_contact
    ON referee_contact.referee_id = eligible.user_id
  WHERE coalesce(nullif(btrim(registration_contact.whatsapp_number), ''), nullif(btrim(referee_contact.whatsapp_number), '')) IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.resolve_admin_whatsapp_recipients(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_admin_whatsapp_recipients(uuid) TO service_role;

COMMIT;