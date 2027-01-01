import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { ArrowLeft, Loader2 } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MatchLineupEditor } from "@/components/match/MatchLineupEditor";
import { useMyOrganizationSummary } from "@/hooks/useOrganizationSummary";
import { useOrganizationTeams } from "@/hooks/useOrganizationTeams";
import { useMatchDsp } from "@/hooks/useMatchDsp";
import { generateDspPrintHtml } from "@/lib/matchDspDocument";

function DspPage() {
  const { id: eventId, matchId } = Route.useParams();
  const summary = useMyOrganizationSummary();
  const entityType = summary.data?.entity_type;
  const teams = useOrganizationTeams(entityType, summary.data?.entity_id);
  const dsp = useMatchDsp(matchId);
  const organizationTeams = (teams.data ?? []).filter((item) => item.event_id === eventId);
  const team = organizationTeams.find((item) =>
    item.team_id === dsp.data?.team_a.id || item.team_id === dsp.data?.team_b.id
  ) ?? organizationTeams.find((item) =>
    item.team_name === dsp.data?.team_a.name || item.team_name === dsp.data?.team_b.name
  );

  const printDsp = () => {
    if (!dsp.data) return;
    const section = dsp.data.team_a.id === team?.team_id ? dsp.data.team_a : dsp.data.team_b.id === team?.team_id ? dsp.data.team_b : null;
    if (!section) return;
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;
    printWindow.document.write(generateDspPrintHtml({ ...dsp.data, team_a: section, team_b: section }));
    printWindow.document.close();
  };

  return <AppLayout title="Susun DSP"><div className="mx-auto max-w-5xl space-y-4 p-4 pb-10 sm:p-6"><Button variant="ghost" size="sm" asChild><a href={`/events/${eventId}/standings?tab=schedule`}><ArrowLeft className="mr-2 h-4 w-4" />Kembali ke jadwal tim</a></Button>
    {!team ? <Card><CardContent className="p-5 text-sm text-muted-foreground">{teams.isLoading || dsp.isLoading ? <><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Memuat tim...</> : "Tim organisasi tidak ditemukan pada pertandingan ini."}</CardContent></Card> : <MatchLineupEditor matchId={matchId} teamId={team.team_id} onPrint={printDsp} />}
  </div></AppLayout>;
}

export const Route = createFileRoute("/events/$id/matches/$matchId_/dsp")({ ssr: false, head: () => createContentRouteHead("Dokumen DSP Pertandingan - AFP Sulsel", "Tinjau dan kelola dokumen daftar susunan pemain pertandingan."), component: () => <ProtectedRoute requireRole={["manajer_klub", "official_sekolah"]}><DspPage /></ProtectedRoute> });
