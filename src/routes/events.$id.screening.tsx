import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowLeft, Printer, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Link } from "@/lib/navigation";
import { useTournamentTeams, useTournamentRosters, useUpdateTournamentTeamStatus, type TournamentTeam } from "@/hooks/useTournamentTeams";

function TeamScreeningCard({ team }: { team: TournamentTeam }) {
  const rosters = useTournamentRosters(team.id);
  const updateStatus = useUpdateTournamentTeamStatus();
  const [note, setNote] = useState(team.screening_notes ?? "");

  const printDsp = () => {
    const rosterHtml = (rosters.data ?? []).map((row) => `
      <tr><td>${row.jersey_number}</td><td>${row.player_id}</td><td>${row.position}</td><td>${row.screening_status}</td></tr>
    `).join("");
    const printWindow = window.open("", "_blank", "noopener,noreferrer");
    if (!printWindow) {
      toast.error("Pop-up cetak diblokir browser.");
      return;
    }
    printWindow.document.write(`<!doctype html><html><head><title>DSP ${team.team_name}</title>
      <style>body{font-family:Arial,sans-serif;padding:24px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #333;padding:8px;text-align:left}</style></head>
      <body><h1>Daftar Susunan Pemain (DSP)</h1><h2>${team.team_name}</h2>
      <table><thead><tr><th>No Punggung</th><th>ID Pemain</th><th>Posisi</th><th>Status Skrining</th></tr></thead><tbody>${rosterHtml}</tbody></table>
      <script>window.onload=()=>window.print()</script></body></html>`);
    printWindow.document.close();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-3">
          <span>{team.team_name}</span>
          <span className="text-sm font-medium">{team.status}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="text-sm">
          {(rosters.data ?? []).length ? (rosters.data ?? []).map((row) => (
            <div key={row.id} className="flex justify-between border-b py-2">
              <span>#{row.jersey_number} · {row.position}</span>
              <span>{row.screening_status}</span>
            </div>
          )) : <p className="text-muted-foreground">Belum ada roster.</p>}
        </div>
        <Textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Catatan revisi" />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={printDsp}><Printer className="mr-2 h-4 w-4" />Cetak DSP</Button>
          <Button onClick={async () => {
            try { await updateStatus.mutateAsync({ teamId: team.id, status: "OFFICIALLY_APPROVED", note }); toast.success("Roster disahkan."); }
            catch (error) { toast.error(error instanceof Error ? error.message : "Gagal menyahkan roster."); }
          }}><ShieldCheck className="mr-2 h-4 w-4" />Sahkan Roster</Button>
          <Button variant="destructive" onClick={async () => {
            try { await updateStatus.mutateAsync({ teamId: team.id, status: "NEEDS_REVISION", note }); toast.success("Permintaan revisi dikirim."); }
            catch (error) { toast.error(error instanceof Error ? error.message : "Gagal menyimpan revisi."); }
          }}>Minta Revisi</Button>
        </div>
      </CardContent>
    </Card>
  );
}

function ScreeningPanel() {
  const { id: eventId } = Route.useParams();
  const teams = useTournamentTeams(eventId);
  const [tab, setTab] = useState("SUBMITTED");
  const filtered = useMemo(() => (teams.data ?? []).filter((team) => {
    if (tab === "ALL") return true;
    return team.status === tab;
  }), [teams.data, tab]);

  return (
    <AppLayout title="Screening Tim">
      <div className="space-y-4 p-4 md:p-6">
        <div className="flex items-center gap-3">
          <Link to={`/events/${eventId}`}><Button variant="ghost" size="icon" aria-label="Kembali"><ArrowLeft className="h-5 w-5" /></Button></Link>
          <div><h1 className="text-2xl font-semibold">Review Screening Pendaftar</h1><p className="text-sm text-muted-foreground">Kelola hasil skrining dan pengesahan tim.</p></div>
        </div>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="SUBMITTED">SUBMITTED</TabsTrigger>
            <TabsTrigger value="SCREENING_PASSED">LOLOS</TabsTrigger>
            <TabsTrigger value="OFFICIALLY_APPROVED">DISETUJUI</TabsTrigger>
            <TabsTrigger value="NEEDS_REVISION">REVISI</TabsTrigger>
            <TabsTrigger value="ALL">SEMUA</TabsTrigger>
          </TabsList>
          <TabsContent value={tab} className="mt-4 grid gap-4 md:grid-cols-2">
            {filtered.map((team) => <TeamScreeningCard key={team.id} team={team} />)}
            {!filtered.length && <p className="text-sm text-muted-foreground">Tidak ada tim pada status ini.</p>}
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/events/$id/screening")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Skrining Tim — AFP Sulsel" },
    { name: "description", content: "Review skrining dan pengesahan roster tim turnamen AFP Sulsel." },
    { property: "og:title", content: "Skrining Tim — AFP Sulsel" },
    { property: "og:description", content: "Review skrining dan pengesahan roster tim turnamen AFP Sulsel." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: () => (
    <ProtectedRoute requireRole={["admin_provinsi", "admin_kab_kota", "panitia"]} requireProfileComplete>
      <ScreeningPanel />
    </ProtectedRoute>
  ),
});
