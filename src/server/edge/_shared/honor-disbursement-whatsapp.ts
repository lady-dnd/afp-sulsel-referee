import { Deno } from "@/server/edge-runtime";
import { isWhatsAppProvider } from "@/lib/whatsappProvider";
import { normalizeWhatsAppNumber } from "@/lib/notificationOrchestrator";

const META_TEMPLATE_LANGUAGE = "id";
const KIRISAN_API_URL = "https://api.kirisan.com/v1/send";
export type HonorNotificationStatus = "verified" | "disbursed";

interface HonorDisbursementMessage {
  refereeName: string;
  eventName: string;
  amount: number;
  paymentReference: string;
}

export type WhatsAppDelivery = "sent" | "skipped" | "failed";

export async function sendHonorStatusWhatsApp(
  supabase: any,
  rawPhone: unknown,
  message: HonorDisbursementMessage,
  status: HonorNotificationStatus,
): Promise<{ status: WhatsAppDelivery; messageId?: string }> {
  const phone = normalizeWhatsAppNumber(rawPhone);
  if (!phone) return { status: "skipped" };

  const { data: providerSetting, error: providerError } = await supabase
    .from("public_application_settings")
    .select("value")
    .eq("key", "whatsapp_provider")
    .maybeSingle();
  if (providerError) return { status: "failed" };

  const providerValue = providerSetting?.value ?? "meta";
  if (!isWhatsAppProvider(providerValue)) return { status: "failed" };

  const parameters = [
    message.refereeName,
    message.eventName,
    new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(message.amount),
  ];
  if (status === "disbursed") parameters.push(message.paymentReference);
  const metaTemplateName = status === "verified"
    ? "afp_sulsel_honor_verified"
    : "afp_sulsel_honor_disbursed";

  try {
    if (providerValue === "meta") {
      const accessToken = Deno.env.get("WHATSAPP_ACCESS_TOKEN")?.trim();
      const phoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")?.trim();
      const apiVersion = Deno.env.get("WHATSAPP_API_VERSION")?.trim() || "v23.0";
      if (!accessToken || !phoneNumberId || !/^v\d+\.\d+$/.test(apiVersion)) return { status: "failed" };

      const response = await fetch(
        `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: phone,
            type: "template",
            template: {
              name: metaTemplateName,
              language: { code: META_TEMPLATE_LANGUAGE },
              components: [{
                type: "body",
                parameters: parameters.map((text) => ({ type: "text", text })),
              }],
            },
          }),
        },
      );
      const body = await response.json().catch(() => null) as { messages?: Array<{ id?: string }> } | null;
      const messageId = body?.messages?.[0]?.id;
      return response.ok && messageId
        ? { status: "sent", messageId }
        : { status: "failed" };
    }

    const rawBaseUrl = Deno.env.get("KIRISAN_API_BASE_URL")?.trim() || KIRISAN_API_URL;
    const baseUrl = new URL(rawBaseUrl);
    const apiToken = Deno.env.get("KIRISAN_API_TOKEN")?.trim();
    const deviceToken = Deno.env.get("KIRISAN_WHATSAPP_DEVICE_TOKEN")?.trim();
    const templateId = Deno.env.get(
      status === "verified" ? "KIRISAN_HONOR_VERIFIED_TEMPLATE_ID" : "KIRISAN_HONOR_TEMPLATE_ID",
    )?.trim();
    if (
      baseUrl.protocol !== "https:" || baseUrl.hostname !== "api.kirisan.com" || baseUrl.pathname !== "/v1/send" ||
      !apiToken || !deviceToken || !templateId || !/^\d+$/.test(templateId)
    ) return { status: "failed" };

    const response = await fetch(baseUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        keys: { waba: { token: deviceToken } },
        content: { waba: { template: Number(templateId) } },
        target: {
          waba: phone,
          variables: {
            referee_name: parameters[0],
            event_name: parameters[1],
            amount: parameters[2],
            ...(status === "disbursed" ? { payment_reference: parameters[3] } : {}),
          },
        },
      }),
    });
    const body = await response.json().catch(() => null) as {
      status?: unknown;
      channels?: { waba?: { status?: unknown } };
    } | null;
    return response.ok && body?.status === true && body.channels?.waba?.status === true
      ? { status: "sent" }
      : { status: "failed" };
  } catch {
    return { status: "failed" };
  }
}

export async function sendHonorDisbursementWhatsApp(
  supabase: any,
  rawPhone: unknown,
  message: HonorDisbursementMessage,
): Promise<WhatsAppDelivery> {
  const result = await sendHonorStatusWhatsApp(supabase, rawPhone, message, "disbursed");
  return result.status;
}