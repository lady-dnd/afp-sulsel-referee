import { createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization.ts";
import { isWhatsAppProvider, type WhatsAppProvider } from "@/lib/whatsappProvider.ts";
import { buildAssignmentFallbackText } from "@/lib/notificationOrchestrator.ts";
import {
  sendWhatsAppTemplate,
  type WhatsAppTemplateDeliveryRequest,
} from "./_shared/whatsapp-template-delivery";

export { ONEGATE_ALLOWED_HOST, ONEGATE_API_URL, validateOneGateBaseUrl } from "./_shared/whatsapp-template-delivery";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GENERIC_CONFIGURATION_ERROR = "WhatsApp belum dikonfigurasi";
const META_TEMPLATE_NAME = "afp_sulsel_penugasan_wasit";
const META_TEMPLATE_LANGUAGE = "id";
const ONEGATE_TEST_MESSAGE = "Uji coba koneksi WhatsApp Gateway AFP Sulsel berhasil terhubung.";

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
    ? `62${input.slice(3)}`
    : input.startsWith("08")
      ? `62${input.slice(1)}`
      : input.startsWith("62")
        ? input
        : input;
  return /^62\d{9,13}$/.test(digits) ? digits : null;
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

function buildDeliveryRequest(request: SendWhatsappRequest): WhatsAppTemplateDeliveryRequest {
  const parameters = Array.from({ length: 7 }, (_, index) => request.template.parameters[index] ?? "");
  const isTestMessage = request.template.name === "hello_world" || !parameters.some((value) => value.trim());
  const variables: Record<string, string> = {
    referee_name: parameters[0],
    assignment_role: parameters[1],
    competition_name: parameters[2],
    kickoff_time: parameters[3],
    match_date: parameters[4],
    venue: parameters[5],
    assignment_status: parameters[6],
  };
  return {
    phone: request.to,
    metaTemplateName: META_TEMPLATE_NAME,
    metaTemplateLanguage: META_TEMPLATE_LANGUAGE,
    metaParameters: parameters.map((text) => ({ text })),
    onegateTemplateId: isTestMessage ? undefined : process.env.ONEGATE_EVENT_ASSIGNMENT_TEMPLATE_ID?.trim() || undefined,
    onegateVariables: variables,
    text: isTestMessage
      ? ONEGATE_TEST_MESSAGE
      : buildAssignmentFallbackText(parameters),
  };
}

/** Positive ledger request id: OneGate's logId, or a time-based id when it is missing or zero. */
export function toLedgerRequestId(requestId: string | null, now: () => number = Date.now): number {
  const parsed = requestId && /^\d+$/.test(requestId) ? Number(requestId) : 0;
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : now();
}

export async function sendOneGateMessage(request: SendWhatsappRequest): Promise<Response> {
  const result = await sendWhatsAppTemplate("onegate", buildDeliveryRequest(request));
  if (!result.ok) {
    const status = result.errorCode === "WHATSAPP_NOT_CONFIGURED" ? 422 : 502;
    return jsonResponse({ success: false, error: result.errorCode }, status);
  }

  const logId = toLedgerRequestId(result.requestId);
  return jsonResponse({
    success: true,
    status: "submitted",
    provider: "onegate",
    messageId: result.messageId,
    message_id: result.messageId,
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

  if (activeProvider !== "meta" && activeProvider !== "onegate") {
    return jsonResponse({ success: false, error: "Provider WhatsApp tidak didukung" }, 422);
  }

  const result = await sendWhatsAppTemplate(activeProvider, buildDeliveryRequest(parsed.request));
  if (!result.ok) {
    const status = result.errorCode === "WHATSAPP_NOT_CONFIGURED" ? 422 : 502;
    return jsonResponse({ success: false, error: result.errorCode }, status);
  }

  if (activeProvider === "onegate" && result.messageId) {
    await persistOneGateSuccess(
      supabase,
      caller.user.id,
      parsed.request,
      result.messageId,
      toLedgerRequestId(result.requestId),
    );
  }

  return jsonResponse({
    success: true,
    status: "submitted",
    messageId: result.messageId,
    message_id: result.messageId,
    provider: activeProvider,
  }, 200);
};

export default handler;
