import {
  canApproveEvent,
  canRejectEvent,
  type EventPermissionTarget,
} from "@/lib/eventPermissions";
import type { AppRole } from "@/repositories/auth/auth-types";

export interface EventApprovalBatchTarget extends EventPermissionTarget {
  id: string;
  name: string;
}

export interface FailedEventAction {
  id: string;
  name: string;
  reason: string;
}

export interface EventApprovalBatchResult {
  succeededIds: string[];
  failedItems: FailedEventAction[];
}

export function getSelectableApprovalEvents<T extends EventApprovalBatchTarget>(
  events: T[],
  role: AppRole | null,
  userKabupatenKotaId: string | null | undefined,
): T[] {
  return events.filter((event) => canApproveEvent(role, userKabupatenKotaId, event));
}

export function getAuthorizedApprovalEvents<T extends EventApprovalBatchTarget>(
  events: T[],
  action: "approve" | "reject",
  role: AppRole | null,
  userKabupatenKotaId: string | null | undefined,
): T[] {
  const canProcess = action === "approve" ? canApproveEvent : canRejectEvent;
  return events.filter((event) => canProcess(role, userKabupatenKotaId, event));
}

export function summarizeEventApprovalBatch<T extends EventApprovalBatchTarget>(
  events: T[],
  results: PromiseSettledResult<unknown>[],
): EventApprovalBatchResult {
  const result: EventApprovalBatchResult = { succeededIds: [], failedItems: [] };

  results.forEach((settled, index) => {
    const event = events[index];
    if (!event) return;
    if (settled.status === "fulfilled") {
      result.succeededIds.push(event.id);
    } else {
      result.failedItems.push({
        id: event.id,
        name: event.name,
        reason: settled.reason instanceof Error ? settled.reason.message : "Terjadi kesalahan",
      });
    }
  });

  return result;
}

export function removeSucceededEventSelections(
  selectedIds: Set<string>,
  succeededIds: string[],
): Set<string> {
  const remaining = new Set(selectedIds);
  succeededIds.forEach((id) => remaining.delete(id));
  return remaining;
}