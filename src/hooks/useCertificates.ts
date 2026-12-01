import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { generateCertificateNumber } from "@/lib/pdf/tournamentCertificatesPdf";

export interface TournamentCertificate {
  id: string;
  certificateNumber: string;
  certificateType: string;
  eventId: string;
  teamId: string | null;
  playerId: string | null;
  recipientName: string;
  recipientRole: string;
  teamName: string | null;
  achievementLabel: string | null;
  verificationCode: string;
  issuedAt: string;
  metadata: unknown;
}

export interface CertificateVerification {
  isVerified: boolean;
  status: string;
  certificateNumber: string | null;
  certificateType: string | null;
  recipientName: string | null;
  recipientRole: string | null;
  teamName: string | null;
  achievementLabel: string | null;
  eventName: string | null;
  issuedAt: string | null;
  verificationCode: string;
}

interface QueryError {
  message: string;
}

interface CertificateQueryBuilder {
  select(columns: string): CertificateQueryBuilder;
  eq(column: string, value: unknown): CertificateQueryBuilder;
  order(column: string, options?: { ascending?: boolean }): CertificateQueryBuilder;
  then<TResult>(onfulfilled: (value: { data: unknown[] | null; error: QueryError | null }) => TResult): Promise<TResult>;
}

interface CertificateMutationBuilder {
  insert(values: unknown): CertificateMutationBuilder;
  then<TResult>(onfulfilled: (value: { data: unknown[] | null; error: QueryError | null }) => TResult): Promise<TResult>;
}

interface CertificateClient {
  from(table: string): CertificateQueryBuilder & CertificateMutationBuilder;
  rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: QueryError | null }>;
}

const certificateClient = supabase as unknown as CertificateClient;

function normalizeCertificate(row: Record<string, unknown>): TournamentCertificate {
  return {
    id: String(row.id ?? ""),
    certificateNumber: String(row.certificate_number ?? row.certificateNumber ?? ""),
    certificateType: String(row.certificate_type ?? row.certificateType ?? ""),
    eventId: String(row.event_id ?? row.eventId ?? ""),
    teamId: typeof (row.team_id ?? row.teamId) === "string" ? String(row.team_id ?? row.teamId) : null,
    playerId: typeof (row.player_id ?? row.playerId) === "string" ? String(row.player_id ?? row.playerId) : null,
    recipientName: String(row.recipient_name ?? row.recipientName ?? ""),
    recipientRole: String(row.recipient_role ?? row.recipientRole ?? ""),
    teamName: typeof (row.team_name ?? row.teamName) === "string" ? String(row.team_name ?? row.teamName) : null,
    achievementLabel: typeof (row.achievement_label ?? row.achievementLabel) === "string" ? String(row.achievement_label ?? row.achievementLabel) : null,
    verificationCode: String(row.verification_code ?? row.verificationCode ?? ""),
    issuedAt: String(row.issued_at ?? row.issuedAt ?? ""),
    metadata: row.metadata,
  };
}

export function useTournamentCertificates(eventId: string) {
  return useQuery({
    queryKey: ["tournament-certificates", eventId],
    enabled: Boolean(eventId),
    queryFn: async (): Promise<TournamentCertificate[]> => {
      const result = await certificateClient
        .from("tournament_certificates")
        .select("*")
        .eq("event_id", eventId)
        .order("issued_at", { ascending: false });
      if (result.error) throw result.error;
      return (result.data ?? []).map((row) => normalizeCertificate(row as Record<string, unknown>));
    },
  });
}

export interface GenerateEventCertificatesInput {
  eventId: string;
  eventCode: string;
  certificateType: "PARTICIPATION_PLAYER" | "PARTICIPATION_OFFICIAL" | "CHAMPION_1" | "CHAMPION_2" | "CHAMPION_3" | "TOP_SCORER" | "BEST_PLAYER" | "BEST_GOALKEEPER" | "FAIR_PLAY";
  recipients: Array<{ playerId?: string; teamId?: string; recipientName: string; recipientRole: string; teamName?: string; achievementLabel?: string; certificateType?: "PARTICIPATION_PLAYER" | "PARTICIPATION_OFFICIAL" | "CHAMPION_1" | "CHAMPION_2" | "CHAMPION_3" | "TOP_SCORER" | "BEST_PLAYER" | "BEST_GOALKEEPER" | "FAIR_PLAY" }>;
}

export function useGenerateEventCertificates() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: GenerateEventCertificatesInput): Promise<TournamentCertificate[]> => {
      const year = new Date().getFullYear();
      const rows = input.recipients.map((recipient, index) => {
        const verificationCode = crypto.randomUUID().replace(/-/g, "").slice(0, 32).toUpperCase();
        return {
          certificate_number: generateCertificateNumber(year, input.eventCode, input.certificateType, index + 1),
          certificate_type: recipient.certificateType ?? input.certificateType,
          event_id: input.eventId,
          team_id: recipient.teamId ?? null,
          player_id: recipient.playerId ?? null,
          recipient_name: recipient.recipientName,
          recipient_role: recipient.recipientRole,
          team_name: recipient.teamName ?? null,
          achievement_label: recipient.achievementLabel ?? null,
          verification_code: verificationCode,
          metadata: {},
        };
      });

      const result = await certificateClient
        .from("tournament_certificates")
        .insert(rows);
      if (result.error) throw result.error;
      return (result.data ?? []).map((row) => normalizeCertificate(row as Record<string, unknown>));
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: ["tournament-certificates", input.eventId] });
    },
  });
}

export function useVerifyCertificate(verificationCode: string) {
  return useQuery({
    queryKey: ["tournament-certificate-verification", verificationCode],
    enabled: Boolean(verificationCode),
    queryFn: async (): Promise<CertificateVerification> => {
      const result = await certificateClient.rpc("verify_tournament_certificate_rpc", {
        p_verification_code: verificationCode,
      });
      if (result.error) throw result.error;
      const row = result.data as Record<string, unknown>;
      return {
        isVerified: Boolean(row.is_verified),
        status: String(row.status ?? "DOKUMEN TIDAK DITEMUKAN"),
        certificateNumber: typeof row.certificate_number === "string" ? row.certificate_number : null,
        certificateType: typeof row.certificate_type === "string" ? row.certificate_type : null,
        recipientName: typeof row.recipient_name === "string" ? row.recipient_name : null,
        recipientRole: typeof row.recipient_role === "string" ? row.recipient_role : null,
        teamName: typeof row.team_name === "string" ? row.team_name : null,
        achievementLabel: typeof row.achievement_label === "string" ? row.achievement_label : null,
        eventName: typeof row.event_name === "string" ? row.event_name : null,
        issuedAt: typeof row.issued_at === "string" ? row.issued_at : null,
        verificationCode: String(row.verification_code ?? verificationCode),
      };
    },
  });
}
