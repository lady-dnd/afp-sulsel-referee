import { describe, expect, it } from "vitest";
import { runImportBatch, validateImportPayload } from "@/server/edge/import-database";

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

  it("continues after a record error and reports a partial import", async () => {
    const attemptedIds: string[] = [];
    const database = {
      from: (table: string) => ({
        upsert: async (record: { id?: string }) => {
          attemptedIds.push(`${table}:${record.id}`);
          return { error: record.id === "bad" ? new Error("constraint failed") : null };
        },
      }),
    };
    const payload = validateImportPayload({
      data: [{ table: "events", records: [
        { id: "first", name: "Event A" },
        { id: "bad", name: "Event B" },
        { id: "last", name: "Event C" },
      ] }],
      conflictStrategy: "update",
    });

    const result = await runImportBatch(
      database as never,
      payload.data,
      payload.conflictStrategy,
      payload.dryRun,
    );

    expect(attemptedIds).toEqual(["events:first", "events:bad", "events:last"]);
    expect(result).toMatchObject({ totalSuccess: 2, totalFailed: 1, totalSkipped: 0, partial: true });
    expect(result.results[0]?.errors).toEqual(["Record error: constraint failed"]);
  });
});
