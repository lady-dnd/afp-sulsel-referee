import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { invokeServerTask } from "@/lib/server-tasks";

export function useVerifyHonor() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { id: string; status: "verified" | "rejected"; notes?: string }) => {
      const { data, error } = await invokeServerTask<{
        success: boolean;
        idempotent?: boolean;
        notifications?: { pending?: boolean; inAppFailed?: number; whatsappFailed?: number };
      }>(
        "transition-honor-status",
        {
          body: { honorId: input.id, status: input.status, notes: input.notes },
        },
      );
      if (error) throw error;
      if (!data?.success) throw new Error("Status honor tidak berhasil diperbarui");
      return data;
    },
    onSuccess: (data, input) => {
      void queryClient.invalidateQueries({ queryKey: ["honors"] });
      void queryClient.invalidateQueries({ queryKey: ["honor-statistics"] });
      toast.success(input.status === "verified" ? "Honor berhasil diverifikasi" : "Honor ditolak");
      if (
        data.notifications?.pending ||
        (data.notifications?.inAppFailed ?? 0) > 0 ||
        (data.notifications?.whatsappFailed ?? 0) > 0
      ) {
        toast.warning("Status honor tersimpan, tetapi sebagian notifikasi perlu ditindaklanjuti.");
      }
    },
    onError: (error: Error) => toast.error(`Gagal memperbarui honor: ${error.message}`),
  });
}

export interface DisburseHonorInput {
  honorId: string;
  transferReference: string;
  transferDate: string;
  transferProofUrl: string;
  notes: string;
}

interface DisburseHonorResponse {
  success: boolean;
  idempotent?: boolean;
  notifications?: {
    whatsappSent?: number;
    whatsappSkipped?: number;
    whatsappFailed?: number;
    inAppFailed?: number;
    pending?: boolean;
  };
}

export function useDisburseHonor() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: DisburseHonorInput) => {
      const { data, error } = await invokeServerTask<DisburseHonorResponse>("disburse-honor", {
        body: {
          honorId: input.honorId,
          transferReference: input.transferReference,
          transferDate: input.transferDate,
          transferProofUrl: input.transferProofUrl,
          notes: input.notes,
        },
      });
      if (error) throw error;
      if (!data?.success) throw new Error("Server tidak mengembalikan hasil pencairan");
      return data;
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ["honors"] });
      void queryClient.invalidateQueries({ queryKey: ["honor-statistics"] });
      toast.success(data.idempotent ? "Pencairan honor sudah tercatat" : "Pencairan honor berhasil dicatat");
      if ((data.notifications?.whatsappFailed ?? 0) > 0 || (data.notifications?.inAppFailed ?? 0) > 0 || data.notifications?.pending) {
        toast.warning("Pencairan tercatat, tetapi pemberitahuan WhatsApp masih perlu ditindaklanjuti.");
      } else if ((data.notifications?.whatsappSkipped ?? 0) > 0) {
        toast.warning("Pencairan tercatat; nomor WhatsApp wasit belum tersedia.");
      }
    },
    onError: (error: Error) => toast.error(`Gagal memproses pencairan: ${error.message}`),
  });
}