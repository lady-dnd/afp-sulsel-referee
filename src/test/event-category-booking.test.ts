import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const databaseMigration = readFileSync(
  `${process.cwd()}/database/migrations/0052_category_scoped_event_booking.sql`,
  "utf8",
);
const supabaseMigration = readFileSync(
  `${process.cwd()}/supabase/migrations/0052_category_scoped_event_booking.sql`,
  "utf8",
);
const drizzleMigration = readFileSync(
  `${process.cwd()}/drizzle/migrations/0013_category_scoped_event_booking.sql`,
  "utf8",
);
const eventHook = readFileSync(`${process.cwd()}/src/hooks/useEvents.ts`, "utf8");
const submitRoute = readFileSync(`${process.cwd()}/src/routes/events.submit.tsx`, "utf8");
const editRoute = readFileSync(`${process.cwd()}/src/routes/events.$id.edit.tsx`, "utf8");
const approvalDossier = readFileSync(
  `${process.cwd()}/src/components/events/EventApprovalDossier.tsx`,
  "utf8",
);

function migrationBody(sql: string): string {
  return sql.replace(/^--.*(?:\r?\n|$)/gm, "").trim();
}

describe("category-scoped event booking", () => {
  it("keeps database and Supabase migration copies identical", () => {
    expect(migrationBody(supabaseMigration)).toBe(migrationBody(databaseMigration));
    expect(drizzleMigration).toContain(
      "IS NOT DISTINCT FROM NULLIF(pg_catalog.lower(pg_catalog.btrim(NEW.category)), '')",
    );
  });

  it("enforces category-aware overlap checks in the trigger and read RPCs", () => {
    expect(databaseMigration).toContain("IF p_kabupaten_kota_id IS NULL THEN");
    expect(databaseMigration).toContain("public.submit_event_with_details_rpc(");
    expect(databaseMigration).toContain(
      "UPDATE OF kabupaten_kota_id, date, start_date, end_date, category, status, deleted_at",
    );
    expect(databaseMigration).toContain(
      "IS NOT DISTINCT FROM NULLIF(pg_catalog.lower(pg_catalog.btrim(NEW.category)), '')",
    );
    expect(databaseMigration).toContain("public.check_event_schedule_conflict_by_category");
    expect(databaseMigration).toContain("public.get_booked_event_dates_by_category");
    expect(databaseMigration).toContain("category text");
  });

  it("passes the selected or existing event category through all booking views", () => {
    expect(eventHook).toContain('"get_booked_event_dates_by_category"');
    expect(submitRoute).toContain("findRangeConflict(startDate, endDate, bookedRanges, formData.category)");
    expect(submitRoute).toContain("isDateBooked(date, bookedRanges, formData.category)");
    expect(editRoute).toContain("findRangeConflict(startDate, endDate, bookedRanges, formData.category)");
    expect(editRoute).toContain("isDateBooked(date, bookedRanges, formData.category)");
    expect(approvalDossier).toContain("event.category,");
  });
});