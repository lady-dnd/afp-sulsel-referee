import { createFileRoute } from "@tanstack/react-router";
import { handler } from "@/server/edge/incomplete-accounts-cleanup";

export const Route = createFileRoute("/api/public/incomplete-accounts-cleanup")({
  server: {
    handlers: {
      POST: async ({ request }) => handler(request),
    },
  },
});