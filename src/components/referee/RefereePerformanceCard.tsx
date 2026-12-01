import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { StatusBadge } from "@/components/ui/status-badge";
import { useRefereeAssessmentHistory, useRefereePerformanceIndex } from "@/hooks/useRefereeAssessments";
import { ASSESSMENT_ASPECTS } from "@/lib/refereeAssessment";
import { format } from "date-fns";
import { id } from "date-fns/locale";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
} from "recharts";

interface RefereePerformanceCardProps {
  refereeId: string;
  defaultTab?: "radar" | "seasons" | "matches";
}

const metricKeys = [
  "avg_laws_application_score",
  "avg_positioning_movement_score",
  "avg_match_control_score",
  "avg_teamwork_communication_score",
] as const;

export function RefereePerformanceCard({ refereeId, defaultTab = "radar" }: RefereePerformanceCardProps) {
  const { data = [], isLoading, isError } = useRefereePerformanceIndex(refereeId);
  const history = useRefereeAssessmentHistory(refereeId);
  const totalAssessments = data.reduce((total, row) => total + row.assessment_count, 0);
  const weightedAverage = (key: (typeof metricKeys)[number]) => {
    if (!totalAssessments) return 0;
    return (
      data.reduce((total, row) => total + row[key] * row.assessment_count, 0) / totalAssessments
    );
  };

  const radarData = ASSESSMENT_ASPECTS.map((aspect, index) => ({
    aspect: ["Penerapan LOTG", "Posisi & fisik", "Kontrol laga", "Kerja sama"][index],
    score: Math.round(weightedAverage(metricKeys[index])),
  }));

  const seasonRows = [...data]
    .reduce<Array<{ year: number; count: number; scoreTotal: number }>>((rows, row) => {
      const current = rows.find((item) => item.year === row.season_year);
      if (current) {
        current.count += row.assessment_count;
        current.scoreTotal += row.avg_final_score * row.assessment_count;
      } else {
        rows.push({
          year: row.season_year,
          count: row.assessment_count,
          scoreTotal: row.avg_final_score * row.assessment_count,
        });
      }
      return rows;
    }, [])
    .sort((left, right) => right.year - left.year);

  return (
    <Card className="border-border/80 shadow-none">
      <CardHeader className="pb-3">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Evaluasi teknis
        </p>
        <CardTitle className="text-xl">Kartu Rapor Kinerja</CardTitle>
        <CardDescription>
          {isLoading ? "Memuat riwayat penilaian..." : `${totalAssessments} penilaian terbit`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isError || history.isError ? (
          <p className="py-8 text-center text-sm text-destructive" role="alert">
            Rapor kinerja belum dapat dimuat.
          </p>
        ) : isLoading || history.isLoading ? (
          <div className="h-[280px] animate-pulse rounded-md bg-muted" aria-label="Memuat rapor" />
        ) : totalAssessments === 0 ? (
          <div className="py-10 text-center">
            <p className="font-medium">Belum ada evaluasi terbit</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Rapor akan terbentuk setelah penilai menerbitkan evaluasi pertandingan.
            </p>
          </div>
        ) : (
          <Tabs defaultValue={defaultTab}>
            <TabsList className="grid h-auto w-full grid-cols-1 sm:max-w-2xl sm:grid-cols-3">
              <TabsTrigger value="radar">Radar Kinerja</TabsTrigger>
              <TabsTrigger value="seasons">Performa per Musim</TabsTrigger>
              <TabsTrigger value="matches">Riwayat Evaluasi Laga</TabsTrigger>
            </TabsList>
            <TabsContent value="radar" className="mt-3">
              <div className="grid items-center gap-4 md:grid-cols-[minmax(0,1.3fr)_minmax(180px,0.7fr)]">
                <div className="h-[280px] min-w-0" aria-label="Grafik radar kemampuan wasit">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={radarData} outerRadius="72%">
                      <PolarGrid />
                      <PolarAngleAxis dataKey="aspect" tick={{ fontSize: 11 }} />
                      <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                      <Radar
                        name="Rata-rata skor"
                        dataKey="score"
                        stroke="hsl(var(--primary))"
                        fill="hsl(var(--primary))"
                        fillOpacity={0.28}
                      />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
                <dl className="grid grid-cols-2 gap-3 md:grid-cols-1">
                  <div className="border-l-2 border-primary pl-3">
                    <dt className="text-xs text-muted-foreground">Rata-rata akhir</dt>
                    <dd className="mt-1 text-2xl font-bold tabular-nums">
                      {(
                        data.reduce(
                          (sum, row) => sum + row.avg_final_score * row.assessment_count,
                          0,
                        ) / totalAssessments
                      ).toFixed(2)}
                    </dd>
                  </div>
                  {radarData.map((item) => (
                    <div key={item.aspect} className="border-l-2 border-border pl-3">
                      <dt className="text-xs text-muted-foreground">{item.aspect}</dt>
                      <dd className="mt-1 text-lg font-semibold tabular-nums">{item.score}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </TabsContent>
            <TabsContent value="seasons" className="mt-3">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[360px] text-left text-sm">
                  <thead className="border-b text-xs text-muted-foreground">
                    <tr>
                      <th className="py-3 pr-3 font-medium">Musim</th>
                      <th className="py-3 pr-3 text-right font-medium">Penilaian</th>
                      <th className="py-3 text-right font-medium">Rata-rata</th>
                    </tr>
                  </thead>
                  <tbody>
                    {seasonRows.map((row) => (
                      <tr key={row.year} className="border-b last:border-0">
                        <td className="py-3 pr-3 font-medium">{row.year}</td>
                        <td className="py-3 pr-3 text-right tabular-nums">{row.count}</td>
                        <td className="py-3 text-right font-semibold tabular-nums">
                          {(row.scoreTotal / row.count).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </TabsContent>
            <TabsContent value="matches" className="mt-3">
              {!history.data?.length ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  Belum ada riwayat evaluasi laga yang diterbitkan.
                </p>
              ) : (
                <Accordion type="multiple" className="divide-y">
                  {history.data.map((assessment) => {
                    const scoreStatus = assessment.final_score >= 90
                      ? "success"
                      : assessment.final_score >= 80
                        ? "primary"
                        : assessment.final_score >= 70
                          ? "warning"
                          : "error";

                    return (
                      <AccordionItem key={assessment.id} value={assessment.id} className="border-b border-border last:border-b-0">
                        <AccordionTrigger className="gap-4 py-4 hover:no-underline">
                          <span className="min-w-0 flex-1 text-left">
                            <span className="block truncate font-medium">{assessment.match_label}</span>
                            <span className="mt-1 block text-xs text-muted-foreground">
                              {assessment.event_name} · {format(new Date(`${assessment.match_date}T00:00:00`), "dd MMM yyyy", { locale: id })} · {assessment.referee_role}
                            </span>
                          </span>
                          <StatusBadge status={scoreStatus} className="shrink-0">
                            {assessment.final_score.toFixed(2)} / 100
                          </StatusBadge>
                        </AccordionTrigger>
                        <AccordionContent>
                          <dl className="grid gap-4 border-t pt-4 sm:grid-cols-2">
                            <div>
                              <dt className="text-xs font-semibold uppercase text-muted-foreground">Poin Positif</dt>
                              <dd className="mt-1 whitespace-pre-wrap text-sm">{assessment.positive_points || "Tidak ada catatan."}</dd>
                            </div>
                            <div>
                              <dt className="text-xs font-semibold uppercase text-muted-foreground">Area Perbaikan</dt>
                              <dd className="mt-1 whitespace-pre-wrap text-sm">{assessment.areas_for_improvement || "Tidak ada catatan."}</dd>
                            </div>
                            <div className="sm:col-span-2">
                              <dt className="text-xs font-semibold uppercase text-muted-foreground">Catatan Insiden · Tingkat Kesulitan</dt>
                              <dd className="mt-1 whitespace-pre-wrap text-sm">
                                {assessment.difficulty_level} · {assessment.incident_notes || "Tidak ada catatan insiden."}
                              </dd>
                            </div>
                          </dl>
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })}
                </Accordion>
              )}
            </TabsContent>
          </Tabs>
        )}
      </CardContent>
    </Card>
  );
}
