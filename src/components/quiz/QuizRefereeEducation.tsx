import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useQuizIndividualHistory } from "@/hooks/useQuizAnalytics";

export function QuizRefereeEducation() {
  const history = useQuizIndividualHistory();
  const data = history.data || { profile:{}, summary:{}, lotg_history:[] };
  const summary = data.summary || {};

  return (
    <div className="space-y-5">
      <div><h2 className="text-xl font-bold">Pendidikan &amp; Evaluasi</h2><p className="text-sm text-muted-foreground">Riwayat LOTG Quiz dan Video Test yang mengikuti hak akses pribadi.</p></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Total attempt",summary.total_attempts||0],
          ["Attempt selesai",summary.completed_attempts||0],
          ["Lulus",summary.passed_attempts||0],
          ["Rata-rata skor",`${summary.average_score||0}%`],
        ].map(([label,value])=><Card key={String(label)}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-bold">{value}</p></CardContent></Card>)}
      </div>

      <Card><CardHeader><CardTitle className="text-base">Riwayat asesmen</CardTitle></CardHeader><CardContent className="space-y-2">
        {history.isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Memuat riwayat assessment...</p> : (data.lotg_history||[]).length ? (data.lotg_history||[]).map((item:any)=><div key={item.attempt_id} className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_auto]"><div><p className="font-medium">{item.assignment_title}</p><p className="text-xs text-muted-foreground">{item.package_title} · {item.sport} · {item.submitted_at ? new Date(item.submitted_at).toLocaleString("id-ID") : "Belum submit"}</p></div><div className="text-right"><p className="font-bold">{item.overall_score ?? 0}%</p><Badge variant={item.passing_status=== "passed"?"default":"outline"}>{item.passing_status || "pending"}</Badge></div></div>) : <p className="py-8 text-center text-sm text-muted-foreground">Belum ada hasil asesmen.</p>}
      </CardContent></Card>
    </div>
  );
}
