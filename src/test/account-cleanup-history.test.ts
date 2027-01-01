import { describe, expect, it } from "vitest";
import { hasOperationalHistory } from "@/server/edge/_shared/account-cleanup";

const expectedChecks = [
  ["event_assignments", ["referee_id"]],
  ["event_approvals", ["approved_by"]],
  ["events", ["created_by", "organizer_user_id"]],
  ["event_teams", ["manager_user_id", "registered_by"]],
  ["club_managers", ["user_id"]],
  ["school_managers", ["user_id"]],
  ["clubs", ["owner_user_id"]],
  ["schools", ["owner_user_id"]],
  ["players", ["user_id", "created_by"]],
  ["player_verification_documents", ["uploaded_by", "verified_by"]],
  ["player_verification_audit", ["actor_id"]],
  ["affiliation_requests", ["subject_user_id", "created_by", "reviewed_by"]],
  ["player_identity_correction_requests", ["requested_by", "reviewed_by"]],
  ["player_mutation_requests", ["requested_by", "target_reviewed_by", "provincial_reviewed_by"]],
  ["evaluations", ["referee_id", "evaluator_id"]],
  ["referee_contacts", ["referee_id"]],
  ["referee_assessments", ["referee_id", "assessor_id"]],
  ["referee_licenses", ["user_id", "verified_by"]],
  ["referee_fitness_tests", ["user_id", "assessor_id"]],
  ["event_matches", ["referee_1_id", "referee_2_id", "referee_3_id", "timekeeper_id", "match_commissioner_id", "finalized_by"]],
  ["match_incidents", ["recorded_by"]],
  ["match_player_checkins", ["checked_in_by", "undone_by"]],
  ["match_player_checkin_audit", ["performed_by"]],
  ["match_lineup_change_requests", ["requested_by", "reviewed_by"]],
  ["match_sheet_referee_approvals", ["signer_id"]],
  ["match_card_fines", ["paid_by", "paid_to"]],
  ["learning_materials", ["created_by"]],
  ["learning_progress", ["user_id"]],
  ["learning_quizzes", ["created_by"]],
  ["learning_quiz_attempts", ["user_id"]],
  ["course_packages", ["created_by"]],
  ["course_sessions", ["created_by"]],
  ["course_participants", ["referee_id"]],
  ["referee_cpd_records", ["referee_id", "submitted_by", "verified_by"]],
  ["cpd_evidence", ["uploaded_by"]],
  ["cpd_audit_logs", ["performed_by"]],
  ["learning_course_certificates", ["user_id"]],
  ["quiz_categories", ["created_by"]],
  ["quiz_questions", ["created_by", "updated_by"]],
  ["quiz_question_versions", ["published_by"]],
  ["quiz_packages", ["created_by"]],
  ["quiz_assignments", ["created_by"]],
  ["quiz_assignment_participants", ["referee_id"]],
  ["quiz_attempts", ["referee_id", "submitted_by"]],
  ["quiz_results", ["referee_id", "calculated_by"]],
  ["quiz_answer_reviews", ["reviewer_id"]],
  ["quiz_audit_logs", ["performed_by"]],
  ["honors", ["referee_id", "verified_by", "disbursed_by"]],
  ["audit_logs", ["actor_id"]],
  ["whatsapp_audit_logs", ["actor_id"]],
  ["tournament_official_directory", ["user_id", "created_by"]],
] as const;

function makeDatabase(historyTable?: string) {
  const queries: Array<{ table: string; filters: string }> = [];
  const database = {
    from(table: string) {
      return {
        select() {
          return {
            or(filters: string) {
              queries.push({ table, filters });
              return {
                limit: async () => ({
                  data: table === historyTable ? [{ id: "history" }] : [],
                  error: null,
                }),
              };
            },
          };
        },
      };
    },
  };
  return { database: database as never, queries };
}

describe("account cleanup history protection", () => {
  it("checks operational ownership and audit relations before allowing deletion", async () => {
    const { database, queries } = makeDatabase();

    await expect(hasOperationalHistory(database, "user-1")).resolves.toBe(false);
    expect(queries).toEqual(expectedChecks.map(([table, columns]) => ({
      table,
      filters: columns.map((column) => `${column}.eq.user-1`).join(","),
    })));
  });

  it("stops when a historical record is found", async () => {
    const { database, queries } = makeDatabase("tournament_official_directory");

    await expect(hasOperationalHistory(database, "user-1")).resolves.toBe(true);
    expect(queries.at(-1)).toEqual({
      table: "tournament_official_directory",
      filters: "user_id.eq.user-1,created_by.eq.user-1",
    });
  });
});