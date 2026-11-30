import { isWhatsAppProvider, type WhatsAppProvider } from "@/lib/whatsappProvider";

export type { WhatsAppProvider } from "@/lib/whatsappProvider";

const KIRISAN_API_URL = "https://api.kirisan.com/v1/send";
const KIRISAN_API_HOST = "api.kirisan.com";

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
  kirisanTemplateId: string;
  kirisanVariables: Record<string, string>;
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

async function sendKirisanTemplate(
  request: WhatsAppTemplateDeliveryRequest,
): Promise<WhatsAppTemplateDeliveryResult> {
  const rawBaseUrl = process.env.KIRISAN_API_BASE_URL?.trim() || KIRISAN_API_URL;
  const apiToken = process.env.KIRISAN_API_TOKEN?.trim();
  const deviceToken = process.env.KIRISAN_WHATSAPP_DEVICE_TOKEN?.trim();
  if (!apiToken || !deviceToken || !/^\d+$/.test(request.kirisanTemplateId)) {
    return { ok: false, provider: "kirisan", errorCode: "WHATSAPP_NOT_CONFIGURED" };
  }

  let url: URL;
  try {
    url = new URL(rawBaseUrl);
  } catch {
    return { ok: false, provider: "kirisan", errorCode: "WHATSAPP_NOT_CONFIGURED" };
  }
  if (url.protocol !== "https:" || url.hostname !== KIRISAN_API_HOST || url.pathname !== "/v1/send") {
    return { ok: false, provider: "kirisan", errorCode: "WHATSAPP_NOT_CONFIGURED" };
  }

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        keys: { waba: { token: deviceToken } },
        content: { waba: { template: Number(request.kirisanTemplateId) } },
        target: {
          waba: request.phone,
          variables: request.kirisanVariables,
        },
      }),
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok || !body || typeof body !== "object") {
      return { ok: false, provider: "kirisan", errorCode: "WHATSAPP_DELIVERY_FAILED" };
    }

    const responseBody = body as Record<string, unknown>;
    const channels = responseBody.channels;
    const waba = channels && typeof channels === "object" && "waba" in channels
      ? channels.waba
      : null;
    const wabaStatus = waba && typeof waba === "object" && "status" in waba
      ? waba.status
      : null;
    if (responseBody.status !== true || wabaStatus !== true) {
      return { ok: false, provider: "kirisan", errorCode: "WHATSAPP_DELIVERY_FAILED" };
    }

    const send = responseBody.send;
    const sendId = send && typeof send === "object" && "id" in send ? readProviderId(send.id) : null;
    const requestId = readProviderId(responseBody.request_id);
    if (!sendId || !requestId) {
      return { ok: false, provider: "kirisan", errorCode: "WHATSAPP_DELIVERY_FAILED" };
    }
    return { ok: true, provider: "kirisan", messageId: sendId, requestId };
  } catch {
    return { ok: false, provider: "kirisan", errorCode: "WHATSAPP_NETWORK_ERROR" };
  }
}

export function sendWhatsAppTemplate(
  provider: WhatsAppProvider,
  request: WhatsAppTemplateDeliveryRequest,
): Promise<WhatsAppTemplateDeliveryResult> {
  return provider === "meta" ? sendMetaTemplate(request) : sendKirisanTemplate(request);
}