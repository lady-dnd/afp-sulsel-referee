import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type BannerCategory = "flyer_turnamen" | "course_cpd" | "sponsorship" | "official" | "general";
export type BannerStatus = "draft" | "scheduled" | "active" | "paused" | "ended" | "archived";
export type BannerApprovalStatus = "draft" | "pending" | "approved" | "rejected" | "archived";

export interface AppBanner {
  id: string;
  title: string;
  summary: string | null;
  category: BannerCategory;
  status: BannerStatus;
  approval_status: BannerApprovalStatus;
  placements: string[];
  desktop_image_path: string | null;
  mobile_image_path: string | null;
  cta_label: string | null;
  cta_url: string | null;
  target_all: boolean;
  target_roles: string[];
  target_regions: string[];
  start_at: string | null;
  end_at: string | null;
  priority: number;
  is_popup: boolean;
  popup_frequency_hours: number;
  is_sponsor: boolean;
  sponsor_label: string | null;
  owner_id: string;
  event_id: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  impressions: number;
  clicks: number;
  dismissals: number;
  created_at: string;
  updated_at: string;
}

export interface ActiveBanner {
  id: string;
  title: string;
  summary: string | null;
  category: BannerCategory;
  desktop_image_path: string | null;
  mobile_image_path: string | null;
  cta_label: string | null;
  cta_url: string | null;
  is_sponsor: boolean;
  sponsor_label: string | null;
  is_popup: boolean;
  popup_frequency_hours: number;
  priority: number;
  target_all?: boolean;
}

export type BannerForm = Omit<AppBanner,
  "id" | "owner_id" | "reviewed_by" | "reviewed_at" | "review_notes" |
  "impressions" | "clicks" | "created_at" | "updated_at">;

export function useAdminBanners() {
  return useQuery({
    queryKey: ["app-banners-admin"],
    queryFn: async () => {
      const rpc = supabase as unknown as {
        rpc: (name: string) => PromiseLike<{ data: AppBanner[] | null; error: { message?: string } | null }>;
      };
      const { data, error } = await rpc.rpc("list_admin_banners");
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export function useActiveBanners(placement: string, regionId?: string, role?: string) {
  return useQuery({
    queryKey: ["app-banners-active", placement, regionId ?? null, role ?? null],
    queryFn: async () => {
      const rpc = supabase as unknown as {
        rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: ActiveBanner[] | null; error: { message?: string } | null }>;
      };
      const { data, error } = await rpc.rpc("get_active_banners", {
        p_placement: placement,
        p_region_id: regionId ?? null,
        p_role: role ?? null,
      });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export function useSaveBanner() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, insertId, userId, value }: { id?: string; insertId?: string; userId: string; value: Partial<BannerForm> }) => {
      if (!value.title?.trim()) throw new Error("Judul banner wajib diisi");
      const payload = {
        ...(insertId ? { id: insertId } : {}),
        ...value,
        title: value.title.trim(),
        summary: value.summary?.trim() || null,
        cta_label: value.cta_label?.trim() || null,
        cta_url: value.cta_url?.trim() || null,
        sponsor_label: value.sponsor_label?.trim() || null,
        ...(id ? {} : { owner_id: userId }),
      };
      if (payload.cta_url) {
        const isInternalPath = payload.cta_url.startsWith("/") && !payload.cta_url.startsWith("//");
        let isSecureExternalUrl = false;
        try {
          const url = new URL(payload.cta_url);
          isSecureExternalUrl = url.protocol === "https:" && Boolean(url.hostname);
        } catch {
          isSecureExternalUrl = false;
        }
        if (!isInternalPath && !isSecureExternalUrl) {
          throw new Error("Tautan harus berupa alamat HTTPS atau path internal.");
        }
      }
      type BannerSaveResult = PromiseLike<{
        data: { id: string }[] | { id: string } | null;
        error: { message?: string } | null;
      }>;
      type BannerSaveQuery = {
        update: (value: Record<string, unknown>) => {
          eq: (column: string, value: string) => {
            select: (columns: string) => BannerSaveResult;
          };
        };
        insert: (value: Record<string, unknown>) => {
          select: (columns: string) => { single: () => BannerSaveResult };
        };
      };
      const bannerClient = supabase as unknown as { from: (table: string) => BannerSaveQuery };
      const table = bannerClient.from("app_banners");
      const result = id
        ? await table.update(payload).eq("id", id).select("id")
        : await table.insert(payload).select("id").single();
      if (result.error) throw new Error(result.error.message ?? "Gagal menyimpan banner.");
      if (id) {
        const updatedRows = Array.isArray(result.data) ? result.data : [];
        if (updatedRows.length !== 1) {
          throw new Error("Perubahan tidak tersimpan. Pastikan akun memiliki izin mengedit banner ini.");
        }
        return updatedRows[0];
      }
      return result.data as { id: string } | null;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["app-banners-admin"] });
      void queryClient.invalidateQueries({ queryKey: ["app-banners-active"] });
    },
  });
}

export function useSubmitBanner() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (bannerId: string) => {
      const rpc = supabase as unknown as {
        rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ error: { message?: string } | null }>;
      };
      const { error } = await rpc.rpc("submit_banner_for_review", { p_banner_id: bannerId });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["app-banners-admin"] });
    },
  });
}

export function useActivateBannerDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (bannerId: string) => {
      const rpc = supabase as unknown as {
        rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ error: { message?: string } | null }>;
      };
      const { error } = await rpc.rpc("activate_banner_draft", { p_banner_id: bannerId });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["app-banners-admin"] });
      void queryClient.invalidateQueries({ queryKey: ["app-banners-active"] });
    },
  });
}

export function useReviewBanner() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ bannerId, decision, notes }: { bannerId: string; decision: "approved" | "rejected"; notes?: string }) => {
      const rpc = supabase as unknown as {
        rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ error: { message?: string } | null }>;
      };
      const { error } = await rpc.rpc("review_banner", { p_banner_id: bannerId, p_decision: decision, p_notes: notes ?? null });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["app-banners-admin"] });
      void queryClient.invalidateQueries({ queryKey: ["app-banners-active"] });
    },
  });
}

export function useDeleteBanner() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ bannerId, desktopImagePath, mobileImagePath }: { bannerId: string; desktopImagePath: string | null; mobileImagePath: string | null }) => {
      const bannerClient = supabase as unknown as {
        from: (table: string) => {
          delete: () => { eq: (column: string, value: string) => PromiseLike<{ error: { message?: string } | null }> };
        };
      };
      const { error } = await bannerClient.from("app_banners").delete().eq("id", bannerId);
      if (error) throw new Error(error.message ?? "Gagal menghapus banner.");

      const imagePaths = [desktopImagePath, mobileImagePath].filter((path): path is string => Boolean(path));
      if (imagePaths.length) {
        await supabase.storage.from("app-banners").remove(imagePaths);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["app-banners-admin"] });
      void queryClient.invalidateQueries({ queryKey: ["app-banners-active"] });
    },
  });
}

export function useSetBannerDeliveryStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ bannerId, status }: { bannerId: string; status: "active" | "paused" | "archived" }) => {
      const rpc = supabase as unknown as {
        rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ error: { message?: string } | null }>;
      };
      const { error } = await rpc.rpc("set_banner_delivery_status", { p_banner_id: bannerId, p_status: status });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["app-banners-admin"] });
      void queryClient.invalidateQueries({ queryKey: ["app-banners-active"] });
    },
  });
}

export async function uploadBannerImage(userId: string, bannerId: string, variant: "desktop" | "mobile", file: File) {
  const contentType = file.type === "image/jpg" ? "image/jpeg" : file.type;
  const extension = contentType === "image/jpeg"
    ? "jpg"
    : contentType === "image/webp"
      ? "webp"
      : contentType === "image/png"
        ? "png"
        : null;
  if (!extension) throw new Error("Gambar harus berformat JPG, PNG, atau WebP.");

  const normalizedFile = file.type === contentType
    ? file
    : new File([file], `${variant}.${extension}`, { type: contentType, lastModified: file.lastModified });
  const path = `${userId}/${bannerId}/${variant}.${extension}`;
  const { error } = await supabase.storage.from("app-banners").upload(path, normalizedFile, {
    cacheControl: "3600",
    upsert: true,
    contentType,
  });
  if (error) {
    const storageError = error as Error & { statusCode?: string; status?: number };
    throw new Error(
      `Gagal mengunggah gambar banner (${storageError.statusCode ?? storageError.status ?? "400"}): ${storageError.message || "Permintaan Storage ditolak."}`,
    );
  }
  return path;
}

export async function getBannerPopupLastSeen(bannerId: string) {
  const rpc = supabase as unknown as {
    rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: string | null; error: { message?: string } | null }>;
  };
  const { data, error } = await rpc.rpc("get_banner_popup_last_seen", { p_banner_id: bannerId });
  if (error) throw new Error(error.message);
  return data;
}

export async function recordBannerMetric(bannerId: string, metric: "impression" | "click" | "dismiss", placement: string): Promise<boolean> {
  const rpc = supabase as unknown as {
    rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: boolean | null; error: { message?: string } | null }>;
  };
  const { data, error } = await rpc.rpc("record_banner_metric", { p_banner_id: bannerId, p_metric: metric, p_placement: placement });
  if (error) {
    console.warn("Gagal mencatat metric banner:", error.message);
    return false;
  }
  return data === true;
}

export async function getBannerImageSignedUrl(path: string | null) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from("app-banners").createSignedUrl(path, 3600);
  if (error) return null;
  return data.signedUrl;
}

export async function getBannerMediaUrl(
  banner: { id: string; desktop_image_path: string | null; mobile_image_path: string | null; target_all?: boolean },
  variant: "desktop" | "mobile",
): Promise<string | null> {
  const path = variant === "mobile" ? banner.mobile_image_path : banner.desktop_image_path;
  if (!path) return null;
  if (banner.target_all === true) {
    return `/api/public/banner-media/${banner.id}/${variant}`;
  }
  return getBannerImageSignedUrl(path);
}
