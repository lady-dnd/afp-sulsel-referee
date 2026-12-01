-- Buat user auth (atau gunakan menu Authentication > Users > Add user di dashboard)
-- Setelah user terdaftar, beri hak role admin_provinsi di tabel public:
INSERT INTO public.user_roles (user_id, role)
VALUES ('<UUID_USER_DARI_AUTH_USERS>', 'admin_provinsi')
ON CONFLICT (user_id, role) DO NOTHING;

-- Pastikan profilnya juga diisi nama lengkap:
UPDATE public.profiles
SET full_name = 'Admin Provinsi AFP Sulsel'
WHERE id = '<UUID_USER_DARI_AUTH_USERS>';
