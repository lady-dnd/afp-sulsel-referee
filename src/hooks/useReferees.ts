import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { escapeCsvCell } from "@/lib/csv";
import { useAuth } from "@/contexts/AuthContext";
import { getEffectiveRefereeRegion, isRefereeRegionLocked } from "@/lib/refereeRegionAccess";

const REFEREE_PROFILE_COLUMNS =
  "id, full_name, birth_date, occupation, kabupaten_kota_id, afk_origin, license_level, license_expiry, profile_photo_url, license_photo_url, ktp_photo_url, is_active, is_profile_complete, registration_status, requested_role, rejected_reason, approved_at, approved_by, deleted_at, created_at, updated_at, email";

export interface Referee {
  id: string;
  full_name: string;
  birth_date: string | null;
  kabupaten_kota_id: string | null;
  kabupaten_kota_name: string | null;
  license_level: string | null;
  profile_photo_url: string | null;
  is_active: boolean;
  is_profile_complete: boolean;
  afk_origin: string | null;
  created_at: string;
}

export interface RefereeFilters {
  licenseLevel?: string;
  isActive?: boolean;
  kabupatenKotaId?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export function useReferees(filters?: RefereeFilters) {
  const { user, kabupatenKotaId, hasRole } = useAuth();
  const regionLocked = isRefereeRegionLocked(
    hasRole("admin_kab_kota"),
    hasRole("admin_provinsi"),
  );
  const activeRegion = getEffectiveRefereeRegion(
    regionLocked,
    kabupatenKotaId,
    filters?.kabupatenKotaId,
  );
  const page = filters?.page || 1;
  const pageSize = filters?.pageSize || 50;
  const offset = (page - 1) * pageSize;

  return useQuery({
    queryKey: ["referees", user?.id ?? null, kabupatenKotaId, regionLocked, filters],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_referees", {
        _license_level: filters?.licenseLevel || undefined,
        _is_active: filters?.isActive ?? undefined,
        _kabupaten_kota_id: activeRegion,
        _search: filters?.search || undefined,
        _limit: pageSize,
        _offset: offset,
      });

      if (error) throw error;

      const refereeRows = data ?? [];
      const regionIds = [...new Set(
        refereeRows.flatMap((referee) => referee.kabupaten_kota_id ? [referee.kabupaten_kota_id] : []),
      )];
      const { data: regions, error: regionsError } = regionIds.length
        ? await supabase.from("kabupaten_kota").select("id, name").in("id", regionIds)
        : { data: [], error: null };
      if (regionsError) throw regionsError;

      const regionNames = new Map<string, string>(
        (regions ?? []).map((region): [string, string] => [region.id, region.name]),
      );
      return refereeRows.map((referee): Referee => ({
        ...referee,
        birth_date: referee.birth_date ?? null,
        kabupaten_kota_id: referee.kabupaten_kota_id ?? null,
        kabupaten_kota_name: referee.kabupaten_kota_id
          ? regionNames.get(referee.kabupaten_kota_id) ?? null
          : null,
        license_level: referee.license_level ?? null,
        profile_photo_url: referee.profile_photo_url ?? null,
        afk_origin: referee.afk_origin ?? null,
      }));
    },
  });
}

export function useRefereesCount(filters?: Omit<RefereeFilters, 'page' | 'pageSize'>) {
  const { user, kabupatenKotaId, hasRole } = useAuth();
  const regionLocked = isRefereeRegionLocked(
    hasRole("admin_kab_kota"),
    hasRole("admin_provinsi"),
  );
  const activeRegion = getEffectiveRefereeRegion(
    regionLocked,
    kabupatenKotaId,
    filters?.kabupatenKotaId,
  );

  return useQuery({
    queryKey: ["referees-count", user?.id ?? null, kabupatenKotaId, regionLocked, filters],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("count_referees", {
        _license_level: filters?.licenseLevel || undefined,
        _is_active: filters?.isActive ?? undefined,
        _kabupaten_kota_id: activeRegion,
        _search: filters?.search || undefined,
      });

      if (error) throw error;
      return data;
    },
  });
}

// Export referees to CSV
export function exportRefereesToCSV(
  referees: Referee[],
  filename: string = 'referees-export.csv',
  regionMetadata?: string,
) {
  const headers = [
    'Nama Lengkap',
    'Lisensi',
    'Kabupaten/Kota',
    'Status',
    'Tanggal Bergabung',
    'Tanggal Lahir',
  ];

  const rows = referees.map(ref => [
    ref.full_name,
    ref.license_level || '-',
    ref.kabupaten_kota_name || '-',
    ref.is_active ? 'Aktif' : 'Non-Aktif',
    ref.created_at ? new Date(ref.created_at).toLocaleDateString('id-ID') : '-',
    ref.birth_date ? new Date(ref.birth_date).toLocaleDateString('id-ID') : '-',
  ]);

  const csvContent = [
    ...(regionMetadata ? [[escapeCsvCell("Wilayah Terkunci"), escapeCsvCell(regionMetadata)].join(","), ""] : []),
    headers.map(h => escapeCsvCell(h)).join(','),
    ...rows.map(row => row.map(cell => escapeCsvCell(cell)).join(','))
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function useReferee(id: string) {
  return useQuery({
    queryKey: ["referees", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select(`
          ${REFEREE_PROFILE_COLUMNS},
          kabupaten_kota:kabupaten_kota_id (id, name)
        `)
        .eq("id", id)
        .maybeSingle();

      if (error) throw error;
      
      if (!data) return null;

      // Check if user has wasit role
      const { data: roleData } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", id)
        .eq("role", "wasit")
        .maybeSingle();

      if (!roleData) return null;

      return {
        ...data,
        kabupaten_kota_name: data.kabupaten_kota?.name || null,
      };
    },
    enabled: !!id,
  });
}

export function useRefereeStats() {
  const { user, kabupatenKotaId, hasRole } = useAuth();
  const regionLocked = isRefereeRegionLocked(
    hasRole("admin_kab_kota"),
    hasRole("admin_provinsi"),
  );
  const activeRegion = getEffectiveRefereeRegion(regionLocked, kabupatenKotaId);

  return useQuery({
    queryKey: ["referee-stats", user?.id ?? null, kabupatenKotaId, regionLocked],
    queryFn: async () => {
      const count = (filters?: { _is_active?: boolean; _license_level?: string }) =>
        supabase.rpc("count_referees", {
          _kabupaten_kota_id: activeRegion,
          _is_active: filters?._is_active,
          _license_level: filters?._license_level,
        });
      const results = await Promise.all([
        count(),
        count({ _is_active: true }),
        count({ _is_active: false }),
        count({ _license_level: "Level_1" }),
        count({ _license_level: "Level_2" }),
        count({ _license_level: "Level_3" }),
      ]);
      const failed = results.find((result) => result.error);
      if (failed?.error) throw failed.error;
      const [total, active, inactive, level_1, level_2, level_3] = results.map((result) => result.data ?? 0);

      return {
        total,
        active,
        inactive,
        level_1,
        level_2,
        level_3,
      };
    },
  });
}

export function useUpdateReferee() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      ...updates
    }: {
      id: string;
      full_name?: string;
      birth_date?: string;
      kabupaten_kota_id?: string;
      license_level?: string;
      afk_origin?: string;
      occupation?: string;
      is_active?: boolean;
    }) => {
      let normalizedUpdates: Record<string, unknown> & { afk_origin?: string | null } = { ...updates };
      if (updates.kabupaten_kota_id) {
        const { data: region } = await supabase
          .from("kabupaten_kota")
          .select("name")
          .eq("id", updates.kabupaten_kota_id)
          .maybeSingle();
        normalizedUpdates.afk_origin = region?.name ? `AFK ${region.name}` : null;
      }

      const { data, error } = await supabase
        .from("profiles")
        .update(normalizedUpdates as never)
        .eq("id", id)
        .select(REFEREE_PROFILE_COLUMNS)
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["referees"] });
      queryClient.invalidateQueries({ queryKey: ["referees", data.id] });
      queryClient.invalidateQueries({ queryKey: ["referee-stats"] });
      toast.success("Data wasit berhasil diperbarui");
    },
    onError: (error) => {
      toast.error("Gagal memperbarui data wasit: " + error.message);
    },
  });
}

export function useToggleRefereeStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => {
      const { data, error } = await supabase
        .from("profiles")
        .update({ is_active: isActive })
        .eq("id", id)
        .select(REFEREE_PROFILE_COLUMNS)
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["referees"] });
      queryClient.invalidateQueries({ queryKey: ["referees", data.id] });
      queryClient.invalidateQueries({ queryKey: ["referee-stats"] });
      toast.success(variables.isActive ? "Wasit diaktifkan" : "Wasit dinonaktifkan");
    },
    onError: (error) => {
      toast.error("Gagal mengubah status wasit: " + error.message);
    },
  });
}

// License level options
export const LICENSE_LEVELS = [
  { value: "level_1", label: "Level 1" },
  { value: "level_2", label: "Level 2" },
  { value: "level_3", label: "Level 3" },
];

export function getLicenseBadgeColor(level: string | null) {
  switch (level) {
    case "level_1":
      return "bg-yellow-100 text-yellow-800 border-yellow-200";
    case "level_2":
      return "bg-blue-100 text-blue-800 border-blue-200";
    case "level_3":
      return "bg-green-100 text-green-800 border-green-200";    
    default:
      return "bg-gray-100 text-gray-600 border-gray-200";
  }
}
