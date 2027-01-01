import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  buildEventRejectionWhatsApp,
  buildEventReminderWhatsApp,
} from "@/lib/eventRecommendation";

const serverMocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  resolveCaller: vi.fn(),
}));

vi.mock("@/server/edge-runtime", () => ({
  Deno: { env: { get: (name: string) => process.env[name] } },
  createClient: serverMocks.createClient,
}));

vi.mock("@/server/edge/_shared/authorization", () => ({
  resolveCaller: serverMocks.resolveCaller,
  hasAnyRole: (caller: { roles: string[] }, roles: string[]) => roles.some((role) => caller.roles.includes(role)),
}));

import { handler as remindersHandler } from "@/server/edge/send-event-reminders";
import { handler as autoCompleteHandler } from "@/server/edge/auto-complete-events";

const root = process.cwd();

function source(path: string): string {
  return readFileSync(`${root}/${path}`, "utf8");
}

describe("stage 2 event WhatsApp messages", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("builds a bounded rejection message with readable OneGate fallback text", () => {
    vi.stubEnv("ONEGATE_EVENT_REJECTION_TEMPLATE_ID", "rejection-template");
    const message = buildEventRejectionWhatsApp({
      applicantName: "Panitia Contoh",
      eventName: "Turnamen Sulsel",
      rejectionReason: `  Dokumen   belum lengkap ${"x".repeat(400)}  `,
      submitUrl: "https://app.example.test/events/new",
    });

    expect(message.text).toContain("Turnamen Sulsel");
    expect(message.text).toContain("Dokumen belum lengkap");
    expect(message.onegateVariables.rejection_reason).toHaveLength(300);
    expect(message.onegateTemplateId).toBe("rejection-template");
    expect(message.text).not.toContain("token");
    expect(message.text).not.toContain("secret");
  });

  it("builds an H-1 referee reminder using the word besok", () => {
    vi.stubEnv("ONEGATE_EVENT_REMINDER_TEMPLATE_ID", "reminder-template");
    const message = buildEventReminderWhatsApp({
      refereeName: "Wasit Contoh",
      role: "Wasit Utama",
      eventName: "Turnamen Sulsel",
      eventDates: "3 Januari 2027",
      venue: "Makassar",
      daysBeforeEvent: 1,
    });

    expect(message.text).toContain("Wasit Contoh");
    expect(message.text).toContain("Turnamen Sulsel");
    expect(message.text).toContain("Wasit Utama");
    expect(message.text).toContain("besok");
    expect(message.onegateTemplateId).toBe("reminder-template");
  });

  it.each([
    ["reminders", remindersHandler],
    ["auto-complete", autoCompleteHandler],
  ])("rejects %s calls without user auth or a valid cron secret", async (_name, handler) => {
    vi.stubEnv("SUPABASE_URL", "https://supabase.example.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-test-key");
    vi.stubEnv("EVENT_AUTOMATION_CRON_SECRET", "expected-cron-secret");
    serverMocks.createClient.mockReturnValue({});
    serverMocks.resolveCaller.mockResolvedValue(null);

    const noAuth = await handler(new Request("https://app.example.test/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }));
    const wrongSecret = await handler(new Request("https://app.example.test/run", {
      method: "POST",
      headers: { "x-cron-secret": "wrong-cron-secret", "Content-Type": "application/json" },
      body: "{}",
    }));

    expect(noAuth.status).toBe(401);
    expect(wrongSecret.status).toBe(401);
  });

  it("keeps rejection WhatsApp dispatch and audit action in the notification handler", () => {
    const notification = source("src/server/edge/send-event-notification.ts");
    expect(notification).toContain("buildEventRejectionWhatsApp");
    expect(notification).toContain("EVENT_REJECTION_NOTIFICATION_DISPATCHED");
    expect(notification).toContain("success: notificationSent");
    expect(notification).toContain("notificationStage is required for approval notifications");
  });

  it("removes console.log from all four event handlers", () => {
    const paths = [
      "src/server/edge/send-event-reminders.ts",
      "src/server/edge/send-event-notification.ts",
      "src/server/edge/send-assignment-notification.ts",
      "src/server/edge/auto-complete-events.ts",
    ];
    for (const path of paths) expect(source(path)).not.toMatch(/console\.log\(/);
  });

  it("defines only POST handlers for both public cron routes", () => {
    for (const path of [
      "src/routes/api/public/event-reminders-run.ts",
      "src/routes/api/public/event-autocomplete-run.ts",
    ]) {
      const route = source(path);
      expect(route).toMatch(/handlers:\s*\{\s*POST:/);
      expect(route).not.toMatch(/\bGET\s*:/);
    }
  });
});