BEGIN;

CREATE TABLE IF NOT EXISTS public.event_email_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  notification_kind text NOT NULL,
  recipient_email text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  attempt_count integer NOT NULL DEFAULT 0,
  provider text,
  provider_message_id text,
  last_error text,
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_email_notifications_kind_check CHECK (
    notification_kind IN (
      'submission_association',
      'approval_applicant',
      'assignment_finalized_association'
    )
  ),
  CONSTRAINT event_email_notifications_status_check CHECK (
    status IN ('pending', 'processing', 'sent', 'failed', 'skipped')
  ),
  CONSTRAINT event_email_notifications_unique UNIQUE (event_id, notification_kind, recipient_email)
);

CREATE INDEX IF NOT EXISTS idx_event_email_notifications_event_id
  ON public.event_email_notifications(event_id);

CREATE INDEX IF NOT EXISTS idx_event_email_notifications_status
  ON public.event_email_notifications(status);

ALTER TABLE public.event_email_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read event email notifications" ON public.event_email_notifications;
CREATE POLICY "Admins can read event email notifications"
  ON public.event_email_notifications
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('super_admin', 'admin_provinsi')
    )
    OR EXISTS (
      SELECT 1
      FROM public.user_roles ur
      JOIN public.profiles p ON p.id = ur.user_id
      JOIN public.events e ON e.id = event_email_notifications.event_id
      WHERE ur.user_id = auth.uid()
        AND ur.role = 'admin_kab_kota'
        AND p.kabupaten_kota_id = e.kabupaten_kota_id
    )
  );

CREATE OR REPLACE FUNCTION public.claim_event_email_notification(
  p_event_id uuid,
  p_notification_kind text,
  p_recipient_email text
)
RETURNS TABLE (
  id uuid,
  claimed boolean,
  current_status text,
  attempt_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text := lower(btrim(p_recipient_email));
  v_row public.event_email_notifications%ROWTYPE;
BEGIN
  IF p_event_id IS NULL OR v_email = '' THEN
    RAISE EXCEPTION 'event_id dan recipient_email wajib diisi';
  END IF;

  INSERT INTO public.event_email_notifications (
    event_id,
    notification_kind,
    recipient_email,
    status,
    attempt_count,
    claimed_at,
    updated_at
  )
  VALUES (
    p_event_id,
    p_notification_kind,
    v_email,
    'processing',
    1,
    now(),
    now()
  )
  ON CONFLICT (event_id, notification_kind, recipient_email) DO NOTHING
  RETURNING * INTO v_row;

  IF FOUND THEN
    RETURN QUERY SELECT v_row.id, true, v_row.status, v_row.attempt_count;
    RETURN;
  END IF;

  UPDATE public.event_email_notifications AS n
  SET
    status = 'processing',
    attempt_count = n.attempt_count + 1,
    claimed_at = now(),
    updated_at = now()
  WHERE n.event_id = p_event_id
    AND n.notification_kind = p_notification_kind
    AND n.recipient_email = v_email
    AND (
      n.status IN ('pending', 'failed', 'skipped')
      OR (n.status = 'processing' AND n.claimed_at < now() - interval '5 minutes')
    )
  RETURNING * INTO v_row;

  IF FOUND THEN
    RETURN QUERY SELECT v_row.id, true, v_row.status, v_row.attempt_count;
    RETURN;
  END IF;

  SELECT * INTO v_row
  FROM public.event_email_notifications n
  WHERE n.event_id = p_event_id
    AND n.notification_kind = p_notification_kind
    AND n.recipient_email = v_email;

  RETURN QUERY SELECT v_row.id, false, v_row.status, v_row.attempt_count;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_event_email_notification(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_event_email_notification(uuid, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.finalize_event_email_notification(
  p_id uuid,
  p_status text,
  p_provider text DEFAULT NULL,
  p_provider_message_id text DEFAULT NULL,
  p_last_error text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_status NOT IN ('sent', 'failed', 'skipped') THEN
    RAISE EXCEPTION 'Status final tidak valid: %', p_status;
  END IF;

  UPDATE public.event_email_notifications
  SET
    status = p_status,
    provider = COALESCE(p_provider, provider),
    provider_message_id = COALESCE(p_provider_message_id, provider_message_id),
    last_error = CASE WHEN p_status = 'sent' THEN NULL ELSE p_last_error END,
    sent_at = CASE WHEN p_status = 'sent' THEN COALESCE(sent_at, now()) ELSE sent_at END,
    updated_at = now()
  WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_event_email_notification(uuid, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_event_email_notification(uuid, text, text, text, text) TO service_role;

COMMIT;
