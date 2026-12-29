BEGIN;

INSERT INTO public.public_application_settings (key, value)
VALUES ('whatsapp_provider', 'onegate')
ON CONFLICT (key) DO NOTHING;

COMMIT;
