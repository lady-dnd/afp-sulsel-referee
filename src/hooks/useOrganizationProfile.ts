import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useUpdateOrganizationProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      entityType: "club" | "school";
      entityId: string;
      address: string;
      phone: string;
      email: string;
      logoUrl: string;
    }) => {
      const table = input.entityType === "club" ? "clubs" : "schools";
      const { error } = await supabase
        .from(table)
        .update({
          address: input.address || null,
          phone: input.phone || null,
          email: input.email || null,
          logo_url: input.logoUrl || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", input.entityId);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["my-organization-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["verified-clubs"] });
      void queryClient.invalidateQueries({ queryKey: ["verified-schools"] });
    },
  });
}
