import { createClient, Deno } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization";

export type OneGateDeviceStatus = "CONNECTED" | "DISCONNECTED" | "CHECKING" | "UNKNOWN" | "AUTH_ERROR";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: corsHeaders });
}

function normalizeProviderStatus(body: unknown, httpStatus: number): { status: OneGateDeviceStatus; connected: boolean } {
  if (httpStatus === 401 || httpStatus === 403) return { status: "AUTH_ERROR", connected: false };
  if (!body || typeof body !== "object") return { status: "UNKNOWN", connected: false };
  const record = body as Record<string, unknown>;
  const data = record.data && typeof record.data === "object" ? record.data as Record<string, unknown> : record;
  const text = [record.status, record.state, record.connection, record.connected, data.status, data.state, data.connection, data.connected]
    .filter((value) => typeof value === "string" || typeof value === "boolean")
    .map((value) => String(value).toLowerCase());

  if (text.some((value) => ["connected", "online", "ready", "active", "true"].includes(value))) {
    return { status: "CONNECTED", connected: true };
  }
  if (text.some((value) => ["disconnected", "offline", "loggedout", "logged_out", "false"].includes(value))) {
    return { status: "DISCONNECTED", connected: false };
  }
  return { status: "UNKNOWN", connected: false };
}

async function probe(url: string, apiKey: string, timeoutMs = 15_000): Promise<{ ok: boolean; timedOut: boolean; httpStatus: number | null; body: unknown }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { "X-API-Key": apiKey, "Content-Type": "application/json" },
      signal: controller.signal,
    });
    return { ok: response.ok, timedOut: false, httpStatus: response.status, body: await response.json().catch(() => null) };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return { ok: false, timedOut: true, httpStatus: null, body: null };
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export { normalizeProviderStatus };

export const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ success: false, error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) return jsonResponse({ success: false, error: "Internal server error" }, 500);

  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const caller = await resolveCaller(req, supabase);
  if (!caller) return jsonResponse({ success: false, error: "Unauthorized" }, 401);
  if (!hasAnyRole(caller, ["super_admin"])) {
    return jsonResponse({ success: false, error: "Forbidden" }, 403);
  }

  const apiKey = Deno.env.get("ONEGATE_API_KEY")?.trim()
    ?? Deno.env.get("ONEGATE_DEVICE_KEY")?.trim()
    ?? "";
  if (!apiKey) return jsonResponse({ success: false, error: "WHATSAPP_NOT_CONFIGURED" }, 422);

  const baseUrl = Deno.env.get("ONEGATE_API_URL")?.trim() || "https://api.onegate.id/onegate/v1";
  let base: URL;
  try {
    base = new URL(baseUrl);
    if (base.protocol !== "https:" || base.hostname !== "api.onegate.id" || base.port || base.username || base.password || base.search || base.hash) {
      throw new Error("invalid host");
    }
  } catch {
    return jsonResponse({ success: false, error: "INVALID_ONEGATE_API_URL" }, 422);
  }

  const { data: device } = await supabase
    .from("whatsapp_device_settings")
    .select("id, connection_status")
    .eq("is_active", true)
    .maybeSingle();

  const previousStatus = (device?.connection_status as OneGateDeviceStatus | undefined) ?? "UNKNOWN";
  await supabase.from("whatsapp_device_settings").update({ connection_status: "CHECKING", last_health_check_at: new Date().toISOString() }).eq("is_active", true);

  const started = Date.now();
  let meProbe;
  let statusProbe;
  try {
    meProbe = await probe(new URL("/onegate/v1/me", base).toString(), apiKey);
    statusProbe = await probe(new URL("/onegate/v1/device/status", base).toString(), apiKey);
  } catch {
    meProbe = { ok: false, timedOut: false, httpStatus: null, body: null };
    statusProbe = { ok: false, timedOut: false, httpStatus: null, body: null };
  }

  let normalized: { status: OneGateDeviceStatus; connected: boolean };
  let errorCode: string | null = null;
  if (meProbe.timedOut || statusProbe.timedOut) {
    normalized = { status: "UNKNOWN", connected: false };
    errorCode = "WHATSAPP_GATEWAY_TIMEOUT";
  } else if (meProbe.httpStatus === 401 || meProbe.httpStatus === 403 || statusProbe.httpStatus === 401 || statusProbe.httpStatus === 403) {
    normalized = { status: "AUTH_ERROR", connected: false };
    errorCode = "WHATSAPP_AUTH_FAILED";
  } else if (meProbe.ok && statusProbe.ok) {
    normalized = normalizeProviderStatus(statusProbe.body, statusProbe.httpStatus ?? 200);
  } else {
    normalized = { status: "DISCONNECTED", connected: false };
    errorCode = statusProbe.httpStatus ? `ONEGATE_HTTP_${statusProbe.httpStatus}` : "WHATSAPP_DEVICE_OFFLINE";
  }

  const latencyMs = Date.now() - started;
  const checkedAt = new Date().toISOString();

  if (device?.id) {
    await supabase.from("whatsapp_device_settings").update({
      connection_status: normalized.status,
      last_health_check_at: checkedAt,
      last_connected_at: normalized.status === "CONNECTED" ? checkedAt : undefined,
      updated_by: caller.user.id,
    }).eq("id", device.id);

    await supabase.from("whatsapp_device_health_logs").insert({
      device_id: device.id,
      previous_status: previousStatus,
      connection_status: normalized.status,
      me_response: meProbe.body,
      status_response: statusProbe.body,
      http_status: statusProbe.httpStatus,
      latency_ms: latencyMs,
      error_code: errorCode,
      checked_at: checkedAt,
    });

    await supabase.from("whatsapp_audit_logs").insert({
      actor_id: caller.user.id,
      action: "WHATSAPP_DEVICE_HEALTH_CHECK",
      entity_type: "whatsapp_device_settings",
      entity_id: device.id,
      metadata: { previous_status: previousStatus, connection_status: normalized.status, error_code: errorCode, latency_ms: latencyMs },
    });
  }

  return jsonResponse({
    success: true,
    status: normalized.status,
    previous_status: previousStatus,
    timeout: meProbe.timedOut || statusProbe.timedOut,
    error_code: errorCode,
    latency_ms: latencyMs,
  });
};
