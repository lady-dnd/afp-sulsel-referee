import { isWhatsAppProvider, type WhatsAppProvider } from "@/lib/whatsappProvider";

export type { WhatsAppProvider } from "@/lib/whatsappProvider";

export const ONEGATE_ALLOWED_HOST = "api.onegate.id";
export const ONEGATE_API_URL = "https://api.onegate.id/onegate/v1/messages/send";

interface ProviderSettingsClient {
  from: (table: "public_application_settings") => {
    select: (columns: "value") => {
      eq: (column: "key", value: "whatsapp_provider") => {
        maybeSingle: () => PromiseLike<{
          data: { value?: unknown } | null;
          error: { message?: string } | null;
        }>;
      };
    };
  };
}

export interface WhatsAppTemplateParameter {
  name?: string;
  text: string;
}

export interface WhatsAppTemplateDeliveryRequest {
  phone: string;
  metaTemplateName: string;
  metaTemplateLanguage: string;
  metaParameters: WhatsAppTemplateParameter[];
  onegateTemplateId?: string;
  onegateVariables?: Record<string, string>;
  text?: string;
}

export type WhatsAppTemplateDeliveryResult =
  | {
      ok: true;
      provider: WhatsAppProvider;
      messageId: string | null;
      requestId: string | null;
    }
  | {
      ok: false;
      provider: WhatsAppProvider;
      errorCode: string;
    };

export async function getActiveWhatsAppProvider(
  supabaseClient: unknown,
): Promise<WhatsAppProvider> {
  const supabase = supabaseClient as ProviderSettingsClient;
  const { data, error } = await supabase
    .from("public_application_settings")
    .select("value")
    .eq("key", "whatsapp_provider")
    .maybeSingle();

  if (error) throw new Error("WhatsApp provider configuration could not be read");
  if (data?.value === undefined || data.value === null || data.value === "") return "meta";
  if (!isWhatsAppProvider(data.value)) throw new Error("WhatsApp provider configuration is invalid");
  return data.value;
}

function readProviderId(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isSafeInteger(value)) return String(value);
  return null;
}

async function sendMetaTemplate(
  request: WhatsAppTemplateDeliveryRequest,
): Promise<WhatsAppTemplateDeliveryResult> {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const apiVersion = process.env.WHATSAPP_API_VERSION?.trim() || "v23.0";
  if (!accessToken || !phoneNumberId || !/^v\d+\.\d+$/.test(apiVersion)) {
    return { ok: false, provider: "meta", errorCode: "WHATSAPP_NOT_CONFIGURED" };
  }

  try {
    const response = await fetch(
      `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: request.phone,
          type: "template",
          template: {
            name: request.metaTemplateName,
            language: { code: request.metaTemplateLanguage },
            components: [{
              type: "body",
              parameters: request.metaParameters.map((parameter) => ({
                type: "text",
                ...(parameter.name ? { parameter_name: parameter.name } : {}),
                text: parameter.text,
              })),
            }],
          },
        }),
      },
    );
    const body: unknown = await response.json().catch(() => null);
    const messages = body && typeof body === "object" && "messages" in body && Array.isArray(body.messages)
      ? body.messages
      : [];
    const message = messages[0];
    const messageId = message && typeof message === "object" && "id" in message && typeof message.id === "string"
      ? message.id.trim()
      : "";
    if (!response.ok || !messageId) {
      return { ok: false, provider: "meta", errorCode: "WHATSAPP_DELIVERY_FAILED" };
    }
    return { ok: true, provider: "meta", messageId, requestId: null };
  } catch {
    return { ok: false, provider: "meta", errorCode: "WHATSAPP_NETWORK_ERROR" };
  }
}

const ONEGATE_SEND_PATH = "/onegate/v1/messages/send";

export function validateOneGateBaseUrl(rawUrl?: string): { ok: true; url: URL } | { ok: false } {
  // Empty or whitespace-only values fall back to the official endpoint.
  const candidate = rawUrl?.trim().replace(/^["']|["']$/g, "").trim() || ONEGATE_API_URL;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" || url.hostname !== ONEGATE_ALLOWED_HOST) return { ok: false };
    if (url.port || url.username || url.password || url.search || url.hash) return { ok: false };
    // Accept the API base ("/onegate" or "/onegate/v1") and complete it to the send endpoint.
    const path = url.pathname.replace(/\/+$/, "");
    if (path === "" || path === "/onegate" || path === "/onegate/v1") {
      url.pathname = ONEGATE_SEND_PATH;
    } else if (path !== ONEGATE_SEND_PATH) {
      return { ok: false };
    }
    return { ok: true, url };
  } catch {
    return { ok: false };
  }
}

function readField(source: unknown, keys: string[]): string | null {
  if (!source || typeof source !== "object") return null;
  const record = source as Record<string, unknown>;
  for (const key of keys) {
    const value = readProviderId(record[key]);
    if (value) return value;
  }
  return null;
}

interface OneGateAttempt {
  sent: boolean;
  /** True when OneGate answered with a client error, so nothing was delivered. */
  rejected: boolean;
  messageId: string | null;
  logId: string | null;
}

async function postOneGate(url: URL, apiKey: string, payload: Record<string, unknown>): Promise<OneGateAttempt> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "X-API-Key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const body: unknown = await response.json().catch(() => null);
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  const data = record?.data;
  const messageId = readField(data, ["messageId", "message_id", "id"]) ?? readField(record, ["messageId", "message_id"]);
  const logId = readField(data, ["logId", "log_id"]) ?? readField(record, ["logId", "log_id"]);
  const sent = response.ok && record?.success === true && Boolean(messageId);
  const rejected = !sent && response.status >= 400 && response.status < 500 && response.status !== 401 && response.status !== 403;
  return { sent, rejected, messageId, logId };
}

async function sendOneGateTemplate(
  request: WhatsAppTemplateDeliveryRequest,
): Promise<WhatsAppTemplateDeliveryResult> {
  const rawBaseUrl = process.env.ONEGATE_API_BASE_URL?.trim();
  const validatedUrl = validateOneGateBaseUrl(rawBaseUrl);
  const apiKey = (process.env.ONEGATE_API_KEY?.trim() || process.env.ONEGATE_DEVICE_KEY?.trim());
  if (!validatedUrl.ok || !apiKey) {
    return { ok: false, provider: "onegate", errorCode: "WHATSAPP_NOT_CONFIGURED" };
  }

  const templateId = request.onegateTemplateId?.trim();
  const fallbackText = request.text?.trim() || "Pesan notifikasi dari AFP Sulsel OS";

  try {
    let attempt: OneGateAttempt;
    if (templateId) {
      attempt = await postOneGate(validatedUrl.url, apiKey, {
        to: request.phone,
        templateId,
        variables: request.onegateVariables ?? {},
      });
      // A rejected template (unknown ID, missing variables) delivered nothing, so send the text version once.
      if (!attempt.sent && attempt.rejected && request.text?.trim()) {
        attempt = await postOneGate(validatedUrl.url, apiKey, { to: request.phone, text: fallbackText });
      }
    } else {
      attempt = await postOneGate(validatedUrl.url, apiKey, { to: request.phone, text: fallbackText });
    }

    if (!attempt.sent || !attempt.messageId) {
      return { ok: false, provider: "onegate", errorCode: "WHATSAPP_DELIVERY_FAILED" };
    }
    return { ok: true, provider: "onegate", messageId: attempt.messageId, requestId: attempt.logId };
  } catch {
    return { ok: false, provider: "onegate", errorCode: "WHATSAPP_NETWORK_ERROR" };
  }
}

export function sendWhatsAppTemplate(
  provider: WhatsAppProvider,
  request: WhatsAppTemplateDeliveryRequest,
): Promise<WhatsAppTemplateDeliveryResult> {
  if (provider === "meta") return sendMetaTemplate(request);
  if (provider === "onegate") return sendOneGateTemplate(request);
  return Promise.resolve({ ok: false, provider: "meta", errorCode: "WHATSAPP_PROVIDER_UNSUPPORTED" });
}