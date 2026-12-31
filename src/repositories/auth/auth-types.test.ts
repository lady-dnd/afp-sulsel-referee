import { describe, expect, it } from "vitest";
import { APP_ROLES, isAppRole } from "./auth-types";

describe("Application role contract", () => {
  it("accepts the baseline and additive coach, observer, and player roles", () => {
    expect(APP_ROLES).toEqual([
      "super_admin",
      "admin_provinsi",
      "admin_kab_kota",
      "panitia",
      "wasit",
      "evaluator",
      "manajer_klub",
      "official_sekolah",
      "pelatih",
      "pemantau",
      "pemain",
    ]);
  });

  it("does not accept stale or fabricated roles", () => {
    expect(isAppRole("admin")).toBe(false);
    expect(isAppRole("referee")).toBe(false);
    expect(isAppRole("organization_admin")).toBe(false);
    expect(isAppRole("wasit")).toBe(true);
  });
});
