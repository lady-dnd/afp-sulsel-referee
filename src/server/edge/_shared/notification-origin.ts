import { Deno } from "@/server/edge-runtime";

function parseAllowedOrigin(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    if ((url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "localhost")) && url.hostname !== "internal.task") {
      return url.origin;
    }
  } catch {
    return null;
  }
  return null;
}

export function resolveNotificationAppOrigin(req: Request): string {
  return parseAllowedOrigin(req.headers.get("x-app-origin"))
    ?? parseAllowedOrigin(req.url)
    ?? parseAllowedOrigin(Deno.env.get("APP_BASE_URL"))
    ?? parseAllowedOrigin(Deno.env.get("PUBLIC_APP_URL"))
    ?? "https://afpsulsel.com";
}