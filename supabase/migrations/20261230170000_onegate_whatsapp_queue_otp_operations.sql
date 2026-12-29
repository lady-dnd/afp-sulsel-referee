BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.cleanup_expired_whatsapp_otp()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  expired_count integer;
BEGIN
  UPDATE public.whatsapp_otp_challenges
  SET status = 'expired', updated_at = now()
  WHERE status = 'active' AND expires_at <= now();
  GET DIAGNOSTICS expired_count = ROW_COUNT;

  UPDATE public.whatsapp_notification_queue
  SET status = 'expired', completed_at = now(), updated_at = now()
  WHERE status IN ('pending', 'processing', 'failed')
    AND notification_type = 'otp'
    AND expires_at IS NOT NULL
    AND expires_at <= now();

  DELETE FROM public.whatsapp_otp_challenges
  WHERE created_at < now() - interval '30 days'
    AND status IN ('verified', 'expired', 'invalidated', 'locked');

  RETURN expired_count;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.cleanup_expired_whatsapp_otp() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_whatsapp_otp() TO service_role;

CREATE OR REPLACE FUNCTION public.claim_whatsapp_notification_queue(p_limit integer DEFAULT 25)
RETURNS SETOF public.whatsapp_notification_queue
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN
    RAISE EXCEPTION 'Invalid queue batch limit';
  END IF;

  RETURN QUERY
  WITH candidate AS (
    SELECT q.id
    FROM public.whatsapp_notification_queue q
    WHERE q.status IN ('pending', 'failed')
      AND q.next_attempt_at <= now()
      AND (q.expires_at IS NULL OR q.expires_at > now())
      AND q.notification_type <> 'otp'
    ORDER BY q.priority ASC, q.created_at ASC
    LIMIT p_limit
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.whatsapp_notification_queue q
  SET status = 'processing', claimed_at = now(), claimed_by = 'process-whatsapp-queue', updated_at = now()
  FROM candidate c
  WHERE q.id = c.id
  RETURNING q.*;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_whatsapp_notification_queue(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_notification_queue(integer) TO service_role;

COMMIT;
