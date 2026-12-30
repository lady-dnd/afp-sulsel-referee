import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/banner-media/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const split = (params._splat ?? "").split("/");
        if (split.length !== 2) return new Response("Not found", { status: 404 });
        const [bannerId, variant] = split;
        if (!/^[0-9a-f-]{36}$/i.test(bannerId) || !["desktop", "mobile"].includes(variant)) {
          return new Response("Not found", { status: 404 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const bannerClient = supabaseAdmin as unknown as { from: (table: string) => any };
        const { data: banner, error } = await bannerClient
          .from("app_banners")
          .select("desktop_image_path,mobile_image_path,status,approval_status,start_at,end_at")
          .eq("id", bannerId)
          .in("status", ["active", "scheduled"])
          .eq("approval_status", "approved")
          .maybeSingle();
        if (error || !banner) return new Response("Not found", { status: 404 });

        const now = Date.now();
        if ((banner.start_at && new Date(banner.start_at).getTime() > now)
          || (banner.end_at && new Date(banner.end_at).getTime() < now)) {
          return new Response("Not found", { status: 404 });
        }

        const path = variant === "mobile" ? banner.mobile_image_path : banner.desktop_image_path;
        if (!path) return new Response("Not found", { status: 404 });

        const { data, error: downloadError } = await supabaseAdmin.storage.from("app-banners").download(path);
        if (downloadError || !data) return new Response("Not found", { status: 404 });

        return new Response(data, {
          headers: {
            "Content-Type": data.type || "image/jpeg",
            "Cache-Control": "public, max-age=300",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
