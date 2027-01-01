import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  hasOperationalHistory: vi.fn(),
  removeRegistrationDocuments: vi.fn(),
  getProvider: vi.fn(),
  sendWhatsApp: vi.fn(),
  profiles: [] as Record<string, unknown>[],
  warningProfiles: [] as Record<string, unknown>[],
  dueProfiles: [] as Record<string, unknown>[],
  roles: [] as Record<string, unknown>[],
  operations: [] as { table: string; action: string; values?: Record<string, unknown> }[],
}));

vi.mock("@/server/edge-runtime", () => ({
  Deno: { env: { get: (name: string) => process.env[name] } },
  createClient: mocks.createClient,
}));

vi.mock("@/server/edge/_shared/account-cleanup", () => ({
  hasOperationalHistory: mocks.hasOperationalHistory,
  removeRegistrationDocuments: mocks.removeRegistrationDocuments,
}));

vi.mock("@/server/edge/_shared/whatsapp-template-delivery", () => ({
  getActiveWhatsAppProvider: mocks.getProvider,
  sendWhatsAppTemplate: mocks.sendWhatsApp,
}));

import { handler } from "@/server/edge/incomplete-accounts-cleanup";

interface Filter {
  method: string;
  column: string;
  value: unknown;
}

interface QueryResult {
  data: unknown;
  error: { message: string } | null;
}

class FakeQuery implements PromiseLike<QueryResult> {
  private readonly filters: Filter[] = [];
  private values: Record<string, unknown> | null = null;
  private single = false;
  private returning = false;

  constructor(private readonly table: string, private readonly action: string) {}

  eq(column: string, value: unknown): this { this.filters.push({ method: "eq", column, value }); return this; }
  in(column: string, value: unknown): this { this.filters.push({ method: "in", column, value }); return this; }
  is(column: string, value: null): this { this.filters.push({ method: "is", column, value }); return this; }
  not(column: string, method: string, value: null): this { this.filters.push({ method: `not:${method}`, column, value }); return this; }
  or(filters: string): this { this.filters.push({ method: "or", column: "or", value: filters }); return this; }
  lte(column: string, value: string): this { this.filters.push({ method: "lte", column, value }); return this; }
  order(): this { return this; }
  limit(): this { return this; }
  select(): this { this.returning = true; return this; }
  update(values: Record<string, unknown>): this { this.values = values; return this; }
  insert(values: Record<string, unknown>): this { this.values = values; return this; }
  maybeSingle(): Promise<QueryResult> { this.single = true; return Promise.resolve(this.resolve()); }

  then<TResult1 = QueryResult, TResult2 = never>(
    onfulfilled?: ((value: QueryResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.resolve()).then(onfulfilled, onrejected);
  }

  private resolve(): QueryResult {
    const filterValue = (column: string) => this.filters.find((filter) => filter.column === column)?.value;
    if (this.action === "select" && this.table === "profiles") {
      const id = filterValue("id");
      if (this.single) return { data: mocks.profiles.find((profile) => profile.id === id) ?? null, error: null };
      const rows = this.filters.some((filter) => filter.method === "is" && filter.column === "incomplete_warned_at")
        ? mocks.warningProfiles
        : mocks.dueProfiles;
      return { data: rows, error: null };
    }
    if (this.action === "select" && this.table === "user_roles") {
      const ids = filterValue("user_id");
      return {
        data: mocks.roles.filter((row) => !Array.isArray(ids) || ids.includes(row.user_id)),
        error: null,
      };
    }
    if (this.action === "select" && this.table === "account_registration_contacts") {
      return { data: { whatsapp_number: "6281234567890" }, error: null };
    }
    if (this.action === "insert" && this.table === "account_cleanup_audit_logs") {
      mocks.operations.push({ table: this.table, action: this.action, values: this.values ?? undefined });
      return { data: this.single ? { id: "audit-id" } : null, error: null };
    }
    if (this.action === "update") {
      mocks.operations.push({ table: this.table, action: this.action, values: this.values ?? undefined });
      const id = filterValue("id");
      if (this.returning) return { data: [{ id }], error: null };
      return { data: this.single ? { id } : null, error: null };
    }
    return { data: null, error: null };
  }
}

function makeClient() {
  const client = {
    rpc: vi.fn(async (name: string) => {
      if (name === "claim_incomplete_account_warning" || name === "claim_due_incomplete_account_cleanup") {
        return { data: true, error: null };
      }
      throw new Error(`Unexpected RPC ${name}`);
    }),
    from: vi.fn((table: string) => ({
      select: () => new FakeQuery(table, "select"),
      update: (values: Record<string, unknown>) => new FakeQuery(table, "update").update(values),
      insert: (values: Record<string, unknown>) => new FakeQuery(table, "insert").insert(values),
    })),
    auth: { admin: { deleteUser: vi.fn(async (_userId: string): Promise<{ error: { message: string } | null }> => {
      mocks.operations.push({ table: "auth.users", action: "delete" });
      return { error: null };
    }) } },
  };
  mocks.createClient.mockReturnValue(client);
  return client;
}

function profile(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    full_name: `Test ${id}`,
    email: `${id}@example.test`,
    requested_role: "wasit",
    kabupaten_kota_id: null,
    registration_status: "approved",
    is_profile_complete: false,
    created_at: "2027-01-01T00:00:00.000Z",
    incomplete_warned_at: "2026-12-24T00:00:00.000Z",
    incomplete_cleanup_after: "2026-12-31T00:00:00.000Z",
    ...overrides,
  };
}

function request(options: { method?: string; token?: string; body?: unknown } = {}) {
  const headers = new Headers();
  if (options.token) headers.set("Authorization", `Bearer ${options.token}`);
  return new Request("https://afpsulsel.com/api/public/incomplete-accounts-cleanup", {
    method: options.method ?? "POST",
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
}

describe("incomplete account cleanup endpoint", () => {
  beforeEach(() => {
    vi.stubEnv("INCOMPLETE_CLEANUP_CRON_SECRET", "test-cron-secret");
    vi.stubEnv("SUPABASE_URL", "https://supabase.example.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");
    mocks.profiles = [];
    mocks.warningProfiles = [];
    mocks.dueProfiles = [];
    mocks.roles = [];
    mocks.operations.length = 0;
    mocks.hasOperationalHistory.mockReset();
    mocks.removeRegistrationDocuments.mockReset();
    mocks.removeRegistrationDocuments.mockResolvedValue(0);
    mocks.getProvider.mockReset();
    mocks.getProvider.mockResolvedValue("onegate");
    mocks.sendWhatsApp.mockReset();
    mocks.sendWhatsApp.mockResolvedValue({ ok: true, provider: "onegate", messageId: "message-id", requestId: "request-id" });
    mocks.createClient.mockReset();
  });

  afterEach(() => vi.unstubAllEnvs());

  it("rejects methods other than POST and malformed request bodies", async () => {
    const response = await handler(request({ method: "GET" }));
    expect(response.status).toBe(405);

    const invalidBody = new Request("https://afpsulsel.com/api/public/incomplete-accounts-cleanup", {
      method: "POST",
      headers: { Authorization: "Bearer test-cron-secret" },
      body: "{invalid",
    });
    expect((await handler(invalidBody)).status).toBe(400);
  });

  it("requires a configured cron secret and rejects a wrong bearer token", async () => {
    vi.stubEnv("INCOMPLETE_CLEANUP_CRON_SECRET", "");
    expect((await handler(request())).status).toBe(500);
    vi.stubEnv("INCOMPLETE_CLEANUP_CRON_SECRET", "test-cron-secret");
    expect((await handler(request({ token: "wrong-secret" }))).status).toBe(401);
  });

  it("dry-run reports only eligible IDs and performs no writes", async () => {
    makeClient();
    const warning = profile("warning-user", { incomplete_warned_at: null, incomplete_cleanup_after: null });
    const due = profile("due-user");
    const privileged = profile("admin-user", { incomplete_warned_at: null, incomplete_cleanup_after: null });
    mocks.warningProfiles = [warning, privileged];
    mocks.dueProfiles = [due];
    mocks.roles = [{ user_id: "admin-user", role: "admin_provinsi" }];
    mocks.profiles = [warning, due, privileged];

    const response = await handler(request({ token: "test-cron-secret", body: { dryRun: true, batchSize: 500 } }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ dryRun: true, warned: 0, deleted: 0, deactivated: 0 });
    expect(body.candidates.warningUserIds).toEqual(["warning-user"]);
    expect(body.candidates.cleanupUserIds).toEqual(["due-user"]);
    expect(mocks.operations).toEqual([]);
  });

  it("schedules a seven-day cleanup only after a warning is delivered", async () => {
    makeClient();
    const warning = profile("warning-user", { incomplete_warned_at: null, incomplete_cleanup_after: null });
    mocks.warningProfiles = [warning];
    mocks.profiles = [warning];

    const response = await handler(request({ token: "test-cron-secret" }));
    const body = await response.json();
    const scheduled = mocks.operations.find((operation) => operation.table === "profiles" && operation.values?.incomplete_cleanup_status === "warned");

    expect(body.warned).toBe(1);
    expect(mocks.sendWhatsApp).toHaveBeenCalledWith("onegate", expect.objectContaining({ text: expect.stringContaining("dapat dihapus otomatis") }));
    expect(scheduled?.values?.incomplete_warned_at).toBeTruthy();
    expect(new Date(String(scheduled?.values?.incomplete_cleanup_after)).getTime() - Date.now()).toBeGreaterThan(6.9 * 86_400_000);
  });

  it("deactivates an overdue account with operational history instead of deleting it", async () => {
    const due = profile("history-user");
    makeClient();
    mocks.dueProfiles = [due];
    mocks.profiles = [due];
    mocks.hasOperationalHistory.mockResolvedValue(true);

    const response = await handler(request({ token: "test-cron-secret" }));
    const body = await response.json();

    expect(body).toMatchObject({ deactivated: 1, deleted: 0 });
    expect(mocks.operations.some((operation) => operation.table === "auth.users" && operation.action === "delete")).toBe(false);
    expect(mocks.operations).toContainEqual(expect.objectContaining({
      table: "profiles",
      action: "update",
      values: expect.objectContaining({ is_active: false, incomplete_cleanup_status: "deactivated", incomplete_cleanup_after: null }),
    }));
  });

  it("deletes Auth before removing private documents and writes audit first", async () => {
    const due = profile("clean-user");
    const client = makeClient();
    mocks.dueProfiles = [due];
    mocks.profiles = [due];
    mocks.hasOperationalHistory.mockResolvedValue(false);
    mocks.removeRegistrationDocuments.mockImplementation(async () => {
      mocks.operations.push({ table: "storage", action: "remove" });
      return 2;
    });

    const response = await handler(request({ token: "test-cron-secret" }));
    const body = await response.json();
    const order = mocks.operations.map((operation) => `${operation.table}:${operation.action}`);

    expect(body).toMatchObject({ deleted: 1, failed: 0 });
    expect(mocks.removeRegistrationDocuments).toHaveBeenCalledWith(client, "clean-user");
    expect(order.indexOf("account_cleanup_audit_logs:insert")).toBeLessThan(order.indexOf("auth.users:delete"));
    expect(order.indexOf("auth.users:delete")).toBeLessThan(order.indexOf("storage:remove"));
  });

  it("keeps registration documents when Auth account deletion fails", async () => {
    const due = profile("auth-delete-failure-user");
    const client = makeClient();
    client.auth.admin.deleteUser.mockResolvedValue({ error: { message: "delete failed" } });
    mocks.dueProfiles = [due];
    mocks.profiles = [due];
    mocks.hasOperationalHistory.mockResolvedValue(false);

    const response = await handler(request({ token: "test-cron-secret" }));
    const body = await response.json();

    expect(body).toMatchObject({ deleted: 0, failed: 1 });
    expect(mocks.removeRegistrationDocuments).not.toHaveBeenCalled();
  });
});