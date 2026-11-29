import { Deno, createClient } from "@/server/edge-runtime";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { getLicenseExpiryReminderStage } from "@/lib/refereeEligibility";
import { sendLicenseExpiryWhatsApp } from "./_shared/license-expiry-whatsapp";

interface ExpiringLicense {
  id: string;
  user_id: string;
  license_level: string;
  expiry_date: string;
  entity_type: "referee_licenses" | "profiles";
}

interface RefereeProfile {
  id: string;
  full_name: string;
  is_active: boolean | null;
  deleted_at: string | null;
  license_level: string | null;
  license_expiry: string | null;
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function daysBetween(today: string, date: string): number {
  return Math.floor(
    (Date.parse(`${date}T00:00:00.000Z`) - Date.parse(`${today}T00:00:00.000Z`)) / 86_400_000,
  );
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00.000Z`));
}

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  const authorizationFailure = await authenticateCronRequest(req);
  if (authorizationFailure) return authorizationFailure;

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return Response.json({ error: "Server configuration error" }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const today = new Date().toISOString().slice(0, 10);
  const latestExpiryDate = addDays(today, 60);

  const [licenseResult, profileResult, refereeRoleResult] = await Promise.all([
    supabase
      .from("referee_licenses")
      .select("id, user_id, license_level, expiry_date")
      .eq("is_active", true)
      .not("expiry_date", "is", null)
      .gte("expiry_date", today)
      .lte("expiry_date", latestExpiryDate),
    supabase
      .from("profiles")
      .select("id, full_name, license_level, license_expiry, is_active, deleted_at")
      .eq("is_active", true)
      .is("deleted_at", null)
      .not("license_expiry", "is", null)
      .gte("license_expiry", today)
      .lte("license_expiry", latestExpiryDate),
    supabase.from("user_roles").select("user_id").eq("role", "wasit"),
  ]);

  if (licenseResult.error || profileResult.error || refereeRoleResult.error) {
    console.error("License expiry data query failed", {
      licenses: Boolean(licenseResult.error),
      profiles: Boolean(profileResult.error),
      refereeRoles: Boolean(refereeRoleResult.error),
    });
    return Response.json({ error: "Gagal membaca data lisensi" }, { status: 500 });
  }

  const profilesById = new Map<string, RefereeProfile>(
    ((profileResult.data ?? []) as RefereeProfile[]).map((profile) => [profile.id, profile]),
  );
  const refereeIds = new Set(
    (refereeRoleResult.data ?? []).map((role: { user_id: string }) => role.user_id),
  );
  const licenseUserIds = [
    ...new Set((licenseResult.data ?? []).map((license: { user_id: string }) => license.user_id)),
  ];
  const profilesMissingFromLegacyQuery = licenseUserIds.filter(
    (userId) => refereeIds.has(userId) && !profilesById.has(userId),
  );
  if (profilesMissingFromLegacyQuery.length > 0) {
    const { data: currentProfiles, error: currentProfilesError } = await supabase
      .from("profiles")
      .select("id, full_name, license_level, license_expiry, is_active, deleted_at")
      .in("id", profilesMissingFromLegacyQuery)
      .eq("is_active", true)
      .is("deleted_at", null);
    if (currentProfilesError) {
      return Response.json({ error: "Gagal membaca profil pemegang lisensi" }, { status: 500 });
    }
    for (const profile of (currentProfiles ?? []) as RefereeProfile[]) {
      profilesById.set(profile.id, profile);
    }
  }
  const legacyProfileIds = (profileResult.data ?? []).map((profile: RefereeProfile) => profile.id);
  const ownerChunks: string[][] = [];
  for (let offset = 0; offset < legacyProfileIds.length; offset += 400) {
    ownerChunks.push(legacyProfileIds.slice(offset, offset + 400));
  }
  const ownerResults = await Promise.all(
    ownerChunks.map((ids) =>
      supabase.from("referee_licenses").select("user_id").in("user_id", ids),
    ),
  );
  if (ownerResults.some((result) => result.error)) {
    return Response.json({ error: "Gagal membaca relasi lisensi" }, { status: 500 });
  }
  const licenseOwners = new Set(
    ownerResults.flatMap((result) =>
      (result.data ?? []).map((row: { user_id: string }) => row.user_id),
    ),
  );
  const candidates: ExpiringLicense[] = (licenseResult.data ?? [])
    .map(
      (license: {
        id: string;
        user_id: string;
        license_level: string;
        expiry_date: string | null;
      }) => ({
        ...license,
        expiry_date: license.expiry_date ?? "",
        entity_type: "referee_licenses" as const,
      }),
    )
    .filter((license: ExpiringLicense) =>
      refereeIds.has(license.user_id) && Boolean(profilesById.get(license.user_id)?.full_name),
    );

  for (const profile of (profileResult.data ?? []) as RefereeProfile[]) {
    if (
      !refereeIds.has(profile.id) || licenseOwners.has(profile.id) ||
      !profile.license_level || !profile.license_expiry
    )
      continue;
    candidates.push({
      id: profile.id,
      user_id: profile.id,
      license_level: profile.license_level,
      expiry_date: profile.license_expiry,
      entity_type: "profiles",
    });
  }

  const userIds = [...new Set(candidates.map((candidate) => candidate.user_id))];
  const { data: contacts, error: contactError } =
    userIds.length > 0
      ? await supabase
          .from("referee_contacts")
          .select("referee_id, whatsapp_number")
          .in("referee_id", userIds)
      : { data: [], error: null };
  if (contactError)
    return Response.json({ error: "Gagal membaca kontak notifikasi" }, { status: 500 });

  const phoneByUser = new Map<string, string>(
    (contacts ?? []).map((contact: { referee_id: string; whatsapp_number: string }): [string, string] => [
      contact.referee_id,
      contact.whatsapp_number,
    ]),
  );
  let remindersCreated = 0;
  let whatsappSent = 0;
  let whatsappSkipped = 0;
  let whatsappFailed = 0;

  for (const license of candidates) {
    const profile = profilesById.get(license.user_id);
    if (!profile || profile.deleted_at) continue;
    const daysUntilExpiry = daysBetween(today, license.expiry_date);
    const stage = getLicenseExpiryReminderStage(daysUntilExpiry);
    if (!stage) continue;

    const pendingAction = `expiry_h${stage}_pending`;
    const sentAction = `expiry_h${stage}_sent`;
    const { data: existingNotification, error: existingError } = await supabase
      .from("notifications")
      .select("id, action")
      .eq("user_id", license.user_id)
      .eq("type", "license")
      .eq("entity_type", license.entity_type)
      .eq("entity_id", license.id)
      .in("action", [pendingAction, sentAction])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existingError) {
      console.error("License expiry reminder lookup failed", { entity_type: license.entity_type });
      continue;
    }
    if (existingNotification?.action === sentAction) continue;

    let notificationId = existingNotification?.id as string | undefined;
    if (!notificationId) {
      const { data: notification, error: notificationError } = await supabase
        .from("notifications")
        .insert({
          user_id: license.user_id,
          type: "license",
          action: pendingAction,
          title: `Lisensi ${license.license_level} segera berakhir`,
          message: `Lisensi Anda berakhir ${formatDate(license.expiry_date)} (H-${daysUntilExpiry}). Daftar refreshing wasit melalui koordinator AFP Sulsel.`,
          entity_type: license.entity_type,
          entity_id: license.id,
        })
        .select("id")
        .single();
      if (notificationError || !notification) {
        console.error("License expiry in-app notification insert failed", {
          entity_type: license.entity_type,
        });
        continue;
      }
      notificationId = notification.id;
      remindersCreated += 1;
    }

    const delivery = await sendLicenseExpiryWhatsApp(supabase, phoneByUser.get(license.user_id), {
      refereeName: profile.full_name,
      licenseLevel: license.license_level,
      expiryDate: formatDate(license.expiry_date),
      daysUntilExpiry,
    });
    if (delivery === "sent") {
      whatsappSent += 1;
      await supabase.from("notifications").update({ action: sentAction }).eq("id", notificationId);
    } else if (delivery === "skipped") {
      whatsappSkipped += 1;
    } else {
      whatsappFailed += 1;
    }
  }

  return Response.json({
    success: true,
    scan_date: today,
    candidates: candidates.length,
    in_app_created: remindersCreated,
    whatsapp_sent: whatsappSent,
    whatsapp_skipped: whatsappSkipped,
    whatsapp_failed: whatsappFailed,
  });
}
