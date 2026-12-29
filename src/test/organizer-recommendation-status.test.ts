import { describe, expect, it } from "vitest";
import { getRecommendationStatusMeta } from "@/routes/organizer-dashboard";

const baseEvent = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Test",
  date: "2026-12-30",
  status: "DIAJUKAN",
  created_at: "2026-12-30T00:00:00Z",
  updated_at: "2026-12-30T00:00:00Z",
} as any;

describe("organizer recommendation status", () => {
  it("returns waiting approval for unapproved events", () => {
    expect(getRecommendationStatusMeta(baseEvent).label).toBe("Menunggu Persetujuan");
  });

  it("returns waiting referee assignment for approved events without a token", () => {
    expect(getRecommendationStatusMeta({ ...baseEvent, status: "DISETUJUI", recommendation_status: "waiting_referee_assignment" }).label).toBe("Menunggu Penugasan Wasit");
  });

  it("returns issued when status or token indicates publication", () => {
    expect(getRecommendationStatusMeta({ ...baseEvent, status: "DISETUJUI", recommendation_status: "issued" }).label).toBe("Resmi Terbit");
    expect(getRecommendationStatusMeta({ ...baseEvent, recommendation_token: "token-123" }).canDownload).toBe(true);
  });
});
