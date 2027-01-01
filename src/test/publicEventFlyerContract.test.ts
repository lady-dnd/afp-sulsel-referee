import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getPublicEventFlyerUrl } from "@/hooks/usePublicEvents";
import { validateEventFlyer } from "@/lib/eventFlyer";

const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, "utf8");

describe("public event flyer hybrid", () => {
  it("accepts only supported image types up to 10 MB", () => {
    expect(validateEventFlyer(new File(["jpg"], "flyer.jpg", { type: "image/jpeg" }))).toBeNull();
    expect(validateEventFlyer(new File(["png"], "flyer.png", { type: "image/png" }))).toBeNull();
    expect(validateEventFlyer(new File(["webp"], "flyer.webp", { type: "image/webp" }))).toBeNull();
    expect(validateEventFlyer(new File(["pdf"], "flyer.pdf", { type: "application/pdf" }))).toContain("JPG, PNG, atau WebP");
    expect(validateEventFlyer(new File([new Uint8Array(10 * 1024 * 1024 + 1)], "large.jpg", { type: "image/jpeg" }))).toContain("10 MB");
  });

  it("returns the public flyer URL only when a flyer is available", () => {
    expect(getPublicEventFlyerUrl({ id: "00000000-0000-4000-8000-000000000201", flyer_path: null, has_flyer: false })).toBeNull();
    expect(getPublicEventFlyerUrl({ id: "00000000-0000-4000-8000-000000000201", flyer_path: "event/flyer v2.jpg", has_flyer: true })).toBe("/api/public/event-flyer/00000000-0000-4000-8000-000000000201?v=event%2Fflyer%20v2.jpg");
    expect(getPublicEventFlyerUrl({ id: "00000000-0000-4000-8000-000000000201", has_flyer: true })).toBe("/api/public/event-flyer/00000000-0000-4000-8000-000000000201");
  });

  it("exposes public flyers only for approved or completed events", () => {
    const route = read("src/routes/api/public/event-flyer.$.ts");
    expect(route).toContain('.in("status", ["DISETUJUI", "SELESAI"])');
    expect(route).not.toContain('"DIAJUKAN"');
    expect(route).toContain('"Vary": "Accept"');
  });

  it("keeps the admin assignment hook free of its old type suppression and dead import", () => {
    const hook = read("src/hooks/useAdminEventAssignments.ts");
    expect(hook).not.toContain("@ts-nocheck");
    expect(hook).not.toContain("useTransitionAssignmentStatus");
  });

  it("recognizes the four new canonical application roles", () => {
    const authorization = read("src/server/edge/_shared/authorization.ts");
    for (const role of ["manajer_klub", "official_sekolah", "pemantau", "pemain"]) {
      expect(authorization).toContain(`"${role}"`);
    }
  });

  it("keeps the rail on quick-view and public detail routes", () => {
    const rail = read("src/components/home/UpcomingEventsRail.tsx");
    expect(rail).toContain("setSelectedEvent(event)");
    expect(rail).toContain("/turnamen/${event.id}");
    expect(rail).not.toContain("to={`/events/${event.id}`}");
    expect(rail).toContain("#kalender-publik");
  });

  it("renders public tournament detail without ProtectedRoute", () => {
    const route = read("src/routes/turnamen.$id.tsx");
    expect(route).not.toContain("ProtectedRoute");
    expect(route).toContain("/events/${id}/register-team");
    expect(route).toContain("https://wa.me/?text=");
  });

  it("keeps public RPC fields safe and additive", () => {
    const migration = read("database/migrations/20270101040000_public_event_flyer_and_detail.sql");
    expect(migration).toContain("get_public_event_detail(p_event_id uuid)");
    expect(migration).toContain("public_description");
    expect(migration).toContain("flyer_path text");
    expect(migration).not.toContain("applicant_email");
    expect(migration).not.toContain("recommendation_token");
  });

  it("provides flyer upload, description, and preview in all organizer event flows", () => {
    const submission = read("src/routes/events.submit.tsx");
    const edit = read("src/routes/events.$id.edit.tsx");
    const detail = read("src/routes/events.$id.index.tsx");
    const fields = read("src/components/events/EventPublicInfoFields.tsx");
    for (const source of [submission, edit, detail]) {
      expect(source).toContain("EventPublicInfoFields");
      expect(source).toContain("uploadEventFlyer");
      expect(source).toContain("public_description");
    }
    expect(fields).toContain("URL.createObjectURL(file)");
    expect(edit).toContain("getPublicEventFlyerUrl(event)");
    expect(detail).toContain("getPublicEventFlyerUrl(event)");
  });
});
