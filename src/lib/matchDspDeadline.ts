export const DSP_SUBMISSION_CUTOFF_MINUTES = 30;

export type DspSubmissionState = "OPEN" | "APPROVAL_REQUIRED" | "CLOSED";

export function getDspSubmissionState(
  scheduledKickoff: string,
  now: number,
  matchStatus: string,
): DspSubmissionState {
  const kickoffAt = Date.parse(scheduledKickoff);
  if (!Number.isFinite(kickoffAt) || !["scheduled", "postponed"].includes(matchStatus) || now >= kickoffAt) {
    return "CLOSED";
  }
  const deadlineAt = kickoffAt - DSP_SUBMISSION_CUTOFF_MINUTES * 60_000;
  return now < deadlineAt ? "OPEN" : "APPROVAL_REQUIRED";
}