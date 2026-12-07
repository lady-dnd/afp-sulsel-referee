BEGIN;

DO $$
DECLARE
  table_row record;
BEGIN
  FOR table_row IN
    SELECT table_schema, table_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_name = 'whatsapp_provider'
  LOOP
    EXECUTE format(
      'UPDATE %I.%I SET whatsapp_provider = ''onegate'' WHERE whatsapp_provider IS NOT NULL AND whatsapp_provider NOT IN (''meta'', ''onegate'')',
      table_row.table_schema,
      table_row.table_name);
  END LOOP;
END $$;

UPDATE public.message_delivery_ledger
SET provider = 'onegate'
WHERE provider NOT IN ('meta', 'onegate');

DO $$
DECLARE
  constraint_row record;
  table_row record;
BEGIN
  FOR constraint_row IN
    SELECT n.nspname AS schema_name, t.relname AS table_name, c.conname AS constraint_name
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY (c.conkey)
    WHERE n.nspname = 'public'
      AND c.contype = 'c'
      AND a.attname = 'whatsapp_provider'
  LOOP
    EXECUTE format('ALTER TABLE %I.%I DROP CONSTRAINT IF EXISTS %I',
      constraint_row.schema_name,
      constraint_row.table_name,
      constraint_row.constraint_name);
  END LOOP;

  FOR table_row IN
    SELECT table_schema, table_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_name = 'whatsapp_provider'
  LOOP
    EXECUTE format(
      'ALTER TABLE %I.%I DROP CONSTRAINT IF EXISTS %I',
      table_row.table_schema,
      table_row.table_name,
      table_row.table_name || '_whatsapp_provider_check');
    EXECUTE format(
      'ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (whatsapp_provider IS NULL OR whatsapp_provider IN (''meta'', ''onegate''))',
      table_row.table_schema,
      table_row.table_name,
      table_row.table_name || '_whatsapp_provider_check');
  END LOOP;
END $$;

ALTER TABLE public.message_delivery_ledger
  DROP CONSTRAINT IF EXISTS message_delivery_ledger_provider_check;

ALTER TABLE public.message_delivery_ledger
  ADD CONSTRAINT message_delivery_ledger_provider_check
  CHECK (provider IN ('meta', 'onegate'));

COMMIT;
