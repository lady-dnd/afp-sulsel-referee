import Papa from "papaparse";

export function serializeRecordsToCsv(records: Record<string, unknown>[]): string {
  if (records.length === 0) return "";

  const fields = Object.keys(records[0]);
  const data = records.map((record) =>
    fields.map((field) => `json:${JSON.stringify(record[field] ?? null) ?? "null"}`),
  );

  return Papa.unparse({ fields, data }, { escapeFormulae: true, newline: "\r\n" });
}

export function parseRecordsFromCsv(content: string): Record<string, unknown>[] {
  if (!content.trim()) return [];

  const result = Papa.parse<Record<string, string>>(content, {
    header: true,
    skipEmptyLines: "greedy",
    dynamicTyping: false,
  });
  if (result.errors.length > 0) throw new Error(`CSV tidak valid: ${result.errors[0].message}`);

  return result.data.map((record) =>
    Object.fromEntries(
      Object.entries(record).map(([field, value]) => {
        if (!value.startsWith("json:")) return [field, value === "" ? null : value];
        try {
          return [field, JSON.parse(value.slice("json:".length)) as unknown];
        } catch {
          throw new Error(`Nilai CSV untuk kolom ${field} bukan nilai JSON yang valid`);
        }
      }),
    ),
  );
}
