import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const refereeEventsRoute = readFileSync(`${root}/src/routes/referee.events.tsx`, "utf8");
const eventDetailRoute = readFileSync(`${root}/src/routes/events.$id.index.tsx`, "utf8");

describe("referee match sheet operations and access", () => {
  it("provides quick access to matches tab for confirmed assignments in referee events", () => {
    expect(refereeEventsRoute).toContain("?tab=matches");
    expect(refereeEventsRoute).toContain("Jadwal & Lembar Pertandingan");
  });

  it("supports controlled or deep-linked tab switching in event details", () => {
    expect(eventDetailRoute).toMatch(/<Tabs\s+value=\{activeTab\}\s+onValueChange=\{setActiveTab\}/);
    expect(eventDetailRoute).toContain('TabsTrigger value="matches"');
  });
});