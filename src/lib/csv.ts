const FORMULA_PREFIX_RE = /^[\t\r\n ]*(?:[=+@\t\r]|-(?!$))/;

/**
 * Escapes a value for safe CSV export and neutralizes spreadsheet formula prefixes
 * (=, +, -, @, tab, carriage return) to prevent CSV formula injection.
 */
export function escapeCsvCell(value: unknown, emptyFallback = "-"): string {
  if (value === null || value === undefined) {
    return `"${emptyFallback}"`;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  const raw = String(value);
  const neutralized = FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}