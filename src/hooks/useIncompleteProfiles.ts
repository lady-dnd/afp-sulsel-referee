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

interface IncompleteProfileQueryResult {
  data: unknown[] | null;
  error: { message: string } | null;
}

interface IncompleteProfileQuery extends PromiseLike<IncompleteProfileQueryResult> {
  eq(column: string, value: unknown): IncompleteProfileQuery;
  in(column: string, values: unknown[]): IncompleteProfileQuery;
  order(column: string, options?: { ascending?: boolean }): IncompleteProfileQuery;
}

interface IncompleteProfileReader {
  from(table: "profiles"): {
    select(columns: string): IncompleteProfileQuery;
  };
}

type IncompleteProfileRow = Omit<IncompleteProfile, "email" | "kabupaten_kota_name">;
 
 export function useIncompleteProfiles() {
   return useQuery({
     queryKey: ["incomplete-profiles"],
     queryFn: async () => {
      const reader = supabase as unknown as IncompleteProfileReader;
      const { data, error: profilesError } = await reader
         .from("profiles")
        .select("id,full_name,kabupaten_kota_id,requested_role,created_at,incomplete_warned_at,incomplete_cleanup_after,incomplete_cleanup_status")
         .eq("is_profile_complete", false)
        .in("registration_status", ["pending", "approved"])
         .order("created_at", { ascending: false });
 
       if (profilesError) throw profilesError;
      const profiles = (data ?? []) as IncompleteProfileRow[];
      const regionIds = [...new Set(profiles.flatMap((profile) => profile.kabupaten_kota_id ? [profile.kabupaten_kota_id] : []))];
      const regionNames = new Map<string, string>();
      if (regionIds.length > 0) {
        const { data: regions, error: regionError } = await supabase
          .from("kabupaten_kota")
          .select("id,name")
          .in("id", regionIds);
        if (regionError) throw regionError;
        for (const region of regions ?? []) regionNames.set(region.id, region.name);
      }

      return profiles.map((profile) => ({
        ...profile,
        email: "",
        kabupaten_kota_name: profile.kabupaten_kota_id ? regionNames.get(profile.kabupaten_kota_id) ?? null : null,
      }));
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