import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  withPlayerTypes,
  type PlayerAcademicHistoryRow,
  type PlayerRow,
  type PlayerVerificationDocumentRow,
  type PublicPlayerPassport,
} from "@/integrations/supabase/playerTypes";
import type {
  PlayerAcademicTier,
  PlayerDocumentType,
  PlayerVerificationStatus,
} from "@/lib/playerIdentity";
import { useAuth } from "@/contexts/AuthContext";

const PLAYER_BUCKET = "player-verification";
const playerSupabase = withPlayerTypes(supabase);
const playerRpcClient = supabase as unknown as {
  rpc(name: string, args: Record<string, unknown>): Promise<{
    data: unknown;
    error: { code?: string; message: string } | null;
  }>;
};
const playerDirectoryClient = supabase as unknown as {
  rpc(name: string, args: Record<string, unknown>): Promise<{
    data: unknown;
    error: { message: string } | null;
  }>;
};

export interface PlayerRegistrationInput {
  registration_entity_type: "school" | "club";
  registration_entity_id: string;
  nik: string;
  nisn?: string;
  full_name: string;
  nickname?: string;
  gender: "M" | "F";
  birth_place: string;
  date_of_birth: string;
  blood_type?: string;
  height_cm?: number;
  weight_kg?: number;
  dominant_foot?: "left" | "right" | "both";
  primary_position?: "anchor" | "flank" | "pivot" | "goalkeeper";
  academic:
    | {
        tier: PlayerAcademicTier;
        school_id?: string;
        institution_name: string;
        npsn_or_code?: string;
        student_id_number?: string;
        year_start: number;
        year_end?: number;
        status: "aktif" | "tamat" | "pindah";
      }
    | undefined;
  club_id?: string;
  photo: File;
  documents: Array<{
    document_type: PlayerDocumentType;
    document_number?: string;
    file: File;
  }>;
}

function safeExtension(file: File): string {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension || !/^[a-z0-9]{2,5}$/.test(extension))
    throw new Error("Ekstensi berkas tidak valid.");
  return extension;
}

async function uploadPrivateFile(
  playerId: string,
  folder: "photo" | "documents",
  file: File,
): Promise<string> {
  const objectPath = `${playerId}/${folder}/${crypto.randomUUID()}.${safeExtension(file)}`;
  const { error } = await playerSupabase.storage.from(PLAYER_BUCKET).upload(objectPath, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
  return objectPath;
}

export function usePlayers(filters?: {
  status?: PlayerVerificationStatus;
  regionId?: string;
  tier?: PlayerAcademicTier;
  verificationQueue?: boolean;
}) {
  const { user, role, kabupatenKotaId } = useAuth();
  const effectiveRegion =
    role === "admin_kab_kota" ? (kabupatenKotaId ?? undefined) : filters?.regionId || undefined;

  return useQuery({
    queryKey: ["players", user?.id, filters, effectiveRegion],
    queryFn: async (): Promise<PlayerRow[]> => {
      if (filters?.verificationQueue) {
        const { data, error } = await supabase.rpc("get_pending_player_verifications", {
          p_status: filters.status ?? "pending",
          ...(effectiveRegion ? { p_kabupaten_kota_id: effectiveRegion } : {}),
          ...(filters.tier ? { p_tier: filters.tier } : {}),
        });
        if (error) throw error;
        return (data ?? []) as unknown as PlayerRow[];
      }

      let query = playerSupabase
        .from("players")
        .select("*")
        .order("created_at", { ascending: false });
      if (filters?.status) query = query.eq("verification_status", filters.status);
      if (effectiveRegion) query = query.eq("kabupaten_kota_id", effectiveRegion);
      if (filters?.tier) {
        const { data: historyRows, error: historyError } = await playerSupabase
          .from("player_academic_history")
          .select("player_id")
          .eq("tier", filters.tier);
        if (historyError) throw historyError;
        const playerIds = [...new Set((historyRows ?? []).map((row) => row.player_id))];
        if (!playerIds.length) return [];
        query = query.in("id", playerIds);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export interface PlayerAdminDirectoryPage {
  items: PlayerRow[];
  total: number;
  limit: number;
  offset: number;
}

export function usePlayerAdminDirectory(filters: {
  status: PlayerVerificationStatus | "all";
  regionId?: string;
  tier?: PlayerAcademicTier;
  search: string;
  page: number;
  pageSize?: number;
}) {
  const { user, role, kabupatenKotaId } = useAuth();
  const effectiveRegion = role === "admin_kab_kota"
    ? kabupatenKotaId ?? undefined
    : filters.regionId;

  return useQuery({
    queryKey: ["player-admin-directory", user?.id, filters, effectiveRegion],
    enabled: Boolean(user && (role === "admin_provinsi" || role === "admin_kab_kota")),
    queryFn: async (): Promise<PlayerAdminDirectoryPage> => {
      const limit = filters.pageSize ?? 50;
      const offset = filters.page * limit;
      const { data, error } = await playerDirectoryClient.rpc("get_player_admin_directory_rpc", {
        p_status: filters.status,
        p_region_id: effectiveRegion ?? null,
        p_tier: filters.tier ?? null,
        p_search: filters.search.trim() || null,
        p_limit: limit,
        p_offset: offset,
      });
      if (error) throw new Error(error.message);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("Data direktori pemain tidak valid.");
      }
      const page = data as Record<string, unknown>;
      if (!Array.isArray(page.items) || typeof page.total !== "number") {
        throw new Error("Data direktori pemain tidak valid.");
      }
      return {
        items: page.items as PlayerRow[],
        total: page.total,
        limit: typeof page.limit === "number" ? page.limit : limit,
        offset: typeof page.offset === "number" ? page.offset : offset,
      };
    },
  });
}

export function usePlayerDetails(playerId: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["player-details", user?.id, playerId],
    enabled: Boolean(user && playerId),
    queryFn: async () => {
      const playerResult = await playerSupabase
        .from("players")
        .select("*")
        .eq("id", playerId)
        .maybeSingle();
      if (playerResult.error) throw playerResult.error;
      const player = playerResult.data as PlayerRow | null;
      const [academicResult, documentsResult, clubAffiliationResult, registeredSchoolResult, registeredClubResult] =
        await Promise.all([
          playerSupabase
            .from("player_academic_history")
            .select("*")
            .eq("player_id", playerId)
            .order("year_start", { ascending: false }),
          playerSupabase
            .from("player_verification_documents")
            .select("*")
            .eq("player_id", playerId)
            .order("created_at", { ascending: false }),
          supabase
            .from("player_club_affiliations")
            .select(
              "id, club_id, is_active, started_at, clubs(id, name, logo_url, kabupaten_kota_id)",
            )
            .eq("player_id", playerId)
            .eq("is_active", true)
            .maybeSingle(),
          player?.registered_school_id
            ? supabase
                .from("schools")
                .select("id, name, kabupaten_kota_id")
                .eq("id", player.registered_school_id)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          player?.registered_club_id
            ? supabase
                .from("clubs")
                .select("id, name, kabupaten_kota_id")
                .eq("id", player.registered_club_id)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
        ]);
      if (academicResult.error) throw academicResult.error;
      if (documentsResult.error) throw documentsResult.error;
      if (clubAffiliationResult.error) throw clubAffiliationResult.error;
      if (registeredSchoolResult.error) throw registeredSchoolResult.error;
      if (registeredClubResult.error) throw registeredClubResult.error;
      return {
        player,
        academicHistory: (academicResult.data ?? []) as PlayerAcademicHistoryRow[],
        documents: (documentsResult.data ?? []) as PlayerVerificationDocumentRow[],
        registeredSchool: registeredSchoolResult.data,
        registeredClub: registeredClubResult.data,
        activeClub: clubAffiliationResult.data as {
          id: string;
          club_id: string;
          is_active: boolean;
          started_at: string | null;
          clubs: {
            id: string;
            name: string;
            logo_url: string | null;
            kabupaten_kota_id: string;
          } | null;
        } | null,
      };
    },
  });
}

export interface PlayerProfileUpdateInput {
  playerId: string;
  player: PlayerRow;
  identityFields: {
    nik: string;
    full_name: string;
    birth_place: string;
    date_of_birth: string;
  };
  profileFields: {
    nickname: string | null;
    height_cm: number | null;
    weight_kg: number | null;
    dominant_foot: "left" | "right" | "both" | null;
    primary_position: "anchor" | "flank" | "pivot" | "goalkeeper" | null;
  };
}

export function useUpdatePlayerProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: PlayerProfileUpdateInput) => {
      const update: Record<string, unknown> = { ...input.profileFields };
      if (!input.player.is_verified) {
        update.nik = input.identityFields.nik;
        update.full_name = input.identityFields.full_name;
        update.birth_place = input.identityFields.birth_place;
        update.date_of_birth = input.identityFields.date_of_birth;
      }
      const { error } = await playerSupabase
        .from("players")
        .update(update)
        .eq("id", input.playerId);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["players"] });
      void queryClient.invalidateQueries({ queryKey: ["organization-squad"] });
    },
  });
}

export interface PlayerMutationRequest {
  id: string;
  player_id: string;
  mutation_type: "transfer" | "loan" | "school_move" | "graduated";
  source_club_id: string | null;
  target_club_id: string | null;
  source_school_id: string | null;
  target_school_id: string | null;
  target_school_name: string | null;
  loan_end_date: string | null;
  reason: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled";
  direction: "in" | "out";
  requested_by: string;
  review_notes: string | null;
  created_at: string;
}

export function useMarkPlayerGraduated() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { playerId: string; schoolId: string; reason?: string }) => {
      const { error } = await playerRpcClient.rpc("mark_player_graduated_rpc", {
        p_player_id: input.playerId,
        p_school_id: input.schoolId,
        p_reason: input.reason ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["player-mutations"] });
      void queryClient.invalidateQueries({ queryKey: ["organization-squad"] });
    },
  });
}

export function usePlayerMutations(enabled = true) {
  const { role } = useAuth();
  return useQuery({
    queryKey: ["player-mutations", role],
    enabled,
    queryFn: async (): Promise<PlayerMutationRequest[]> => {
      const { data, error } = await playerRpcClient.rpc("get_my_player_mutations_rpc", {});
      if (error) throw error;
      return (data ?? []) as PlayerMutationRequest[];
    },
  });
}

export function useSubmitPlayerMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      playerId: string;
      mutationType: PlayerMutationRequest["mutation_type"];
      sourceClubId?: string | null;
      targetClubId?: string | null;
      sourceSchoolId?: string | null;
      targetSchoolId?: string | null;
      targetSchoolName?: string | null;
      loanEndDate?: string | null;
      reason?: string | null;
    }) => {
      const { error } = await playerRpcClient.rpc("submit_player_mutation_rpc", {
        p_player_id: input.playerId,
        p_mutation_type: input.mutationType,
        p_source_club_id: input.sourceClubId ?? null,
        p_target_club_id: input.targetClubId ?? null,
        p_source_school_id: input.sourceSchoolId ?? null,
        p_target_school_id: input.targetSchoolId ?? null,
        p_target_school_name: input.targetSchoolName ?? null,
        p_loan_end_date: input.loanEndDate ?? null,
        p_reason: input.reason ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["player-mutations"] });
      void queryClient.invalidateQueries({ queryKey: ["organization-squad"] });
    },
  });
}

export function useReviewPlayerMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { requestId: string; status: "approved" | "rejected"; reviewNotes?: string }) => {
      const { error } = await playerRpcClient.rpc("review_player_mutation_rpc", {
        p_request_id: input.requestId,
        p_status: input.status,
        p_review_notes: input.reviewNotes ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["player-mutations"] });
      void queryClient.invalidateQueries({ queryKey: ["organization-squad"] });
    },
  });
}

export interface PlayerIdentityCorrectionRequest {
  id: string;
  player_id: string;
  requested_by: string;
  entity_type: "club" | "school";
  entity_id: string;
  reason: string;
  proposed_values: Record<string, string>;
  supporting_documents: string[];
  status: "pending" | "approved" | "rejected";
  review_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export function usePlayerIdentityCorrections(enabled = true) {
  const { role } = useAuth();
  return useQuery({
    queryKey: ["player-identity-corrections", role],
    enabled: enabled && role === "admin_provinsi",
    queryFn: async (): Promise<PlayerIdentityCorrectionRequest[]> => {
      const correctionClient = supabase as unknown as {
        from(table: string): {
          select(columns: string): {
            eq(column: string, value: unknown): {
              order(column: string, options: { ascending: boolean }): Promise<{ data: unknown[] | null; error: { message: string } | null }>;
            };
          };
        };
      };
      const { data, error } = await correctionClient
        .from("player_identity_correction_requests")
        .select("*")
        .eq("status", "pending")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as PlayerIdentityCorrectionRequest[];
    },
  });
}

export function useReviewPlayerIdentityCorrection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { requestId: string; status: "approved" | "rejected"; reviewNotes?: string }) => {
      const { error } = await playerRpcClient.rpc("review_player_identity_correction_rpc", {
        p_request_id: input.requestId,
        p_status: input.status,
        p_review_notes: input.reviewNotes ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["player-identity-corrections"] });
      void queryClient.invalidateQueries({ queryKey: ["players"] });
      void queryClient.invalidateQueries({ queryKey: ["organization-squad"] });
    },
  });
}

export function useSubmitPlayerIdentityCorrection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      playerId: string;
      entityType: "club" | "school";
      entityId: string;
      reason: string;
      proposedValues: Record<string, string>;
      supportingDocuments?: string[];
    }) => {
      const { error } = await playerRpcClient.rpc("submit_player_identity_correction_rpc", {
        p_player_id: input.playerId,
        p_entity_type: input.entityType,
        p_entity_id: input.entityId,
        p_reason: input.reason,
        p_proposed_values: input.proposedValues,
        p_supporting_documents: input.supportingDocuments ?? [],
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["player-identity-corrections"] });
    },
  });
}

export function usePublicPlayerPassport(barcode: string) {
  return useQuery({
    queryKey: ["public-player-passport", barcode],
    queryFn: async (): Promise<PublicPlayerPassport | null> => {
      const { data, error } = await playerSupabase.rpc("verify_player_passport", {
        p_barcode: barcode,
      });
      if (error) throw error;
      return data?.[0] ?? null;
    },
    enabled: Boolean(barcode),
    retry: false,
  });
}

export function useRegisterPlayer() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: PlayerRegistrationInput): Promise<PlayerRow> => {
      if (!user) throw new Error("Sesi pengguna tidak tersedia.");
      if (!/^\d{16}$/.test(input.nik)) throw new Error("NIK harus terdiri dari 16 angka.");
      if (input.nisn && !/^\d{10}$/.test(input.nisn))
        throw new Error("NISN harus terdiri dari 10 angka.");
      if (!input.photo.type.startsWith("image/") || input.photo.size > 5 * 1024 * 1024) {
        throw new Error("Foto harus berupa gambar dengan ukuran maksimal 5 MB.");
      }
      if (
        input.documents.some(
          ({ file }) =>
            file.size > 10 * 1024 * 1024 ||
            !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type),
        )
      ) {
        throw new Error("Dokumen harus PDF/JPG/PNG/WebP dan maksimal 10 MB per berkas.");
      }

      const { data: playerId, error: playerError } = await playerRpcClient.rpc(
        "register_player_for_organization_rpc",
        {
          p_entity_type: input.registration_entity_type,
          p_entity_id: input.registration_entity_id,
          p_nik: input.nik,
          p_nisn: input.nisn || null,
          p_full_name: input.full_name.trim(),
          p_nickname: input.nickname?.trim() || null,
          p_gender: input.gender,
          p_birth_place: input.birth_place.trim(),
          p_date_of_birth: input.date_of_birth,
          p_blood_type: input.blood_type || null,
          p_height_cm: input.height_cm ?? null,
          p_weight_kg: input.weight_kg ?? null,
          p_dominant_foot: input.dominant_foot ?? null,
          p_primary_position: input.primary_position ?? null,
        },
      );
      if (playerError) {
        if (playerError.code === "23505" || playerError.message.includes("PLAYER_ALREADY_REGISTERED")) {
          throw new Error(
            "Pemain dengan NIK atau NISN ini sudah terdaftar. Jangan daftarkan ulang pemain; minta AFP/AFK meninjau data yang sudah ada.",
          );
        }
        throw new Error(playerError.message);
      }
      if (typeof playerId !== "string") {
        throw new Error("Pendaftaran pemain tidak menghasilkan identitas pemain.");
      }

      const { data: player, error: playerReadError } = await playerSupabase
        .from("players")
        .select("*")
        .eq("id", playerId)
        .single();
      if (playerReadError) throw playerReadError;
      if (!player)
        throw new Error("Pemain berhasil dibuat, tetapi data identitas tidak dikembalikan.");

      const uploadedPaths: string[] = [];
      try {
        const photoPath = await uploadPrivateFile(player.id, "photo", input.photo);
        uploadedPaths.push(photoPath);
        const { error: photoUpdateError } = await playerSupabase
          .from("players")
          .update({ photo_url: photoPath })
          .eq("id", player.id);
        if (photoUpdateError) throw photoUpdateError;

        if (input.academic) {
          const { error: academicError } = await playerSupabase
            .from("player_academic_history")
            .insert({
              player_id: player.id,
              tier: input.academic.tier,
              institution_name: input.academic.institution_name.trim(),
              npsn_or_code: input.academic.npsn_or_code?.trim() || null,
              school_id: input.academic.school_id ?? null,
              student_id_number: input.academic.student_id_number?.trim() || null,
              year_start: input.academic.year_start,
              year_end: input.academic.year_end ?? null,
              is_current: input.academic.status === "aktif",
              status: input.academic.status,
            });
          if (academicError) throw academicError;
        }

        if (input.club_id) {
          const { error: affiliationError } = await playerRpcClient.rpc(
            "affiliate_player_to_club_rpc",
            {
              p_player_id: player.id,
              p_club_id: input.club_id,
              p_started_at: new Date().toISOString().slice(0, 10),
            },
          );
          if (affiliationError) throw affiliationError;
        }

        for (const document of input.documents) {
          const filePath = await uploadPrivateFile(player.id, "documents", document.file);
          uploadedPaths.push(filePath);
          const { error: documentError } = await playerSupabase
            .from("player_verification_documents")
            .insert({
              player_id: player.id,
              document_type: document.document_type,
              document_number: document.document_number?.trim() || null,
              file_url: filePath,
              uploaded_by: user.id,
            });
          if (documentError) throw documentError;
        }
        return { ...player, photo_url: photoPath };
      } catch (error) {
        if (uploadedPaths.length) {
          await playerSupabase.storage.from(PLAYER_BUCKET).remove(uploadedPaths);
        }
        await playerSupabase.from("players").delete().eq("id", player.id);
        throw error;
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["players"] });
      void queryClient.invalidateQueries({ queryKey: ["organization-squad"] });
      void queryClient.invalidateQueries({ queryKey: ["my-organization-summary"] });
    },
  });
}

export function useReviewPlayer() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      playerId: string;
      status: Extract<PlayerVerificationStatus, "verified" | "rejected" | "suspended">;
      rejectionReason?: string;
    }) => {
      if (!user) throw new Error("Sesi pengguna tidak tersedia.");
      const { data, error } = await playerSupabase
        .from("players")
        .update({
          verification_status: input.status,
          is_verified: input.status === "verified",
          rejection_reason:
            input.status === "rejected" ? input.rejectionReason?.trim() || null : null,
        })
        .eq("id", input.playerId)
        .select("id, verification_status, is_verified")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: ["players"] });
      void queryClient.invalidateQueries({ queryKey: ["player-details", input.playerId] });
      void queryClient.invalidateQueries({ queryKey: ["organization-squad"] });
      void queryClient.invalidateQueries({ queryKey: ["my-organization-summary"] });
    },
  });
}

export function useReviewPlayerDocument() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      playerId: string;
      documentId: string;
      isValid: boolean;
      notes?: string;
    }) => {
      if (!user) throw new Error("Sesi pengguna tidak tersedia.");
      const { error } = await playerSupabase
        .from("player_verification_documents")
        .update({ is_valid: input.isValid, notes: input.notes?.trim() || null })
        .eq("id", input.documentId)
        .eq("player_id", input.playerId);
      if (error) throw error;
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: ["player-details", input.playerId] });
      void queryClient.invalidateQueries({ queryKey: ["players"] });
    },
  });
}

export async function createPlayerDocumentSignedUrl(filePath: string): Promise<string> {
  const { data, error } = await playerSupabase.storage
    .from(PLAYER_BUCKET)
    .createSignedUrl(filePath, 300);
  if (error) throw error;
  if (!data) throw new Error("URL dokumen privat tidak dapat dibuat.");
  return data.signedUrl;
}

export async function createPlayerPhotoSignedUrl(filePath: string): Promise<string> {
  const { data, error } = await playerSupabase.storage
    .from(PLAYER_BUCKET)
    .createSignedUrl(filePath, 300);
  if (error) throw error;
  if (!data) throw new Error("URL foto privat tidak dapat dibuat.");
  return data.signedUrl;
}
