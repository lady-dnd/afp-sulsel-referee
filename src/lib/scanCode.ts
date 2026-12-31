/**
 * Verification links end in ".../verify/<code>"; printed bars hold the bare code.
 * Both resolve to the same value, without query, hash or trailing slash.
 */
export function extractScannedCode(decodedText: string): string {
  const text = decodedText.trim();
  const marker = "/verify/";
  const markerIndex = text.lastIndexOf(marker);
  if (markerIndex < 0) return text;

  const code = text.slice(markerIndex + marker.length).split(/[/?#]/)[0] ?? "";
  if (!code) return text;
  try {
    return decodeURIComponent(code);
  } catch {
    return code;
  }
}
