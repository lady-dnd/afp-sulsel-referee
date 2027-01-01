import { normalizeWhatsAppNumber } from "@/lib/notificationOrchestrator";
import type { SupabaseClient } from "@/server/edge-runtime";
import { getActiveWhatsAppProvider, sendWhatsAppTemplate, type WhatsAppProvider } from "./whatsapp-template-delivery";

type NotificationType = "account_registration_pending" | "event_submission_pending";

interface AdminNotificationContent {
  variables: Record<string, string>;
  text: string;
}

interface Recipient {
  user_id: string;
  role: string;
  phone: string;
}

interface PendingNotification {
  id: string;
  recipient_phone_hash: string;
}

interface DatabaseResult<T> {
  data: T | null;
  error: { message?: string } | null;
}

interface NotificationQuery extends PromiseLike<DatabaseResult<unknown>> {
  eq(column: string, value: unknown): NotificationQuery;
  or(filters: string): NotificationQuery;
}

interface NotificationDatabase {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<DatabaseResult<unknown>>;
  from(table: string): {
    upsert(
      values: Record<string, unknown>[],
      options: { onConflict: string; ignoreDuplicates: boolean },
    ): PromiseLike<{ error: { message?: string } | null }>;
    select(columns: string): NotificationQuery;
    update(values: Record<string, unknown>): NotificationQuery;
  };
}

async function hashPhone(phone: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(phone));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function parseRecipients(value: unknown): Recipient[] {
  if (!Array.isArray(value)) return [];
  return value.filter((row): row is Recipient =>
    Boolean(row)
    && typeof row === "object"
    && "user_id" in row && typeof row.user_id === "string"
    && "role" in row && typeof row.role === "string"
    && "phone" in row && typeof row.phone === "string",
  );
}

function parsePendingNotifications(value: unknown): PendingNotification[] {
  if (!Array.isArray(value)) return [];
  return value.filter((row): row is PendingNotification =>
    Boolean(row)
    && typeof row === "object"
    && "id" in row && typeof row.id === "string"
    && "recipient_phone_hash" in row && typeof row.recipient_phone_hash === "string",
  );
}

export async function dispatchAdminWhatsAppFanout(input: {
  supabase: SupabaseClient;
  notificationType: NotificationType;
  entityId: string;
  kabupatenKotaId: string | null;
  content: AdminNotificationContent;
  metaTemplateName: string;
  onegateTemplateId?: string;
}): Promise<{ sent: number; failed: number; skipped: number }> {
  const database = input.supabase as unknown as NotificationDatabase;
  const { data: recipientData, error: recipientError } = await database.rpc(
    "resolve_admin_whatsapp_recipients",
    { _kabupaten_kota_id: input.kabupatenKotaId },
  );
  if (recipientError) throw new Error("ADMIN_WHATSAPP_RECIPIENT_LOOKUP_FAILED");

  const recipients = new Map<string, { recipient: Recipient; hash: string }>();
  for (const recipient of parseRecipients(recipientData)) {
    const phone = normalizeWhatsAppNumber(recipient.phone);
    if (!phone) continue;
    const hash = await hashPhone(phone);
    if (!recipients.has(hash)) recipients.set(hash, { recipient: { ...recipient, phone }, hash });
  }

  if (recipients.size === 0) return { sent: 0, failed: 0, skipped: 0 };

  const rows = Array.from(recipients.values(), ({ recipient, hash }) => ({
    notification_type: input.notificationType,
    entity_id: input.entityId,
    kabupaten_kota_id: input.kabupatenKotaId,
    recipient_user_id: recipient.user_id,
    recipient_role: recipient.role,
    recipient_phone_hash: hash,
  }));
  const { error: insertError } = await database.from("admin_whatsapp_notifications").upsert(rows, {
    onConflict: "notification_type,entity_id,recipient_phone_hash",
    ignoreDuplicates: true,
  });
  if (insertError) throw new Error("ADMIN_WHATSAPP_OUTBOX_INSERT_FAILED");

  const { data: pendingData, error: pendingError } = await database
    .from("admin_whatsapp_notifications")
    .select("id, recipient_phone_hash")
    .eq("notification_type", input.notificationType)
    .eq("entity_id", input.entityId)
    .or(`whatsapp_status.eq.pending,whatsapp_status.eq.failed,and(whatsapp_status.eq.sending,last_attempt_at.lt.${new Date(Date.now() - 15 * 60 * 1000).toISOString()})`);
  if (pendingError) throw new Error("ADMIN_WHATSAPP_OUTBOX_READ_FAILED");

  let provider: WhatsAppProvider | null = null;
  try {
    provider = await getActiveWhatsAppProvider(input.supabase);
  } catch {
    provider = null;
  }

  const counts = { sent: 0, failed: 0, skipped: 0 };
  for (const notification of parsePendingNotifications(pendingData)) {
    const { data: claimed, error: claimError } = await database.rpc(
      "claim_admin_whatsapp_notification",
      { _notification_id: notification.id },
    );
    if (claimError || claimed !== true) continue;

    const recipient = recipients.get(notification.recipient_phone_hash)?.recipient;
    if (!recipient) {
      counts.skipped += 1;
      await database.from("admin_whatsapp_notifications").update({
        whatsapp_status: "skipped",
        whatsapp_error_code: "WHATSAPP_CONTACT_UNAVAILABLE",
        updated_at: new Date().toISOString(),
      }).eq("id", notification.id);
      continue;
    }
    if (!provider) {
      counts.failed += 1;
      await database.from("admin_whatsapp_notifications").update({
        whatsapp_status: "failed",
        whatsapp_error_code: "WHATSAPP_PROVIDER_UNAVAILABLE",
        updated_at: new Date().toISOString(),
      }).eq("id", notification.id);
      continue;
    }

    try {
      const delivery = await sendWhatsAppTemplate(provider, {
        phone: recipient.phone,
        metaTemplateName: input.metaTemplateName,
        metaTemplateLanguage: "id",
        metaParameters: Object.values(input.content.variables).map((text) => ({ text })),
        onegateTemplateId: input.onegateTemplateId,
        onegateVariables: input.content.variables,
        text: input.content.text,
      });
      const sent = delivery.ok;
      counts[sent ? "sent" : "failed"] += 1;
      await database.from("admin_whatsapp_notifications").update({
        whatsapp_status: sent ? "sent" : "failed",
        whatsapp_provider: delivery.provider,
        whatsapp_message_id: delivery.ok ? delivery.messageId : null,
        whatsapp_request_id: delivery.ok ? delivery.requestId : null,
        whatsapp_error_code: delivery.ok ? null : delivery.errorCode,
        sent_at: delivery.ok ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      }).eq("id", notification.id);
    } catch {
      counts.failed += 1;
      await database.from("admin_whatsapp_notifications").update({
        whatsapp_status: "failed",
        whatsapp_error_code: "WHATSAPP_DELIVERY_FAILED",
        updated_at: new Date().toISOString(),
      }).eq("id", notification.id);
    }
  }

  return counts;
}