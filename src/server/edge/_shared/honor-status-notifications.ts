import { sendHonorStatusWhatsApp } from "./honor-disbursement-whatsapp";

interface HonorNotificationDispatchResult {
  processed: number;
  inAppSent: number;
  inAppFailed: number;
  whatsappSent: number;
  whatsappSkipped: number;
  whatsappFailed: number;
}

const emptyResult = (): HonorNotificationDispatchResult => ({
  processed: 0,
  inAppSent: 0,
  inAppFailed: 0,
  whatsappSent: 0,
  whatsappSkipped: 0,
  whatsappFailed: 0,
});

export async function dispatchHonorStatusNotifications(
  supabase: any,
  honorId: string,
): Promise<HonorNotificationDispatchResult> {
  const { data: honor, error: honorError } = await supabase
    .from("honors")
    .select("id, referee_id, amount, status, transfer_reference, verification_notes, events!event_id(name), referee:profiles!referee_id(full_name)")
    .eq("id", honorId)
    .is("deleted_at", null)
    .maybeSingle();
  if (honorError) throw new Error("Failed to load honor notification context");
  if (!honor) return emptyResult();

  const nowIso = new Date().toISOString();
  const [pendingResult, expiredResult, contactResult] = await Promise.all([
    supabase
      .from("honor_status_notification_outbox")
      .select("id, honor_status, channel, attempt_count, delivery_status")
      .eq("honor_id", honorId)
      .eq("honor_status", honor.status)
      .eq("delivery_status", "pending"),
    supabase
      .from("honor_status_notification_outbox")
      .select("id, honor_status, channel, attempt_count, delivery_status")
      .eq("honor_id", honorId)
      .eq("honor_status", honor.status)
      .eq("delivery_status", "processing")
      .lte("expires_at", nowIso),
    supabase
      .from("referee_contacts")
      .select("whatsapp_number")
      .eq("referee_id", honor.referee_id)
      .maybeSingle(),
  ]);
  if (pendingResult.error || expiredResult.error || contactResult.error) {
    throw new Error("Failed to load honor notification intents");
  }

  const result = emptyResult();
  const intents = [...(pendingResult.data ?? []), ...(expiredResult.data ?? [])];
  const contact = contactResult.data;
  const eventName = honor.events?.name ?? "Event";
  const refereeName = honor.referee?.full_name ?? "Wasit";

  for (const intent of intents ?? []) {
    const claimId = crypto.randomUUID();
    const now = new Date();
    let claimQuery = supabase
      .from("honor_status_notification_outbox")
      .update({
        delivery_status: "processing",
        claim_id: claimId,
        claimed_at: now.toISOString(),
        expires_at: new Date(now.getTime() + 5 * 60 * 1000).toISOString(),
        attempt_count: intent.attempt_count + 1,
        updated_at: now.toISOString(),
      })
      .eq("id", intent.id)
      .eq("delivery_status", intent.delivery_status);
    if (intent.delivery_status === "processing") {
      claimQuery = claimQuery.lte("expires_at", now.toISOString());
    }
    const { data: claimed, error: claimError } = await claimQuery.select("id").maybeSingle();
    if (claimError || !claimed) continue;

    let deliveryStatus: "sent" | "failed" | "skipped" = "failed";
    let errorCode: string | null = null;
    let providerMessageId: string | null = null;

    if (intent.channel === "in_app") {
      const { data: existingNotification, error: existingError } = await supabase
        .from("notifications")
        .select("id")
        .eq("user_id", honor.referee_id)
        .eq("type", "honor")
        .eq("action", honor.status)
        .eq("entity_type", "honors")
        .eq("entity_id", honor.id)
        .limit(1)
        .maybeSingle();
      if (existingError) {
        deliveryStatus = "failed";
        errorCode = "IN_APP_NOTIFICATION_LOOKUP_FAILED";
      } else if (!existingNotification) {
        const { error: notificationError } = await supabase.from("notifications").upsert(
          {
            id: intent.id,
            user_id: honor.referee_id,
            type: "honor",
            action: honor.status,
            title: honor.status === "verified"
              ? "Honor Diverifikasi"
              : honor.status === "rejected"
                ? "Pengajuan Honor Ditolak"
                : "Honor Sudah Ditransfer",
            message: honor.status === "verified"
              ? `Honor Anda sebesar ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(honor.amount)} telah diverifikasi.`
              : honor.status === "rejected"
                ? `Pengajuan honor Anda ditolak.${honor.verification_notes ? ` Catatan: ${honor.verification_notes}` : ""}`
                : `Honor ${eventName} sebesar ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(honor.amount)} telah ditransfer. Referensi: ${honor.transfer_reference}.`,
            entity_type: "honors",
            entity_id: honor.id,
          },
          { onConflict: "id", ignoreDuplicates: true },
        );
        deliveryStatus = notificationError ? "failed" : "sent";
        if (notificationError) errorCode = "IN_APP_NOTIFICATION_FAILED";
      } else {
        deliveryStatus = "sent";
      }
    } else if (intent.channel === "whatsapp") {
      const delivery = await sendHonorStatusWhatsApp(
        supabase,
        contact?.whatsapp_number,
        {
          refereeName,
          eventName,
          amount: honor.amount,
          paymentReference: honor.transfer_reference ?? "",
        },
        honor.status,
      );
      deliveryStatus = delivery.status;
      errorCode = delivery.status === "failed" ? "WHATSAPP_DELIVERY_FAILED" : null;
      providerMessageId = delivery.messageId ?? null;
    } else {
      deliveryStatus = "skipped";
      errorCode = "UNSUPPORTED_NOTIFICATION_CHANNEL";
    }

    const finalizedAt = new Date().toISOString();
    const { data: finalized, error: finalizeError } = await supabase
      .from("honor_status_notification_outbox")
      .update({
        delivery_status: deliveryStatus,
        error_code: errorCode,
        provider_message_id: providerMessageId,
        sent_at: deliveryStatus === "sent" ? finalizedAt : null,
        claim_id: null,
        claimed_at: null,
        expires_at: null,
        updated_at: finalizedAt,
      })
      .eq("id", intent.id)
      .eq("claim_id", claimId)
      .select("id")
      .maybeSingle();
    if (finalizeError || !finalized) continue;

    result.processed += 1;
    if (intent.channel === "in_app" && deliveryStatus === "sent") result.inAppSent += 1;
    if (intent.channel === "in_app" && deliveryStatus === "failed") result.inAppFailed += 1;
    if (intent.channel === "whatsapp" && deliveryStatus === "sent") result.whatsappSent += 1;
    if (intent.channel === "whatsapp" && deliveryStatus === "skipped") result.whatsappSkipped += 1;
    if (intent.channel === "whatsapp" && deliveryStatus === "failed") result.whatsappFailed += 1;
  }

  return result;
}