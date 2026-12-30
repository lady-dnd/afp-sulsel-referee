import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export interface SchoolRow {
  id: string;
  name: string;
  npsn: string | null;
  kabupaten_kota_id: string;
  owner_user_id: string | null;
  is_verified: boolean;
  verification_status: OrganizationVerificationStatus;
  verification_document_path: string | null;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  verification_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClubRow {
  id: string;
  name: string;
  code: string | null;
  kabupaten_kota_id: string;
  owner_user_id: string | null;
  is_verified: boolean;
  verification_status: OrganizationVerificationStatus;
  verification_document_path: string | null;
  logo_url: string | null;
  legal_doc_url: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  verification_notes: string | null;
  created_at: string;
  updated_at: string;
}

export type VerifiedSchoolRow = Pick<SchoolRow,
  "id" | "name" | "npsn" | "kabupaten_kota_id" | "address" | "phone" | "email" | "created_at"
>;

export type VerifiedClubRow = Pick<ClubRow,
  "id" | "name" | "code" | "kabupaten_kota_id" | "address" | "phone" | "email" | "created_at"
>;

export interface SchoolManagerRow {
  school_id: string;
  user_id: string;
  is_active: boolean;
  created_at: string;
}

export interface ClubManagerRow {
  club_id: string;
  user_id: string;
  is_active: boolean;
  created_at: string;
}

export interface PlayerClubAffiliationRow {
  id: string;
  player_id: string;
  club_id: string;
  is_active: boolean;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
}

export interface ManagedEntityItem {
  entity_type: "school" | "club";
  entity_id: string;
  name: string;
  kabupaten_kota_id: string;
  is_verified: boolean;
}

export interface OrganizationVerificationItem {
  id: string;
  name: string;
  kabupaten_kota_id: string;
  npsn: string | null;
  code: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  verification_notes: string | null;
  created_at: string;
  verification_status: OrganizationVerificationStatus;
}

export interface OrganizationVerificationHistoryItem {
  id: string;
  action: string;
  actor_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}

export type OrganizationVerificationStatus = "pending" | "verified" | "rejected";
export type OrganizationVerificationQueueStatus = Exclude<OrganizationVerificationStatus, "verified">;

interface OrganizationClient {
  from(table: string): unknown;
  rpc(name: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }>;
}

const organizationClient = supabase as unknown as OrganizationClient;

interface OrganizationQueryBuilder {
  select(columns: string): OrganizationQueryBuilder;
  eq(column: string, value: unknown): OrganizationQueryBuilder;
  order(column: string, options?: { ascending?: boolean }): OrganizationQueryBuilder;
  then<TResult1 = { data: unknown[] | null; error: { message: string } | null }>(
    onfulfilled?: ((value: { data: unknown[] | null; error: { message: string } | null }) => TResult1) | null,
  ): Promise<TResult1>;
}

function organizationTable(table: string): OrganizationQueryBuilder {
  return organizationClient.from(table) as OrganizationQueryBuilder;
}

export function useVerifiedSchools(kabupatenKotaId?: string) {
  return useQuery({
    queryKey: ["verified-schools", kabupatenKotaId],
    queryFn: async (): Promise<VerifiedSchoolRow[]> => {
      let query = organizationTable("schools").select("id,name,npsn,kabupaten_kota_id,address,phone,email,created_at").eq("is_verified", true).order("name", { ascending: true });
      if (kabupatenKotaId) query = query.eq("kabupaten_kota_id", kabupatenKotaId);
      const result = await query;
      if (result.error) throw new Error(result.error.message);
      return (result.data ?? []) as VerifiedSchoolRow[];
    },
  });
}

export function useVerifiedClubs(kabupatenKotaId?: string) {
  return useQuery({
    queryKey: ["verified-clubs", kabupatenKotaId],
    queryFn: async (): Promise<VerifiedClubRow[]> => {
      let query = organizationTable("clubs").select("id,name,code,kabupaten_kota_id,address,phone,email,created_at").eq("is_verified", true).order("name", { ascending: true });
      if (kabupatenKotaId) query = query.eq("kabupaten_kota_id", kabupatenKotaId);
      const result = await query;
      if (result.error) throw new Error(result.error.message);
      return (result.data ?? []) as VerifiedClubRow[];
    },
  });
}

export function useMyManagedEntities() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["my-managed-entities", user?.id],
    queryFn: async (): Promise<ManagedEntityItem[]> => {
      const { data, error } = await organizationClient.rpc("get_my_managed_entities_rpc");
      if (error) throw new Error(error.message);
      return (data ?? []) as ManagedEntityItem[];
    },
    enabled: Boolean(user),
  });
}

export function useOrganizationVerifications(
  entityType: "school" | "club",
  status: OrganizationVerificationQueueStatus,
  kabupatenKotaId?: string,
) {
  const { isAdminProvinsi, role, kabupatenKotaId: profileRegionId } = useAuth();
  const effectiveRegion = role === "admin_kab_kota"
    ? profileRegionId ?? undefined
    : kabupatenKotaId || undefined;

  return useQuery({
    queryKey: ["organization-verifications", entityType, status, effectiveRegion],
    queryFn: async (): Promise<OrganizationVerificationItem[]> => {
      const { data, error } = await organizationClient.rpc("get_organization_verifications", {
        p_entity_type: entityType,
        p_status: status,
        p_kabupaten_kota_id: effectiveRegion ?? null,
      });
      if (error) throw new Error(error.message);
      return (data ?? []) as OrganizationVerificationItem[];
    },
    enabled: isAdminProvinsi() || role === "admin_kab_kota",
  });
}

export function useOrganizationVerificationHistory(
  entityType: "school" | "club",
  entityId?: string,
) {
  return useQuery({
    queryKey: ["organization-verification-history", entityType, entityId],
    queryFn: async (): Promise<OrganizationVerificationHistoryItem[]> => {
      const { data, error } = await organizationClient.rpc(
        "get_my_organization_verification_history_rpc",
        { p_entity_type: entityType, p_entity_id: entityId },
      );
      if (error) throw new Error(error.message);
      return (data ?? []) as OrganizationVerificationHistoryItem[];
    },
    enabled: Boolean(entityId),
  });
}

export function useOrganizationVerificationDocument(
  entityType: "school" | "club",
  entityId?: string,
) {
  return useQuery({
    queryKey: ["organization-verification-document", entityType, entityId],
    queryFn: async (): Promise<string | null> => {
      const table = entityType === "school" ? "schools" : "clubs";
      const result = await organizationTable(table)
        .select("verification_document_path")
        .eq("id", entityId);
      if (result.error) throw new Error(result.error.message);
      const row = result.data?.[0] as { verification_document_path: string | null } | undefined;
      return row?.verification_document_path ?? null;
    },
    enabled: Boolean(entityId),
  });
}

export function useResubmitOrganizationVerification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      entityType: "school" | "club";
      entityId: string;
      name: string;
      identifier: string;
      kabupatenKotaId: string;
      address: string;
      phone: string;
      email: string;
      verificationDocumentPath?: string;
    }) => {
      const { data, error } = await organizationClient.rpc("resubmit_organization_verification", {
        p_entity_type: input.entityType,
        p_entity_id: input.entityId,
        p_name: input.name,
        p_npsn_or_code: input.identifier,
        p_kabupaten_kota_id: input.kabupatenKotaId,
        p_address: input.address,
        p_phone: input.phone,
        p_email: input.email,
        p_verification_document_path: input.verificationDocumentPath ?? null,
      });
      if (error) throw new Error(error.message);
      return data as boolean;
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: ["my-organization-summary"] });
      void queryClient.invalidateQueries({
        queryKey: ["organization-verification-history", input.entityType, input.entityId],
      });
      void queryClient.invalidateQueries({ queryKey: ["organization-verifications"] });
      void queryClient.invalidateQueries({
        queryKey: [input.entityType === "school" ? "verified-schools" : "verified-clubs"],
      });
      void queryClient.invalidateQueries({ queryKey: ["my-managed-entities"] });
    },
  });
}

export function useRegisterSchool() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; npsn: string; kabupaten_kota_id: string; address: string; phone: string; email: string }) => {
      const { data, error } = await organizationClient.rpc("register_school_rpc", {
        p_name: input.name,
        p_npsn: input.npsn,
        p_kabupaten_kota_id: input.kabupaten_kota_id,
        p_address: input.address,
        p_phone: input.phone,
        p_email: input.email,
      });
      if (error) throw new Error(error.message);
      return data as string;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["verified-schools"] });
      void queryClient.invalidateQueries({ queryKey: ["organization-verifications"] });
      void queryClient.invalidateQueries({ queryKey: ["my-managed-entities"] });
      void queryClient.invalidateQueries({ queryKey: ["my-organization-summary"] });
    },
  });
}

export function useRegisterClub() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; code: string; kabupaten_kota_id: string; address: string; phone: string; email: string }) => {
      const { data, error } = await organizationClient.rpc("register_club_rpc", {
        p_name: input.name,
        p_code: input.code,
        p_kabupaten_kota_id: input.kabupaten_kota_id,
        p_address: input.address,
        p_phone: input.phone,
        p_email: input.email,
      });
      if (error) throw new Error(error.message);
      return data as string;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["verified-clubs"] });
      void queryClient.invalidateQueries({ queryKey: ["organization-verifications"] });
      void queryClient.invalidateQueries({ queryKey: ["my-managed-entities"] });
      void queryClient.invalidateQueries({ queryKey: ["my-organization-summary"] });
    },
  });
}

export function useVerifyEntity() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { entityType: "school" | "club"; entityId: string; status: OrganizationVerificationStatus; notes?: string }) => {
      const { data, error } = await organizationClient.rpc("set_entity_verification_status", {
        p_entity_type: input.entityType,
        p_entity_id: input.entityId,
        p_status: input.status,
        p_notes: input.notes ?? "",
      });
      if (error) throw new Error(error.message);
      return data as boolean;
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: ["organization-verifications"] });
      void queryClient.invalidateQueries({ queryKey: [input.entityType === "school" ? "verified-schools" : "verified-clubs"] });
      void queryClient.invalidateQueries({ queryKey: ["my-managed-entities"] });
      void queryClient.invalidateQueries({ queryKey: ["my-organization-summary"] });
    },
  });
}

export function useAffiliatePlayerToClub() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { playerId: string; clubId: string; startedAt?: string }) => {
      const { data, error } = await organizationClient.rpc("affiliate_player_to_club_rpc", {
        p_player_id: input.playerId,
        p_club_id: input.clubId,
        p_started_at: input.startedAt ?? new Date().toISOString().slice(0, 10),
      });
      if (error) throw new Error(error.message);
      return data as string;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["player-details"] });
      void queryClient.invalidateQueries({ queryKey: ["players"] });
    },
  });
}
