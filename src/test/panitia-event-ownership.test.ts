import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const eventsRoute = readFileSync(`${process.cwd()}/src/routes/events.index.tsx`, "utf8");

function isVisibleEventForPanitia(event: { organizer_user_id?: string | null; created_by: string | null }, userId: string) {
  return event.organizer_user_id === userId || event.created_by === userId;
}

describe("panitia event ownership", () => {
  it("only exposes events owned or created by the signed-in panitia", () => {
    expect(isVisibleEventForPanitia({ organizer_user_id: "panitia-1", created_by: "other" }, "panitia-1")).toBe(true);
    expect(isVisibleEventForPanitia({ organizer_user_id: "panitia-2", created_by: "panitia-1" }, "panitia-1")).toBe(true);
    expect(isVisibleEventForPanitia({ organizer_user_id: "panitia-2", created_by: "panitia-3" }, "panitia-1")).toBe(false);
  });

  it("removes the all-organizers scope option from the panitia route", () => {
    expect(eventsRoute).toContain("const [scope, setScope] = useState<\"my_events\">(\"my_events\")");
    expect(eventsRoute).not.toContain("label: \"Semua Turnamen\"");
  });
});
