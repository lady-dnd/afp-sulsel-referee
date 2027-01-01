import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const databaseMigration = readFileSync(
  `${process.cwd()}/database/migrations/20261231090000_registration_onboarding_dossier.sql`,
  "utf8",
);
const supabaseMigration = readFileSync(
  `${process.cwd()}/supabase/migrations/20261231090000_registration_onboarding_dossier.sql`,
  "utf8",
);
const hardenedMigration = readFileSync(
  `${process.cwd()}/database/migrations/20261231110000_harden_registration_onboarding.sql`,
  "utf8",
);
const hardenedSupabaseMigration = readFileSync(
  `${process.cwd()}/supabase/migrations/20261231110000_harden_registration_onboarding.sql`,
  "utf8",
);
const submitRepairMigration = readFileSync(
  `${process.cwd()}/database/migrations/20261231140000_fix_registration_submit_role_requirements.sql`,
  "utf8",
);
const submitRepairSupabaseMigration = readFileSync(
  `${process.cwd()}/supabase/migrations/20261231140000_fix_registration_submit_role_requirements.sql`,
  "utf8",
);
const schoolProfileMigration = readFileSync(
  `${process.cwd()}/database/migrations/20261231130000_school_onboarding_auto_profile_and_dossier_payload.sql`,
  "utf8",
);
const schoolProfileSupabaseMigration = readFileSync(
  `${process.cwd()}/supabase/migrations/20261231130000_school_onboarding_auto_profile_and_dossier_payload.sql`,
  "utf8",
);
const grantRepairMigration = readFileSync(
  `${process.cwd()}/database/migrations/20261231100000_repair_registration_review_profile_grants.sql`,
  "utf8",
);
const grantRepairSupabaseMigration = readFileSync(
  `${process.cwd()}/supabase/migrations/20261231100000_repair_registration_review_profile_grants.sql`,
  "utf8",
);

describe("registration onboarding dossier", () => {
  it("keeps database drafts mirrored", () => {
    expect(databaseMigration).toBe(supabaseMigration);
  });

  it("defines role-aware required evidence and review states", () => {
    expect(databaseMigration).toContain("submit_registration_review");
    expect(databaseMigration).toContain("get_registration_dossier");
    expect(databaseMigration).toContain("account_registration_documents");
    expect(databaseMigration).toContain("ORGANIZER_ASSIGNMENT");
    expect(databaseMigration).toContain("CLUB_ASSIGNMENT");
    expect(databaseMigration).toContain("SCHOOL_ASSIGNMENT");
    expect(databaseMigration).toContain("upsert_registration_document");
    expect(databaseMigration).toContain("DOCUMENT_NOT_ALLOWED_FOR_ROLE");
  });

  it("blocks approval until the dossier is submitted and required evidence exists", () => {
    expect(databaseMigration).toContain("REGISTRATION_NOT_SUBMITTED_FOR_REVIEW");
    expect(databaseMigration).toContain("REGISTRATION_PROFILE_INCOMPLETE");
    expect(databaseMigration).toContain("REGISTRATION_KTP_INCOMPLETE");
    expect(databaseMigration).toContain("request_registration_changes");
    expect(databaseMigration).toContain("changes_required");
  });

  it("grants the new profile review columns to authenticated users", () => {
    expect(grantRepairMigration).toBe(grantRepairSupabaseMigration);
    expect(grantRepairMigration).toContain("registration_review_status");
    expect(grantRepairMigration).toContain("registration_review_notes");
    expect(grantRepairMigration).toContain("TO authenticated, anon");
  });

  it("mirrors and hardens the canonical submission model", () => {
    expect(hardenedMigration).toBe(hardenedSupabaseMigration);
    expect(hardenedMigration).toContain("registration_submissions");
    expect(hardenedMigration).toContain("registration_documents");
    expect(hardenedMigration).toContain("account-registration-documents");
    expect(hardenedMigration).toContain("5242880");
    expect(hardenedMigration).toContain("needs_revision");
    expect(hardenedMigration).toContain("save_registration_onboarding_payload");
    expect(hardenedMigration).toContain("payload jsonb");
  });

  it("limits approval RPC access to provincial and super administrators", () => {
    expect(hardenedMigration).toContain("super_admin");
    expect(hardenedMigration).toContain("public.is_admin_provinsi(_admin_id)");
    expect(hardenedMigration).not.toContain("admin_kab_kota")
  });

  it("auto-profiles approved school accounts and mirrors dossier payload", () => {
    expect(schoolProfileMigration).toContain("'payload', coalesce(v_submission.payload");
    expect(schoolProfileMigration).toBe(schoolProfileSupabaseMigration);
    expect(schoolProfileMigration).toContain("school_managers");
    expect(schoolProfileMigration).toContain("REGISTRATION_SCHOOL_PROFILE_INCOMPLETE");
  });

  it("uses the NPSN API and keeps region entry non-repeating", () => {
    const profileRoute = readFileSync(`${process.cwd()}/src/routes/profile.complete.tsx`, "utf8");
    expect(profileRoute).toContain("searchSchoolsSulsel");
    expect(profileRoute).toContain("findUniqueSchoolByNpsn");
    expect(profileRoute).not.toContain("<Label>AFK / Kabupaten-Kota *</Label>");
  });

  it("does not reinitialize the onboarding draft on profile refetch", () => {
    const profileRoute = readFileSync(`${process.cwd()}/src/routes/profile.complete.tsx`, "utf8");
    expect(profileRoute).toContain("initializedDraftUserId.current === user.id");
    expect(profileRoute).toContain("initializedDraftUserId.current = user.id");
  });

  it("surfaces revision instructions on pending approval", () => {
    const pendingRoute = readFileSync(`${process.cwd()}/src/routes/pending-approval.tsx`, "utf8");
    expect(pendingRoute).toContain("Perbaikan diperlukan");
    expect(pendingRoute).toContain("Perbaiki Pendaftaran");
  });

  it("checks only canonical role-required documents in approval", () => {
    const approvalRoute = readFileSync(`${process.cwd()}/src/routes/user-approvals.tsx`, "utf8");
    expect(approvalRoute).toContain('? ["ktp", "organizer_assignment"]');
    expect(approvalRoute).toContain('? ["ktp", "school_assignment"]');
    expect(approvalRoute).toContain('? ["ktp", "coach_recommendation"]');
    expect(approvalRoute).toContain('? ["ktp", "player_identity"]');
  });

  it("shows Pelatih and Pemain identity payloads in the approval dossier", () => {
    const approvalRoute = readFileSync(`${process.cwd()}/src/routes/user-approvals.tsx`, "utf8");
    expect(approvalRoute).toContain("Data Kepelatihan dari Pendaftaran");
    expect(approvalRoute).toContain("coach_license_level");
    expect(approvalRoute).toContain("Data Pemain dari Pendaftaran");
    expect(approvalRoute).toContain("primary_position");
  });

  it("deletes rejected accounts through the server task", () => {
    const registrationsHook = readFileSync(`${process.cwd()}/src/hooks/useRegistrations.ts`, "utf8");
    const deleteTask = readFileSync(`${process.cwd()}/src/server/edge/delete-user.ts`, "utf8");
    const cleanupHelper = readFileSync(`${process.cwd()}/src/server/edge/_shared/account-cleanup.ts`, "utf8");
    expect(registrationsHook).toContain('body: { user_id: userId, registration_rejection: true }');
    expect(deleteTask).toContain("removeRegistrationDocuments");
    expect(cleanupHelper).toContain('"account-registration-documents"');
    expect(deleteTask).toContain("registration_rejection");
  });

  it("uses inline signed preview instead of attachment download", () => {
    const signedUrlHook = readFileSync(`${process.cwd()}/src/hooks/useSignedUrl.ts`, "utf8");
    const approvalRoute = readFileSync(`${process.cwd()}/src/routes/user-approvals.tsx`, "utf8");
    expect(signedUrlHook).toContain("createSignedPreviewUrl");
    expect(signedUrlHook).toContain("createSignedUrl(path, 300)");
    expect(approvalRoute).toContain("createSignedPreviewUrl");
    expect(approvalRoute).not.toContain("createSignedDownloadUrl");
    expect(approvalRoute).toContain("Preview Dokumen");
  });

  it("requires profile photo only for referee submissions", () => {
    expect(submitRepairMigration).toBe(submitRepairSupabaseMigration);
    expect(submitRepairMigration).toContain("IF v_profile.requested_role = 'wasit' THEN");
    expect(submitRepairMigration).toContain("v_profile.profile_photo_url IS NULL");
    expect(submitRepairMigration).not.toContain("IF v_profile.profile_photo_url IS NULL\n    AND NOT EXISTS");
  });

  it("scopes owner and administrator document access", () => {
    expect(databaseMigration).toContain("Registration documents owner read");
    expect(databaseMigration).toContain("Registration documents admin review");
    expect(databaseMigration).toContain("FORBIDDEN_REGION_SCOPE");
  });
});
