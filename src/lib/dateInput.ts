import { format, isValid, parse, parseISO } from "date-fns";

export function parseDisplayDate(value: string): string | null {
  const parsed = parse(value, "dd/MM/yyyy", new Date(2000, 0, 1));
  if (!isValid(parsed) || format(parsed, "dd/MM/yyyy") !== value) return null;
  return format(parsed, "yyyy-MM-dd");
}

export function formatDateForInput(value?: string | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const parsed = parseISO(value);
  if (!isValid(parsed) || format(parsed, "yyyy-MM-dd") !== value) return "";
  return format(parsed, "dd/MM/yyyy");
}