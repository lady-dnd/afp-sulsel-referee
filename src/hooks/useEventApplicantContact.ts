import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface EventApplicantContact {
  applicant_phone: string | null;
  applicant_email: string | null;
}

// Keep this read independent of event mutation and notification dependencies.
export function useEventApplicantContact(eventId?: string | null) {
  return useQuery({
    queryKey: ["event-applicant-contact", eventId],
    queryFn: async (): Promise<EventApplicantContact | null> => {
      if (!eventId) return null;
      const { data, error } = await supabase
        .from("event_applicant_contacts")
        .select("applicant_phone, applicant_email")
        .eq("event_id", eventId)
        .maybeSingle();

      if (error) {
        console.warn("Failed to fetch applicant contact:", error);
        return null;
      }
      return data;
    },
    enabled: Boolean(eventId),
  });
}