import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  resolveCaller: vi.fn(),
}));

vi.mock("@/server/edge-runtime", () => ({
  Deno: { env: { get: (name: string) => process.env[name] } },
  createClient: mocks.createClient,
}));

vi.mock("@/server/edge/_shared/authorization", () => ({
  resolveCaller: mocks.resolveCaller,
  hasAnyRole: (caller: { roles: string[] }, roles: string[]) => roles.some((role) => caller.roles.includes(role)),
}));

import { handler } from "@/server/edge/get-incomplete-profiles";

type Filter = { method: "eq" | "in"; column: string; value: unknown };
type Result = { data: unknown[]; error: null };

class FakeQuery implements PromiseLike<Result> {
  private readonly filters: Filter[] = [];

  constructor(private readonly rows: Record<string, unknown>[]) {}

  select(): this { return this; }
  eq(column: string, value: unknown): this { this.filters.push({ method: "eq", column, value }); return this; }
  in(column: string, value: unknown[]): this { this.filters.push({ method: "in", column, value }); return this; }
  order(): this { return this; }

  then<TResult1 = Result, TResult2 = never>(
    onfulfilled?: ((value: Result) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    const data = this.rows.filter((row) => this.filters.every((filter) => {
      const value = row[filter.column];
      return filter.method === "eq"
        ? value === filter.value
        : Array.isArray(filter.value) && filter.value.includes(value);
    }));
    return Promise.resolve({ data, error: null }).then(onfulfilled, onrejected);
  }
}

function makeClient(profiles: Record<string, unknown>[]) {
  const regions = [{ id: "region-1", name: "Makassar" }, { id: "region-2", name: "Gowa" }];
  const client = {
    from: vi.fn((table: string) => ({
      select: () => new FakeQuery(table === "profiles" ? profiles : regions),
    })),
  };
  mocks.createClient.mockReturnValue(client);
  return client;
}

function request() {
  return new Request("https://app.example.test/api/functions/get-incomplete-profiles", {
    method: "POST",
    headers: { Authorization: "Bearer test-token" },
  });
}

describe("get incomplete profiles task", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_URL", "https://supabase.example.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");
    mocks.createClient.mockReset();
    mocks.resolveCaller.mockReset();
  });

  it("limits district admins to their region and returns cleanup status", async () => {
    makeClient([
      { id: "local", full_name: "Local User", kabupaten_kota_id: "region-1", requested_role: "wasit", created_at: "2027-01-01", incomplete_warned_at: null, incomplete_cleanup_after: null, incomplete_cleanup_status: null, is_profile_complete: false, registration_status: "pending" },
      { id: "other", full_name: "Other User", kabupaten_kota_id: "region-2", requested_role: "wasit", created_at: "2027-01-02", incomplete_warned_at: null, incomplete_cleanup_after: null, incomplete_cleanup_status: null, is_profile_complete: false, registration_status: "pending" },
    ]);
    mocks.resolveCaller.mockResolvedValue({ user: { id: "admin" }, roles: ["admin_kab_kota"], kabupatenKotaId: "region-1" });

    const response = await handler(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.profiles).toHaveLength(1);
    expect(body.profiles[0]).toMatchObject({ id: "local", kabupaten_kota_name: "Makassar", email: "" });
  });

  it("rejects callers without an admin role", async () => {
    makeClient([]);
    mocks.resolveCaller.mockResolvedValue({ user: { id: "referee" }, roles: ["wasit"], kabupatenKotaId: null });

    const response = await handler(request());

    expect(response.status).toBe(403);
  });
});