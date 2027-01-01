import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useNavigate } from "@/lib/navigation";
import { useMyQuizAssignments } from "@/hooks/useQuizAssignments";

function RefereeAssessmentsPage() {
  const navigate = useNavigate();
  const assessments = useMyQuizAssignments();
  const rows = assessments.data || [];
  return (
    <AppLayout title="Penugasan Evaluasi" eyebrow="Performa & penilaian" description="Lihat dan selesaikan penugasan evaluasi wasit.">
      <div className="mx-auto max-w-5xl space-y-5 px-4 py-5">
        <div><h1 className="text-2xl font-bold">Penugasan Kuis Saya</h1><p className="text-sm text-muted-foreground">LOTG Quiz dan Video Test yang ditugaskan secara resmi.</p></div>
        {assessments.isLoading ? <p className="py-10 text-center text-sm text-muted-foreground">Memuat penugasan...</p> : rows.length ? <div className="grid gap-3 md:grid-cols-2">{rows.map((item:any)=><Card key={item.id}><CardHeader><CardTitle className="text-base">{item.title}</CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-sm text-muted-foreground">{item.package_title}</p><div className="flex flex-wrap gap-2"><Badge variant="outline">{item.sport}</Badge><Badge>{item.participant_status}</Badge></div><Button className="min-h-11 w-full" onClick={()=>navigate(`/referee/assessment/${item.id}`)}>Mulai / Lanjutkan</Button></CardContent></Card>)}</div> : <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">Belum ada penugasan kuis.</CardContent></Card>}
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/referee/assessments")({
  head: () => createContentRouteHead("Penilaian Wasit - AFP Sulsel", "Tinjau penugasan dan hasil penilaian performa wasit."),
  ssr: false,
  component: () => (
    <ProtectedRoute requireRole="wasit" requireProfileComplete>
      <RefereeAssessmentsPage />
    </ProtectedRoute>
  ),
});
