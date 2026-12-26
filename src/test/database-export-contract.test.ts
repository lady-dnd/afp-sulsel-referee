import { describe, expect, it } from "vitest";
import { collectPaginatedRows, parseExportOptions } from "@/server/edge/export-database";
import { parseRecordsFromCsv, serializeRecordsToCsv } from "@/lib/database-csv";

describe("database export request contract", () => {
  it("preserves table, format, and date selections", () => {
    expect(
      parseExportOptions({
        tables: ["events", "profiles"],
        format: "csv",
        start_date: "2026-01-02",
        end_date: "2026-01-31",
      }),
    ).toEqual({
      tables: ["events", "profiles"],
      format: "csv",
      startDate: "2026-01-02",
      endDate: "2026-01-31",
    });
  });

  it("rejects invalid table, format, and date selections", () => {
    expect(() => parseExportOptions({ tables: ["users"] })).toThrow(
      "Daftar tabel export tidak valid",
    );
    expect(() => parseExportOptions({ tables: ["events"], format: "xml" })).toThrow(
      "Format export tidak valid",
    );
    expect(() => parseExportOptions({ tables: ["events"], start_date: "2026-02-31" })).toThrow(
      "Rentang tanggal export tidak valid",
    );
    expect(() =>
      parseExportOptions({ tables: ["events"], start_date: "2026-02-01", end_date: "2026-01-31" }),
    ).toThrow("Tanggal awal melebihi tanggal akhir");
  });

  it("collects all pages and reports when the configured cap truncates output", async () => {
    const fetchPage = async (offset: number, limit: number) =>
      Array.from({ length: Math.min(limit, Math.max(0, 5 - offset)) }, (_, index) => ({
        id: offset + index,
      }));

    await expect(collectPaginatedRows(fetchPage, 2, 10)).resolves.toEqual({
      rows: [{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }],
      truncated: false,
    });
    await expect(collectPaginatedRows(fetchPage, 2, 4)).resolves.toEqual({
      rows: [{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }],
      truncated: true,
    });
  });

  it("round-trips CSV fields without losing quoting, newlines, Unicode, or value types", () => {
    const records = [
      {
        text: 'koma, kutip "dan"\nbaris kedua 東京',
        empty: "",
        nil: null,
        count: 7,
        enabled: true,
        details: { label: "nilai, berstruktur" },
        formula: "=1+1",
      },
    ];

    const csv = serializeRecordsToCsv(records);
    expect(parseRecordsFromCsv(csv)).toEqual(records);
    expect(csv).toContain('"json:""=1+1"""');
  });

  it("continues to read CSV files produced before the typed format", () => {
    expect(parseRecordsFromCsv('name,empty\r\n"Nama, Lama",\r\n')).toEqual([
      { name: "Nama, Lama", empty: null },
    ]);
  });
});
