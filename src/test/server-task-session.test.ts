import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: vi.fn(),
      refreshSession: vi.fn(),
    },
  },
}));

import { supabase } from "@/integrations/supabase/client";
import { invokeServerTask } from "@/lib/server-tasks";

const authMocks = supabase.auth as unknown as {
  getSession: ReturnType<typeof vi.fn>;
  refreshSession: ReturnType<typeof vi.fn>;
};

describe("server task session handling", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it("does not send a task without an access session", async () => {
    authMocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const result = await invokeServerTask("update-application-settings", {
      body: { settings: [{ key: "app_name", value: "AFP Sulsel" }] },
    });

    expect(result.error?.status).toBe(401);
    expect(result.error?.message).toContain("Masuk kembali");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refreshes and retries once after an unauthorized response", async () => {
    authMocks.getSession.mockResolvedValue({
      data: {
        session: {
          access_token: "expired-token",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        },
      },
      error: null,
    });
    authMocks.refreshSession.mockResolvedValue({
      data: { session: { access_token: "fresh-token" } },
      error: null,
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }));

    const result = await invokeServerTask("update-application-settings", {
      body: { settings: [{ key: "app_name", value: "AFP Sulsel" }] },
    });

    expect(result.error).toBeNull();
    expect(result.data).toEqual({ success: true });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(authMocks.refreshSession).toHaveBeenCalledTimes(1);
    expect((fetchSpy.mock.calls[1][1]?.headers as Headers).get("Authorization")).toBe("Bearer fresh-token");
  });

  it("refreshes before request when the access session expires soon", async () => {
    authMocks.getSession.mockResolvedValue({
      data: {
        session: {
          access_token: "near-expiry-token",
          expires_at: Math.floor(Date.now() / 1000) + 30,
        },
      },
      error: null,
    });
    authMocks.refreshSession.mockResolvedValue({
      data: { session: { access_token: "fresh-token" } },
      error: null,
    });
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const result = await invokeServerTask("update-application-settings", {
      body: { settings: [{ key: "app_name", value: "AFP Sulsel" }] },
    });

    expect(result.error).toBeNull();
    expect(authMocks.refreshSession).toHaveBeenCalledTimes(1);
    expect((fetchSpy.mock.calls[0][1]?.headers as Headers).get("Authorization")).toBe("Bearer fresh-token");
  });
});
