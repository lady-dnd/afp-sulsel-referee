BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL
    OR to_regclass('public.account_registration_contacts') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: profile or account WhatsApp contact table is missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'approved_by'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'registration_status'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: profile approval columns are missing';
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.account_approval_whatsapp_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  whatsapp_status text NOT NULL DEFAULT 'pending'
    CHECK (whatsapp_status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
  whatsapp_provider text CHECK (whatsapp_provider IS NULL OR whatsapp_provider = 'onegate'),
  whatsapp_message_id text,
  whatsapp_request_id text,
  whatsapp_error_code text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_account_approval_whatsapp_pending
  ON public.account_approval_whatsapp_notifications (user_id, created_at DESC)
  WHERE whatsapp_status = 'pending';

ALTER TABLE public.account_approval_whatsapp_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.account_approval_whatsapp_notifications FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.account_approval_whatsapp_notifications TO service_role;

CREATE OR REPLACE FUNCTION public.enqueue_account_approval_whatsapp_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.registration_status = 'approved'
    AND OLD.registration_status IS DISTINCT FROM NEW.registration_status
    AND NEW.approved_by IS NOT NULL THEN
    INSERT INTO public.account_approval_whatsapp_notifications (user_id, approved_by)
    VALUES (NEW.id, NEW.approved_by);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_account_approval_whatsapp_notification() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_account_approval_whatsapp_notification() TO service_role;

DROP TRIGGER IF EXISTS enqueue_account_approval_whatsapp_notification_after_status ON public.profiles;
CREATE TRIGGER enqueue_account_approval_whatsapp_notification_after_status
AFTER UPDATE OF registration_status ON public.profiles
FOR EACH ROW
WHEN (OLD.registration_status IS DISTINCT FROM NEW.registration_status
  AND NEW.registration_status = 'approved')
EXECUTE FUNCTION public.enqueue_account_approval_whatsapp_notification();

COMMIT;