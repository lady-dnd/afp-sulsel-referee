import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  syncMetaWebhookStatus,
  type MetaWebhookEventIdentity,
} from "@/server/edge/meta-whatsapp-webhook";

const root = process.cwd();
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

function createStatusSyncClient() {
  const rows = {
    assignment_notifications: {
      id: "assignment-notification-1",
      whatsapp_message_id: "wamid.assignment-1",
      whatsapp_status: "sent",
      updated_at: null as string | null,
    },
    event_completion_notifications: {
      id: "completion-notification-1",
      provider_message_id: "wamid.assignment-1",
      status: "sent",
      updated_at: null as string | null,
    },
  };

  return {
    rows,
    from(table: keyof typeof rows) {
      const row = rows[table];
      return {
        select() {
          return {
            eq(column: string, value: string) {
              return {
                maybeSingle: async () => ({
                  data: row[column as keyof typeof row] === value ? row : null,
                  error: null,
                }),
              };
            },
          };
        },
        update(values: Record<string, unknown>) {
          return {
            async eq(column: string, value: string) {
              if (row[column as keyof typeof row] === value) {
                Object.assign(row, values);
              }
              return { error: null };
            },
          };
        },
      };
    },
  };
}

function statusEvent(status: MetaWebhookEventIdentity["status"]): MetaWebhookEventIdentity {
  return {
    provider: "meta",
    wabaId: "waba-1",
    phoneNumberId: "phone-1",
    wamid: "wamid.assignment-1",
    status,
  };
}

describe("WhatsApp internal invocation and Meta status sync", () => {
  it("uses local handlers instead of Supabase function IPC", () => {
    const orchestrator = read("src/server/edge/notification-orchestrator.ts");
    const statusHandler = read("src/server/edge/event-whatsapp-status.ts");

    expect(orchestrator).not.toMatch(/supabase\.functions\.invoke/);
    expect(orchestrator).toContain("sendAssignmentNotificationHandler(emailReq)");
    expect(orchestrator).toContain("events!event_assignments_event_id_fkey");
    expect(orchestrator).toContain("profiles!event_assignments_referee_id_fkey");
    expect(statusHandler).not.toMatch(/supabase\.functions\.invoke/);
    expect(statusHandler).toContain("notificationOrchestratorHandler(retryReq)");
    expect(statusHandler).toContain("profiles!event_assignments_referee_id_fkey");
    expect(statusHandler).toContain("profiles!event_completion_notifications_referee_fk");
  });

  it("updates assignment delivery state for delivered and read webhooks", async () => {
    const webhook = read("src/server/edge/meta-whatsapp-webhook.ts");
    const client = createStatusSyncClient();

    expect(webhook).toContain("await persistenceAdapter.syncStatus?.(event)");

    await syncMetaWebhookStatus(client, statusEvent("delivered"));
    expect(client.rows.assignment_notifications.whatsapp_status).toBe("delivered");
    expect(client.rows.event_completion_notifications.status).toBe("sent");

    await syncMetaWebhookStatus(client, statusEvent("read"));
    expect(client.rows.assignment_notifications.whatsapp_status).toBe("read");
    expect(client.rows.assignment_notifications.updated_at).toEqual(expect.any(String));
    expect(client.rows.event_completion_notifications.updated_at).toEqual(expect.any(String));
  });
});