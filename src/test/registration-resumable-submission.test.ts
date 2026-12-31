import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const migrationPath = resolve(process.cwd(), "database/migrations/202612312100_registration_resumable_submission.sql");

describe("resumable account registration submission", () => {
  it("keeps draft payload updates resumable", () => {
    const migration = readFileSync(migrationPath, "utf8");
    expect(migration).toContain("payload = EXCLUDED.payload");
    expect(migration).toContain("IN ('draft', 'needs_revision')");
  });

  it("makes duplicate submit a no-op after submission", () => {
    const migration = readFileSync(migrationPath, "utf8");
    expect(migration).toContain("v_submission.status = 'submitted'");
    expect(migration).toContain("v_profile.registration_review_status = 'submitted'");
    expect(migration).toContain("RETURN true;");
  });

  it("keeps final database updates in one migration transaction", () => {
    const migration = readFileSync(migrationPath, "utf8");
    expect(migration.startsWith("BEGIN;")).toBe(true);
    expect(migration.trim().endsWith("COMMIT;")).toBe(true);
  });
});
