import { format, isValid, parse, parseISO } from "date-fns";

export function maskDisplayDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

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
