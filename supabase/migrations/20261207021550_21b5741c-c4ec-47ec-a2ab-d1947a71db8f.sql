BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- NOT VALID preserves historical legacy-provider rows unchanged, while enforcing
-- the active-provider whitelist on every subsequent insert/update.
ALTER TABLE public.assignment_notifications
  DROP CONSTRAINT IF EXISTS assignment_notifications_whatsapp_provider_check;
ALTER TABLE public.assignment_notifications
  ADD CONSTRAINT assignment_notifications_whatsapp_provider_check
  CHECK (whatsapp_provider IS NULL OR whatsapp_provider IN ('meta', 'onegate')) NOT VALID;

ALTER TABLE public.message_delivery_ledger
  DROP CONSTRAINT IF EXISTS message_delivery_ledger_provider_check;
ALTER TABLE public.message_delivery_ledger
  ADD CONSTRAINT message_delivery_ledger_provider_check
  CHECK (provider IN ('meta', 'onegate')) NOT VALID;

-- Preserve the deployed claim ownership and pending-state gates. Only the
-- provider whitelist changes; the function remains server-only.
CREATE OR REPLACE FUNCTION public.finalize_notification_channel(
  p_assignment_id uuid, p_channel text, p_claim_id uuid, p_status text,
  p_provider text DEFAULT NULL, p_request_id bigint DEFAULT NULL,
  p_error_code text DEFAULT NULL
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_affected integer := 0;
BEGIN
  IF p_assignment_id IS NULL OR p_claim_id IS NULL THEN RETURN 0; END IF;
  IF p_channel IS DISTINCT FROM 'email' AND p_channel IS DISTINCT FROM 'whatsapp' THEN RETURN 0; END IF;
  IF p_status NOT IN ('sent', 'failed') THEN RETURN 0; END IF;
  IF p_channel = 'whatsapp' AND p_provider IS NOT NULL AND p_provider NOT IN ('meta', 'onegate') THEN RETURN 0; END IF;
  IF p_channel = 'email' THEN
    UPDATE public.assignment_notifications n
    SET email_status = p_status,
        email_sent_at = CASE WHEN p_status = 'sent' THEN now() ELSE n.email_sent_at END,
        email_error_code = CASE WHEN p_status = 'failed' THEN COALESCE(p_error_code, 'provider_failed') ELSE NULL END,
        updated_at = now()
    FROM public.notification_channel_claims c
    WHERE n.assignment_id = p_assignment_id AND c.assignment_id = p_assignment_id
      AND c.channel = p_channel AND c.claim_id = p_claim_id AND n.email_status = 'pending';
    GET DIAGNOSTICS v_affected = ROW_COUNT;
  ELSE
    UPDATE public.assignment_notifications n
    SET whatsapp_status = p_status,
        whatsapp_provider = p_provider,
        whatsapp_request_id = p_request_id,
        whatsapp_sent_at = CASE WHEN p_status = 'sent' THEN now() ELSE n.whatsapp_sent_at END,
        whatsapp_error_code = CASE WHEN p_status = 'failed' THEN COALESCE(p_error_code, 'provider_failed') ELSE NULL END,
        updated_at = now()
    FROM public.notification_channel_claims c
    WHERE n.assignment_id = p_assignment_id AND c.assignment_id = p_assignment_id
      AND c.channel = p_channel AND c.claim_id = p_claim_id AND n.whatsapp_status = 'pending';
    GET DIAGNOSTICS v_affected = ROW_COUNT;
  END IF;
  IF v_affected = 1 THEN
    DELETE FROM public.notification_channel_claims c
    WHERE c.assignment_id = p_assignment_id AND c.channel = p_channel AND c.claim_id = p_claim_id;
  END IF;
  RETURN v_affected;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.finalize_notification_channel(uuid, text, uuid, text, text, bigint, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_notification_channel(uuid, text, uuid, text, text, bigint, text) TO service_role;
COMMIT;;
