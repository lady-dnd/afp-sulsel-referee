import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { MatchDspOfficialDocument } from "@/lib/matchDspDocument";

interface RpcResult {
  data: unknown;
  error: { message: string } | null;
}

export function useMatchDsp(matchId: string) {
  return useQuery({
    queryKey: ["match-dsp-official", matchId],
    queryFn: async (): Promise<MatchDspOfficialDocument | null> => {
      const client = supabase as unknown as {
        rpc(name: string, args: { p_match_id: string }): Promise<RpcResult>;
      };
      const response = await client.rpc("get_match_dsp_official_document_rpc", { p_match_id: matchId });
      if (response.error) throw new Error(response.error.message);
      return (response.data as MatchDspOfficialDocument | null) ?? null;
    },
    enabled: Boolean(matchId),
  });
}