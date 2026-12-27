import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const hookSource = readFileSync(`${root}/src/hooks/useEventAssignments.ts`, "utf8");
const migrationSource = readFileSync(`${root}/src/test/fixtures/migrations/20260909120000_phase_8_9_assignment_state_machine.sql`, "utf8");
const refereeEventsSource = readFileSync(`${root}/src/hooks/useRefereeEvents.ts`, "utf8");
const assignmentIntegrityMigration = readFileSync(
  `${root}/database/migrations/0064_referee_assignment_integrity_and_cancelled_visibility.sql`,
  "utf8",
);
const assignPageSource = readFileSync(`${root}/src/routes/events.$id.assign-referees.tsx`, "utf8");

describe("event assignment canonical state machine", () => {
  it("uses the canonical status domain and transition RPC", () => {
    expect(hookSource).toContain("isCanonicalAssignmentStatus");
    expect(hookSource).toContain("transition_event_assignment_status");
    expect(hookSource).toContain('"pending"');
    expect(hookSource).toContain('"confirmed"');
    expect(hookSource).toContain('"declined"');
    expect(hookSource).toContain('"cancelled"');
  });

  it("enforces the database canonical status and transition guard", () => {
    expect(migrationSource).toContain("event_assignments_status_check");
    expect(migrationSource).toContain("'pending'::text");
    expect(migrationSource).toContain("'confirmed'::text");
    expect(migrationSource).toContain("'declined'::text");
    expect(migrationSource).toContain("'cancelled'::text");
    expect(migrationSource).toContain("transition_event_assignment_status");
    expect(migrationSource).toContain("INVALID_TRANSITION");
    expect(migrationSource).toContain("UNAUTHORIZED_ACTOR");
    expect(migrationSource).toContain("CONCURRENT_STATUS_CHANGE");
  });

  it("keeps multi-day active assignments visible and excludes soft-deleted conflicts", () => {
    expect(refereeEventsSource).toContain("assignment.event?.end_date || assignment.event?.start_date");
    expect(refereeEventsSource).toContain('.is("deleted_at", null)');
    expect(hookSource).toContain('.in("status", ["pending", "confirmed"])');
    expect(hookSource).toContain('.is("deleted_at", null)');
  });

  it("requires cancellation reasons and sends the same in-app cancellation notice", () => {
    expect(hookSource).toContain("reason: string");
    expect(hookSource).toContain("Alasan pembatalan wajib diisi");
    expect(hookSource).toContain('action: "cancelled"');
    expect(hookSource).toContain("Penugasan Dibatalkan");
    expect(assignPageSource).toContain('aria-label="Alasan pembatalan"');
    expect(assignPageSource).toContain("reason: cancellationReason");
  });

  it("installs backend overlap/fitness validation and own cancelled-assignment reads", () => {
    expect(assignmentIntegrityMigration).toContain("CREATE TRIGGER validate_assignment_trigger");
    expect(assignmentIntegrityMigration).toContain("REFEREE_FITNESS_FAILED");
    expect(assignmentIntegrityMigration).toContain("assignment.deleted_at IS NULL");
    expect(assignmentIntegrityMigration).toContain("assigned_event.deleted_at IS NULL");
    expect(assignmentIntegrityMigration).toContain("Referees can view their own assignments");
    expect(hookSource).toContain("Wasit tidak dapat ditugaskan karena tes fisik terakhir tidak lulus");
  });
});
