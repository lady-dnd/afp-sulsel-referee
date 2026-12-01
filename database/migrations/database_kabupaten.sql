-- 1. Insert Provinsi Sulawesi Selatan
INSERT INTO public.provinsi (id, name)
VALUES ('73000000-0000-0000-0000-000000000000', 'Sulawesi Selatan')
ON CONFLICT (id) DO NOTHING;

-- 2. Insert 24 Kabupaten / Kota di Sulawesi Selatan
INSERT INTO public.kabupaten_kota (id, provinsi_id, name) VALUES
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kota Makassar'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Gowa'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Maros'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Pangkajene dan Kepulauan'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Barru'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kota Parepare'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Pinrang'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Sidenreng Rappang'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Soppeng'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Wajo'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Bone'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Sinjai'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Bulukumba'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Bantaeng'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Jeneponto'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Takalar'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Kepulauan Selayar'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Enrekang'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Tana Toraja'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Toraja Utara'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Luwu'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kota Palopo'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Luwu Utara'),
  (gen_random_uuid(), '73000000-0000-0000-0000-000000000000', 'Kabupaten Luwu Timur')
ON CONFLICT DO NOTHING;
