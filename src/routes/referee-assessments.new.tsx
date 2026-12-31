import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { format } from "date-fns";
import { id } from "date-fns/locale";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useAssessmentMatches,
  useExistingRefereeAssessment,
  useSaveRefereeAssessment,
  type AssessmentDifficulty,
  type AssessmentStatus,
} from "@/hooks/useRefereeAssessments";
import { useAuth } from "@/contexts/AuthContext";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  ASSESSMENT_ASPECTS,
  canEditRefereeAssessment,
  calculateAssessmentFinalScore,
  getAssessmentFeedback,
  type AssessmentScores,
} from "@/lib/refereeAssessment";
import { toast } from "sonner";

const emptyScores: AssessmentScores = {
  laws_application_score: 70,
  positioning_movement_score: 70,
  match_control_score: 70,
  teamwork_communication_score: 70,
};

interface AssessmentFormState extends AssessmentScores {
  difficultyLevel: AssessmentDifficulty;
  positivePoints: string;
  areasForImprovement: string;
  incidentNotes: string;
}

const emptyForm: AssessmentFormState = {
  ...emptyScores,
  difficultyLevel: "normal",
  positivePoints: "",
  areasForImprovement: "",
  incidentNotes: "",
};

function RefereeAssessmentForm() {
  const { user, isAdminProvinsi } = useAuth();
  const search = Route.useSearch();
  const matches = useAssessmentMatches();
  const saveAssessment = useSaveRefereeAssessment();
  const [matchId, setMatchId] = useState(search.matchId ?? "");
  const [refereeId, setRefereeId] = useState(search.refereeId ?? "");
  const [form, setForm] = useState<AssessmentFormState>(emptyForm);
  const selectedMatch = matches.data?.find((match) => match.id === matchId);
  const selectedReferee = selectedMatch?.referees.find((referee) => referee.id === refereeId);
  const existing = useExistingRefereeAssessment(matchId, refereeId);
  const finalScore = calculateAssessmentFinalScore(form);
  const isPublished = existing.data?.status === "published" && !isAdminProvinsi();

  useEffect(() => {
    setMatchId(search.matchId ?? "");
    setRefereeId(search.refereeId ?? "");
  }, [search.matchId, search.refereeId]);

  useEffect(() => {
    if (existing.isLoading) return;
    if (existing.data) {
      setForm({
        laws_application_score: existing.data.laws_application_score,
        positioning_movement_score: existing.data.positioning_movement_score,
        match_control_score: existing.data.match_control_score,
        teamwork_communication_score: existing.data.teamwork_communication_score,
        difficultyLevel: existing.data.difficulty_level,
        positivePoints: existing.data.positive_points ?? "",
        areasForImprovement: existing.data.areas_for_improvement ?? "",
        incidentNotes: existing.data.incident_notes ?? "",
      });
    } else {
      setForm(emptyForm);
    }
  }, [existing.data, existing.isLoading]);

  const updateScore = (key: keyof AssessmentScores, value: number) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const save = async (status: AssessmentStatus) => {
    if (!user || !selectedMatch || !selectedReferee) return;
    if (existing.data && !canEditRefereeAssessment(existing.data.status, isAdminProvinsi())) return;
    try {
      await saveAssessment.mutateAsync({
        ...form,
        matchId,
        refereeId,
        assessorId: user.id,
        assessmentId: existing.data?.id,
        status,
      });
      toast.success(status === "published" ? "Evaluasi diterbitkan" : "Draft evaluasi disimpan");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Evaluasi gagal disimpan");
    }
  };

  return (
    <AppLayout title="Evaluasi teknis wasit" eyebrow="Performa & penilaian" description="Lengkapi penilaian teknis dan hasil evaluasi wasit.">
      <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Penilaian pertandingan
          </p>
          <h1 className="mt-1 text-2xl font-bold">Evaluasi wasit</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Nilai empat aspek teknis dan catat umpan balik yang dapat ditindaklanjuti.
          </p>
        </div>

        {isPublished && existing.data?.published_at && (
          <div className="rounded-md border border-warning/40 bg-warning/10 p-4 text-sm text-warning" role="status">
            Evaluasi ini telah diterbitkan resmi pada {format(new Date(existing.data.published_at), "dd MMM yyyy", { locale: id })}. Nilai dan catatan terkunci.
          </div>
        )}

        <Card className="border-border/80 shadow-none">
          <CardHeader>
            <CardTitle className="text-lg">Pertandingan dan wasit</CardTitle>
            <CardDescription>
              Hanya pertandingan selesai beserta petugas yang tercatat tersedia untuk dipilih.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="assessment-match">Pertandingan</Label>
              <Select
                value={matchId}
                onValueChange={(value) => {
                  setMatchId(value);
                  const nextMatch = matches.data?.find((match) => match.id === value);
                  setRefereeId(nextMatch?.referees[0]?.id ?? "");
                }}
                disabled={matches.isLoading || !matches.data?.length || isPublished}
              >
                <SelectTrigger id="assessment-match">
                  <SelectValue placeholder="Pilih pertandingan" />
                </SelectTrigger>
                <SelectContent>
                  {matches.data?.map((match) => (
                    <SelectItem key={match.id} value={match.id}>
                      {match.event_name} · #{match.match_number} · {match.match_date} ·{" "}
                      {match.team_a_name} vs {match.team_b_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {matches.isError && (
                <p className="text-sm text-destructive">Daftar pertandingan gagal dimuat.</p>
              )}
              {!matches.isLoading && !matches.data?.length && (
                <p className="text-sm text-muted-foreground">
                  Belum ada pertandingan selesai yang dapat dinilai.
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="assessment-referee">Wasit yang dinilai</Label>
              <Select
                value={refereeId}
                onValueChange={setRefereeId}
                disabled={!selectedMatch?.referees.length || isPublished}
              >
                <SelectTrigger id="assessment-referee">
                  <SelectValue placeholder="Pilih wasit" />
                </SelectTrigger>
                <SelectContent>
                  {selectedMatch?.referees.map((referee) => (
                    <SelectItem key={referee.id} value={referee.id}>
                      {referee.full_name}
                      {referee.license_level ? ` · ${referee.license_level}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-none">
          <CardHeader>
            <CardTitle className="text-lg">Skor aspek teknis</CardTitle>
            <CardDescription>
              Rentang setiap aspek 0–100. Nilai akhir dihitung otomatis sesuai bobot.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-7">
            {ASSESSMENT_ASPECTS.map((aspect) => (
              <div key={aspect.key} className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <Label htmlFor={aspect.key} className="max-w-[75%] text-sm font-medium">
                    {aspect.label}
                  </Label>
                  <span className="text-xs text-muted-foreground">Bobot {aspect.weightLabel}</span>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_76px] items-center gap-4">
                  <Slider
                    value={[form[aspect.key]]}
                    min={0}
                    max={100}
                    step={1}
                    disabled={isPublished}
                    onValueChange={([value]) => updateScore(aspect.key, value ?? 0)}
                    aria-label={aspect.label}
                  />
                  <Input
                    id={aspect.key}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100}
                    step={1}
                    value={form[aspect.key]}
                    disabled={isPublished}
                    onChange={(event) =>
                      updateScore(
                        aspect.key,
                        Math.min(100, Math.max(0, Number(event.target.value) || 0)),
                      )
                    }
                    className="h-10 text-right tabular-nums"
                  />
                </div>
              </div>
            ))}

            <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Nilai akhir berbobot
                </p>
                <p className="mt-1 text-3xl font-bold tabular-nums">
                  {finalScore.toFixed(2)}
                  <span className="ml-1 text-base font-medium text-muted-foreground">/ 100</span>
                </p>
              </div>
              <p className="max-w-sm text-sm text-muted-foreground">
                {getAssessmentFeedback(finalScore)}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-none">
          <CardHeader>
            <CardTitle className="text-lg">Catatan penilai</CardTitle>
            <CardDescription>
              Gunakan contoh spesifik agar umpan balik mudah diterapkan pada pertandingan
              berikutnya.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="assessment-difficulty">Tingkat kesulitan pertandingan</Label>
              <Select
                value={form.difficultyLevel}
                disabled={isPublished}
                onValueChange={(value: AssessmentDifficulty) =>
                  setForm((current) => ({ ...current, difficultyLevel: value }))
                }
              >
                <SelectTrigger id="assessment-difficulty">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Rendah</SelectItem>
                  <SelectItem value="normal">Normal</SelectItem>
                  <SelectItem value="high">Tinggi</SelectItem>
                  <SelectItem value="critical">Kritis</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="assessment-positive">Poin positif</Label>
                <Textarea
                  id="assessment-positive"
                  value={form.positivePoints}
                  disabled={isPublished}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, positivePoints: event.target.value }))
                  }
                  maxLength={4000}
                  rows={4}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="assessment-improvement">Area pengembangan</Label>
                <Textarea
                  id="assessment-improvement"
                  value={form.areasForImprovement}
                  disabled={isPublished}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, areasForImprovement: event.target.value }))
                  }
                  maxLength={4000}
                  rows={4}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="assessment-incidents">Catatan insiden penting</Label>
              <Textarea
                id="assessment-incidents"
                value={form.incidentNotes}
                disabled={isPublished}
                onChange={(event) =>
                  setForm((current) => ({ ...current, incidentNotes: event.target.value }))
                }
                maxLength={4000}
                rows={3}
              />
            </div>
          </CardContent>
        </Card>

        {existing.isError && (
          <p className="text-sm text-destructive" role="alert">
            Evaluasi sebelumnya gagal dimuat.
          </p>
        )}
        {existing.data && (
          <p className="text-sm text-muted-foreground">
            Evaluasi yang sudah ada akan diperbarui. Status saat ini:{" "}
            {existing.data.status === "published" ? "terbit" : "draft"}.
          </p>
        )}
        {isPublished ? (
          <div className="flex justify-end">
            <StatusBadge status="success">Telah Diterbitkan</StatusBadge>
          </div>
        ) : (
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              onClick={() => void save("draft")}
              disabled={!selectedReferee || existing.isLoading || saveAssessment.isPending}
            >
              Simpan draft
            </Button>
            <Button
              onClick={() => void save("published")}
              disabled={!selectedReferee || existing.isLoading || saveAssessment.isPending}
            >
              {saveAssessment.isPending ? "Menyimpan..." : "Terbitkan evaluasi"}
            </Button>
          </div>
        )}
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/referee-assessments/new")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Evaluasi Teknis Wasit — AFP Sulsel" },
    { name: "description", content: "Penilaian aspek teknis pertandingan dan umpan balik untuk wasit AFP Sulsel." },
    { property: "og:title", content: "Evaluasi Teknis Wasit — AFP Sulsel" },
    { property: "og:description", content: "Penilaian aspek teknis pertandingan dan umpan balik untuk wasit AFP Sulsel." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  validateSearch: (search: Record<string, unknown>) => ({
    matchId: typeof search.matchId === "string" ? search.matchId : undefined,
    refereeId: typeof search.refereeId === "string" ? search.refereeId : undefined,
  }),
  component: () => (
    <ProtectedRoute
      requireRole={["evaluator", "admin_provinsi", "admin_kab_kota"]}
      requireProfileComplete
    >
      <RefereeAssessmentForm />
    </ProtectedRoute>
  ),
});
