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
        type BannerMedia = {
          desktop_image_path: string | null;
          mobile_image_path: string | null;
          status: string;
          approval_status: string;
          start_at: string | null;
          end_at: string | null;
          target_all: boolean;
        };
        type BannerQuery = {
          select: (columns: string) => BannerQuery;
          eq: (column: string, value: string | boolean) => BannerQuery;
          in: (column: string, values: string[]) => BannerQuery;
          maybeSingle: () => PromiseLike<{ data: BannerMedia | null; error: unknown }>;
        };
        const bannerClient = supabaseAdmin as unknown as { from: (table: string) => BannerQuery };
        const { data: banner, error } = await bannerClient
          .from("app_banners")
          .select("desktop_image_path,mobile_image_path,status,approval_status,start_at,end_at,target_all")
          .eq("id", bannerId)
          .in("status", ["active", "scheduled"])
          .eq("approval_status", "approved")
          .eq("target_all", true)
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
