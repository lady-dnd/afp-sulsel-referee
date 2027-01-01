import { Deno, createClient, type SupabaseClient } from "@/server/edge-runtime";
import { buildIncompleteAccountWarningNotification } from "@/lib/accountRegistration";
import { normalizeWhatsAppNumber } from "@/lib/notificationOrchestrator";
import { hasOperationalHistory, removeRegistrationDocuments } from "./_shared/account-cleanup";
import { resolveNotificationAppOrigin } from "./_shared/notification-origin";
import { getActiveWhatsAppProvider, sendWhatsAppTemplate, type WhatsAppProvider } from "./_shared/whatsapp-template-delivery";

const PRIVILEGED_ROLES = ["super_admin", "admin_provinsi", "admin_kab_kota", "evaluator"] as const;
const PROFILE_COLUMNS = "id,full_name,email,requested_role,kabupaten_kota_id,registration_status,is_profile_complete,created_at,incomplete_warned_at,incomplete_cleanup_after,incomplete_cleanup_claimed_at";
const CLAIM_LEASE_MS = 15 * 60 * 1000;

interface CleanupProfile {
  id: string;
  full_name: string;
  email: string | null;
  requested_role: string | null;
  kabupaten_kota_id: string | null;
  registration_status: string;
  is_profile_complete: boolean;
  created_at: string;
  incomplete_warned_at: string | null;
  incomplete_cleanup_after: string | null;
  incomplete_cleanup_claimed_at: string | null;
}

interface CleanupResult<T = unknown> {
  data: T | null;
  error: { message?: string } | null;
}

interface CleanupQuery extends PromiseLike<CleanupResult<unknown>> {
  eq(column: string, value: unknown): CleanupQuery;
  in(column: string, values: unknown[]): CleanupQuery;
  is(column: string, value: null): CleanupQuery;
  not(column: string, operator: string, value: null): CleanupQuery;
  or(filters: string): CleanupQuery;
  lte(column: string, value: string): CleanupQuery;
  order(column: string, options?: { ascending?: boolean }): CleanupQuery;
  limit(count: number): CleanupQuery;
  select(columns: string): CleanupQuery;
  maybeSingle(): PromiseLike<CleanupResult<unknown>>;
}

interface CleanupDatabase {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<CleanupResult<unknown>>;
  from(table: string): {
    select(columns: string): CleanupQuery;
    update(values: Record<string, unknown>): CleanupQuery;
    insert(values: Record<string, unknown>): CleanupQuery;
  };
}

function readEnv(name: string): string | undefined {
  return Deno.env.get(name)?.trim() || (typeof process !== "undefined" ? process.env[name]?.trim() : undefined);
}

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
  for (let index = 0; index < left.length; index += 1) mismatch |= left[index]! ^ right[index]!;
  return mismatch === 0;
}

function parseProfile(value: unknown): CleanupProfile | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<CleanupProfile>;
  if (typeof row.id !== "string" || typeof row.registration_status !== "string") return null;
  return row as CleanupProfile;
}

function parseProfiles(value: unknown): CleanupProfile[] {
  if (!Array.isArray(value)) return [];
  return value.map(parseProfile).filter((profile): profile is CleanupProfile => profile !== null);
}

function parseRows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object")
    : [];
}

function parseRequestBody(value: unknown): { dryRun: boolean; batchSize: number } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as { dryRun?: unknown; batchSize?: unknown };
  if (body.dryRun !== undefined && typeof body.dryRun !== "boolean") return null;
  if (body.batchSize !== undefined && (typeof body.batchSize !== "number" || !Number.isInteger(body.batchSize))) return null;
  const requestedSize = typeof body.batchSize === "number" && Number.isInteger(body.batchSize)
    ? body.batchSize
    : 50;
  return { dryRun: body.dryRun === true, batchSize: Math.min(100, Math.max(1, requestedSize)) };
}

async function getPrivilegedIds(database: CleanupDatabase, userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const { data, error } = await database
    .from("user_roles")
    .select("user_id, role")
    .in("user_id", userIds)
    .in("role", [...PRIVILEGED_ROLES]);
  if (error) throw new Error("PRIVILEGED_ROLE_LOOKUP_FAILED");
  return new Set(parseRows(data).flatMap((row) => typeof row.user_id === "string" ? [row.user_id] : []));
}

async function readProfile(database: CleanupDatabase, userId: string): Promise<CleanupProfile | null> {
  const { data, error } = await database.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).maybeSingle();
  if (error) throw new Error("PROFILE_RECHECK_FAILED");
  return parseProfile(data);
}

async function writeAudit(
  database: CleanupDatabase,
  profile: CleanupProfile,
  outcome: "warned" | "deleted" | "deactivated" | "skipped" | "failed",
  reason: string | null,
  errorCode: string | null = null,
): Promise<string | null> {
  const { data, error } = await database.from("account_cleanup_audit_logs").insert({
    target_user_id: profile.id,
    requested_role: profile.requested_role,
    kabupaten_kota_id: profile.kabupaten_kota_id,
    registration_status: profile.registration_status,
    outcome,
    reason,
    error_code: errorCode,
    cleanup_source: "automatic_incomplete_7d",
  }).select("id").maybeSingle();
  if (error) return null;
  const row = data && typeof data === "object" ? data as { id?: unknown } : null;
  return typeof row?.id === "string" ? row.id : null;
}

async function updateAudit(
  database: CleanupDatabase,
  auditId: string,
  outcome: "failed",
  errorCode: string,
): Promise<void> {
  await database.from("account_cleanup_audit_logs").update({ outcome, error_code: errorCode }).eq("id", auditId);
}

async function getWhatsAppNumber(database: CleanupDatabase, userId: string): Promise<string | null> {
  const { data: registrationContact, error: registrationError } = await database
    .from("account_registration_contacts")
    .select("whatsapp_number")
    .eq("user_id", userId)
    .maybeSingle();
  if (registrationError) throw new Error("REGISTRATION_CONTACT_LOOKUP_FAILED");
  const registrationRow = registrationContact && typeof registrationContact === "object"
    ? registrationContact as { whatsapp_number?: unknown }
    : null;
  const registrationPhone = normalizeWhatsAppNumber(registrationRow?.whatsapp_number);
  if (registrationPhone) return registrationPhone;

  const { data: refereeContact, error: refereeError } = await database
    .from("referee_contacts")
    .select("whatsapp_number")
    .eq("referee_id", userId)
    .maybeSingle();
  if (refereeError) throw new Error("REFEREE_CONTACT_LOOKUP_FAILED");
  const refereeRow = refereeContact && typeof refereeContact === "object"
    ? refereeContact as { whatsapp_number?: unknown }
    : null;
  return normalizeWhatsAppNumber(refereeRow?.whatsapp_number);
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

async function sendWarningEmail(profile: CleanupProfile, content: { text: string }): Promise<boolean> {
  const apiKey = readEnv("RESEND_API_KEY");
  if (!apiKey || !profile.email) return false;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: readEnv("RESEND_FROM_EMAIL") || "AFP Sulsel <onboarding@resend.dev>",
      to: [profile.email],
      subject: "Lengkapi Akun AFP Sulsel dalam 7 Hari",
      html: `<p>Halo ${escapeHtml(profile.full_name || "Pengguna")},</p><p>${escapeHtml(content.text)}</p>`,
    }),
  });
  await response.text();
  return response.ok;
}

async function deliverWarning(
  supabase: SupabaseClient,
  database: CleanupDatabase,
  request: Request,
  profile: CleanupProfile,
  deadline: Date,
): Promise<"warned" | "failed" | "skipped"> {
  const route = profile.registration_status === "pending" ? "/pending-approval" : "/profile/complete";
  const content = buildIncompleteAccountWarningNotification({
    fullName: profile.full_name || "Pengguna",
    requestedRole: profile.requested_role ?? "",
    deadlineDate: deadline.toISOString().slice(0, 10),
    actionUrl: new URL(route, resolveNotificationAppOrigin(request)).toString(),
  });

  let attemptedWhatsApp = false;
  try {
    const phone = await getWhatsAppNumber(database, profile.id);
    if (phone) {
      attemptedWhatsApp = true;
      const provider: WhatsAppProvider = await getActiveWhatsAppProvider(supabase);
      const result = await sendWhatsAppTemplate(provider, {
        phone,
        metaTemplateName: "afp_sulsel_incomplete_account_warning",
        metaTemplateLanguage: "id",
        metaParameters: Object.values(content.variables).map((text) => ({ text })),
        onegateTemplateId: readEnv("ONEGATE_INCOMPLETE_ACCOUNT_WARNING_TEMPLATE_ID"),
        onegateVariables: content.variables,
        text: content.text,
      });
      if (result.ok) return "warned";
    }
  } catch {
    attemptedWhatsApp = true;
  }

  try {
    if (await sendWarningEmail(profile, content)) return "warned";
  } catch {
    return "failed";
  }
  return attemptedWhatsApp ? "failed" : "skipped";
}

async function processWarnings(
  supabase: SupabaseClient,
  database: CleanupDatabase,
  request: Request,
  profiles: CleanupProfile[],
): Promise<{ warned: number; skipped: number; failed: number }> {
  const counts = { warned: 0, skipped: 0, failed: 0 };
  for (const profile of profiles) {
    const currentProfile = await readProfile(database, profile.id);
    if (!currentProfile || currentProfile.is_profile_complete || !["pending", "approved"].includes(currentProfile.registration_status)) {
      counts.skipped += 1;
      continue;
    }
    const privileged = await getPrivilegedIds(database, [profile.id]);
    if (privileged.has(profile.id)) {
      counts.skipped += 1;
      continue;
    }

    const { data: claim, error: claimError } = await database.rpc(
      "claim_incomplete_account_warning",
      { _user_id: profile.id },
    );
    if (claimError || claim !== true) {
      counts.skipped += 1;
      continue;
    }

    const deadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const outcome = await deliverWarning(supabase, database, request, currentProfile, deadline);
    if (outcome !== "warned") {
      counts[outcome] += 1;
      await database.from("profiles").update({
        incomplete_cleanup_status: "skipped",
        incomplete_cleanup_claimed_at: null,
        incomplete_cleanup_reason: outcome === "skipped" ? "warning_contact_unavailable" : "warning_delivery_failed",
      }).eq("id", currentProfile.id).eq("incomplete_cleanup_status", "active");
      await writeAudit(database, currentProfile, outcome, outcome === "skipped" ? "warning_contact_unavailable" : "warning_delivery_failed", outcome === "failed" ? "WARNING_DELIVERY_FAILED" : null);
      continue;
    }

    const { data: updated, error } = await database.from("profiles").update({
      incomplete_warned_at: new Date().toISOString(),
      incomplete_cleanup_after: deadline.toISOString(),
      incomplete_cleanup_claimed_at: null,
      incomplete_cleanup_status: "warned",
      incomplete_cleanup_reason: null,
    }).eq("id", currentProfile.id)
      .eq("is_profile_complete", false)
      .eq("registration_status", currentProfile.registration_status)
      .eq("incomplete_cleanup_status", "active")
      .is("incomplete_warned_at", null)
      .select("id");
    if (error || parseRows(updated).length === 0) {
      counts.skipped += 1;
      await writeAudit(database, currentProfile, "skipped", "profile_changed_before_warning_schedule");
      continue;
    }
    counts.warned += 1;
    await writeAudit(database, currentProfile, "warned", null);
  }
  return counts;
}

async function processDueCleanup(
  database: CleanupDatabase,
  profiles: CleanupProfile[],
): Promise<{ deleted: number; deactivated: number; skipped: number; failed: number }> {
  const counts = { deleted: 0, deactivated: 0, skipped: 0, failed: 0 };
  for (const candidate of profiles) {
    try {
      const { data: claim, error: claimError } = await database.rpc(
        "claim_due_incomplete_account_cleanup",
        { _user_id: candidate.id },
      );
      if (claimError || claim !== true) {
        counts.skipped += 1;
        continue;
      }

      const profile = await readProfile(database, candidate.id);
      if (!profile) {
        counts.skipped += 1;
        continue;
      }
      const privileged = await getPrivilegedIds(database, [profile.id]);
      const isDue = profile.incomplete_cleanup_after !== null
        && new Date(profile.incomplete_cleanup_after).getTime() <= Date.now()
        && profile.incomplete_warned_at !== null;
      if (profile.is_profile_complete || privileged.has(profile.id) || profile.registration_status === "rejected" || !["pending", "approved"].includes(profile.registration_status) || !isDue) {
        await database.from("profiles").update({
          incomplete_warned_at: null,
          incomplete_cleanup_after: null,
          incomplete_cleanup_claimed_at: null,
          incomplete_cleanup_status: null,
          incomplete_cleanup_reason: null,
        }).eq("id", profile.id);
        counts.skipped += 1;
        await writeAudit(database, profile, "skipped", profile.registration_status === "rejected" ? "rejected_registration_uses_existing_cleanup" : "account_no_longer_eligible");
        continue;
      }

      if (await hasOperationalHistory(database as unknown as SupabaseClient, profile.id)) {
        const { error } = await database.from("profiles").update({
          is_active: false,
          incomplete_cleanup_after: null,
          incomplete_cleanup_claimed_at: null,
          incomplete_cleanup_status: "deactivated",
          incomplete_cleanup_reason: "has_operational_history",
        }).eq("id", profile.id).eq("is_profile_complete", false);
        if (error) throw new Error("ACCOUNT_DEACTIVATION_FAILED");
        counts.deactivated += 1;
        await writeAudit(database, profile, "deactivated", "has_operational_history");
        continue;
      }

      const finalProfile = await readProfile(database, profile.id);
      const finalPrivileged = await getPrivilegedIds(database, [profile.id]);
      const stillEligible = finalProfile
        && !finalProfile.is_profile_complete
        && ["pending", "approved"].includes(finalProfile.registration_status)
        && finalProfile.incomplete_warned_at !== null
        && finalProfile.incomplete_cleanup_after !== null
        && new Date(finalProfile.incomplete_cleanup_after).getTime() <= Date.now()
        && !finalPrivileged.has(profile.id);
      if (!stillEligible) {
        if (finalProfile) {
          await database.from("profiles").update({
            incomplete_warned_at: null,
            incomplete_cleanup_after: null,
            incomplete_cleanup_claimed_at: null,
            incomplete_cleanup_status: null,
            incomplete_cleanup_reason: null,
          }).eq("id", profile.id);
          await writeAudit(database, finalProfile, "skipped", "account_no_longer_eligible_before_delete");
        }
        counts.skipped += 1;
        continue;
      }
      if (await hasOperationalHistory(database as unknown as SupabaseClient, profile.id)) {
        await database.from("profiles").update({
          is_active: false,
          incomplete_cleanup_after: null,
          incomplete_cleanup_claimed_at: null,
          incomplete_cleanup_status: "deactivated",
          incomplete_cleanup_reason: "has_operational_history",
        }).eq("id", profile.id);
        counts.deactivated += 1;
        await writeAudit(database, finalProfile, "deactivated", "has_operational_history");
        continue;
      }

      const auditId = await writeAudit(database, finalProfile, "deleted", "incomplete_after_seven_day_warning");
      if (!auditId) throw new Error("CLEANUP_AUDIT_WRITE_FAILED");

      const supabase = database as unknown as SupabaseClient;
      const { error: deleteError } = await supabase.auth.admin.deleteUser(profile.id);
      if (deleteError) {
        await updateAudit(database, auditId, "failed", "AUTH_USER_DELETE_FAILED");
        await database.from("profiles").update({
          incomplete_cleanup_status: "warned",
          incomplete_cleanup_claimed_at: null,
        }).eq("id", profile.id);
        counts.failed += 1;
        continue;
      }
      try {
        await removeRegistrationDocuments(supabase, profile.id);
      } catch {
        await updateAudit(database, auditId, "failed", "REGISTRATION_DOCUMENT_REMOVE_FAILED");
        counts.failed += 1;
        continue;
      }
      counts.deleted += 1;
    } catch (error) {
      counts.failed += 1;
      const profile = await readProfile(database, candidate.id).catch(() => null);
      if (profile) {
        if (!profile.is_profile_complete && ["pending", "approved"].includes(profile.registration_status)) {
          await database.from("profiles").update({
            incomplete_cleanup_status: "warned",
            incomplete_cleanup_claimed_at: null,
          }).eq("id", profile.id);
        }
        await writeAudit(database, profile, "failed", "automatic_cleanup_failed", error instanceof Error ? error.message.slice(0, 80) : "CLEANUP_FAILED");
      }
    }
  }
  return counts;
}

export const handler = async (request: Request): Promise<Response> => {
  if (request.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });

  const configuredSecret = readEnv("INCOMPLETE_CLEANUP_CRON_SECRET");
  if (!configuredSecret) return Response.json({ error: "Server configuration error" }, { status: 500 });
  const match = /^Bearer ([^\s,]+)$/.exec(request.headers.get("Authorization") ?? "");
  if (!match || !(await secretsMatch(match[1]!, configuredSecret))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseUrl = readEnv("SUPABASE_URL");
  const serviceRoleKey = readEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return Response.json({ error: "Server configuration error" }, { status: 500 });

  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const database = supabase as unknown as CleanupDatabase;
  const staleClaimBefore = new Date(Date.now() - CLAIM_LEASE_MS).toISOString();
  const bodyText = await request.text();
  let body: unknown = {};
  if (bodyText.trim()) {
    try {
      body = JSON.parse(bodyText);
    } catch {
      return Response.json({ error: "Invalid request body" }, { status: 400 });
    }
  }
  const options = parseRequestBody(body);
  if (!options) return Response.json({ error: "Invalid request options" }, { status: 400 });
  const { dryRun, batchSize } = options;
  const [{ data: warningData, error: warningError }, { data: dueData, error: dueError }] = await Promise.all([
    database.from("profiles").select(PROFILE_COLUMNS)
      .eq("is_profile_complete", false)
      .in("registration_status", ["pending", "approved"])
      .is("incomplete_warned_at", null)
      .or(`incomplete_cleanup_status.is.null,incomplete_cleanup_status.eq.skipped,and(incomplete_cleanup_status.eq.active,incomplete_cleanup_claimed_at.lt.${staleClaimBefore})`)
      .order("created_at", { ascending: true })
      .limit(batchSize),
    database.from("profiles").select(PROFILE_COLUMNS)
      .eq("is_profile_complete", false)
      .in("registration_status", ["pending", "approved"])
      .not("incomplete_warned_at", "is", null)
      .or(`incomplete_cleanup_status.eq.warned,and(incomplete_cleanup_status.eq.active,incomplete_cleanup_claimed_at.lt.${staleClaimBefore})`)
      .lte("incomplete_cleanup_after", new Date().toISOString())
      .order("incomplete_cleanup_after", { ascending: true })
      .limit(batchSize),
  ]);
  if (warningError || dueError) return Response.json({ error: "Cleanup candidate lookup failed" }, { status: 500 });

  const warningCandidates = parseProfiles(warningData);
  const dueCandidates = parseProfiles(dueData);
  const privilegedIds = await getPrivilegedIds(database, [...warningCandidates, ...dueCandidates].map((profile) => profile.id));
  const warnings = warningCandidates.filter((profile) => !privilegedIds.has(profile.id));
  const due = dueCandidates;
  if (dryRun) {
    return Response.json({
      success: true,
      dryRun: true,
      warned: 0,
      deleted: 0,
      deactivated: 0,
      skipped: 0,
      failed: 0,
      candidates: {
        warningUserIds: warnings.map((profile) => profile.id),
        cleanupUserIds: due.filter((profile) => !privilegedIds.has(profile.id)).map((profile) => profile.id),
      },
    });
  }

  const warningResults = await processWarnings(supabase, database, request, warnings);
  const cleanupResults = await processDueCleanup(database, due);
  return Response.json({
    success: true,
    dryRun: false,
    warned: warningResults.warned,
    deleted: cleanupResults.deleted,
    deactivated: cleanupResults.deactivated,
    skipped: warningResults.skipped + cleanupResults.skipped,
    failed: warningResults.failed + cleanupResults.failed,
  });
};

export default handler;