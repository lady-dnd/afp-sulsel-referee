import { createClient, Deno } from "@/server/edge-runtime";

async function secretsMatch(provided: string, configured: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [providedDigest, configuredDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(configured)),
  ]);
  const left = new Uint8Array(providedDigest);
  const right = new Uint8Array(configuredDigest);
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) mismatch |= left[index] ^ right[index];
  return mismatch === 0;
}

function readEnv(name: string): string | undefined {
  return Deno.env.get(name)?.trim() || (typeof process !== "undefined" ? process.env[name]?.trim() : undefined);
}

export const handler = async (req: Request): Promise<Response> => {
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });

  const configuredSecret = readEnv("BACKUP_CRON_SECRET");
  if (!configuredSecret) return Response.json({ error: "Server configuration error" }, { status: 500 });
  const match = /^Bearer ([^\s,]+)$/.exec(req.headers.get("Authorization") ?? "");
  if (!match || !(await secretsMatch(match[1], configuredSecret))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseUrl = readEnv("SUPABASE_URL");
  const serviceRoleKey = readEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return Response.json({ error: "Server configuration error" }, { status: 500 });
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const { data: settings, error } = await supabase
    .from("database_backup_settings")
    .select("enabled")
    .eq("id", 1)
    .maybeSingle();
  if (error) return Response.json({ error: "Could not read backup settings" }, { status: 500 });
  if (!settings?.enabled) return Response.json({ success: false, skipped: true, reason: "automatic_backup_disabled" }, { status: 200 });

  const { runBackup } = await import("./backup-database");
  return runBackup(supabase, null, "automatic");
};
