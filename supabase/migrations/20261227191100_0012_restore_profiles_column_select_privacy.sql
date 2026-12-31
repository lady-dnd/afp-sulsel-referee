REVOKE SELECT ON TABLE public.profiles FROM anon, authenticated;
GRANT SELECT (
  id, full_name, birth_date, occupation, kabupaten_kota_id, afk_origin,
  license_level, license_expiry, profile_photo_url, license_photo_url,
  ktp_photo_url, is_active, is_profile_complete, registration_status,
  requested_role, rejected_reason, approved_at, approved_by, deleted_at,
  created_at, updated_at, email
) ON TABLE public.profiles TO anon, authenticated;
GRANT UPDATE (bank_name, bank_account_number, bank_account_holder)
  ON TABLE public.profiles TO authenticated;
