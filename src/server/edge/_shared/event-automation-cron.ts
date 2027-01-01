import { createHash, timingSafeEqual } from "node:crypto";
import { Deno } from "@/server/edge-runtime";

export type EventAutomationAuth = "cron" | "user" | "invalid-cron";

function matchesSecret(provided: string, configured: string): boolean {
  const providedDigest = createHash("sha256").update(provided, "utf8").digest();
  const configuredDigest = createHash("sha256").update(configured, "utf8").digest();
  return timingSafeEqual(providedDigest, configuredDigest);
}

export function classifyEventAutomationRequest(request: Request): EventAutomationAuth {
  const configuredSecret = Deno.env.get("EVENT_AUTOMATION_CRON_SECRET")?.trim();
  const cronHeader = request.headers.get("x-cron-secret");
  if (cronHeader !== null) {
    return configuredSecret && matchesSecret(cronHeader, configuredSecret) ? "cron" : "invalid-cron";
  }

  const bearer = request.headers.get("Authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
  if (bearer && configuredSecret && matchesSecret(bearer, configuredSecret)) return "cron";
  return "user";
}

export function unauthorizedCronResponse(): Response {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}