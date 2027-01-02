import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  resolveCaller: vi.fn(),
  dispatchCompletion: vi.fn(),
  orchestrate: vi.fn(),
}));

vi.mock("@/server/edge-runtime", () => ({
  Deno: { env: { get: () => "test-config" } },
  createClient: mocks.createClient,
}));
vi.mock("@/server/edge/_shared/authorization", () => ({
  resolveCaller: mocks.resolveCaller,
  hasAnyRole: (caller: { roles: string[] }, roles: string[]) => roles.some((role) => caller.roles.includes(role)),
}));
vi.mock("@/server/edge/send-event-completion-notification", () => ({
  dispatchEventCompletionNotifications: mocks.dispatchCompletion,
}));
vi.mock("@/server/edge/notification-orchestrator", () => ({ handler: mocks.orchestrate }));

import { handler } from "@/server/edge/event-whatsapp-status";

const eventId = "e7b092f3-5bf7-4929-85dc-66f1b3518e42";
const filters = vi.fn();
const updates = vi.fn();

function testClient() {
  return {
    from(table: string) {
      const result = { data: [], error: null };
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn((key: string, value: unknown) => { filters(table, key, value); return query; }),
        is: vi.fn(() => query),
        not: vi.fn(() => query),
        update: vi.fn((value: unknown) => { updates(table, value); return query; }),
        upsert: vi.fn(() => query),
        delete: vi.fn(() => query),
        maybeSingle: vi.fn(async () => ({
          data: table === "events" ? { id: eventId, kabupaten_kota_id: "test-region" } : { id: "test-assignment" },
          error: null,
        })),
        then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
      };
      return query;
    },
  };
}

function retry(body: Record<string, unknown>) {
  return handler(new Request("http://localhost/api/functions/event-whatsapp-status", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ eventId, action: "retry", ...body }),
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createClient.mockReturnValue(testClient());
  mocks.resolveCaller.mockResolvedValue({ roles: ["admin_provinsi"], user: { id: "test-admin" } });
  mocks.dispatchCompletion.mockResolvedValue({ processed: 1 });
  mocks.orchestrate.mockResolvedValue(Response.json({ success: true }));
});

describe("event WhatsApp retry UUID regression", () => {
  it.each([
    "a0000005-0000-0000-0000-000000000005",
    "b0000000-0000-0000-0000-000000000001",
    "b0000000-0000-0000-0000-000000000002",
  ])("retries completion for stored referee ID %s", async (refereeId) => {
    const response = await retry({ notificationType: "completion", refereeId });
    expect(response.status).toBe(200);
    expect(filters).toHaveBeenCalledWith("event_completion_notifications", "referee_id", refereeId);
    expect(mocks.dispatchCompletion).toHaveBeenCalledWith(expect.anything(), eventId);
    expect(await response.json()).toMatchObject({ success: true, eventId });
  });

  it("retries an event-owned assignment with a seed UUID", async () => {
    const assignmentId = "b0000000-0000-0000-0000-000000000001";
    const response = await retry({ notificationType: "assignment", assignmentId });
    expect(response.status).toBe(200);
    expect(filters).toHaveBeenCalledWith("event_assignments", "event_id", eventId);
    expect(mocks.orchestrate).toHaveBeenCalledOnce();
    const request: unknown = mocks.orchestrate.mock.calls[0]?.[0];
    expect(request).toBeInstanceOf(Request);
    if (!(request instanceof Request)) throw new Error("Missing orchestrator request");
    expect(await request.json()).toEqual({ assignmentId });
  });

  it("rejects malformed referee IDs without retrying", async () => {
    const response = await retry({ notificationType: "completion", refereeId: "invalid-id" });
    expect(response.status).toBe(400);
    expect(mocks.dispatchCompletion).not.toHaveBeenCalled();
    expect(updates).not.toHaveBeenCalled();
  });

  it("allows super admin and admin provinsi for the status route", async () => {
    mocks.resolveCaller.mockResolvedValue({ roles: ["super_admin"], user: { id: "test-super" }, kabupatenKotaId: null });
    const response = await retry({});
    expect(response.status).not.toBe(403);

    mocks.resolveCaller.mockResolvedValue({ roles: ["admin_provinsi"], user: { id: "test-prov" }, kabupatenKotaId: null });
    const provinceResponse = await retry({});
    expect(provinceResponse.status).not.toBe(403);
  });

  it("still requires an authenticated caller", async () => {
    mocks.resolveCaller.mockResolvedValue(null);
    expect((await retry({ notificationType: "completion", refereeId: "a0000005-0000-0000-0000-000000000005" })).status).toBe(401);
    expect(mocks.dispatchCompletion).not.toHaveBeenCalled();
  });
});