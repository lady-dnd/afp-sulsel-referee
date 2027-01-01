import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Plus, Settings2 } from "lucide-react";
import { useLearningMaterials } from "@/hooks/useLearning";
import { useLearningQuizzes } from "@/hooks/useLearningQuiz";
import { useReferees } from "@/hooks/useReferees";
import {
  useAddLearningCourseItem,
  useAddOfflineCpd,
  useAdminLearningCourses,
  useCreateLearningCourse,
  useLearningCourseItems,
} from "@/hooks/useLearningCpd";
import { useLearningCpdCompliance } from "@/hooks/useLearningCertificates";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { CpdAdminWorkspace } from "@/components/cpd/CpdAdminWorkspace";

function AdminCpd() {
  const courses = useAdminLearningCourses();
  const materials = useLearningMaterials();
  const quizzes = useLearningQuizzes();
  const referees = useReferees({ isActive: true, pageSize: 100 });
  const createCourse = useCreateLearningCourse();
  const addItem = useAddLearningCourseItem();
  const addCpd = useAddOfflineCpd();
  const [complianceRegionId, setComplianceRegionId] = useState("");
  const regions = useKabupatenKotaList();
  const compliance = useLearningCpdCompliance(complianceRegionId || undefined);

  const [selectedCourseId, setSelectedCourseId] = useState("");
  const courseItems = useLearningCourseItems(selectedCourseId);
  const [courseForm, setCourseForm] = useState({ title: "", description: "", cpdHours: "", cpdPoints: "" });
  const [itemTarget, setItemTarget] = useState("material");
  const [itemId, setItemId] = useState("");
  const [cpdForm, setCpdForm] = useState({
    userId: "",
    activityType: "offline_workshop" as "offline_workshop" | "offline_seminar" | "offline_clinic" | "other",
    title: "",
    description: "",
    cpdHours: "",
    cpdPoints: "",
    activityDate: new Date().toISOString().slice(0, 10),
    evidenceUrl: "",
  });

  const itemOptions = useMemo(() => {
    if (itemTarget === "quiz") return (quizzes.data || []).map((quiz) => ({ id: quiz.id, title: quiz.title }));
    return (materials.data || []).map((material) => ({ id: material.id, title: material.title }));
  }, [itemTarget, quizzes.data, materials.data]);

  const handleCreateCourse = async () => {
    if (!courseForm.title.trim()) return;
    await createCourse.mutateAsync({
      title: courseForm.title.trim(),
      description: courseForm.description.trim(),
      cpdHours: Number(courseForm.cpdHours || 0),
      cpdPoints: Number(courseForm.cpdPoints || 0),
      isPublished: true,
    });
    setCourseForm({ title: "", description: "", cpdHours: "", cpdPoints: "" });
  };

  const handleAddItem = async () => {
    if (!selectedCourseId || !itemId) return;
    await addItem.mutateAsync({
      courseId: selectedCourseId,
      itemType: itemTarget as "material" | "quiz",
      targetId: itemId,
      sortOrder: (courseItems.data?.length || 0) + 1,
    });
    setItemId("");
  };

  const handleAddCpd = async () => {
    if (!cpdForm.userId || !cpdForm.title.trim()) return;
    await addCpd.mutateAsync({
      userId: cpdForm.userId,
      activityType: cpdForm.activityType,
      title: cpdForm.title.trim(),
      description: cpdForm.description.trim(),
      cpdHours: Number(cpdForm.cpdHours || 0),
      cpdPoints: Number(cpdForm.cpdPoints || 0),
      activityDate: cpdForm.activityDate,
      evidenceUrl: cpdForm.evidenceUrl.trim() || undefined,
    });
  };

  return (
    <AppLayout>
      <div className="mx-auto max-w-6xl space-y-5 pb-10">
        <div>
          <h1 className="text-2xl font-bold">Kelola Kursus &amp; CPD</h1>
          <p className="mt-1 text-sm text-muted-foreground">Susun paket belajar dan catatan CPD luring wasit.</p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-base">Buat Kursus</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <Input placeholder="Judul kursus" value={courseForm.title} onChange={(event) => setCourseForm((current) => ({ ...current, title: event.target.value }))} />
              <Textarea placeholder="Deskripsi kursus" value={courseForm.description} onChange={(event) => setCourseForm((current) => ({ ...current, description: event.target.value }))} />
              <div className="grid grid-cols-2 gap-2">
                <Input type="number" min="0" step="0.25" placeholder="Jam CPD" value={courseForm.cpdHours} onChange={(event) => setCourseForm((current) => ({ ...current, cpdHours: event.target.value }))} />
                <Input type="number" min="0" step="0.25" placeholder="Poin CPD" value={courseForm.cpdPoints} onChange={(event) => setCourseForm((current) => ({ ...current, cpdPoints: event.target.value }))} />
              </div>
              <Button className="min-h-10 w-full" disabled={createCourse.isPending} onClick={() => void handleCreateCourse()}><Plus className="mr-2 h-4 w-4" />Publikasikan Kursus</Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Susun Item Kursus</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={selectedCourseId} onChange={(event) => setSelectedCourseId(event.target.value)}>
                <option value="">Pilih kursus</option>
                {(courses.data || []).map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
              </select>
              {selectedCourseId && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={itemTarget} onChange={(event) => setItemTarget(event.target.value)}>
                      <option value="material">Materi</option><option value="quiz">Kuis</option>
                    </select>
                    <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={itemId} onChange={(event) => setItemId(event.target.value)}>
                      <option value="">Pilih item</option>
                      {itemOptions.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                    </select>
                  </div>
                  <Button className="min-h-10 w-full" disabled={addItem.isPending} onClick={() => void handleAddItem()}><Settings2 className="mr-2 h-4 w-4" />Tambah Item Wajib</Button>
                  <div className="space-y-2">
                    {(courseItems.data || []).map((item, index) => (
                      <div key={item.id} className="flex min-h-10 items-center justify-between rounded-md border px-3"><span className="text-sm">{index + 1}. {item.item_type === "material" ? "Materi" : "Kuis"}</span><Badge variant="outline">Wajib</Badge></div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader><CardTitle className="text-base">Laporan Kepatuhan CPD per AFK</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={complianceRegionId} onChange={(event) => setComplianceRegionId(event.target.value)}>
                <option value="">Semua AFK/Provinsi</option>
                {(regions.data || []).map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}
              </select>
              <p className="text-sm text-muted-foreground">
                Tahun {compliance.data?.year || new Date().getFullYear()} · {compliance.data?.total_referees || 0} wasit
              </p>
              <Button variant="outline" size="sm" className="min-h-10" onClick={() => compliance.refetch()}>Muat Ulang</Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-left"><th className="py-2 pr-3">Wasit</th><th className="py-2 pr-3">AFK</th><th className="py-2 pr-3">Jam</th><th className="py-2 pr-3">Poin</th><th className="py-2 pr-3">Kursus</th><th className="py-2">Sertifikat</th></tr></thead>
                <tbody>
                  {(compliance.data?.rows || []).map((row) => (
                    <tr key={row.id} className="border-b"><td className="py-2 pr-3 font-medium">{row.full_name}</td><td className="py-2 pr-3">{row.afk_name || "-"}</td><td className="py-2 pr-3">{row.cpd_hours}</td><td className="py-2 pr-3">{row.cpd_points}</td><td className="py-2 pr-3">{row.completed_courses}</td><td className="py-2">{row.certificates}</td></tr>
                  ))}
                </tbody>
              </table>
              {(compliance.data?.rows || []).length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">Belum ada data kepatuhan.</p>}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Catat CPD Luring</CardTitle></CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={cpdForm.userId} onChange={(event) => setCpdForm((current) => ({ ...current, userId: event.target.value }))}>
              <option value="">Pilih wasit</option>
              {(referees.data || []).map((referee) => <option key={referee.id} value={referee.id}>{referee.full_name}</option>)}
            </select>
            <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={cpdForm.activityType} onChange={(event) => setCpdForm((current) => ({ ...current, activityType: event.target.value as typeof current.activityType }))}>
              <option value="offline_workshop">Workshop</option><option value="offline_seminar">Seminar</option><option value="offline_clinic">Klinik</option><option value="other">Lainnya</option>
            </select>
            <Input placeholder="Judul kegiatan" value={cpdForm.title} onChange={(event) => setCpdForm((current) => ({ ...current, title: event.target.value }))} />
            <DateInput value={cpdForm.activityDate} onChange={(activityDate) => setCpdForm((current) => ({ ...current, activityDate }))} aria-label="Tanggal kegiatan" />
            <div className="grid grid-cols-2 gap-2"><Input type="number" min="0" step="0.25" placeholder="Jam" value={cpdForm.cpdHours} onChange={(event) => setCpdForm((current) => ({ ...current, cpdHours: event.target.value }))} /><Input type="number" min="0" step="0.25" placeholder="Poin" value={cpdForm.cpdPoints} onChange={(event) => setCpdForm((current) => ({ ...current, cpdPoints: event.target.value }))} /></div>
            <Input placeholder="URL bukti (opsional)" value={cpdForm.evidenceUrl} onChange={(event) => setCpdForm((current) => ({ ...current, evidenceUrl: event.target.value }))} />
            <Textarea className="md:col-span-2" placeholder="Keterangan kegiatan" value={cpdForm.description} onChange={(event) => setCpdForm((current) => ({ ...current, description: event.target.value }))} />
            <Button className="min-h-10 md:col-span-2" disabled={addCpd.isPending} onClick={() => void handleAddCpd()}>Simpan CPD Luring</Button>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/admin/cpd")({
  head: () => createContentRouteHead("Administrasi CPD Wasit - AFP Sulsel", "Kelola pendidikan berkelanjutan dan catatan CPD wasit."),
  ssr: false,
  component: () => (
    <ProtectedRoute requireRole={["super_admin","admin_provinsi"]} requireProfileComplete>
      <AppLayout>
        <div className="mx-auto max-w-6xl px-4 py-5">
          <CpdAdminWorkspace />
        </div>
      </AppLayout>
    </ProtectedRoute>
  ),
});
