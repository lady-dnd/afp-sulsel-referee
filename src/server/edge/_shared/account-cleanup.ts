import type { SupabaseClient } from "@/server/edge-runtime";

interface CleanupResult<T> {
  data: T | null;
  error: { message?: string } | null;
}

interface CleanupQuery extends PromiseLike<CleanupResult<unknown[]>> {
  eq(column: string, value: unknown): CleanupQuery;
  or(filters: string): CleanupQuery;
  limit(count: number): CleanupQuery;
}

interface CleanupDatabase {
  from(table: string): {
    select(columns: string): CleanupQuery;
  };
}

interface StorageObject {
  id: string | null;
  name: string;
}

interface RegistrationDocumentStorage {
  storage: {
    from(bucket: "account-registration-documents"): {
      list(path: string, options: { limit: number; offset: number }): Promise<CleanupResult<StorageObject[]>>;
      remove(paths: string[]): Promise<CleanupResult<unknown>>;
    };
  };
}

const OPERATIONAL_HISTORY_CHECKS = [
  { table: "event_assignments", columns: ["referee_id"] },
  { table: "event_approvals", columns: ["approved_by"] },
  { table: "events", columns: ["created_by", "organizer_user_id"] },
  { table: "event_teams", columns: ["manager_user_id", "registered_by"] },
  { table: "club_managers", columns: ["user_id"] },
  { table: "school_managers", columns: ["user_id"] },
  { table: "clubs", columns: ["owner_user_id"] },
  { table: "schools", columns: ["owner_user_id"] },
  { table: "players", columns: ["user_id", "created_by"] },
  { table: "player_verification_documents", columns: ["uploaded_by", "verified_by"] },
  { table: "player_verification_audit", columns: ["actor_id"] },
  { table: "affiliation_requests", columns: ["subject_user_id", "created_by", "reviewed_by"] },
  { table: "player_identity_correction_requests", columns: ["requested_by", "reviewed_by"] },
  { table: "player_mutation_requests", columns: ["requested_by", "target_reviewed_by", "provincial_reviewed_by"] },
  { table: "evaluations", columns: ["referee_id", "evaluator_id"] },
  { table: "referee_contacts", columns: ["referee_id"] },
  { table: "referee_assessments", columns: ["referee_id", "assessor_id"] },
  { table: "referee_licenses", columns: ["user_id", "verified_by"] },
  { table: "referee_fitness_tests", columns: ["user_id", "assessor_id"] },
  {
    table: "event_matches",
    columns: ["referee_1_id", "referee_2_id", "referee_3_id", "timekeeper_id", "match_commissioner_id", "finalized_by"],
  },
  { table: "match_incidents", columns: ["recorded_by"] },
  { table: "match_player_checkins", columns: ["checked_in_by", "undone_by"] },
  { table: "match_player_checkin_audit", columns: ["performed_by"] },
  { table: "match_lineup_change_requests", columns: ["requested_by", "reviewed_by"] },
  { table: "match_sheet_referee_approvals", columns: ["signer_id"] },
  { table: "match_card_fines", columns: ["paid_by", "paid_to"] },
  { table: "learning_materials", columns: ["created_by"] },
  { table: "learning_progress", columns: ["user_id"] },
  { table: "learning_quizzes", columns: ["created_by"] },
  { table: "learning_quiz_attempts", columns: ["user_id"] },
  { table: "course_packages", columns: ["created_by"] },
  { table: "course_sessions", columns: ["created_by"] },
  { table: "course_participants", columns: ["referee_id"] },
  { table: "referee_cpd_records", columns: ["referee_id", "submitted_by", "verified_by"] },
  { table: "cpd_evidence", columns: ["uploaded_by"] },
  { table: "cpd_audit_logs", columns: ["performed_by"] },
  { table: "learning_course_certificates", columns: ["user_id"] },
  { table: "quiz_categories", columns: ["created_by"] },
  { table: "quiz_questions", columns: ["created_by", "updated_by"] },
  { table: "quiz_question_versions", columns: ["published_by"] },
  { table: "quiz_packages", columns: ["created_by"] },
  { table: "quiz_assignments", columns: ["created_by"] },
  { table: "quiz_assignment_participants", columns: ["referee_id"] },
  { table: "quiz_attempts", columns: ["referee_id", "submitted_by"] },
  { table: "quiz_results", columns: ["referee_id", "calculated_by"] },
  { table: "quiz_answer_reviews", columns: ["reviewer_id"] },
  { table: "quiz_audit_logs", columns: ["performed_by"] },
  { table: "honors", columns: ["referee_id", "verified_by", "disbursed_by"] },
  { table: "audit_logs", columns: ["actor_id"] },
  { table: "whatsapp_audit_logs", columns: ["actor_id"] },
  { table: "tournament_official_directory", columns: ["user_id", "created_by"] },
] as const;

export async function hasOperationalHistory(
  supabase: SupabaseClient,
  userId: string,
): Promise<boolean> {
  const database = supabase as unknown as CleanupDatabase;
  for (const check of OPERATIONAL_HISTORY_CHECKS) {
    const filters = check.columns.map((column) => `${column}.eq.${userId}`).join(",");
    const { data, error } = await database
      .from(check.table)
      .select("id")
      .or(filters)
      .limit(1);
    if (error) throw new Error("OPERATIONAL_HISTORY_CHECK_FAILED");
    if (Array.isArray(data) && data.length > 0) return true;
  }
  return false;
}

export async function removeRegistrationDocuments(
  supabase: SupabaseClient,
  userId: string,
): Promise<number> {
  const storage = (supabase as unknown as RegistrationDocumentStorage).storage
    .from("account-registration-documents");
  const filePaths: string[] = [];

  const visit = async (path: string): Promise<void> => {
    let offset = 0;
    while (true) {
      const { data, error } = await storage.list(path, { limit: 1000, offset });
      if (error) throw new Error("REGISTRATION_DOCUMENT_LIST_FAILED");
      const entries = data ?? [];
      for (const entry of entries) {
        const entryPath = `${path}/${entry.name}`;
        if (entry.id === null) await visit(entryPath);
        else filePaths.push(entryPath);
      }
      if (entries.length < 1000) break;
      offset += entries.length;
    }
  };

  await visit(userId);
  for (let start = 0; start < filePaths.length; start += 100) {
    const { error } = await storage.remove(filePaths.slice(start, start + 100));
    if (error) throw new Error("REGISTRATION_DOCUMENT_REMOVE_FAILED");
  }
  return filePaths.length;
}