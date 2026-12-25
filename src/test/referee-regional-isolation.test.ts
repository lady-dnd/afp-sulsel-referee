import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  getEffectiveRefereeRegion,
  isRefereeRegionLocked,
} from "@/lib/refereeRegionAccess";

const migration = readFileSync(
  `${process.cwd()}/database/migrations/0048_enforce_referee_regional_isolation_and_rls.sql`,
  "utf8",
);
const refereesRoute = readFileSync(
  `${process.cwd()}/src/routes/referees.index.tsx`,
  "utf8",
);

describe("referee regional isolation migration contract", () => {
  it("locks an AFK caller to their own region and returns no rows for an override", () => {
    expect(migration).toMatch(/v_is_admin_kab_kota AND NOT v_is_admin_provinsi/);
    expect(migration).toMatch(/v_effective_region := public\.get_user_kabupaten_kota\(v_actor_id\)/);
    expect(migration).toMatch(/_kabupaten_kota_id <> v_effective_region/);
    expect(migration).toMatch(/OR p\.kabupaten_kota_id = v_effective_region/);
  });

  it("limits directory RPC access to regional and provincial admins", () => {
    expect(migration).toMatch(/IF NOT v_is_admin_provinsi AND NOT v_is_admin_kab_kota THEN\s+RETURN;\s+END IF;/);
    expect(migration).toMatch(/IF NOT v_is_admin_provinsi AND NOT v_is_admin_kab_kota THEN\s+RETURN 0;\s+END IF;/);
    expect(migration).toContain("FROM PUBLIC, anon");
    expect(migration).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.(get_referees|count_referees)[^;]* TO anon/);
  });

  it("allows province admins to choose any region and keeps public data on the safe RPC", () => {
    expect(migration).toMatch(/ELSIF v_is_admin_provinsi THEN\s+v_effective_region := _kabupaten_kota_id/);
    expect(migration).toMatch(/OR v_is_admin_kab_kota OR p\.is_active IS TRUE/);
    expect(migration).toContain("p.deleted_at IS NULL");
  });

  it("makes is_same_region symmetric for both argument orders", () => {
    expect(migration).toMatch(/\(id = _user_id AND kabupaten_kota_id = _kabupaten_kota_id\)[\s\S]*OR \(id = _kabupaten_kota_id AND kabupaten_kota_id = _user_id\)/);
  });

  it("removes broad profile and card policies and adds scoped card checks", () => {
    expect(migration).toContain('DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles');
    expect(migration).toContain('DROP POLICY IF EXISTS "Public can view referee profiles" ON public.profiles');
    expect(migration).toContain('DROP POLICY IF EXISTS "Admins can view all cards" ON public.referee_cards');
    expect(migration).toMatch(/Admin kab_kota can manage cards in their region[\s\S]*?WITH CHECK \([\s\S]*?p\.kabupaten_kota_id = public\.get_user_kabupaten_kota\(auth\.uid\(\)\)/);
    expect(migration).toMatch(/Referees can view their own card[\s\S]*?USING \(auth\.uid\(\) = referee_id\)/);
  });

  it("prevents pure AFK admins from moving their own profile to another region", () => {
    expect(migration).toMatch(/Users can update their own profile[\s\S]*?NOT public\.has_role\(auth\.uid\(\), 'admin_kab_kota'::public\.app_role\)[\s\S]*?OR kabupaten_kota_id = public\.get_user_kabupaten_kota\(auth\.uid\(\)\)/);
  });
});

describe("referee directory AFK region lock", () => {
  it("locks a pure AFK role and keeps provincial admins unrestricted", () => {
    expect(isRefereeRegionLocked(true, false)).toBe(true);
    expect(isRefereeRegionLocked(true, true)).toBe(false);
    expect(isRefereeRegionLocked(false, true)).toBe(false);
  });

  it("forces the user's region while locked and honors selected filters otherwise", () => {
    expect(getEffectiveRefereeRegion(true, "makassar-id", "gowa-id")).toBe("makassar-id");
    expect(getEffectiveRefereeRegion(false, "makassar-id", "gowa-id")).toBe("gowa-id");
    expect(getEffectiveRefereeRegion(false, "makassar-id", "")).toBeUndefined();
  });

  it("disables the region selector and displays the locked-region badge", () => {
    expect(refereesRoute).toMatch(/disabled={isAfkOnly}/);
    expect(refereesRoute).toContain("Wilayah Terkunci: AFK");
    expect(refereesRoute).toMatch(/!isAfkOnly && <SelectItem value="all">Semua Kab\/Kota<\/SelectItem>/);
  });
});