import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Award, Clock3, GraduationCap } from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import {
  useCompleteLearningCourse,
  useLearningCourseCompletions,
  useLearningCourseItems,
  useLearningCourses,
  useLearningCpdEntries,
  type LearningCourse,
} from "@/hooks/useLearningCpd";
import { useLearningProgress } from "@/hooks/useLearning";
import { useLearningQuizAttempts } from "@/hooks/useLearningQuiz";
import { useIssueLearningCertificate, useLearningCertificates } from "@/hooks/useLearningCertificates";
import { downloadLearningCertificatePdf } from "@/lib/pdf/learningCertificatePdf";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { CpdRefereeHistory } from "@/components/cpd/CpdRefereeHistory";

function CourseCard({ course }: { course: LearningCourse }) {
  const courseId = course.id;
  const navigate = useNavigate();
  const items = useLearningCourseItems(courseId);
  const progress = useLearningProgress();
  const quizAttempts = useLearningQuizAttempts();
  const completeCourse = useCompleteLearningCourse();
  const completions = useLearningCourseCompletions();
  const certificates = useLearningCertificates();
  const issueCertificate = useIssueLearningCertificate();
  const { profile } = useAuth();

  const completion = completions.data?.find((item) => item.course_id === courseId);
  const completed = Boolean(completion);
  const certificate = certificates.data?.find((item) => item.course_id === courseId);

  const stats = useMemo(() => {
    const requiredItems = items.data?.filter((item) => item.is_required) || [];
    const completedItems = requiredItems.filter((item) => {
      if (item.item_type === "material") {
        return progress.data?.some((entry) => entry.material_id === item.material_id && entry.is_completed);
      }
      return quizAttempts.data?.some((entry) => entry.quiz_id === item.quiz_id && entry.passed);
    }).length;
    return {
      total: requiredItems.length,
      completed: completedItems,
      percentage: requiredItems.length ? (completedItems / requiredItems.length) * 100 : 0,
    };
  }, [items.data, progress.data, quizAttempts.data]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">{course.title}</CardTitle>
            {course.description && <p className="mt-1 text-sm text-muted-foreground">{course.description}</p>}
          </div>
          {completed
            ? <Badge variant="default">Selesai</Badge>
            : <Badge variant="outline">Kursus Aktif</Badge>}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">CPD</p><p className="mt-1 font-bold">{course.cpd_hours} jam</p></div>
          <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Poin</p><p className="mt-1 font-bold">{course.cpd_points} poin</p></div>
        </div>
        <div>
          <div className="mb-2 flex justify-between text-xs text-muted-foreground"><span>Progres wajib</span><span>{stats.completed}/{stats.total}</span></div>
          <Progress value={stats.percentage} className="h-2" />
        </div>
        <div className="space-y-2">
          {(items.data || []).map((item, index) => (
            <div key={item.id} className="flex min-h-11 items-center justify-between gap-3 rounded-md border px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm font-medium">{index + 1}. {item.item_type === "material" ? "Materi Pembelajaran" : "Kuis Pemahaman"}</p>
                <p className="text-xs text-muted-foreground">{item.is_required ? "Wajib" : "Opsional"}</p>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="min-h-10"
                onClick={() => navigate(item.item_type === "material" && item.material_id
                  ? `/referee/learning/${item.material_id}`
                  : item.quiz_id ? `/referee/quiz/${item.quiz_id}` : "/referee/learning")}
              >
                Buka <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
        {completed && !certificate?.verification_token && (
          <Button
            variant="outline"
            className="min-h-11 w-full"
            disabled={issueCertificate.isPending}
            onClick={() => void issueCertificate.mutateAsync({
              courseId,
              courseTitle: course.title,
              cpdHours: course.cpd_hours,
              cpdPoints: course.cpd_points,
              completedAt: completion?.completed_at || new Date().toISOString(),
            }).then((result) => toast.success(`Sertifikat diterbitkan: ${result.document_number}`)).catch((error) => toast.error(error.message))}
          >
            {issueCertificate.isPending ? "Menerbitkan Sertifikat..." : "Terbitkan Sertifikat Penyelesaian"}
          </Button>
        )}
        {completed && certificate?.verification_token && certificate.certificate_number && (
          <Button
            variant="outline"
            className="min-h-11 w-full"
            onClick={() => void downloadLearningCertificatePdf({
              certificateNumber: certificate.certificate_number!,
              verificationToken: certificate.verification_token!,
              verificationUrl: new URL(`/verify/${encodeURIComponent(certificate.verification_token!)}`, window.location.origin).toString(),
              recipientName: profile?.full_name || "Wasit AFP Sulsel",
              courseTitle: course.title,
              cpdHours: course.cpd_hours,
              cpdPoints: course.cpd_points,
              issuedAt: new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric" }).format(new Date(certificate.issued_at || new Date())),
            }, `${certificate.certificate_number}.pdf`).catch((error) => toast.error(error.message))}
          >
            Unduh Sertifikat PDF
          </Button>
        )}
        <Button
          className="min-h-11 w-full"
          disabled={completed || completeCourse.isPending}
          onClick={() => void completeCourse.mutateAsync(courseId)}
        >
          {completed ? "Kursus Selesai" : completeCourse.isPending ? "Memproses..." : "Selesaikan & Klaim CPD"}
        </Button>
      </CardContent>
    </Card>
  );
}

function RefereeCpd() {
  const courses = useLearningCourses();
  const entries = useLearningCpdEntries();

  const yearEntries = useMemo(() => {
    const year = new Date().getFullYear();
    return (entries.data || []).filter((entry) => Number(entry.activity_date.slice(0, 4)) === year);
  }, [entries.data]);

  const totalHours = yearEntries.reduce((sum, entry) => sum + Number(entry.cpd_hours || 0), 0);
  const totalPoints = yearEntries.reduce((sum, entry) => sum + Number(entry.cpd_points || 0), 0);

  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl space-y-6 pb-24">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><GraduationCap className="h-7 w-7 text-primary" />Kursus &amp; Transkrip CPD</h1>
          <p className="mt-1 text-sm text-muted-foreground">Kesiapan belajar dan pengembangan profesional wasit.</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Card><CardContent className="flex items-center gap-3 p-4"><Clock3 className="h-8 w-8 text-primary" /><div><p className="text-2xl font-bold">{totalHours}</p><p className="text-xs text-muted-foreground">Jam CPD {new Date().getFullYear()}</p></div></CardContent></Card>
          <Card><CardContent className="flex items-center gap-3 p-4"><Award className="h-8 w-8 text-warning" /><div><p className="text-2xl font-bold">{totalPoints}</p><p className="text-xs text-muted-foreground">Poin CPD tahun ini</p></div></CardContent></Card>
        </div>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Kursus Aktif</h2>
          {courses.isLoading ? <div className="grid gap-3 md:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div> : courses.data?.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {courses.data.map((course) => <CourseCard key={course.id} course={course} />)}
            </div>
          ) : <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">Belum ada kursus aktif.</CardContent></Card>}
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Riwayat CPD</h2>
          <Card>
            <CardContent className="p-0">
              {(entries.data || []).length ? (
                <div className="divide-y">
                  {entries.data?.map((entry) => (
                    <div key={entry.id} className="flex items-start justify-between gap-3 p-4">
                      <div>
                        <p className="font-medium">{entry.title}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{entry.activity_date} · {entry.activity_type === "course" ? "Kursus daring" : "Kegiatan luring"}</p>
                        {entry.description && <p className="mt-1 text-sm text-muted-foreground">{entry.description}</p>}
                      </div>
                      <div className="shrink-0 text-right"><p className="font-bold">{entry.cpd_hours} jam</p><p className="text-xs text-muted-foreground">{entry.cpd_points} poin</p></div>
                    </div>
                  ))}
                </div>
              ) : <p className="py-10 text-center text-sm text-muted-foreground">Belum ada riwayat CPD.</p>}
            </CardContent>
          </Card>
        </section>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/referee/cpd")({
  head: () => createContentRouteHead("Riwayat CPD Wasit - AFP Sulsel", "Tinjau aktivitas pendidikan berkelanjutan dan kredit CPD."),
  ssr: false,
  component: () => (
    <ProtectedRoute requireRole="wasit" requireProfileComplete>
      <AppLayout>
        <div className="mx-auto max-w-5xl px-4 py-5">
          <CpdRefereeHistory />
        </div>
      </AppLayout>
    </ProtectedRoute>
  ),
});
