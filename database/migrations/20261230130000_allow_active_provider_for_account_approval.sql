BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE public.account_approval_whatsapp_notifications
  DROP CONSTRAINT IF EXISTS account_approval_whatsapp_notifications_whatsapp_provider_check;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.account_approval_whatsapp_notifications'::regclass
      AND conname = 'account_approval_whatsapp_notifications_provider_check'
  ) THEN
    ALTER TABLE public.account_approval_whatsapp_notifications
      ADD CONSTRAINT account_approval_whatsapp_notifications_provider_check
      CHECK (whatsapp_provider IS NULL OR whatsapp_provider IN ('meta', 'onegate'));
  END IF;
END;
$$;

COMMIT;
