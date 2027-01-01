import { invokeServerTask } from "@/lib/server-tasks";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export interface IncompleteProfile {
  id: string;
  full_name: string;
  email: string;
  kabupaten_kota_id: string | null;
  kabupaten_kota_name: string | null;
  requested_role: string | null;
  created_at: string;
  incomplete_warned_at: string | null;
  incomplete_cleanup_after: string | null;
  incomplete_cleanup_status: string | null;
}

export function useIncompleteProfiles() {
  return useQuery({
    queryKey: ["incomplete-profiles"],
    queryFn: async () => {
      const { data, error } = await invokeServerTask<{ profiles: IncompleteProfile[] }>("get-incomplete-profiles");
      if (error) throw error;
      return data?.profiles ?? [];
    },
  });
}

 export function useIncompleteProfileCount() {
   return useQuery({
     queryKey: ["incomplete-profile-count"],
     queryFn: async () => {
       const { count, error } = await supabase
         .from("profiles")
         .select("id", { count: "exact", head: true })
         .eq("is_profile_complete", false)
        .in("registration_status", ["pending", "approved"]);

       if (error) throw error;
       return count || 0;
     },
     // Refetch every 5 minutes
     staleTime: 5 * 60 * 1000,
   });
 }

 export function useSendProfileReminder() {
   const queryClient = useQueryClient();

   return useMutation({
     mutationFn: async (userIds: string[]) => {
       const { data, error } = await invokeServerTask(
         "send-profile-reminder",
         {
           body: { userIds },
         }
       );

       if (error) throw error;
       return data;
     },
     onSuccess: () => {
       queryClient.invalidateQueries({ queryKey: ["incomplete-profiles"] });
       toast.success("Email reminder berhasil dikirim");
     },
     onError: (error: Error) => {
       toast.error("Gagal mengirim email: " + error.message);
     },
   });
 }