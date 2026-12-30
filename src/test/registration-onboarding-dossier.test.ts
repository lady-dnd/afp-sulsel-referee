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

  it("scopes owner and administrator document access", () => {
    expect(databaseMigration).toContain("Registration documents owner read");
    expect(databaseMigration).toContain("Registration documents admin review");
    expect(databaseMigration).toContain("FORBIDDEN_REGION_SCOPE");
  });
});
