import { createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization.ts";
import { isWhatsAppProvider, type WhatsAppProvider } from "@/lib/whatsappProvider.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const ONEGATE_ALLOWED_HOST = "api.onegate.id";
export const ONEGATE_API_URL = "https://api.onegate.id/onegate/v1/messages/send";
const GENERIC_CONFIGURATION_ERROR = "WhatsApp belum dikonfigurasi";
const GENERIC_SEND_ERROR = "Pesan WhatsApp gagal dikirim";
const META_TEMPLATE_NAME = "afp_sulsel_penugasan_wasit";
const META_TEMPLATE_LANGUAGE = "id";

interface TemplateRequest {
  name: string;
  language: string;
  parameters: string[];
}

export interface SendWhatsappRequest {
  to: string;
  type: "template";
  template: TemplateRequest;
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function normalizeIndonesianPhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const input = value.trim();
  let digits = input.startsWith("+62")
    ? input.slice(1)
    : input.startsWith("08")
      ? `628${input.slice(2)}`
      : input;
  return /^628\d{7,12}$/.test(digits) ? digits : null;
}

export function parseRequest(body: unknown): { ok: true; request: SendWhatsappRequest } | { ok: false } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false };
  const candidate = body as Record<string, unknown>;
  if (candidate.type !== "template") return { ok: false };
  const to = normalizeIndonesianPhone(candidate.to);
  if (!to || !candidate.template || typeof candidate.template !== "object") return { ok: false };
  const template = candidate.template as Record<string, unknown>;
  if (typeof template.name !== "string" || typeof template.language !== "string" || !Array.isArray(template.parameters)) return { ok: false };
  if (!template.parameters.every((item) => typeof item === "string" && item.length <= 1024)) return { ok: false };
  return {
    ok: true,
    request: {
      to,
      type: "template",
      template: {
        name: template.name.trim(),
        language: template.language.trim(),
        parameters: template.parameters as string[],
      },
    },
  };
}

export function validateMetaApiVersion(value: unknown): boolean {
  return typeof value === "string" && /^v\d+\.\d+$/.test(value.trim());
}

export function buildGraphPayload(request: SendWhatsappRequest): Record<string, unknown> {
  const parameters = Array.from({ length: 7 }, (_, index) => ({
    type: "text",
    text: request.template.parameters[index] ?? "",
  }));
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: request.to,
    type: "template",
    template: {
      name: META_TEMPLATE_NAME,
      language: { code: META_TEMPLATE_LANGUAGE },
      ...(parameters.length ? { components: [{ type: "body", parameters }] } : {}),
    },
  };
}

export function validateOneGateBaseUrl(rawUrl?: string): { ok: true; url: URL } | { ok: false } {
  const candidate = (rawUrl ?? ONEGATE_API_URL).trim();
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" || url.hostname !== ONEGATE_ALLOWED_HOST) return { ok: false };
    if (url.pathname !== "/onegate/v1/messages/send") return { ok: false };
    return { ok: true, url };
  } catch {
    return { ok: false };
  }
}

type ProviderSettingsClient = {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        maybeSingle: () => PromiseLike<{ data: { value?: unknown } | null; error: { message?: string } | null }>;
      };
    };
  };
};

async function resolveActiveProvider(supabase: unknown): Promise<WhatsAppProvider> {
  const client = supabase as ProviderSettingsClient;
  const { data, error } = await client
    .from("public_application_settings")
    .select("value")
    .eq("key", "whatsapp_provider")
    .maybeSingle();
  if (error) throw new Error("WhatsApp provider configuration could not be read");
  if (!data?.value) return "meta";
  if (!isWhatsAppProvider(data.value)) throw new Error("Provider WhatsApp tidak didukung");
  return data.value;
}

export async function sendOneGateMessage(
  request: SendWhatsappRequest,
  callerUserId: string,
  onegateApiKey: string,
  baseUrl?: string,
): Promise<Response> {
  const validated = validateOneGateBaseUrl(baseUrl);
  if (!validated.ok || !onegateApiKey.trim()) {
    return jsonResponse({ success: false, error: GENERIC_CONFIGURATION_ERROR }, 422);
  }

  const templateId = process.env.ONEGATE_EVENT_ASSIGNMENT_TEMPLATE_ID?.trim();
  const variables: Record<string, string> = {
    nama: request.template.parameters[0] ?? "",
    event: request.template.parameters[2] ?? "",
  };
  const fallbackText = [
    request.template.parameters[0] ?? "",
    request.template.parameters[1] ?? "",
    request.template.parameters[2] ?? "",
    request.template.parameters[3] ?? "",
    request.template.parameters[4] ?? "",
    request.template.parameters[5] ?? "",
    request.template.parameters[6] ?? "",
  ].filter(Boolean).join(" - ") || "Pesan uji coba WhatsApp AFP Sulsel";
  const payload: Record<string, unknown> = templateId
    ? { to: request.to, templateId, variables }
    : { to: request.to, text: fallbackText };

  let response: Response;
  try {
    response = await fetch(validated.url, {
      method: "POST",
      headers: {
        "X-API-Key": onegateApiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
  } catch {
    return jsonResponse({ success: false, error: GENERIC_SEND_ERROR }, 502);
  }

  const body = await response.json().catch(() => null) as Record<string, unknown> | null;
  const data = body?.data && typeof body.data === "object" ? body.data as Record<string, unknown> : null;
  const messageId = typeof data?.messageId === "string" ? data.messageId.trim() : "";
  const logIdValue = data?.logId;
  const logId = typeof logIdValue === "number" && Number.isSafeInteger(logIdValue)
    ? logIdValue
    : typeof logIdValue === "string" && /^\d+$/.test(logIdValue.trim())
      ? Number(logIdValue)
      : 0;

  if (!response.ok || body?.success !== true || !messageId) {
    return jsonResponse({ success: false, error: GENERIC_SEND_ERROR }, 502);
  }

  return jsonResponse({
    success: true,
    status: "submitted",
    provider: "onegate",
    messageId,
    message_id: messageId,
    logId,
  }, 200);
}

async function persistOneGateSuccess(supabase: any, callerUserId: string, request: SendWhatsappRequest, messageId: string, logId: number): Promise<void> {
  const payloadHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(request)))
    .then((value) => Array.from(new Uint8Array(value)).map((byte) => byte.toString(16).padStart(2, "0")).join(""));
  await supabase.from("message_delivery_ledger").upsert({
    provider: "onegate",
    environment: "production",
    event_type: "send_status",
    provider_request_id: logId,
    provider_send_id: logId,
    provider_message_id: messageId,
    provider_status: "sent",
    normalized_status: "sent",
    payload_hash: payloadHash,
    idempotency_key: `onegate:${callerUserId}:${messageId}`,
    production: true,
    metadata: { caller_user_id: callerUserId, template: request.template.name },
  }, { onConflict: "idempotency_key", ignoreDuplicates: true });
}

export const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ success: false, error: "Method not allowed" }, 405);

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return jsonResponse({ success: false, error: "Internal server error" }, 500);
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const caller = await resolveCaller(req, supabase);
  if (!caller) return jsonResponse({ success: false, error: "Unauthorized" }, 401);
  if (!hasAnyRole(caller, ["admin_provinsi"])) return jsonResponse({ success: false, error: "Forbidden" }, 403);

  let activeProvider: WhatsAppProvider;
  try {
    activeProvider = await resolveActiveProvider(supabase);
  } catch (error) {
    return jsonResponse({ success: false, error: error instanceof Error ? error.message : GENERIC_CONFIGURATION_ERROR }, 422);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ success: false, error: "Invalid request" }, 400);
  }
  const parsed = parseRequest(body);
  if (!parsed.ok) return jsonResponse({ success: false, error: "Invalid WhatsApp template request" }, 400);

  if (activeProvider === "onegate") {
    const apiKey = (process.env.ONEGATE_API_KEY?.trim() || process.env.ONEGATE_DEVICE_KEY?.trim());
    if (!apiKey) return jsonResponse({ success: false, error: GENERIC_CONFIGURATION_ERROR }, 422);
    const result = await sendOneGateMessage(parsed.request, caller.user.id, apiKey, process.env.ONEGATE_API_BASE_URL);
    if (result.status === 200) {
      const payload = await result.clone().json() as Record<string, unknown>;
      await persistOneGateSuccess(supabase, caller.user.id, parsed.request, String(payload.messageId), Number(payload.logId ?? 0));
    }
    return result;
  }

  if (activeProvider !== "meta") {
    return jsonResponse({ success: false, error: "Provider WhatsApp tidak didukung" }, 422);
  }

  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const apiVersion = process.env.WHATSAPP_API_VERSION?.trim() || "v23.0";
  if (!accessToken || !phoneNumberId || !validateMetaApiVersion(apiVersion)) {
    return jsonResponse({ success: false, error: GENERIC_CONFIGURATION_ERROR }, 422);
  }

  try {
    const graphResponse = await fetch(`https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(buildGraphPayload(parsed.request)),
    });
    const providerBody = await graphResponse.json().catch(() => null) as { messages?: Array<{ id?: string }> } | null;
    const messageId = providerBody?.messages?.[0]?.id;
    if (!graphResponse.ok || !messageId) return jsonResponse({ success: false, error: GENERIC_SEND_ERROR }, 502);
    return jsonResponse({ success: true, messageId, message_id: messageId, provider: "meta", status: "submitted" }, 200);
  } catch {
    return jsonResponse({ success: false, error: GENERIC_SEND_ERROR }, 502);
  }
};

export default handler;
