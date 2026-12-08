import { normalizeWhatsAppNumber } from "@/lib/notificationOrchestrator";
import { getActiveWhatsAppProvider, sendWhatsAppTemplate } from "./whatsapp-template-delivery";

const META_TEMPLATE_LANGUAGE = "id";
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

  const amount = new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(message.amount);
  const parameters = [message.refereeName, message.eventName, amount];
  const isDisbursed = status === "disbursed";
  if (isDisbursed) parameters.push(message.paymentReference);
  const metaTemplateName = status === "verified"
    ? "afp_sulsel_honor_verified"
    : "afp_sulsel_honor_disbursed";
  const onegateTemplateId = process.env[
    isDisbursed ? "ONEGATE_HONOR_TEMPLATE_ID" : "ONEGATE_HONOR_VERIFIED_TEMPLATE_ID"
  ]?.trim() || undefined;
  const text = isDisbursed
    ? `Halo ${message.refereeName}, honor Anda untuk ${message.eventName} sebesar ${amount} telah dicairkan (Ref: ${message.paymentReference}).`
    : `Halo ${message.refereeName}, honor Anda untuk ${message.eventName} sebesar ${amount} telah terverifikasi.`;

  try {
    const provider = await getActiveWhatsAppProvider(supabase);
    const result = await sendWhatsAppTemplate(provider, {
      phone,
      metaTemplateName,
      metaTemplateLanguage: META_TEMPLATE_LANGUAGE,
      metaParameters: parameters.map((text) => ({ text })),
      onegateTemplateId,
      onegateVariables: {
        referee_name: message.refereeName,
        event_name: message.eventName,
        amount,
        ...(isDisbursed ? { payment_reference: message.paymentReference } : {}),
      },
      text,
    });
    return result.ok
      ? { status: "sent", ...(result.messageId ? { messageId: result.messageId } : {}) }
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