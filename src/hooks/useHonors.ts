import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { createNotification } from "@/hooks/useNotifications";
import { invokeServerTask } from "@/lib/server-tasks";
import { calculateHonorTotal, isValidHonorTransition } from "@/lib/honorWorkflow";

export type HonorStatus = "draft" | "submitted" | "verified" | "rejected" | "disbursed";

export interface Honor {
  id: string;
  referee_id: string;
  event_id: string | null;
  amount: number;
  notes: string | null;
  status: HonorStatus;
  verified_by: string | null;
  verified_at: string | null;
  disbursed_at: string | null;
  disbursed_by: string | null;
  transfer_proof_url: string | null;
  payment_reference: string | null;
  created_at: string;
  updated_at: string;
  events?: {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    category: string | null;
  } | null;
  referee?: {
    id: string;
    full_name: string;
    bank_name: string | null;
    bank_account_number: string | null;
    bank_account_holder: string | null;
  } | null;
  verifier?: {
    id: string;
    full_name: string;
  } | null;
}

export interface HonorStatistics {
  referee_id: string;
  total_verified: number;
  total_pending: number;
  total_rejected: number;
  total_earned: number;
  pending_amount: number;
}

// Get count of pending honor submissions (status: submitted) waiting for admin verification
export function usePendingHonorsCount() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["pending-honors-count", user?.id],
    queryFn: async (): Promise<number> => {
      if (!user) return 0;

      const { count, error } = await supabase
        .from("honors")
        .select("id", { count: "exact", head: true })
        .eq("status", "submitted");

      if (error) return 0;
      return count ?? 0;
    },
    enabled: !!user,
    refetchInterval: 30000,
  });
}

// Get honors (auto-filters based on role)
export function useHonors(filters?: { status?: HonorStatus; refereeId?: string }) {
  const { user, isAdmin } = useAuth();

  return useQuery({
    queryKey: ["honors", user?.id, isAdmin(), filters],
    queryFn: async () => {
      if (!user) return [];

      // Optimized: Use join to get referee and event data in single query
      let query = supabase
        .from("honors")
        .select(`
          *,
          events!event_id (id, name, start_date, end_date, category),
          referee:profiles!referee_id (
            id,
            full_name
          )
        `)
        .order("created_at", { ascending: false });

      // Non-admins only see their own honors
      if (!isAdmin()) {
        query = query.eq("referee_id", user.id);
      } else if (filters?.refereeId) {
        query = query.eq("referee_id", filters.refereeId);
      }

      if (filters?.status) {
        query = query.eq("status", filters.status);
      }

      const { data, error } = await query;
      if (error) throw error;
      
      // Map the joined data to match interface
      const honors = (data || []).map(honor => ({
        ...honor,
        referee: (honor as any).referee || null,
      })) as unknown as Honor[];

      if (!isAdmin() || honors.length === 0) return honors;

      const { data: bankDetails, error: bankDetailsError } = await invokeServerTask<{
        accounts: Record<string, {
          bank_name: string | null;
          bank_account_number: string | null;
          bank_account_holder: string | null;
        }>;
      }>("get-honor-bank-details", { body: { honor_ids: honors.map((honor) => honor.id) } });
      if (bankDetailsError) throw bankDetailsError;

      return honors.map((honor) => ({
        ...honor,
        referee: honor.referee ? {
          ...honor.referee,
          ...(bankDetails?.accounts[honor.id] ?? {
            bank_name: null,
            bank_account_number: null,
            bank_account_holder: null,
          }),
        } : null,
      }));
    },
    enabled: !!user,
  });
}

// Get honor statistics for a referee - calculate directly from honors table
export function useHonorStatistics(refereeId?: string) {
  const { user } = useAuth();
  const targetId = refereeId || user?.id;

  return useQuery({
    queryKey: ["honor-statistics", targetId],
    queryFn: async (): Promise<HonorStatistics> => {
      if (!targetId) {
        return {
          referee_id: "",
          total_verified: 0,
          total_pending: 0,
          total_rejected: 0,
          total_earned: 0,
          pending_amount: 0,
        };
      }

      // Fetch honors directly and calculate statistics
      const { data, error } = await supabase
        .from("honors")
        .select("status, amount")
        .eq("referee_id", targetId);

      if (error) throw error;

      const stats = (data || []).reduce(
        (acc, honor) => {
          if (honor.status === "verified" || honor.status === "disbursed") {
            acc.total_verified += 1;
            acc.total_earned = calculateHonorTotal([{ amount: acc.total_earned }, { amount: honor.amount }]);
          } else if (honor.status === "submitted" || honor.status === "draft") {
            acc.total_pending += 1;
            acc.pending_amount += honor.amount;
          } else if (honor.status === "rejected") {
            acc.total_rejected += 1;
          }
          return acc;
        },
        {
          referee_id: targetId,
          total_verified: 0,
          total_pending: 0,
          total_rejected: 0,
          total_earned: 0,
          pending_amount: 0,
        }
      );

      return stats;
    },
    enabled: !!targetId,
  });
}

// Get eligible events for honor submission (assigned and completed)
export function useEligibleEventsForHonor() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["eligible-events-honor", user?.id],
    queryFn: async () => {
      if (!user) return [];

      // Get assigned events
      const { data: assignments, error: assignError } = await supabase
        .from("event_assignments")
        .select(`
          event:event_id (id, name, start_date, end_date, status, category)
        `)
        .eq("referee_id", user.id)
        .neq("status", "cancelled");

      if (assignError) throw assignError;

      // Get existing honors to exclude
      const { data: existingHonors } = await supabase
        .from("honors")
        .select("event_id")
        .eq("referee_id", user.id);

      const existingEventIds = new Set(existingHonors?.map(h => h.event_id) || []);

      // Filter to only completed events without existing honors
      const eligibleEvents = (assignments || [])
        .filter(a => a.event && a.event.status === "SELESAI" && !existingEventIds.has(a.event.id))
        .map(a => a.event!);

      return eligibleEvents;
    },
    enabled: !!user,
  });
}

// Create honor (by referee)
export function useCreateHonor() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (honor: {
      event_id: string | null;
      amount: number;
      notes?: string;
      status?: "draft" | "submitted";
    }) => {
      if (!user) throw new Error("User not authenticated");

      const { data, error } = await supabase
        .from("honors")
        .insert({
          ...honor,
          referee_id: user.id,
          status: honor.status || "draft",
        })
        .select()
        .single();

      if (error) {
        if (error.message.includes("tidak ditugaskan")) {
          throw new Error("Anda tidak ditugaskan ke event ini");
        }
        throw error;
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["honors"] });
      queryClient.invalidateQueries({ queryKey: ["eligible-events-honor"] });
      toast.success("Honor berhasil ditambahkan");
    },
    onError: (error) => {
      toast.error("Gagal menambahkan honor: " + error.message);
    },
  });
}

// Update honor draft (by referee - only draft status)
export function useUpdateHonor() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, amount, notes }: { id: string; amount?: number; notes?: string }) => {
      const updates: { amount?: number; notes?: string } = {};
      if (amount !== undefined) updates.amount = amount;
      if (notes !== undefined) updates.notes = notes;

      const { data, error } = await supabase
        .from("honors")
        .update(updates)
        .eq("id", id)
        .eq("status", "draft") // Only allow updating drafts
        .select()
        .single();

      if (error) {
        if (error.message.includes("tidak dapat mengubah")) {
          throw new Error("Tidak dapat mengubah honor yang sudah disubmit");
        }
        throw error;
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["honors"] });
      toast.success("Honor berhasil diperbarui");
    },
    onError: (error) => {
      toast.error("Gagal memperbarui honor: " + error.message);
    },
  });
}

// Submit honor for verification (by referee)
export function useSubmitHonor() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      if (!isValidHonorTransition("draft", "submitted")) throw new Error("Transisi honor tidak valid");
      const { data, error } = await supabase
        .from("honors")
        .update({ status: "submitted" })
        .eq("id", id)
        .eq("status", "draft")
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["honors"] });
      toast.success("Honor berhasil diajukan untuk verifikasi");
    },
    onError: (error) => {
      toast.error("Gagal mengajukan honor: " + error.message);
    },
  });
}

// Verify honor (by admin)
export function useVerifyHonor() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({ id, status, notes }: { id: string; status: "verified" | "rejected"; notes?: string }) => {
      if (!user) throw new Error("User not authenticated");
      if (!isValidHonorTransition("submitted", status)) throw new Error("Transisi honor tidak valid");

      const updates: {
        status: "verified" | "rejected";
        verified_by: string;
        verified_at: string;
        notes?: string;
      } = {
        status,
        verified_by: user.id,
        verified_at: new Date().toISOString(),
      };
      if (notes) updates.notes = notes;

      const { data, error } = await supabase
        .from("honors")
        .update(updates)
        .eq("id", id)
        .eq("status", "submitted") // Only allow verifying submitted honors
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: async (data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["honors"] });
      queryClient.invalidateQueries({ queryKey: ["honor-statistics"] });
      
      // Create notification for referee
      await createNotification({
        userId: data.referee_id,
        type: "honor",
        action: variables.status,
        title: variables.status === "verified" ? "Honor Diverifikasi" : "Honor Ditolak",
        message: variables.status === "verified" 
          ? `Honor Anda sebesar ${formatCurrency(data.amount)} telah diverifikasi.`
          : `Honor Anda sebesar ${formatCurrency(data.amount)} ditolak.${variables.notes ? ` Catatan: ${variables.notes}` : ""}`,
        entityType: "honors",
        entityId: data.id,
      });

      toast.success(
        variables.status === "verified" 
          ? "Honor berhasil diverifikasi" 
          : "Honor ditolak"
      );
    },
    onError: (error) => {
      toast.error("Gagal memverifikasi honor: " + error.message);
    },
  });
}

export function useDisburseHonor() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { honorId: string; paymentReference: string; transferProofUrl: string }) => {
      const { data, error } = await invokeServerTask<{
        honor_id: string;
        whatsapp_status: "sent" | "skipped" | "failed";
        notification_created: boolean;
      }>("disburse-honor", {
        body: {
          honor_id: input.honorId,
          payment_reference: input.paymentReference,
          transfer_proof_url: input.transferProofUrl,
        },
      });

      if (error) throw error;
      if (!data) throw new Error("Server tidak mengembalikan hasil pencairan");
      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["honors"] });
      queryClient.invalidateQueries({ queryKey: ["honor-statistics"] });
      toast.success("Pencairan honor berhasil dicatat");
      if (data.whatsapp_status !== "sent") {
        toast.warning(data.whatsapp_status === "skipped"
          ? "Nomor WhatsApp wasit belum tersedia; pemberitahuan WA tidak dikirim."
          : "Pencairan tercatat, tetapi pengiriman WhatsApp gagal.");
      }
    },
    onError: (error: Error) => {
      toast.error("Gagal memproses pencairan: " + error.message);
    },
  });
}

// Delete draft honor (by referee)
export function useDeleteHonor() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (id: string) => {
      if (!user) throw new Error("User not authenticated");

      const { error } = await supabase
        .from("honors")
        .delete()
        .eq("id", id)
        .eq("status", "draft")
        .eq("referee_id", user.id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["honors"] });
      queryClient.invalidateQueries({ queryKey: ["eligible-events-honor"] });
      toast.success("Honor berhasil dihapus");
    },
    onError: (error) => {
      toast.error("Gagal menghapus honor: " + error.message);
    },
  });
}

// Legacy support
export function useHonorStats() {
  return useHonorStatistics();
}

// Helper functions
export function getHonorStatusDisplay(status: HonorStatus) {
  switch (status) {
    case "draft":
      return { label: "Draft", variant: "neutral" as const, color: "text-muted-foreground" };
    case "submitted":
      return { label: "Diajukan", variant: "warning" as const, color: "text-yellow-600" };
    case "verified":
      return { label: "Diverifikasi", variant: "success" as const, color: "text-green-600" };
    case "disbursed":
      return { label: "Sudah Ditransfer", variant: "success" as const, color: "text-green-700" };
    case "rejected":
      return { label: "Ditolak", variant: "error" as const, color: "text-red-600" };
    default:
      return { label: status, variant: "neutral" as const, color: "text-muted-foreground" };
  }
}

export function formatCurrency(amount: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}
