import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  canManageUser,
  filterUsers,
  getUserRoleSyncDelta,
  type User,
} from "@/hooks/useUsers";
import type { AppRole } from "@/contexts/AuthContext";

const multiRoleUser: User = {
  id: "user-1",
  full_name: "Referee Administrator",
  kabupaten_kota_id: "region-1",
  is_profile_complete: true,
  created_at: null,
  role: "admin_kab_kota",
  roles: ["admin_kab_kota", "wasit"],
  kabupaten_kota: { id: "region-1", name: "Makassar" },
};

const roleFilters = (role: AppRole) => ({
  role,
  kabupatenKotaId: null,
  searchQuery: undefined,
});

describe("multi-role user management", () => {
  it("matches users by any assigned role, not only the primary role", () => {
    expect(filterUsers([multiRoleUser], roleFilters("wasit"))).toEqual([multiRoleUser]);
  });

  it("excludes users that do not have the requested role", () => {
    expect(filterUsers([multiRoleUser], roleFilters("panitia"))).toEqual([]);
  });

  it("calculates added and removed roles for synchronization", () => {
    expect(
      getUserRoleSyncDelta(
        ["admin_kab_kota", "wasit"],
        ["admin_kab_kota", "panitia"],
      ),
    ).toEqual({ toAdd: ["panitia"], toRemove: ["wasit"] });
  });

  it("prevents regional admins from managing province admins or out-of-region users", () => {
    expect(
      canManageUser(
        { ...multiRoleUser, roles: ["admin_kab_kota", "admin_provinsi"] },
        true,
        "region-1",
      ),
    ).toBe(false);
    expect(canManageUser({ ...multiRoleUser, kabupaten_kota_id: "region-2" }, true, "region-1")).toBe(false);
    expect(canManageUser(multiRoleUser, true, "region-1")).toBe(true);
    expect(
      canManageUser({ ...multiRoleUser, roles: ["super_admin", "wasit"] }, true, "region-1"),
    ).toBe(false);
  });

  it("keeps the password-reset task aligned with the users route administrator roles", () => {
    const resetTask = readFileSync(
      `${process.cwd()}/src/server/edge/reset-user-password.ts`,
      "utf8",
    );
    expect(resetTask).toContain('["admin_provinsi", "super_admin"]');
  });
});
