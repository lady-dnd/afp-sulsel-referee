import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type {
  PlayerAcademicTier,
  PlayerDocumentType,
  PlayerVerificationStatus,
} from "@/lib/playerIdentity";

export interface PlayerRow {
  id: string;
  player_id_number: string;
  nik: string;
  nisn: string | null;
  full_name: string;
  nickname: string | null;
  gender: "M" | "F";
  birth_place: string;
  date_of_birth: string;
  blood_type: string | null;
  height_cm: number | null;
  weight_kg: number | null;
  dominant_foot: "left" | "right" | "both" | null;
  primary_position: "anchor" | "flank" | "pivot" | "goalkeeper" | null;
  kabupaten_kota_id: string;
  registered_school_id?: string | null;
  registered_club_id?: string | null;
  photo_url: string | null;
  barcode_value: string;
  is_verified: boolean;
  verification_status: PlayerVerificationStatus;
  verified_by: string | null;
  verified_at: string | null;
  identity_locked_at: string | null;
  rejection_reason: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface PlayerAcademicHistoryRow {
  id: string;
  player_id: string;
  tier: PlayerAcademicTier;
  institution_name: string;
  npsn_or_code: string | null;
  student_id_number: string | null;
  year_start: number;
  year_end: number | null;
  is_current: boolean;
  status: "aktif" | "tamat" | "pindah";
  created_at: string;
}

export interface PlayerVerificationDocumentRow {
  id: string;
  player_id: string;
  document_type: PlayerDocumentType;
  document_number: string | null;
  file_url: string;
  is_valid: boolean | null;
  verified_by: string | null;
  verified_at: string | null;
  notes: string | null;
  uploaded_by: string;
  created_at: string;
}

export interface PublicPlayerPassport {
  player_id_number: string;
  full_name: string;
  nickname: string | null;
  photo_url: string;
  category: string;
  age_years: number;
  current_tier: PlayerAcademicTier | null;
  current_institution: string | null;
  kabupaten_kota_name: string | null;
  verification_label: string;
  academic_history: Array<
    Pick<
      PlayerAcademicHistoryRow,
      "tier" | "institution_name" | "year_start" | "year_end" | "status" | "is_current"
    >
  >;
}

type PlayerTable<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

type PlayerTables = {
  players: PlayerTable<
    PlayerRow,
    Omit<
      PlayerRow,
      | "id"
      | "player_id_number"
      | "barcode_value"
      | "is_verified"
      | "verification_status"
      | "verified_by"
      | "verified_at"
      | "identity_locked_at"
      | "rejection_reason"
      | "created_at"
      | "updated_at"
    > &
      Partial<
        Pick<
          PlayerRow,
          | "id"
          | "player_id_number"
          | "barcode_value"
          | "is_verified"
          | "verification_status"
          | "verified_by"
          | "verified_at"
          | "identity_locked_at"
          | "rejection_reason"
          | "created_at"
          | "updated_at"
        >
      >,
    Partial<PlayerRow>
  >;
  player_academic_history: PlayerTable<
    PlayerAcademicHistoryRow,
    Omit<PlayerAcademicHistoryRow, "id" | "created_at"> &
      Partial<Pick<PlayerAcademicHistoryRow, "id" | "created_at">>,
    Partial<PlayerAcademicHistoryRow>
  >;
  player_verification_documents: PlayerTable<
    PlayerVerificationDocumentRow,
    Omit<
      PlayerVerificationDocumentRow,
      "id" | "is_valid" | "verified_by" | "verified_at" | "notes" | "created_at"
    > &
      Partial<
        Pick<
          PlayerVerificationDocumentRow,
          "id" | "is_valid" | "verified_by" | "verified_at" | "notes" | "created_at"
        >
      >,
    Partial<PlayerVerificationDocumentRow>
  >;
  player_verification_audit: PlayerTable<
    {
      id: string;
      player_id: string;
      document_id: string | null;
      actor_id: string;
      action: "player_status_changed" | "document_reviewed" | "identity_corrected";
      old_status: string | null;
      new_status: string | null;
      note: string | null;
      created_at: string;
    },
    never,
    never
  >;
};

export type PlayerDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables" | "Enums" | "Functions"> & {
    Tables: PlayerTables;
    Views: Database["public"]["Views"];
    Enums: Database["public"]["Enums"] & {
      player_academic_tier: PlayerAcademicTier;
      player_verification_status: PlayerVerificationStatus;
      player_document_type: PlayerDocumentType;
    };
    Functions: Database["public"]["Functions"] & {
      verify_player_passport: {
        Args: { p_barcode: string };
        Returns: PublicPlayerPassport[];
      };
    };
    CompositeTypes: Database["public"]["CompositeTypes"];
  };
};

export interface PlayerQueryError {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
}

export interface PlayerQueryBuilder<Row> {
  select(columns?: string): this;
  eq(column: string, value: unknown): this;
  in(column: string, values: readonly unknown[]): this;
  order(column: string, options?: { ascending?: boolean; nullsFirst?: boolean }): this;
  insert(values: unknown): this;
  update(values: Partial<Row>): this;
  delete(): this;
  maybeSingle(): Promise<{ data: Row | null; error: PlayerQueryError | null }>;
  single(): Promise<{ data: Row | null; error: PlayerQueryError | null }>;
  then<TResult1 = { data: Row[] | null; error: PlayerQueryError | null }, TResult2 = never>(
    onfulfilled?:
      | ((value: {
          data: Row[] | null;
          error: PlayerQueryError | null;
        }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2>;
}

export interface PlayerStorageBucket {
  upload(
    path: string,
    file: File,
    options?: { contentType?: string; upsert?: boolean },
  ): Promise<{ data: unknown; error: PlayerQueryError | null }>;
  remove(paths: readonly string[]): Promise<{ data: unknown; error: PlayerQueryError | null }>;
  createSignedUrl(
    path: string,
    expiresIn: number,
  ): Promise<{ data: { signedUrl: string } | null; error: PlayerQueryError | null }>;
}

export interface PlayerQueryClient {
  from(table: "players"): PlayerQueryBuilder<PlayerRow>;
  from(table: "player_academic_history"): PlayerQueryBuilder<PlayerAcademicHistoryRow>;
  from(table: "player_verification_documents"): PlayerQueryBuilder<PlayerVerificationDocumentRow>;
  rpc(
    name: "verify_player_passport",
    args: { p_barcode: string },
  ): Promise<{ data: PublicPlayerPassport[] | null; error: PlayerQueryError | null }>;
  storage: {
    from(bucket: "player-verification"): PlayerStorageBucket;
  };
}

export function withPlayerTypes(client: SupabaseClient<Database>): PlayerQueryClient {
  return client as unknown as PlayerQueryClient;
}
