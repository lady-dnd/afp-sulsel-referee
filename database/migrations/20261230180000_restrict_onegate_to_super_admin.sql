BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.is_super_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = 'super_admin'::public.app_role
  )
$$;
REVOKE EXECUTE ON FUNCTION public.is_super_admin(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin(uuid) TO authenticated, service_role;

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
    EXECUTE format('DROP POLICY IF EXISTS "OWMC admins can manage device settings" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "OWMC admins can read health logs" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "OWMC admins can manage templates" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "OWMC admins can manage notification settings" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "OWMC admins can read notification logs" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "OWMC admins can read queue" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "OWMC admins can read delivery events" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "OWMC admins can read audit logs" ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS "OWMC admins manage recipients" ON public.%I', table_name);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "OWMC super admins can manage device settings" ON public.whatsapp_device_settings;
CREATE POLICY "OWMC super admins can manage device settings" ON public.whatsapp_device_settings
FOR ALL TO authenticated USING (public.is_super_admin(auth.uid())) WITH CHECK (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC super admins can read health logs" ON public.whatsapp_device_health_logs;
CREATE POLICY "OWMC super admins can read health logs" ON public.whatsapp_device_health_logs
FOR SELECT TO authenticated USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC super admins can manage templates" ON public.whatsapp_notification_templates;
CREATE POLICY "OWMC super admins can manage templates" ON public.whatsapp_notification_templates
FOR ALL TO authenticated USING (public.is_super_admin(auth.uid())) WITH CHECK (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC super admins can manage notification settings" ON public.whatsapp_notification_settings;
CREATE POLICY "OWMC super admins can manage notification settings" ON public.whatsapp_notification_settings
FOR ALL TO authenticated USING (public.is_super_admin(auth.uid())) WITH CHECK (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC super admins can read notification logs" ON public.whatsapp_notification_logs;
CREATE POLICY "OWMC super admins can read notification logs" ON public.whatsapp_notification_logs
FOR SELECT TO authenticated USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC super admins can read queue" ON public.whatsapp_notification_queue;
CREATE POLICY "OWMC super admins can read queue" ON public.whatsapp_notification_queue
FOR SELECT TO authenticated USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC super admins can read delivery events" ON public.whatsapp_delivery_events;
CREATE POLICY "OWMC super admins can read delivery events" ON public.whatsapp_delivery_events
FOR SELECT TO authenticated USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC super admins can read audit logs" ON public.whatsapp_audit_logs;
CREATE POLICY "OWMC super admins can read audit logs" ON public.whatsapp_audit_logs
FOR SELECT TO authenticated USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC super admins manage recipients" ON public.whatsapp_notification_recipients;
CREATE POLICY "OWMC super admins manage recipients" ON public.whatsapp_notification_recipients
FOR ALL TO authenticated USING (public.is_super_admin(auth.uid())) WITH CHECK (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "OWMC super admins read OTP status" ON public.whatsapp_otp_challenges;
CREATE POLICY "OWMC super admins read OTP status" ON public.whatsapp_otp_challenges
FOR SELECT TO authenticated USING (public.is_super_admin(auth.uid()));

COMMIT;
