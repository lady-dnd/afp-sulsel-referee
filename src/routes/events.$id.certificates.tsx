import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, Download, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Link } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useEvent } from "@/hooks/useEvents";
import { useTournamentTeams } from "@/hooks/useTournamentTeams";
import { useTournamentStandings, useTournamentTopScorers } from "@/hooks/useTournamentStandings";
import { useGenerateEventCertificates, useTournamentCertificates, type GenerateEventCertificatesInput } from "@/hooks/useCertificates";
import { downloadTournamentCertificatePdf } from "@/lib/pdf/tournamentCertificatesPdf";
import { canManageTournamentOperations } from "@/lib/tournamentOperationsPermissions";

function TournamentCertificatesPage() {
  const { id: eventId = "" } = Route.useParams();
  const event = useEvent(eventId);
  const teams = useTournamentTeams(eventId);
  const standings = useTournamentStandings(eventId);
  const topScorers = useTournamentTopScorers(eventId, undefined, 25);
  const certificates = useTournamentCertificates(eventId);
  const generateCertificates = useGenerateEventCertificates();
  const { user, role } = useAuth();

  const canIssueCertificates = canManageTournamentOperations(role, user?.id, event.data);

  const issueParticipation = () => {
    const approvedTeams = (teams.data ?? []).filter((team) => team.status === "OFFICIALLY_APPROVED");
    if (approvedTeams.length === 0) {
      toast.error("Tidak ada tim resmi yang dapat diterbitkan sertifikatnya.");
      return;
    }
    generateCertificates.mutate({
      eventId,
      eventCode: event.data?.name ?? eventId,
      certificateType: "PARTICIPATION_PLAYER",
      recipients: approvedTeams.map((team) => ({
        teamId: team.id,
        recipientName: team.team_name,
        recipientRole: "Peserta Resmi",
        teamName: team.team_name,
        achievementLabel: "Sertifikat Partisipasi Tim",
      })),
    }, {
      onSuccess: () => toast.success("Sertifikat partisipasi peserta diterbitkan"),
      onError: (error) => toast.error(error instanceof Error ? error.message : "Penerbitan sertifikat gagal"),
    });
  };

  const issueAwards = () => {
    const recipients: GenerateEventCertificatesInput["recipients"] = [];
    const top = topScorers.data?.[0];
    if (top) {
      recipients.push({
        playerId: top.playerId,
        teamId: top.teamId,
        recipientName: top.fullName,
        recipientRole: "Top Scorer",
        teamName: top.teamName,
        achievementLabel: `Top Scorer · ${top.totalGoals} Gol`,
        certificateType: "TOP_SCORER",
      });
    }
    const winners = [...(standings.data ?? [])].sort((a, b) => a.rank - b.rank).filter((row) => row.rank <= 3);
    winners.forEach((row) => {
      recipients.push({
        teamId: row.teamId,
        recipientName: row.teamName,
        recipientRole: row.rank === 1 ? "JUARA 1" : row.rank === 2 ? "JUARA 2" : "JUARA 3",
        teamName: row.teamName,
        achievementLabel: row.rank === 1 ? "Juara 1 Turnamen" : row.rank === 2 ? "Juara 2 Turnamen" : "Juara 3 Turnamen",
        certificateType: row.rank === 1 ? "CHAMPION_1" : row.rank === 2 ? "CHAMPION_2" : "CHAMPION_3",
      });
    });
    if (recipients.length === 0) {
      toast.error("Belum ada hasil klasemen atau Top Scorer untuk diterbitkan.");
      return;
    }
    generateCertificates.mutate({
      eventId,
      eventCode: event.data?.name ?? eventId,
      certificateType: top ? "TOP_SCORER" : "CHAMPION_1",
      recipients,
    }, {
      onSuccess: () => toast.success("Piagam Top Scorer dan juara diterbitkan"),
      onError: (error) => toast.error(error instanceof Error ? error.message : "Penerbitan piagam gagal"),
    });
  };

  return (
    <AppLayout title="Pusat E-Sertifikat">
      <div className="mx-auto max-w-5xl space-y-5 p-4 pb-10 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><Button variant="ghost" size="sm" asChild><Link to={`/events/${eventId}`}><ArrowLeft className="mr-2 h-4 w-4" />Kembali ke Event</Link></Button><h1 className="mt-3 text-2xl font-semibold">Pusat e-Sertifikat</h1></div>
          <p className="text-sm text-muted-foreground">{event.data?.name ?? "Turnamen"}</p>
        </div>
        {canIssueCertificates && (
          <div className="flex flex-wrap gap-3">
            <Button onClick={issueParticipation} disabled={generateCertificates.isPending || !user}>{generateCertificates.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}Terbitkan Semua e-Sertifikat Tim Peserta</Button>
            <Button variant="outline" onClick={issueAwards} disabled={generateCertificates.isPending || !user}><ShieldCheck className="mr-2 h-4 w-4" />Terbitkan Piagam Top Scorer &amp; Juara</Button>
          </div>
        )}
        {!canIssueCertificates && (
          <p className="rounded-md border border-border bg-muted/40 p-3 text-sm text-muted-foreground">Mode audit: penerbitan sertifikat dibatasi untuk penyelenggara turnamen.</p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {(certificates.data ?? []).map((certificate) => (
            <Card key={certificate.id}><CardContent className="space-y-3 p-4">
              <p className="text-xs text-muted-foreground">{certificate.certificateNumber}</p>
              <p className="font-semibold">{certificate.recipientName}</p>
              <p className="text-sm text-muted-foreground">{certificate.achievementLabel ?? certificate.recipientRole}</p>
              <Button size="sm" variant="outline" onClick={() => void downloadTournamentCertificatePdf({
                certificateNumber: certificate.certificateNumber,
                certificateType: certificate.certificateType,
                recipientName: certificate.recipientName,
                recipientRole: certificate.recipientRole,
                teamName: certificate.teamName,
                achievementLabel: certificate.achievementLabel,
                tournamentName: event.data?.name ?? "Turnamen AFP Sulsel",
                issuedAt: new Date(certificate.issuedAt).toLocaleDateString("id-ID"),
                verificationCode: certificate.verificationCode,
              })}><Download className="mr-2 h-4 w-4" />Unduh PDF</Button>
            </CardContent></Card>
          ))}
          {(certificates.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">Belum ada sertifikat diterbitkan.</p>}
        </div>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/events/$id/certificates")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Pusat E-Sertifikat — AFP Sulsel" },
    { name: "description", content: "Sertifikat partisipasi dan piagam penghargaan turnamen AFP Sulsel." },
    { property: "og:title", content: "Pusat E-Sertifikat — AFP Sulsel" },
    { property: "og:description", content: "Sertifikat partisipasi dan piagam penghargaan turnamen AFP Sulsel." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: TournamentCertificatesPage,
});
