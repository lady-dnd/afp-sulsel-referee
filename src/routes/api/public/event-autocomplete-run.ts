import { createFileRoute } from "@tanstack/react-router";
import { classifyEventAutomationRequest, unauthorizedCronResponse } from "@/server/edge/_shared/event-automation-cron";
import { handler } from "@/server/edge/auto-complete-events";

export const Route = createFileRoute("/api/public/event-autocomplete-run")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (classifyEventAutomationRequest(request) === "invalid-cron") return unauthorizedCronResponse();
        return handler(request);
      },
    },
  },
});