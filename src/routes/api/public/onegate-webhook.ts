import { createFileRoute } from "@tanstack/react-router";
import { webhookTasks } from "@/server/edge/registry";

export const Route = createFileRoute("/api/public/onegate-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const mod = await webhookTasks["onegate-webhook"]!();
        return mod.handler(request);
      },
    },
  },
});
