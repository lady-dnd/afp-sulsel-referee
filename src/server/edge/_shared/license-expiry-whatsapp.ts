import { Deno, type SupabaseClient } from "@/server/edge-runtime";
import { normalizeWhatsAppNumber } from "@/lib/notificationOrchestrator";
import { isWhatsAppProvider } from "@/lib/whatsappProvider";

const META_TEMPLATE_NAME = "afp_sulsel_referee_license_expiry";
const TEMPLATE_LANGUAGE = "id";
const KIRISAN_API_URL = "https://api.kirisan.com/v1/send";

export type LicenseExpiryWhatsAppResult = "sent" | "skipped" | "failed";

export interface LicenseExpiryWhatsAppMessage {
  refereeName: string;
  licenseLevel: string;
  expiryDate: string;
  daysUntilExpiry: number;
}

export async function sendLicenseExpiryWhatsApp(
  supabase: SupabaseClient,
  rawPhone: unknown,
  message: LicenseExpiryWhatsAppMessage,
): Promise<LicenseExpiryWhatsAppResult> {
  const phone = normalizeWhatsAppNumber(rawPhone);
  if (!phone) return "skipped";

  const { data: providerSetting, error: providerError } = await supabase
    .from("public_application_settings")
    .select("value")
    .eq("key", "whatsapp_provider")
    .maybeSingle();
  if (providerError) return "failed";

  const provider = providerSetting?.value ?? "meta";
  if (!isWhatsAppProvider(provider)) return "failed";

  const parameters = [
    message.refereeName,
    message.licenseLevel,
    message.expiryDate,
    String(message.daysUntilExpiry),
  ];

  try {
    if (provider === "meta") {
      const accessToken = Deno.env.get("WHATSAPP_ACCESS_TOKEN")?.trim();
      const phoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")?.trim();
      const apiVersion = Deno.env.get("WHATSAPP_API_VERSION")?.trim() || "v23.0";
      if (!accessToken || !phoneNumberId || !/^v\d+\.\d+$/.test(apiVersion)) return "failed";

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
              name: META_TEMPLATE_NAME,
              language: { code: TEMPLATE_LANGUAGE },
              components: [
                {
                  type: "body",
                  parameters: parameters.map((text) => ({ type: "text", text })),
                },
              ],
            },
          }),
        },
      );
      const body = (await response.json().catch(() => null)) as {
        messages?: Array<{ id?: string }>;
      } | null;
      return response.ok && Boolean(body?.messages?.[0]?.id) ? "sent" : "failed";
    }

    const rawBaseUrl = Deno.env.get("KIRISAN_API_BASE_URL")?.trim() || KIRISAN_API_URL;
    const baseUrl = new URL(rawBaseUrl);
    const apiToken = Deno.env.get("KIRISAN_API_TOKEN")?.trim();
    const deviceToken = Deno.env.get("KIRISAN_WHATSAPP_DEVICE_TOKEN")?.trim();
    const templateId = Deno.env.get("KIRISAN_LICENSE_EXPIRY_TEMPLATE_ID")?.trim();
    if (
      baseUrl.protocol !== "https:" ||
      baseUrl.hostname !== "api.kirisan.com" ||
      baseUrl.pathname !== "/v1/send" ||
      !apiToken ||
      !deviceToken ||
      !templateId ||
      !/^\d+$/.test(templateId)
    )
      return "failed";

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
            license_level: parameters[1],
            expiry_date: parameters[2],
            days_until_expiry: parameters[3],
          },
        },
      }),
    });
    const body = (await response.json().catch(() => null)) as {
      status?: unknown;
      channels?: { waba?: { status?: unknown } };
    } | null;
    return response.ok && body?.status === true && body.channels?.waba?.status === true
      ? "sent"
      : "failed";
  } catch {
    return "failed";
  }
}
