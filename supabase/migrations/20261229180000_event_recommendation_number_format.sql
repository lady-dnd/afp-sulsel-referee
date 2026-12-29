BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.issued_documents') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: public.issued_documents is missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'issued_documents'
      AND column_name = 'document_number'
  ) OR NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'issued_documents'
      AND column_name = 'document_type'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: issued_documents number/type columns are missing';
  END IF;
  IF to_regprocedure('public.generate_official_document_number(text,integer)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: official document numbering function is missing';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_official_document_number(
  p_document_type text,
  p_year integer DEFAULT EXTRACT(year FROM now())::integer
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prefix text;
  v_sequence bigint;
  v_roman_month text;
BEGIN
  IF lower(btrim(coalesce(p_document_type, ''))) = 'event_recommendation' THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext('public.generate_official_document_number:event_recommendation'),
      p_year
    );

    SELECT coalesce(max(
      (pg_catalog.regexp_match(
        document_number,
        '^20[.]400/([0-9]+)-AFPSulsel/[IVXLCDM]+/[0-9]{4}$'
      ))[1]::bigint
    ), 0) + 1
      INTO v_sequence
      FROM public.issued_documents
      WHERE document_type = 'event_recommendation'
        AND document_number ~ pg_catalog.format(
          '^20[.]400/[0-9]+-AFPSulsel/[IVXLCDM]+/%s$',
          p_year
        );

    v_roman_month := CASE EXTRACT(month FROM pg_catalog.now())::integer
      WHEN 1 THEN 'I'
      WHEN 2 THEN 'II'
      WHEN 3 THEN 'III'
      WHEN 4 THEN 'IV'
      WHEN 5 THEN 'V'
      WHEN 6 THEN 'VI'
      WHEN 7 THEN 'VII'
      WHEN 8 THEN 'VIII'
      WHEN 9 THEN 'IX'
      WHEN 10 THEN 'X'
      WHEN 11 THEN 'XI'
      WHEN 12 THEN 'XII'
    END;

    RETURN pg_catalog.format(
      '20.400/%s-AFPSulsel/%s/%s',
      pg_catalog.lpad(v_sequence::text, 4, '0'),
      v_roman_month,
      p_year
    );
  END IF;

  v_prefix := upper(pg_catalog.regexp_replace(coalesce(p_document_type, 'DOCUMENT'), '[^a-zA-Z0-9]+', '-', 'g'));
  SELECT coalesce(max(split_part(document_number, '-', 3)::bigint), 0) + 1
    INTO v_sequence
    FROM public.issued_documents
    WHERE document_number LIKE v_prefix || '-' || p_year || '-%';

  RETURN pg_catalog.format('%s-%s-%s', v_prefix, p_year, pg_catalog.lpad(v_sequence::text, 6, '0'));
END;
$$;

REVOKE ALL ON FUNCTION public.generate_official_document_number(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_official_document_number(text, integer) TO authenticated;

COMMIT;