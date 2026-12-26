-- 0064: penempatan perangkat pertandingan oleh admin AFP/AFK.
-- Pengguna masuk tidak memiliki izin UPDATE pada kolom wasit, sehingga jadwal tanpa wasit tidak dapat dilengkapi.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.assign_match_officials_rpc(
  p_match_id uuid,
  p_referee_1_id uuid DEFAULT NULL,
  p_referee_2_id uuid DEFAULT NULL,
  p_referee_3_id uuid DEFAULT NULL,
  p_timekeeper_id uuid DEFAULT NULL,
  p_match_commissioner_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_event_id uuid;
  v_region uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT match_row.event_id, event_row.kabupaten_kota_id INTO v_event_id, v_region
  FROM public.event_matches AS match_row
  JOIN public.events AS event_row ON event_row.id = match_row.event_id
  WHERE match_row.id = p_match_id
  FOR UPDATE OF match_row;
  IF NOT FOUND THEN RAISE EXCEPTION 'MATCH_NOT_FOUND'; END IF;

  IF (
    public.is_admin_provinsi(v_actor)
    OR (
      v_region IS NOT NULL
      AND public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_region, v_actor)
    )
  ) IS NOT TRUE THEN
    RAISE EXCEPTION 'MATCH_OFFICIAL_ASSIGNMENT_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(ARRAY[p_referee_1_id, p_referee_2_id, p_referee_3_id, p_timekeeper_id, p_match_commissioner_id]) AS official(id)
    WHERE official.id IS NOT NULL
    GROUP BY official.id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'MATCH_OFFICIAL_DUPLICATED';
  END IF;

  -- Trigger validate_match_official_assignments memastikan petugas terkonfirmasi dan wasit 1-2 lengkap.
  UPDATE public.event_matches
  SET referee_1_id = p_referee_1_id,
      referee_2_id = p_referee_2_id,
      referee_3_id = p_referee_3_id,
      timekeeper_id = p_timekeeper_id,
      match_commissioner_id = p_match_commissioner_id
  WHERE id = p_match_id;

  RETURN jsonb_build_object('success', true, 'match_id', p_match_id, 'event_id', v_event_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.assign_match_officials_rpc(uuid, uuid, uuid, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_match_officials_rpc(uuid, uuid, uuid, uuid, uuid, uuid) TO authenticated, service_role;

COMMIT;