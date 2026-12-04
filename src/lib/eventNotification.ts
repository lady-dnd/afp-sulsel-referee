export interface EventEmailNotificationResult {
  emailSent?: boolean;
  warning?: string;
}

export type EmailNotificationFeedback = "sent" | "skipped" | "failed" | "none";

export function getEmailNotificationFeedback(
  result: EventEmailNotificationResult | null | undefined,
  error: unknown,
): EmailNotificationFeedback {
  if (error) return "failed";
  if (result?.emailSent) return "sent";
  if (result?.warning) return "skipped";
  return "none";
}

export function getEventNotificationRecipientIds(event: {
  created_by?: string | null;
  organizer_user_id?: string | null;
} | null | undefined): string[] {
  return [...new Set([event?.created_by, event?.organizer_user_id].filter((id): id is string => Boolean(id)))];
}