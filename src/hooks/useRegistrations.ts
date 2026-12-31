import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { createNotification } from "@/hooks/useNotifications";
import { invokeServerTask } from "@/lib/server-tasks";
import type { Database } from "@/integrations/supabase/types";
import type { OrganizationMembership } from "@/hooks/useUsers";

export type RegistrationApprovalRole = "wasit" | "panitia" | "manajer_klub" | "official_sekolah" | "pelatih" | "pemantau" | "pemain";

export function normalizeRegistrationApprovalRole(
  role: string | null | undefined,
): RegistrationApprovalRole {
  if (
    role === "wasit"
    || role === "panitia"
    || role === "manajer_klub"
    || role === "official_sekolah"
    || role === "pelatih"
    || role === "pemantau"
    || role === "pemain"
  ) {
    return role;
  }

  throw new Error("Peran yang dipilih tidak valid");
}

type RegistrationRpcName = "can_approve_registration" | "approve_registration" | "reject_registration";
type RpcCaller = <Name extends RegistrationRpcName>(
  name: Name,
  args: Database["public"]["Functions"][Name]["Args"],
) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;

export async function approveRegistrationWithRpc(
  rpc: RpcCaller,
  {
    adminId,
    userId,
    role,
  }: {
    adminId: string;
    userId: string;
    role: RegistrationApprovalRole | string;
  },
) {
  const normalizedRole = normalizeRegistrationApprovalRole(role);
  const { data: canApprove, error: authError } = await rpc("can_approve_registration", {
    _admin_id: adminId,
    _user_id: userId,
  });

  if (authError) throw authError;
  if (canApprove !== true) {
    throw new Error("Tidak berhak menyetujui user dari wilayah lain");
  }

  const { error } = await rpc("approve_registration", {
    _user_id: userId,
    _role: normalizedRole,
  });

  if (error) throw error;
}

export async function rejectRegistrationWithRpc(
  rpc: RpcCaller,
  {
    adminId,
    userId,
    reason,
  }: {
    adminId: string;
    userId: string;
    reason: string;
  },
) {
  const { data: canApprove, error: authError } = await rpc("can_approve_registration", {
    _admin_id: adminId,
    _user_id: userId,
  });

  if (authError) throw authError;
  if (canApprove !== true) {
    throw new Error("Tidak berhak menolak user dari wilayah lain");
  }

  const { error } = await rpc("reject_registration", {
    _user_id: userId,
    _reason: reason,
  });

  if (error) throw error;
}

export interface PendingRegistration {
  id: string;
  full_name: string;
  email: string | null;
  kabupaten_kota_id: string | null;
  kabupaten_kota_name: string | null;
  requested_role: string | null;
  registration_status: string | null;
  is_profile_complete: boolean | null;
  birth_date: string | null;
  occupation: string | null;
  created_at: string | null;
  organizations: OrganizationMembership[];
}

interface RegistrationHistory {
  id: string;
  full_name: string;
  email: string | null;
  kabupaten_kota_id: string | null;
  kabupaten_kota_name: string | null;
  requested_role: string | null;
  registration_status: string | null;
  rejected_reason: string | null;
  approved_at: string | null;
  approved_by: string | null;
  approver_name: string | null;
  created_at: string | null;
}

export interface PendingRegistrationsParams {
  search?: string;
  role?: string;
  limit?: number;
  offset?: number;
}

export function usePendingRegistrations(params: PendingRegistrationsParams = {}) {
  const search = params.search?.trim() || undefined;
  const role = params.role && params.role !== "all" ? params.role : undefined;
  const limit = params.limit ?? 10;
  const offset = params.offset ?? 0;

  return useQuery({
    queryKey: ["pending-registrations", search, role, limit, offset],
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as {
        rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown[] | null; error: unknown }>;
      }).rpc("get_pending_registrations_page", {
        _search: search ?? null,
        _role: role ?? null,
        _limit: limit,
        _offset: offset,
      });

      if (error) throw error;
      const registrations = (data || []) as PendingRegistration[];
      const ids = registrations.map((registration) => registration.id);
      if (ids.length === 0) return registrations.map((registration) => ({ ...registration, organizations: [] }));

      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id, email, is_profile_complete, birth_date, occupation")
        .in("id", ids);
      if (profilesError) throw profilesError;

      const [{ data: clubManagers, error: clubManagersError }, { data: schoolManagers, error: schoolManagersError }] = await Promise.all([
        supabase
          .from("club_managers")
          .select("user_id, clubs:club_id(id, name, email, phone, address, is_verified)")
          .in("user_id", ids)
          .eq("is_active", true),
        supabase
          .from("school_managers")
          .select("user_id, schools:school_id(id, name, email, phone, address, is_verified)")
          .in("user_id", ids)
          .eq("is_active", true),
      ]);
      if (clubManagersError) throw clubManagersError;
      if (schoolManagersError) throw schoolManagersError;

      const profileById = new Map((profiles || []).map((profile) => [profile.id, profile]));
      return registrations.map((registration) => {
        const profile = profileById.get(registration.id);
        const organizations: OrganizationMembership[] = [
          ...(clubManagers || []).filter((membership) => membership.user_id === registration.id).flatMap((membership) => {
            const club = membership.clubs as unknown as { id: string; name: string; email: string | null; phone: string | null; address: string | null; is_verified: boolean } | null;
            return club ? [{ id: club.id, name: club.name, email: club.email, phone: club.phone, address: club.address, isVerified: club.is_verified, type: "club" as const }] : [];
          }),
          ...(schoolManagers || []).filter((membership) => membership.user_id === registration.id).flatMap((membership) => {
            const school = membership.schools as unknown as { id: string; name: string; email: string | null; phone: string | null; address: string | null; is_verified: boolean } | null;
            return school ? [{ id: school.id, name: school.name, email: school.email, phone: school.phone, address: school.address, isVerified: school.is_verified, type: "school" as const }] : [];
          }),
        ];
        return {
          ...registration,
          email: profile?.email || registration.email,
          is_profile_complete: profile?.is_profile_complete ?? null,
          birth_date: profile?.birth_date ?? null,
          occupation: profile?.occupation ?? null,
          organizations,
        };
      });
    },
  });
}

export function useRegistrationHistory() {
  return useQuery({
    queryKey: ["registration-history"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_registration_history");

      if (error) throw error;
      const registrations = (data || []) as RegistrationHistory[];
      const ids = registrations.map((registration) => registration.id);
      if (ids.length === 0) return registrations;

      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id, email")
        .in("id", ids);
      if (profilesError) throw profilesError;

      const emailById = new Map((profiles || []).map((profile) => [profile.id, profile.email]));
      return registrations.map((registration) => ({
        ...registration,
        email: emailById.get(registration.id) || registration.email,
      }));
    },
  });
}

export function useRegistrationDossier(userId: string | null | undefined) {
  return useQuery({
    queryKey: ["registration-dossier", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      if (!userId) return null;
      const registrationRpc = supabase as unknown as {
        rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
      };
      const { data, error } = await registrationRpc.rpc("get_registration_dossier", { _user_id: userId });
      if (error) throw error;
      return data as unknown as {
        profile: Record<string, unknown>;
        documents: Array<{
          id: string;
          document_type: string;
          file_path: string;
          file_name: string | null;
          mime_type: string | null;
          file_size: number | null;
          status: "pending" | "verified" | "rejected";
          review_notes: string | null;
          reviewed_at: string | null;
          version: number;
          created_at: string;
        }>;
      } | null;
    },
  });
}

export function usePendingRegistrationsCount(params: { search?: string; role?: string } = {}) {
  const search = params.search?.trim() || undefined;
  const role = params.role && params.role !== "all" ? params.role : undefined;

  return useQuery({
    queryKey: ["pending-registrations-count", search, role],
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as {
        rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: number | null; error: unknown }>;
      }).rpc("get_pending_registrations_count", {
        _search: search ?? null,
        _role: role ?? null,
      });

      if (error) throw error;
      return typeof data === "number" ? data : Number(data || 0);
    },
  });
}

export function usePendingCount() {
  return useQuery({
    queryKey: ["pending-registrations-count"],
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as {
        rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: number | null; error: unknown }>;
      }).rpc("get_pending_registrations_count", { _search: null, _role: null });

      if (error) throw error;
      return typeof data === "number" ? data : Number(data || 0);
    },
  });
}

export function useApproveRegistration() {
  const queryClient = useQueryClient();
  const { user, isAdminProvinsi, kabupatenKotaId } = useAuth();

  return useMutation({
    mutationFn: async ({
      userId,
      role,
      userKabupatenKotaId,
    }: {
      userId: string;
      role: RegistrationApprovalRole | string;
      userKabupatenKotaId: string | null;
    }) => {
      if (!isAdminProvinsi() && userKabupatenKotaId !== kabupatenKotaId) {
        throw new Error("Tidak berhak approve user dari wilayah lain");
      }

      await approveRegistrationWithRpc(supabase.rpc.bind(supabase), {
        adminId: user?.id ?? "",
        userId,
        role,
      });

      let whatsappStatus: "sent" | "skipped" | "failed" = "failed";
      try {
        const { data, error } = await invokeServerTask<{
          success?: boolean;
          skipped?: boolean;
        }>("send-account-approval-notification", { body: { userId } });
        if (error) {
          whatsappStatus = "failed";
        } else if (data?.success) {
          whatsappStatus = "sent";
        } else if (data?.skipped) {
          whatsappStatus = "skipped";
        }
      } catch {
        whatsappStatus = "failed";
      }

      return { whatsappStatus };
    },
    onSuccess: async (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["pending-registrations"] });
      queryClient.invalidateQueries({ queryKey: ["registration-history"] });
      queryClient.invalidateQueries({ queryKey: ["pending-registrations-count"] });
      queryClient.invalidateQueries({ queryKey: ["users"] });

      // Create notification for approved user
      await createNotification({
        userId: variables.userId,
        type: "registration",
        action: "approved",
        title: "Pendaftaran Disetujui",
        message: `Selamat! Pendaftaran Anda sebagai ${variables.role === "wasit" ? "Wasit Futsal" : variables.role === "panitia" ? "Panitia" : variables.role === "manajer_klub" ? "Manajer Klub Futsal" : variables.role === "official_sekolah" ? "Official / Pembina Tim Sekolah" : variables.role === "pelatih" ? "Pelatih Futsal" : variables.role === "pemantau" ? "Pemantau & Pengawas Pertandingan" : variables.role === "pemain" ? "Pemain Futsal" : String(variables.role)} telah disetujui.`,
        entityType: "profiles",
        entityId: variables.userId,
      });
    },
  });
}

export function useRequestRegistrationChanges() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({ userId, reason }: { userId: string; reason: string }) => {
      if (!user?.id) throw new Error("User not authenticated");
      const registrationRpc = supabase as unknown as {
        rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
      };
      const { error } = await registrationRpc.rpc("request_registration_changes", {
        _user_id: userId,
        _reason: reason,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pending-registrations"] });
      await queryClient.invalidateQueries({ queryKey: ["registration-dossier"] });
    },
  });
}

export function useRejectRegistration() {
  const queryClient = useQueryClient();
  const { user, role, isAdminProvinsi, kabupatenKotaId } = useAuth();

  return useMutation({
    mutationFn: async ({
      userId,
      reason,
      userKabupatenKotaId,
    }: {
      userId: string;
      reason: string;
      userKabupatenKotaId: string | null;
    }) => {
      if (role !== "super_admin" && !isAdminProvinsi() && userKabupatenKotaId !== kabupatenKotaId) {
        throw new Error("Tidak berhak menolak user dari wilayah lain");
      }

      await rejectRegistrationWithRpc(supabase.rpc.bind(supabase), {
        adminId: user?.id ?? "",
        userId,
        reason,
      });

      const deletion = await invokeServerTask<{ success?: boolean; error?: string }>("delete-user", {
        body: { user_id: userId, registration_rejection: true },
      });
      if (deletion.error) throw deletion.error;
      if (deletion.data?.error) throw new Error(deletion.data.error);
      if (deletion.data?.success !== true) throw new Error("Akun ditolak tetapi gagal dihapus dari Auth");

      return { deleted: true };
    },
    onSuccess: async (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["pending-registrations"] });
      queryClient.invalidateQueries({ queryKey: ["registration-history"] });
      queryClient.invalidateQueries({ queryKey: ["pending-registrations-count"] });
      queryClient.invalidateQueries({ queryKey: ["users"] });

      // Rejected accounts are deleted from Auth and no in-app notification is delivered.
    },
  });
}
