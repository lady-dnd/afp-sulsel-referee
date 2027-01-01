import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { invokeServerTask } from "@/lib/server-tasks";
import { getAvatarExtension } from "@/lib/profileImage";

export interface Profile {
  id: string;
  full_name: string;
  birth_date: string | null;
  afk_origin: string | null;
  kabupaten_kota_id: string | null;
  kabupaten_kota?: { id: string; name: string } | null;
  occupation: string | null;
  license_level: string | null;
  license_expiry: string | null;
  profile_photo_url: string | null;
  license_photo_url: string | null;
  ktp_photo_url: string | null;
  is_profile_complete: boolean;
  created_at: string;
  updated_at: string;
}

export interface BankAccountDetails {
  bank_name: string;
  bank_account_number: string;
  bank_account_holder: string;
}

export interface OwnCoachLicense {
  license_type: string | null;
  license_number: string | null;
}

export interface OwnIncompleteCleanup {
  isProfileComplete: boolean;
  registrationStatus: string | null;
  cleanupAfter: string | null;
  cleanupStatus: string | null;
}

export function useOwnIncompleteCleanup() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["own-incomplete-cleanup", user?.id],
    queryFn: async () => {
      const { data, error } = await invokeServerTask<OwnIncompleteCleanup>("get-own-incomplete-cleanup");
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });
}

export function useOwnCoachLicense() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["own-coach-license", user?.id],
    queryFn: async () => {
      const { data, error } = await invokeServerTask<OwnCoachLicense>("get-own-coach-license");
      if (error) throw error;
      return data ?? { license_type: null, license_number: null };
    },
    enabled: !!user,
  });
}

export function useProfile() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["profile", user?.id],
    queryFn: async () => {
      if (!user) return null;
      
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, birth_date, afk_origin, kabupaten_kota_id, kabupaten_kota:kabupaten_kota_id(id, name), occupation, license_level, license_expiry, profile_photo_url, license_photo_url, ktp_photo_url, is_profile_complete, created_at, updated_at")
        .eq("id", user.id)
        .maybeSingle();

      if (error) throw error;
      return data as Profile | null;
    },
    enabled: !!user,
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  const { user, refreshProfile } = useAuth();

  return useMutation({
    mutationFn: async (updates: Partial<Profile>) => {
      if (!user) throw new Error("User not authenticated");

      const regionId = updates.kabupaten_kota_id;
      const { kabupaten_kota: _kabupatenKota, ...profileUpdates } = updates;
      let afkOrigin = profileUpdates.afk_origin;
      if (regionId) {
        const { data: region } = await supabase
          .from("kabupaten_kota")
          .select("name")
          .eq("id", regionId)
          .maybeSingle();
        afkOrigin = region?.name ? `AFK ${region.name}` : afkOrigin;
      }

      const { data, error } = await supabase
        .from("profiles")
        .update((regionId ? { ...profileUpdates, afk_origin: afkOrigin } : profileUpdates) as never)
        .eq("id", user.id)
        .select("id, full_name, birth_date, afk_origin, kabupaten_kota_id, kabupaten_kota:kabupaten_kota_id(id, name), occupation, license_level, license_expiry, profile_photo_url, license_photo_url, ktp_photo_url, is_profile_complete, created_at, updated_at")
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["profile", user?.id] });
      void refreshProfile({ silent: true });
      toast.success("Profil berhasil diperbarui");
    },
    onError: (error) => {
      console.error("Profile update failed:", error);
      toast.error("Profil gagal diperbarui. Silakan coba lagi.");
    },
  });
}

export function useOwnBankAccount() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["own-bank-account", user?.id],
    queryFn: async () => {
      const { data, error } = await invokeServerTask<BankAccountDetails | {
        bank_name: string | null;
        bank_account_number: string | null;
        bank_account_holder: string | null;
      }>("get-own-bank-account");
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });
}

export function useUpdateBankAccount() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (details: BankAccountDetails) => {
      if (!user) throw new Error("User not authenticated");

      const { data, error } = await supabase
        .from("profiles")
        .update(details as never)
        .eq("id", user.id)
        .select("id")
        .single();

      if (error) throw error;
      if (!data?.id) throw new Error("Profil rekening tidak ditemukan.");
      return details;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["profile", user?.id] });
      queryClient.invalidateQueries({ queryKey: ["own-bank-account", user?.id] });
      toast.success("Informasi rekening berhasil diperbarui");
    },
    onError: (error) => {
      toast.error("Informasi rekening gagal diperbarui: " + error.message);
    },
  });
}

export async function uploadProfileImage(
  userId: string,
  file: File,
  bucket: "avatars" | "documents" | "account-registration-documents",
  type: "profile" | "license" | "ktp" | "role-document"
): Promise<string> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Ukuran dokumen maksimal 5 MB.");
  }
  if (bucket === "account-registration-documents" && !["application/pdf", "image/jpeg", "image/png"].includes(file.type)) {
    throw new Error("Format dokumen harus PDF, JPG, atau PNG.");
  }

  const fileExt = bucket === "avatars"
    ? getAvatarExtension(file.type)
    : file.name.split(".").pop();
  if (!fileExt) throw new Error("Format foto profil harus PNG, JPG, WebP, atau GIF.");
  const fileName = `${userId}/${type}-${Date.now()}.${fileExt}`;

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(fileName, file, { upsert: false });

  if (uploadError) throw uploadError;

  if (bucket === "account-registration-documents") {
    return fileName;
  }

  if (bucket === "avatars") {
    // Avatars live in a private bucket and are served through the app's public avatar route.
    return `/api/public/avatars/${fileName}`;
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(fileName);
  return data.publicUrl;
}
