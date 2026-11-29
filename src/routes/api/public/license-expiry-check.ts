import { createFileRoute } from "@tanstack/react-router";
import { handler } from "@/server/edge/license-expiry-check";

export const Route = createFileRoute("/api/public/license-expiry-check")({
  server: {
    handlers: {
      POST: async ({ request }) => handler(request),
    },
  },
});
