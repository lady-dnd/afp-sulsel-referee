import { Deno, createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const BACKUP_BUCKET = "database-backups";
const PAGE_SIZE = 1000;
const MAX_ROWS_PER_TABLE = 100_000;

export const BACKUP_TABLES = [
  "profiles", "user_roles", "provinsi", "kabupaten_kota", "pengurus",
  "events", "event_categories", "event_assignments", "event_approvals",
  "event_matches", "match_incidents", "match_lineups", "match_card_fines",
  "match_player_checkins", "match_bracket_slots", "honors", "honor_status_notification_outbox",
  "evaluations", "evaluation_scores", "evaluation_criteria", "referee_assessments",
  "referee_licenses", "referee_fitness_tests", "referee_cards", "referee_reviews",
  "issued_documents", "tournament_certificates", "tournament_official_directory",
  "organization_official_affiliations", "schools", "clubs", "school_managers", "club_managers",
  "player_club_affiliations", "event_team_officials", "event_teams", "event_team_rosters",
  "players", "player_academic_history", "player_mutation_requests", "player_identity_correction_requests",
  "notifications", "notification_preferences", "audit_logs", "activity_logs", "event_logs",
] as const;

export type BackupFormat = "json" | "csv";
export type BackupAction = "run" | "list" | "settings" | "update-settings" | "download" | "delete" | "drive-upload";

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: corsHeaders });
}

function toSafeFilePart(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "-").replace(/-+/g, "-");
}

function serializeCsv(records: Record<string, unknown>[]): string {
  if (!records.length) return "";
  const columns = Array.from(new Set(records.flatMap((record) => Object.keys(record))));
  const escape = (value: unknown): string => {
    if (value === null || value === undefined) return "";
    let text: string;
    if (typeof value === "object") text = JSON.stringify(value);
    else text = String(value);
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [columns.join(","), ...records.map((record) => columns.map((column) => escape(record[column])).join(","))].join("\r\n") + "\r\n";
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as unknown as BufferSource);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function collectTable(
  supabase: any,
  table: string,
): Promise<{ rows: Record<string, unknown>[]; truncated: boolean }> {
  const rows: Record<string, unknown>[] = [];
  while (rows.length < MAX_ROWS_PER_TABLE) {
    const limit = Math.min(PAGE_SIZE, MAX_ROWS_PER_TABLE - rows.length);
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .range(rows.length, rows.length + limit - 1);
    if (error) {
      if (/Could not find|does not exist|relation .* does not exist|PGRST205/i.test(error.message ?? "")) {
        return { rows: [], truncated: false };
      }
      throw error;
    }
    const page = (data ?? []) as Record<string, unknown>[];
    rows.push(...page);
    if (page.length < limit) return { rows, truncated: false };
  }
  const { data: overflow } = await supabase.from(table).select("id").range(rows.length, rows.length);
  return { rows, truncated: (overflow?.length ?? 0) > 0 };
}

async function getSettings(supabase: any): Promise<Record<string, unknown>> {
  const { data, error } = await supabase
    .from("database_backup_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw error;
  return data ?? {
    id: 1,
    enabled: false,
    format: "json",
    retention_count: 30,
    retention_days: 90,
    google_drive_enabled: false,
    google_drive_folder_id: null,
    schedule_reference: null,
  };
}

async function applyRetention(supabase: any): Promise<void> {
  const settings = await getSettings(supabase);
  const retentionCount = Number(settings.retention_count ?? 30);
  const retentionDays = Number(settings.retention_days ?? 90);
  const cutoff = new Date(Date.now() - retentionDays * 86400000).toISOString();

  const { data: completed } = await supabase
    .from("database_backup_runs")
    .select("id,file_name,storage_path,created_at")
    .eq("status", "completed")
    .order("created_at", { ascending: false });

  const rows = (completed ?? []) as Array<{ id: string; file_name: string | null; storage_path: string | null; created_at: string }>;
  const expired = rows.filter((row, index) => index >= retentionCount || row.created_at < cutoff);
  for (const row of expired) {
    if (row.storage_path) await supabase.storage.from(BACKUP_BUCKET).remove([row.storage_path]);
    await supabase.from("database_backup_runs").update({
      status: "deleted",
      updated_at: new Date().toISOString(),
      retention_expires_at: new Date().toISOString(),
    }).eq("id", row.id);
  }
}

async function uploadDrive(supabase: any, runId: string, storagePath: string, fileName: string, mimeType: string): Promise<void> {
  const readEnv = (name: string): string | undefined =>
    Deno.env.get(name)?.trim() || (typeof process !== "undefined" ? process.env[name]?.trim() : undefined);

  const clientId = readEnv("GOOGLE_DRIVE_CLIENT_ID");
  const clientSecret = readEnv("GOOGLE_DRIVE_CLIENT_SECRET");
  const refreshToken = readEnv("GOOGLE_DRIVE_REFRESH_TOKEN");
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("GOOGLE_DRIVE_NOT_CONFIGURED");
  }

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const token = await tokenResponse.json().catch(() => null) as { access_token?: string } | null;
  if (!tokenResponse.ok || !token?.access_token) throw new Error("GOOGLE_DRIVE_AUTH_FAILED");

  const settings = await getSettings(supabase);
  const folderId = String(settings.google_drive_folder_id ?? "").trim()
    || readEnv("GOOGLE_DRIVE_FOLDER_ID")
    || null;

  const downloaded = await supabase.storage.from(BACKUP_BUCKET).download(storagePath);
  if (downloaded.error || !downloaded.data) throw downloaded.error ?? new Error("BACKUP_FILE_NOT_FOUND");
  const bytes = new Uint8Array(await downloaded.data.arrayBuffer());

  const metadata: Record<string, unknown> = { name: fileName, mimeType };
  if (folderId) metadata.parents = [folderId];
  const boundary = `afp_backup_${runId}_${Date.now()}`;
  const metadataPart = new TextEncoder().encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
  );
  const mediaHeader = new TextEncoder().encode(
    `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
  );
  const ending = new TextEncoder().encode(`\r\n--${boundary}--\r\n`);
  const body = new Uint8Array(metadataPart.length + mediaHeader.length + bytes.length + ending.length);
  body.set(metadataPart, 0);
  body.set(mediaHeader, metadataPart.length);
  body.set(bytes, metadataPart.length + mediaHeader.length);
  body.set(ending, metadataPart.length + mediaHeader.length + bytes.length);

  const uploadResponse = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token.access_token}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  const uploaded = await uploadResponse.json().catch(() => null) as { id?: string; webViewLink?: string } | null;
  if (!uploadResponse.ok || !uploaded?.id) throw new Error("GOOGLE_DRIVE_UPLOAD_FAILED");

  await supabase.from("database_backup_runs").update({
    google_drive_file_id: uploaded.id,
    google_drive_file_url: uploaded.webViewLink ?? null,
    updated_at: new Date().toISOString(),
  }).eq("id", runId);
}

export async function runBackup(supabase: any, actorId: string | null, backupType: "manual" | "automatic", requestedFormat?: BackupFormat): Promise<Response> {
  const settings = await getSettings(supabase);
  const format = requestedFormat ?? (String(settings.format ?? "json") as BackupFormat);
  if (!["json", "csv"].includes(format)) return jsonResponse({ error: "Invalid backup format" }, 400);

  const running = await supabase
    .from("database_backup_runs")
    .select("id")
    .eq("status", "running")
    .limit(1)
    .maybeSingle();
  if (running.error) throw running.error;
  if (running.data) return jsonResponse({ error: "Backup already running", runId: running.data.id }, 409);

  const inserted = await supabase.from("database_backup_runs").insert({
    backup_type: backupType,
    format,
    status: "running",
    actor_id: actorId,
    started_at: new Date().toISOString(),
  }).select("id").single();
  if (inserted.error || !inserted.data) throw inserted.error ?? new Error("Could not create backup run");
  const runId = String(inserted.data.id);

  try {
    const data: Record<string, unknown[]> = {};
    let rowCount = 0;
    const warnings: string[] = [];
    for (const table of BACKUP_TABLES) {
      const result = await collectTable(supabase, table);
      data[table] = result.rows;
      rowCount += result.rows.length;
      if (result.truncated) warnings.push(`${table}: backup reached the ${MAX_ROWS_PER_TABLE} row safety limit`);
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    let bytes: Uint8Array;
    let contentType: string;
    let fileName: string;
    if (format === "csv") {
      const csvArchive: Record<string, string> = {};
      for (const [table, rows] of Object.entries(data)) {
        csvArchive[table] = serializeCsv(rows as Record<string, unknown>[]);
      }
      bytes = new TextEncoder().encode(JSON.stringify({ format: "csv", tables: csvArchive }, null, 2));
      contentType = "application/json";
      fileName = `afp-database-backup-${timestamp}.json`;
    } else {
      const payload = {
        manifest: {
          application: "AFP Sulsel Referee",
          format: "json",
          created_at: new Date().toISOString(),
          backup_run_id: runId,
          table_count: BACKUP_TABLES.length,
          row_count: rowCount,
          warnings,
        },
        data,
      };
      bytes = new TextEncoder().encode(JSON.stringify(payload, null, 2));
      contentType = "application/json";
      fileName = `afp-database-backup-${timestamp}.json`;
    }

    const checksum = await sha256(bytes);
    const storagePath = `${timestamp}/${runId}/${toSafeFilePart(fileName)}`;
    const uploaded = await supabase.storage.from(BACKUP_BUCKET).upload(storagePath, bytes, {
      contentType,
      upsert: false,
    });
    if (uploaded.error) throw uploaded.error;

    const retentionDays = Number(settings.retention_days ?? 90);
    const expiresAt = new Date(Date.now() + retentionDays * 86400000).toISOString();
    const updated = await supabase.from("database_backup_runs").update({
      status: "completed",
      file_name: fileName,
      storage_path: storagePath,
      file_size_bytes: bytes.byteLength,
      table_count: BACKUP_TABLES.length,
      row_count: rowCount,
      checksum_sha256: checksum,
      retention_expires_at: expiresAt,
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", runId);
    if (updated.error) throw updated.error;

    if (settings.google_drive_enabled === true) {
      try {
        await uploadDrive(supabase, runId, storagePath, fileName, contentType);
      } catch (driveError) {
        await supabase.from("database_backup_runs").update({
          error_code: "GOOGLE_DRIVE_UPLOAD_FAILED",
          error_message: driveError instanceof Error ? driveError.message : "Google Drive upload failed",
          updated_at: new Date().toISOString(),
        }).eq("id", runId);
      }
    }

    await applyRetention(supabase);
    return jsonResponse({ success: true, runId, fileName, rowCount, tableCount: BACKUP_TABLES.length, checksum, storagePath });
  } catch (error) {
    await supabase.from("database_backup_runs").update({
      status: "failed",
      error_code: error instanceof Error && error.message ? error.message : "BACKUP_FAILED",
      error_message: error instanceof Error ? error.message : "Backup failed",
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", runId);
    return jsonResponse({ success: false, runId, error: error instanceof Error ? error.message : "Backup failed" }, 500);
  }
}

export const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return jsonResponse({ error: "Server configuration error" }, 500);
  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const caller = await resolveCaller(req, supabase);
  if (!caller) return jsonResponse({ error: "Unauthorized" }, 401);
  if (!hasAnyRole(caller, ["admin_provinsi"])) return jsonResponse({ error: "Forbidden" }, 403);

  let body: Record<string, unknown> = {};
  if (req.method !== "GET") {
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON" }, 400);
    }
  }
  const action = String(body.action ?? new URL(req.url).searchParams.get("action") ?? "list") as BackupAction;

  try {
    if (action === "run") {
      const format = body.format && ["json", "csv"].includes(String(body.format))
        ? String(body.format) as BackupFormat
        : undefined;
      return await runBackup(supabase, caller.user.id, "manual", format);
    }

    if (action === "settings") {
      return jsonResponse({ success: true, settings: await getSettings(supabase) });
    }

    if (action === "update-settings") {
      const allowedFormat = ["json", "csv"];
      const format = String(body.format ?? "json");
      if (!allowedFormat.includes(format)) return jsonResponse({ error: "Invalid backup format" }, 400);
      const retentionCount = Number(body.retention_count ?? 30);
      const retentionDays = Number(body.retention_days ?? 90);
      if (!Number.isInteger(retentionCount) || retentionCount < 1 || retentionCount > 365) {
        return jsonResponse({ error: "Invalid retention count" }, 400);
      }
      if (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 3650) {
        return jsonResponse({ error: "Invalid retention days" }, 400);
      }
      const folderId = typeof body.google_drive_folder_id === "string"
        ? body.google_drive_folder_id.trim() || null
        : null;
      const updated = await supabase.from("database_backup_settings").update({
        enabled: body.enabled === true,
        format,
        retention_count: retentionCount,
        retention_days: retentionDays,
        google_drive_enabled: body.google_drive_enabled === true,
        google_drive_folder_id: folderId,
        schedule_reference: typeof body.schedule_reference === "string" ? body.schedule_reference.trim() || null : null,
        updated_by: caller.user.id,
        updated_at: new Date().toISOString(),
      }).eq("id", 1);
      if (updated.error) throw updated.error;
      return jsonResponse({ success: true, settings: await getSettings(supabase) });
    }

    if (action === "list") {
      const { data, error } = await supabase
        .from("database_backup_runs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return jsonResponse({ success: true, runs: data ?? [] });
    }

    if (action === "download") {
      const runId = String(body.run_id ?? "");
      if (!runId) return jsonResponse({ error: "run_id is required" }, 400);
      const { data: run, error } = await supabase
        .from("database_backup_runs")
        .select("file_name,storage_path,status")
        .eq("id", runId)
        .maybeSingle();
      if (error) throw error;
      if (!run || run.status !== "completed" || !run.storage_path) {
        return jsonResponse({ error: "Backup file is not available" }, 404);
      }
      const signed = await supabase.storage.from(BACKUP_BUCKET).createSignedUrl(String(run.storage_path), 60, {
        download: String(run.file_name ?? "database-backup.json"),
      });
      if (signed.error || !signed.data?.signedUrl) throw signed.error ?? new Error("Could not create download URL");
      return jsonResponse({ success: true, url: signed.data.signedUrl, fileName: run.file_name });
    }

    if (action === "delete") {
      const runId = String(body.run_id ?? "");
      if (!runId) return jsonResponse({ error: "run_id is required" }, 400);
      const { data: run, error } = await supabase
        .from("database_backup_runs")
        .select("storage_path,status")
        .eq("id", runId)
        .maybeSingle();
      if (error) throw error;
      if (!run) return jsonResponse({ error: "Backup run not found" }, 404);
      if (run.storage_path) {
        const removed = await supabase.storage.from(BACKUP_BUCKET).remove([String(run.storage_path)]);
        if (removed.error) throw removed.error;
      }
      const deleted = await supabase.from("database_backup_runs").update({
        status: "deleted",
        storage_path: null,
        updated_at: new Date().toISOString(),
        retention_expires_at: new Date().toISOString(),
      }).eq("id", runId);
      if (deleted.error) throw deleted.error;
      return jsonResponse({ success: true });
    }

    if (action === "drive-upload") {
      const runId = String(body.run_id ?? "");
      if (!runId) return jsonResponse({ error: "run_id is required" }, 400);
      const { data: run, error } = await supabase
        .from("database_backup_runs")
        .select("file_name,storage_path,status")
        .eq("id", runId)
        .maybeSingle();
      if (error) throw error;
      if (!run || run.status !== "completed" || !run.storage_path || !run.file_name) {
        return jsonResponse({ error: "Backup file is not available" }, 404);
      }
      const mimeType = String(run.file_name).endsWith(".csv") ? "text/csv" : "application/json";
      await uploadDrive(supabase, runId, String(run.storage_path), String(run.file_name), mimeType);
      const refreshed = await supabase.from("database_backup_runs").select("google_drive_file_id,google_drive_file_url").eq("id", runId).maybeSingle();
      return jsonResponse({ success: true, drive: refreshed.data ?? null });
    }

    return jsonResponse({ error: "Unknown backup action" }, 400);
  } catch (error) {
    console.error("database_backup_task_failed", error);
    return jsonResponse({ error: error instanceof Error ? error.message : "Internal backup error" }, 500);
  }
};
