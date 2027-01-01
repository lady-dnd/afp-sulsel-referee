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

export async function hasOperationalHistory(
  supabase: SupabaseClient,
  userId: string,
): Promise<boolean> {
  const database = supabase as unknown as CleanupDatabase;
  const checks: Array<(query: CleanupQuery) => CleanupQuery> = [
    (query) => query.eq("referee_id", userId),
    (query) => query.or(`created_by.eq.${userId},organizer_user_id.eq.${userId}`),
    (query) => query.or(`manager_user_id.eq.${userId},registered_by.eq.${userId}`),
    (query) => query.eq("user_id", userId),
    (query) => query.eq("user_id", userId),
    (query) => query.eq("owner_user_id", userId),
    (query) => query.eq("owner_user_id", userId),
    (query) => query.or(`user_id.eq.${userId},created_by.eq.${userId}`),
    (query) => query.eq("referee_id", userId),
    (query) => query.eq("user_id", userId),
  ];
  const tables = [
    "event_assignments",
    "events",
    "event_teams",
    "club_managers",
    "school_managers",
    "clubs",
    "schools",
    "players",
    "honors",
    "tournament_official_directory",
  ];

  for (let index = 0; index < tables.length; index += 1) {
    const { data, error } = await checks[index]!(
      database.from(tables[index]!).select("id").limit(1),
    );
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