import { createFileRoute } from "@tanstack/react-router";
import { withPlayerTypes } from "@/integrations/supabase/playerTypes";

const BARCODE_PATTERN = /^AFP-PL-[0-9]{4}-[0-9]{5}$/;
const PRIVATE_PHOTO_PATH = /^[0-9a-f-]{36}\/photo\/[A-Za-z0-9._-]+$/i;

export const Route = createFileRoute("/api/public/players/$barcode/photo")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const barcode = params.barcode;
        if (!BARCODE_PATTERN.test(barcode)) return new Response("Not found", { status: 404 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const playerClient = withPlayerTypes(supabaseAdmin);
        const { data: player, error: playerError } = await playerClient
          .from("players")
          .select("id, photo_url, is_verified, verification_status")
          .eq("barcode_value", barcode)
          .maybeSingle();
        if (
          playerError ||
          !player ||
          !player.is_verified ||
          player.verification_status !== "verified"
        ) {
          return new Response("Not found", { status: 404 });
        }

        const objectPath = player.photo_url;
        if (
          !objectPath ||
          !PRIVATE_PHOTO_PATH.test(objectPath) ||
          !objectPath.startsWith(`${player.id}/photo/`)
        ) {
          return new Response("Not found", { status: 404 });
        }

        const { data: image, error: imageError } = await supabaseAdmin.storage
          .from("player-verification")
          .download(objectPath);
        if (imageError || !image || !image.type.startsWith("image/")) {
          return new Response("Not found", { status: 404 });
        }

        return new Response(image, {
          headers: {
            "Content-Type": image.type,
            "Cache-Control": "private, max-age=60",
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": "inline",
          },
        });
      },
    },
  },
});
