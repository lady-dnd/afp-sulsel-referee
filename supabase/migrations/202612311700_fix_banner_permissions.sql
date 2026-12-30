BEGIN;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.app_banners TO authenticated;
GRANT SELECT ON TABLE public.app_banners TO anon;

DROP POLICY IF EXISTS "App banner owners and admins manage" ON public.app_banners;
CREATE POLICY "App banner owners and admins manage"
ON public.app_banners FOR ALL TO authenticated
USING (
  owner_id = auth.uid()
  OR public.is_admin_provinsi(auth.uid())
  OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
)
WITH CHECK (
  owner_id = auth.uid()
  OR public.is_admin_provinsi(auth.uid())
  OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
);

DROP POLICY IF EXISTS "App banner admins manage own or scoped rows" ON public.app_banners;

COMMIT;
