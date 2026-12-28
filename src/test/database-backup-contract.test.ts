import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BACKUP_TABLES } from "@/server/edge/backup-database";

const supabaseMigration = readFileSync("supabase/migrations/20261228000000_database_backups.sql", "utf8");
const databaseMigration = readFileSync("database/migrations/20261228000000_database_backups.sql", "utf8");

describe("database backup migration contract", () => {
  it("keeps Supabase and offline migration mirrors identical", () => {
    expect(supabaseMigration).toBe(databaseMigration);
  });

  it("creates backup settings and run history with a private bucket", () => {
    expect(supabaseMigration).toContain("public.database_backup_settings");
    expect(supabaseMigration).toContain("public.database_backup_runs");
    expect(supabaseMigration).toContain("'database-backups'");
    expect(supabaseMigration).toContain("public = false");
    expect(supabaseMigration).toContain("ENABLE ROW LEVEL SECURITY");
    expect(supabaseMigration).toContain("is_admin_provinsi(auth.uid())");
  });

  it("starts and commits the migration transaction explicitly", () => {
    expect(supabaseMigration.startsWith("BEGIN;")).toBe(true);
    expect(supabaseMigration.trim().endsWith("COMMIT;")).toBe(true);
  });

  it("includes the main application domains in the backup table set", () => {
    for (const table of [
      "profiles",
      "user_roles",
      "events",
      "event_assignments",
      "honors",
      "evaluations",
      "schools",
      "clubs",
      "players",
      "event_teams",
      "match_lineups",
      "match_player_checkins",
      "tournament_certificates",
    ]) {
      expect(BACKUP_TABLES).toContain(table);
    }
  });

  it("uploads to Drive whenever Drive is enabled, not only automatic runs", () => {
    const backupSource = readFileSync("src/server/edge/backup-database.ts", "utf8");
    expect(backupSource).toContain("if (settings.google_drive_enabled === true)");
  });

  it("allows the cron endpoint to read secrets from process.env fallback", () => {
    const cronSource = readFileSync("src/server/edge/backup-run.ts", "utf8");
    expect(cronSource).toContain("typeof process !== \"undefined\"");
    expect(cronSource).toContain("BACKUP_CRON_SECRET");
  });

  it("does not include private credential or secret tables", () => {
    expect(BACKUP_TABLES).not.toContain("private_whatsapp_settings");
    expect(BACKUP_TABLES).not.toContain("event_applicant_contacts");
    expect(BACKUP_TABLES).not.toContain("referee_contacts");
  });
});
