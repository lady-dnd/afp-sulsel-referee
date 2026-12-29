export const MIN_EVENT_REJECTION_REASON_LENGTH = 5;

export function isEventRejectionReasonValid(reason: string): boolean {
  return reason.trim().length >= MIN_EVENT_REJECTION_REASON_LENGTH;
}