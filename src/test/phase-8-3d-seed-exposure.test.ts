import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { handler } from "@/server/edge/seed-database";

const root = process.cwd();
const pageSource = readFileSync(`${root}/src/routes/export.tsx`, "utf8");
const seedHookSource = readFileSync(`${root}/src/hooks/useSeedDatabase.ts`, "utf8");

describe("F-007 production seed-data exposure contract", () => {
  it("F007-001 protects the export route for Admin Provinsi only", () => {
    expect(pageSource).toContain('createFileRoute("/export")');
    expect(pageSource).toContain('requireRole="admin_provinsi"');
  });

  it("F007-002 keeps direct export-page access free of seed invocation", () => {
    expect(pageSource).not.toMatch(/useSeedDatabase|seedDatabase|seed-database|Generate Seed Data/);
  });

  it("F007-003 excludes the seed hook from the production page dependency path", () => {
    expect(pageSource).not.toContain("useSeedDatabase");
    expect(pageSource).not.toContain("@/hooks/useSeedDatabase");
  });

  it("F007-004 preserves legitimate export and import functionality", () => {
    expect(pageSource).toContain("useExportDatabase");
    expect(pageSource).toContain("useImportDatabase");
    expect(pageSource).toContain('value="export"');
    expect(pageSource).toContain('value="import"');
  });

  it("F007-005 leaves seed generation isolated from normal production page flow", () => {
    expect(pageSource).not.toContain("SEED_DATA_SUMMARY");
    expect(pageSource).not.toContain("Generate Data Testing");
    expect(seedHookSource).toContain("seed-database");
  });

  it("rejects direct server task calls in production before authorization or database access", async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";

    try {
      const response = await handler(new Request("http://localhost", { method: "POST" }));

      expect(response.status).toBe(404);
      await expect(response.json()).resolves.toEqual({
        error: "Seed task is only available in development or test",
      });
    } finally {
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNodeEnv;
    }
  });

  it("fails closed when the runtime environment is not explicitly local or test", async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    delete process.env.NODE_ENV;

    try {
      const response = await handler(new Request("http://localhost", { method: "POST" }));

      expect(response.status).toBe(404);
    } finally {
      if (previousNodeEnv !== undefined) process.env.NODE_ENV = previousNodeEnv;
    }
  });
});
