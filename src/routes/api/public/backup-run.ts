import { createFileRoute } from "@tanstack/react-router";
import { handler } from "@/server/edge/backup-run";

export const Route = createFileRoute("/api/public/backup-run")({
  server: {
    handlers: {
      POST: async ({ request }) => handler(request),
    },
  },
});
