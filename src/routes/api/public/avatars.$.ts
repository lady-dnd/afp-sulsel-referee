import { createFileRoute } from "@tanstack/react-router";

// Profile photos were public in the original app. The avatars bucket stays private, and this
// route serves only image files inside a user's folder so photos keep working on public pages.
const SAFE_PATH = /^[0-9a-f-]{36}\/[A-Za-z0-9._-]+\.(png|jpe?g|webp|gif)$/i;

export const Route = createFileRoute("/api/public/avatars/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const path = params._splat ?? "";
        if (!SAFE_PATH.test(path)) return new Response("Not found", { status: 404 });
        const ownerId = path.split("/")[0];
        if (!ownerId) return new Response("Not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const expectedUrl = `/api/public/avatars/${path}`;
        const { data: profile, error: profileError } = await supabaseAdmin
          .from("profiles")
          .select("id")
          .eq("id", ownerId)
          .eq("profile_photo_url", expectedUrl)
          .is("deleted_at", null)
          .maybeSingle();
        if (profileError || !profile) {
          console.warn("[avatar] profile reference unavailable", {
            queryFailed: Boolean(profileError),
            code: profileError?.code,
          });
          return new Response("Not found", { status: 404 });
        }
        const { data, error } = await supabaseAdmin.storage.from("avatars").download(path);
        if (error || !data) {
          console.warn("[avatar] storage object unavailable", {
            downloadFailed: Boolean(error),
          });
          return new Response("Not found", { status: 404 });
        }
        return new Response(data, {
          headers: {
            "Content-Type": data.type || "image/jpeg",
            "Cache-Control": "public, max-age=3600",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
