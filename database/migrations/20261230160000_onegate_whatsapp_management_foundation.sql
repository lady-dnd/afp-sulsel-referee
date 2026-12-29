BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regprocedure('public.is_admin(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: public.is_admin(uuid) is required';
  END IF;
  IF to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: public.profiles is required';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.whatsapp_device_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_name text NOT NULL,
  provider text NOT NULL DEFAULT 'onegate' CHECK (provider = 'onegate'),
  organization_phone text,
  is_active boolean NOT NULL DEFAULT true,
  connection_status text NOT NULL DEFAULT 'UNKNOWN'
    CHECK (connection_status IN ('CONNECTED', 'DISCONNECTED', 'CHECKING', 'UNKNOWN', 'AUTH_ERROR')),
  credential_reference text,
  paired_at timestamptz,
  last_connected_at timestamptz,
  last_health_check_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_device_settings_single_active
  ON public.whatsapp_device_settings ((is_active)) WHERE is_active;

CREATE TABLE IF NOT EXISTS public.whatsapp_device_health_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id uuid NOT NULL REFERENCES public.whatsapp_device_settings(id) ON DELETE CASCADE,
  previous_status text CHECK (previous_status IS NULL OR previous_status IN ('CONNECTED', 'DISCONNECTED', 'CHECKING', 'UNKNOWN', 'AUTH_ERROR')),
  connection_status text NOT NULL CHECK (connection_status IN ('CONNECTED', 'DISCONNECTED', 'CHECKING', 'UNKNOWN', 'AUTH_ERROR')),
  me_response jsonb,
  status_response jsonb,
  http_status integer,
  latency_ms integer,
  error_code text,
  checked_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_device_health_device_checked_idx
  ON public.whatsapp_device_health_logs(device_id, checked_at DESC);

CREATE TABLE IF NOT EXISTS public.whatsapp_notification_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_key text NOT NULL,
  name text NOT NULL,
  provider_template_id text,
  message_text text NOT NULL,
  required_variables text[] NOT NULL DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(template_key)
);

CREATE TABLE IF NOT EXISTS public.whatsapp_notification_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key text NOT NULL UNIQUE,
  setting_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_notification_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id uuid REFERENCES public.whatsapp_device_settings(id) ON DELETE SET NULL,
  recipient_id uuid,
  recipient_phone_masked text,
  template_id uuid REFERENCES public.whatsapp_notification_templates(id) ON DELETE SET NULL,
  provider_message_id text,
  provider_request_id text,
  idempotency_key text UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped', 'expired')),
  provider_status text,
  error_code text,
  request_payload_redacted jsonb NOT NULL DEFAULT '{}'::jsonb,
  provider_response_redacted jsonb,
  sent_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_notification_logs_status_created_idx
  ON public.whatsapp_notification_logs(status, created_at DESC);
CREATE INDEX IF NOT EXISTS whatsapp_notification_logs_provider_message_idx
  ON public.whatsapp_notification_logs(provider_message_id) WHERE provider_message_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.whatsapp_notification_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id uuid REFERENCES public.whatsapp_device_settings(id) ON DELETE SET NULL,
  recipient_id uuid,
  recipient_phone text,
  template_id uuid REFERENCES public.whatsapp_notification_templates(id) ON DELETE SET NULL,
  notification_type text NOT NULL CHECK (notification_type IN ('otp', 'referee_assignment', 'match_schedule', 'match_schedule_update', 'announcement', 'course', 'cpd', 'system')),
  priority integer NOT NULL DEFAULT 50 CHECK (priority BETWEEN 1 AND 100),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'expired', 'cancelled')),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  claimed_at timestamptz,
  claimed_by text,
  expires_at timestamptz,
  completed_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_notification_queue_ready_idx
  ON public.whatsapp_notification_queue(status, priority, next_attempt_at) WHERE status IN ('pending', 'failed');
CREATE INDEX IF NOT EXISTS whatsapp_notification_queue_expiry_idx
  ON public.whatsapp_notification_queue(expires_at) WHERE expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.whatsapp_delivery_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_log_id uuid REFERENCES public.whatsapp_notification_logs(id) ON DELETE CASCADE,
  provider_message_id text,
  event_status text NOT NULL CHECK (event_status IN ('submitted', 'sent', 'delivered', 'read', 'failed', 'unknown')),
  provider_payload_redacted jsonb NOT NULL DEFAULT '{}'::jsonb,
  received_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_delivery_events_log_received_idx
  ON public.whatsapp_delivery_events(notification_log_id, received_at DESC);

CREATE TABLE IF NOT EXISTS public.whatsapp_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_audit_logs_created_idx
  ON public.whatsapp_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS whatsapp_audit_logs_actor_idx
  ON public.whatsapp_audit_logs(actor_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.whatsapp_notification_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_phone text,
  recipient_phone_hash text,
  consent_status text NOT NULL DEFAULT 'unknown'
    CHECK (consent_status IN ('granted', 'revoked', 'unknown')),
  consented_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_notification_recipients_user_phone_idx
  ON public.whatsapp_notification_recipients(recipient_user_id, recipient_phone_hash)
  WHERE recipient_user_id IS NOT NULL AND recipient_phone_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.whatsapp_otp_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  phone text NOT NULL,
  phone_hash text NOT NULL,
  otp_hash text NOT NULL,
  purpose text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'verified', 'expired', 'invalidated', 'locked')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  invalidated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_otp_user_status_expiry_idx
  ON public.whatsapp_otp_challenges(user_id, status, expires_at DESC);
CREATE INDEX IF NOT EXISTS whatsapp_otp_phone_status_expiry_idx
  ON public.whatsapp_otp_challenges(phone_hash, status, expires_at DESC);

INSERT INTO public.whatsapp_notification_templates
  (template_key, name, message_text, required_variables, is_active)
VALUES
  ('OTP_VERIFICATION', 'OTP Verification', 'Kode verifikasi AFP Sulsel Anda adalah {{otp}}. Berlaku 5 menit.', ARRAY['otp'], true),
  ('REFEREE_ASSIGNMENT', 'Referee Assignment', 'Penugasan wasit baru: {{event_name}} pada {{match_date}} di {{venue}}.', ARRAY['event_name','match_date','venue'], true),
  ('MATCH_SCHEDULE', 'Match Schedule', 'Jadwal pertandingan {{event_name}}: {{match_date}} pukul {{match_time}}.', ARRAY['event_name','match_date','match_time'], true),
  ('MATCH_SCHEDULE_UPDATE', 'Match Schedule Update', 'Perubahan jadwal {{event_name}}: {{match_date}} pukul {{match_time}}.', ARRAY['event_name','match_date','match_time'], true),
  ('OFFICIAL_ANNOUNCEMENT', 'Official Announcement', '{{announcement}}', ARRAY['announcement'], true),
  ('CPD_REMINDER', 'CPD Reminder', 'Pengingat CPD: {{course_name}} pada {{due_date}}.', ARRAY['course_name','due_date'], true),
  ('COURSE_REMINDER', 'Course Reminder', 'Pengingat kursus: {{course_name}} pada {{course_date}}.', ARRAY['course_name','course_date'], true)
ON CONFLICT (template_key) DO NOTHING;

DO $$
DECLARE
  table_name text;
  table_names text[] := ARRAY[
    'whatsapp_device_settings','whatsapp_device_health_logs','whatsapp_notification_templates',
    'whatsapp_notification_settings','whatsapp_notification_logs','whatsapp_notification_queue',
    'whatsapp_delivery_events','whatsapp_audit_logs','whatsapp_notification_recipients','whatsapp_otp_challenges'
  ];
BEGIN
  FOREACH table_name IN ARRAY table_names LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon', table_name);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', table_name);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "OWMC admins can manage device settings" ON public.whatsapp_device_settings;
CREATE POLICY "OWMC admins can manage device settings" ON public.whatsapp_device_settings
FOR ALL TO authenticated
USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC admins can read health logs" ON public.whatsapp_device_health_logs;
CREATE POLICY "OWMC admins can read health logs" ON public.whatsapp_device_health_logs
FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC admins can manage templates" ON public.whatsapp_notification_templates;
CREATE POLICY "OWMC admins can manage templates" ON public.whatsapp_notification_templates
FOR ALL TO authenticated
USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC admins can manage notification settings" ON public.whatsapp_notification_settings;
CREATE POLICY "OWMC admins can manage notification settings" ON public.whatsapp_notification_settings
FOR ALL TO authenticated
USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC admins can read notification logs" ON public.whatsapp_notification_logs;
CREATE POLICY "OWMC admins can read notification logs" ON public.whatsapp_notification_logs
FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC admins can read queue" ON public.whatsapp_notification_queue;
CREATE POLICY "OWMC admins can read queue" ON public.whatsapp_notification_queue
FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC admins can read delivery events" ON public.whatsapp_delivery_events;
CREATE POLICY "OWMC admins can read delivery events" ON public.whatsapp_delivery_events
FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC admins can read audit logs" ON public.whatsapp_audit_logs;
CREATE POLICY "OWMC admins can read audit logs" ON public.whatsapp_audit_logs
FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC recipients read own consent" ON public.whatsapp_notification_recipients;
CREATE POLICY "OWMC recipients read own consent" ON public.whatsapp_notification_recipients
FOR SELECT TO authenticated USING (recipient_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "OWMC admins manage recipients" ON public.whatsapp_notification_recipients;
CREATE POLICY "OWMC admins manage recipients" ON public.whatsapp_notification_recipients
FOR ALL TO authenticated
USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC users read own OTP status" ON public.whatsapp_otp_challenges;
CREATE POLICY "OWMC users read own OTP status" ON public.whatsapp_otp_challenges
FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

DROP TRIGGER IF EXISTS whatsapp_device_settings_updated_at ON public.whatsapp_device_settings;
CREATE TRIGGER whatsapp_device_settings_updated_at BEFORE UPDATE ON public.whatsapp_device_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS whatsapp_notification_templates_updated_at ON public.whatsapp_notification_templates;
CREATE TRIGGER whatsapp_notification_templates_updated_at BEFORE UPDATE ON public.whatsapp_notification_templates FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS whatsapp_notification_settings_updated_at ON public.whatsapp_notification_settings;
CREATE TRIGGER whatsapp_notification_settings_updated_at BEFORE UPDATE ON public.whatsapp_notification_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS whatsapp_notification_logs_updated_at ON public.whatsapp_notification_logs;
CREATE TRIGGER whatsapp_notification_logs_updated_at BEFORE UPDATE ON public.whatsapp_notification_logs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS whatsapp_notification_queue_updated_at ON public.whatsapp_notification_queue;
CREATE TRIGGER whatsapp_notification_queue_updated_at BEFORE UPDATE ON public.whatsapp_notification_queue FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS whatsapp_notification_recipients_updated_at ON public.whatsapp_notification_recipients;
CREATE TRIGGER whatsapp_notification_recipients_updated_at BEFORE UPDATE ON public.whatsapp_notification_recipients FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS whatsapp_otp_challenges_updated_at ON public.whatsapp_otp_challenges;
CREATE TRIGGER whatsapp_otp_challenges_updated_at BEFORE UPDATE ON public.whatsapp_otp_challenges FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

COMMIT;
