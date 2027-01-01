import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getPublicEventFlyerUrl } from "@/hooks/usePublicEvents";
<<<<<<< Updated upstream
import { validateEventFlyer } from "@/lib/eventFlyer";
=======
>>>>>>> Stashed changes

const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, "utf8");

describe("public event flyer hybrid", () => {
<<<<<<< Updated upstream
  it("accepts only supported image types up to 10 MB", () => {
    expect(validateEventFlyer(new File(["jpg"], "flyer.jpg", { type: "image/jpeg" }))).toBeNull();
    expect(validateEventFlyer(new File(["png"], "flyer.png", { type: "image/png" }))).toBeNull();
    expect(validateEventFlyer(new File(["webp"], "flyer.webp", { type: "image/webp" }))).toBeNull();
    expect(validateEventFlyer(new File(["pdf"], "flyer.pdf", { type: "application/pdf" }))).toContain("JPG, PNG, atau WebP");
    expect(validateEventFlyer(new File([new Uint8Array(10 * 1024 * 1024 + 1)], "large.jpg", { type: "image/jpeg" }))).toContain("10 MB");
  });

=======
>>>>>>> Stashed changes
  it("returns the public flyer URL only when a flyer is available", () => {
    expect(getPublicEventFlyerUrl({ id: "00000000-0000-4000-8000-000000000201", flyer_path: null, has_flyer: false })).toBeNull();
    expect(getPublicEventFlyerUrl({ id: "00000000-0000-4000-8000-000000000201", flyer_path: "event/flyer.jpg", has_flyer: true })).toBe("/api/public/event-flyer/00000000-0000-4000-8000-000000000201");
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
<<<<<<< Updated upstream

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
=======
>>>>>>> Stashed changes
});
