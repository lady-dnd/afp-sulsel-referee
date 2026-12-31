const PUBLISHED_ORIGIN = "https://afp-sulsel-referee.lovable.app";

function isPreviewHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname.includes("preview--") || hostname.endsWith(".lovableproject.com");
}

/** Printed cards outlive a preview session, so previews encode the published address. */
export function getPlayerVerificationUrl(playerCode: string, location?: { origin: string; hostname: string }): string {
  const origin = location && !isPreviewHost(location.hostname) ? location.origin : PUBLISHED_ORIGIN;
  return `${origin}/players/verify/${encodeURIComponent(playerCode)}`;
}
