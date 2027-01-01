import { createFileRoute } from "@tanstack/react-router";
import { isValidBrowserUuid } from "@/lib/uuid";

export const Route = createFileRoute("/api/public/event-flyer/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const eventId = params._splat;
        if (!isValidBrowserUuid(eventId)) return new Response("Not found", { status: 404 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        type EventMedia = {
          flyer_path: string | null;
          deleted_at: string | null;
          status: string;
        };
        const { data: event, error } = await (supabaseAdmin as unknown as {
          from: (table: string) => {
            select: (columns: string) => {
              eq: (column: string, value: string) => {
                is: (column: string, value: null) => {
                  in: (column: string, values: string[]) => {
                    maybeSingle: () => PromiseLike<{ data: EventMedia | null; error: unknown }>;
                  };
                };
              };
            };
          };
        }).from("events")
          .select("flyer_path,deleted_at,status")
          .eq("id", eventId)
          .is("deleted_at", null)
          .in("status", ["DISETUJUI", "SELESAI"])
          .maybeSingle();

        if (error || !event?.flyer_path) return new Response("Not found", { status: 404 });

        const { data, error: downloadError } = await supabaseAdmin.storage
          .from("event-flyers")
          .download(event.flyer_path);
        if (downloadError || !data) return new Response("Not found", { status: 404 });

        return new Response(data, {
          headers: {
            "Content-Type": data.type || "image/jpeg",
            "Cache-Control": "public, max-age=300",
            "X-Content-Type-Options": "nosniff",
            "Vary": "Accept",
          },
        });
      },
    },
  },
});
