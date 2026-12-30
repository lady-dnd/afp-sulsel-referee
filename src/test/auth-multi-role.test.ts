import { act, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { getDefaultRouteForRole, getRoleLabel } from "@/lib/roleLabels";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  findByUserId: vi.fn(),
  findRolesByUserId: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/authAudit", () => ({ logAuthAudit: vi.fn(), logAuthEvent: vi.fn() }));
vi.mock("@/repositories/auth/supabase-auth-repository", () => ({
  SupabaseAuthRepository: class {
    getSession = mocks.getSession;
    onAuthStateChange = mocks.onAuthStateChange;
    signInWithPassword = mocks.signInWithPassword;
    signOut = mocks.signOut;
  },
}));
vi.mock("@/repositories/auth/user-profile-repository", () => ({
  SupabaseUserProfileRepository: class {
    findByUserId = mocks.findByUserId;
  },
}));
vi.mock("@/repositories/auth/user-role-repository", () => ({
  SupabaseUserRoleRepository: class {
    findRolesByUserId = mocks.findRolesByUserId;
  },
}));

function AuthProbe() {
  const { activeRole, isAdmin, isAdminProvinsi, switchRole } = useAuth();

  return createElement(
    "div",
    null,
    createElement("output", { "data-testid": "active-role" }, activeRole ?? "none"),
    createElement("output", { "data-testid": "is-admin" }, String(isAdmin())),
    createElement("output", { "data-testid": "is-admin-provinsi" }, String(isAdminProvinsi())),
    createElement("button", { onClick: () => switchRole("wasit") }, "Switch to wasit"),
    createElement("button", { onClick: () => switchRole("admin_provinsi") }, "Switch to admin provinsi"),
  );
}

function renderAuthProvider() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(AuthProvider, null, createElement(AuthProbe)),
    ),
  );
}

describe("multi-role authentication state", () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.getSession.mockResolvedValue({
      session: {
        user: { id: "multi-role-user" },
      } as Session,
      error: null,
    });
    mocks.onAuthStateChange.mockReturnValue({ unsubscribe: vi.fn() });
    mocks.signInWithPassword.mockResolvedValue({ user: null, session: null, error: null });
    mocks.signOut.mockResolvedValue(null);
    mocks.findByUserId.mockResolvedValue({
      profile: {
        id: "multi-role-user",
        full_name: "Test User",
        is_profile_complete: true,
        kabupaten_kota_id: null,
        registration_status: "approved",
        requested_role: null,
      },
      error: null,
    });
    mocks.findRolesByUserId.mockResolvedValue({
      roles: ["admin_provinsi", "admin_kab_kota", "wasit"],
      error: null,
    });
  });

  it("maps role labels and default routes", () => {
    expect(getDefaultRouteForRole("wasit")).toBe("/referee");
    expect(getDefaultRouteForRole("panitia")).toBe("/organizer-dashboard");
    expect(getDefaultRouteForRole("evaluator")).toBe("/evaluations");
    expect(getDefaultRouteForRole("admin_provinsi")).toBe("/dashboard");
    expect(getDefaultRouteForRole("admin_kab_kota")).toBe("/dashboard");
    expect(getRoleLabel("admin_kab_kota")).toBe("Admin Kab/Kota");
    expect(getRoleLabel("wasit")).toBe("Wasit Futsal");
    expect(getRoleLabel(null)).toBe("Pengguna");
  });

  it("restores a saved role only when the user owns it", async () => {
    localStorage.setItem("afp_active_role_multi-role-user", "wasit");
    const { unmount } = renderAuthProvider();

    await waitFor(() => expect(screen.getByTestId("active-role")).toHaveTextContent("wasit"));
    unmount();

    localStorage.setItem("afp_active_role_multi-role-user", "unrecognized_role");
    renderAuthProvider();

    await waitFor(() => expect(screen.getByTestId("active-role")).toHaveTextContent("admin_provinsi"));
  });

  it("updates admin access checks when the active role changes", async () => {
    renderAuthProvider();

    await waitFor(() => expect(screen.getByTestId("is-admin-provinsi")).toHaveTextContent("true"));
    expect(screen.getByTestId("is-admin")).toHaveTextContent("true");

    await act(async () => screen.getByRole("button", { name: "Switch to wasit" }).click());

    expect(screen.getByTestId("active-role")).toHaveTextContent("wasit");
    expect(screen.getByTestId("is-admin")).toHaveTextContent("false");
    expect(screen.getByTestId("is-admin-provinsi")).toHaveTextContent("false");
    expect(localStorage.getItem("afp_active_role_multi-role-user")).toBe("wasit");

    await act(async () => screen.getByRole("button", { name: "Switch to admin provinsi" }).click());

    expect(screen.getByTestId("is-admin")).toHaveTextContent("true");
    expect(screen.getByTestId("is-admin-provinsi")).toHaveTextContent("true");
  });
});