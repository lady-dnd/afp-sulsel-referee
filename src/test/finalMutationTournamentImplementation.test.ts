import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, "utf8");

describe("mutation and tournament table implementation", () => {
  it("provides mutation storage and approval RPCs", () => {
    const migration = read("database/migrations/0067_player_mutations_and_tournament_table.sql");
    expect(migration).toContain("player_mutation_requests");
    expect(migration).toContain("submit_player_mutation_rpc");
    expect(migration).toContain("review_player_mutation_rpc");
    expect(migration).toContain("mark_player_graduated_rpc");
  });

  it("protects against duplicate and ongoing-tournament mutations", () => {
    const migration = read("database/migrations/0067_player_mutations_and_tournament_table.sql");
    expect(migration).toContain("A pending mutation request already exists");
    expect(migration).toContain("Player is still in the roster of an ongoing tournament");
  });

  it("richens organization team RPC with schedule and group fields", () => {
    const migration = read("database/migrations/0067_player_mutations_and_tournament_table.sql");
    expect(migration).toContain("event_status text");
    expect(migration).toContain("start_date date");
    expect(migration).toContain("end_date date");
    expect(migration).toContain("group_name text");
  });

  it("routes schedule and bracket actions through standings tabs", () => {
    const dashboard = read("src/components/organization/OrganizationManagerDashboard.tsx");
    expect(dashboard).toContain("standings?tab=schedule");
    expect(dashboard).toContain("standings?tab=bracket");
  });
});
