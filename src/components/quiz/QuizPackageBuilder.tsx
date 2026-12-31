import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { DateTimeInput } from "@/components/ui/date-input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Archive, CheckCircle2, Plus, Settings2 } from "lucide-react";
import { toast } from "sonner";
import {
  useCreateQuizPackage,
  usePackageQuestions,
  usePublishedQuizQuestions,
  useQuizPackageAction,
  useQuizPackages,
  useUpdateQuizPackage,
  useSetPackageQuestions,
  type QuizPackage,
} from "@/hooks/useQuizPackages";

const emptyPackage = {
  code: "", title: "", description: "", sport: "football" as "football" | "futsal",
  competencyLevel: "", durationMinutes: "60", passingScore: "80", maxAttempts: "1",
  randomizeQuestions: true, randomizeAnswers: true,
  answerReviewMode: "after_submission" as "none" | "after_submission" | "after_end",
  startAt: "", endAt: "",
};

type SelectedQuestion = { question_id: string; points: number; required: boolean };

export function QuizPackageBuilder() {
  const packages = useQuizPackages();
  const createPackage = useCreateQuizPackage();
  const setPackageQuestions = useSetPackageQuestions();
  const updatePackage = useUpdateQuizPackage();
  const publishPackage = useQuizPackageAction("publish");
  const archivePackage = useQuizPackageAction("archive");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedPackage, setSelectedPackage] = useState<QuizPackage | null>(null);
  const [form, setForm] = useState(emptyPackage);
  const [selectedQuestions, setSelectedQuestions] = useState<SelectedQuestion[]>([]);
  const [questionFilter, setQuestionFilter] = useState("");

  const publishedQuestions = usePublishedQuizQuestions(form.sport);
  const packageQuestions = usePackageQuestions(selectedPackage?.id || "");

  const filteredQuestions = useMemo(() => {
    const term = questionFilter.trim().toLowerCase();
    return (publishedQuestions.data || []).filter((question: any) => !term
      || question.code.toLowerCase().includes(term)
      || question.title.toLowerCase().includes(term)
      || (question.question_category || "").toLowerCase().includes(term));
  }, [publishedQuestions.data, questionFilter]);

  useEffect(() => {
    if (!selectedPackage) return;
    setSelectedQuestions((packageQuestions.data || []).map((item: any) => ({
      question_id: item.question_id,
      points: Number(item.points),
      required: item.required,
    })));
  }, [selectedPackage, packageQuestions.data]);

  const openCreate = () => {
    setSelectedPackage(null);
    setForm(emptyPackage);
    setSelectedQuestions([]);
    setDialogOpen(true);
  };

  const openPackage = (quizPackage: QuizPackage) => {
    setSelectedPackage(quizPackage);
    setForm({
      code: quizPackage.code,
      title: quizPackage.title,
      description: quizPackage.description || "",
      sport: quizPackage.sport,
      competencyLevel: quizPackage.competency_level || "",
      durationMinutes: quizPackage.duration_minutes ? String(quizPackage.duration_minutes) : "",
      passingScore: String(quizPackage.passing_score),
      maxAttempts: quizPackage.max_attempts ? String(quizPackage.max_attempts) : "",
      randomizeQuestions: quizPackage.randomize_questions,
      randomizeAnswers: quizPackage.randomize_answers,
      answerReviewMode: quizPackage.answer_review_mode,
      startAt: quizPackage.start_at ? quizPackage.start_at.slice(0, 16) : "",
      endAt: quizPackage.end_at ? quizPackage.end_at.slice(0, 16) : "",
    });
    setDialogOpen(true);
  };

  const createAndConfigure = async () => {
    if (!form.code.trim() || !form.title.trim()) {
      toast.error("Kode dan judul paket wajib diisi");
      return;
    }
    try {
      const result = await createPackage.mutateAsync({
        code: form.code.trim(), title: form.title.trim(), description: form.description.trim(), sport: form.sport,
        competencyLevel: form.competencyLevel.trim(), durationMinutes: form.durationMinutes ? Number(form.durationMinutes) : null,
        passingScore: Number(form.passingScore), maxAttempts: form.maxAttempts ? Number(form.maxAttempts) : null,
        randomizeQuestions: form.randomizeQuestions, randomizeAnswers: form.randomizeAnswers,
        answerReviewMode: form.answerReviewMode, startAt: form.startAt ? new Date(form.startAt).toISOString() : null,
        endAt: form.endAt ? new Date(form.endAt).toISOString() : null,
      });
      const packageId = (result as any)?.id;
      if (!packageId) throw new Error("Package ID tidak diterima");
      if (selectedQuestions.length) {
        await setPackageQuestions.mutateAsync({ packageId, questions: selectedQuestions });
      }
      toast.success("Paket kuis draft dibuat");
      setDialogOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal membuat paket kuis");
    }
  };

  const saveExistingQuestions = async () => {
    if (!selectedPackage) return;
    try {
      await updatePackage.mutateAsync({
        id: selectedPackage.id,
        title: form.title.trim(),
        description: form.description.trim(),
        competencyLevel: form.competencyLevel.trim(),
        durationMinutes: form.durationMinutes ? Number(form.durationMinutes) : null,
        passingScore: Number(form.passingScore),
        maxAttempts: form.maxAttempts ? Number(form.maxAttempts) : null,
        randomizeQuestions: form.randomizeQuestions,
        randomizeAnswers: form.randomizeAnswers,
        answerReviewMode: form.answerReviewMode,
        startAt: form.startAt ? new Date(form.startAt).toISOString() : null,
        endAt: form.endAt ? new Date(form.endAt).toISOString() : null,
      });
      await setPackageQuestions.mutateAsync({ packageId: selectedPackage.id, questions: selectedQuestions });
      toast.success("Paket kuis diperbarui");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan komposisi soal");
    }
  };

  const toggleQuestion = (questionId: string) => {
    setSelectedQuestions((current) => current.some((item) => item.question_id === questionId)
      ? current.filter((item) => item.question_id !== questionId)
      : [...current, { question_id: questionId, points: 1, required: true }]);
  };

  const updateSelectedQuestion = (questionId: string, patch: Partial<SelectedQuestion>) => {
    setSelectedQuestions((current) => current.map((item) => item.question_id === questionId ? { ...item, ...patch } : item));
  };

  const runAction = async (action: typeof publishPackage, quizPackage: QuizPackage, success: string) => {
    try { await action.mutateAsync(quizPackage.id); toast.success(success); } catch (error) { toast.error(error instanceof Error ? error.message : "Aksi gagal"); }
  };

  const lotgCount = selectedQuestions.filter((item) => {
    const question = (publishedQuestions.data || []).find((entry: any) => entry.id === item.question_id);
    return question && question.question_type !== "video_test";
  }).length;
  const videoCount = selectedQuestions.length - lotgCount;

  const packagesData = packages.data || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div><h1 className="text-2xl font-bold">Susun Paket Kuis</h1><p className="text-sm text-muted-foreground">Gabungkan soal LOTG dan Video Test dalam satu paket penilaian.</p></div>
        <Button onClick={openCreate}><Plus className="mr-2 h-4 w-4" />Paket Baru</Button>
      </div>

      <Card><CardHeader><CardTitle className="text-base">Daftar Paket</CardTitle></CardHeader><CardContent>
        {packages.isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Memuat paket...</p> : packagesData.length ? <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Kode</TableHead><TableHead>Paket</TableHead><TableHead>Olahraga</TableHead><TableHead>Durasi</TableHead><TableHead>Lulus</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Aksi</TableHead></TableRow></TableHeader><TableBody>{packagesData.map((quizPackage)=><TableRow key={quizPackage.id}><TableCell className="font-medium">{quizPackage.code}</TableCell><TableCell><p className="font-medium">{quizPackage.title}</p><p className="text-xs text-muted-foreground">{quizPackage.competency_level || "Tanpa level kompetensi"}</p></TableCell><TableCell>{quizPackage.sport}</TableCell><TableCell>{quizPackage.duration_minutes ? `${quizPackage.duration_minutes} menit` : "Tanpa batas"}</TableCell><TableCell>{quizPackage.passing_score}%</TableCell><TableCell><Badge variant={quizPackage.publication_status === "published" ? "default" : "outline"}>{quizPackage.publication_status}</Badge></TableCell><TableCell><div className="flex justify-end gap-1"><Button size="sm" variant="outline" onClick={()=>openPackage(quizPackage)}><Settings2 className="mr-2 h-4 w-4" />Atur</Button><Button size="icon" variant="ghost" title="Terbitkan" onClick={()=>void runAction(publishPackage,quizPackage,"Paket diterbitkan")}><CheckCircle2 className="h-4 w-4"/></Button><Button size="icon" variant="ghost" title="Arsipkan" onClick={()=>void runAction(archivePackage,quizPackage,"Paket diarsipkan")}><Archive className="h-4 w-4"/></Button></div></TableCell></TableRow>)}</TableBody></Table></div> : <p className="py-8 text-center text-sm text-muted-foreground">Belum ada paket kuis.</p>}
      </CardContent></Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}><DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl"><DialogHeader><DialogTitle>{selectedPackage ? "Atur Paket Kuis" : "Buat Paket Kuis"}</DialogTitle></DialogHeader>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div className="space-y-3"><p className="text-sm font-medium">Konfigurasi paket</p><div className="grid gap-2 sm:grid-cols-2"><Input placeholder="Kode paket" value={form.code} disabled={Boolean(selectedPackage)} onChange={(event)=>setForm({...form,code:event.target.value})}/><Input placeholder="Judul paket" value={form.title} onChange={(event)=>setForm({...form,title:event.target.value})}/><select className="h-10 rounded-md border bg-background px-3 text-sm" value={form.sport} disabled={Boolean(selectedPackage)} onChange={(event)=>setForm({...form,sport:event.target.value as "football"|"futsal"})}><option value="football">Sepak Bola</option><option value="futsal">Futsal</option></select><Input placeholder="Level kompetensi" value={form.competencyLevel} onChange={(event)=>setForm({...form,competencyLevel:event.target.value})}/><Input type="number" min="1" placeholder="Durasi menit" value={form.durationMinutes} onChange={(event)=>setForm({...form,durationMinutes:event.target.value})}/><Input type="number" min="0" max="100" placeholder="Nilai lulus" value={form.passingScore} onChange={(event)=>setForm({...form,passingScore:event.target.value})}/><Input type="number" min="1" placeholder="Maks percobaan" value={form.maxAttempts} onChange={(event)=>setForm({...form,maxAttempts:event.target.value})}/><select className="h-10 rounded-md border bg-background px-3 text-sm" value={form.answerReviewMode} onChange={(event)=>setForm({...form,answerReviewMode:event.target.value as typeof form.answerReviewMode})}><option value="none">Tanpa review jawaban</option><option value="after_submission">Setelah submit</option><option value="after_end">Setelah periode berakhir</option></select><DateTimeInput value={form.startAt} onChange={(value)=>setForm({...form,startAt:value})}/><DateTimeInput value={form.endAt} onChange={(value)=>setForm({...form,endAt:value})}/></div><Textarea placeholder="Deskripsi paket" value={form.description} onChange={(event)=>setForm({...form,description:event.target.value})}/><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.randomizeQuestions} onChange={(event)=>setForm({...form,randomizeQuestions:event.target.checked})}/>Acak urutan soal</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.randomizeAnswers} onChange={(event)=>setForm({...form,randomizeAnswers:event.target.checked})}/>Acak pilihan jawaban</label></div>

          <div className="space-y-3"><div className="flex items-center justify-between gap-2"><p className="text-sm font-medium">Pilihan soal</p><Badge variant="outline">LOTG {lotgCount} · Video {videoCount}</Badge></div><Input placeholder="Cari kode, judul, atau kategori" value={questionFilter} onChange={(event)=>setQuestionFilter(event.target.value)}/><div className="max-h-72 space-y-2 overflow-y-auto rounded-md border p-2">{filteredQuestions.map((question:any)=>{const selected=selectedQuestions.find((item)=>item.question_id===question.id);return <div key={question.id} className="flex items-center gap-2 rounded-md border p-2"><input type="checkbox" checked={Boolean(selected)} onChange={()=>toggleQuestion(question.id)}/><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{question.code} · {question.title}</p><p className="text-xs text-muted-foreground">{question.question_type} · {question.difficulty}</p></div>{selected&&<><Input className="w-16" type="number" min="0.25" step="0.25" value={selected.points} onChange={(event)=>updateSelectedQuestion(question.id,{points:Number(event.target.value||0)})}/><label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={selected.required} onChange={(event)=>updateSelectedQuestion(question.id,{required:event.target.checked})}/>Wajib</label></>}</div>;})}{filteredQuestions.length===0&&<p className="py-6 text-center text-xs text-muted-foreground">Belum ada soal published untuk olahraga ini.</p>}</div></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={()=>setDialogOpen(false)}>Tutup</Button>{selectedPackage?<Button disabled={setPackageQuestions.isPending} onClick={()=>void saveExistingQuestions()}>Simpan Komposisi</Button>:<Button disabled={createPackage.isPending||setPackageQuestions.isPending} onClick={()=>void createAndConfigure()}>Simpan Draft</Button>}</DialogFooter>
      </DialogContent></Dialog>
    </div>
  );
}
