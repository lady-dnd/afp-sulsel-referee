import { describe, expect, it, vi } from "vitest";
import {
  fetchAllActiveReferees,
  matchesRefereeRegionFilter,
  partitionActiveAssignmentRefereeIds,
  UNASSIGNED_REGION_FILTER,
  type ActiveRefereeRpcRow,
} from "@/lib/fetchAllActiveReferees";

function referee(id: string, kabupatenKotaId: string | null = "region-1"): ActiveRefereeRpcRow {
  return {
    id,
    full_name: `Wasit ${id}`,
    license_level: "NASIONAL",
    profile_photo_url: null,
    is_active: true,
    kabupaten_kota_id: kabupatenKotaId,
    kabupaten_kota_name: kabupatenKotaId ? `Daerah ${kabupatenKotaId}` : null,
  };
}

describe("fetchAllActiveReferees", () => {
  it("stops after the first page for fewer than 500 referees", async () => {
    const fetchPage = vi.fn(async () => ({ data: [referee("1")], error: null }));
    const result = await fetchAllActiveReferees({ fetchPage });
    expect(result).toHaveLength(1);
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(fetchPage).toHaveBeenCalledWith({
      _is_active: true,
      _kabupaten_kota_id: undefined,
      _limit: 500,
      _offset: 0,
    });
  });

  it("stops when exactly 500 referees are followed by an empty page", async () => {
    const first = Array.from({ length: 500 }, (_, index) => referee(String(index)));
    const fetchPage = vi.fn(async (args: { _offset: number }) => ({
      data: args._offset === 0 ? first : [],
      error: null,
    }));
    const result = await fetchAllActiveReferees({ fetchPage });
    expect(result).toHaveLength(500);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it("fetches 1200 referees at offsets 0, 500, and 1000", async () => {
    const fetchPage = vi.fn(async (args: { _offset: number; _limit: number }) => {
      const start = args._offset;
      const length = Math.min(args._limit, 1200 - start);
      return {
        data: length > 0 ? Array.from({ length }, (_, index) => referee(String(start + index))) : [],
        error: null,
      };
    });
    const result = await fetchAllActiveReferees({ fetchPage });
    expect(result).toHaveLength(1200);
    expect(fetchPage.mock.calls.map(([args]) => args._offset)).toEqual([0, 500, 1000]);
  });

  it("deduplicates duplicate IDs across pages", async () => {
    const fetchPage = vi.fn(async (args: { _offset: number }) => ({
      data: args._offset === 0
        ? Array.from({ length: 500 }, (_, index) => referee(String(index)))
        : [referee("499")],
      error: null,
    }));
    const result = await fetchAllActiveReferees({ fetchPage });
    expect(result).toHaveLength(500);
  });

  it("propagates a page error", async () => {
    const expectedError = new Error("RPC failed");
    await expect(fetchAllActiveReferees({
      fetchPage: async () => ({ data: null, error: expectedError }),
    })).rejects.toBe(expectedError);
  });

  it("stops at maxPages even when pages remain full", async () => {
    const fetchPage = vi.fn(async (args: { _offset: number }) => ({
      data: Array.from({ length: 500 }, (_, index) => referee(`${args._offset}-${index}`)),
      error: null,
    }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const result = await fetchAllActiveReferees({ maxPages: 2, fetchPage });
    expect(result).toHaveLength(1000);
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(
      "fetchAllActiveReferees reached the RPC page limit",
      expect.objectContaining({ maxPages: 2, rowLimit: 1000 }),
    );
    warn.mockRestore();
  });
});

describe("assignment candidate filters", () => {
  it("keeps declined and cancelled active assignments reassignable", () => {
    const result = partitionActiveAssignmentRefereeIds([
      { referee_id: "declined", status: "declined", deleted_at: null },
      { referee_id: "cancelled", status: "cancelled", deleted_at: null },
      { referee_id: "pending", status: "pending", deleted_at: null },
    ]);
    expect(result.assignedRefereeIds.has("pending")).toBe(true);
    expect(result.reassignRefereeIds.has("declined")).toBe(true);
    expect(result.reassignRefereeIds.has("cancelled")).toBe(true);
  });

  it("ignores soft-deleted assignment rows", () => {
    const result = partitionActiveAssignmentRefereeIds([
      { referee_id: "hidden", status: "pending", deleted_at: "2027-01-01T00:00:00Z" },
    ]);
    expect(result.assignedRefereeIds.size).toBe(0);
  });

  it("supports all, specific region, and unassigned region filters", () => {
    expect(matchesRefereeRegionFilter("region-1", "all")).toBe(true);
    expect(matchesRefereeRegionFilter("region-1", "region-1")).toBe(true);
    expect(matchesRefereeRegionFilter("region-2", "region-1")).toBe(false);
    expect(matchesRefereeRegionFilter(null, UNASSIGNED_REGION_FILTER)).toBe(true);
    expect(matchesRefereeRegionFilter("region-1", UNASSIGNED_REGION_FILTER)).toBe(false);
  });
});
