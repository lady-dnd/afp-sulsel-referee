const PLAYER_BARCODE_PATTERN = /^AFP-PL-[0-9]{4}-[0-9]{5}$/;

export function normalizePlayerCheckinCode(value: string): string | null {
  const trimmedValue = value.trim();
  let candidate = trimmedValue;

  if (/^https?:\/\//i.test(trimmedValue)) {
    try {
      const url = new URL(trimmedValue);
      const pathSegments = url.pathname.split("/").filter(Boolean);
      const verifyIndex = pathSegments.lastIndexOf("verify");
      if (verifyIndex < 0 || verifyIndex !== pathSegments.length - 2) return null;
      candidate = decodeURIComponent(pathSegments.at(-1) ?? "");
    } catch {
      return null;
    }
  }

  const normalizedCode = candidate.toUpperCase();
  return PLAYER_BARCODE_PATTERN.test(normalizedCode) ? normalizedCode : null;
}
