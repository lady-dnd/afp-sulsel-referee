import { invokeServerTask } from "@/lib/server-tasks";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { AppRole } from "@/contexts/AuthContext";
import { escapeCsvCell } from "@/lib/csv";

export interface OrganizationMembership {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  isVerified: boolean;
  type: "club" | "school";
}

export interface User {
  id: string;
  full_name: string;
  kabupaten_kota_id: string | null;
  is_profile_complete: boolean | null;
  registration_status?: string | null;
  birth_date?: string | null;
  occupation?: string | null;
  created_at: string | null;
  kabupaten_kota?: {
    id: string;
    name: string;
  } | null;
  role?: AppRole | null;
  roles?: AppRole[];
  email?: string;
  organizations?: OrganizationMembership[];
}

export interface UserExportFilters {
  role?: AppRole | null;
  kabupatenKotaId?: string | null;
  searchQuery?: string;
}

interface CreateUserData {
  email: string;
  password: string;
  full_name: string;
  role: AppRole;
  kabupaten_kota_id?: string;
}

export interface BulkUserData {
  email: string;
  password: string;
  full_name: string;
  role: AppRole;
  kabupaten_kota_name?: string;
}

interface BulkCreateResult {
  email: string;
  status: "success" | "error";
  message?: string;
  userId?: string;
}

interface BulkCreateResponse {
  success: boolean;
  summary: {
    total: number;
    success: number;
    failed: number;
  };
  results: BulkCreateResult[];
}

export interface UsersResponse {
  users: User[];
  totalCount: number;
}

export interface UsersParams {
  page?: number;
  pageSize?: number;
}

export function useUsers(params?: UsersParams) {
  const page = params?.page || 1;
  const pageSize = params?.pageSize || 50;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  return useQuery({
    queryKey: ["users", page, pageSize],
    queryFn: async () => {
      // Fetch profiles with kabupaten_kota
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select(
          `
          id,
          full_name,
          email,
          kabupaten_kota_id,
          is_profile_complete,
          registration_status,
          birth_date,
          occupation,
          created_at,
          kabupaten_kota:kabupaten_kota_id (
            id,
            name
          )
        `,
          { count: "exact" },
        )
        .or("registration_status.eq.approved,registration_status.is.null")
        .order("created_at", { ascending: false })
        .range(from, to);

      if (profilesError) throw profilesError;

      // Get total count
      const { count } = await supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .or("registration_status.eq.approved,registration_status.is.null");

      // Fetch all user roles
      const { data: roles, error: rolesError } = await supabase
        .from("user_roles")
        .select("user_id, role");

      if (rolesError) throw rolesError;

      const profileIds = (profiles || []).map((profile) => profile.id);
      const [
        { data: clubManagers, error: clubManagersError },
        { data: schoolManagers, error: schoolManagersError },
      ] = await Promise.all([
        supabase
          .from("club_managers")
          .select("user_id, is_active, clubs:club_id(id, name, email, phone, address, is_verified)")
          .in("user_id", profileIds)
          .eq("is_active", true),
        supabase
          .from("school_managers")
          .select(
            "user_id, is_active, schools:school_id(id, name, email, phone, address, is_verified)",
          )
          .in("user_id", profileIds)
          .eq("is_active", true),
      ]);

      if (clubManagersError) throw clubManagersError;
      if (schoolManagersError) throw schoolManagersError;

      // Combine profiles with roles and organization memberships
      const usersWithRoles = (profiles || []).map((profile) => {
        const userRoles = (roles || [])
          .filter((userRole) => userRole.user_id === profile.id)
          .map((userRole) => userRole.role as AppRole);
        const organizations: OrganizationMembership[] = [
          ...(clubManagers || [])
            .filter((membership) => membership.user_id === profile.id)
            .flatMap((membership) => {
              const club = membership.clubs as unknown as {
                id: string;
                name: string;
                email: string | null;
                phone: string | null;
                address: string | null;
                is_verified: boolean;
              } | null;
              return club
                ? [
                    {
                      id: club.id,
                      name: club.name,
                      email: club.email,
                      phone: club.phone,
                      address: club.address,
                      isVerified: club.is_verified,
                      type: "club" as const,
                    },
                  ]
                : [];
            }),
          ...(schoolManagers || [])
            .filter((membership) => membership.user_id === profile.id)
            .flatMap((membership) => {
              const school = membership.schools as unknown as {
                id: string;
                name: string;
                email: string | null;
                phone: string | null;
                address: string | null;
                is_verified: boolean;
              } | null;
              return school
                ? [
                    {
                      id: school.id,
                      name: school.name,
                      email: school.email,
                      phone: school.phone,
                      address: school.address,
                      isVerified: school.is_verified,
                      type: "school" as const,
                    },
                  ]
                : [];
            }),
        ];

        return {
          id: profile.id,
          full_name: profile.full_name,
          email: profile.email || undefined,
          kabupaten_kota_id: profile.kabupaten_kota_id,
          is_profile_complete: profile.is_profile_complete,
          registration_status: profile.registration_status,
          birth_date: profile.birth_date,
          occupation: profile.occupation,
          created_at: profile.created_at,
          kabupaten_kota: profile.kabupaten_kota,
          role: userRoles[0] || null,
          roles: userRoles,
          organizations,
        };
      });

      return {
        users: usersWithRoles as User[],
        totalCount: count || 0,
      } as UsersResponse;
    },
  });
}

export function useKabupatenKota() {
  return useQuery({
    queryKey: ["kabupaten_kota"],
    queryFn: async () => {
      const { data, error } = await supabase.from("kabupaten_kota").select("*").order("name");

      if (error) throw error;
      return data;
    },
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (userData: CreateUserData) => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        throw new Error("Not authenticated");
      }

      const response = await invokeServerTask("create-user", {
        body: userData,
      });

      if (response.error) {
        throw new Error(response.error.message || "Failed to create user");
      }

      if (response.data?.error) {
        throw new Error(response.data.error);
      }

      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export function useUpdateUserRole() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: AppRole }) => {
      // First check if user already has a role
      const { data: existingRole } = await supabase
        .from("user_roles")
        .select("id")
        .eq("user_id", userId)
        .maybeSingle();

      if (existingRole) {
        // Update existing role
        const { error } = await supabase
          .from("user_roles")
          .update({ role: role as unknown as Database["public"]["Enums"]["app_role"] })
          .eq("user_id", userId);

        if (error) throw error;
      } else {
        // Insert new role
        const { error } = await supabase
          .from("user_roles")
          .insert({
            user_id: userId,
            role: role as unknown as Database["public"]["Enums"]["app_role"],
          });

        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export function getUserRoleSyncDelta(currentRoles: AppRole[], selectedRoles: AppRole[]) {
  const desiredRoles = [...new Set(selectedRoles)];
  return {
    toAdd: desiredRoles.filter((role) => !currentRoles.includes(role)),
    toRemove: currentRoles.filter((role) => !desiredRoles.includes(role)),
  };
}

export function canManageUser(
  user: User,
  isRegionalAdmin: boolean,
  kabupatenKotaId: string | null,
) {
  if (!isRegionalAdmin) return true;
  const roles = user.roles ?? (user.role ? [user.role] : []);
  const hasPrivilegedRole = roles.includes("admin_provinsi") || roles.includes("super_admin");
  return !hasPrivilegedRole && user.kabupaten_kota_id === kabupatenKotaId;
}

export function useUpdateUserRoles() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ userId, roles }: { userId: string; roles: AppRole[] }) => {
      if (roles.length === 0) {
        throw new Error("Pengguna harus memiliki minimal satu peran");
      }

      const { data: existingRows, error: fetchError } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId);

      if (fetchError) throw fetchError;

      const currentRoles = (existingRows || []).map((row) => row.role as AppRole);
      const { toAdd, toRemove } = getUserRoleSyncDelta(currentRoles, roles);

      if (toAdd.length > 0) {
        const { error: insertError } = await supabase.from("user_roles").insert(
          toAdd.map((role) => ({
            user_id: userId,
            role: role as unknown as Database["public"]["Enums"]["app_role"],
          })),
        );

        if (insertError) throw insertError;
      }

      if (toRemove.length > 0) {
        const { error: deleteError } = await supabase
          .from("user_roles")
          .delete()
          .eq("user_id", userId)
          .in("role", toRemove as unknown as Database["public"]["Enums"]["app_role"][]);

        if (deleteError) throw deleteError;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export function useUpdateUserKabupatenKota() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      userId,
      kabupatenKotaId,
    }: {
      userId: string;
      kabupatenKotaId: string | null;
    }) => {
      const { error } = await supabase
        .from("profiles")
        .update({ kabupaten_kota_id: kabupatenKotaId })
        .eq("id", userId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export function useDeleteUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (userId: string) => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        throw new Error("Not authenticated");
      }

      const response = await invokeServerTask("delete-user", {
        body: { user_id: userId },
      });

      if (response.error) {
        throw new Error(response.error.message || "Failed to delete user");
      }

      if (response.data?.error) {
        throw new Error(response.data.error);
      }

      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export function useResetUserPassword() {
  return useMutation({
    mutationFn: async ({ userId, newPassword }: { userId: string; newPassword: string }) => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        throw new Error("Not authenticated");
      }

      const response = await invokeServerTask("reset-user-password", {
        body: { user_id: userId, new_password: newPassword },
      });

      if (response.error) {
        throw new Error(response.error.message || "Failed to reset password");
      }

      if (response.data?.error) {
        throw new Error(response.data.error);
      }

      return response.data;
    },
  });
}

export function useUpdateUserEmail() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ userId, newEmail }: { userId: string; newEmail: string }) => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        throw new Error("Not authenticated");
      }

      const response = await invokeServerTask("update-user-email", {
        body: { user_id: userId, new_email: newEmail },
      });

      if (response.error) {
        throw new Error(response.error.message || "Gagal update email");
      }

      if (response.data?.error) {
        throw new Error(response.data.error);
      }

      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export function useBulkCreateUsers() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (users: BulkUserData[]): Promise<BulkCreateResponse> => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        throw new Error("Not authenticated");
      }

      const response = await invokeServerTask("create-users-bulk", {
        body: { users },
      });

      if (response.error) {
        throw new Error(response.error.message || "Failed to bulk create users");
      }

      if (response.data?.error) {
        throw new Error(response.data.error);
      }

      return response.data as BulkCreateResponse;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

// Export users to CSV
export function exportUsersToCSV(users: User[], filename: string = "users-export.csv") {
  const ROLE_LABELS: Record<string, string> = {
    admin_provinsi: "Admin Provinsi",
    admin_kab_kota: "Admin Kab/Kota",
    panitia: "Panitia",
    wasit: "Wasit",
    evaluator: "Evaluator",
  };

  // CSV Headers
  const headers = [
    "No",
    "Nama Lengkap",
    "Role",
    "Kabupaten/Kota",
    "Status Profil",
    "Tanggal Daftar",
  ];

  // CSV Data rows
  const rows = users.map((user, index) => [
    index + 1,
    user.full_name || "-",
    user.roles && user.roles.length > 0
      ? user.roles.map((role) => ROLE_LABELS[role] || role).join("; ")
      : user.role
        ? ROLE_LABELS[user.role] || user.role
        : "-",
    user.kabupaten_kota?.name || "-",
    user.is_profile_complete ? "Lengkap" : "Belum Lengkap",
    user.created_at ? new Date(user.created_at).toLocaleDateString("id-ID") : "-",
  ]);

  // Combine headers and rows
  const csvContent = [
    headers.map((h) => escapeCsvCell(h)).join(","),
    ...rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(",")),
  ].join("\n");

  // Add BOM for Excel compatibility
  const BOM = "\uFEFF";
  const blob = new Blob([BOM + csvContent], { type: "text/csv;charset=utf-8;" });

  // Create download link
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", filename);
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// Filter users based on filters
export function filterUsers(users: User[], filters: UserExportFilters): User[] {
  return users.filter((user) => {
    // Filter by role
    if (filters.role) {
      if (user.roles && user.roles.length > 0) {
        if (!user.roles.includes(filters.role)) return false;
      } else if (user.role !== filters.role) {
        return false;
      }
    }

    // Filter by kabupaten/kota
    if (filters.kabupatenKotaId && user.kabupaten_kota_id !== filters.kabupatenKotaId) {
      return false;
    }

    // Filter by search query
    if (filters.searchQuery) {
      const query = filters.searchQuery.toLowerCase();
      const matchesName = user.full_name?.toLowerCase().includes(query);
      const matchesKabupaten = user.kabupaten_kota?.name?.toLowerCase().includes(query);
      if (!matchesName && !matchesKabupaten) {
        return false;
      }
    }

    return true;
  });
}
