import { describe, expect, it } from "vitest";
import { validateImportPayload } from "@/server/edge/import-database";

describe("database import request validation", () => {
  it("sanitizes non-importable columns and accepts dry-run requests", () => {
    expect(
      validateImportPayload({
        data: [
          {
            table: "profiles",
            records: [{ id: "profile-1", full_name: "Test", email: "private@example.test" }],
          },
        ],
        conflictStrategy: "update",
        dryRun: true,
      }),
    ).toEqual({
      data: [
        {
          table: "profiles",
          records: [{ id: "profile-1", full_name: "Test" }],
          ignoredColumns: ["email"],
        },
      ],
      format: "json",
      conflictStrategy: "update",
      dryRun: true,
    });
  });

  it("rejects unknown tables, malformed records, invalid strategies, and excessive row counts", () => {
    expect(() => validateImportPayload({ data: [{ table: "user_roles", records: [] }] })).toThrow(
      "tidak diizinkan",
    );
    expect(() =>
      validateImportPayload({ data: [{ table: "events", records: ["invalid"] }] }),
    ).toThrow("harus berupa object");
    expect(() => validateImportPayload({ data: [{ table: "events", records: [{}] }] })).toThrow(
      "tidak memiliki kolom yang dapat diimport",
    );
    expect(() =>
      validateImportPayload({
        data: [{ table: "events", records: [] }],
        conflictStrategy: "replace",
      }),
    ).toThrow("Strategi konflik tidak valid");
    expect(() =>
      validateImportPayload({
        data: [
          { table: "events", records: Array.from({ length: 10001 }, () => ({ id: "event" })) },
        ],
      }),
    ).toThrow("dibatasi hingga");
  });
});
