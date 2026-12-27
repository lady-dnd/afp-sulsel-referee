import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, "utf8");

describe("final organization participant implementation", () => {
  it("locks all four verified identity fields while allowing pending identity edits", () => {
    const migration = read("database/migrations/0066_player_identity_corrections_and_participant_discovery.sql");
    expect(migration).toContain("NEW.birth_place IS DISTINCT FROM OLD.birth_place");
    expect(migration).toContain("Verified player identity fields are locked");
    expect(migration).toContain("pending players may edit all identity fields");
  });

  it("provides correction review and competition filtering", () => {
    const migration = read("database/migrations/0066_player_identity_corrections_and_participant_discovery.sql");
    expect(migration).toContain("submit_player_identity_correction_rpc");
    expect(migration).toContain("review_player_identity_correction_rpc");
    expect(migration).toContain("team_row.event_id = event_row.id");
    expect(migration).toContain("event_row.created_by IS DISTINCT FROM v_actor");
  });

  it("adds team and competition participant fields", () => {
    const migration = read("database/migrations/0066_player_identity_corrections_and_participant_discovery.sql");
    expect(migration).toContain("event_status text");
    expect(migration).toContain("group_name text");
    expect(migration).toContain("is_registered boolean");
  });

  it("uses a dedicated participant event view and read-only standings tabs", () => {
    const eventsRoute = read("src/routes/events.index.tsx");
    const standingsRoute = read("src/routes/events.$id.standings.tsx");
    expect(eventsRoute).toContain("manajer_klub");
    expect(eventsRoute).toContain("official_sekolah");
    expect(standingsRoute).toContain("Jadwal Tim");
    expect(standingsRoute).toContain("Bagan / Bracket");
  });
});
